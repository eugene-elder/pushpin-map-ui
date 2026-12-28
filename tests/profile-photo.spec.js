const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
} = require("./helpers");

async function makePhotoFile(page, color, name) {
  const dataUrl = await page.evaluate((fill) => {
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 180;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 240, 180);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(90, 50, 60, 80);
    return canvas.toDataURL("image/png");
  }, color);
  return {
    name: name || "profile.png",
    mimeType: "image/png",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
  };
}

async function expectGearIcon(page) {
  await expect(page.locator("#appMenuBtn")).toHaveAttribute("aria-label", "Menu");
  await expect(page.locator("#appMenuBtn")).toHaveAttribute("title", "Menu");
  await expect(page.locator("#appMenuHamburger")).toBeVisible();
  await expect(page.locator("#appMenuBtnPhoto")).toBeHidden();
  await expect(page.locator("#appMenuBtn")).not.toHaveClass(/has-photo/);
}

async function expectAvatar(page) {
  await expect(page.locator("#appMenuBtn")).toHaveAttribute("aria-label", "Menu");
  await expect(page.locator("#appMenuBtn")).toHaveAttribute("title", "Menu");
  await expect(page.locator("#appMenuBtn")).toHaveClass(/has-photo/);
  await expect(page.locator("#appMenuHamburger")).toBeHidden();
  await expect(page.locator("#appMenuBtnPhoto")).toBeVisible();
  const src = await page.locator("#appMenuBtnPhoto").getAttribute("src");
  expect(src).toMatch(/^data:image\/(jpeg|webp);base64,/);
  expect(src.length).toBeLessThan(42000);
  const stored = await page.evaluate(() => localStorage.getItem("pinmapProfilePhoto"));
  expect(stored).toBe(src);
  return src;
}

async function goToWizardPhotoStep(page) {
  await page.locator("#wizNext").click();
  await page.locator("#wizNext").click();
  await page.locator("#wizNext").click();
  await expect(page.locator("#rigWizardStep")).toHaveText("Step 4 of 4");
}

test.describe("User profile photo", () => {
  test("uploading a photo in the Rig Setup Wizard replaces the gear and persists across reload", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page);
    await unlock(page, { keepWizard: true });
    await expect(page.locator("#rigWizard")).toBeVisible();
    await expectGearIcon(page);

    await goToWizardPhotoStep(page);
    await expect(page.locator("#rigWizardLead")).toContainText("Add a photo of you or your rig (optional)");
    await expect(page.locator(".wiz-photo-lead")).toContainText("Add a photo of you or your rig (optional)");
    await expect(page.getByText("Saved on this device. Your photo stays private to you and isn't shared with other drivers.")).toBeVisible();
    await expect(page.locator("#wizPhotoFile")).toHaveAttribute("accept", "image/*");
    await expect(page.locator("#wizPhotoPreview .profile-avatar-gear")).toBeVisible();

    await page.locator("#wizPhotoFile").setInputFiles(await makePhotoFile(page, "#c62828", "driver-red.png"));
    await expect(page.locator("#wizPhotoPreview .profile-avatar-img")).toBeVisible();
    await expect(page.locator("#wizPhotoRemove")).toBeVisible();
    const uploaded = await expectAvatar(page);

    await page.locator("#wizSave").click();
    await expect(page.locator("#rigWizard")).toBeHidden();
    await expectAvatar(page);

    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    const afterReload = await expectAvatar(page);
    expect(afterReload).toBe(uploaded);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("skipping the photo in the wizard keeps the gear icon", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page);
    await unlock(page, { keepWizard: true });
    await goToWizardPhotoStep(page);
    await expect(page.locator("#wizPhotoRemove")).toBeHidden();
    await page.locator("#wizSave").click();
    await expect(page.locator("#rigWizard")).toBeHidden();
    await expectGearIcon(page);
    expect(await page.evaluate(() => localStorage.getItem("pinmapProfilePhoto"))).toBeNull();

    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await expectGearIcon(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("reselecting a different photo in Settings updates the top-right avatar immediately", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page);
    await unlock(page);
    await openSettings(page);
    await expect(page.locator("#setProfilePhotoLabel")).toHaveText("Profile Photo");
    await expect(page.locator("#setProfileChoose")).toHaveText("Choose / Change Photo");
    await expect(page.locator("#setProfileRemove")).toBeHidden();
    await expect(page.locator("#setProfileAvatar .profile-avatar-gear")).toBeVisible();
    await expect(page.locator("#setProfileFile")).toHaveAttribute("accept", "image/*");

    await page.locator("#setProfileFile").setInputFiles(await makePhotoFile(page, "#1565c0", "driver-blue.png"));
    await expect(page.locator("#setProfileAvatar .profile-avatar-img")).toBeVisible();
    await expect(page.locator("#setProfileRemove")).toBeVisible();
    const first = await expectAvatar(page);

    await page.locator("#setProfileFile").setInputFiles(await makePhotoFile(page, "#2e7d32", "driver-green.png"));
    await expect(page.locator("#setProfileAvatar .profile-avatar-img")).toBeVisible();
    const second = await expectAvatar(page);
    expect(second).not.toBe(first);

    await page.locator("#setClose").click();
    await expect(page.locator("#settingsDrawer")).toBeHidden();
    await expectAvatar(page);
    await page.locator("#appMenuBtn").click();
    await page.locator("#menuSettings").click();
    await expect(page.locator("#settingsDrawer.open")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("removing the photo in Settings restores the gear icon immediately", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page);
    await unlock(page);
    await openSettings(page);
    await page.locator("#setProfileFile").setInputFiles(await makePhotoFile(page, "#6a1b9a", "driver-purple.png"));
    await expectAvatar(page);
    await page.locator("#setProfileRemove").click();
    await expect(page.locator("#setProfileRemove")).toBeHidden();
    await expect(page.locator("#setProfileAvatar .profile-avatar-gear")).toBeVisible();
    await expectGearIcon(page);
    expect(await page.evaluate(() => localStorage.getItem("pinmapProfilePhoto"))).toBeNull();

    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await expectGearIcon(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("guest sessions can set and remove a profile photo", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page, null, null, { role: "guest" });
    await unlock(page, { pin: "0000" });
    await expect(page.locator("#guestBadge")).toBeVisible();
    await openSettings(page);
    await page.locator("#setProfileFile").setInputFiles(await makePhotoFile(page, "#ef6c00", "guest.png"));
    await expectAvatar(page);
    await page.locator("#setProfileRemove").click();
    await expectGearIcon(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("phone layout keeps the header menu photo and Settings photo controls usable", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page);
    await unlock(page);
    await expect(page.locator("#appMenuBtn")).toBeVisible();
    await openSettings(page);
    await page.locator("#setProfilePhoto").scrollIntoViewIfNeeded();
    await page.locator("#setProfileFile").setInputFiles(await makePhotoFile(page, "#00838f", "phone.png"));
    await expectAvatar(page);
    await expect(page.locator("#setProfileChoose")).toBeVisible();
    await expect(page.locator("#setProfileRemove")).toBeVisible();
    await assertNoHorizontalOverflow(page);
    const box = await page.locator("#appMenuBtn").boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(48);
    expect(box.height).toBeGreaterThanOrEqual(48);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
