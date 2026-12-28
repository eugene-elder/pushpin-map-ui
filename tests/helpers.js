const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const MOCK_DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: [
      { color: "Green", hex: "#2e7d32" },
      { color: "Orange", hex: "#ef6c00" },
      { color: "Blue", hex: "#1565c0" },
    ],
    pins: [
      {
        number: 1,
        place: "Test Park",
        region: "TX",
        color: "Blue",
        status: "confirmed",
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

async function mockTiles(page) {
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
}

async function mockApi(page, data, coe, opts) {
  const payload = JSON.parse(JSON.stringify(data || MOCK_DATA));
  const role = opts && opts.role;
  let prefs = payload.user_preferences && typeof payload.user_preferences === "object"
    ? Object.assign({}, payload.user_preferences)
    : {};
  await mockTiles(page);
  await page.route("https://i.ytimg.com/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await page.route("https://eugene-elder.github.io/pushpin-map-ui/**", async (route) => {
    const url = route.request().url();
    if (url.includes("pin-map-icon")) {
      return route.fulfill({ status: 200, contentType: "image/png", path: "pin-map-icon-v2.png" });
    }
    if (url.includes("manifest.webmanifest")) {
      return route.fulfill({ status: 200, contentType: "application/manifest+json", path: "manifest.webmanifest" });
    }
    return route.continue();
  });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const url = route.request().url();
    if (url.split("?")[0].endsWith("/unlock") || url.split("?")[0].endsWith("/auth/login")) {
      const reqBody = route.request().postDataJSON() || {};
      const body = { token: "test-token", expires_at: Date.now() + 12 * 60 * 60 * 1000 };
      if (url.endsWith("/auth/login")) {
        body.role = "viewer";
        body.user = { id: "user-1", first_name: "Pat", last_name: "Driver", email: reqBody.email || null, role: "viewer" };
      } else if (role) {
        body.role = role;
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    }
    if (url.split("?")[0].endsWith("/data")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    }
    if (url.split("?")[0].endsWith("/preferences")) {
      if (role === "guest") {
        return route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({ error: "guest_read_only" }),
        });
      }
      const method = route.request().method();
      if (method === "PATCH" || method === "PUT") {
        const body = route.request().postDataJSON() || {};
        const incoming = body.preferences && typeof body.preferences === "object" ? body.preferences : body;
        prefs = Object.assign({}, prefs, incoming);
        if (incoming.rig && typeof incoming.rig === "object") {
          prefs.rig = Object.assign({}, prefs.rig || {}, incoming.rig);
        }
        payload.user_preferences = prefs;
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, preferences: prefs, updated_at: "2026-12-25T16:00:00Z" }),
      });
    }
    if (url.split("?")[0].endsWith("/coe_parks") || url.split("?")[0].endsWith("/coe")) {
      if (!coe) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ parks: [], plotted_count: 0, total_count: 0 }) });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(coe),
      });
    }
    if (url.includes("/admin/submissions")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ submissions: [], pending_count: 0 }),
      });
    }
    if (url.includes("/admin/users") && route.request().method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ users: [] }),
      });
    }
    if (url.includes("/admin/reports") || url.includes("/reports/stay-away") || url.includes("/reports/post-stay") || url.includes("/badges/me") || url.includes("/admin/call-queue")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, reports: [], badges: [], parks: [], queue: [] }),
      });
    }
    if (url.includes("/pin-geometry")) {
      const parsed = new URL(url);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          collection: parsed.searchParams.get("collection") || "pins",
          number: parsed.searchParams.get("number"),
        }),
      });
    }
    if (url.includes("/satellite/")) {
      return route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
    }
    if (url.split("?")[0].endsWith("/client-error")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found" }) });
  });
}

function sseFrame(event, data) {
  return "event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n";
}

