const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  useOutlineMap,
  revealMapPin,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const CAUTION = {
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
};

const WARNING = {
  lat: 31.052,
  lon: -98.948,
  severity: "warning",
  direction: "East",
  distance_mi: 2.64,
  road_name: "US-190 FRONTAGE",
  reason: "low clearance 12'6\"; weight-posted (26t operating)",
  clearance_in: 150,
  operating_tons: 26.0,
  nbi_structure_id: "TX:LOWCLR1605001",
};

const TIGHT = {
  lat: 30.952,
  lon: -99.0,
  severity: "caution",
  direction: "North",
  distance_mi: 3.1,
  road_name: "TIGHT CLEARANCE LN",
  reason: "low clearance 13'4.5\"",
  clearance_in: 160.5,
  operating_tons: null,
  nbi_structure_id: "TX:TIGHT1605001",
};

const SHARED = {
  lat: 32.214,
  lon: -97.388,
  severity: "caution",
  direction: "West",
  distance_mi: 0.8,
  road_name: "SHARED COUNTY BRIDGE",
  reason: "weight-posted (30t operating)",
  clearance_in: 999,
  operating_tons: 30,
  nbi_structure_id: "TX:SHARED0001",
};

function pin(extra) {
  return {
    number: extra.number,
    place: extra.place,
    region: extra.region || "TX",
    color: extra.color || "Blue",
    meaning: extra.meaning || "Locations",
    status: "confirmed",
    fit_verified: true,
    lat: extra.lat,
    lon: extra.lon,
    is_rv_park: true,
    bridges: extra.bridges,
    ...extra,
  };
}

const DATA = {
  pins: {
    updated_at: "2026-12-24T00:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Purple", hex: "#6d28d9", meaning: "BTBT" },
    ],
    pins: [
      pin({
        number: 1,
        place: "Hazard Bridge Park",
        lat: 31.0,
        lon: -99.0,
        bridges: {
          status: "flagged",
          summary: "Low clearance and weight-posted bridges on the approach.",
          min_clearance_in: 150,
          min_operating_tons: 26,
          items: [CAUTION, WARNING, TIGHT],
        },
      }),
      pin({
        number: 2,
        place: "Clear Approach Park",
        lat: 35.5,
        lon: -97.5,
        bridges: { status: "clear", items: [] },
      }),
      pin({
        number: 3,
        place: "Shared Bridge North",
        lat: 32.21,
        lon: -97.39,
        bridges: { status: "flagged", items: [SHARED] },
      }),
      pin({
        number: 4,
        place: "Shared Bridge South",
        lat: 32.205,
        lon: -97.385,
        bridges: { status: "flagged", items: [{ ...SHARED, distance_mi: 1.1, direction: "North" }] },
      }),
    ],
    btbt_pins: [
      pin({
        number: 90,
        place: "BTBT Hazard Pullout",
        color: "Purple",
        meaning: "BTBT",
        lat: 36.1,
        lon: -95.9,
        bridges: {
          status: "flagged",
          items: [{
            lat: 36.118,
            lon: -95.882,
            severity: "warning",
            direction: "North",
            distance_mi: 1.6,
            road_name: "BTBT CREEK RD",
            reason: "bridge closed",
            clearance_in: 180,
            operating_tons: 40,
            nbi_structure_id: "OK:CLOSED0001",
          }],
        },
      }),
    ],
  },
  watched: {},
};

async function boot(page, opts = {}) {
  const errors = attachConsoleGuard(page);
  if (opts.viewport) await page.setViewportSize(opts.viewport);
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await mockApi(page, DATA, null, opts.role ? { role: opts.role } : undefined);
  await unlock(page, opts.pin ? { pin: opts.pin } : undefined);
  await useOutlineMap(page);
  if (opts.theme) {
    await openSettings(page);
    await page.locator("#setTheme").selectOption(opts.theme);
    await page.locator("#setClose").click();
    await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
  }
  return errors;
}

async function zoomTo(page, lat, lon, w = 90) {
  await page.evaluate(({ lat, lon, w }) => {
    const [x, y] = project(lat, lon);
    setView({ x: x - w / 2, y: y - (w * 678 / 1000) / 2, w });
  }, { lat, lon, w });
}

async function selectPin(page, key) {
  await revealMapPin(page, key);
  await page.locator(`.mpin[data-key="${key}"]`).click();
}

async function clickHazard(page, nbi) {
  // Nearby hazards can still overlap until the map is zoomed in close, so click via the marker node.
  await page.locator(`#bridgeLayer .bridge-hazard[data-nbi="${nbi}"]`).dispatchEvent("click");
}

async function setMapZoom(page, zoom, lat = 31.0, lon = -99.0) {
  await page.evaluate(({ zoom, lat, lon }) => {
    const w = PROJ.W / zoom;
    const h = w * PROJ.H / PROJ.W;
    const [x, y] = project(lat, lon);
    setView({ x: x - w / 2, y: y - h / 2, w });
  }, { zoom, lat, lon });
}

