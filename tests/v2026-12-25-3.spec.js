const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const {
  mockApi,
  unlock,
  openAppMenu,
  attachConsoleGuard,
  openPinsDrawer,
  closePinsDrawer,
  revealMapPin,
  unclusterMapPins,
  openMapFilters,
  openMapLayers,
} = require("./helpers");

async function legendCheck(page, key) {
  await openMapFilters(page);
  return page.locator(`#mapLegend .map-filter-opt[data-legend="${key}"] input[type="checkbox"]`);
}

async function coeLayerCheck(page) {
  await openMapLayers(page);
  return page.locator("#layerCoeCheck");
}

const DATA = {
  pins: {
    updated_at: "2026-12-25T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Disclaimer Test Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

const DISCLAIMER_P1 =
  'HDT Pin Map is a free, HDT RV community-maintained informational planning aid provided "as is" with no warranties of any kind, express or implied. Road conditions, bridge clearances, weight postings, construction, weather, park layouts, tree overhang, and property rules change without notice, and third-party public datasets (including FHWA, FRA, Esri, OpenStreetMap, USACE, and user/video reports) may be incomplete, delayed, or inaccurate. Links to third-party sources are provided for identification only and do not imply endorsement or guarantee accuracy.';
const DISCLAIMER_P2 =
  "You are solely responsible for the safe operation of your vehicle and trailer at all times. Never rely on HDT Pin Map as a substitute for official highway signage, dedicated RV or big-rig GPS routing, local laws, physical inspection of entrances and clearances, or your own judgment as the driver. Whenever possible, please have a passenger or navigator operate HDT Pin Map while the rig is moving. While the tablet layout is designed for quick glances and simple one-tap controls in line with voluntary NHTSA driver-distraction guidelines, always follow applicable state hands-free laws and pull safely off the road before searching, typing, or reading detailed park notes.";
const DISCLAIMER_P3 =
  "By using HDT Pin Map, you assume all risks of travel, routing, parking, and maneuvering, and agree that the creator, contributors, and maintainers are not liable for any personal injury, death, property damage, vehicle or rig damage, towing costs, fines, or other losses arising from your use of or reliance on this application or its data.";
const DISCLAIMER_LINKS = [
  { name: "FHWA", href: "https://highways.dot.gov/about/about-fhwa" },
  { name: "FRA", href: "https://railroads.dot.gov/about-fra/about-fra" },
  { name: "Esri", href: "https://www.esri.com/en-us/about/about-esri/overview" },
  { name: "OpenStreetMap", href: "https://osmfoundation.org/" },
  { name: "USACE", href: "https://www.usace.army.mil/About/" },
];

async function assertDisclaimerSurface(page, root) {
  await expect(page.locator(root)).toContainText(DISCLAIMER_P1);
  await expect(page.locator(root)).toContainText(DISCLAIMER_P2);
  await expect(page.locator(root)).toContainText(DISCLAIMER_P3);
  await expect(page.locator(root)).not.toContainText("commercial truck routing");
  await expect(page.locator(root)).not.toContainText("Do not interact with this app while driving.");
  for (const link of DISCLAIMER_LINKS) {
    const loc = page.locator(`${root} a`, { hasText: new RegExp("^" + link.name + "$") });
    await expect(loc).toHaveCount(1);
    await expect(loc).toBeVisible();
    await expect(loc).toHaveAttribute("href", link.href);
    await expect(loc).toHaveAttribute("target", "_blank");
    await expect(loc).toHaveAttribute("rel", "noopener noreferrer");
    const color = await loc.evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe("rgb(11, 61, 145)");
  }
}

test("HTML shells keep disclaimer copy, official links, and versions in sync", async () => {
  const app = fs.readFileSync(path.join(__dirname, "..", "app.html"), "utf8");
  const index = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  expect(app).toBe(index);
  expect(app).toContain('const UI_VERSION = "v2026.12.29.14"');
  expect(app).toContain('const DISCLAIMER_VERSION = "2026-12-25.2"');
  expect(app.split("HDT RV community-maintained informational planning aid").length - 1).toBe(2);
  expect(app.split("dedicated RV or big-rig GPS routing").length - 1).toBe(2);
  expect(app.split("Whenever possible, please have a passenger or navigator operate HDT Pin Map while the rig is moving.").length - 1).toBe(2);
  expect(app.split("Links to third-party sources are provided for identification only and do not imply endorsement or guarantee accuracy.").length - 1).toBe(2);
  for (const link of DISCLAIMER_LINKS) {
    const snippet = `href="${link.href}" target="_blank" rel="noopener noreferrer">${link.name}</a>`;
    expect(app.split(snippet).length - 1).toBe(2);
  }
});

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "iPhone", width: 390, height: 844 },
]) {
  test(`disclaimer edits appear on the first-run gate and Help / About on ${viewport.name}`, async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockApi(page, DATA);
    await page.goto("/app.html");
    await expect(page.locator("#disclaimerGate")).toBeVisible();
    await assertDisclaimerSurface(page, "#disclaimerGate");

    await page.locator("#disclaimerCheck").check();
    await page.locator("#disclaimerAgree").click();
    await expect(page.locator("#disclaimerGate")).toBeHidden();
    const stored = await page.evaluate(() => localStorage.getItem("pinmapDisclaimerVersion"));
    expect(stored).toBe("2026-12-25.2");

    await unlock(page, { keepDrawerClosed: true });
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.14");
    await openAppMenu(page);
    await page.locator("#menuHelpAbout").click();
    await expect(page.locator("#aboutModal")).toBeVisible();
    await page.locator("#aboutDisclaimer").scrollIntoViewIfNeeded();
    await assertDisclaimerSurface(page, "#aboutDisclaimer");
    await expect(page.locator("#aboutVersion")).toHaveText("v2026.12.29.14");
    expect(errors, errors.join("\n")).toEqual([]);
  });
}

