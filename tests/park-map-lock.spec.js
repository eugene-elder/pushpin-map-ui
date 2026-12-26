const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  assertTouchTargets,
  closePinsDrawer,
  revealMapPin,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

function geomPin(extra) {
  return {
    number: extra.number,
    place: extra.place,
    region: "TX",
    color: "Blue",
    status: "confirmed",
    fit_verified: true,
    lat: extra.lat,
    lon: extra.lon,
    is_rv_park: true,
    access_geometry: {
      status: "pass",
      notes: "Turn-in reviewed from satellite.",
      entrance_lat: extra.lat,
      entrance_lon: extra.lon,
      max_rig_observed_ft: 72,
    },
  };
}

const DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      geomPin({ number: 1, place: "First Satellite Park", lat: 31.0, lon: -99.0 }),
      geomPin({ number: 2, place: "Second Satellite Park", lat: 36.2, lon: -94.6 }),
    ],
  },
  watched: {},
};

async function boot(page) {
  const errors = attachConsoleGuard(page);
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await mockApi(page, DATA);
  await unlock(page);
  await closePinsDrawer(page);
  return errors;
}

async function pinCenter(page, number) {
  await revealMapPin(page, "m" + number);
  const marker = page.locator(`.mpin[data-key="m${number}"]`);
  await marker.scrollIntoViewIfNeeded();
  const box = await marker.boundingBox();
  if (!box) throw new Error("Missing pin " + number);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.describe("Click-to-open locked satellite panel", () => {
  test("hovering a pin opens the preview tip and does not open the satellite panel", async ({ page }) => {
    const errors = await boot(page);
    const center = await pinCenter(page, 1);
    await page.mouse.move(center.x, center.y);
    await page.waitForTimeout(400);
    await expect(page.locator("#mapTip")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();
    await expect(page.locator("#parkMapPanel")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("clicking a pin opens and locks the satellite panel after the mouse moves away", async ({ page }) => {
    const errors = await boot(page);
    const center = await pinCenter(page, 1);
    await page.mouse.click(center.x, center.y);
    await expect(page.locator("#parkMapPanel")).toBeVisible();
    await expect(page.locator("#parkMapTitle")).toContainText("First Satellite Park");
    await expect(page.locator("#parkMapClose")).toHaveCount(0);
    await expect(page.locator("#parkMapPanel").getByRole("button", { name: "Close" })).toHaveCount(0);
    await expect(page.locator("#parkSatBtn")).toHaveText("Satellite");
    await expect(page.locator("#parkStreetBtn")).toHaveText("Street");
    await expect(page.locator("#turningOverlayToggle")).toHaveText("Approach");
    await expect(page.locator("#parkMapFullscreenBtn")).toHaveText("Full Screen");
    await expect(page.locator("#parkMapPanel .park-map-pills button")).toHaveCount(4);
    await assertTouchTargets(page, ["#parkSatBtn", "#parkStreetBtn", "#turningOverlayToggle", "#parkMapFullscreenBtn"]);
    await page.mouse.move(12, 12);
    await page.waitForTimeout(400);
    await expect(page.locator("#parkMapPanel")).toBeVisible();
    await expect(page.locator("#parkMapTitle")).toContainText("First Satellite Park");
    await page.locator("#parkLeaflet").hover();
    await page.mouse.move(12, 12);
    await page.waitForTimeout(400);
    await expect(page.locator("#parkMapPanel")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("the toolbar has no Close button and clicking another pin replaces the panel", async ({ page }) => {
    const errors = await boot(page);
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    await expect(page.locator("#parkMapPanel")).toBeVisible();
    await expect(page.locator("#parkMapTitle")).toContainText("First Satellite Park");
    await expect(page.locator("#parkMapClose")).toHaveCount(0);
    await expect(page.locator("#parkSatBtn")).toBeVisible();
    await expect(page.locator("#parkStreetBtn")).toBeVisible();
    await expect(page.locator("#turningOverlayToggle")).toBeVisible();

    await page.locator("#mainLeaflet").click({ position: { x: 220, y: 180 } });
    await expect(page.locator("#parkMapPanel")).toBeVisible();
    await revealMapPin(page, "m2");
    await page.locator('.mpin[data-key="m2"]').click();
    await expect(page.locator("#parkMapPanel")).toBeVisible();
    await expect(page.locator("#parkMapTitle")).toContainText("Second Satellite Park");
    await expect(page.locator("#parkMapPanel").getByRole("button", { name: "Close" })).toHaveCount(0);
    await page.mouse.move(12, 12);
    await page.waitForTimeout(300);
    await expect(page.locator("#parkMapPanel")).toBeVisible();
    await expect(page.locator("#parkMapTitle")).toContainText("Second Satellite Park");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
