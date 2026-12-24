const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  closePinsDrawer,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-24T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Fullscreen Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        access_geometry: {
          status: "tight",
          summary: "Wide entry, tight interior.",
          entrance_lat: 30.99962,
          entrance_lon: -99.00055,
          route_segments: [
            { severity: "green", label: "Entry", coords: [[30.99962, -99.00055], [30.9999, -99.0002], [31.0, -99.0]] },
            { severity: "amber", label: "Interior", coords: [[31.0, -99.0], [31.0002, -98.9997]] },
            { severity: "red", label: "Exit", coords: [[31.0002, -98.9997], [31.0004, -98.9994]] },
          ],
          pads: [
            { type: "pull_through", length_ft: 72, coords: [[31.00005, -99.00012], [31.00005, -98.99988], [30.99985, -98.99988], [30.99985, -99.00012]] },
          ],
        },
        bridges: {
          status: "flagged",
          items: [{
            lat: 31.048,
            lon: -99.042,
            severity: "caution",
            direction: "South",
            distance_mi: 1.42,
            road_name: "AXTELL ANCENY RD",
            reason: "weight-posted (26t operating)",
            clearance_in: 1188.2,
            operating_tons: 26.0,
            nbi_structure_id: "MT:L16494000+05001",
          }],
        },
      },
      {
        number: 2,
        place: "Nearby Sister Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.08,
        lon: -99.05,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

async function boot(page, opts = {}) {
  const errors = attachConsoleGuard(page);
  if (opts.viewport) await page.setViewportSize(opts.viewport);
  await mockApi(page, DATA);
  await unlock(page, { keepDrawerClosed: !!opts.keepDrawerClosed });
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.23.9");
  await expect(page.locator("#mainLeaflet")).toBeVisible();
  return errors;
}

async function mockMoveApi(page) {
  const captured = { posts: [] };
  await mockApi(page, DATA);
  await page.route("https://pinmap-service.eugene-elder.workers.dev/pin", async (route) => {
    const body = route.request().postDataJSON();
    captured.posts.push(body);
    const current = DATA.pins.pins.find((p) => p.number === body.number) || {};
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, pin: Object.assign({}, current, body.updates || {}), updated_at: "2026-12-24T01:00:00Z" }),
    });
  });
  return captured;
}