const LEGEND_DATA = {
  pins: {
    updated_at: "2026-12-25T12:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Green", hex: "#2e7d32", meaning: "Family" },
    ],
    pins: [
      {
        number: 1,
        place: "Commercial Park One",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        status: "confirmed",
        fit_verified: true,
        lat: 31.1,
        lon: -99.1,
        is_rv_park: true,
      },
      {
        number: 2,
        place: "Commercial Park Two",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        status: "confirmed",
        fit_verified: true,
        lat: 32.2,
        lon: -98.2,
        is_rv_park: true,
      },
      {
        number: 3,
        place: "FamCamp Base",
        region: "TX",
        color: "Green",
        meaning: "Family",
        location_type: "military_famcamp",
        status: "confirmed",
        fit_verified: true,
        lat: 33.3,
        lon: -97.3,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

async function expectOnlyLocationType(page, key) {
  await openPinsDrawer(page);
  await page.locator("#catTrigger").click();
  await expect(page.locator("#catMenu")).toBeVisible();
  for (const value of [
    "commercial_rv_park",
    "public_campground",
    "military_famcamp",
    "dispersed_public_land",
    "overnight_parking",
    "host_club_stop",
    "friend",
  ]) {
    const box = page.locator(`#catOptions input[type=checkbox][value="${value}"]`);
    if (value === key) await expect(box).toBeChecked();
    else await expect(box).not.toBeChecked();
  }
  await page.locator("#q").click();
  await expect(page.locator("#catMenu")).toBeHidden();
  await closePinsDrawer(page);
}

test("legend None then a Location Type still shows matching pins and stays synced", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, LEGEND_DATA);
  await unlock(page, { keepDrawerClosed: true });
  await unclusterMapPins(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.14");

  const commercial = await legendCheck(page, "commercial_rv_park");
  const famcamp = await legendCheck(page, "military_famcamp");
  await expect(page.locator("#mainLeaflet .mpin")).toHaveCount(3);
  await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)");

  await page.locator("#legendNoneBtn").click();
  await expect(page.locator("#mainLeaflet .mpin")).toHaveCount(0);
  await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (0)");
  await expect(commercial).not.toBeChecked();
  await expect(famcamp).not.toBeChecked();

  await commercial.check();
  await expect(commercial).toBeChecked();
  await expect(famcamp).not.toBeChecked();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m3"]')).toHaveCount(0);
  expect(await page.locator("#mainLeaflet .mpin").count()).toBeGreaterThan(0);
  await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (2)");
  await expectOnlyLocationType(page, "commercial_rv_park");

  await openMapFilters(page);
  await page.locator("#legendNoneBtn").click();
  await famcamp.check();
  await expect(famcamp).toBeChecked();
  await expect(commercial).not.toBeChecked();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m3"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toHaveCount(0);
  expect(await page.locator("#mainLeaflet .mpin").count()).toBeGreaterThan(0);
  await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (1)");
  await expectOnlyLocationType(page, "military_famcamp");

  await openMapFilters(page);
  await page.locator("#legendNoneBtn").click();
  await openPinsDrawer(page);
  await page.locator("#catTrigger").click();
  await page.locator('#catOptions input[type=checkbox][value="commercial_rv_park"]').check();
  await page.locator("#q").click();
  await closePinsDrawer(page);
  await expect(await legendCheck(page, "commercial_rv_park")).toBeChecked();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toBeVisible();
  await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (2)");

  await openMapFilters(page);
  await page.locator("#legendNoneBtn").click();
  await openPinsDrawer(page);
  await page.locator("#statusTrigger").click();
  await page.locator("#statusClear").click();
  await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: None");
  await page.locator("#q").click();
  await closePinsDrawer(page);
  await (await legendCheck(page, "commercial_rv_park")).check();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toBeVisible();
  await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (2)");
  await openPinsDrawer(page);
  await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: All");
  expect(errors, errors.join("\n")).toEqual([]);
});

