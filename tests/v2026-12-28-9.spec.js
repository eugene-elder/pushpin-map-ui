const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  closePinsDrawer,
  revealMapPin,
} = require("./helpers");

function line(lat, lon, dlat, dlon, n) {
  const coords = [];
  for (let i = 0; i < n; i++) coords.push([lat + dlat * i, lon + dlon * i]);
  return coords;
}

const B75 = {
  number: 1075,
  label: "B75",
  place: "Sugar Hills Golf Club (Harvest Host), KS",
  region: "KS",
  color: "Purple",
  meaning: "BTBT",
  status: "confirmed",
  fit_verified: true,
  lat: 39.3444,
  lon: -101.78685,
  train_noise: true,
  train_noise_note: "Active railroad crossing nearby.",
  access_geometry: {
    status: "pass",
    summary: "Wide open gravel parking area at Sugar Hills Golf Club (Harvest Host); ample turning space for 70-ft HDT + 5th wheel.",
    largest_parked_rig_ft: 80,
    entrance_lat: 39.3436,
    entrance_lon: -101.7861,
    route_segments: [
      {
        label: "From I-70 Northeastbound",
        kind: "approach",
        direction: "northeastbound",
        highway: "I-70",
        distance_mi: 9.35,
        severity: "amber",
        coords: line(39.3273, -101.7263, 0.0004, -0.0014, 8),
        note: "Eastbound on I-70, take the US 24 Business exit toward Goodland, turn left onto Commerce Road, turn left onto Old US Highway 24, turn right onto County Road 16, and turn left into the Sugar Hills Golf Club entrance.",
      },
      {
        label: "From I-70 Westbound",
        kind: "approach",
        direction: "westbound",
        highway: "I-70",
        distance_mi: 5.06,
        severity: "green",
        coords: line(39.3436, -101.7861, -0.0002, 0.0011, 8),
        note: "Westbound on I-70, take the Goodland exit, turn right onto Commerce Road, turn left onto Old US Highway 24, turn right onto County Road 16, and turn left into the Sugar Hills Golf Club entrance.",
      },
    ],
    swept_path: {
      status: "tight",
      approaches: [
        { label: "From I-70 Northeastbound", direction: "northeastbound", turns_detected: 4, status: "tight" },
        { label: "From I-70 Westbound", direction: "westbound", turns_detected: 4, status: "clean" },
      ],
      tight_turns: [
        {
          lat: 39.327283,
          lon: -101.726334,
          turn_angle_deg: 96.5,
          radius_ft: 44.2,
          approach_index: 0,
          approach_label: "From I-70 Northeastbound",
          direction: "northeastbound",
        },
      ],
    },
  },
  bridges: {
    status: "flagged",
    items: [
      { road_name: "15 ROAD (RS 878)", reason: "low load rating (29t operating)", operating_tons: 29, clearance_in: 1199.6, lat: 39.361661, lon: -101.800453 },
    ],
  },
};

const PIN91 = {
  number: 91,
  place: "Goodland KOA Journey, Goodland, KS",
  region: "KS",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 39.338412,
  lon: -101.697613,
  is_rv_park: true,
  train_noise: true,
  train_noise_note: "Active railroad crossing nearby.",
  access_geometry: {
    status: "tight",
    summary: "Goodland KOA Journey (Goodland, KS), z18 satellite: the entrance drive turns east off the road west of the park. The entrance and exit turns are tight for the 72 ft rig. Swept path: min outer turn radius ~42.2 ft.",
    entrance_lat: 39.338412,
    entrance_lon: -101.697613,
    route_segments: [
      {
        label: "From I-70 Northeastbound",
        kind: "approach",
        direction: "northeastbound",
        distance_mi: 2.96,
        coords: line(39.3290, -101.6891, 0.0003, -0.0004, 6),
        note: "Turn north off the frontage road into the Goodland KOA entrance drive.",
      },
      {
        label: "From I-70 Westbound",
        kind: "approach",
        direction: "westbound",
        distance_mi: 2.82,
        coords: line(39.3384, -101.6976, -0.0003, 0.0003, 6),
        note: "Turn north off the frontage road into the Goodland KOA entrance drive.",
      },
    ],
    swept_path: {
      approaches: [
        { label: "From I-70 Northeastbound", direction: "northeastbound", turns_detected: 1, status: "tight" },
        { label: "From I-70 Westbound", direction: "westbound", turns_detected: 1, status: "clean" },
      ],
      tight_turns: [
        {
          lat: 39.329043,
          lon: -101.689075,
          turn_angle_deg: 117.2,
          radius_ft: 42.7,
          approach_index: 0,
          approach_label: "From I-70 Northeastbound",
        },
      ],
    },
  },
  bridges: { status: "clear", items: [] },
};

