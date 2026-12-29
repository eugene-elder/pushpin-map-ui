const { test, expect } = require("@playwright/test");
const {
  mockTiles,
  unlock,
  attachConsoleGuard,
  closePinsDrawer,
  revealMapPin,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const FULL_ACCESS = {
  status: "clean",
  notes: "Highway-to-entrance last-mile approaches from I-24.",
  entrance_lat: 37.021194,
  entrance_lon: -88.58759,
  route_segments: [
    {
      kind: "approach",
      label: "From I-24 Westbound (Exit 11)",
      direction: "westbound",
      highway: "I-24",
      distance_mi: 1.23,
      severity: "green",
      coords: [[37.011446, -88.578963], [37.01642, -88.591202], [37.021194, -88.58759]],
      note: "From I-24 Westbound, take Exit 11 to the Duck Creek RV Park entrance.",
    },
    {
      kind: "approach",
      label: "From I-24 Eastbound (Exit 11)",
      direction: "eastbound",
      highway: "I-24",
      distance_mi: 1.04,
      severity: "green",
      coords: [[37.016713, -88.598228], [37.0189, -88.5924], [37.021194, -88.58759]],
      note: "From I-24 Eastbound, take Exit 11 to the Duck Creek RV Park entrance.",
    },
  ],
  swept_path: {
    status: "tight",
    tight_turns: [
      { lat: 37.01642, lon: -88.591202, severity: "tight", reason: "Exit ramp turn", approach_label: "From I-24 Westbound (Exit 11)" },
    ],
  },
};

const FULL_BRIDGES = {
  status: "flagged",
  summary: "Low clearance 12'6\" on US-190 FRONTAGE",
  min_clearance_in: 150,
  min_operating_tons: 26,
  count: 1,
  items: [
    {
      lat: 37.0189,
      lon: -88.5924,
      severity: "warning",
      direction: "East",
      distance_mi: 0.8,
      road_name: "US-190 FRONTAGE",
      reason: "low clearance 12'6\"; weight-posted (26t operating)",
      clearance_in: 150,
      operating_tons: 26.0,
      nbi_structure_id: "KY:LOWCLR26001",
    },
  ],
};

const FULL_APPROACH = {
  label: "Suggested Last-Mile Approach — verify posted signs",
  coords: [[37.011446, -88.578963], [37.01642, -88.591202], [37.021194, -88.58759]],
};

function liteAccess() {
  return {
    _lite_geometry: true,
    has_approaches: true,
    status: FULL_ACCESS.status,
    notes: FULL_ACCESS.notes,
    entrance_lat: FULL_ACCESS.entrance_lat,
    entrance_lon: FULL_ACCESS.entrance_lon,
    route_segments: FULL_ACCESS.route_segments.map((seg) => ({
      kind: seg.kind,
      label: seg.label,
      direction: seg.direction,
      highway: seg.highway,
      distance_mi: seg.distance_mi,
      severity: seg.severity,
      note: seg.note,
    })),
    swept_path: {
      status: FULL_ACCESS.swept_path.status,
      tight_turns: FULL_ACCESS.swept_path.tight_turns,
    },
  };
}

function liteBridges() {
  return {
    _lite_bridges: true,
    status: FULL_BRIDGES.status,
    summary: FULL_BRIDGES.summary,
    min_clearance_in: FULL_BRIDGES.min_clearance_in,
    min_operating_tons: FULL_BRIDGES.min_operating_tons,
    count: FULL_BRIDGES.count,
  };
}

const APPROACH_PIN = {
  number: 32,
  place: "Duck Creek RV Park",
  region: "KY",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 37.021194,
  lon: -88.58759,
  is_rv_park: true,
  access_geometry: liteAccess(),
  bridges: liteBridges(),
  recommended_approach: { _lite_geometry: true, has_coords: true, label: FULL_APPROACH.label },
};

const CLUSTER_DATA = {
  pins: {
    updated_at: "2026-12-26T12:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Green", hex: "#2e7d32", meaning: "Family" },
    ],
    pins: [
      {
        number: 11,
        place: "Cluster Park A",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      },
      {
        number: 12,
        place: "Cluster Park B",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.04,
        lon: -99.03,
        is_rv_park: true,
      },
      {
        number: 13,
        place: "Far Family Park",
        region: "TX",
        color: "Green",
        meaning: "Family",
        status: "confirmed",
        fit_verified: true,
        lat: 35.8,
        lon: -101.8,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
  personal_pins: [],
};

const LITE_DATA = {
  lite: true,
  pins: {
    updated_at: "2026-12-26T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [APPROACH_PIN],
  },
  watched: {},
  personal_pins: [],
};

async function mockLiteApi(page, data, fetches) {
  await mockTiles(page);
  await page.route("https://i.ytimg.com/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await page.route("https://eugene-elder.github.io/pushpin-map-ui/**", async (route) => {
    const url = route.request().url();
    if (url.includes("pin-map-icon")) {
      return route.fulfill({ status: 200, contentType: "image/png", path: "pin-map-icon-v2.png" });
    }
    if (url.includes("manifest.webmanifest")) {
      return route.fulfill({ status: 200, contentType: "application/manifest+json", path: "manifest.webmanifest" });
    }
    return route.continue();
  });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const url = new URL(route.request().url());
    fetches.urls.push(url.pathname + url.search);
    if (url.pathname.endsWith("/unlock") || url.pathname.endsWith("/auth/login")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          token: "test-token",
          expires_at: Date.now() + 12 * 60 * 60 * 1000,
          role: "viewer",
          user: { id: "user-1", first_name: "Pat", last_name: "Driver", email: "pat@example.com", role: "viewer" },
        }),
      });
    }
    if (url.pathname.endsWith("/data")) {
      if (url.searchParams.get("lite") === "1") fetches.liteData += 1;
      else fetches.fullData += 1;
      const payload = JSON.parse(JSON.stringify(data));
      if (url.searchParams.get("lite") === "1") payload.lite = true;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) });
    }
    if (url.pathname.endsWith("/pin-geometry")) {
      fetches.geometry += 1;
      fetches.geometryQueries.push(url.search);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          collection: url.searchParams.get("collection"),
          number: url.searchParams.get("number"),
          access_geometry: FULL_ACCESS,
          bridges: FULL_BRIDGES,
          recommended_approach: FULL_APPROACH,
        }),
      });
    }
    if (url.pathname.endsWith("/preferences")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, preferences: {}, updated_at: "2026-12-26T16:00:00Z" }),
      });
    }
    if (url.pathname.endsWith("/coe_parks") || url.pathname.endsWith("/coe")) {
      if (url.searchParams.get("lite") === "1") fetches.liteCoe += 1;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ parks: [], plotted_count: 0, total_count: 0 }) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found" }) });
  });
}

