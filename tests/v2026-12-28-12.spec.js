const { test, expect } = require("@playwright/test");
const { mockApi, enterPin, dismissLaunchSplash, acceptDisclaimerIfOpen } = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-29T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      { number: 1, place: "Test Park", region: "TX", color: "Blue", status: "confirmed", lat: 31.0, lon: -99.0, is_rv_park: true },
      { number: 2, place: "Second Park", region: "OK", color: "Blue", status: "confirmed", lat: 35.0, lon: -97.0, is_rv_park: true },
    ],
  },
  watched: {},
};

async function submitPin(page) {
  await dismissLaunchSplash(page);
  await acceptDisclaimerIfOpen(page);
  await page.locator("#signInPin").fill("1234");
  await acceptDisclaimerIfOpen(page);
  await page.evaluate(() => {
    window.__ov = { submit: null, shown: null, hidden: null };
    document.getElementById("signInForm").addEventListener("submit", () => { window.__ov.submit = performance.now(); }, true);
    const ov = document.getElementById("mapLoadOverlay");
    setInterval(() => {
      const vis = !ov.classList.contains("hidden");
      if (vis && window.__ov.shown === null) window.__ov.shown = performance.now();
      if (!vis && window.__ov.shown !== null && window.__ov.hidden === null) {
        window.__ov.hidden = performance.now();
        window.__ov.markersAtHide = document.querySelectorAll(".mpin, .leaflet-marker-icon, .pin-cluster").length;
      }
    }, 10);
  });
  await page.locator("#signInSubmit").click();
}

test.describe("HDT Pin Map v2026.12.28.12 loading screen and rig wizard", () => {
  test("loading overlay appears within 100 ms of PIN submit and leaves once the map is ready", async ({ page }) => {
    await mockApi(page, DATA);
    await page.goto("/app.html");
    await submitPin(page);
    await expect.poll(() => page.evaluate(() => window.__ov.shown)).not.toBeNull();
    const shown = await page.evaluate(() => window.__ov);
    expect(shown.shown - shown.submit).toBeLessThan(100);
    await expect.poll(() => page.evaluate(() => window.__ov.hidden), { timeout: 30000 }).not.toBeNull();
    const done = await page.evaluate(() => window.__ov);
    expect(done.markersAtHide).toBeGreaterThan(0);
    await expect(page.locator("#mapLoadOverlay")).toBeHidden();
    await expect(page.locator("#app")).toBeVisible();
  });

  test("loading overlay shows Couldn't load the map and Retry when loading fails", async ({ page }) => {
    await mockApi(page, DATA);
    let fail = true;
    await page.route("https://pinmap-service.eugene-elder.workers.dev/data**", async (route) => {
      if (fail) return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "boom" }) });
      return route.fallback();
    });
    await page.goto("/app.html");
    await submitPin(page);
    await expect(page.locator("#mapLoadText")).toHaveText("Couldn\u2019t load the map", { timeout: 15000 });
    await expect(page.locator("#mapLoadRetry")).toBeVisible();
    fail = false;
    await page.locator("#mapLoadRetry").click();
    await expect(page.locator("#mapLoadOverlay")).toBeHidden({ timeout: 30000 });
    await expect(page.locator("#app")).toBeVisible();
  });

  test("rig wizard stays closed on a fresh device when the account already has rig values", async ({ page }) => {
    const data = Object.assign({}, DATA); // no user_preferences in /data, like the live lite payload
    await mockApi(page, data);
    await page.route("https://pinmap-service.eugene-elder.workers.dev/preferences", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      await new Promise((r) => setTimeout(r, 1500)); // slow preferences must not race the wizard
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, preferences: { rig: { rigLengthFt: 70, tractorLengthFt: 30, trailerLengthFt: 42, rigHeightInches: 159 } } }),
      });
    });
    await page.goto("/app.html");
    await page.evaluate(() => { localStorage.removeItem("pinmapRigWizard"); });
    await enterPin(page, "1234");
    await expect(page.locator("#app")).toBeVisible();
    await page.waitForTimeout(4000);
    const wiz = page.locator("#rigWizard");
    if (await wiz.count()) await expect(wiz).toBeHidden();
    const flag = await page.evaluate(() => localStorage.getItem("pinmapRigWizard"));
    expect(flag && JSON.parse(flag).status).toBe("done");
  });
});