const OVERNIGHT_DATA = {
  pins: {
    updated_at: "2026-12-25T12:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Purple", hex: "#6d28d9", meaning: "BTBT" },
    ],
    pins: [
      {
        number: 1,
        place: "Casino Overnight Lot",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "overnight_parking",
        status: "confirmed",
        fit_verified: true,
        lat: 31.4,
        lon: -99.4,
        is_rv_park: false,
      },
      {
        number: 2,
        place: "Commercial Park One",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        status: "confirmed",
        fit_verified: true,
        lat: 32.2,
        lon: -98.2,
        is_rv_park: true,
      },
    ],
    btbt_pins: [
      {
        number: 90,
        place: "BTBT Casino Pullout",
        region: "TX",
        color: "Purple",
        meaning: "BTBT",
        location_type: "overnight_parking",
        status: "best guess",
        fit_verified: true,
        map_placement: "best guess",
        lat: 33.3,
        lon: -97.3,
      },
      {
        number: 91,
        place: "BTBT Auto Lot",
        region: "TX",
        color: "Purple",
        meaning: "BTBT",
        location_type: "overnight_parking",
        status: "new",
        fit_verified: true,
        lat: 34.1,
        lon: -96.1,
      },
    ],
  },
  watched: {},
};

test("legend None then Overnight Lot / Casino shows matching pins including BTBT best-guess lots", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, OVERNIGHT_DATA);
  await unlock(page, { keepDrawerClosed: true });
  await unclusterMapPins(page);

  await openMapFilters(page);
  const overnightRow = page.locator('#mapLegend .map-filter-opt[data-legend="overnight_parking"]');
  const overnight = overnightRow.locator('input[type="checkbox"]');
  await expect(overnight).toBeVisible();
  await expect(overnightRow.locator(".lg-label")).toHaveText("Overnight Lot / Casino");
  await expect(page.locator("#editLocationType option[value='overnight_parking']")).toHaveText("Overnight Lot / Casino");
  await openPinsDrawer(page);
  await page.locator("#catTrigger").click();
  await expect(page.locator('#catOptions input[type=checkbox][value="overnight_parking"]')).toHaveAttribute("aria-label", "Overnight Lot / Casino");
  await expect(page.locator("#catOptions")).toContainText("Overnight Lot / Casino");
  await page.locator("#q").click();
  await closePinsDrawer(page);

  await openMapFilters(page);
  await page.locator("#legendNoneBtn").click();
  await expect(page.locator("#mainLeaflet .mpin")).toHaveCount(0);
  await overnight.check();
  await expect(overnight).toBeChecked();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-key="b90"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-key="b91"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toHaveCount(0);
  await expect(page.locator("#mainLeaflet .mpin")).toHaveCount(3);
  await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)");
  await expectOnlyLocationType(page, "overnight_parking");
  expect(errors, errors.join("\n")).toEqual([]);
});

