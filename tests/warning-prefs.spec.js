const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  openAdminMenuControls,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  expandFirstWarning,
  revealMapPin,
  clickLock,
} = require("./helpers");

const LEGEND = [
  { color: "Green", hex: "#2e7d32", meaning: "Family" },
  { color: "Orange", hex: "#ef6c00", meaning: "Friends" },
  { color: "Blue", hex: "#1565c0", meaning: "Locations" },
];

function pin(extra) {
  return {
    number: extra.number,
    place: extra.place,
    region: "TX",
    color: "Blue",
    meaning: "Locations",
    status: "confirmed",
    fit_verified: true,
    lat: extra.lat,
    lon: extra.lon,
    is_rv_park: true,
    ...extra,
  };
}

const PINS = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: LEGEND,
    pins: [
      pin({
        number: 1,
        place: "Clearance Flip Park",
        lat: 31.0,
        lon: -99.0,
        warnings: [
          { category: "low_clearance", severity: "red", source: "nbi_bridge", text: "Main Street underpass 13'0\"", clearance_in: 156 },
        ],
      }),
      pin({
        number: 2,
        place: "Weight Flip Park",
        lat: 28.5,
        lon: -81.4,
        warnings: [
          { category: "weight_limit", severity: "red", source: "nbi_bridge", text: "County bridge 35t operating", weight_tons: 35 },
        ],
      }),
      pin({
        number: 3,
        place: "Approach Road Park",
        lat: 36.2,
        lon: -119.8,
        warnings: [
          { category: "approach_road", severity: "red", source: "ridb_directions", text: "DO NOT FOLLOW GPS DIRECTIONS TO THIS PARK" },
        ],
      }),
      pin({
        number: 4,
        place: "Score Three Park",
        lat: 47.6,
        lon: -122.3,
        warnings: [
          { category: "gravel_road", severity: "amber", severity_score: 3, source: "satellite", text: "Loose gravel on the last mile" },
        ],
      }),
      pin({
        number: 5,
        place: "Score Four Park",
        lat: 40.7,
        lon: -74.0,
        warnings: [
          { category: "low_limbs", severity: "red", severity_score: 4, source: "call_verified", text: "Low limbs over the entry lane" },
        ],
      }),
      pin({
        number: 6,
        place: "Score Two Park",
        lat: 46.8,
        lon: -110.4,
        warnings: [
          { category: "gatehouse", severity: "amber", severity_score: 2, source: "ridb_directions", text: "Gatehouse listed, call ahead" },
        ],
      }),
    ],
  },
  watched: {},
};

async function boot(page, opts = {}) {
  const errors = attachConsoleGuard(page);
  if (opts.viewport) await page.setViewportSize(opts.viewport);
  await mockApi(page, PINS);
  await unlock(page);
  if (opts.theme) {
    await openSettings(page);
    await page.locator("#setTheme").selectOption(opts.theme);
    await page.locator("#setClose").click();
    await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
  }
  return errors;
}

async function tapPin(page, number) {
  await revealMapPin(page, "m" + number);
  const marker = page.locator(`.mpin[data-key="m${number}"]`);
  await marker.scrollIntoViewIfNeeded();
  await marker.dispatchEvent("click");
}

async function closeSettings(page) {
  if (await page.locator("#settingsDrawer.open").isVisible()) {
    await page.locator("#setClose").click();
    await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
  }
}

