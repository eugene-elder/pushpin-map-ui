const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  closePinsDrawer,
  openPinsDrawer,
  unclusterMapPins,
} = require("./helpers");

function line(lat, lon, dlat, dlon, n) {
  const coords = [];
  for (let i = 0; i < n; i++) coords.push([lat + dlat * i, lon + dlon * i]);
  return coords;
}

const EAST_WEST_ROUTE = line(39.3444, -101.92, 0.00005, 0.018, 10);
const NORTH_SOUTH_ROUTE = line(39.22, -101.78685, 0.018, 0.00005, 10);

const DATA = {
  pins: {
    updated_at: "2026-12-29T00:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Pink", hex: "#c2185b", meaning: "National Park" },
      { color: "Orange", hex: "#ef6c00", meaning: "Friends" },
    ],
    pins: [
      {
        number: 1,
        place: "Appleton River Park",
        region: "WI",
        city: "Appleton",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        status: "confirmed",
        fit_verified: true,
        lat: 44.2619,
        lon: -88.4154,
        is_rv_park: true,
        source_channel: "Endless RVing",
        hdt_videos: [{ id: "applevid001", title: "Appleton overnight", url: "https://www.youtube.com/watch?v=applevid001", channel: "Endless RVing" }],
      },
      {
        number: 2,
        place: "Unverified Prairie Stop",
        region: "WI",
        city: "Appleton",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        status: "best guess",
        fit_verified: null,
        lat: 44.28,
        lon: -88.40,
        is_unknown: true,
        source_channel: "Switch It Up",
      },
      {
        number: 3,
        place: "Too Small Lot",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "public_campground",
        status: "no verified fit",
        fit_verified: false,
        lat: 31.2,
        lon: -98.8,
        is_rv_park: true,
        source_channel: "Endless RVing",
      },
      {
        number: 4,
        place: "Guessed Map Spot",
        region: "TX",
        color: "Pink",
        meaning: "National Park",
        location_type: "public_campground",
        status: "confirmed",
        fit_verified: true,
        map_placement: "best guess",
        lat: 31.4,
        lon: -98.6,
        is_other: true,
        source_channel: "Switch It Up",
      },
      {
        number: 75,
        label: "B75",
        place: "Wide Approach Park",
        region: "KS",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        status: "confirmed",
        fit_verified: true,
        lat: 39.3444,
        lon: -101.78685,
        is_rv_park: true,
        access_geometry: {
          status: "pass",
          entrance_lat: 39.3436,
          entrance_lon: -101.7861,
          route_segments: [
            {
              label: "From I-70 Eastbound",
              kind: "approach",
              coords: EAST_WEST_ROUTE,
            },
            {
              label: "From I-70 Westbound",
              kind: "approach",
              coords: NORTH_SOUTH_ROUTE,
            },
          ],
        },
      },
      {
        number: 76,
        place: "Site Offset Campground",
        region: "KS",
        color: "Blue",
        meaning: "Locations",
        location_type: "public_campground",
        status: "confirmed",
        fit_verified: true,
        lat: 38.5,
        lon: -100.5,
        site_lat: 38.5123,
        site_lon: -100.4567,
        is_rv_park: true,
      },
      {
        number: 91,
        place: "Goodland KOA Journey, Goodland, KS",
        region: "KS",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        status: "confirmed",
        fit_verified: true,
        lat: 39.338412,
        lon: -101.697613,
        is_rv_park: true,
        website: "https://koa.com/campgrounds/goodland/",
      },
    ],
    stay_away: [
      {
        id: "SA1",
        name: "Steep Stay Away Lot",
        location: "Amarillo, TX",
        lat: 35.2,
        lon: -101.8,
        warning_reason: "Too sloped to level",
      },
    ],
    btbt_pins: [
      {
        number: 70,
        label: "B70",
        place: "BTBT Wide Pad Park",
        region: "KS",
        color: "Purple",
        meaning: "Big Truck Big Travels",
        location_type: "public_campground",
        status: "confirmed",
        fit_verified: true,
        lat: 38.9,
        lon: -99.3,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

const COE = {
  version: "1.0",
  updated_at: "2026-12-29T00:00:00Z",
  parks: [
    {
      id: "COE-1",
      facility_id: "1",
      code: "C1",
      name: "Nebraska Tailwaters",
      state: "NE",
      lake_or_project: "Harlan County Lake",
      lat: 40.07,
      lon: -99.21,
      status: "open",
      status_label: "Open",
      sites_45_plus: 8,
      sites_60_plus: 4,
      sites_70_plus: 2,
      max_site_length_ft: 80,
      pull_through_count: 3,
    },
  ],
  plotted_count: 1,
  total_count: 1,
};

async function boot(page, opts) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1366, height: 1024 });
  const coe = opts && Object.prototype.hasOwnProperty.call(opts, "coe") ? opts.coe : null;
  await mockApi(page, DATA, coe, opts || { role: "viewer" });
  await unlock(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.11");
  await openPinsDrawer(page);
  await expect(page.locator("#filtersPanel")).toBeVisible();
  await expect(page.locator("#mapFiltersPanel")).toHaveCount(0);
  await expect(page.locator("#mapFiltersBtn")).toHaveCount(0);
  return errors;
}

