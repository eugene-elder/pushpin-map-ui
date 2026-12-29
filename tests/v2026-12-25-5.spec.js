const { test, expect } = require("@playwright/test");
const {
  mockTiles,
  unlock,
  enterPin,
  openAppMenu,
  openSettings,
  attachConsoleGuard,
  openPinsDrawer,
  clickLock,
  revealMapPin,
} = require("./helpers");

const VIDEO_PIN = {
  number: 1,
  place: "Sync Test Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  location_type: "commercial_rv_park",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
  hdt_videos: [
    {
      id: "vid-sync-1",
      title: "Sync park walkthrough",
      url: "https://www.youtube.com/watch?v=sync1",
      channel: "HDT Driver",
      published: "2026-12-01",
    },
  ],
};

const TRAIN_PIN = {
  number: 32,
  place: "Trackside Stop",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
  train_noise: true,
  train_noise_note: "Horns at the Oak Street crossing.",
};

function dataPayload(role, prefs, pins) {
  const payload = {
    pins: {
      updated_at: "2026-12-25T12:00:00Z",
      legend: [
        { color: "Green", hex: "#2e7d32", meaning: "Family" },
        { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      ],
      pins: pins || [VIDEO_PIN, TRAIN_PIN],
    },
    watched: {},
    personal_pins: [],
    role,
  };
  if (role !== "guest") {
    payload.user_preferences = prefs || {};
    payload.user_preferences_updated_at = prefs ? "2026-12-25T16:00:00Z" : null;
  }
  return payload;
}

async function mockAccountApi(page, opts) {
  opts = opts || {};
  const state = {
    role: opts.role || "admin",
    prefs: Object.assign({}, opts.prefs || {}),
    writes: [],
    prefCalls: [],
    pins: opts.pins || [VIDEO_PIN, TRAIN_PIN],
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
      return json(200, dataPayload(state.role, state.role === "guest" ? null : state.prefs, state.pins));
    }
    if (pathName === "/preferences") {
      state.prefCalls.push({ method, path: pathName });
      if (state.role === "guest") return json(403, { error: "guest_read_only" });
      const body = method === "GET" ? {} : (req.postDataJSON() || {});
      if (method === "PATCH" || method === "PUT") {
        state.writes.push({ method, path: pathName, body });
        const incoming = body.preferences && typeof body.preferences === "object" ? body.preferences : body;
        state.prefs = Object.assign({}, state.prefs, incoming);
        if (incoming.rig && typeof incoming.rig === "object") {
          state.prefs.rig = Object.assign({}, state.prefs.rig || {}, incoming.rig);
        }
      }
      return json(200, { ok: true, preferences: state.prefs, updated_at: "2026-12-25T16:00:00Z" });
    }
    if (pathName.includes("/admin/submissions")) return json(200, { submissions: [], pending_count: 0 });
    if (pathName.includes("/admin/reports") || pathName.includes("/reports/stay-away") || pathName.includes("/reports/post-stay") || pathName.includes("/badges/me") || pathName.includes("/admin/call-queue")) {
      return json(200, { ok: true, reports: [], badges: [], parks: [], queue: [], pending_count: 0 });
    }
    if (pathName === "/coe_parks") return json(200, { parks: [], plotted_count: 0, total_count: 0 });
    return json(404, { error: "not_found" });
  });
  return state;
}

async function openVideoCard(page) {
  await openPinsDrawer(page);
  const card = page.locator('#list details.pin[data-pin="1"]');
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  await expect(card).toHaveJSProperty("open", true);
  return card;
}