function defaultRecalcSseBody(reqBody, pin) {
  const steps = [
    ["satellite", "Satellite thumbnail refreshed for the new pin location."],
    ["routes", "Highway-to-entrance approaches and swept path were recalculated."],
    ["bridges", "Bridge clearances and weight limits were checked."],
    ["railroads", "Railroad and train-horn check finished."],
    ["videos", "YouTube video lookup finished."],
    ["nearby", "Nearby big-rig RV parks within 25 miles were refreshed."],
  ];
  let body = "";
  steps.forEach(([step, summary]) => {
    body += sseFrame("step", { step, status: "running" });
    body += sseFrame("step", { step, status: "done", summary });
  });
  body += sseFrame("commit", { status: "running" });
  body += sseFrame("commit", { status: "done", summary: "Moved pin saved." });
  body += sseFrame("complete", {
    committed: true,
    pin: pin || {
      lat: reqBody.lat,
      lon: reqBody.lon,
      needs_reverification: true,
    },
    background: { message: "Full AI & video review queued on the server — usually completes within ~60 minutes" },
    updated_at: "2026-12-27T16:00:00Z",
  });
  return body;
}

async function mockRecalcMoved(page, captured, opts) {
  captured = captured || { posts: [] };
  opts = opts || {};
  await page.route("https://pinmap-service.eugene-elder.workers.dev/api/pins/recalc-moved", async (route) => {
    const req = route.request();
    const body = req.postDataJSON() || {};
    captured.posts.push({
      method: req.method(),
      headers: req.headers(),
      body,
    });
    if (opts.delayMs) await new Promise((resolve) => setTimeout(resolve, opts.delayMs));
    if (opts.status === 409) {
      return route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify(opts.body || { error: "conflict", message: "This pin was updated by someone else." }),
      });
    }
    if (opts.status && opts.status !== 200) {
      return route.fulfill({
        status: opts.status,
        contentType: "application/json",
        body: JSON.stringify(opts.body || { error: "bad_save" }),
      });
    }
    const pin = Object.assign({}, opts.pin || {}, {
      lat: body.lat,
      lon: body.lon,
      needs_reverification: true,
    });
    return route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      headers: { "Cache-Control": "no-store" },
      body: opts.sseBody || defaultRecalcSseBody(body, pin),
    });
  });
  return captured;
}

async function acceptDisclaimerIfOpen(page) {
  const gate = page.locator("#disclaimerGate");
  if (!(await gate.count())) return;
  if (await page.locator("#app").isVisible().catch(() => false)) return;
  const splash = page.locator("#launchSplash");
  if (await splash.isVisible().catch(() => false) && !(await gate.isVisible().catch(() => false))) return;
  const signIn = page.locator("#signInPin");
  const deadline = Date.now() + 8000;
  let signInSeenAt = 0;
  while (Date.now() < deadline) {
    if (await gate.isVisible().catch(() => false)) break;
    if (await page.locator("#app").isVisible().catch(() => false)) return;
    if (await signIn.isVisible().catch(() => false)) {
      if (!signInSeenAt) signInSeenAt = Date.now();
      // The gate loads its splash image asynchronously and can appear just after sign-in.
      if (Date.now() - signInSeenAt >= 700) return;
    }
    await page.waitForTimeout(100);
  }
  if (!(await gate.isVisible().catch(() => false))) return;
  await page.locator("#disclaimerCheck").check();
  await expectAgreeEnabled(page);
  await page.locator("#disclaimerAgree").click();
  await gate.waitFor({ state: "hidden" });
}

async function expectAgreeEnabled(page) {
  const btn = page.locator("#disclaimerAgree");
  if (await btn.count()) await btn.waitFor({ state: "visible" });
}