const PIN189 = {
  number: 189,
  place: "Tucson KOA Resort, Tucson, AZ",
  region: "AZ",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 32.157992,
  lon: -110.923361,
  is_rv_park: true,
  train_noise: false,
  access_geometry: {
    status: "verified_approaches",
    summary: "Tucson KOA Resort (Tucson, AZ): approach off I-10 Exits 264/264B via Irvington Rd and S Country Club Rd. Two verified highway-to-entrance approach routes stored from I-10 Eastbound and Westbound.",
    entrance_lat: 32.157992,
    entrance_lon: -110.923361,
    route_segments: [
      {
        label: "From I-10 Eastbound (Exit 264B, Palo Verde Rd / Irvington Rd / S Country Club Rd)",
        kind: "approach",
        direction: "eastbound",
        distance_mi: 3.02,
        coords: [[32.157992, -110.923361], [32.162, -110.93], [32.168, -110.94]],
        note: "From I-10 Eastbound, take Exit 264B (Palo Verde Rd North), turn left on Irvington Rd, then left on S Country Club Rd directly to the main entrance.",
      },
      {
        label: "From I-10 Westbound (Exit 264, Irvington Rd / S Country Club Rd)",
        kind: "approach",
        direction: "westbound",
        distance_mi: 3.1,
        coords: [[32.157992, -110.923361], [32.15, -110.91], [32.145, -110.90]],
        note: "From I-10 Westbound, take Exit 264, turn left on Irvington Rd, then left on S Country Club Rd directly to the main entrance.",
      },
    ],
    swept_path: {
      rig_length_ft: 72,
      approach_evals: [null, null],
    },
  },
  bridges: {
    items: [
      { road_name: "22nd Street", reason: "weight-posted (22t operating)", operating_tons: 22, clearance_in: 201.2, lat: 32.207, lon: -110.9444 },
    ],
  },
};

const BRIDGE_ON_ROUTE = {
  number: 12,
  place: "Bridge On Route Park",
  region: "TX",
  color: "Blue",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
  access_geometry: {
    status: "tight",
    summary: "Last-mile approach crosses a posted bridge.",
    entrance_lat: 31.0,
    entrance_lon: -99.0,
    max_rig_observed_ft: 70,
    entrance_road_mi: 0.4,
    route_segments: [
      {
        label: "From I-70 Westbound",
        kind: "approach",
        direction: "westbound",
        distance_mi: 1.2,
        coords: [[31.0, -99.01], [31.0, -99.0]],
        note: "Stay on the frontage road to the entrance.",
      },
      {
        label: "From I-70 Eastbound",
        kind: "approach",
        direction: "eastbound",
        distance_mi: 1.8,
        coords: [[31.01, -98.99], [31.0, -99.0]],
        note: "Take the east exit to the entrance.",
      },
    ],
    rail_crossings: {
      items: [{ lat: 31.0, lon: -99.005, name: "County Road rail crossing" }],
    },
    swept_path: {
      approaches: [
        { label: "From I-70 Westbound", direction: "westbound", turns_detected: 2 },
        { label: "From I-70 Eastbound", direction: "eastbound", turns_detected: 3 },
      ],
      tight_turns: [],
    },
  },
  bridges: {
    items: [
      { road_name: "County Road", reason: "weight-posted (28t operating)", operating_tons: 28, clearance_in: 168, lat: 31.0, lon: -99.005 },
    ],
  },
};