const COE_LAYER = {
  version: "1.0",
  updated_at: "2026-12-25T12:00:00Z",
  source: "Recreation.gov RIDB + USACE",
  plotted_count: 2,
  parks: [
    {
      id: "COE-2001",
      facility_id: "2001",
      name: "Legend COE Park",
      state: "TX",
      lake_or_project: "Test Lake",
      lat: 32.8,
      lon: -96.8,
      status: "open",
      status_label: "Open",
      sites_45_plus: 8,
      sites_60_plus: 4,
      sites_70_plus: 2,
      max_site_length_ft: 80,
      pull_through_count: 3,
    },
    {
      id: "COE-2002",
      facility_id: "2002",
      name: "Second COE Park",
      state: "TX",
      lake_or_project: "Other Lake",
      lat: 35.5,
      lon: -97.5,
      status: "open",
      status_label: "Open",
      sites_45_plus: 6,
      sites_60_plus: 2,
      sites_70_plus: 0,
      max_site_length_ft: 60,
      pull_through_count: 1,
    },
  ],
};

test("COE Parks pill stays visible, toggles the layer, turns off on None, and syncs with Filters", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, LEGEND_DATA, COE_LAYER);
  await unlock(page, { keepDrawerClosed: true });
  await unclusterMapPins(page);

  const coePill = await coeLayerCheck(page);
  const coeRow = page.locator('#mapLayersList .map-filter-opt[data-legend="coe"]');
  await expect(coePill).toBeVisible();
  await expect(coePill).toBeChecked();
  await expect(coeRow.locator(".lg-label")).toHaveText("Corps of Engineers parks");
  await expect(page.locator("#showCoe")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('#mainLeaflet .mpin[data-key="cCOE-2001"]')).toBeVisible();

  await coePill.uncheck();
  await expect(coePill).not.toBeChecked();
  await expect(page.locator('#mainLeaflet .mpin[data-key="cCOE-2001"]')).toHaveCount(0);
  await coePill.check();
  await expect(coePill).toBeChecked();
  await expect(coeRow).toContainText("(2)");
  await expect(page.locator('#mainLeaflet .mpin[data-key="cCOE-2001"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-key="cCOE-2002"]')).toBeVisible();
  await openPinsDrawer(page);
  await expect(page.locator("#showCoe")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#showCoe")).toContainText("COE Parks (2)");
  await closePinsDrawer(page);

  await openPinsDrawer(page);
  await page.locator("#showCoe").click();
  await expect(page.locator("#showCoe")).toHaveAttribute("aria-pressed", "false");
  await closePinsDrawer(page);
  await expect(await coeLayerCheck(page)).not.toBeChecked();
  await expect(page.locator('#mainLeaflet .mpin[data-key="cCOE-2001"]')).toHaveCount(0);

  await (await coeLayerCheck(page)).check();
  await expect(page.locator("#layerCoeCheck")).toBeChecked();
  await openMapFilters(page);
  await page.locator("#legendNoneBtn").click();
  await expect(await coeLayerCheck(page)).not.toBeChecked();
  await openPinsDrawer(page);
  await expect(page.locator("#showCoe")).toHaveAttribute("aria-pressed", "false");
  await closePinsDrawer(page);
  await expect(page.locator('#mainLeaflet .mpin[data-key="cCOE-2001"]')).toHaveCount(0);
  await expect(await legendCheck(page, "commercial_rv_park")).not.toBeChecked();

  await (await coeLayerCheck(page)).check();
  await expect(page.locator("#layerCoeCheck")).toBeChecked();
  await expect(page.locator('#mainLeaflet .mpin[data-key="cCOE-2001"]')).toBeVisible();
  await expect(await legendCheck(page, "commercial_rv_park")).not.toBeChecked();
  await openPinsDrawer(page);
  await expect(page.locator("#showCoe")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#showCoe")).toContainText("COE Parks (2)");
  expect(errors, errors.join("\n")).toEqual([]);
});