async function dismissLaunchSplash(page) {
  await acceptDisclaimerIfOpen(page);
  const splash = page.locator("#launchSplash");
  if (!(await splash.count())) return;
  await page.waitForFunction(() => {
    const el = document.getElementById("launchSplash");
    if (!el) return true;
    if (el.classList.contains("fade")) return true;
    return !!(el.dataset.splashId || el.style.backgroundImage);
  }, null, { timeout: 5000 }).catch(() => {});
  if (await splash.isVisible().catch(() => false)) {
    await splash.click({ force: true }).catch(() => {});
  }
  await splash.waitFor({ state: "hidden", timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(120);
  if (await splash.isVisible().catch(() => false)) {
    await splash.click({ force: true }).catch(() => {});
    await splash.waitFor({ state: "hidden", timeout: 3000 }).catch(() => {});
  }
  await acceptDisclaimerIfOpen(page);
}

async function enterPin(page, digits) {
  await dismissLaunchSplash(page);
  await acceptDisclaimerIfOpen(page);
  const pin = page.locator("#signInPin");
  await pin.waitFor({ state: "visible" });
  await pin.fill(String(digits || "1234"));
  await acceptDisclaimerIfOpen(page);
  await page.locator("#signInSubmit").click();
}

async function dismissRigWizardIfOpen(page) {
  const wiz = page.locator("#rigWizard");
  if (await wiz.isVisible()) {
    await page.evaluate(() => {
      const skip = document.getElementById("wizSkip");
      if (skip) skip.click();
    });
    await wiz.waitFor({ state: "hidden" });
  }
}

async function openPinsDrawer(page) {
  const toggle = page.locator("#pinsDrawerToggle");
  await toggle.waitFor({ state: "visible" });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await page.locator("#pinsDrawer[data-open='true']").waitFor({ state: "visible" });
}

async function closePinsDrawer(page) {
  const toggle = page.locator("#pinsDrawerToggle");
  if ((await toggle.getAttribute("aria-expanded")) === "true") {
    const close = page.locator("#pinsDrawerClose");
    if (await close.isVisible()) await close.click();
    else await toggle.click();
  }
  await page.locator("#pinsDrawer[data-open='false']").waitFor({ state: "attached" });
}

async function useOutlineMap(page) {
  const toggle = page.locator("#pinsDrawerToggle");
  const wasOpen = (await toggle.getAttribute("aria-expanded")) === "true";
  if (wasOpen) await closePinsDrawer(page);
  await page.locator("#layerOutlineBtn").click();
  await page.locator("#usmap").waitFor({ state: "visible" });
  if (wasOpen) await openPinsDrawer(page);
}

async function unlock(page, opts) {
  opts = opts || {};
  await page.goto("/app.html");
  await enterPin(page, opts.pin || "1234");
  await page.locator("#app").waitFor({ state: "visible" });
  if (!opts.keepWizard) await dismissRigWizardIfOpen(page);
  if (!opts.keepDrawerClosed && !(await page.locator("#rigWizard").isVisible())) await openPinsDrawer(page);
}

async function openAppMenu(page) {
  const btn = page.locator("#appMenuBtn");
  await btn.waitFor({ state: "visible" });
  if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
  await page.locator("#appMenuPanel").waitFor({ state: "visible" });
}

async function clickLock(page) {
  await openAppMenu(page);
  await page.locator("#lock").click();
}

async function expandSettingsSections(page) {
  const headers = page.locator("#settingsDrawer .set-group:not(.hidden) > .set-sec-h");
  const n = await headers.count();
  for (let i = 0; i < n; i++) {
    const header = headers.nth(i);
    if (!(await header.isVisible())) continue;
    if ((await header.getAttribute("aria-expanded")) !== "true") await header.click();
  }
}

async function openSettings(page, opts) {
  opts = opts || {};
  if (await page.locator("#appMenuBtn").isVisible()) {
    await openAppMenu(page);
    await page.locator("#menuSettings").click();
  } else {
    await page.locator("#dockSettings").click();
  }
  await page.locator("#settingsDrawer.open").waitFor({ state: "visible" });
  if (opts.expand !== false) await expandSettingsSections(page);
}

function attachConsoleGuard(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    // Local test origin is not GitHub Pages, so the absolute apple-touch-icon URLs trip CSP.
    if (/pin-map-icon-v2\.png/.test(text) && /Content Security Policy/.test(text)) return;
    errors.push(text);
  });
  return errors;
}

