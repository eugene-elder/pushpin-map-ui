const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  closePinsDrawer,
  clickLock,
  revealMapPin,
  unclusterMapPins,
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
            { kind: "approach", severity: "green", direction: "westbound", highway: "I-24", distance_mi: 1.23, label: "From I-24 Westbound (Exit 11)", coords: [[30.99962, -99.00055], [30.9999, -99.0002], [31.0, -99.0]], note: "Take Exit 11 to the entrance." },
            { kind: "approach", severity: "amber", direction: "eastbound", highway: "I-24", distance_mi: 1.04, label: "From I-24 Eastbound (Exit 11)", coords: [[31.0004, -98.9994], [31.0002, -98.9997], [31.0, -99.0]], note: "Eastbound exit to the entrance." },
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
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.25.11");
  await expect(page.locator("#mainLeaflet")).toBeVisible();
  await unclusterMapPins(page);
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

  test("Street view loads Esri World Street Map tiles with no OpenStreetMap requests", async ({ page }) => {
    const errors = await boot(page, { keepDrawerClosed: true });
    const streetTiles = [];
    const osmTiles = [];
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("World_Street_Map")) streetTiles.push(url);
      if (url.includes("tile.openstreetmap.org")) osmTiles.push(url);
    });

    await page.locator("#layerStreetBtn").click();
    await expect(page.locator("#layerStreetBtn")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#mainLeaflet")).toHaveAttribute("data-layer", "street");
    await expect.poll(() => streetTiles.length).toBeGreaterThan(0);
    expect(streetTiles.every((url) => /\/World_Street_Map\/MapServer\/tile\/\d+\/\d+\/\d+/.test(url))).toBe(true);
    expect(osmTiles).toEqual([]);

    const street = await page.evaluate(() => ({
      url: mainStreetLayer && mainStreetLayer._url,
      maxNativeZoom: mainStreetLayer && mainStreetLayer.options.maxNativeZoom,
      attr: mainStreetLayer && mainStreetLayer.options.attribution,
    }));
    expect(street.url).toBe("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}");
    expect(street.maxNativeZoom).toBe(19);
    expect(street.attr).toContain("Esri World Street Map");
    await expect(page.locator("#mainLeaflet .leaflet-control-attribution")).toContainText("Esri");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Street view loads real Esri street tiles without blocked OSM images", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page, DATA);
    await page.unroute(/tile\.openstreetmap\.org|server\.arcgisonline\.com/);
    await unlock(page, { keepDrawerClosed: true });
    await expect(page.locator("#mainLeaflet")).toBeVisible();

    const tileResponses = [];
    page.on("response", async (res) => {
      const url = res.url();
      if (!url.includes("World_Street_Map") && !url.includes("tile.openstreetmap.org")) return;
      tileResponses.push({
        url,
        status: res.status(),
        type: res.headers()["content-type"] || "",
      });
    });

    await page.locator("#layerStreetBtn").click();
    await expect(page.locator("#mainLeaflet")).toHaveAttribute("data-layer", "street");
    await expect.poll(() => tileResponses.filter((r) => r.url.includes("World_Street_Map")).length).toBeGreaterThan(0);

    const streetResponses = tileResponses.filter((r) => r.url.includes("World_Street_Map"));
    expect(streetResponses.every((r) => r.status === 200)).toBe(true);
    expect(streetResponses.every((r) => /image\//.test(r.type))).toBe(true);
    expect(tileResponses.filter((r) => r.url.includes("tile.openstreetmap.org"))).toEqual([]);

    await expect.poll(async () => page.evaluate(() => {
      const tiles = [...document.querySelectorAll("#mainLeaflet img.leaflet-tile")];
      return tiles.filter((img) => {
        const src = img.currentSrc || img.src;
        return src.includes("World_Street_Map") && img.complete && img.naturalWidth >= 256 && img.naturalHeight >= 256;
      }).length;
    })).toBeGreaterThan(0);
    const loaded = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll("#mainLeaflet img.leaflet-tile")];
      return tiles.map((img) => ({
        src: img.currentSrc || img.src,
        w: img.naturalWidth,
        h: img.naturalHeight,
        complete: img.complete,
      }));
    });
    const streetImgs = loaded.filter((t) => t.src.includes("World_Street_Map") && t.complete);
    expect(streetImgs.length).toBeGreaterThan(0);
    expect(streetImgs.every((t) => t.w >= 256 && t.h >= 256)).toBe(true);
    expect(loaded.some((t) => t.src.includes("tile.openstreetmap.org"))).toBe(false);

    const sample = streetResponses[0].url;
    const fetched = await page.request.get(sample);
    expect(fetched.status()).toBe(200);
    expect(fetched.headers()["content-type"] || "").toMatch(/image\//);
    const body = await fetched.body();
    expect(body.slice(0, 20).toString("utf8")).not.toMatch(/Access blocked|<!DOCTYPE|<html/i);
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
    await expect.poll(async () => page.evaluate(() => mainBridgeHazardState().drawnCount)).toBe(1);
    await expect(page.locator("#mainLeaflet .bridge-hazard")).toHaveCount(0);
    await expect(page.locator("#mainLeaflet canvas.bridge-hazard-canvas")).toHaveCount(1);
    const stacked = await page.evaluate(() => {
      const pinPane = document.querySelector("#mainLeaflet .leaflet-pane.mainPinPane") || mainLeaflet.getPane("mainPinPane");
      const hazPane = document.querySelector("#mainLeaflet .leaflet-pane.mainBridgePane") || mainLeaflet.getPane("mainBridgePane");
      return {
        pinZ: Number(getComputedStyle(pinPane).zIndex || 0),
        hazZ: Number(getComputedStyle(hazPane).zIndex || 0),
      };
    });
    expect(stacked.pinZ).toBeGreaterThan(stacked.hazZ);

    await revealMapPin(page, "m1");
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').click({ force: true });
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel")).toContainText("Fullscreen Park");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("bridge hazards stay hidden at nationwide zoom and auto-show at local zoom", async ({ page }) => {
    const errors = await boot(page, { keepDrawerClosed: true });
    await page.evaluate(() => { mainLeaflet.setView(MAIN_US_CENTER, MAIN_US_ZOOM, { animate: false }); });
    await expect(page.locator("#mainLeaflet")).toHaveAttribute("data-zoom", "4");
    await expect.poll(async () => page.evaluate(() => mainBridgeHazardState().drawnCount)).toBe(0);
    await expect(page.locator("#bridgeZoomHint")).toHaveText("Zoom in for bridges");

    await page.evaluate(() => mainLeaflet.setView([31.02, -99.02], 10));
    await expect.poll(async () => page.evaluate(() => mainBridgeHazardState().drawnCount)).toBe(1);
    await expect(page.locator("#bridgeZoomHint")).toBeHidden();

    await page.locator("#fitUsBtn").click();
    await expect.poll(async () => page.evaluate(() => mainBridgeHazardState().drawnCount)).toBe(0);

    await page.locator("#mapBridgeBtn").click();
    await expect(page.locator("#mapBridgeBtn")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#bridgeZoomHint")).toHaveText("Zoom in for bridges");
    await expect.poll(async () => page.evaluate(() => mainBridgeHazardState().drawnCount)).toBe(0);

    await page.evaluate(() => mainLeaflet.setView([31.048, -99.042], 12));
    await expect.poll(async () => page.evaluate(() => mainBridgeHazardState().drawnCount)).toBe(1);
    const hit = await page.evaluate(() => mainBridgeHazardState().drawn[0]);
    await page.locator("#mainLeaflet").click({ position: { x: hit.x, y: hit.y - 10 }, force: true });
    await expect(page.locator("#bridgeHazardPop")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("turning overlays and nearby radius render on the main Leaflet map", async ({ page }) => {
    const errors = await boot(page);
    await revealMapPin(page, "m1");
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.locator("#pinDetailsPanel .zoom-park-btn").click();
    await expect.poll(async () => Number(await page.locator("#mainLeaflet").getAttribute("data-zoom"))).toBeGreaterThanOrEqual(14);
    await expect(page.locator("#mainLeaflet path.approach-route")).toHaveCount(2);
    await expect(page.locator("#mainLeaflet path.turn-pad")).toHaveCount(1);
    await expect(page.locator("#mainLeaflet .nearby-radius")).toHaveCount(1);
    await expect(page.locator("#mainLeaflet .turn-entry-marker")).toHaveCount(0);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await expect(page.locator("#parkLeaflet .park-entrance-dot")).toHaveCount(1);

    await page.locator("#pinDetailsClose").click();
    await page.locator("#mainTurningToggle").click();
    await expect(page.locator("#mainTurningToggle")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#mainLeaflet path.approach-route")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("selected park keeps its numbered pin and never shows an Entrance pill", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    const sameSpot = JSON.parse(JSON.stringify(DATA));
    sameSpot.pins.pins[0].access_geometry.entrance_lat = sameSpot.pins.pins[0].lat;
    sameSpot.pins.pins[0].access_geometry.entrance_lon = sameSpot.pins.pins[0].lon;
    await mockApi(page, sameSpot);
    await unlock(page);
    await unclusterMapPins(page);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
    await revealMapPin(page, "m1");
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
    await page.locator("#pinDetailsPanel .zoom-park-btn").click();
    await expect.poll(async () => Number(await page.locator("#mainLeaflet").getAttribute("data-zoom"))).toBeGreaterThanOrEqual(14);
    await expect(page.locator("#mainLeaflet .turn-entry-marker")).toHaveCount(0);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toBeVisible();
    await expect(page.locator("#parkLeaflet .park-entrance-dot")).toHaveCount(0);

    await page.locator("#mainTurningToggle").click();
    await expect(page.locator("#mainTurningToggle")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#mainLeaflet .turn-entry-marker")).toHaveCount(0);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();

    await page.locator("#mainTurningToggle").click();
    await expect(page.locator("#mainLeaflet .turn-entry-marker")).toHaveCount(0);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();

    await page.locator("#pinDetailsClose").click();
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Zoom to Park centers route geometry in the visible map viewport", async ({ page }) => {
    const errors = await boot(page, { keepDrawerClosed: true });
    await expect(page.locator("#pinsDrawer")).toHaveAttribute("data-open", "false");
    await revealMapPin(page, "m1");
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.locator("#pinDetailsPanel .zoom-park-btn").click();
    await expect(page.locator("#mainLeaflet path.approach-route")).toHaveCount(2);
    await expect.poll(async () => Number(await page.locator("#mainLeaflet").getAttribute("data-zoom"))).toBeGreaterThanOrEqual(14);

    const centered = await page.evaluate(() => {
      const map = document.getElementById("mainLeaflet").getBoundingClientRect();
      const details = document.getElementById("pinDetailsPanel");
      const drawer = document.getElementById("pinsDrawer");
      let left = map.left, right = map.right, top = map.top, bottom = map.bottom;
      const clip = (el) => {
        if (!el || el.classList.contains("hidden") || el.hidden) return;
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") return;
        const r = el.getBoundingClientRect();
        const hitL = Math.max(r.left, map.left), hitR = Math.min(r.right, map.right);
        const hitT = Math.max(r.top, map.top), hitB = Math.min(r.bottom, map.bottom);
        if (hitR - hitL < 2 || hitB - hitT < 2) return;
        if (hitL <= map.left + 6 && hitR - hitL < map.width * 0.72) left = Math.max(left, hitR);
        if (hitR >= map.right - 6 && hitR - hitL < map.width * 0.72) right = Math.min(right, hitL);
        if (hitB >= map.bottom - 6 && hitB - hitT < map.height * 0.78) bottom = Math.min(bottom, hitT);
        if (hitT <= map.top + 6 && hitB - hitT < map.height * 0.5) top = Math.max(top, hitB);
      };
      clip(drawer);
      clip(details);
      const nodes = [
        ...document.querySelectorAll("#mainLeaflet path.approach-route, #mainLeaflet path.turn-pad, #mainLeaflet path.approach-line"),
        document.querySelector("#mainLeaflet .park-entrance-dot"),
      ].filter(Boolean);
      const boxes = nodes.map((n) => n.getBoundingClientRect());
      const geom = {
        left: Math.min(...boxes.map((b) => b.left)),
        right: Math.max(...boxes.map((b) => b.right)),
        top: Math.min(...boxes.map((b) => b.top)),
        bottom: Math.max(...boxes.map((b) => b.bottom)),
      };
      return {
        dx: Math.abs((geom.left + geom.right) / 2 - (left + right) / 2),
        dy: Math.abs((geom.top + geom.bottom) / 2 - (top + bottom) / 2),
        visW: right - left,
        visH: bottom - top,
        drawerOpen: drawer.getAttribute("data-open"),
      };
    });
    expect(centered.drawerOpen).toBe("false");
    expect(centered.dx).toBeLessThan(Math.max(36, centered.visW * 0.08));
    expect(centered.dy).toBeLessThan(Math.max(36, centered.visH * 0.08));
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Edit Mode Move Pin works on the Leaflet map", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    const captured = await mockMoveApi(page);
    await unlock(page);
    await openSettings(page);
    await page.locator("#setEditMode").check();
    await page.locator("#setClose").click();
    await revealMapPin(page, "m1");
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
      await clickLock(page);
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
          { number: 1, place: "Family Camp", region: "TX", color: "Green", meaning: "Family", location_type: "friend", status: "confirmed", fit_verified: true, lat: 31.1, lon: -99.1, is_rv_park: true },
          { number: 2, place: "Friend Stop", region: "TX", color: "Orange", meaning: "Friends", location_type: "host_club_stop", status: "confirmed", fit_verified: true, lat: 32.2, lon: -98.2, is_rv_park: true },
          { number: 3, place: "Location Yard", region: "TX", color: "Blue", meaning: "Locations", location_type: "commercial_rv_park", status: "confirmed", fit_verified: true, lat: 33.3, lon: -97.3, is_rv_park: true, map_placement: "best guess" },
        ],
      },
      watched: {},
    });
    await unlock(page, { keepDrawerClosed: true });
    await unclusterMapPins(page);
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.25.11");
    await expect(page.locator("#legendAllBtn")).toBeVisible();
    await expect(page.locator("#legendNoneBtn")).toBeVisible();
    const family = page.locator('#mapLegend button[data-legend="friend"]');
    await expect(family).toHaveAttribute("aria-pressed", "true");
    await expect(family).toContainText("Friends · Private (1)");
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m3"]')).toBeVisible();

    await family.click();
    await expect(family).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toHaveCount(0);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toBeVisible();
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (2)");

    await page.locator("#pinsDrawerToggle").click();
    await expect(page.locator('#catOptions input[type=checkbox][value="friend"]')).not.toBeChecked();
    await expect(page.locator('#catOptions input[type=checkbox][value="host_club_stop"]')).toBeChecked();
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
