const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  enterPin,
  clickLock,
  attachConsoleGuard,
  dismissLaunchSplash,
  acceptDisclaimerIfOpen,
  dismissRigWizardIfOpen,
  detailsRoot,
  useOutlineMap,
  openAppMenu,
  revealMapPin,
  openMapLayers,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-25T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Public Test Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
  personal_pins: [],
};

async function mockSignInApi(page, opts) {
  opts = opts || {};
  const state = {
    role: opts.role || "admin",
    unlockPins: opts.unlockPins || { "1234": "admin", "0000": "guest" },
    loginPin: opts.loginPin || "2468",
    loginEmail: opts.loginEmail || "pat.driver@example.com",
    failUnlock: !!opts.failUnlock,
  };
  await mockApi(page, DATA, null, { role: state.role });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathName = url.pathname;
    const method = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (pathName === "/unlock" && method === "POST") {
      const body = req.postDataJSON() || {};
      if (state.failUnlock || !state.unlockPins[body.pin]) {
        return json(401, { error: "bad_pin", remaining: 4 });
      }
      const role = state.unlockPins[body.pin];
      state.role = role;
      return json(200, {
        token: role + "-token",
        expires_at: Date.now() + 12 * 3600 * 1000,
        role,
        user: { id: role, first_name: role === "guest" ? "Guest" : "Admin", last_name: "", email: null, role },
      });
    }
    if (pathName === "/auth/invite" && method === "GET") {
      const token = url.searchParams.get("token");
      if (opts.inviteUsed) return json(409, { error: "invite_used", valid: false });
      if (token !== (opts.inviteToken || "invite-token-abcdefghijklmnopqrstuvwxyz012345")) {
        return json(404, { error: "invite_not_found", valid: false });
      }
      return json(200, {
        valid: true,
        first_name: "Pat",
        last_name: "Driver",
        email: "pat.driver@example.com",
        role: "viewer",
        expires_at: new Date(Date.now() + 3600 * 1000).toISOString(),
      });
    }
    if (pathName === "/auth/accept-invite" && method === "POST") {
      state.role = "viewer";
      return json(200, {
        ok: true,
        token: "viewer-token",
        expires_at: Date.now() + 12 * 3600 * 1000,
        role: "viewer",
        user: { id: "user-1", first_name: "Pat", last_name: "Driver", email: "pat.driver@example.com", role: "viewer" },
      });
    }
    if (pathName === "/auth/login" && method === "POST") {
      const body = req.postDataJSON() || {};
      if (String(body.email || "").toLowerCase() !== state.loginEmail || body.pin !== state.loginPin) {
        return json(401, { error: "invalid_credentials", remaining: 4 });
      }
      state.role = "viewer";
      return json(200, {
        token: "viewer-token",
        expires_at: Date.now() + 12 * 3600 * 1000,
        role: "viewer",
        user: { id: "user-1", first_name: "Pat", last_name: "Driver", email: state.loginEmail, role: "viewer" },
      });
    }
    if (pathName === "/data" && method === "GET") {
      return json(200, Object.assign({}, DATA, { role: state.role, personal_pins: [] }));
    }
    if (pathName === "/preferences") {
      if (state.role === "guest") return json(403, { error: "guest_read_only" });
      return json(200, { ok: true, preferences: {}, updated_at: "2026-12-25T16:00:00Z" });
    }
    if (pathName === "/auth/me" && method === "GET") {
      return json(200, {
        role: state.role,
        user: state.role === "viewer"
          ? { id: "user-1", first_name: "Pat", last_name: "Driver", email: state.loginEmail, role: "viewer" }
          : { id: state.role, first_name: state.role === "guest" ? "Guest" : "Admin", email: null, role: state.role },
      });
    }
    if (pathName.includes("/admin/submissions")) return json(200, { submissions: [], pending_count: 0 });
    if (pathName.includes("/admin/reports")) return json(200, { reports: [], pending_count: 0 });
    if (pathName === "/coe_parks") return json(200, { parks: [], plotted_count: 0, total_count: 0 });
    return json(404, { error: "not_found" });
  });
  return state;
}

