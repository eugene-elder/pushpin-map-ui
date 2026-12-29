const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  closePinsDrawer,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-27T22:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Confirmed Gulf Park",
        region: "TX",
        color: "Blue",
        status: "confirmed",
        fit_verified: true,
        lat: 29.3,
        lon: -94.8,
        is_rv_park: true,
      },
      {
        number: 2,
        place: "Needs Review Ridge",
        region: "CO",
        color: "Blue",
        status: "best guess",
        fit_verified: false,
        lat: 39.74,
        lon: -104.99,
        is_rv_park: true,
      },
      {
        number: 3,
        place: "Too Small Lot",
        region: "AZ",
        color: "Blue",
        status: "no verified fit",
        fit_verified: false,
        lat: 33.45,
        lon: -112.07,
        is_rv_park: true,
      },
    ],
    stay_away: [
      {
        id: "SA1",
        name: "Steep Stay Away Lot",
        location: "Amarillo, TX",
        lat: 35.2,
        lon: -101.8,
        warning_reason: "Too sloped to level",
      },
    ],
  },
  watched: {},
};

async function boot(page) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1366, height: 1024 });
  await mockApi(page, DATA);
  await unlock(page);
  await closePinsDrawer(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.15");
  return errors;
}

async function openStatusMenu(page) {
  await page.locator("#pinsDrawerToggle").click();
  await expect(page.locator("#filtersPanel")).toBeVisible();
  if ((await page.locator("#statusTrigger").getAttribute("aria-expanded")) !== "true") {
    await page.locator("#statusTrigger").click();
  }
  await expect(page.locator("#statusMenu")).toBeVisible();
}

function statusCount(page, value) {
  return page.locator(`#statusOptions input[type=checkbox][value="${value}"]`).locator("xpath=ancestor::label[1]").locator(".catdd-count");
}

test.describe("HDT Pin Map v2026.12.29.15 Status count map shortcuts", () => {
  test("clicking a Status (N) count filters exclusively and fits the main map", async ({ page }) => {
    const errors = await boot(page);
    await openStatusMenu(page);

    const reviewCount = statusCount(page, "best guess");
    await expect(reviewCount).toHaveText("(1)");
    await expect(reviewCount).toHaveJSProperty("tagName", "BUTTON");
    await expect(reviewCount).toHaveAttribute("aria-label", "Show only 1 Needs Review pins on map");
    await expect(page.locator('#statusOptions input[value="best guess"]')).not.toBeChecked();

    await reviewCount.click();
    await expect(page.locator("#statusMenu")).toBeHidden();
    await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: Needs Review");
    await expect(page.locator("#mainLeaflet")).toBeVisible();
    await expect.poll(async () => page.evaluate(() => mainLeaflet.getZoom())).toBeGreaterThanOrEqual(11);
    await expect.poll(async () => page.evaluate(() => mainLeaflet.getZoom())).toBeLessThanOrEqual(13);
    const reviewCenter = await page.evaluate(() => {
      const c = mainLeaflet.getCenter();
      return { lat: c.lat, lon: c.lng };
    });
    expect(reviewCenter.lat).toBeGreaterThan(39.6);
    expect(reviewCenter.lat).toBeLessThan(39.9);
    expect(reviewCenter.lon).toBeGreaterThan(-105.2);
    expect(reviewCenter.lon).toBeLessThan(-104.8);

    await openStatusMenu(page);
    await expect(page.locator('#statusOptions input[value="best guess"]')).toBeChecked();
    await expect(page.locator('#statusOptions input[value="confirmed"]')).not.toBeChecked();
    const stayCount = statusCount(page, "stay_away");
    await expect(stayCount).toHaveText("(1)");
    await expect(stayCount).toHaveAttribute("aria-label", "Show only 1 Stay Away pins on map");
    await stayCount.click();
    await expect(page.locator("#statusMenu")).toBeHidden();
    await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: Stay Away");
    await expect(page.locator("#mainLeaflet")).toBeVisible();
    await expect.poll(async () => page.evaluate(() => mainLeaflet.getZoom())).toBeGreaterThanOrEqual(11);
    const stayCenter = await page.evaluate(() => {
      const c = mainLeaflet.getCenter();
      return { lat: c.lat, lon: c.lng };
    });
    expect(stayCenter.lat).toBeGreaterThan(35.0);
    expect(stayCenter.lat).toBeLessThan(35.4);
    expect(stayCenter.lon).toBeGreaterThan(-102.0);
    expect(stayCenter.lon).toBeLessThan(-101.6);
    await expect(page.locator('#mainLeaflet .mpin.mstay[data-key="s0"]')).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
