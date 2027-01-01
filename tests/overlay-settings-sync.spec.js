const { test, expect } = require("@playwright/test");
const h = require("./helpers");

async function signIn(page, server) {
  const data = {
    pins: {
      updated_at: "2027-01-01T12:00:00Z",
      legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
      pins: [{ number: 1, place: "Test Park", region: "TX", color: "Blue", meaning: "Locations", status: "confirmed", lat: 31, lon: -99, is_rv_park: true }]
    },
    watched: {}
  };
  await h.mockApi(page, data);
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,OPTIONS" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (path === "/data") {
      return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ ...data, user_preferences: server.prefs }) });
    }
    if (path === "/preferences") {
      if (req.method() === "PATCH") {
        const body = req.postDataJSON();
        server.writes.push(body.preferences);
        Object.assign(server.prefs, body.preferences);
      }
      return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ ok: true, preferences: server.prefs }) });
    }
    return route.fallback();
  });
  await page.goto("/app.html");
  await h.dismissLaunchSplash(page);
  await page.locator("#signInEmail").fill("pat.driver@example.com");
  await h.enterPin(page, "1234");
  await page.locator("#app").waitFor({ state: "visible" });
  await h.dismissRigWizardIfOpen(page);
  await h.closePinsDrawer(page);
}

test("overlay startup switches sync to a fresh session for the same user", async ({ browser, baseURL }) => {
  const server = { prefs: {}, writes: [] };
  const controls = [
    ["#setStartBridgeHazards", "startBridgeHazards", "#mapBridgeBtn"],
    ["#setStartApproachRoutes", "startApproachRoutes", "#mainTurningToggle"],
    ["#setStartRoutes", "startRoutes", "#mapRoutesBtn"]
  ];
  const first = await browser.newContext({ baseURL, viewport: { width: 1366, height: 1024 } });
  const second = await browser.newContext({ baseURL, viewport: { width: 1366, height: 1024 } });
  const errors = [];
  try {
    const page = await first.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await signIn(page, server);
    await h.openSettings(page);
    for (const [setting, key] of controls) {
      await expect(page.locator(setting)).toBeChecked();
      await page.locator(setting).uncheck();
      await expect.poll(() => server.prefs[key]).toBe(false);
    }
    await page.locator("#setClose").click();
    await expect(page.locator("#mapRoutesBtn")).toHaveAttribute("aria-pressed", "true");

    const fresh = await second.newPage();
    fresh.on("pageerror", e => errors.push(e.message));
    await signIn(fresh, server);
    await fresh.evaluate(() => { mainLeaflet.setView([31, -99], 14, { animate: false }); renderMainLeaflet(); });
    for (const [, , button] of controls) await expect(fresh.locator(button)).toHaveAttribute("aria-pressed", "false");
    expect(await fresh.evaluate(() => [bridgesLayerPref, mainApproachesOn, mainRoutesOn])).toEqual(["off", false, false]);
    await h.openSettings(fresh);
    for (const [setting] of controls) await expect(fresh.locator(setting)).not.toBeChecked();
    expect(errors).toEqual([]);
  } finally {
    await first.close();
    await second.close();
  }
});