async function hideGlobalHazards(page) {
  const btn = page.locator("#showBridges");
  if ((await btn.getAttribute("aria-pressed")) !== "true") await btn.click();
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
}

test.describe("FHWA NBI bridge hazard markers", () => {
  test("selecting a pin renders exact yellow caution and red warning triangle markers", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.25.11");
    await expect(page.locator("#bridgeLayer .bridge-hazard")).toHaveCount(0);

    await selectPin(page, "m1");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await hideGlobalHazards(page);
    await zoomTo(page, 31.0, -99.0);
    await expect(page.locator('#bridgeLayer .bridge-hazard.sev-caution[data-nbi="MT:L16494000+05001"]')).toHaveCount(1);
    await expect(page.locator('#bridgeLayer .bridge-hazard.sev-warning[data-nbi="TX:LOWCLR1605001"]')).toHaveCount(1);
    await expect(page.locator('#bridgeLayer .bridge-hazard.sev-caution[data-nbi="TX:TIGHT1605001"]')).toHaveCount(1);
    await expect(page.locator("#bridgeLayer .bridge-hazard")).toHaveCount(3);
    await expect(page.locator("#bridgeLayer .bridge-hazard polygon.head")).toHaveCount(3);
    await expect(page.locator("#bridgeLayer circle")).toHaveCount(0);

    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await expect(page.locator("#fitHazardsBtn")).toBeVisible();
    await page.locator("#fitHazardsBtn").click();
    await expect(page.locator("#parkLeaflet .bridge-hazard-icon.sev-caution")).toHaveCount(2);
    await expect(page.locator("#parkLeaflet .bridge-hazard-icon.sev-warning")).toHaveCount(1);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("clicking a hazard marker shows road, reason, clearance/weight, distance/direction, and NBI ID", async ({ page }) => {
    const errors = await boot(page);
    await selectPin(page, "m1");
    await hideGlobalHazards(page);
    await zoomTo(page, 31.0, -99.0);
    await clickHazard(page, "TX:LOWCLR1605001");
    const pop = page.locator("#bridgeHazardPop");
    await expect(pop).toBeVisible();
    await expect(pop.locator(".bh-badge")).toHaveText("WARNING");
    await expect(pop).toContainText("US-190 FRONTAGE");
    await expect(pop).toContainText("low clearance 12'6\"");
    await expect(pop).toContainText("weight-posted (26t operating)");
    await expect(pop).toContainText("2.64 mi East");
    await expect(pop).toContainText("TX:LOWCLR1605001");

    await clickHazard(page, "MT:L16494000+05001");
    await expect(pop.locator(".bh-badge")).toHaveText("CAUTION");
    await expect(pop).toContainText("AXTELL ANCENY RD");
    await expect(pop).toContainText("1.42 mi South");
    await expect(pop).toContainText("MT:L16494000+05001");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("changing My Rig height re-evaluates red vs yellow clearance severity", async ({ page }) => {
    const errors = await boot(page);
    await selectPin(page, "m1");
    await hideGlobalHazards(page);
    await zoomTo(page, 31.0, -99.0);
    const marker = page.locator('#bridgeLayer .bridge-hazard[data-nbi="TX:TIGHT1605001"]');
    await expect(marker).toHaveAttribute("data-severity", "caution");
    await expect(marker).toHaveClass(/sev-caution/);

    await openSettings(page);
    await page.locator("#setRigHeightFt").fill("13");
    await page.locator("#setRigHeightIn").fill("5");
    await page.locator("#setRigHeightIn").blur();
    await page.locator("#setClose").click();
    await page.locator("#settingsDrawer").waitFor({ state: "hidden" });

    await expect(page.locator('#bridgeLayer .bridge-hazard[data-nbi="TX:TIGHT1605001"]')).toHaveAttribute("data-severity", "warning");
    await expect(page.locator('#bridgeLayer .bridge-hazard[data-nbi="TX:TIGHT1605001"]')).toHaveClass(/sev-warning/);
    await clickHazard(page, "TX:TIGHT1605001");
    await expect(page.locator("#bridgeHazardPop .bh-badge")).toHaveText("WARNING");

    await openSettings(page);
    await page.locator("#setRigHeightFt").fill("13");
    await page.locator("#setRigHeightIn").fill("3");
    await page.locator("#setRigHeightIn").blur();
    await page.locator("#setClose").click();
    await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
    await expect(page.locator('#bridgeLayer .bridge-hazard[data-nbi="TX:TIGHT1605001"]')).toHaveAttribute("data-severity", "caution");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("global Bridge Hazards layer toggle works and deduplicates by nbi_structure_id", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#showBridges")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#bridgeLayer .bridge-hazard")).toHaveCount(0);

    await page.locator("#showBridges").click();
    await expect(page.locator("#showBridges")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('#bridgeLayer .bridge-hazard[data-nbi="TX:SHARED0001"]')).toHaveCount(1);
    await expect(page.locator('#bridgeLayer .bridge-hazard[data-nbi="MT:L16494000+05001"]')).toHaveCount(1);
    await expect(page.locator('#bridgeLayer .bridge-hazard[data-nbi="OK:CLOSED0001"]')).toHaveCount(1);
    await expect(page.locator('#bridgeLayer .bridge-hazard[data-nbi="TX:TIGHT1605001"]')).toHaveCount(1);
    const globalCount = await page.locator("#bridgeLayer .bridge-hazard").count();
    expect(globalCount).toBe(5);

    await page.locator("#showBridges").click();
    await expect(page.locator("#showBridges")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#bridgeLayer .bridge-hazard")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("hazard markers stay high-contrast in Sunlight and Night themes", async ({ page }) => {
    const errors = await boot(page, { theme: "day" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
    await selectPin(page, "m1");
    await hideGlobalHazards(page);
    await zoomTo(page, 31.0, -99.0);
    const caution = page.locator('#bridgeLayer .bridge-hazard.sev-caution[data-nbi="MT:L16494000+05001"] polygon.head');
    const warning = page.locator('#bridgeLayer .bridge-hazard.sev-warning[data-nbi="TX:LOWCLR1605001"] polygon.head');
    await expect(caution).toHaveCSS("fill", "rgb(245, 196, 0)");
    await expect(warning).toHaveCSS("fill", "rgb(225, 6, 0)");

    await openSettings(page);
    await page.locator("#setTheme").selectOption("night");
    await page.locator("#setClose").click();
    await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    await expect(caution).toHaveCSS("fill", "rgb(245, 196, 0)");
    await expect(warning).toHaveCSS("fill", "rgb(225, 6, 0)");
    await clickHazard(page, "MT:L16494000+05001");
    await expect(page.locator("#bridgeHazardPop")).toBeVisible();
    await expect(page.locator("#bridgeHazardPop .bh-badge")).toHaveText("CAUTION");
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("guest unlock still shows hazards for pins present in guest data", async ({ page }) => {
    const errors = await boot(page, { role: "guest", pin: "0000" });
    await selectPin(page, "m1");
    await hideGlobalHazards(page);
    await zoomTo(page, 31.0, -99.0);
    await expect(page.locator("#bridgeLayer .bridge-hazard")).toHaveCount(3);
    await expect(page.locator('#bridgeLayer .bridge-hazard[data-nbi="TX:LOWCLR1605001"]')).toHaveCount(1);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Bridge Hazards stay hidden at multi-state zoom and auto-appear at local 20x zoom", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#showBridges")).toHaveAttribute(
      "title",
      /Auto-shown only when zoomed in to a local area around parks/
    );
    await expect(page.locator("#bridgeLayer .bridge-hazard")).toHaveCount(0);

    for (const zoom of [3, 8, 10]) {
      await setMapZoom(page, zoom);
      const state = await page.evaluate(() => ({ zoom: mapZoom(), hazards: document.querySelectorAll("#bridgeLayer .bridge-hazard").length }));
      expect(state.zoom).toBeGreaterThanOrEqual(zoom - 0.05);
      expect(state.zoom).toBeLessThan(20);
      expect(state.hazards).toBe(0);
      await expect(page.locator("#showBridges")).toHaveAttribute("aria-pressed", "false");
    }

    await setMapZoom(page, 20);
    await expect(page.locator("#bridgeLayer .bridge-hazard")).toHaveCount(5);
    await expect(page.locator("#showBridges")).toHaveAttribute("aria-pressed", "true");

    await page.locator("#showBridges").click();
    await expect(page.locator("#showBridges")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#bridgeLayer .bridge-hazard")).toHaveCount(0);

    await setMapZoom(page, 8);
    await page.locator("#showBridges").click();
    await expect(page.locator("#showBridges")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#bridgeLayer .bridge-hazard")).toHaveCount(5);
    await page.locator("#showBridges").click();
    await expect(page.locator("#bridgeLayer .bridge-hazard")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("numbered park pushpins render above Bridge Hazard triangles", async ({ page }) => {
    const errors = await boot(page);
    const order = await page.evaluate(() => {
      const svg = document.getElementById("usmap");
      const bridge = document.getElementById("bridgeLayer");
      const pins = document.getElementById("pinLayer");
      const kids = [...svg.children].map((n) => n.id);
      return {
        bridgeIndex: kids.indexOf("bridgeLayer"),
        pinIndex: kids.indexOf("pinLayer"),
        pinFollowsBridge: !!(bridge && pins && (bridge.compareDocumentPosition(pins) & Node.DOCUMENT_POSITION_FOLLOWING)),
      };
    });
    expect(order.bridgeIndex).toBeGreaterThanOrEqual(0);
    expect(order.pinIndex).toBeGreaterThan(order.bridgeIndex);
    expect(order.pinFollowsBridge).toBe(true);

    await page.locator("#showBridges").click();
    await setMapZoom(page, 24);
    await expect(page.locator("#bridgeLayer .bridge-hazard")).toHaveCount(5);
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