const NO_ROUTE = {
  number: 3,
  place: "Summary Only Park",
  region: "OK",
  color: "Blue",
  status: "confirmed",
  fit_verified: true,
  lat: 35.4,
  lon: -97.5,
  is_rv_park: true,
  access_geometry: {
    status: "pass",
    notes: "Turn-in reviewed from satellite.",
    largest_parked_rig_ft: 70,
    turning_radius_note: "Open apron, no pinch points observed.",
    entrance_lat: 35.4002,
    entrance_lon: -97.5003,
  },
};

const DATA = {
  pins: {
    updated_at: "2026-12-29T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [PIN91, PIN189, BRIDGE_ON_ROUTE, NO_ROUTE],
    btbt_pins: [B75],
  },
  watched: {},
};

async function boot(page) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1366, height: 1024 });
  await mockApi(page, DATA);
  await unlock(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.14");
  return errors;
}

async function dismissTrainHornIfOpen(page) {
  const ok = page.locator("#trainHornExplainerOk");
  if (await ok.isVisible().catch(() => false)) await ok.click();
}

async function openDetails(page, key) {
  await closePinsDrawer(page);
  await revealMapPin(page, key);
  await page.locator(`.mpin[data-key="${key}"]`).click();
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  await dismissTrainHornIfOpen(page);
  if (await page.locator("#rigAlert.open").count()) await page.locator("#rigAlertDismiss").click();
  return panel;
}

async function openSection(panel, key) {
  const section = panel.locator(`.pin-sec[data-section="${key}"]`);
  if ((await section.getAttribute("class") || "").includes("collapsed")) {
    await section.locator(".pin-sec-h").click();
  }
  await expect(section).toHaveClass(/open/);
  return section;
}

