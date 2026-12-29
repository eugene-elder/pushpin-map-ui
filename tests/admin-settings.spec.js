const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  openAdminMenuControls,
  attachConsoleGuard,
  clickLock,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-28T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Admin Settings Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
      },
    ],
    draft_pins: [{ draft_id: "D1", name: "Working Draft", lat: 33.0, lon: -97.0 }],
  },
  watched: {},
};

async function expectAdminControlsVisible(page) {
  await expect(page.locator("#menuAdminBlock")).toBeVisible();
  await expect(page.locator("#setAdminGroup")).toHaveCount(0);
  await expect(page.locator("#setEditModeGroup")).toBeVisible();
  await expect(page.locator("#setCabPreviewGroup")).toBeVisible();
  await expect(page.locator("#setShowDrafts")).toBeVisible();
  await expect(page.locator("#setWarnGroup")).toBeVisible();
  await expect(page.locator("#setWarnCats")).toBeVisible();
  await expect(page.locator("#setWarnSensitivity")).toBeVisible();
  await expect(page.locator("#setWarnReset")).toBeVisible();
  await expect(page.locator("#setAckClear")).toBeVisible();
  await expect(page.locator("#setStartStatus")).toBeVisible();
  await expect(page.locator("#setStartSiteTypes")).toBeVisible();
  await expect(page.locator("#setStartVideos")).toBeVisible();
  await expect(page.locator("#setStartUnwatched")).toBeVisible();
  await expect(page.locator("#showDrafts")).toBeVisible();
}

async function expectAdminControlsHidden(page) {
  await expect(page.locator("#setAdminGroup")).toBeHidden();
  await expect(page.locator("#setEditModeGroup")).toBeHidden();
  await expect(page.locator("#setCabPreviewGroup")).toBeHidden();
  await expect(page.locator("#setShowDrafts")).toBeHidden();
  await expect(page.locator("#setWarnGroup")).toBeHidden();
  await expect(page.locator("#setWarnSensitivity")).toBeHidden();
  await expect(page.locator("#setStartStatus")).toBeHidden();
  await expect(page.locator("#setStartVideos")).toBeHidden();
  await expect(page.locator("#showDrafts")).toBeHidden();
}

test.describe("Unified Admin Settings section", () => {
  test("Admin sees Edit Mode, Screen Preview, Drafts, Warning Categories, and Startup Filters together", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page, DATA, null, { role: "admin" });
    await unlock(page);
    await openSettings(page);
    await expect(page.locator("#settingsDrawer")).not.toContainText("Edit Mode");
    await expect(page.locator("#setSatZoom")).toBeVisible();
    await expect(page.locator("#setDaysNew")).toBeVisible();
    await openAdminMenuControls(page);
    await expectAdminControlsVisible(page);
    await expect(page.locator("#editModePill")).toHaveCount(0);
    await expect(page.locator("#setEditMode")).not.toBeChecked();
    await page.locator("#setEditMode").check();
    await page.locator("#appMenuBtn").click();
    await expect(page.locator("#editModePill")).toHaveCount(0);
    await expect(page.locator("#movePinCancel")).toBeHidden();
    await expect(page.locator("#movePinSave")).toBeHidden();
    await page.evaluate(() => {
      const pin = allPins().find((p) => Number(p.number) === 1);
      openPinDetails(pin);
    });
    await expect(page.locator("#pinDetailsPanel .edit-pin-btn")).toBeVisible();
    await openAdminMenuControls(page);
    await page.locator("#setEditMode").uncheck();
    await page.locator("#appMenuBtn").click();
    await expect(page.locator("#editModePill")).toHaveCount(0);
    await expect(page.locator("#pinDetailsPanel .edit-pin-btn")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("guest and viewer users do not see the Admin section or Drafts controls", async ({ page }) => {
    const errors = attachConsoleGuard(page);

    await mockApi(page, DATA, null, { role: "guest" });
    await unlock(page, { pin: "0000" });
    await openSettings(page);
    await expectAdminControlsHidden(page);
    await expect(page.locator("#setSatZoom")).toBeVisible();
    await expect(page.locator("#setDaysNew")).toBeVisible();
    await page.locator("#setClose").click();
    await clickLock(page);

    await mockApi(page, DATA, null, { role: "viewer" });
    await unlock(page);
    await openSettings(page);
    await expectAdminControlsHidden(page);
    await expect(page.locator("#setSatZoom")).toBeVisible();
    await expect(page.locator("#setDaysNew")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