async function assertNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const drawer = document.getElementById("settingsDrawer");
    const body = drawer && drawer.querySelector(".drawer-body");
    const alert = document.getElementById("rigAlert");
    const alertBody = alert && alert.querySelector(".rig-alert-body");
    const edit = document.getElementById("editPinModal");
    const editBody = edit && edit.querySelector(".edit-pin-body");
    return {
      page: doc.scrollWidth - doc.clientWidth,
      drawer: drawer ? drawer.scrollWidth - drawer.clientWidth : 0,
      body: body ? body.scrollWidth - body.clientWidth : 0,
      alert: alert && !alert.classList.contains("hidden") ? alert.scrollWidth - alert.clientWidth : 0,
      alertBody: alertBody ? alertBody.scrollWidth - alertBody.clientWidth : 0,
      edit: edit && !edit.classList.contains("hidden") ? edit.scrollWidth - edit.clientWidth : 0,
      editBody: editBody && edit && !edit.classList.contains("hidden") ? editBody.scrollWidth - editBody.clientWidth : 0,
    };
  });
  if (overflow.page > 1 || overflow.drawer > 1 || overflow.body > 1 || overflow.alert > 1 || overflow.alertBody > 1 || overflow.edit > 1 || overflow.editBody > 1) {
    throw new Error("Horizontal overflow: " + JSON.stringify(overflow));
  }
}

function isDesktopViewport(page) {
  const vp = page.viewportSize();
  return !vp || vp.width >= 768;
}

function detailsRoot(page) {
  return isDesktopViewport(page) ? page.locator("#pinDetailsPanel") : page.locator("#mapTip");
}

async function ensureCoeLayerOn(page) {
  const btn = page.locator("#showCoe");
  if (!(await btn.count())) return;
  if ((await btn.getAttribute("aria-pressed")) !== "true") await btn.click();
  await btn.waitFor({ state: "visible" });
  for (let i = 0; i < 20; i++) {
    if ((await btn.getAttribute("aria-pressed")) === "true") return;
    await page.waitForTimeout(100);
  }
}

async function unclusterMapPins(page) {
  await page.evaluate(() => {
    if (typeof mainMapIsLeaflet === "function" && mainMapIsLeaflet() && window.mainLeaflet && mainLeaflet.getZoom() < 7) {
      mainLeaflet.setZoom(7, { animate: false });
    }
  });
  await page.waitForTimeout(260);
}

async function showAllStatuses(page) {
  await openPinsDrawer(page);
  if ((await page.locator("#statusTrigger").getAttribute("aria-expanded")) !== "true") {
    await page.locator("#statusTrigger").click();
  }
  await page.locator("#statusAll").click();
}

async function dismissMapTip(page) {
  const tip = page.locator("#mapTip");
  if (await tip.evaluate((el) => el.classList.contains("hidden"))) return;
  const dismiss = await page.evaluate(() => {
    const map = document.getElementById("mainLeaflet").getBoundingClientRect();
    const tipEl = document.getElementById("mapTip").getBoundingClientRect();
    const candidates = [
      [map.right - 16, map.top + 16],
      [map.right - 16, map.bottom - 90],
      [map.left + 16, map.bottom - 90],
      [map.left + 16, map.top + 16],
    ];
    for (const [x, y] of candidates) {
      if (x < tipEl.left || x > tipEl.right || y < tipEl.top || y > tipEl.bottom) {
        return { x: x - map.left, y: y - map.top };
      }
    }
    return { x: map.width - 16, y: 16 };
  });
  await page.locator("#mainLeaflet").click({ position: dismiss });
}

async function showStayAwayStatus(page) {
  await openPinsDrawer(page);
  if ((await page.locator("#statusTrigger").getAttribute("aria-expanded")) !== "true") {
    await page.locator("#statusTrigger").click();
  }
  const box = page.locator('#statusOptions input[type=checkbox][value="stay_away"]');
  if (!(await box.isChecked())) await box.check();
}