test.describe("HDT Pin Map v2026.12.29.14 Approach Routes and Rig Fit", () => {
  test("B75 lists both routes, marks Westbound Recommended, and moves largest observed rig to Rig Fit", async ({ page }) => {
    const errors = await boot(page);
    const panel = await openDetails(page, "b1075");
    const approach = await openSection(panel, "approach");
    await expect(approach.locator(".access-status")).toHaveText("Pass");
    await expect(approach.locator(".access-rig")).toHaveText("Turning checks assume a 72 ft truck and fifth wheel.");
    await expect(approach.locator(".access-meta").first()).toContainText("ample turning space for your rig");
    await expect(approach).not.toContainText("Largest observed rig");
    await expect(approach).not.toContainText("70-ft HDT");
    await expect(approach).not.toContainText("z18");
    const rows = approach.locator(".approach-route-row");
    await expect(rows).toHaveCount(2);
    const east = rows.nth(0);
    const west = rows.nth(1);
    await expect(east.locator(".approach-route-title")).toHaveText("From I-70 Northeastbound");
    await expect(east).toContainText("Eastbound on I-70");
    await expect(east).toContainText("9.4 driving miles");
    await expect(east).toContainText("4 turns");
    await expect(east).toContainText("1 tight turn");
    await expect(east).toContainText("about 97° turn, 44 ft radius");
    await expect(east).toContainText("No posted bridges on this route.");
    await expect(east.locator(".approach-route-rec")).toHaveCount(0);
    await expect(west.locator(".approach-route-title")).toHaveText("From I-70 Westbound");
    await expect(west).toContainText("5.1 driving miles");
    await expect(west).toContainText("no tight turns");
    await expect(west.locator(".approach-route-rec")).toHaveText("Recommended");
    await expect(approach).not.toContainText("Entrance road");
    await expect(panel.locator(".b-train")).toHaveText("Train Noise");

    await west.hover();
    await expect(west).toHaveClass(/is-hot/);
    await expect(page.locator("#parkLeaflet path.approach-route.approach-route-hot")).toHaveCount(1);

    const fit = await openSection(panel, "fit");
    await expect(fit.locator(".pin-sec-h")).toContainText("Rig Fit");
    await expect(fit).toContainText("Largest observed rig: 80 ft");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pin 91 recommends the clean shorter Westbound route and keeps Train Noise park-level", async ({ page }) => {
    const errors = await boot(page);
    const panel = await openDetails(page, "m91");
    const approach = await openSection(panel, "approach");
    await expect(approach.locator(".access-status")).toHaveText("Tight");
    await expect(approach.locator(".access-meta").first()).toContainText("Goodland KOA Journey");
    await expect(approach.locator(".access-meta").first()).not.toContainText("72 ft");
    await expect(approach.locator(".access-meta").first()).not.toContainText("z18");
    await expect(approach.locator(".access-meta").first()).not.toContainText("Swept path");
    const rows = approach.locator(".approach-route-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("1 tight turn");
    await expect(rows.nth(0)).toContainText("about 117° turn, 43 ft radius");
    await expect(rows.nth(1).locator(".approach-route-rec")).toHaveText("Recommended");
    await expect(rows.nth(1)).toContainText("2.8 driving miles");
    await expect(approach).toContainText("No posted bridges on this route.");
    await expect(panel.locator(".b-train")).toHaveText("Train Noise");
    const fit = await openSection(panel, "fit");
    await expect(fit).not.toContainText("Largest observed rig");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pin 189 Tucson KOA lists both I-10 routes and recommends the shorter Eastbound drive", async ({ page }) => {
    const errors = await boot(page);
    const panel = await openDetails(page, "m189");
    const approach = await openSection(panel, "approach");
    await expect(approach.locator(".access-status")).toHaveText("Verified Approaches");
    await expect(approach.locator(".access-meta").first()).toContainText("approach off I-10 Exits 264/264B");
    await expect(approach.locator(".access-meta").first()).not.toContainText("stored from");
    const rows = approach.locator(".approach-route-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator(".approach-route-title")).toContainText("From I-10 Eastbound");
    await expect(rows.nth(0)).toContainText("3.0 driving miles");
    await expect(rows.nth(0)).toContainText("Turn details not listed.");
    await expect(rows.nth(0).locator(".approach-route-rec")).toHaveText("Recommended");
    await expect(rows.nth(1)).toContainText("3.1 driving miles");
    await expect(rows.nth(1).locator(".approach-route-rec")).toHaveCount(0);
    await expect(approach).toContainText("No posted bridges on this route.");
    await expect(approach).not.toContainText("72 ft HDT");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("route rows show nearby bridges, rail crossings, and entrance road length when those fields exist", async ({ page }) => {
    const errors = await boot(page);
    const panel = await openDetails(page, "m12");
    const approach = await openSection(panel, "approach");
    const west = approach.locator(".approach-route-row").nth(0);
    await expect(west).toContainText("County Road");
    await expect(west).toContainText("weight-posted (28t operating)");
    await expect(west).toContainText("28 tons");
    await expect(west).toContainText("168 in clearance");
    await expect(west).toContainText("County Road rail crossing");
    await expect(west).toContainText("Entrance road: 0.4 mi");
    await expect(west.locator(".approach-route-rec")).toHaveText("Recommended");
    const fit = await openSection(panel, "fit");
    await expect(fit).toContainText("Largest observed rig: 70 ft");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pins with no routes keep No approach route listed yet", async ({ page }) => {
    const errors = await boot(page);
    const panel = await openDetails(page, "m3");
    const approach = await openSection(panel, "approach");
    await expect(approach).toContainText("No approach route listed yet.");
    await expect(approach.locator(".approach-route-row")).toHaveCount(0);
    await expect(approach).not.toContainText("Largest observed rig");
    const fit = await openSection(panel, "fit");
    await expect(fit).toContainText("Largest observed rig: 70 ft");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("saved Combined Length is used in the Approach Routes rig line", async ({ page }) => {
    const errors = await boot(page);
    await page.evaluate(() => {
      localStorage.setItem("pinmapSettings", JSON.stringify({
        tractorLengthFt: 30,
        trailerLengthFt: 40,
        rigLengthFt: 68,
        kingpinToAxleCenterFt: 31,
      }));
    });
    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    const panel = await openDetails(page, "b1075");
    const approach = await openSection(panel, "approach");
    await expect(approach.locator(".access-rig")).toHaveText("Your rig: 68 ft combined (30 ft truck + 40 ft fifth wheel), kingpin to axle 31 ft.");
    await expect(approach.locator(".access-rig")).not.toContainText("70 ft combined");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
