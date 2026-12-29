const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  openAdminMenuControls,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
} = require("./helpers");

async function enterPreview(page, mode) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await unlock(page);
  await openAdminMenuControls(page);
  await expect(page.locator("#setCabPreviewGroup")).toBeVisible();
  await expect(page.locator("#setPreviewTablet")).toBeEnabled();
  await expect(page.locator("#setCabPreviewHint")).toBeVisible();
  await page.locator(mode === "phone" ? "#setPreviewPhone" : "#setPreviewTablet").click();
  await expect(page.locator("html")).toHaveClass(/cab-preview/);
  await expect(page.locator("#cabPreviewChrome")).toBeVisible();
  const frame = page.frameLocator("#cabPreviewFrame");
  await frame.locator("#app").waitFor({ state: "visible" });
  return frame;
}

test.describe("Admin Screen Preview", () => {
  test("enters Tablet from Settings on desktop, toggles Sunlight/Night, opens a red rig alert, and exits cleanly", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    const frame = await enterPreview(page, "tablet");

    await expect(page.locator("#cabPreviewTheme")).toHaveText("Sunlight / Night");
    await expect(page.locator("#cabPreviewAlert")).toHaveText("Test Red Rig Alert");
    await expect(page.locator("#cabPreviewExit")).toHaveText("Exit Preview");
    await expect(page.locator("#cabPreviewTitle")).toHaveText("Tablet Preview");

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
    const panel = frame.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    await expect(panel.locator(".pin-warn-expand").first()).toBeVisible();
    await expect(panel).toContainText("LOW OVERPASS");
    await expect(panel).toContainText("13' 1\"");
    await expect(panel).toContainText("weight-posted bridge");
    await expect(frame.locator("#rigAlert.open")).toHaveCount(0);
    await page.waitForTimeout(320);
    const frameBox = await page.locator("#cabPreviewFrame").boundingBox();
    const alertBox = await frame.locator("#pinDetailsPanel").boundingBox();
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
    await enterPreview(page, "tablet");
    await page.keyboard.press("Escape");
    await expect(page.locator("html")).not.toHaveClass(/cab-preview/);
    await expect(page.locator("#app")).toBeVisible();
    await expect(page.locator("#appMenuBtn")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("switches Tablet and Phone from the preview bar and returns with Desktop", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await enterPreview(page, "tablet");
    await page.locator("#cabPreviewPhone").click();
    await expect(page.locator("html")).toHaveAttribute("data-screen-preview", "phone");
    await expect(page.locator("#cabPreviewTitle")).toHaveText("Phone Preview");
    await expect(page.locator("#cabPreviewFrame")).toHaveAttribute("width", "390");
    await expect(page.locator("#cabPreviewFrame")).toHaveAttribute("height", "844");
    await page.locator("#cabPreviewTablet").click();
    await expect(page.locator("html")).toHaveAttribute("data-screen-preview", "tablet");
    await expect(page.locator("#cabPreviewFrame")).toHaveAttribute("width", "1280");
    await page.locator("#cabPreviewDesktop").click();
    await expect(page.locator("html")).not.toHaveClass(/cab-preview/);
    await expect(page.locator("#app")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

for (const viewport of [
  { name: "landscape desktop", width: 1440, height: 900 },
  { name: "portrait desktop", width: 900, height: 1400 },
  { name: "tablet window", width: 1366, height: 1024 },
  { name: "iPhone", width: 390, height: 844 },
]) {
  test(`${viewport.name}: admin Screen Preview stays enabled and fits the window`, async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockApi(page);
    await unlock(page);
    await openAdminMenuControls(page);
    await expect(page.locator("#setCabPreviewGroup")).toBeVisible();
    await expect(page.locator("#setPreviewDesktop")).toBeEnabled();
    await expect(page.locator("#setPreviewTablet")).toBeEnabled();
    await expect(page.locator("#setPreviewPhone")).toBeEnabled();
    await page.locator("#setPreviewTablet").click();
    await expect(page.locator("html")).toHaveClass(/cab-preview/);
    const tabletBox = await page.locator("#cabTablet").boundingBox();
    expect(tabletBox).toBeTruthy();
    expect(tabletBox.x).toBeGreaterThanOrEqual(-1);
    expect(tabletBox.y).toBeGreaterThanOrEqual(-1);
    expect(tabletBox.x + tabletBox.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(tabletBox.y + tabletBox.height).toBeLessThanOrEqual(viewport.height + 1);
    await page.locator("#cabPreviewPhone").click();
    await expect(page.locator("#cabPreviewFrame")).toHaveAttribute("width", "390");
    const phoneBox = await page.locator("#cabTablet").boundingBox();
    expect(phoneBox).toBeTruthy();
    expect(phoneBox.x + phoneBox.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(phoneBox.y + phoneBox.height).toBeLessThanOrEqual(viewport.height + 1);
    await page.locator("#cabPreviewDesktop").click();
    await expect(page.locator("#app")).toBeVisible();
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });
}
