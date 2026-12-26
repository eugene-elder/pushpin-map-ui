const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  closePinsDrawer,
  revealMapPin,
  unclusterMapPins,
  dismissMapTip,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Resizable Popup Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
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

async function openPopup(page) {
  await revealMapPin(page, "m1");
  await page.locator('.mpin[data-key="m1"]').click();
  const tip = page.locator("#mapTip");
  await expect(tip).toBeVisible();
  await expect(tip).toContainText("Resizable Popup Park");
  return tip;
}

test.describe("Resizable map popup", () => {
  test("desktop click opens the dockable details panel instead of a resizable map popup", async ({ page }) => {
    const errors = await boot(page);
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#mapTip")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel")).toContainText("Resizable Popup Park");
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("narrow layout popup is resizable from the bottom-right corner and stays usable", async ({ page }) => {
    const errors = await boot(page, { width: 700, height: 900 });
    const tip = await openPopup(page);

    const metrics = await tip.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        resize: style.resize,
        overflow: style.overflow,
        overflowX: style.overflowX,
        overflowY: style.overflowY,
        minWidth: style.minWidth,
        minHeight: style.minHeight,
        maxWidth: style.maxWidth,
        maxHeight: style.maxHeight,
        backgroundImage: style.backgroundImage,
      };
    });
    expect(metrics.resize).toBe("both");
    expect(metrics.overflowY === "auto" || metrics.overflow === "auto" || metrics.overflowX === "auto").toBeTruthy();
    expect(parseFloat(metrics.minWidth)).toBeGreaterThanOrEqual(240);
    expect(parseFloat(metrics.minHeight)).toBeGreaterThanOrEqual(180);
    expect(metrics.backgroundImage).not.toBe("none");

    const before = await tip.boundingBox();
    expect(before).toBeTruthy();
    let gripX = before.x + before.width - 4;
    let gripY = before.y + before.height - 4;
    await page.mouse.move(gripX, gripY);
    await page.mouse.down();
    await page.mouse.move(gripX - 50, gripY - 80, { steps: 8 });
    await page.mouse.up();

    await expect(tip).toBeVisible();
    await expect(tip).toContainText("Resizable Popup Park");
    const shrunk = await tip.boundingBox();
    expect(shrunk.width).toBeLessThan(before.width - 20);
    expect(shrunk.height).toBeLessThan(before.height - 20);
    expect(shrunk.width).toBeGreaterThanOrEqual(239);
    expect(shrunk.height).toBeGreaterThanOrEqual(179);

    gripX = shrunk.x + shrunk.width - 4;
    gripY = shrunk.y + shrunk.height - 4;
    await page.mouse.move(gripX, gripY);
    await page.mouse.down();
    await page.mouse.move(gripX + 70, gripY + 50, { steps: 8 });
    await page.mouse.up();

    await expect(tip).toBeVisible();
    const after = await tip.boundingBox();
    expect(after.width).toBeGreaterThan(shrunk.width + 20);
    expect(after.height).toBeGreaterThan(shrunk.height + 10);

    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapTipSize") || "null"));
    expect(saved).toBeTruthy();
    expect(saved.w).toBeGreaterThanOrEqual(240);
    expect(saved.h).toBeGreaterThanOrEqual(180);

    await dismissMapTip(page);
    await expect(tip).toBeHidden();
    await openPopup(page);
    const restored = await tip.boundingBox();
    expect(Math.abs(restored.width - after.width)).toBeLessThan(8);
    expect(Math.abs(restored.height - after.height)).toBeLessThan(8);

    await tip.locator("button", { hasText: "More" }).click();
    await page.locator("#pinsDrawerToggle").click();
    await expect(page.locator('#list details.pin[data-pin="1"]')).toBeVisible();
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("resize grip stays visible in Night theme and iPhone layout does not overflow", async ({ page }) => {
    const errors = await boot(page, { width: 700, height: 900 });
    await openSettings(page);
    await page.locator("#setTheme").selectOption("night");
    await page.locator("#setClose").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");

    const tip = await openPopup(page);
    const night = await tip.evaluate((el) => {
      const style = getComputedStyle(el);
      return { resize: style.resize, backgroundImage: style.backgroundImage, color: style.color };
    });
    expect(night.resize).toBe("both");
    expect(night.backgroundImage).not.toBe("none");

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(tip).toBeVisible();
    const phone = await tip.evaluate((el) => {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return {
        resize: style.resize,
        width: box.width,
        left: box.left,
        right: box.right,
        viewport: window.innerWidth,
      };
    });
    expect(phone.resize).toBe("none");
    expect(phone.left).toBeGreaterThanOrEqual(0);
    expect(phone.right).toBeLessThanOrEqual(phone.viewport + 1);
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
