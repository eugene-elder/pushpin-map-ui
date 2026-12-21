const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
} = require("./helpers");

async function enterPreview(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await unlock(page);
  await openSettings(page);
  await expect(page.locator("#setCabPreview")).toBeEnabled();
  await expect(page.locator("#setCabPreviewHint")).toBeVisible();
  await page.locator("#setCabPreview").click();
  await expect(page.locator("html")).toHaveClass(/cab-preview/);
  await expect(page.locator("#cabPreviewChrome")).toBeVisible();
  const frame = page.frameLocator("#cabPreviewFrame");
  await frame.locator("#app").waitFor({ state: "visible" });
  return frame;
}

test.describe("In-Truck Tablet Preview", () => {
  test("enters from Settings on desktop, toggles Sunlight/Night, opens a red rig alert, and exits cleanly", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    const frame = await enterPreview(page);

    await expect(page.locator("#cabPreviewTheme")).toHaveText("Sunlight / Night");
    await expect(page.locator("#cabPreviewAlert")).toHaveText("Test Red Rig Alert");
    await expect(page.locator("#cabPreviewExit")).toHaveText("Exit Preview");

    const tablet = await page.locator("#cabPreviewFrame").evaluate((el) => ({
      width: el.getAttribute("width"),
      height: el.getAttribute("height"),
      clientWidth: el.clientWidth,
      clientHeight: el.clientHeight,
    }));
    expect(tablet.width).toBe("1280");
    expect(tablet.height).toBe("800");
    expect(tablet.clientWidth).toBe(1280);
    expect(tablet.clientHeight).toBe(800);

    await page.locator("#cabPreviewTheme").click();
    await expect(frame.locator("html")).toHaveAttribute("data-theme", "night");
    await page.locator("#cabPreviewTheme").click();
    await expect(frame.locator("html")).toHaveAttribute("data-theme", "day");

    await page.locator("#cabPreviewAlert").click();
    const panel = frame.locator("#rigAlert.open");
    await expect(panel).toBeVisible();
    await expect(frame.locator("#rigAlertTitle")).toHaveText("RIG HAZARD");
    await expect(panel).toContainText("LOW OVERPASS");
    await expect(panel).toContainText("13' 1\"");
    await expect(panel).toContainText("weight-posted bridge");
    const banner = await frame.locator(".rig-alert-head").evaluate((el) => {
      const s = getComputedStyle(el);
      return { background: s.backgroundColor, color: s.color };
    });
    expect(banner.background).not.toBe(banner.color);
    await page.waitForTimeout(320);
    const frameBox = await page.locator("#cabPreviewFrame").boundingBox();
    const alertBox = await frame.locator("#rigAlert.open").boundingBox();
    expect(frameBox).toBeTruthy();
    expect(alertBox).toBeTruthy();
    expect(alertBox.width).toBeGreaterThan(180);
    expect(alertBox.height).toBeGreaterThan(180);
    expect(alertBox.x).toBeGreaterThanOrEqual(frameBox.x - 2);
    expect(alertBox.y).toBeGreaterThanOrEqual(frameBox.y - 2);
    expect(alertBox.x + alertBox.width).toBeLessThanOrEqual(frameBox.x + frameBox.width + 2);
    expect(alertBox.y + alertBox.height).toBeLessThanOrEqual(frameBox.y + frameBox.height + 2);

    await assertNoHorizontalOverflow(page);
    await page.locator("#cabPreviewExit").click();
    await expect(page.locator("html")).not.toHaveClass(/cab-preview/);
    await expect(page.locator("#cabPreviewChrome")).toBeHidden();
    await expect(page.locator("#app")).toBeVisible();
    const restored = await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
      appWidth: document.getElementById("app").getBoundingClientRect().width,
    }));
    expect(restored.width).toBe(1440);
    expect(restored.appWidth).toBeGreaterThan(1300);
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Escape exits preview and restores the full desktop window", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await enterPreview(page);
    await page.keyboard.press("Escape");
    await expect(page.locator("html")).not.toHaveClass(/cab-preview/);
    await expect(page.locator("#app")).toBeVisible();
    await expect(page.locator("#settingsBtn")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 1366, height: 1024 },
  { name: "iPhone", width: 390, height: 844 },
]) {
  test(`${viewport.name}: no console errors or horizontal overflow, preview stays desktop-only`, async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockApi(page);
    await unlock(page);
    await openSettings(page);
    if (viewport.width >= 1400 && viewport.height >= 860) {
      await expect(page.locator("#setCabPreview")).toBeEnabled();
    } else {
      await expect(page.locator("#setCabPreview")).toBeDisabled();
      await expect(page.locator("#setCabPreviewNote")).toBeVisible();
    }
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });
}