async function openFreshLock(page) {
  await page.goto("/app.html");
  await dismissLaunchSplash(page);
  await expect(page.locator("#lockBox")).toBeVisible();
}

test("brand-new device shows Email and PIN with no Admin PIN or Tester Login tabs", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockSignInApi(page);
  await openFreshLock(page);
  await expect(page.locator("#lockBox .lock-title")).toHaveText("HDT Pin Map");
  await expect(page.locator("#signInEmail")).toBeVisible();
  await expect(page.locator("#signInPin")).toBeVisible();
  await expect(page.locator("#signInSubmit")).toHaveText("Sign In");
  await expect(page.locator("#loginTabAdmin")).toHaveCount(0);
  await expect(page.locator("#loginTabTester")).toHaveCount(0);
  await expect(page.locator("#lockBox")).not.toContainText("Admin PIN");
  await expect(page.locator("#lockBox")).not.toContainText("Tester Login");
  await expect(page.locator("#welcomeBack")).toBeHidden();
  await expect(page.locator("#switchAccount")).toBeHidden();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("tester sign-in is remembered and later unlocks with PIN only", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockSignInApi(page, { role: "viewer" });
  await openFreshLock(page);
  await page.locator("#signInEmail").fill("pat.driver@example.com");
  await page.locator("#signInPin").fill("2468");
  await page.locator("#signInSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  await dismissRigWizardIfOpen(page);
  const remembered = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmap_remembered_user_v1")));
  expect(remembered).toEqual({ mode: "user", email: "pat.driver@example.com", first_name: "Pat" });

  await clickLock(page);
  await expect(page.locator("#lockBox")).toBeVisible();
  await expect(page.locator("#welcomeBack")).toHaveText("Welcome back, Pat");
  await expect(page.locator("#rememberedEmail")).toHaveText("pat.driver@example.com");
  await expect(page.locator("#signInEmail")).toBeHidden();
  await expect(page.locator("#signInPin")).toBeVisible();
  await expect(page.locator("#switchAccount")).toBeVisible();
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmap_remembered_user_v1")));
  expect(kept.mode).toBe("user");

  await page.reload();
  await dismissLaunchSplash(page);
  await expect(page.locator("#lockBox")).toBeVisible();
  await expect(page.locator("#welcomeBack")).toHaveText("Welcome back, Pat");
  await expect(page.locator("#signInEmail")).toBeHidden();
  await page.locator("#signInPin").fill("2468");
  await page.locator("#signInSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Switch account clears remembered identity and returns to Email and PIN", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockSignInApi(page, { role: "viewer" });
  await openFreshLock(page);
  await page.locator("#signInEmail").fill("pat.driver@example.com");
  await page.locator("#signInPin").fill("2468");
  await page.locator("#signInSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  await dismissRigWizardIfOpen(page);
  await clickLock(page);
  await expect(page.locator("#welcomeBack")).toBeVisible();
  await page.locator("#switchAccount").click();
  await expect(page.locator("#signInEmail")).toBeVisible();
  await expect(page.locator("#signInPin")).toBeVisible();
  await expect(page.locator("#welcomeBack")).toBeHidden();
  await expect(page.locator("#switchAccount")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("pinmap_remembered_user_v1"))).toBeNull();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("blank Email still accepts the master PIN, remembers admin, and asks for email after a wrong PIN", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockSignInApi(page, { role: "admin" });
  await openFreshLock(page);
  await page.locator("#signInPin").fill("9999");
  await page.locator("#signInSubmit").click();
  await expect(page.locator("#pinMsg")).toHaveText("Please enter your email address and PIN.");
  await expect(page.locator("#lockBox")).not.toContainText("Admin PIN");
  await expect(page.locator("#app")).toBeHidden();

  await page.locator("#signInPin").fill("1234");
  await page.locator("#signInSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  await dismissRigWizardIfOpen(page);
  const remembered = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmap_remembered_user_v1")));
  expect(remembered.mode).toBe("admin");
  expect(remembered.first_name).toBe("Admin");

  await clickLock(page);
  await expect(page.locator("#welcomeBack")).toHaveText("Welcome back, Admin");
  await expect(page.locator("#signInEmail")).toBeHidden();
  await expect(page.locator("#rememberedEmail")).toBeHidden();
  await page.locator("#signInPin").fill("1234");
  await page.locator("#signInSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  expect(errors.filter((t) => !/401/.test(t)), errors.join("\n")).toEqual([]);
});

test("portrait Outline mode keeps the US map aspect ratio without vertical stretching", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1080, height: 1920 });
  await mockApi(page, {
    pins: {
      updated_at: "2026-12-21T12:00:00Z",
      legend: [{ color: "Blue", hex: "#1565c0" }],
      pins: [{
        number: 1,
        place: "Test Park",
        region: "TX",
        color: "Blue",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      }],
    },
    watched: {},
  });
  await unlock(page, { keepDrawerClosed: true });
  await useOutlineMap(page);
  await expect(page.locator("#usmap")).toBeVisible();
  await expect(page.locator("#usmap")).toHaveAttribute("preserveAspectRatio", "xMidYMid meet");
  await expect(page.locator('#pinLayer .mpin[data-key="m1"]')).toBeVisible();

  const metrics = await page.evaluate(() => {
    const svg = document.getElementById("usmap");
    const wrap = document.getElementById("mapWrap");
    const box = svg.getBoundingClientRect();
    const wrapBox = wrap.getBoundingClientRect();
    const pin = document.querySelector('#pinLayer .mpin[data-key="m1"]');
    const pinBox = pin ? pin.getBoundingClientRect() : null;
    return {
      svgW: box.width,
      svgH: box.height,
      wrapW: wrapBox.width,
      wrapH: wrapBox.height,
      pinCx: pinBox ? pinBox.left + pinBox.width / 2 : 0,
      pinCy: pinBox ? pinBox.top + pinBox.height / 2 : 0,
      svgLeft: box.left,
      svgTop: box.top,
      svgRight: box.right,
      svgBottom: box.bottom,
    };
  });
  expect(metrics.svgW / metrics.svgH).toBeCloseTo(1000 / 678, 2);
  expect(metrics.svgH).toBeLessThan(metrics.wrapH - 8);
  expect(metrics.svgW).toBeGreaterThan(metrics.wrapW * 0.9);
  expect(metrics.pinCx).toBeGreaterThan(metrics.svgLeft);
  expect(metrics.pinCx).toBeLessThan(metrics.svgRight);
  expect(metrics.pinCy).toBeGreaterThan(metrics.svgTop);
  expect(metrics.pinCy).toBeLessThan(metrics.svgBottom);

  await revealMapPin(page, "m1");
  await page.locator('#pinLayer .mpin[data-key="m1"]').click();
  await expect(detailsRoot(page)).toBeVisible();
  await expect(detailsRoot(page)).toContainText("Test Park");

  const visitedBtn = page.locator("#visitedMapBtn");
  if (await visitedBtn.isVisible()) await visitedBtn.click();
  else {
    await openAppMenu(page);
    await page.locator("#menuVisitedMap").click();
  }
  await expect(page.locator("#visitedMapSvg")).toBeVisible();
  await expect(page.locator("#visitedMapSvg")).toHaveAttribute("preserveAspectRatio", "xMidYMid meet");
  const visited = await page.evaluate(() => {
    const svg = document.getElementById("visitedMapSvg");
    const stage = document.querySelector(".visited-map-stage");
    const box = svg.getBoundingClientRect();
    const stageBox = stage.getBoundingClientRect();
    return { svgW: box.width, svgH: box.height, stageW: stageBox.width, stageH: stageBox.height };
  });
  expect(visited.svgW / visited.svgH).toBeCloseTo(1000 / 780, 1);
  expect(visited.svgH).toBeLessThan(visited.stageH - 4);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("full-screen satellite view keeps turning, layer, zoom, and rotation controls usable", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1080, height: 1920 });
  await mockApi(page, {
    pins: {
      updated_at: "2026-12-25T12:00:00Z",
      legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
      pins: [{
        number: 1,
        place: "Satellite Control Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        access_geometry: {
          status: "clean",
          entrance_lat: 31.0,
          entrance_lon: -99.0,
          route_segments: [
            { kind: "approach", label: "From I-10 Westbound", coords: [[30.99, -99.04], [31.0, -99.0]] },
            { kind: "approach", label: "From I-10 Eastbound", coords: [[31.01, -98.96], [31.0, -99.0]] },
          ],
        },
      }],
    },
    watched: {},
  });
  await unlock(page, { keepDrawerClosed: true });
  await expect(page.locator("#layerSatBtn")).toHaveAttribute("aria-pressed", "true");
  for (const id of ["#mapLayersBtn", "#layerSatBtn", "#layerStreetBtn", "#zoomIn", "#zoomOut", "#rotateLeftBtn", "#rotateRightBtn", "#resetNorthBtn"]) {
    await expect(page.locator(id)).toBeVisible();
    const box = await page.locator(id).boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(40);
  }
  await openMapLayers(page);
  await page.locator('#mapLayersList .map-filter-opt[data-legend="approaches"] input').uncheck();
  await page.locator('#mapLayersList .map-filter-opt[data-legend="routes"] input').uncheck();
  await expect(page.locator("#mainTurningToggle")).toHaveAttribute("aria-pressed", "false");
  await openMapLayers(page);
  await page.locator('#mapLayersList .map-filter-opt[data-legend="approaches"] input').check();
  await page.locator('#mapLayersList .map-filter-opt[data-legend="routes"] input').check();
  await expect(page.locator("#mainTurningToggle")).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => { if (typeof closeMapToolsPanels === "function") closeMapToolsPanels(); });
  await page.locator("#rotateRightBtn").click();
  await expect.poll(async () => page.evaluate(() => mainLeaflet.getBearing())).toBeGreaterThan(10);
  await page.locator("#zoomIn").click();
  await expect.poll(async () => page.evaluate(() => mainLeaflet.getZoom())).toBeGreaterThan(3);
  await page.locator("#resetNorthBtn").click();
  await expect.poll(async () => Math.abs(await page.evaluate(() => mainLeaflet.getBearing()))).toBeLessThan(1);

  await revealMapPin(page, "m1");
  await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
  await expect(page.locator("#parkMapFullscreenBtn")).toBeHidden();
  await page.locator("#parkLeaflet").dblclick();
  await expect(page.locator("#parkMapPanel")).toHaveClass(/park-map-fullscreen/);
  for (const id of ["#parkSatBtn", "#parkStreetBtn", "#turningOverlayToggle", "#parkRotateLeft", "#parkRotateRight", "#parkResetNorth"]) {
    await expect(page.locator(id)).toBeHidden();
  }
  await expect(page.locator("#parkMapExitFullscreen")).toBeVisible();
  await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(2);
  await page.evaluate(() => {
    turningOverlaysOn = false;
    if (parkMapPin) drawParkOverlays(parkMapPin);
  });
  await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(0);
  await page.evaluate(() => {
    turningOverlaysOn = true;
    if (parkMapPin) drawParkOverlays(parkMapPin);
  });
  await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(2);
  await page.evaluate(() => nudgeMapBearing(parkLeaflet, -15));
  await expect.poll(async () => {
    const bearing = await page.evaluate(() => parkLeaflet.getBearing());
    return ((bearing + 540) % 360) - 180;
  }).toBeLessThan(-10);
  const parkZoom = await page.evaluate(() => parkLeaflet.getZoom());
  await page.locator("#parkLeaflet .leaflet-control-zoom-in").click();
  await expect.poll(async () => page.evaluate(() => parkLeaflet.getZoom())).toBeGreaterThan(parkZoom);
  await page.evaluate(() => resetMapNorth(parkLeaflet));
  await expect.poll(async () => Math.abs(await page.evaluate(() => parkLeaflet.getBearing()))).toBeLessThan(1);
  await page.evaluate(() => setParkBasemap("street"));
  await expect(page.locator("#parkLeaflet")).toHaveAttribute("data-basemap", "street");
  await page.evaluate(() => setParkBasemap("satellite"));
  await expect(page.locator("#parkLeaflet")).toHaveAttribute("data-basemap", "satellite");
  await page.locator("#parkMapExitFullscreen").click();
  await expect(page.locator("#parkMapPanel")).not.toHaveClass(/park-map-fullscreen/);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#filtersLayersBtn")).toBeVisible();
  const phoneTurn = await page.locator("#filtersLayersBtn").boundingBox();
  expect(phoneTurn.x + phoneTurn.width).toBeLessThanOrEqual(390);
  expect(phoneTurn.y).toBeGreaterThan(0);
  const overlap = await page.evaluate(() => {
    const layer = document.querySelector(".layer-switcher").getBoundingClientRect();
    const zoom = document.getElementById("zoomOut").getBoundingClientRect();
    return !(layer.right < zoom.left || layer.left > zoom.right || layer.bottom < zoom.top || layer.top > zoom.bottom);
  });
  expect(overlap).toBe(false);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("My Visited Map zooms, pans, resets, and still toggles states when zoomed in", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1080, height: 1920 });
  await mockApi(page, {
    pins: {
      updated_at: "2026-12-25T12:00:00Z",
      legend: [{ color: "Blue", hex: "#1565c0" }],
      pins: [{ number: 1, place: "Test Park", region: "TX", color: "Blue", status: "confirmed", fit_verified: true, lat: 31, lon: -99, is_rv_park: true }],
    },
    watched: {},
    user_preferences: { visited_states: ["TX"] },
  });
  await unlock(page, { keepDrawerClosed: true });
  const visitedBtn = page.locator("#visitedMapBtn");
  if (await visitedBtn.isVisible()) await visitedBtn.click();
  else {
    await openAppMenu(page);
    await page.locator("#menuVisitedMap").click();
  }
  await expect(page.locator("#visitedMapSvg")).toBeVisible();
  await expect(page.locator("#visitedZoomIn")).toBeVisible();
  await expect(page.locator("#visitedZoomOut")).toBeVisible();
  await expect(page.locator("#visitedZoomReset")).toBeVisible();
  await expect(page.locator("#visitedMapSvg")).toHaveAttribute("viewBox", "0 0 1000 780");

  const before = await page.evaluate(() => {
    const svg = document.getElementById("visitedMapSvg");
    const box = svg.getBoundingClientRect();
    return { w: box.width, h: box.height, ratio: box.width / box.height };
  });
  expect(before.ratio).toBeCloseTo(1000 / 780, 1);

  await page.locator("#visitedZoomIn").click();
  await page.locator("#visitedZoomIn").click();
  const zoomed = await page.locator("#visitedMapSvg").getAttribute("viewBox");
  const zoomedW = Number(String(zoomed).split(/\s+/)[2]);
  expect(zoomedW).toBeLessThan(1000);

  await expect(page.locator("#visitedStateCard")).toHaveCount(0);
  await page.locator('#visitedMapSvg .vm-shape[data-code="TX"]').click();
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="TX"]')).toHaveClass(/unvisited/);
  await page.locator('#visitedMapSvg .vm-hit[data-code="RI"]').click();
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="RI"]')).toHaveClass(/visited/);

  await page.locator("#visitedMapSvg").hover();
  await page.mouse.wheel(0, -240);
  const wheeledW = Number(String(await page.locator("#visitedMapSvg").getAttribute("viewBox")).split(/\s+/)[2]);
  expect(wheeledW).toBeLessThan(zoomedW);

  const stage = page.locator("#visitedMapSvg");
  const box = await stage.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 8 });
  await page.mouse.up();
  const panned = await page.locator("#visitedMapSvg").getAttribute("viewBox");
  expect(panned).not.toBe(zoomed);
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="TX"]')).toHaveClass(/unvisited/);

  await page.locator("#visitedZoomOut").click();
  const outW = Number(String(await page.locator("#visitedMapSvg").getAttribute("viewBox")).split(/\s+/)[2]);
  expect(outW).toBeGreaterThan(zoomedW);
  await page.locator("#visitedZoomReset").click();
  await expect(page.locator("#visitedMapSvg")).toHaveAttribute("viewBox", "0 0 1000 780");
  const after = await page.evaluate(() => {
    const box = document.getElementById("visitedMapSvg").getBoundingClientRect();
    return box.width / box.height;
  });
  expect(after).toBeCloseTo(1000 / 780, 1);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("used invite links show the sign-in form with a friendly message", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockSignInApi(page, { inviteUsed: true });
  await page.goto("/app.html?invite=invite-token-abcdefghijklmnopqrstuvwxyz012345");
  await acceptDisclaimerIfOpen(page);
  await dismissLaunchSplash(page);
  await expect(page.locator("#inviteBox")).toBeHidden();
  await expect(page.locator("#lockBox")).toBeVisible();
  await expect(page.locator("#pinMsg")).toHaveText("This invite has already been activated — sign in below.");
  await expect(page.locator("#signInEmail")).toBeVisible();
  await expect(page.locator("#signInPin")).toBeVisible();
  expect(page.url()).not.toContain("invite=");
  expect(errors.filter((t) => !/409/.test(t)), errors.join("\n")).toEqual([]);
});

