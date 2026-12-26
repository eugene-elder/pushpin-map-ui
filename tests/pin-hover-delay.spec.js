const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  closePinsDrawer,
  revealMapPin,
  unclusterMapPins,
  dismissMapTip,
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

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  if (viewport) await page.setViewportSize(viewport);
  await mockApi(page, DATA);
  await unlock(page);
  await closePinsDrawer(page);
  await unclusterMapPins(page);
  await revealMapPin(page, "m1");
  await expect(page.locator('.mpin[data-key="m1"]')).toBeVisible();
  return errors;
}

async function pinCenter(page, key) {
  await revealMapPin(page, key);
  await page.waitForFunction((pinKey) => {
    const el = document.querySelector('.mpin[data-key="' + pinKey + '"]');
    return !!(el && el.isConnected);
  }, key);
  await page.waitForTimeout(180);
  const marker = page.locator(`.mpin[data-key="${key}"]`);
  await marker.waitFor({ state: "visible" });
  const visual = await marker.locator("svg.pushpin").boundingBox();
  const box = visual || await marker.boundingBox();
  if (!box) throw new Error("Missing pin " + key);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function moveAwayFromPins(page) {
  const pt = await page.evaluate(() => {
    const map = document.getElementById("mainLeaflet").getBoundingClientRect();
    const pins = [...document.querySelectorAll("#mainLeaflet .mpin, #mainLeaflet .pin-cluster")].map((el) => el.getBoundingClientRect());
    const tip = document.getElementById("mapTip");
    const tipBox = tip && !tip.classList.contains("hidden") ? tip.getBoundingClientRect() : null;
    const candidates = [
      [map.left + 16, map.top + 16],
      [map.right - 16, map.top + 16],
      [map.left + 16, map.bottom - 96],
      [map.right - 16, map.bottom - 96],
    ];
    for (const [x, y] of candidates) {
      const onPin = pins.some((b) => x >= b.left - 4 && x <= b.right + 4 && y >= b.top - 4 && y <= b.bottom + 4);
      const onTip = tipBox && x >= tipBox.left && x <= tipBox.right && y >= tipBox.top && y <= tipBox.bottom;
      if (!onPin && !onTip) return { x, y };
    }
    return { x: map.left + 16, y: map.top + 16 };
  });
  await page.mouse.move(pt.x, pt.y);
}

async function tipHidden(page) {
  return page.locator("#mapTip").evaluate((el) => el.classList.contains("hidden"));
}

async function armTipOpenProbe(page) {
  await page.evaluate(() => {
    window.__tipShownAt = 0;
    if (window.__tipObs) window.__tipObs.disconnect();
    const tip = document.getElementById("mapTip");
    window.__tipObs = new MutationObserver(() => {
      if (!tip.classList.contains("hidden") && !window.__tipShownAt) window.__tipShownAt = performance.now();
    });
    window.__tipObs.observe(tip, { attributes: true, attributeFilter: ["class"] });
  });
}

async function hoverPinAfterDelay(page, key, text) {
  const tip = page.locator("#mapTip");
  const center = await pinCenter(page, key);
  await moveAwayFromPins(page);
  await expect(tip).toBeHidden();
  await armTipOpenProbe(page);
  const hoverAt = await page.evaluate(() => performance.now());
  await page.mouse.move(center.x, center.y);
  await expect(tip).toBeVisible({ timeout: 1000 });
  const delay = await page.evaluate((started) => window.__tipShownAt - started, hoverAt);
  expect(delay).toBeGreaterThanOrEqual(200);
  await expect(tip).toContainText(text);
}

test.describe("Pushpin hover delay", () => {
  test("desktop hover never opens a popup or details panel", async ({ page }) => {
    const errors = await boot(page);
    const center = await pinCenter(page, "m1");
    await page.mouse.move(center.x, center.y);
    await page.waitForTimeout(400);
    expect(await tipHidden(page)).toBe(true);
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();
    await expect(page.locator('#list details.pin[data-pin="1"]')).toBeVisible();
    await expect(page.locator('#list details.pin[data-pin="2"]')).toBeVisible();
    await moveAwayFromPins(page);
    await page.waitForTimeout(300);
    await expect(page.locator("#mapTip")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("desktop click opens the dockable details panel immediately", async ({ page }) => {
    const errors = await boot(page);
    const center = await pinCenter(page, "m1");
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel")).toContainText("Hover Delay Park");
    await expect(page.locator("#mapTip")).toBeHidden();
    await moveAwayFromPins(page);
    await page.waitForTimeout(350);
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel")).toContainText("Hover Delay Park");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("narrow layout still waits for the hover delay before opening the popup", async ({ page }) => {
    const errors = await boot(page, { width: 700, height: 900 });
    await hoverPinAfterDelay(page, "m1", "Hover Delay Park");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("narrow BTBT and Stay Away pins also wait for the hover delay", async ({ page }) => {
    const errors = await boot(page, { width: 700, height: 900 });
    const tip = page.locator("#mapTip");

    await hoverPinAfterDelay(page, "b90", "BTBT Hover Pullout");
    await moveAwayFromPins(page);
    await expect(tip).toBeHidden();

    await dismissMapTip(page);
    await expect(tip).toBeHidden();

    await page.locator("#q").fill("Steep Hover Lot");
    await revealMapPin(page, "s0");
    await expect(page.locator('.mpin[data-key="s0"]')).toBeVisible();
    await hoverPinAfterDelay(page, "s0", "Steep Hover Lot");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
