const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Purple", hex: "#6d28d9", meaning: "BTBT" },
    ],
    pins: [
      {
        number: 1,
        place: "Hover Delay Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      },
      {
        number: 2,
        place: "Second Hover Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 35.5,
        lon: -95.5,
        is_rv_park: true,
      },
    ],
    btbt_pins: [
      {
        number: 90,
        place: "BTBT Hover Pullout",
        region: "TX",
        color: "Purple",
        meaning: "BTBT",
        status: "confirmed",
        fit_verified: true,
        lat: 37.2,
        lon: -93.4,
        is_rv_park: true,
      },
    ],
    stay_away: [
      {
        id: "SA1",
        name: "Steep Hover Lot",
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
  await mockApi(page, DATA);
  await unlock(page);
  await expect(page.locator('#pinLayer .mpin[data-key="m1"]')).toBeVisible();
  return errors;
}

async function pinCenter(page, key) {
  const marker = page.locator(`#pinLayer .mpin[data-key="${key}"]`);
  await marker.scrollIntoViewIfNeeded();
  const box = await marker.boundingBox();
  if (!box) throw new Error("Missing pin " + key);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function moveAwayFromPins(page) {
  const map = await page.locator("#usmap").boundingBox();
  await page.mouse.move(map.x + 12, map.y + 12);
}

async function tipHidden(page) {
  return page.locator("#mapTip").evaluate((el) => el.classList.contains("hidden"));
}

test.describe("Pushpin hover delay", () => {
  test("a brief hover under 200ms does not open the popup", async ({ page }) => {
    const errors = await boot(page);
    const tip = page.locator("#mapTip");
    const center = await pinCenter(page, "m1");

    await page.mouse.move(center.x, center.y);
    await page.waitForTimeout(150);
    expect(await tipHidden(page)).toBe(true);
    await expect(page.locator('#list details.pin[data-pin="1"]')).toBeVisible();
    await expect(page.locator('#list details.pin[data-pin="2"]')).toBeVisible();

    await moveAwayFromPins(page);
    await page.waitForTimeout(300);
    await expect(tip).toBeHidden();
    await expect(page.locator('#list details.pin[data-pin="1"]')).toBeVisible();
    await expect(page.locator('#list details.pin[data-pin="2"]')).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("resting the mouse on a pushpin for at least 250ms opens the popup", async ({ page }) => {
    const errors = await boot(page);
    const tip = page.locator("#mapTip");
    const center = await pinCenter(page, "m1");

    await page.mouse.move(center.x, center.y);
    await page.waitForTimeout(180);
    expect(await tipHidden(page)).toBe(true);

    await expect(tip).toBeVisible({ timeout: 1000 });
    await expect(tip).toContainText("Hover Delay Park");
    await expect(page.locator('#list details.pin[data-pin="1"]')).toBeVisible();
    await expect(page.locator('#list details.pin[data-pin="2"]')).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("clicking a pushpin opens the popup immediately without waiting 250ms", async ({ page }) => {
    const errors = await boot(page);
    const tip = page.locator("#mapTip");
    const center = await pinCenter(page, "m1");

    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.up();
    expect(await tipHidden(page)).toBe(false);
    await expect(tip).toContainText("Hover Delay Park");
    await page.waitForTimeout(300);
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("Hover Delay Park");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("BTBT and Stay Away pins also wait for the hover delay", async ({ page }) => {
    const errors = await boot(page);
    await openSettings(page);
    await page.locator("#setShowStayAway").check();
    await page.locator("#setClose").click();
    await expect(page.locator("#settingsDrawer.open")).toHaveCount(0);
    await expect(page.locator('#pinLayer .mpin[data-key="s0"]')).toBeVisible();
    const tip = page.locator("#mapTip");

    const btbt = await pinCenter(page, "b90");
    await page.mouse.move(btbt.x, btbt.y);
    await page.waitForTimeout(150);
    expect(await tipHidden(page)).toBe(true);
    await moveAwayFromPins(page);
    await page.waitForTimeout(300);
    await expect(tip).toBeHidden();

    await page.mouse.move(btbt.x, btbt.y);
    await expect(tip).toBeVisible({ timeout: 1000 });
    await expect(tip).toContainText("BTBT Hover Pullout");

    await page.locator("#usmap").click({ position: { x: 12, y: 12 } });
    await expect(tip).toBeHidden();

    const stay = await pinCenter(page, "s0");
    await page.mouse.move(stay.x, stay.y);
    await page.waitForTimeout(150);
    expect(await tipHidden(page)).toBe(true);
    await expect(tip).toBeVisible({ timeout: 1000 });
    await expect(tip).toContainText("Steep Hover Lot");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
