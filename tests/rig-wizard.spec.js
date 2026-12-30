const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  expandFirstWarning,
  revealMapPin,
  openPinsDrawer,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-23T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Clearance Flip Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        warnings: [
          { category: "low_clearance", severity: "red", source: "nbi_bridge", text: "Main Street underpass 13'0\"", clearance_in: 156 },
        ],
      },
    ],
  },
  watched: {},
};

async function bootWizard(page) {
  const errors = attachConsoleGuard(page);
  await mockApi(page, DATA);
  await unlock(page, { keepWizard: true });
  await expect(page.locator("#rigWizard")).toBeVisible();
  return errors;
}

async function fillWizard(page, values) {
  await page.locator("#wizTractor").fill(String(values.tractor));
  await page.locator("#wizTrailer").fill(String(values.trailer));
  await page.locator("#wizNext").click();
  await expect(page.locator("#rigWizardStep")).toHaveText("Step 2 of 4");
  await page.locator("#wizCombined").fill(String(values.combined));
  await page.locator("#wizHeightFt").fill(String(values.heightFt));
  await page.locator("#wizHeightIn").fill(String(values.heightIn));
  await page.locator("#wizNext").click();
  await expect(page.locator("#rigWizardStep")).toHaveText("Step 3 of 4");
  await page.locator("#wizPinRear").fill(String(values.pinRear));
  await page.locator("#wizNext").click();
  await expect(page.locator("#rigWizardStep")).toHaveText("Step 4 of 4");
}