test("fresh unlock hydrates account preferences and keeps heard train-horn parks quiet", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.addInitScript(() => {
    window.__trainHornPlays = 0;
    const Orig = window.Audio;
    window.Audio = function (src) {
      const audio = new Orig(src);
      const play = audio.play.bind(audio);
      audio.play = function () {
        window.__trainHornPlays += 1;
        return play();
      };
      return audio;
    };
    window.Audio.prototype = Orig.prototype;
  });
  await mockAccountApi(page, {
    role: "admin",
    prefs: {
      rig: {
        tractorLengthFt: 28,
        trailerLengthFt: 40,
        rigLengthFt: 68,
        rigWidthFt: 8.5,
        rigHeightInches: 156,
        kingpinToAxleCenterFt: 30,
      },
      watched_videos: ["vid-sync-1"],
      disclaimer_version: "2026-12-25.2",
      train_horn_heard_pins: ["m32"],
      train_horn_explainer_seen: true,
      train_horn_enabled: true,
    },
  });
  await page.goto("/app.html");
  await enterPin(page, "1234");
  await page.locator("#app").waitFor({ state: "visible" });
  const wiz = page.locator("#rigWizard");
  if (await wiz.isVisible()) await page.locator("#wizSkip").click();

  await openSettings(page);
  await expect(page.locator("#setRigTractor")).toHaveValue("28");
  await expect(page.locator("#setRigTrailer")).toHaveValue("40");
  await expect(page.locator("#setRigLength")).toHaveValue("68");
  await expect(page.locator("#setTrainHornAlert")).toBeChecked();
  await page.locator("#setClose").click();

  const card = await openVideoCard(page);
  await expect(card.locator("#w_vid-sync-1")).toBeChecked();
  await page.locator("#pinsDrawerClose").click();

  await page.evaluate(() => mainLeaflet.setView([31, -99], 8));
  await revealMapPin(page, "m32");
  await page.locator('#mainLeaflet .mpin[data-key="m32"]').dispatchEvent("click");
  await expect(page.locator("#trainHornExplainer")).toBeHidden();
  expect(await page.evaluate(() => window.__trainHornPlays)).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem("pinmapDisclaimerVersion"))).toBe("2026-12-25.2");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapTrainHornHeardPins") || "[]"))).toContain("m32");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("rig, watched, train-horn, and reset each PATCH account preferences", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockAccountApi(page, { role: "admin", prefs: {} });
  await unlock(page, { keepDrawerClosed: true });

  await openSettings(page);
  await page.locator("#setRigLength").fill("74");
  await page.locator("#setRigLength").dispatchEvent("change");
  await expect.poll(() => state.writes.some((w) => w.body && w.body.preferences && w.body.preferences.rig && Number(w.body.preferences.rig.rigLengthFt) === 74)).toBeTruthy();

  await page.locator("#setTrainHornAlert").uncheck();
  await expect.poll(() => state.writes.some((w) => w.body && w.body.preferences && w.body.preferences.train_horn_enabled === false)).toBeTruthy();
  await page.locator("#setTrainHornAlert").check();
  await page.locator("#setClose").click();

  const card = await openVideoCard(page);
  await card.locator("#w_vid-sync-1").check();
  await expect.poll(() => state.writes.some((w) => w.body && w.body.preferences && Array.isArray(w.body.preferences.watched_videos) && w.body.preferences.watched_videos.includes("vid-sync-1"))).toBeTruthy();

  await page.evaluate(() => mainLeaflet.setView([31, -99], 8));
  await revealMapPin(page, "m32");
  await page.locator('#mainLeaflet .mpin[data-key="m32"]').dispatchEvent("click");
  await expect.poll(() => state.writes.some((w) => w.body && w.body.preferences && Array.isArray(w.body.preferences.train_horn_heard_pins) && w.body.preferences.train_horn_heard_pins.includes("m32"))).toBeTruthy();
  if (await page.locator("#trainHornExplainer").isVisible()) await page.locator("#trainHornExplainerOk").click();

  await openSettings(page);
  await page.locator("#setTrainHornExplainerReset").click();
  await expect.poll(() => state.writes.some((w) => {
    const prefs = w.body && w.body.preferences;
    return prefs && Array.isArray(prefs.train_horn_heard_pins) && prefs.train_horn_heard_pins.length === 0 && prefs.train_horn_explainer_seen === false;
  })).toBeTruthy();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("local disclaimer, rig, and watched videos migrate up when the account has none yet", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockAccountApi(page, { role: "admin", prefs: {} });
  await page.addInitScript(() => {
    localStorage.setItem("pinmapDisclaimerVersion", "2026-12-25.2");
    localStorage.setItem("pinmapSettings", JSON.stringify({
      tractorLengthFt: 29,
      trailerLengthFt: 41,
      rigLengthFt: 70,
      rigWidthFt: 8.5,
      rigHeightInches: 158,
      kingpinToAxleCenterFt: 32,
    }));
    localStorage.setItem("pinmapViewerWatched", JSON.stringify({ "vid-sync-1": { watched: true } }));
    localStorage.setItem("pinmapTrainHornHeardPins", JSON.stringify(["m32"]));
  });
  await unlock(page, { keepDrawerClosed: true });
  await expect.poll(() => state.writes.some((w) => {
    const prefs = w.body && w.body.preferences;
    return prefs
      && prefs.disclaimer_version === "2026-12-25.2"
      && prefs.rig && Number(prefs.rig.rigLengthFt) === 70;
  })).toBeTruthy();
  expect(state.writes.some((w) => {
    const prefs = w.body && w.body.preferences;
    return prefs && Array.isArray(prefs.watched_videos) && prefs.watched_videos.includes("vid-sync-1");
  })).toBeFalsy();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("locking clears per-user cache so the next sign-in does not inherit it", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockAccountApi(page, {
    role: "admin",
    prefs: {
      rig: { tractorLengthFt: 28, trailerLengthFt: 40, rigLengthFt: 68, rigWidthFt: 8.5, rigHeightInches: 156, kingpinToAxleCenterFt: 30 },
      watched_videos: ["vid-sync-1"],
      train_horn_heard_pins: ["m32"],
      train_horn_explainer_seen: true,
      train_horn_enabled: true,
      disclaimer_version: "2026-12-25.2",
    },
  });
  await unlock(page, { keepDrawerClosed: true });
  await openSettings(page);
  await expect(page.locator("#setRigLength")).toHaveValue("68");
  await page.locator("#setClose").click();

  await clickLock(page);
  await expect(page.locator("#lockBox")).toBeVisible();
  const leftover = await page.evaluate(() => ({
    settings: JSON.parse(localStorage.getItem("pinmapSettings") || "{}"),
    watched: localStorage.getItem("pinmapViewerWatched"),
    heard: localStorage.getItem("pinmapTrainHornHeardPins"),
    guestWatched: localStorage.getItem("pinmapGuestWatched"),
    theme: JSON.parse(localStorage.getItem("pinmapSettings") || "{}").theme,
  }));
  expect(leftover.settings.rigLengthFt).toBeUndefined();
  expect(leftover.watched).toBeNull();
  expect(leftover.heard).toBeNull();
  expect(leftover.guestWatched).toBeNull();

  state.prefs = {};
  await enterPin(page, "1234");
  await page.locator("#app").waitFor({ state: "visible" });
  const wiz = page.locator("#rigWizard");
  if (await wiz.isVisible()) await page.locator("#wizSkip").click();
  await openSettings(page);
  await expect(page.locator("#setRigLength")).toHaveValue("72");
  await page.locator("#setClose").click();
  const card = await openVideoCard(page);
  await expect(card.locator("#w_vid-sync-1")).not.toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem("pinmapTrainHornHeardPins") || "[]")).not.toContain("m32");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("guest session never calls /preferences", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockAccountApi(page, { role: "guest", prefs: {} });
  await unlock(page, { pin: "0000", keepDrawerClosed: true });
  await expect(page.locator("#guestBadge")).toHaveText("Guest (read-only)");
  await openSettings(page);
  await page.locator("#setRigLength").fill("73");
  await page.locator("#setRigLength").dispatchEvent("change");
  await page.locator("#setTrainHornAlert").uncheck();
  await page.locator("#setClose").click();
  const card = await openVideoCard(page);
  await card.locator("#w_vid-sync-1").check();
  await page.waitForTimeout(500);
  expect(state.prefCalls).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Help / About Device vs Shared Data explains account sync and device-only items", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockAccountApi(page, { role: "admin", prefs: {} });
  await unlock(page, { keepDrawerClosed: true });
  await openAppMenu(page);
  await page.locator("#menuHelpAbout").click();
  await expect(page.locator("#aboutModal")).toBeVisible();
  await expect(page.locator(".about-pv")).toContainText("Device vs. Shared Data");
  await expect(page.locator(".about-pv")).toContainText("Personal pins, My Rig, watched videos, disclaimer acceptance, and train-horn alerts sync across your devices under your account");
  await expect(page.locator(".about-pv")).toContainText("Sign-in and display choices stay on this device");
  await expect(page.locator("#aboutPrivacy")).toContainText("Synced across your phone, tablet, and desktop under your account");
  await expect(page.locator("#aboutPrivacy")).toContainText("My Rig information, watched-video checkmarks, disclaimer acceptance, and train-horn alert settings");
  await expect(page.locator("#aboutPrivacy")).toContainText("Saved on this device only");
  await expect(page.locator("#aboutPrivacy")).toContainText("cleared when you tap Lock");
  await expect(page.locator("#aboutPrivacy")).toContainText("theme and map view");
  await expect(page.locator("#aboutPrivacy")).toContainText("Shared community map");
  await expect(page.locator("#aboutPrivacy")).toContainText("Verified public HDT RV parks and Corps of Engineers campgrounds");
  await page.screenshot({ path: "/tmp/about-device-vs-shared.png", fullPage: false });
  expect(errors, errors.join("\n")).toEqual([]);
});