test.describe("Full-screen interactive map", () => {
  test("map fills the viewport when the pins drawer is collapsed", async ({ page }) => {
    const errors = await boot(page, { keepDrawerClosed: true, viewport: { width: 1366, height: 1024 } });
    await expect(page.locator("#pinsDrawer")).toHaveAttribute("data-open", "false");
    const metrics = await page.evaluate(() => {
      const map = document.getElementById("mainLeaflet").getBoundingClientRect();
      return {
        widthRatio: map.width / window.innerWidth,
        heightRatio: map.height / window.innerHeight,
      };
    });
    expect(metrics.widthRatio).toBeGreaterThanOrEqual(0.8);
    expect(metrics.heightRatio).toBeGreaterThanOrEqual(0.8);
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("layer toggle switches Satellite, Street, and Outline and persists", async ({ page }) => {
    const errors = await boot(page, { keepDrawerClosed: true });
    await expect(page.locator("#layerSatBtn")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#mainLeaflet")).toHaveAttribute("data-layer", "satellite");

    await page.locator("#layerStreetBtn").click();
    await expect(page.locator("#layerStreetBtn")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#mainLeaflet")).toHaveAttribute("data-layer", "street");
    expect(await page.evaluate(() => localStorage.getItem("pinmapMainLayer"))).toBe("street");

    await page.locator("#layerOutlineBtn").click();
    await expect(page.locator("#usmap")).toBeVisible();
    await expect(page.locator("#layerOutlineBtn")).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => localStorage.getItem("pinmapMainLayer"))).toBe("outline");

    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await expect(page.locator("#layerOutlineBtn")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#usmap")).toBeVisible();

    await page.locator("#layerSatBtn").click();
    await expect(page.locator("#mainLeaflet")).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("pinmapMainLayer"))).toBe("satellite");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("filtered pushpins render on Leaflet, stay above hazards, and open Pin Details", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toBeVisible();
    await page.locator("#q").fill("Fullscreen Park");
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toHaveCount(0);

    await page.evaluate(() => mainLeaflet.setView([31.02, -99.02], 12));
    await expect(page.locator("#mainLeaflet .bridge-hazard")).toHaveCount(1);
    const stacked = await page.evaluate(() => {
      const pinPane = document.querySelector("#mainLeaflet .leaflet-pane.mainPinPane") || mainLeaflet.getPane("mainPinPane");
      const hazPane = document.querySelector("#mainLeaflet .leaflet-pane.mainBridgePane") || mainLeaflet.getPane("mainBridgePane");
      return {
        pinZ: Number(getComputedStyle(pinPane).zIndex || 0),
        hazZ: Number(getComputedStyle(hazPane).zIndex || 0),
      };
    });
    expect(stacked.pinZ).toBeGreaterThan(stacked.hazZ);

    await page.locator('#mainLeaflet .mpin[data-key="m1"]').click({ force: true });
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel")).toContainText("Fullscreen Park");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("bridge hazards stay hidden at nationwide zoom and auto-show at local zoom", async ({ page }) => {
    const errors = await boot(page, { keepDrawerClosed: true });
    await expect(page.locator("#mainLeaflet")).toHaveAttribute("data-zoom", "4");
    await expect(page.locator("#mainLeaflet .bridge-hazard")).toHaveCount(0);

    await page.evaluate(() => mainLeaflet.setView([31.02, -99.02], 10));
    await expect(page.locator("#mainLeaflet .bridge-hazard")).toHaveCount(1);

    await page.locator("#fitUsBtn").click();
    await expect(page.locator("#mainLeaflet .bridge-hazard")).toHaveCount(0);

    await page.locator("#mapBridgeBtn").click();
    await expect(page.locator("#mapBridgeBtn")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#mainLeaflet .bridge-hazard")).toHaveCount(1);

    await page.evaluate(() => mainLeaflet.setView([31.048, -99.042], 12));
    await expect(page.locator("#mainLeaflet .bridge-hazard")).toHaveCount(1);
    await page.locator("#mainLeaflet .bridge-hazard").click({ force: true });
    await expect(page.locator("#bridgeHazardPop")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("turning overlays and nearby radius render on the main Leaflet map", async ({ page }) => {
    const errors = await boot(page);
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.locator("#pinDetailsPanel .zoom-park-btn").click();
    await expect.poll(async () => Number(await page.locator("#mainLeaflet").getAttribute("data-zoom"))).toBeGreaterThanOrEqual(14);
    await expect(page.locator("#mainLeaflet path.turn-seg-green")).toHaveCount(1);
    await expect(page.locator("#mainLeaflet path.turn-pad")).toHaveCount(1);
    await expect(page.locator("#mainLeaflet .nearby-radius")).toHaveCount(1);
    await expect(page.locator("#parkLeaflet")).toBeVisible();

    await page.locator("#pinDetailsClose").click();
    await page.locator("#mainTurningToggle").click();
    await expect(page.locator("#mainTurningToggle")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#mainLeaflet path.turn-seg-green")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Edit Mode Move Pin works on the Leaflet map", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    const captured = await mockMoveApi(page);
    await unlock(page);
    await openSettings(page);
    await page.locator("#setEditMode").check();
    await page.locator("#setClose").click();
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
    await page.locator("#pinDetailsPanel .move-pin-btn").click();
    await expect(page.locator("#movePinBar")).toBeVisible();
    await expect.poll(async () => Number(await page.locator("#mainLeaflet").getAttribute("data-zoom"))).toBeGreaterThanOrEqual(14);
    const box = await page.locator("#mainLeaflet").boundingBox();
    await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.42);
    await expect(page.locator("#movePinPreview")).toContainText("Lat");
    await page.locator("#movePinSave").click();
    await expect(page.locator("#movePinBar")).toBeHidden();
    expect(captured.posts.length).toBe(1);
    expect(captured.posts[0].updates.lat).not.toBe(31);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pins and filters drawer opens and closes on desktop, tablet, and phone", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page, DATA);
    for (const viewport of [
      { width: 1366, height: 1024 },
      { width: 820, height: 1180 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await unlock(page, { keepDrawerClosed: true });
      await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (");
      await expect(page.locator("#pinsDrawer")).toHaveAttribute("data-open", "false");
      await page.locator("#pinsDrawerToggle").click();
      await expect(page.locator("#pinsDrawer")).toHaveAttribute("data-open", "true");
      await expect(page.locator("#q")).toBeVisible();
      await expect(page.locator("#list")).toBeVisible();
      await page.locator("#pinsDrawerClose").click();
      await expect(page.locator("#pinsDrawer")).toHaveAttribute("data-open", "false");
      await closePinsDrawer(page);
      await assertNoHorizontalOverflow(page);
      await page.locator("#lock").click();
    }
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("legend pills toggle category groups and stay synced with Filters", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page, {
      pins: {
        updated_at: "2026-12-24T00:00:00Z",
        legend: [
          { color: "Green", hex: "#2e7d32", meaning: "Family" },
          { color: "Orange", hex: "#ef6c00", meaning: "Friends" },
          { color: "Blue", hex: "#1565c0", meaning: "Locations" },
        ],
        pins: [
          { number: 1, place: "Family Camp", region: "TX", color: "Green", meaning: "Family", status: "confirmed", fit_verified: true, lat: 31.1, lon: -99.1, is_rv_park: true },
          { number: 2, place: "Friend Stop", region: "TX", color: "Orange", meaning: "Friends", status: "confirmed", fit_verified: true, lat: 32.2, lon: -98.2, is_rv_park: true },
          { number: 3, place: "Location Yard", region: "TX", color: "Blue", meaning: "Locations", status: "confirmed", fit_verified: true, lat: 33.3, lon: -97.3, is_rv_park: true, map_placement: "best guess" },
        ],
      },
      watched: {},
    });
    await unlock(page, { keepDrawerClosed: true });
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.23.9");
    await expect(page.locator("#legendAllBtn")).toBeVisible();
    await expect(page.locator("#legendNoneBtn")).toBeVisible();
    const family = page.locator('#mapLegend button[data-legend="Green"]');
    await expect(family).toHaveAttribute("aria-pressed", "true");
    await expect(family).toContainText("Family (1)");
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m3"]')).toBeVisible();

    await family.click();
    await expect(family).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toHaveCount(0);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toBeVisible();
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (2)");

    await page.locator("#pinsDrawerToggle").click();
    await expect(page.locator('#catOptions input[type=checkbox][value="Green"]')).not.toBeChecked();
    await expect(page.locator('#catOptions input[type=checkbox][value="Orange"]')).toBeChecked();
    await page.locator("#pinsDrawerClose").click();

    await family.click();
    await expect(family).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();

    await page.locator("#legendNoneBtn").click();
    await expect(page.locator("#mainLeaflet .mpin")).toHaveCount(0);
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (0)");
    await expect(family).toHaveAttribute("aria-pressed", "false");

    await page.locator("#legendAllBtn").click();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m3"]')).toBeVisible();
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)");

    const guess = page.locator('#mapLegend button[data-legend="bestGuess"]');
    await expect(guess).toContainText("Best-guess (1)");
    await guess.click();
    await expect(guess).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator('#mainLeaflet .mpin[data-key="m3"]')).toHaveCount(0);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