async function revealMapPin(page, key) {
  const marker = page.locator(`.mpin[data-key="${key}"]`);
  if (await marker.count() && await marker.first().isVisible()) {
    const box = await marker.first().boundingBox();
    const vp = page.viewportSize();
    if (box && vp && box.x + box.width > 0 && box.y + box.height > 0 && box.x < vp.width && box.y < vp.height) {
      return marker.first();
    }
  }
  await page.evaluate((pinKey) => {
    const pools = [];
    if (typeof allPins === "function") pools.push(...allPins());
    if (typeof stayAwayPins === "function") pools.push(...stayAwayPins());
    if (typeof draftPins === "function") pools.push(...draftPins());
    if (typeof coeParks === "function") pools.push(...coeParks());
    const hit = pools.find((p) => {
      if (!p) return false;
      if (typeof pinKey === "function" && pinKey(p) === pinKey) return true;
      if (p.key === pinKey) return true;
      if (p.layer === "btbt") return "b" + p.number === pinKey;
      if (p.layer === "coe") return "c" + (p.id || p.facility_id) === pinKey;
      return p.number != null && "m" + p.number === pinKey;
    });
    if (!hit || !Number.isFinite(Number(hit.lat)) || !Number.isFinite(Number(hit.lon))) return;
    const lat = Number(hit.lat), lon = Number(hit.lon);
    if (typeof mainMapIsLeaflet === "function" && mainMapIsLeaflet() && window.mainLeaflet) {
      mainLeaflet.setView([lat, lon], Math.max(mainLeaflet.getZoom(), 9), { animate: false });
      return;
    }
    if (typeof setView === "function" && typeof project === "function" && typeof PROJ !== "undefined") {
      const w = PROJ.W / 16;
      const h = w * PROJ.H / PROJ.W;
      const [x, y] = project(lat, lon);
      setView({ x: x - w / 2, y: y - h / 2, w });
    }
  }, key);
  await marker.first().waitFor({ state: "attached", timeout: 8000 });
  return marker.first();
}

async function expandFirstWarning(page) {
  if (!isDesktopViewport(page)) return page.locator("#rigAlert");
  const toggle = page.locator("#pinDetailsPanel .pin-warn-toggle");
  await toggle.waitFor({ state: "visible" });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  return page.locator("#pinDetailsPanel .pin-warn-expands");
}

async function openMapFilters(page) {
  const width = (page.viewportSize() && page.viewportSize().width) || 1366;
  const btn = width <= 767 ? page.locator("#filtersLayersBtn") : page.locator("#mapFiltersBtn");
  if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
  await page.locator("#mapFiltersPanel").waitFor({ state: "visible" });
}

async function openMapLayers(page) {
  const width = (page.viewportSize() && page.viewportSize().width) || 1366;
  if (width <= 767) {
    await openMapFilters(page);
    return;
  }
  const btn = page.locator("#mapLayersBtn");
  if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
  await page.locator("#mapLayersPanel").waitFor({ state: "visible" });
}

async function movePinCoordText(page) {
  const group = page.locator("#editModeGroup");
  const lat = await group.getAttribute("data-lat");
  const lon = await group.getAttribute("data-lon");
  return "Lat " + lat + " · Lon " + lon;
}

async function assertTouchTargets(page, selectors) {
  for (const sel of selectors) {
    const box = await page.locator(sel).boundingBox();
    if (!box) throw new Error("Missing touch target " + sel);
    if (box.height < 44 || box.width < 44) {
      throw new Error(sel + " touch target " + Math.round(box.width) + "x" + Math.round(box.height) + " is under 44px");
    }
  }
}

module.exports = {
  mockApi,
  mockTiles,
  mockRecalcMoved,
  sseFrame,
  defaultRecalcSseBody,
  unlock,
  enterPin,
  dismissLaunchSplash,
  acceptDisclaimerIfOpen,
  openAppMenu,
  clickLock,
  dismissRigWizardIfOpen,
  openSettings,
  expandSettingsSections,
  openPinsDrawer,
  closePinsDrawer,
  useOutlineMap,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  assertTouchTargets,
  isDesktopViewport,
  detailsRoot,
  expandFirstWarning,
  revealMapPin,
  ensureCoeLayerOn,
  unclusterMapPins,
  showAllStatuses,
  showStayAwayStatus,
  dismissMapTip,
  openMapFilters,
  openMapLayers,
  movePinCoordText,
};