test.describe("Per-user warning tracking and My Rig alert preferences", () => {
  test("changing My Rig height flips a 13'0\" clearance warning between Red and Green", async ({ page }) => {
    const errors = await boot(page);
    await tapPin(page, 1);
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await expandFirstWarning(page);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");
    await expect(page.locator("#pinDetailsPanel")).toContainText("LOW CLEARANCE: 13' 0\"");
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");

    await openSettings(page);
    await page.locator("#setRigHeightFt").fill("12");
    await page.locator("#setRigHeightIn").fill("6");
    await page.locator("#setRigHeightIn").blur();
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await closeSettings(page);
    if (await page.locator("#appMenuPanel").isVisible()) await page.locator("#appMenuBtn").click();
    await expect(page.locator("#pinDetailsPanel .rig-badge")).toHaveCount(0);
    await expect(page.locator('#list details.pin[data-pin="1"] .warn-item.sev-clear')).toContainText("clearance is OK");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("changing My Rig weight flips a 35t warning between Red and Green", async ({ page }) => {
    const errors = await boot(page);
    await openSettings(page);
    await page.locator("#setRigGcw").fill("75000");
    await page.locator("#setRigGcw").blur();
    await closeSettings(page);
    if (await page.locator("#appMenuPanel").isVisible()) await page.locator("#appMenuBtn").click();

    await tapPin(page, 2);
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await expandFirstWarning(page);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");
    await expect(page.locator("#pinDetailsPanel")).toContainText("OVER WEIGHT: 35t");
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");

    await openSettings(page);
    await page.locator("#setRigGcw").fill("60000");
    await page.locator("#setRigGcw").blur();
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await closeSettings(page);
    if (await page.locator("#appMenuPanel").isVisible()) await page.locator("#appMenuBtn").click();
    await expect(page.locator("#pinDetailsPanel .rig-badge")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Alert -> Caution -> Mute updates the Rig Safety panel and pin badge", async ({ page }) => {
    const errors = await boot(page);
    await tapPin(page, 3);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");
    await expandFirstWarning(page);
    await expect(page.locator("#pinDetailsPanel")).toContainText("DO NOT FOLLOW GPS DIRECTIONS TO THIS PARK");

    await openAdminMenuControls(page);
    await page.locator("#setWarnCat_approach_road").selectOption("caution");
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Caution");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await expandFirstWarning(page);
    await closeSettings(page);
    if (await page.locator("#appMenuPanel").isVisible()) await page.locator("#appMenuBtn").click();
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Caution");

    await openAdminMenuControls(page);
    await page.locator("#setWarnCat_approach_road").selectOption("mute");
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await closeSettings(page);
    if (await page.locator("#appMenuPanel").isVisible()) await page.locator("#appMenuBtn").click();
    await expect(page.locator("#pinDetailsPanel .rig-badge")).toHaveCount(0);
    await expandFirstWarning(page);
    await expect(page.locator("#pinDetailsPanel .warn-item.sev-muted")).toContainText("Muted");
    await expect(page.locator("#pinDetailsPanel")).toContainText("DO NOT FOLLOW GPS DIRECTIONS TO THIS PARK");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Sensitivity maps 1-5 warning scores to Green / Amber / Red", async ({ page }) => {
    const errors = await boot(page);

    await tapPin(page, 4);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Caution");
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Caution");

    await tapPin(page, 5);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");

    await tapPin(page, 6);
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await expect(page.locator("#pinDetailsPanel .rig-badge")).toHaveCount(0);

    await openAdminMenuControls(page);
    await page.locator("#setWarnSensitivity").selectOption("conservative");
    await closeSettings(page);
    if (await page.locator("#appMenuPanel").isVisible()) await page.locator("#appMenuBtn").click();
    await tapPin(page, 6);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Caution");
    await tapPin(page, 4);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Caution");
    await tapPin(page, 5);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");

    await openAdminMenuControls(page);
    await page.locator("#setWarnSensitivity").selectOption("relaxed");
    await closeSettings(page);
    if (await page.locator("#appMenuPanel").isVisible()) await page.locator("#appMenuBtn").click();
    await tapPin(page, 4);
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await tapPin(page, 6);
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await tapPin(page, 5);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Caution");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Dismiss warning suppresses the alert, persists across reload, and can be undone", async ({ page }) => {
    const errors = await boot(page);
    await tapPin(page, 3);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");
    await expandFirstWarning(page);
    await expect(page.locator("#pinDetailsPanel .warn-ok")).toHaveText("Dismiss warning");
    await expect(page.locator("#pinDetailsPanel").getByRole("button", { name: "Dismiss warning on this device" })).toBeVisible();
    await page.locator("#pinDetailsPanel .warn-ok").click();
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await expect(page.locator("#pinDetailsPanel .rig-badge")).toHaveCount(0);
    await expect(page.locator("#pinDetailsPanel")).toContainText("Reviewed by you");
    await expect(page.locator("#pinDetailsPanel .warn-undo")).toBeVisible();

    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapWarningAcks") || "{}"));
    expect(Object.keys(stored).length).toBe(1);
    expect(Object.values(stored)[0].at).toBeTruthy();

    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await tapPin(page, 3);
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await expandFirstWarning(page);
    await expect(page.locator("#pinDetailsPanel")).toContainText("Reviewed by you");

    await page.locator("#pinDetailsPanel .warn-undo").click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await expandFirstWarning(page);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");

    await page.locator("#pinDetailsPanel .warn-ok").click();
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await openSettings(page);
    await expect(page.locator("#setAckClear")).toHaveText("Clear Acknowledged Warnings (1)");
    await expect(page.locator("#setAckCount")).toHaveText("1 acknowledged warning");
    await page.locator("#setAckClear").click();
    await expect(page.locator("#setAckClear")).toHaveText("Clear Acknowledged Warnings");
    await closeSettings(page);
    if (await page.locator("#appMenuPanel").isVisible()) await page.locator("#appMenuBtn").click();
    await tapPin(page, 3);
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Reset Preferences restores Alert and Standard without clearing rig dimensions", async ({ page }) => {
    const errors = await boot(page);
    await openSettings(page);
    await page.locator("#setRigHeightFt").fill("12");
    await page.locator("#setRigHeightIn").fill("6");
    await openAdminMenuControls(page);
    await page.locator("#setWarnCat_low_clearance").selectOption("mute");
    await page.locator("#setWarnSensitivity").selectOption("relaxed");
    await page.locator("#setWarnReset").click();
    await expect(page.locator("#setWarnCat_low_clearance")).toHaveValue("alert");
    await expect(page.locator("#setWarnSensitivity")).toHaveValue("standard");
    await expect(page.locator("#setRigHeightFt")).toHaveValue("12");
    await expect(page.locator("#setRigHeightIn")).toHaveValue("6");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Warning Categories and Sensitivity stay in the Admin section for Admin and hide for guest and viewer", async ({ page }) => {
    const errors = attachConsoleGuard(page);

    await mockApi(page, PINS, null, { role: "admin" });
    await unlock(page);
    await openAdminMenuControls(page);
    await expect(page.locator("#menuAdminBlock")).toBeVisible();
    await expect(page.locator("#setWarnGroup")).toBeVisible();
    await expect(page.locator("#setWarnCatsTitle")).toHaveText("Warning Categories");
    await expect(page.locator("#setWarnSensitivity")).toBeVisible();
    await expect(page.locator("#setWarnReset")).toBeVisible();
    await expect(page.locator("#setAckClear")).toBeVisible();
    await page.locator("#setClose").click();
    await clickLock(page);

    await mockApi(page, PINS, null, { role: "guest" });
    await unlock(page, { pin: "0000" });
    await openSettings(page);
    await expect(page.locator("#setAdminGroup")).toBeHidden();
    await expect(page.locator("#setWarnGroup")).toBeHidden();
    await expect(page.locator("#setWarnSensitivity")).toBeHidden();
    await page.locator("#setClose").click();
    await clickLock(page);

    await mockApi(page, PINS, null, { role: "viewer" });
    await unlock(page);
    await openSettings(page);
    await expect(page.locator("#setAdminGroup")).toBeHidden();
    await expect(page.locator("#setWarnGroup")).toBeHidden();
    await expect(page.locator("#setWarnSensitivity")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

for (const viewport of [
  { name: "tablet", width: 1366, height: 1024 },
  { name: "iPhone", width: 390, height: 844 },
]) {
  for (const theme of [
    { name: "Sunlight", value: "day" },
    { name: "Night", value: "night" },
  ]) {
    test(`${viewport.name} ${theme.name}: warning prefs, cab alerts, and ack controls stay readable with no overflow`, async ({ page }) => {
      const errors = await boot(page, { viewport, theme: theme.value });
      await openAdminMenuControls(page);
      await page.locator("#menuAdminBlock").scrollIntoViewIfNeeded();
      await expect(page.locator("#menuAdminBlock")).toBeVisible();
      await expect(page.locator("#setWarnCatsTitle")).toBeVisible();
      await expect(page.locator("#setWarnCat_low_clearance")).toBeVisible();
      await expect(page.locator("#setWarnSensitivity")).toBeVisible();
      await page.locator("#setWarnSensitivity").scrollIntoViewIfNeeded();
      const catBox = await page.locator("#setWarnCat_approach_road").boundingBox();
      const sensBox = await page.locator("#setWarnSensitivity").boundingBox();
      expect(catBox.height).toBeGreaterThanOrEqual(44);
      expect(sensBox.height).toBeGreaterThanOrEqual(44);
      await assertNoHorizontalOverflow(page);
      await page.locator("#setClose").click();
      await page.locator("#settingsDrawer").waitFor({ state: "hidden" });

      await tapPin(page, 3);
      await expect(page.locator("#pinDetailsPanel")).toBeVisible();
      await expect(page.locator("#rigAlert.open")).toHaveCount(0);
      const warnToggle = page.locator("#pinDetailsPanel .pin-warn-toggle");
      await warnToggle.waitFor({ state: "visible" });
      if ((await warnToggle.getAttribute("aria-expanded")) !== "true") await warnToggle.click();
      await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");
      const ok = await page.locator("#pinDetailsPanel .warn-ok").boundingBox();
      expect(ok.height).toBeGreaterThanOrEqual(44);
      await assertNoHorizontalOverflow(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme.value);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
}