test("invite onboarding remembers the tester for later PIN-only unlock", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockSignInApi(page, { role: "viewer" });
  await page.goto("/app.html?invite=invite-token-abcdefghijklmnopqrstuvwxyz012345");
  await acceptDisclaimerIfOpen(page);
  await dismissLaunchSplash(page);
  await expect(page.locator("#inviteBox")).toBeVisible();
  await page.locator("#invitePin").fill("2468");
  await page.locator("#invitePinConfirm").fill("2468");
  await page.locator("#inviteSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  const remembered = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmap_remembered_user_v1")));
  expect(remembered).toEqual({ mode: "user", email: "pat.driver@example.com", first_name: "Pat" });
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Pins toggle stays in the top bar and opens or closes the left pane", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockApi(page, {
    pins: {
      updated_at: "2026-12-25T12:00:00Z",
      legend: [{ color: "Blue", hex: "#1565c0" }],
      pins: [{ number: 1, place: "Test Park", region: "TX", color: "Blue", status: "confirmed", fit_verified: true, lat: 31, lon: -99, is_rv_park: true }],
    },
    watched: {},
  });
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 1080, height: 1920 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await unlock(page, { keepDrawerClosed: true });
    const toggle = page.locator("#pinsDrawerToggle");
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveAttribute("aria-label", "Show Pins");
    await expect(page.locator(".topbar #pinsDrawerToggle")).toHaveCount(1);
    const layout = await page.evaluate(() => {
      const toggle = document.getElementById("pinsDrawerToggle").getBoundingClientRect();
      const bar = document.querySelector(".topbar").getBoundingClientRect();
      const brand = document.querySelector(".brand").getBoundingClientRect();
      const menu = document.getElementById("appMenuBtn").getBoundingClientRect();
      const overlap = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
      return {
        inBar: toggle.top >= bar.top - 1 && toggle.bottom <= bar.bottom + 1 && toggle.left >= bar.left - 1,
        overlapsBrand: overlap(toggle, brand),
        overlapsMenu: overlap(toggle, menu),
        width: toggle.width,
        height: toggle.height,
      };
    });
    expect(layout.inBar).toBe(true);
    expect(layout.overlapsBrand).toBe(false);
    expect(layout.overlapsMenu).toBe(false);
    expect(layout.width).toBeGreaterThanOrEqual(44);
    expect(layout.height).toBeGreaterThanOrEqual(44);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toHaveAttribute("aria-label", "Hide Pins");
    await expect(page.locator("#pinsDrawer")).toHaveAttribute("data-open", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveAttribute("aria-label", "Show Pins");
    await expect(page.locator("#pinsDrawer")).toHaveAttribute("data-open", "false");
    await clickLock(page);
  }
  expect(errors, errors.join("\n")).toEqual([]);
});

test("guest PIN 0000 still unlocks from a blank Email and is not remembered", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockSignInApi(page, { role: "guest" });
  await page.goto("/app.html");
  await enterPin(page, "0000");
  await page.locator("#app").waitFor({ state: "visible" });
  await expect(page.locator("#guestBadge")).toHaveText("Guest (read-only)");
  expect(await page.evaluate(() => localStorage.getItem("pinmap_remembered_user_v1"))).toBeNull();
  expect(errors, errors.join("\n")).toEqual([]);
});
