const { test, expect } = require("@playwright/test");
const {
  mockTiles,
  unlock,
  openAppMenu,
  attachConsoleGuard,
  openPinsDrawer,
  detailsRoot,
  isDesktopViewport,
  revealMapPin,
  openMapLayers,
} = require("./helpers");

const PARK = {
  number: 70,
  place: "Lakeside RV Resort",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  location_type: "commercial_rv_park",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
};

const VISITED_PIN = {
  id: "pp-visit-co",
  is_personal: true,
  visibility: "private",
  personal_label: "Personal — Only visible to you",
  label: "Garden of the Gods Camp",
  place: "Garden of the Gods Camp",
  region: "CO",
  state_code: "CO",
  visited_date: "2026-08",
  tags: ["visited"],
  color: "Visited",
  location_type: "friend",
  lat: 38.87,
  lon: -104.87,
};

function dataPayload(role, prefs, personalPins) {
  const payload = {
    pins: {
      updated_at: "2026-12-25T12:00:00Z",
      legend: [
        { color: "Blue", hex: "#1565c0", meaning: "Locations" },
        { color: "Green", hex: "#2e7d32", meaning: "Family" },
      ],
      pins: [PARK],
    },
    watched: {},
    personal_pins: role === "guest" ? [] : (personalPins || []),
    role,
  };
  if (role !== "guest") payload.user_preferences = prefs || {};
  return payload;
}

async function mockVisitedApi(page, opts) {
  opts = opts || {};
  const state = {
    role: opts.role || "admin",
    prefs: Object.assign({ visited_states: [] }, opts.prefs || {}),
    personalPins: (opts.personalPins || []).slice(),
    writes: [],
    prefCalls: [],
    personalCalls: [],
  };
  await mockTiles(page);
  await page.route("https://i.ytimg.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
    });
  });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathName = url.pathname;
    const method = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (pathName === "/unlock" && method === "POST") {
      const body = req.postDataJSON() || {};
      const role = body.pin === "0000" ? "guest" : (opts.role || "admin");
      state.role = role;
      return json(200, {
        token: role + "-token",
        expires_at: Date.now() + 12 * 3600 * 1000,
        role,
        user: { id: role, first_name: role === "guest" ? "Guest" : "Admin", last_name: "", email: null, role },
      });
    }
    if (pathName === "/data" && method === "GET") {
      return json(200, dataPayload(state.role, state.prefs, state.personalPins));
    }
    if (pathName === "/preferences") {
      state.prefCalls.push({ method, path: pathName });
      if (state.role === "guest") return json(403, { error: "guest_read_only" });
      const body = method === "GET" ? {} : (req.postDataJSON() || {});
      if (method === "PATCH" || method === "PUT") {
        state.writes.push({ method, path: pathName, body });
        const incoming = body.preferences && typeof body.preferences === "object" ? body.preferences : body;
        state.prefs = Object.assign({}, state.prefs, incoming);
      }
      return json(200, { ok: true, preferences: state.prefs, updated_at: "2026-12-25T16:00:00Z" });
    }
    if (pathName === "/personal-pins" && method === "POST") {
      state.personalCalls.push({ method, path: pathName });
      if (state.role === "guest") return json(403, { error: "guest_read_only" });
      const body = req.postDataJSON() || {};
      const pin = Object.assign({
        id: "pp-new-" + (state.personalPins.length + 1),
        is_personal: true,
        personal_label: "Personal — Only visible to you",
      }, body, { place: body.place || body.label });
      state.personalPins.push(pin);
      state.writes.push({ method, path: pathName, body });
      return json(201, { ok: true, pin });
    }
    const personalId = /^\/personal-pins\/([^/]+)$/.exec(pathName);
    if (personalId && method === "DELETE") {
      state.personalCalls.push({ method, path: pathName });
      if (state.role === "guest") return json(403, { error: "guest_read_only" });
      state.personalPins = state.personalPins.filter((p) => p.id !== personalId[1]);
      state.writes.push({ method, path: pathName });
      return json(200, { ok: true, id: personalId[1] });
    }
    if (pathName.includes("/admin/submissions")) return json(200, { submissions: [], pending_count: 0 });
    if (pathName === "/coe_parks") return json(200, { parks: [], plotted_count: 0, total_count: 0 });
    if (pathName.includes("/admin/reports") || pathName.includes("/reports/") || pathName.includes("/badges/me") || pathName.includes("/admin/call-queue") || pathName.includes("/admin/users")) {
      return json(200, { ok: true, reports: [], badges: [], parks: [], queue: [], users: [] });
    }
    return json(404, { error: "not_found" });
  });
  return state;
}