test.describe("First-Run Rig Setup Wizard", () => {
  test("auto-opens on a fresh device, supports Back/Next, and Skip for now does not reopen", async ({ page }) => {
    const errors = await bootWizard(page);
    await expect(page.locator("#rigWizardTitle")).toHaveText("Rig Setup");
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 1 of 4");
    await expect(page.locator("#wizTractor")).toHaveValue("31");
    await expect(page.locator("#wizTrailer")).toHaveValue("42");
    await expect(page.locator("#wizSkip")).toHaveText("Skip for now");
    await expect(page.locator("#wizBack")).toBeDisabled();

    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 2 of 4");
    await expect(page.locator("#wizCombined")).toHaveValue("72");
    await expect(page.locator("#wizCombined")).not.toHaveValue("");
    await expect(page.locator("#wizHeightFt")).toHaveValue("13");
    await expect(page.locator("#wizHeightIn")).toHaveValue("3");
    await expect(page.locator("#wizError")).toBeHidden();
    await page.locator("#wizBack").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 1 of 4");
    await page.locator("#wizNext").click();
    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 3 of 4");
    await expect(page.locator('label[for="wizPinRear"]')).toHaveText("Kingpin to trailer axle center (ft)");
    await expect(page.locator("#rigWizardLead")).toContainText("Enter kingpin to trailer axle center distance for swept-path turning checks.");
    await expect(page.locator('button[aria-label="About kingpin to trailer axle center"]')).toHaveAttribute(
      "data-tip",
      "Measure from the kingpin to the midpoint between two trailer axles, or to the center axle on a 3-axle rig. Used for swept-path turning checks. Default 31 ft."
    );
    await expect(page.locator("#wizPinRear")).toHaveValue("31");
    await expect(page.locator("#wizError")).toBeHidden();
    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 4 of 4");
    await expect(page.locator("#wizPhotoChoose")).toBeVisible();
    await expect(page.locator("#wizSave")).toHaveText("Save & Apply");

    await page.locator("#wizSkip").click();
    await expect(page.locator("#rigWizard")).toBeHidden();
    const skipped = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapRigWizard")));
    expect(skipped.status).toBe("skipped");
    await expect(page.locator("#fitSel")).toHaveCount(0);
    await expect(page.locator(".hdt-tag")).toHaveText("72+ ft HDT/big-rig");

    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await expect(page.locator("#rigWizard")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("saves all 5 fields, updates Fit labels and warning state immediately, and reopens prefilled", async ({ page }) => {
    const errors = await bootWizard(page);
    await fillWizard(page, {
      tractor: 30,
      trailer: 40,
      combined: 68,
      heightFt: 12,
      heightIn: 6,
      pinRear: 28.5,
    });
    await page.locator("#wizSave").click();
    await expect(page.locator("#rigWizard")).toBeHidden();

    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();

    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapSettings")));
    expect(stored.tractorLengthFt).toBe(30);
    expect(stored.trailerLengthFt).toBe(40);
    expect(stored.rigLengthFt).toBe(68);
    expect(stored.rigHeightInches).toBe(150);
    expect(stored.kingpinToAxleCenterFt).toBe(28.5);
    const wizard = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapRigWizard")));
    expect(wizard.status).toBe("done");

    await expect(page.locator("#fitSel")).toHaveCount(0);
    await expect(page.locator(".hdt-tag")).toHaveText("68+ ft HDT/big-rig");
    await expandFirstWarning(page);
    await expect(page.locator("#pinDetailsPanel .rig-badge")).toHaveCount(0);
    // The pins list is built when the drawer opens (v2026.12.29.19+), and the wizard kept it closed.
    await openPinsDrawer(page);
    await expect(page.locator('#list details.pin[data-pin="1"] .warn-item.sev-clear')).toContainText("clearance is OK");

    await openSettings(page);
    await expect(page.locator("#setRigTractor")).toHaveValue("30");
    await expect(page.locator("#setRigTrailer")).toHaveValue("40");
    await expect(page.locator("#setRigLength")).toHaveValue("68");
    await expect(page.locator("#setRigHeightFt")).toHaveValue("12");
    await expect(page.locator("#setRigHeightIn")).toHaveValue("6");
    await expect(page.locator("#setRigKingpin")).toHaveValue("28.5");
    await page.locator("#setRigWizard").click();
    await expect(page.locator("#rigWizard")).toBeVisible();
    await expect(page.locator("#wizTractor")).toHaveValue("30");
    await expect(page.locator("#wizTrailer")).toHaveValue("40");
    await page.locator("#wizNext").click();
    await expect(page.locator("#wizCombined")).toHaveValue("68");
    await expect(page.locator("#wizHeightFt")).toHaveValue("12");
    await expect(page.locator("#wizHeightIn")).toHaveValue("6");
    await page.locator("#wizNext").click();
    await expect(page.locator('label[for="wizPinRear"]')).toHaveText("Kingpin to trailer axle center (ft)");
    await expect(page.locator("#wizPinRear")).toHaveValue("28.5");
    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 4 of 4");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("fresh first run advances Step 1 to 4 with default lengths and no blank-field snags", async ({ page }) => {
    const errors = await bootWizard(page);
    await expect(page.locator("#wizTractor")).toHaveValue("31");
    await expect(page.locator("#wizTrailer")).toHaveValue("42");
    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 2 of 4");
    await expect(page.locator("#wizCombined")).toHaveValue("72");
    await expect(page.locator("#wizError")).toBeHidden();
    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 3 of 4");
    await expect(page.locator('label[for="wizPinRear"]')).toHaveText("Kingpin to trailer axle center (ft)");
    await expect(page.locator("#wizPinRear")).toHaveValue("31");
    await expect(page.locator("#wizError")).toBeHidden();
    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 4 of 4");
    await expect(page.locator("#wizSave")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("shows a visible Step 2 or Step 3 validation error when a required length is blank", async ({ page }) => {
    const errors = await bootWizard(page);
    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 2 of 4");
    await page.locator("#wizCombined").fill("");
    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 2 of 4");
    await expect(page.locator("#wizError")).toBeVisible();
    await expect(page.locator("#wizError")).toHaveText("Enter a combined length from 1 to 200 ft.");
    await page.locator("#wizCombined").fill("72");
    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 3 of 4");
    await page.locator("#wizPinRear").fill("");
    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 3 of 4");
    await expect(page.locator("#wizError")).toBeVisible();
    await expect(page.locator("#wizError")).toHaveText("Enter a kingpin to trailer axle center distance from 0.1 to 80 ft.");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("guest users also get the first-run wizard and can skip it", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page, DATA, null, { role: "guest" });
    await unlock(page, { pin: "0000", keepWizard: true });
    await expect(page.locator("#guestBadge")).toBeVisible();
    await expect(page.locator("#rigWizard")).toBeVisible();
    await page.locator("#wizSkip").click();
    await expect(page.locator("#rigWizard")).toBeHidden();
    await expect(page.locator("#guestBadge")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
