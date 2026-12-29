const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  enterPin,
  dismissRigWizardIfOpen,
  openSettings,
  openAdminMenuControls,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  assertTouchTargets,
} = require("./helpers");

const DEFAULT_READOUT = `13' 3" (159 in) · Red ≤ 13' 3" · Yellow 13' 4" · Green ≥ 13' 5"`;
const RIG_TARGETS = [
  "#setRigTractor",
  "#setRigTrailer",
  "#setRigLength",
  "#setRigHeightFt",
  "#setRigHeightIn",
  "#setRigKingpin",
  "#setRigGcw",
  "#setRigAxle",
  "#setWarnSensitivity",
  "#setWarnReset",
  "#setAckClear",
];

async function boot(page) {
  const errors = attachConsoleGuard(page);
  await mockApi(page);
  await unlock(page);
  await openSettings(page);
  return errors;
}

test.describe("My Rig (HDT) settings", () => {
  test("shows default rig values, blank optional fields, and version v2026.12.29.13", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.13");
    await expect(page.locator("#setRigGroup h3")).toHaveText("My Rig (HDT)");
    await expect(page.locator("#setRigReset")).toHaveCount(0);
    await expect(page.locator("#setReset")).toHaveText("Reset to Defaults");
    await expect(page.locator("#setRigTractor")).toHaveValue("31");
    await expect(page.locator("#setRigTrailer")).toHaveValue("42");
    await expect(page.locator('label[for="setRigLength"]')).toHaveText("Combined Length (ft)");
    await expect(page.locator("#setRigLength")).toHaveValue("72");
    await expect(page.locator("#setRigLength")).toHaveAttribute("inputmode", "numeric");
    await expect(page.getByText("Tractor + trailer overall, bumper to bumper. Default 72 ft for a 70-foot-and-above HDT/big-rig.")).toHaveCount(0);
    await expect(page.getByText("Rear-mounted pin. Default 31 ft.")).toHaveCount(0);
    await expect(page.locator("#setRigHeightLabel")).toHaveText("Rig Height");
    await expect(page.getByText("Enter your exact rig height. Default 13 ft 3 in.")).toBeVisible();
    await expect(page.locator("#setRigHeightRule")).toContainText("Red (Danger)");
    await expect(page.locator("#setRigHeightRule")).toContainText("at or below your rig height");
    await expect(page.locator("#setRigHeightRule")).toContainText("Yellow (Caution)");
    await expect(page.locator("#setRigHeightRule")).toContainText("exactly 1 inch higher");
    await expect(page.locator("#setRigHeightRule")).toContainText("Green (OK / Clear)");
    await expect(page.locator("#setRigHeightRule")).toContainText("2 or more inches higher");
    await page.locator('button[aria-label="About Combined Length"]').click();
    await expect(page.locator("#infoPop")).toContainText("Measure bumper to bumper; usually less than truck + trailer added together. Default 72 ft.");
    await page.locator('button[aria-label="About Rig Height"]').click();
    await expect(page.locator("#infoPop")).toContainText("Enter your exact rig height.");
    await expect(page.locator("#infoPop")).toContainText("Red (Danger)");
    await expect(page.locator("#setRigHeightFt")).toHaveValue("13");
    await expect(page.locator("#setRigHeightIn")).toHaveValue("3");
    await expect(page.locator("#setRigReadout")).toHaveText(DEFAULT_READOUT);
    const tiers = await page.evaluate(() => ({
      red: bridgeHeightTier(159, 159),
      yellow: bridgeHeightTier(160, 159),
      green: bridgeHeightTier(161, 159),
      measuredRed: measureCategorizedWarning({ clearance_in: 159 }, getRigSettings()).sev,
      measuredYellow: measureCategorizedWarning({ clearance_in: 160 }, getRigSettings()).sev,
      measuredGreen: measureCategorizedWarning({ clearance_in: 161 }, getRigSettings()).sev,
      markerRed: evaluateBridgeHazard({ clearance_in: 159 }, getRigSettings()),
      markerYellow: evaluateBridgeHazard({ clearance_in: 160 }, getRigSettings()),
      markerGreen: evaluateBridgeHazard({ clearance_in: 161 }, getRigSettings()),
    }));
    expect(tiers).toEqual({
      red: "danger",
      yellow: "warning",
      green: "clear",
      measuredRed: "danger",
      measuredYellow: "warning",
      measuredGreen: "clear",
      markerRed: "danger",
      markerYellow: "caution",
      markerGreen: "clear",
    });
    await expect(page.locator("#setRigKingpin")).toHaveValue("31");
    await expect(page.locator("#setRigKingpin")).toHaveAttribute("inputmode", "decimal");
    await expect(page.locator("#setRigGcw")).toHaveValue("");
    await expect(page.locator("#setRigAxle")).toHaveValue("");
    await expect(page.locator("#setRigGcw")).toHaveAttribute("inputmode", "numeric");
    await expect(page.locator("#setRigAxle")).toHaveAttribute("inputmode", "numeric");
    await expect(page.getByText("Loaded tractor + RV combined (for bridge weight limits)")).toBeVisible();
    await expect(page.getByText("Optional — for bridges with posted axle limits")).toBeVisible();
    await expect(page.getByText("For turning radius & off-tracking: measure kingpin to midpoint between 2 axles (or center axle on 3-axle rigs). Default 31 ft.")).toBeVisible();
    await openAdminMenuControls(page);
    await expect(page.locator("#menuAdminBlock")).toBeVisible();
    await expect(page.locator("#setWarnCatsTitle")).toHaveText("Warning Categories");
    await expect(page.locator("#setWarnSensitivity")).toHaveValue("standard");
    await expect(page.locator("#setWarnCat_low_clearance")).toHaveValue("alert");

    const rig = await page.evaluate(() => getRigSettings());
    expect(rig).toEqual({
      tractorLengthFt: 31,
      trailerLengthFt: 42,
      rigLengthFt: 72,
      rigWidthFt: 8.5,
      rigHeightInches: 159,
      minClearanceInches: 160,
      kingpinToAxleCenterFt: 31,
      grossCombinedWeightLbs: null,
      heaviestAxleWeightLbs: null,
      warningPrefs: {
        low_clearance: "alert",
        weight_limit: "alert",
        tight_turn: "alert",
        approach_road: "alert",
        gatehouse: "alert",
        low_limbs: "alert",
        flood_closure: "alert",
        gravel_road: "alert",
      },
      warningSensitivity: "standard",
    });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("edits every rig field, updates the live readout, and persists across reload", async ({ page }) => {
    const errors = await boot(page);
    const prefPatches = [];
    page.on("request", (req) => {
      if (req.url().includes("/preferences") && req.method() === "PATCH") prefPatches.push(req.postData() || "");
    });
    await page.locator("#setRigTractor").fill("30");
    await page.locator("#setRigTrailer").fill("40");
    await page.locator("#setRigLength").fill("68");
    await page.locator("#setRigHeightFt").fill("12");
    await page.locator("#setRigHeightIn").fill("6");
    await expect(page.locator("#setRigReadout")).toHaveText(`12' 6" (150 in) · Red ≤ 12' 6" · Yellow 12' 7" · Green ≥ 12' 8"`);
    await page.locator("#setRigKingpin").fill("18.5");
    await page.locator("#setRigGcw").fill("42000");
    await page.locator("#setRigAxle").fill("18000");
    await page.locator("#setRigAxle").blur();
    await expect.poll(() => prefPatches.some((body) => /"rigHeightInches"\s*:\s*150/.test(body))).toBe(true);

    let stored = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapSettings")));
    expect(stored.tractorLengthFt).toBe(30);
    expect(stored.trailerLengthFt).toBe(40);
    expect(stored.rigLengthFt).toBe(68);
    expect(stored.rigHeightInches).toBe(150);
    expect(stored.kingpinToAxleCenterFt).toBe(18.5);
    expect(stored.grossCombinedWeightLbs).toBe(42000);
    expect(stored.heaviestAxleWeightLbs).toBe(18000);

    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await openSettings(page);
    await expect(page.locator("#setRigTractor")).toHaveValue("30");
    await expect(page.locator("#setRigTrailer")).toHaveValue("40");
    await expect(page.locator("#setRigLength")).toHaveValue("68");
    await expect(page.locator("#setRigHeightFt")).toHaveValue("12");
    await expect(page.locator("#setRigHeightIn")).toHaveValue("6");
    await expect(page.locator("#setRigReadout")).toHaveText(`12' 6" (150 in) · Red ≤ 12' 6" · Yellow 12' 7" · Green ≥ 12' 8"`);
    await expect(page.locator("#setRigKingpin")).toHaveValue("18.5");
    await expect(page.locator("#setRigGcw")).toHaveValue("42000");
    await expect(page.locator("#setRigAxle")).toHaveValue("18000");
    expect(await page.evaluate(() => getRigSettings().minClearanceInches)).toBe(151);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("clamps inches to 0–11", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#setRigReset")).toHaveCount(0);
    await page.locator("#setRigHeightIn").fill("15");
    await expect(page.locator("#setRigHeightIn")).toHaveValue("11");
    await expect(page.locator("#setRigReadout")).toHaveText(`13' 11" (167 in) · Red ≤ 13' 11" · Yellow 14' 0" · Green ≥ 14' 1"`);
    await page.locator("#setRigHeightIn").fill("-2");
    await expect(page.locator("#setRigHeightIn")).toHaveValue("0");
    await expect(page.locator("#setRigReadout")).toHaveText(`13' 0" (156 in) · Red ≤ 13' 0" · Yellow 13' 1" · Green ≥ 13' 2"`);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Reset to Defaults asks for confirmation, Cancel keeps settings, and Confirm resets them", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#setRigReset")).toHaveCount(0);
    await page.locator("#setReset").scrollIntoViewIfNeeded();
    await page.locator('#settingsDrawer button[aria-label="About Reset to Defaults"]').click();
    await expect(page.locator("#infoPop")).toContainText("Resets every setting on this page back to factory defaults: theme, text size, map and satellite zooms, nearby radius, list choices, and My Rig information, plus warning preferences and acknowledged warnings. Your pins, your sign-in PIN, and your watched videos are not touched.");

    await page.locator("#setTheme").selectOption("night");
    await page.locator("#setRigTractor").fill("28");
    await page.locator("#setRigTrailer").fill("38");
    await page.locator("#setRigLength").fill("80");
    await page.locator("#setRigKingpin").fill("20");
    await page.locator("#setRigGcw").fill("50000");
    await page.locator("#setRigAxle").fill("20000");
    await page.locator("#setRigLength").dispatchEvent("change");

    await page.locator("#setReset").click();
    await expect(page.locator("#setResetConfirmModal")).toBeVisible();
    await expect(page.locator("#setResetConfirmTitle")).toHaveText("Are you sure?");
    await expect(page.locator("#setResetConfirmCancel")).toHaveText("Cancel");
    await expect(page.locator("#setResetConfirmReset")).toHaveText("Reset to Defaults");
    await page.locator("#setResetConfirmCancel").click();
    await expect(page.locator("#setResetConfirmModal")).toBeHidden();
    await expect(page.locator("#setTheme")).toHaveValue("night");
    await expect(page.locator("#setRigTractor")).toHaveValue("28");
    await expect(page.locator("#setRigTrailer")).toHaveValue("38");
    await expect(page.locator("#setRigLength")).toHaveValue("80");
    await expect(page.locator("#setRigKingpin")).toHaveValue("20");
    await expect(page.locator("#setRigGcw")).toHaveValue("50000");
    await expect(page.locator("#setRigAxle")).toHaveValue("20000");

    await page.locator("#setReset").click();
    await expect(page.locator("#setResetConfirmModal")).toBeVisible();
    await page.locator("#setResetConfirmReset").click();
    await expect(page.locator("#setResetConfirmModal")).toBeHidden();
    await expect(page.locator("#setTheme")).toHaveValue("auto");
    await expect(page.locator("#setRigTractor")).toHaveValue("31");
    await expect(page.locator("#setRigTrailer")).toHaveValue("42");
    await expect(page.locator("#setRigLength")).toHaveValue("72");
    await expect(page.locator("#setRigHeightFt")).toHaveValue("13");
    await expect(page.locator("#setRigHeightIn")).toHaveValue("3");
    await expect(page.locator("#setRigReadout")).toHaveText(DEFAULT_READOUT);
    await expect(page.locator("#setRigKingpin")).toHaveValue("31");
    await expect(page.locator("#setRigGcw")).toHaveValue("");
    await expect(page.locator("#setRigAxle")).toHaveValue("");

    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapSettings")));
    expect(stored.tractorLengthFt).toBe(31);
    expect(stored.trailerLengthFt).toBe(42);
    expect(stored.rigLengthFt).toBe(72);
    expect(stored.rigHeightInches).toBe(159);
    expect(stored.kingpinToAxleCenterFt).toBe(31);
    expect(stored.grossCombinedWeightLbs).toBeNull();
    expect(stored.heaviestAxleWeightLbs).toBeNull();
    expect(stored.theme).toBe("auto");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("falls back to safe defaults when saved rig settings are missing or corrupt", async ({ page }) => {
    await mockApi(page);
    await page.goto("/app.html");
    await page.evaluate(() => localStorage.setItem("pinmapSettings", "{not json"));
    await page.reload();
    await enterPin(page, "1234");
    await page.locator("#app").waitFor({ state: "visible" });
    await dismissRigWizardIfOpen(page);
    await openSettings(page);
    await expect(page.locator("#setRigLength")).toHaveValue("72");
    await expect(page.locator("#setRigReadout")).toHaveText(DEFAULT_READOUT);

    await page.evaluate(() => {
      localStorage.setItem("pinmapSettings", JSON.stringify({
        rigLengthFt: "wide",
        rigHeightInches: -9,
        kingpinToAxleCenterFt: "nope",
        grossCombinedWeightLbs: "heavy",
        heaviestAxleWeightLbs: 0,
      }));
    });
    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await openSettings(page);
    await expect(page.locator("#setRigLength")).toHaveValue("72");
    await expect(page.locator("#setRigHeightFt")).toHaveValue("13");
    await expect(page.locator("#setRigHeightIn")).toHaveValue("3");
    await expect(page.locator("#setRigKingpin")).toHaveValue("31");
    await expect(page.locator("#setRigGcw")).toHaveValue("");
    await expect(page.locator("#setRigAxle")).toHaveValue("");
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
    test(`${viewport.name} ${theme.name}: rig controls are 44px+, readable, and do not overflow`, async ({ page }) => {
      const errors = attachConsoleGuard(page);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await mockApi(page);
      await unlock(page);
      await openSettings(page);
      await page.locator("#setTheme").selectOption(theme.value);
      await page.locator("#setRigGroup").scrollIntoViewIfNeeded();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme.value);
      await expect(page.locator("#setRigReadout")).toBeVisible();
      await expect(page.locator("#setRigReadout")).toHaveText(DEFAULT_READOUT);
      await assertTouchTargets(page, RIG_TARGETS);
      await assertNoHorizontalOverflow(page);
      const colors = await page.locator("#setRigReadout").evaluate((el) => {
        const s = getComputedStyle(el);
        return { color: s.color, background: s.backgroundColor, fontSize: parseFloat(s.fontSize) };
      });
      expect(colors.fontSize).toBeGreaterThanOrEqual(14);
      expect(colors.color).not.toBe(colors.background);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
}