const ZERO_COUNT_DATA = {
  pins: {
    updated_at: "2026-12-25T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Searchable Commercial Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        status: "confirmed",
        fit_verified: true,
        lat: 31.1,
        lon: -99.1,
        is_rv_park: true,
        map_placement: "best guess",
      },
      {
        number: 2,
        place: "Quiet Overnight Lot",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "overnight_parking",
        status: "confirmed",
        fit_verified: true,
        lat: 32.2,
        lon: -98.2,
      },
    ],
    draft_pins: [{ draft_id: "D1", name: "Working Draft", lat: 33.0, lon: -97.0 }],
    stay_away: [{ id: "SA1", name: "Steep Lot", location: "Amarillo, TX", lat: 35.2, lon: -101.8 }],
  },
  watched: {},
};

test("zero-count legend pills stay hidden while dataset categories remain visible during search", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, ZERO_COUNT_DATA);
  await unlock(page, { keepDrawerClosed: true });
  await unclusterMapPins(page);

  await openMapFilters(page);
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="commercial_rv_park"]')).toBeVisible();
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="overnight_parking"]')).toBeVisible();
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="overnight_parking"] .lg-label')).toHaveText("Overnight Lot / Casino");
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="bestGuess"]')).toBeVisible();
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="draft"]')).toBeVisible();
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="StayAway"]')).toHaveCount(0);
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="military_famcamp"]')).toHaveCount(0);
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="friend"]')).toHaveCount(0);
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="public_campground"]')).toHaveCount(0);
  await openMapLayers(page);
  await expect(page.locator("#layerCoeCheck")).toBeVisible();

  await openPinsDrawer(page);
  await expect(page.locator('#editLocationType option[value="military_famcamp"]')).toHaveCount(1);
  await expect(page.locator('#catOptions input[type=checkbox][value="military_famcamp"]')).toHaveCount(1);
  await page.locator("#q").fill("Searchable Commercial");
  await closePinsDrawer(page);

  await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toHaveCount(0);
  await openMapFilters(page);
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="commercial_rv_park"]')).toBeVisible();
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="overnight_parking"]')).toBeVisible();
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="bestGuess"]')).toBeVisible();
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="draft"]')).toBeVisible();
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="StayAway"]')).toHaveCount(0);
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="military_famcamp"]')).toHaveCount(0);
  await openMapLayers(page);
  await expect(page.locator("#layerCoeCheck")).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});

const FILTER_HELP = [
  {
    id: "catTitleInfo",
    title: "Location Type",
    text: "Type of property: commercial RV park, public campground, overnight lot/casino, Member Stay, or your personal pins. Friends / Personal pins are strictly private to your own account and never shown to anyone else.",
  },
  {
    id: "siteTypeTitleInfo",
    title: "Overnight Site Type",
    text: "How the stop is used overnight: RV Park, Boondock, or Other.",
  },
  {
    id: "statusTitleInfo",
    title: "Status",
    text: "Confirmed: verified to fit 70+ ft HDT rigs via satellite, approaches, bridges, and/or firsthand stay. Best Guess: unverified — awaiting automated pipeline & satellite check. No Verified Fit: could not be confirmed for 70+ ft HDT rigs. Stay Away: red pins stay off the zoomed-out overview map and appear after you zoom in to the close-up park view, unless you filter Stay Away only, search for that spot, or open it from Admin review.",
  },
  {
    id: "srcTitleInfo",
    title: "Source / YouTube Channel",
    text: "Filter stops by the 70+ ft HDT YouTube creators or sources that covered them.",
  },
  {
    id: "hookTitleInfo",
    title: "Hookups",
    text: "Filters parks with confirmed electric, water, or sewer info; parks marked Unknown are hidden when a specific hookup is chosen.",
  },
];

