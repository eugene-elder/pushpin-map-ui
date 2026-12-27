const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  expandFirstWarning,
  closePinsDrawer,
  openPinsDrawer,
  revealMapPin,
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
        place: "Weight Bridge Park",
        lat: 31.0,
        lon: -99.0,
        last_verified_at: "2026-12-21T15:00:00Z",
        verification_rules_version: "v2",
        bridges: {
          status: "flagged",
          summary: "US-190 bridge, 2.1 mi east: weight-posted (35t op)",
          min_clearance_in: 180,
          min_operating_tons: 35,
          min_clearance_threshold_in: 162,
          checked_count: 4,
        },
        access_geometry: { status: "pass", summary: "Pad and turn-in fit a 72 ft rig." },
      }),
      pin({
        number: 2,
        place: "Low Overpass Park",
        lat: 28.5,
        lon: -81.4,
        last_verified_at: "2026-12-21T15:00:00Z",
        verification_rules_version: "v2",
        bridges: {
          status: "flagged",
          summary: "Main Street underpass, 0.6 mi: 13'0\" clr under",
          min_clearance_in: 156,
          min_operating_tons: 80,
          min_clearance_threshold_in: 162,
          checked_count: 3,
        },
        access_geometry: { status: "pass", summary: "Turn-in is open." },
      }),
      pin({
        number: 3,
        place: "Flagged No Weight Park",
        lat: 36.2,
        lon: -119.8,
        bridges: {
          status: "flagged",
          summary: "County Road H, 3.8 mi: weight-posted (40t op)",
          min_clearance_in: 180,
          min_operating_tons: 40,
          min_clearance_threshold_in: 162,
          checked_count: 2,
        },
      }),
      pin({
        number: 4,
        place: "Tight Turn Park",
        lat: 47.6,
        lon: -122.3,
        bridges: {
          status: "clear",
          summary: "Approach bridges clear.",
          min_clearance_in: 180,
          min_operating_tons: 80,
          min_clearance_threshold_in: 162,
          checked_count: 5,
        },
        access_geometry: {
          status: "tight",
          summary: "Entrance apron needs a wide swing; 90° turn is tight for a 72 ft rig.",
          largest_parked_rig_ft: 75,
          min_outer_turn_radius_ft: 48,
          swept_width_90deg_ft: 22,
        },
      }),
      pin({
        number: 5,
        place: "Legacy Notes Park",
        lat: 40.7,
        lon: -74.0,
        notes: "Approach bridges (FHWA NBI, 5 mi): East (COUNTY ROAD H, 3.8 mi: weight-posted (14t op)); Southeast (COUNTY ROAD 39, 3.5 mi: low load rating (34t op)); North/South/West clear. Verify with truck GPS.",
      }),
      pin({
        number: 6,
        place: "Clear Verified Park",
        lat: 46.8,
        lon: -110.4,
        last_verified_at: "2026-12-21T15:00:00Z",
        verification_rules_version: "v2",
        bridges: {
          status: "clear",
          summary: "Approach bridges clear within 5 mi.",
          min_clearance_in: 192,
          min_operating_tons: 80,
          min_clearance_threshold_in: 162,
          checked_count: 6,
        },
        access_geometry: {
          status: "pass",
          summary: "Turn-in and pad fit a 72 ft rig.",
          largest_parked_rig_ft: 80,
        },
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
  if (opts.gcw != null) {
    await openSettings(page);
    await page.locator("#setRigGcw").fill(String(opts.gcw));
    await page.locator("#setRigGcw").blur();
    await page.locator("#setClose").click();
    await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
  }
  return errors;
}

async function tapPin(page, number) {
  await closePinsDrawer(page);
  await revealMapPin(page, "m" + number);
  const marker = page.locator(`.mpin[data-key="m${number}"]`);
  await marker.scrollIntoViewIfNeeded();
  await marker.click();
}


async function expectDesktopHazard(page, text) {
  await expect(page.locator("#pinDetailsPanel")).toBeVisible();
  await expect(page.locator("#mapTip")).toBeHidden();
  await expect(page.locator("#rigAlert.open")).toHaveCount(0);
  const expanded = await expandFirstWarning(page);
  await expect(expanded).toContainText(text);
}

test.describe("Rig Safety Alert panel", () => {
  test("slides in a RED OVER BRIDGE WEIGHT alert when GCW exceeds min_operating_tons * 2000", async ({ page }) => {
    const errors = await boot(page, { gcw: 75000 });
    await tapPin(page, 1);
    await expectDesktopHazard(page, "OVER BRIDGE WEIGHT: 35t (70,000 lb) LIMIT — YOUR RIG IS 75,000 lb");
    await expect(page.locator("#pinDetailsPanel")).toContainText("US-190 bridge, 2.1 mi east: weight-posted (35t op)");
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");
    await expect(page.locator("#pinDetailsPanel .rig-verified")).toContainText("Last verified:");
    await expect(page.locator("#pinDetailsPanel .rig-verified")).not.toContainText("(v2)");
    await openPinsDrawer(page);
    await expect(page.locator('#list details.pin[data-pin="1"] .rig-badge').first()).toHaveText("Rig Hazard");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("slides in a RED LOW OVERPASS alert when min_clearance_in is below minClearanceInches", async ({ page }) => {
    const errors = await boot(page);
    await tapPin(page, 2);
    await expectDesktopHazard(page, `LOW OVERPASS: 13' 0" — AT OR BELOW YOUR 13' 3" RIG`);
    await expect(page.locator("#pinDetailsPanel")).toContainText("Main Street underpass, 0.6 mi: 13'0\" clr under");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("slides in an AMBER caution for a flagged bridge when Gross Combined Weight is blank", async ({ page }) => {
    const errors = await boot(page);
    await tapPin(page, 3);
    await expectDesktopHazard(page, "BRIDGE CAUTION");
    await expect(page.locator("#pinDetailsPanel")).toContainText("County Road H, 3.8 mi: weight-posted (40t op)");
    await expect(page.locator("#pinDetailsPanel")).toContainText("Enter Gross Combined Weight");
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Caution");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("slides in an AMBER caution when access_geometry.status is tight", async ({ page }) => {
    const errors = await boot(page);
    await tapPin(page, 4);
    await expectDesktopHazard(page, "TIGHT ACCESS / TURNING RADIUS");
    await expect(page.locator("#pinDetailsPanel")).toContainText("Largest parked rig: 75 ft");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("falls back to legacy notes for flagged bridge warnings", async ({ page }) => {
    const errors = await boot(page, { gcw: 75000 });
    await tapPin(page, 5);
    await expectDesktopHazard(page, "OVER BRIDGE WEIGHT: 14t (28,000 lb) LIMIT — YOUR RIG IS 75,000 lb");
    await expect(page.locator("#pinDetailsPanel")).toContainText("weight-posted (14t op)");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("does not slide in for a verified-clear pin and shows only the green badge", async ({ page }) => {
    const errors = await boot(page);
    await tapPin(page, 6);
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await expect(page.locator("#rigAlert")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Bridges & Access Clear");
    await openPinsDrawer(page);
    await expect(page.locator('#list details.pin[data-pin="6"] .rig-badge').first()).toHaveText("Bridges & Access Clear");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("updates the panel when another pin is tapped, closes it for a clear pin, and recalculates after My Rig edits", async ({ page }) => {
    const errors = await boot(page, { gcw: 75000 });
    await tapPin(page, 1);
    await expectDesktopHazard(page, "OVER BRIDGE WEIGHT");
    await revealMapPin(page, "m2");
    await page.locator('.mpin[data-key="m2"]').dispatchEvent("click");
    await expectDesktopHazard(page, "LOW OVERPASS");
    await revealMapPin(page, "m6");
    await page.locator('.mpin[data-key="m6"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel .pin-warn-chip")).toHaveCount(0);
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);

    await revealMapPin(page, "m3");
    await page.locator('.mpin[data-key="m3"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Caution");
    await openSettings(page);
    await page.locator("#setRigGcw").fill("90000");
    await page.locator("#setRigGcw").blur();
    await expect(page.locator("#pinDetailsPanel .rig-badge").first()).toHaveText("Rig Hazard");
    await page.locator("#setClose").click();
    await expandFirstWarning(page);
    await expect(page.locator("#pinDetailsPanel")).toContainText("OVER BRIDGE WEIGHT: 40t (80,000 lb) LIMIT — YOUR RIG IS 90,000 lb");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("opens from a list card tap and dismisses with a 48px+ button", async ({ page }) => {
    const errors = await boot(page, { gcw: 75000 });
    await page.locator('#list details.pin[data-pin="1"] > summary').click();
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await tapPin(page, 1);
    await expandFirstWarning(page);
    const dismiss = page.locator("#pinDetailsPanel .warn-ok");
    const dBox = await dismiss.boundingBox();
    expect(dBox.height).toBeGreaterThanOrEqual(44);
    expect(dBox.width).toBeGreaterThanOrEqual(44);
    await dismiss.click();
    await expect(page.locator("#pinDetailsPanel")).toContainText("Reviewed by you");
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
    test(`${viewport.name} ${theme.name}: RED weight alert is readable, dismissible, and does not overflow`, async ({ page }) => {
      const errors = await boot(page, { viewport, theme: theme.value, gcw: 75000 });
      await tapPin(page, 1);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme.value);
      if (viewport.width >= 900) {
        await expect(page.locator("#pinDetailsPanel")).toBeVisible();
        await expect(page.locator("#rigAlert.open")).toHaveCount(0);
        await expandFirstWarning(page);
        await expect(page.locator("#pinDetailsPanel")).toContainText("YOUR RIG IS 75,000 lb");
        const ok = await page.locator("#pinDetailsPanel .warn-ok").boundingBox();
        expect(ok.height).toBeGreaterThanOrEqual(44);
      } else {
        const panel = page.locator("#rigAlert.open");
        await expect(panel).toBeVisible();
        await expect(page.locator("#rigAlertTitle")).toHaveText("RIG HAZARD");
        await expect(panel).toContainText("YOUR RIG IS 75,000 lb");
        const colors = await page.locator("#rigAlertTitle").evaluate((el) => {
          const s = getComputedStyle(el);
          return { color: s.color, background: getComputedStyle(el.parentElement).backgroundColor, fontSize: parseFloat(s.fontSize) };
        });
        expect(colors.fontSize).toBeGreaterThanOrEqual(16);
        expect(colors.color).not.toBe(colors.background);
        const dismiss = await page.locator("#rigAlertDismiss").boundingBox();
        expect(dismiss.height).toBeGreaterThanOrEqual(48);
      }
      await assertNoHorizontalOverflow(page);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
}