async function openVisitedMap(page) {
  const btn = page.locator("#visitedMapBtn");
  if (await btn.isVisible()) await btn.click();
  else {
    await openAppMenu(page);
    await page.locator("#menuVisitedMap").click();
  }
  await expect(page.locator("#visitedMapView")).toBeVisible();
}

async function openParkDetails(page) {
  await openPinsDrawer(page);
  const card = page.locator('#list details.pin[data-pin="70"]');
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  await expect(card).toHaveJSProperty("open", true);
  if (isDesktopViewport(page)) {
    await card.locator("summary.pinhead").click();
    const marker = page.locator('#mainLeaflet .mpin[data-key="m70"], #pinLayer .mpin[data-key="m70"]').first();
    if (await marker.count()) await marker.click();
  }
  return detailsRoot(page);
}

test("My Visited Map renders 50 states, AK/HI insets, 13 provinces, and union progress", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockVisitedApi(page, {
    prefs: { visited_states: ["TX", "BC"] },
    personalPins: [VISITED_PIN],
  });
  await unlock(page, { keepDrawerClosed: true });
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.17");
  await openVisitedMap(page);
  await expect(page.locator("#visitedPrivacyBadge")).toContainText("Private to your account");
  await expect(page.locator("#visitedMapCaption")).toBeVisible();
  await expect(page.locator("#visitedMapCaption")).toHaveText("Your digital RV sticker map — track every state and province your rig has rolled through. Zoom in and tap any state to place or peel off its sticker.");
  await expect(page.locator("#visitedMapCounter")).toHaveText("2 of 50 States · 1 of 13 Provinces Visited");
  await expect(page.locator('#visitedRegionPills [data-region="West"]')).toHaveText("West 1/13");
  await expect(page.locator('#visitedRegionPills [data-region="Midwest"]')).toHaveText("Midwest 0/12");
  await expect(page.locator('#visitedRegionPills [data-region="South"]')).toHaveText("South 1/16");
  await expect(page.locator('#visitedRegionPills [data-region="Northeast"]')).toHaveText("Northeast 0/9");
  await expect(page.locator('#visitedRegionPills [data-region="Canada"]')).toHaveText("Canada 1/13");
  const us = ["AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY"];
  for (const code of us) {
    await expect(page.locator('#visitedMapSvg .vm-shape[data-code="' + code + '"]')).toHaveCount(1);
  }
  for (const code of ["AB","BC","MB","NB","NL","NS","NT","NU","ON","PE","QC","SK","YT"]) {
    await expect(page.locator('#visitedMapSvg .vm-shape[data-code="' + code + '"]')).toHaveCount(1);
  }
  await expect(page.locator("#visitedMapSvg .vm-inset")).toHaveCount(2);
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="TX"]')).toHaveClass(/visited/);
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="CO"]')).toHaveClass(/visited/);
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="BC"]')).toHaveClass(/visited/);
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="AK"]')).toHaveClass(/unvisited/);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("tapping a state toggles its sticker and PATCHes visited_states", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockVisitedApi(page, { prefs: { visited_states: ["TX"] } });
  await unlock(page, { keepDrawerClosed: true });
  await openVisitedMap(page);
  await expect(page.locator("#visitedStateCard")).toHaveCount(0);
  await expect(page.locator("#visitedCatchUpBtn")).toHaveCount(0);
  await page.locator('#visitedMapSvg .vm-shape[data-code="CO"]').click();
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="CO"]')).toHaveClass(/visited/);
  await expect(page.locator("#visitedMapCounter")).toHaveText("2 of 50 States · 0 of 13 Provinces Visited");
  await expect.poll(() => state.writes.filter((w) => w.path === "/preferences").length).toBeGreaterThan(0);
  const patch = state.writes.filter((w) => w.path === "/preferences").pop();
  expect(patch.body.preferences.visited_states.sort()).toEqual(["CO", "TX"]);
  await page.locator('#visitedMapSvg .vm-shape[data-code="TX"]').click();
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="TX"]')).toHaveClass(/unvisited/);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("a state with a logged stop stays stickered and the map fills the modal", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockVisitedApi(page, { prefs: { visited_states: [] }, personalPins: [VISITED_PIN] });
  await unlock(page, { keepDrawerClosed: true });
  await openVisitedMap(page);
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="CO"]')).toHaveClass(/visited/);
  await expect(page.locator("#visitedStateCard")).toHaveCount(0);
  const layout = await page.evaluate(() => {
    const body = document.querySelector(".visited-map-body");
    const stage = document.querySelector(".visited-map-stage");
    return {
      bodyW: body.getBoundingClientRect().width,
      stageW: stage.getBoundingClientRect().width,
      cols: getComputedStyle(body).gridTemplateColumns,
    };
  });
  expect(layout.stageW).toBeGreaterThan(layout.bodyW * 0.98);
  expect(layout.cols.split(" ").length).toBe(1);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Mark as Visited on a shared park creates and removes a linked personal pin", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockVisitedApi(page, { prefs: {}, personalPins: [] });
  await unlock(page, { keepDrawerClosed: true });
  await openPinsDrawer(page);
  const card = page.locator('#list details.pin[data-pin="70"]');
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  const root = detailsRoot(page);
  if (isDesktopViewport(page)) {
    await revealMapPin(page, "m70");
    await page.locator('#mainLeaflet .mpin[data-key="m70"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
  }
  const host = isDesktopViewport(page) ? page.locator("#pinDetailsPanel") : card;
  const btn = host.locator(".mark-visited-btn").first();
  await expect(btn).toHaveText("Mark as Visited");
  await btn.click();
  await expect.poll(() => state.writes.filter((w) => w.path === "/personal-pins" && w.method === "POST").length).toBe(1);
  const post = state.writes.find((w) => w.path === "/personal-pins" && w.method === "POST");
  expect(post.body.state_code).toBe("TX");
  expect(post.body.source_pin_key).toBe("pin-70");
  expect(post.body.visited_date).toMatch(/^\d{4}-\d{2}$/);
  expect(post.body.tags).toContain("visited");
  if (isDesktopViewport(page)) {
    await expect(page.locator("#pinDetailsPanel .mark-visited-btn")).toHaveText("Visited ✓");
    await page.locator("#pinDetailsPanel .mark-visited-btn").click();
  } else {
    await expect(card.locator(".mark-visited-btn")).toHaveText("Visited ✓");
    await card.locator(".mark-visited-btn").click();
  }
  await expect.poll(() => state.writes.filter((w) => w.method === "DELETE").length).toBe(1);
  expect(state.personalPins.length).toBe(0);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Visited States overlay toggles without blocking pin clicks", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockVisitedApi(page, { prefs: { visited_states: ["TX"] }, personalPins: [] });
  await unlock(page, { keepDrawerClosed: true });
  await openMapLayers(page);
  const visitedCheck = page.locator('#mapLayersPanel:not([hidden]) #mapLayersList .map-filter-opt[data-legend="visited"] input, #mapFiltersPanel:not([hidden]) #mapLayersListPhone .map-filter-opt[data-legend="visited"] input').locator("visible=true").first();
  await expect(visitedCheck).toBeVisible();
  await visitedCheck.check();
  await expect(page.locator("#visitedStatesToggle")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#mainLeaflet .leaflet-visitedStatesPane-pane path, #mainLeaflet .leaflet-pane path").first()).toBeVisible();
  await page.evaluate(() => { if (typeof closeMapToolsPanels === "function") closeMapToolsPanels(); });
  await revealMapPin(page, "m70");
  await page.locator('#mainLeaflet .mpin[data-key="m70"]').click();
  if (isDesktopViewport(page)) await expect(page.locator("#pinDetailsPanel")).toBeVisible();
  else await expect(page.locator("#mapTip")).toBeVisible();
  await openMapLayers(page);
  await page.locator('#mapLayersPanel:not([hidden]) #mapLayersList .map-filter-opt[data-legend="visited"] input, #mapFiltersPanel:not([hidden]) #mapLayersListPhone .map-filter-opt[data-legend="visited"] input').locator("visible=true").first().uncheck();
  await expect(page.locator("#visitedStatesToggle")).toHaveAttribute("aria-pressed", "false");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("guest preview never calls /preferences or /personal-pins", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockVisitedApi(page, { role: "guest" });
  await unlock(page, { pin: "0000", keepDrawerClosed: true });
  await expect(page.locator("#guestBadge")).toHaveText("Guest (read-only)");
  await openVisitedMap(page);
  await expect(page.locator("#visitedGuestNote")).toBeVisible();
  await page.locator('#visitedMapSvg .vm-shape[data-code="TX"]').click();
  await page.locator("#visitedMapClose").click();
  await expect(page.locator("#visitedMapView")).toBeHidden();
  await openPinsDrawer(page);
  const card = page.locator('#list details.pin[data-pin="70"]');
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  await expect(card.locator(".mark-visited-btn")).toHaveCount(0);
  await page.waitForTimeout(400);
  expect(state.prefCalls).toEqual([]);
  expect(state.personalCalls).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});