function emptyFetches() {
  return { urls: [], liteData: 0, fullData: 0, geometry: 0, geometryQueries: [], liteCoe: 0 };
}

async function boot(page, data, fetches) {
  const errors = attachConsoleGuard(page);
  await mockLiteApi(page, data, fetches);
  await unlock(page, { keepDrawerClosed: true });
  await closePinsDrawer(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.10");
  await expect(page.locator("#mainLeaflet")).toBeVisible();
  return errors;
}

test.describe("HDT Pin Map v2026.12.29.10 lite startup, zoom stability, and unnumbered pins", () => {
  test("startup fetches /data?lite=1 and Pin Details hydrates /pin-geometry once", async ({ page }) => {
    const fetches = emptyFetches();
    const errors = await boot(page, LITE_DATA, fetches);
    expect(fetches.liteData).toBeGreaterThanOrEqual(1);
    expect(fetches.fullData).toBe(0);
    expect(fetches.geometry).toBe(0);
    await expect(page.locator("#mainLeaflet")).toBeVisible();

    await revealMapPin(page, "m32");
    await page.locator('#mainLeaflet .mpin[data-key="m32"]').click({ force: true });
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect.poll(() => fetches.geometry).toBe(1);
    expect(fetches.geometryQueries[0]).toContain("collection=pins");
    expect(fetches.geometryQueries[0]).toContain("number=32");

    await expect(page.locator("#parkMapPanel")).toBeVisible();
    await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(2);
    await expect(page.locator("#parkLeaflet .leaflet-tooltip.approach-route-label")).toHaveCount(0);
    if (await page.locator("#satTabSnapshot").count()) await page.locator("#satTabSnapshot").click();
    await page.evaluate(() => {
      parkOverlayGroup.eachLayer((layer) => {
        if (layer && layer.openTooltip && layer.options && String(layer.options.className || "").includes("approach-route-a")) {
          layer.openTooltip();
        }
      });
    });
    await expect(page.locator("#pinDetailsPanel")).toContainText("From I-24 Westbound (Exit 11)");
    await expect(page.locator("#pinDetailsPanel")).toContainText("Low Clearance");
    await expect(page.locator("#pinDetailsPanel")).toContainText("LOW OVERPASS: 12' 6\"");

    const snapTab = page.locator("#satTabSnapshot");
    if (await snapTab.count()) {
      await snapTab.click();
      await expect(page.locator("#parkLeaflet")).toBeVisible();
      await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(2);
      await page.locator("#satTabLive").click();
    }

    await expect(page.locator("#parkMapFullscreenBtn")).toBeHidden();
    await page.locator("#parkLeaflet").dblclick();
    await expect(page.locator("#parkMapPanel")).toHaveClass(/park-map-fullscreen/);
    await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(2);
    await page.locator("#parkMapExitFullscreen").click();

    await page.locator("#pinDetailsClose").click();
    await page.locator('#mainLeaflet .mpin[data-key="m32"]').click({ force: true });
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(2);
    expect(fetches.geometry).toBe(1);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("continuous zoom events do not rebuild pin markers until zoomend", async ({ page }) => {
    const fetches = emptyFetches();
    const errors = await boot(page, CLUSTER_DATA, fetches);
    await page.evaluate(() => {
      window.__pinRenders = 0;
      const orig = renderMainLeafletPins;
      renderMainLeafletPins = function () {
        window.__pinRenders += 1;
        return orig.apply(this, arguments);
      };
    });
    await page.evaluate(() => {
      window.__pinRenders = 0;
      mainLeaflet.fire("zoom");
      mainLeaflet.fire("zoom");
      mainLeaflet.fire("zoom");
    });
    expect(await page.evaluate(() => window.__pinRenders)).toBe(0);
    await page.evaluate(() => { mainLeaflet.fire("zoomend"); });
    await expect.poll(() => page.evaluate(() => window.__pinRenders)).toBeGreaterThan(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("individual pushpins omit numbers at every zoom while clusters still show counts", async ({ page }) => {
    const fetches = emptyFetches();
    const errors = await boot(page, CLUSTER_DATA, fetches);
    await page.evaluate(() => { mainLeaflet.setView([31.02, -99.015], 4, { animate: false }); });
    await page.waitForTimeout(180);
    await expect(page.locator("#mainLeaflet .pin-cluster")).toHaveCount(1);
    await expect(page.locator("#mainLeaflet .pin-cluster")).toHaveText("2");
    await expect(page.locator("#mainLeaflet .pin-num")).toHaveCount(0);

    await page.evaluate(() => { mainLeaflet.setView([31.02, -99.015], 8, { animate: false }); });
    await page.waitForTimeout(180);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m11"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m12"]')).toBeVisible();
    await expect(page.locator("#mainLeaflet .pin-num")).toHaveCount(0);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m13"] .glyph')).toBeVisible();

    await page.evaluate(() => { mainLeaflet.setView([35.8, -101.8], 12, { animate: false }); });
    await page.waitForTimeout(180);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m13"]')).toBeVisible();
    await expect(page.locator("#mainLeaflet .pin-num")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