async function waitForFilters(page) {
  await page.waitForTimeout(1100);
}

async function visibleMapPinCount(page) {
  await unclusterMapPins(page);
  return page.locator("#mainLeaflet .mpin").count();
}

function routePoints() {
  return EAST_WEST_ROUTE.concat(NORTH_SOUTH_ROUTE).concat([[39.3444, -101.78685]]);
}

test.describe("HDT Pin Map v2026.12.29.11 unified filters, places search, and #N zoom", () => {
  test("Reset, All/None scopes, Unverified, approximate locations, counts, and accordion", async ({ page }) => {
    const errors = await boot(page);

    await expect(page.locator("#filterResetBtn")).toHaveText("Reset");
    await expect(page.locator("#legendAllBtn")).toBeVisible();
    await expect(page.locator("#legendNoneBtn")).toBeVisible();
    await expect(page.locator("#approxLocationsToggle")).toBeChecked();
    await expect(page.locator('#mapStatusFilters input[value="human"]')).toBeChecked();
    await expect(page.locator('#mapStatusFilters input[value="ai"]')).toBeChecked();
    await expect(page.locator('#mapStatusFilters input[value="park_listing"]')).toBeChecked();
    await expect(page.locator('#mapStatusFilters input[value="unverified"]')).toBeChecked();
    await expect(page.locator('#mapStatusFilters input[value="best guess"]')).toHaveCount(0);
    await expect(page.locator("#mapStatusFilters")).toContainText("Verified by you or a driver");
    await expect(page.locator("#mapStatusFilters")).toContainText("AI checked");
    await expect(page.locator("#mapStatusFilters")).toContainText("Park listing");
    await expect(page.locator("#siteTypeTitle")).toHaveText("Overnight site type");
    await expect(page.locator("#siteTypeTitleInfo")).toBeVisible();
    await expect(page.locator("#siteTypeBox")).toContainText("Other overnight stop");
    await expect(page.locator("#siteTypeBox")).toContainText("Type not confirmed");
    await expect(page.locator("#srcTitle")).toHaveText("YouTube channels");
    await expect(page.locator("#filtersPanel")).not.toContainText("Source /");
    await expect(page.locator("#mapLayersBtn")).toBeVisible();

    await closePinsDrawer(page);
    await expect.poll(() => visibleMapPinCount(page)).toBeGreaterThanOrEqual(7);

    await openPinsDrawer(page);
    const commercialCount = page.locator('#mapLegend .map-filter-opt[data-legend="commercial_rv_park"] .lg-count');
    await expect(commercialCount).toHaveText("(4)");
    const unverifiedCount = page.locator('#mapStatusFilters .map-filter-opt[data-legend="status-unverified"] .lg-count');
    await expect(unverifiedCount).toHaveText("(1)");

    await page.locator('#mapStatusFilters input[value="unverified"]').uncheck();
    await waitForFilters(page);
    await closePinsDrawer(page);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toHaveCount(0);
    await openPinsDrawer(page);
    await expect(unverifiedCount).toHaveText("(0)");

    await page.locator("#filterResetBtn").click();
    await expect(page.locator('#mapStatusFilters input[value="human"]')).toBeChecked();
    await expect(page.locator('#mapStatusFilters input[value="ai"]')).toBeChecked();
    await expect(page.locator('#mapStatusFilters input[value="park_listing"]')).toBeChecked();
    await expect(page.locator('#mapStatusFilters input[value="unverified"]')).toBeChecked();
    await expect(page.locator("#approxLocationsToggle")).toBeChecked();
    await closePinsDrawer(page);
    await expect.poll(() => visibleMapPinCount(page)).toBeGreaterThanOrEqual(7);

    await openPinsDrawer(page);
    await page.locator("#approxLocationsToggle").uncheck();
    await waitForFilters(page);
    await closePinsDrawer(page);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m4"]')).toHaveCount(0);
    await openPinsDrawer(page);
    await expect(page.locator("#approxLocationsCount")).toHaveText("(0)");

    await page.locator("#filterResetBtn").click();
    await page.locator("#srcClear").click();
    await waitForFilters(page);
    await expect(page.locator('#mapLegend .map-filter-opt[data-legend="commercial_rv_park"] input')).toBeChecked();
    await expect(page.locator("#srcOptions input[type=checkbox]").first()).not.toBeChecked();
    await closePinsDrawer(page);
    await expect.poll(() => visibleMapPinCount(page)).toBe(0);

    await openPinsDrawer(page);
    await page.locator("#srcAll").click();
    await waitForFilters(page);
    await closePinsDrawer(page);
    await expect.poll(() => visibleMapPinCount(page)).toBeGreaterThanOrEqual(7);

    await openPinsDrawer(page);
    await page.locator("#legendNoneBtn").click();
    await closePinsDrawer(page);
    await expect.poll(() => visibleMapPinCount(page)).toBe(0);
    await openPinsDrawer(page);
    await expect(page.locator("#approxLocationsToggle")).not.toBeChecked();
    await expect(commercialCount).toHaveText("(0)");

    await page.locator("#legendAllBtn").click();
    await expect(page.locator("#approxLocationsToggle")).toBeChecked();
    await closePinsDrawer(page);
    await expect.poll(() => visibleMapPinCount(page)).toBeGreaterThanOrEqual(7);

    await openPinsDrawer(page);
    const pinSection = page.locator('#filtersPanel .pin-sec[data-filter-section="pins"]');
    await pinSection.locator(".pin-sec-h").click();
    await expect(pinSection).toHaveClass(/collapsed/);
    await expect(pinSection.locator(".pin-sec-body")).toBeHidden();
    await pinSection.locator(".pin-sec-h").click();
    await expect(pinSection.locator(".pin-sec-body")).toBeVisible();

    await page.locator("#filterResetBtn").click();
    await page.locator('#mapLegend .map-filter-opt[data-legend="public_campground"] input').uncheck();
    await waitForFilters(page);
    const publicCount = await page.locator('#mapLegend .map-filter-opt[data-legend="public_campground"] .lg-count').innerText();
    expect(publicCount).toBe("(0)");
    await closePinsDrawer(page);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m3"]')).toHaveCount(0);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m4"]')).toHaveCount(0);

    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("city, state search shows park matches then mocked Places with Add a pin here", async ({ page }) => {
    const errors = await boot(page);
    let nominatimCalls = 0;
    await page.route("https://nominatim.openstreetmap.org/**", async (route) => {
      nominatimCalls += 1;
      const url = new URL(route.request().url());
      expect(url.searchParams.get("countrycodes")).toBe("us,ca");
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            lat: "44.2619",
            lon: "-88.4154",
            display_name: "Appleton, Outagamie County, Wisconsin, United States",
            address: { city: "Appleton", state: "Wisconsin", country_code: "us" },
          },
        ]),
      });
    });

    await page.locator("#q").fill("#1");
    await page.waitForTimeout(800);
    expect(nominatimCalls).toBe(0);

    await page.locator("#q").fill("Ap");
    await page.waitForTimeout(800);
    expect(nominatimCalls).toBe(0);

    await page.locator("#q").fill("Appleton, Wisconsin");
    await expect(page.locator("#list")).toContainText("Appleton River Park");
    await expect(page.locator("#searchPlaces")).toBeVisible({ timeout: 4000 });
    await expect(page.locator("#searchPlaces")).toContainText("Places");
    await expect(page.locator("#searchPlaces .search-place-go")).toContainText("Appleton, Outagamie County, Wisconsin");
    const parkBox = await page.locator("#list").boundingBox();
    const placesBox = await page.locator("#searchPlaces").boundingBox();
    expect(placesBox.y).toBeLessThan(parkBox.y);

    await page.locator("#q").fill("Appleton WI");
    await expect(page.locator("#list")).toContainText("Appleton River Park");
    await expect(page.locator("#searchPlaces .search-place-add")).toHaveText("Add a pin here");

    await page.locator("#searchPlaces .search-place-add").click();
    await expect(page.locator("#personalPinModal")).toBeVisible();
    await expect(page.locator("#personalPinLat")).toHaveValue("44.2619");
    await expect(page.locator("#personalPinLon")).toHaveValue("-88.4154");
    await expect(page.locator("#personalPinRegion")).toHaveValue("WI");
    await page.locator("#personalPinCancel").click();

    await page.locator("#searchPlaces .search-place-go").click();
    await expect.poll(async () => page.evaluate(() => mainLeaflet.getZoom())).toBeGreaterThanOrEqual(11);
    const center = await page.evaluate(() => {
      const c = mainLeaflet.getCenter();
      return { lat: c.lat, lon: c.lng };
    });
    expect(center.lat).toBeGreaterThan(44.1);
    expect(center.lat).toBeLessThan(44.4);
    expect(center.lon).toBeGreaterThan(-88.6);
    expect(center.lon).toBeLessThan(-88.2);

    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("#N search fits approach routes over 75% of the limiting map dimension", async ({ page }) => {
    const errors = await boot(page);
    await page.locator("#q").fill("#75");
    await expect(page.locator("#list")).toContainText("Wide Approach Park");
    await closePinsDrawer(page);
    await expect.poll(async () => page.evaluate(() => mainLeaflet.getZoom())).toBeGreaterThan(8);

    const fill = await page.evaluate((pts) => {
      const map = mainLeaflet;
      const size = map.getSize();
      const pixels = pts.map((ll) => map.latLngToContainerPoint(ll));
      const xs = pixels.map((p) => p.x);
      const ys = pixels.map((p) => p.y);
      const widthFill = (Math.max(...xs) - Math.min(...xs)) / size.x;
      const heightFill = (Math.max(...ys) - Math.min(...ys)) / size.y;
      return { widthFill, heightFill, limiting: Math.max(widthFill, heightFill), zoom: map.getZoom() };
    }, routePoints());

    expect(fill.limiting).toBeGreaterThan(0.75);
    expect(fill.zoom).toBeLessThanOrEqual(18);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("#N search without routes centers on the park site at zoom 16 to 17", async ({ page }) => {
    const errors = await boot(page);
    await page.locator("#q").fill("#76");
    await expect(page.locator("#list")).toContainText("Site Offset Campground");
    await closePinsDrawer(page);
    await expect.poll(async () => page.evaluate(() => mainLeaflet.getZoom())).toBeGreaterThanOrEqual(16);
    await expect.poll(async () => page.evaluate(() => mainLeaflet.getZoom())).toBeLessThanOrEqual(17);
    const center = await page.evaluate(() => {
      const c = mainLeaflet.getCenter();
      return { lat: c.lat, lon: c.lng };
    });
    expect(center.lat).toBeGreaterThan(38.50);
    expect(center.lat).toBeLessThan(38.52);
    expect(center.lon).toBeGreaterThan(-100.47);
    expect(center.lon).toBeLessThan(-100.44);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pin details title links the park name to the park website", async ({ page }) => {
    const errors = await boot(page);
    await page.locator("#q").fill("#91");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsRecord")).toHaveText("#91");
    await expect(page.locator("#pinDetailsRecord")).toBeVisible();
    const title = page.locator("#pinDetailsPanel .pin-details-title");
    await expect(title).toHaveText("Goodland KOA Journey, Goodland, KS");
    const link = title.locator("a");
    await expect(link).toHaveText("Goodland KOA Journey, Goodland, KS");
    await expect(link).toHaveAttribute("href", "https://koa.com/campgrounds/goodland/");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");

    await page.locator("#q").fill("#76");
    await expect(page.locator("#pinDetailsPanel .pin-details-title")).toHaveText("Site Offset Campground");
    await expect(page.locator("#pinDetailsPanel .pin-details-title a")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("#C1, #B70, and #91 resolve and open the matching record", async ({ page }) => {
    const errors = await boot(page, { role: "viewer", coe: COE });

    await page.locator("#q").fill("#C1");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsRecord")).toHaveText("#C1");
    await expect(page.locator("#pinDetailsPanel .pin-details-title")).toHaveText("Nebraska Tailwaters");
    await closePinsDrawer(page);
    await expect.poll(async () => page.evaluate(() => mainLeaflet.getZoom())).toBeGreaterThanOrEqual(16);
    await expect.poll(async () => page.evaluate(() => mainLeaflet.getZoom())).toBeLessThanOrEqual(17);

    await openPinsDrawer(page);
    await page.locator("#q").fill("c1");
    await expect(page.locator("#pinDetailsRecord")).toHaveText("#C1");
    await expect(page.locator("#pinDetailsPanel .pin-details-title")).toHaveText("Nebraska Tailwaters");

    await page.locator("#q").fill("#B70");
    await expect(page.locator("#list")).toContainText("BTBT Wide Pad Park");
    await expect(page.locator("#list .pin-record-chip").filter({ hasText: "#B70" })).toBeVisible();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsRecord")).toHaveText("#B70");
    await expect(page.locator("#pinDetailsPanel .pin-details-title")).toHaveText("BTBT Wide Pad Park");
    await expect(page.locator("#pinDetailsPanel .pin-details-title")).not.toContainText("B70.");
    await closePinsDrawer(page);
    await expect.poll(async () => page.evaluate(() => mainLeaflet.getZoom())).toBeGreaterThanOrEqual(16);

    await openPinsDrawer(page);
    await page.locator("#q").fill("b70");
    await expect(page.locator("#pinDetailsRecord")).toHaveText("#B70");

    await page.locator("#q").fill("#91");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsRecord")).toHaveText("#91");
    await expect(page.locator("#pinDetailsPanel .pin-details-title")).toHaveText("Goodland KOA Journey, Goodland, KS");
    await expect(page.locator("#list .htitle").filter({ hasText: "Goodland KOA Journey, Goodland, KS" })).toBeVisible();
    await expect(page.locator("#list .pin-record-chip").filter({ hasText: "#91" })).toBeVisible();

    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("verified-by status filters match the four verification kinds", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    const verifiedData = {
      pins: {
        updated_at: "2026-12-29T00:00:00Z",
        legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
        pins: [
          {
            number: 201,
            place: "Driver Verified Park",
            region: "KS",
            color: "Blue",
            meaning: "Locations",
            location_type: "commercial_rv_park",
            status: "confirmed",
            fit_verified: true,
            verified_by: "human",
            verified_reason: "A driver stayed here and confirmed the pull-through.",
            verified_at: "2026-12-20T15:00:00Z",
            lat: 38.1,
            lon: -99.1,
            is_rv_park: true,
          },
          {
            number: 202,
            place: "AI Checked Park",
            region: "KS",
            color: "Blue",
            meaning: "Locations",
            location_type: "commercial_rv_park",
            status: "confirmed",
            fit_verified: true,
            verified_by: "ai",
            verified_reason: "Satellite and approach checks found room for a long rig.",
            lat: 38.2,
            lon: -99.2,
            is_rv_park: true,
          },
          {
            number: 203,
            place: "Park Listing Stop",
            region: "KS",
            color: "Blue",
            meaning: "Locations",
            location_type: "commercial_rv_park",
            status: "confirmed",
            fit_verified: true,
            lat: 38.3,
            lon: -99.3,
            is_rv_park: true,
          },
          {
            number: 204,
            place: "Still Unverified Stop",
            region: "KS",
            color: "Blue",
            meaning: "Locations",
            location_type: "commercial_rv_park",
            status: "best guess",
            fit_verified: null,
            lat: 38.4,
            lon: -99.4,
            is_rv_park: true,
          },
        ],
      },
      watched: {},
    };
    await page.setViewportSize({ width: 1366, height: 1024 });
    await mockApi(page, verifiedData, null, { role: "viewer" });
    await unlock(page);
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.11");
    await openPinsDrawer(page);

    for (const value of ["human", "ai", "park_listing", "unverified"]) {
      await expect(page.locator('#mapStatusFilters input[value="' + value + '"]')).toBeChecked();
    }
    await expect(page.locator('#mapStatusFilters .map-filter-opt[data-legend="status-human"] .lg-count')).toHaveText("(1)");
    await expect(page.locator('#mapStatusFilters .map-filter-opt[data-legend="status-ai"] .lg-count')).toHaveText("(1)");
    await expect(page.locator('#mapStatusFilters .map-filter-opt[data-legend="status-park_listing"] .lg-count')).toHaveText("(1)");
    await expect(page.locator('#mapStatusFilters .map-filter-opt[data-legend="status-unverified"] .lg-count')).toHaveText("(1)");

    await closePinsDrawer(page);
    await expect.poll(() => visibleMapPinCount(page)).toBe(4);

    const cases = [
      ["human", "m201", "Verified", "A driver stayed here and confirmed the pull-through."],
      ["ai", "m202", "AI checked", "Satellite and approach checks found room for a long rig."],
      ["park_listing", "m203", "Park listing", ""],
      ["unverified", "m204", "Unverified", ""],
    ];
    for (const [value, key, badge, reason] of cases) {
      await openPinsDrawer(page);
      await page.locator("#filterResetBtn").click();
      for (const other of ["human", "ai", "park_listing", "unverified", "no verified fit", "new", "stay_away"]) {
        const box = page.locator('#mapStatusFilters input[value="' + other + '"]');
        if (await box.count()) {
          if (other === value) await box.check();
          else if (await box.isChecked()) await box.uncheck();
        }
      }
      await waitForFilters(page);
      await expect(page.locator('#mapStatusFilters .map-filter-opt[data-legend="status-' + value + '"] .lg-count')).toHaveText("(1)");
      await closePinsDrawer(page);
      await expect.poll(() => visibleMapPinCount(page)).toBe(1);
      await expect(page.locator('#mainLeaflet .mpin[data-key="' + key + '"]')).toHaveCount(1);
      await page.locator("#q").fill("#" + key.slice(1));
      await expect(page.locator("#pinDetailsPanel .pin-details-fit")).toContainText(badge);
      if (reason) await expect(page.locator("#pinDetailsPanel .verified-reason").first()).toHaveText(reason);
    }

    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pin 91 HDT check lists only road width and fuel stop as missing", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    const pin91Data = {
      pins: {
        updated_at: "2026-12-29T00:00:00Z",
        legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
        pins: [
          {
            number: 91,
            place: "Goodland KOA Journey, Goodland, KS",
            region: "KS",
            color: "Blue",
            meaning: "Locations",
            location_type: "commercial_rv_park",
            status: "confirmed",
            fit_verified: true,
            lat: 39.338412,
            lon: -101.697613,
            is_rv_park: true,
            website: "https://koa.com/campgrounds/goodland/",
            weight_limit: "FHWA NBI",
            access_geometry: {
              status: "tight",
              entrance_lat: 39.338412,
              entrance_lon: -101.697613,
              route_segments: [
                {
                  label: "From I-70 Northeastbound",
                  kind: "approach",
                  coords: line(39.3290, -101.6891, 0.0003, -0.0004, 6),
                },
                {
                  label: "From I-70 Westbound",
                  kind: "approach",
                  coords: line(39.3384, -101.6976, -0.0003, 0.0003, 6),
                },
              ],
              swept_path: {
                approaches: [
                  { label: "From I-70 Northeastbound", turns_detected: 1, status: "tight" },
                  { label: "From I-70 Westbound", turns_detected: 1, status: "clean" },
                ],
              },
            },
            bridges: {
              status: "clear",
              checked_count: 17,
              hazard_count: 0,
              hazard_counts: { weight: 0, clearance: 0, closed: 0 },
              min_clearance_in: null,
              min_operating_tons: null,
              items: [],
            },
          },
        ],
      },
      watched: {},
    };
    await page.setViewportSize({ width: 1366, height: 1024 });
    await mockApi(page, pin91Data, null, { role: "viewer" });
    await unlock(page);
    await page.locator("#q").fill("#91");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.locator('#pinDetailsPanel .pin-sec[data-section="fit"] .pin-sec-h').click();
    const check = page.locator("#pinDetailsPanel .hdtcheck");
    await expect(check.locator(".hdtmiss")).toHaveText("Not in the data yet: road width, fuel stop. Check before you roll.");
    await expect(check).toContainText("None posted (17 bridges checked)");
    await expect(check).toContainText("No low clearances on approaches");
    await expect(check).toContainText("Truck approaches mapped");
    await expect(check).not.toContainText("FHWA");
    await expect(check).not.toContainText("NBI");
    await expect(check).not.toContainText("overnight big-rig parking");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pin 91 videos show thumbnails once, unique titles, and no phantom watched marks", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    const ids = ["XsbxDZPnvkw", "ShZPdxHo4tY", "aIbDJXL_xOI", "F9ScqZZfmSY", "82OPgBKz0lI", "kOYLsAOLMkI", "aQqm5DPAoZQ", "0HSzBJvYFMM", "C__ZhYU_50Y", "TzgXHLhp0kY", "zGaeV5b6Utw", "IOyKx4zCSp8", "ZrgjuEHmaGA", "cTIGn-he--8", "wQIQ051ikls"];
    const otherVideos = ids.map((id, i) => ({
      id,
      url: "https://www.youtube.com/watch?v=" + id,
      title: i < 3 ? "Video of Goodland KOA, KS from Myron C." : "Goodland clip " + (i + 1),
      channel: i < 3 ? "The Dyrt" : "Other",
      published: "2024-0" + ((i % 9) + 1) + "-15T12:00:00Z",
      duration: (60 + i) + "s",
    }));
    await page.addInitScript((watchedIds) => {
      const map = {};
      watchedIds.forEach((id) => { map[id] = { watched: true }; });
      localStorage.setItem("pinmapViewerWatched", JSON.stringify(map));
    }, ids.slice(0, 3));
    const pin91Videos = {
      pins: {
        updated_at: "2026-12-29T00:00:00Z",
        legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
        pins: [
          {
            number: 91,
            place: "Goodland KOA Journey, Goodland, KS",
            region: "KS",
            color: "Blue",
            meaning: "Locations",
            location_type: "commercial_rv_park",
            status: "confirmed",
            fit_verified: true,
            lat: 39.338412,
            lon: -101.697613,
            is_rv_park: true,
            website: "https://koa.com/campgrounds/goodland/",
            other_videos: otherVideos,
          },
        ],
      },
      watched: {},
      user_preferences: {},
    };
    await page.setViewportSize({ width: 1366, height: 1024 });
    await mockApi(page, pin91Videos, null, { role: "viewer" });
    await unlock(page);
    await page.locator("#q").fill("#91");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.locator('#pinDetailsPanel .pin-sec[data-section="videos"] .pin-sec-h').click();
    const rows = page.locator("#pinDetailsPanel .vid");
    await expect(rows).toHaveCount(15);
    await expect(page.locator("#list .vid")).toHaveCount(0);
    for (let i = 0; i < ids.length; i++) {
      const img = rows.nth(i).locator("img");
      await expect(img).toHaveAttribute("src", "https://i.ytimg.com/vi/" + ids[i] + "/mqdefault.jpg");
    }
    const titles = await rows.locator(".t > a").allTextContents();
    expect(new Set(titles).size).toBe(15);
    await expect(page.locator("#pinDetailsPanel .vid input[type=checkbox]:checked")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pin card Status info pop opens and dismisses", async ({ page }) => {
    const errors = await boot(page);
    await page.locator("#q").fill("#1");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.locator('#pinDetailsPanel .pin-sec[data-section="park"] .pin-sec-h').click();
    const info = page.locator("#pinDetailsPanel .status-line .info-i");
    await expect(info).toBeVisible();
    const pop = page.locator("#filterInfoPop");

    await info.click();
    await expect(pop).toBeVisible();
    await expect(pop).toContainText("Verified by you or a driver");
    await expect(pop).toContainText("72+ ft");
    const box = await pop.boundingBox();
    expect(box.width).toBeLessThan(400);
    await info.click();
    await expect(pop).toBeHidden();

    await info.click();
    await expect(pop).toBeVisible();
    await pop.locator(".info-pop-x").click();
    await expect(pop).toBeHidden();

    await info.click();
    await expect(pop).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pop).toBeHidden();

    await info.click();
    await expect(pop).toBeVisible();
    await page.locator("#q").click();
    await expect(pop).toBeHidden();

    expect(errors, errors.join("\n")).toEqual([]);
  });
});