async function snapshotFilterState(page) {
  return page.evaluate(() => ({
    cat: document.getElementById("catTriggerLabel").textContent,
    src: document.getElementById("srcTriggerLabel").textContent,
    status: document.getElementById("statusTriggerLabel").textContent,
    pins: document.getElementById("pinsDrawerToggle").textContent,
    siteAll: document.getElementById("siteTypeAll").getAttribute("aria-pressed"),
    hookElectric: document.getElementById("hookElectricAll").getAttribute("aria-pressed"),
    hookWater: document.getElementById("hookWaterAll").getAttribute("aria-pressed"),
    hookSewer: document.getElementById("hookSewerAll").getAttribute("aria-pressed"),
    siteChecked: [...document.querySelectorAll("#siteTypeBox input[type=checkbox]")].map((el) => el.checked),
    hookChecked: [...document.querySelectorAll("#hookFilters input[type=checkbox]")].map((el) => el.checked),
  }));
}

async function expectPopoverInViewport(page) {
  const box = await page.locator("#filterInfoPop").boundingBox();
  const vp = page.viewportSize();
  expect(box).toBeTruthy();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
}

async function openFilterHelp(page, item, mode) {
  const btn = page.locator("#" + item.id);
  await btn.scrollIntoViewIfNeeded();
  await expect(btn).toBeVisible();
  if (mode === "tap") await btn.tap();
  else await btn.click();
  const pop = page.locator("#filterInfoPop");
  await expect(pop).toBeVisible();
  await expect(pop.locator("strong")).toHaveText(item.title);
  await expect(pop.locator("p")).toHaveText(item.text);
  await expect(btn).toHaveAttribute("aria-expanded", "true");
  await expectPopoverInViewport(page);
}

async function assertFilterHelpPopovers(page, mode) {
  const errors = attachConsoleGuard(page);
  await mockApi(page, LEGEND_DATA);
  await unlock(page, { keepDrawerClosed: true });
  await openPinsDrawer(page);

  await expect(page.locator("#pinsDrawer .info-i")).toHaveCount(6);
  await expect(page.locator("#fitSel")).toHaveCount(0);
  await expect(page.locator("#fitFilterLabelInfo")).toHaveCount(0);
  await expect(page.locator("#hookTitle")).toHaveText("Hookups");
  const before = await snapshotFilterState(page);

  for (const item of FILTER_HELP) {
    await openFilterHelp(page, item, mode);
    expect(await snapshotFilterState(page)).toEqual(before);
    await page.keyboard.press("Escape");
    await expect(page.locator("#filterInfoPop")).toBeHidden();
    await expect(page.locator("#" + item.id)).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#pinsDrawer")).toHaveAttribute("data-open", "true");
    expect(await snapshotFilterState(page)).toEqual(before);
  }

  await openFilterHelp(page, FILTER_HELP[0], mode);
  if (mode === "tap") await page.locator("#q").tap();
  else await page.locator("#q").click();
  await expect(page.locator("#filterInfoPop")).toBeHidden();
  expect(await snapshotFilterState(page)).toEqual(before);

  if (mode === "click") {
    await page.locator("#catTitleInfo").hover();
    await expect(page.locator("#filterInfoPop")).toBeVisible();
    await expect(page.locator("#filterInfoPop p")).toHaveText(FILTER_HELP[0].text);
    await page.locator("#q").hover();
    await expect(page.locator("#filterInfoPop")).toBeHidden();
    expect(await snapshotFilterState(page)).toEqual(before);
  }

  expect(errors, errors.join("\n")).toEqual([]);
}

test.describe("Filters drawer help popovers on desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test("open on click, show exact help, close on Esc and tap-away, and leave filters unchanged", async ({ page }) => {
    await assertFilterHelpPopovers(page, "click");
  });
});

test.describe("Filters drawer help popovers on iPhone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("open on tap, show exact help, close on Esc and tap-away, and leave filters unchanged", async ({ page }) => {
    await assertFilterHelpPopovers(page, "tap");
  });
});
