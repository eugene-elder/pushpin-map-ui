const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  closePinsDrawer,
  revealMapPin,
} = require("./helpers");

const ARTIFACT_DIR = "/opt/cursor/artifacts";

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
  access_geometry: {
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
  },
};

const DATA = {
  pins: {
    updated_at: "2026-12-27T22:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [APPROACH_PIN],
  },
  watched: {},
};

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  if (viewport) await page.setViewportSize(viewport);
  await mockApi(page, DATA);
  await unlock(page, { keepDrawerClosed: true });
  await closePinsDrawer(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.16");
  await expect(page.locator("#mainLeaflet")).toBeVisible();
  return errors;
}

async function openParkMap(page) {
  await closePinsDrawer(page);
  await revealMapPin(page, "m32");
  await page.locator('.mpin[data-key="m32"]').click({ force: true });
  await expect(page.locator("#parkMapPanel")).toBeVisible();
  await expect(page.locator("#parkLeaflet")).toBeVisible();
  await page.locator("#parkLeaflet").scrollIntoViewIfNeeded();
  await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(2);
}

async function dismissApproachLabel(page) {
  const park = page.locator("#parkLeaflet");
  const box = await park.boundingBox();
  await page.mouse.click(box.x + box.width - 18, box.y + 18);
}

async function approachPoint(page, className) {
  const park = page.locator("#parkLeaflet");
  await park.scrollIntoViewIfNeeded();
  return page.locator("#parkLeaflet path." + className).evaluate((el) => {
    const mid = el.getPointAtLength(el.getTotalLength() / 2);
    const svg = el.ownerSVGElement;
    const rect = svg.getBoundingClientRect();
    const ctm = el.getScreenCTM();
    if (ctm) {
      const pt = svg.createSVGPoint();
      pt.x = mid.x;
      pt.y = mid.y;
      const screen = pt.matrixTransform(ctm);
      return { x: screen.x, y: screen.y };
    }
    return { x: rect.left + mid.x, y: rect.top + mid.y };
  });
}

async function saveShot(page, name) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const card = page.locator("#pinDetailsPanel .pin-details-sat");
  if (await card.isVisible()) await card.screenshot({ path: path.join(ARTIFACT_DIR, name) });
  else await page.locator("#parkMapPanel").screenshot({ path: path.join(ARTIFACT_DIR, name) });
}

test.describe("HDT Pin Map v2026.12.29.16 approach-route labels", () => {
  test("park geometry map hides approach-route labels until hover or click", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    await openParkMap(page);
    if (await page.locator("#satTabSnapshot").count()) await page.locator("#satTabSnapshot").click();
    const park = page.locator("#parkLeaflet");
    await expect(park.locator("path.approach-route-a")).toHaveCount(1);
    await expect(park.locator("path.approach-route-b")).toHaveCount(1);
    await expect(park.locator(".approach-route-label")).toHaveCount(0);
    await expect(park.locator(".leaflet-tooltip.approach-route-label")).toHaveCount(0);
    await saveShot(page, "park-approach-labels-hidden.png");
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "park-map-hidden-labels-rotate-glyphs.png"), fullPage: false });

    await expect.poll(async () => page.evaluate(() => parkMapFitMode)).toBe("approach");
    const west = await approachPoint(page, "approach-route-a");
    expect(west).toBeTruthy();
    await page.mouse.move(west.x, west.y);
    await expect(park.locator(".leaflet-tooltip.approach-route-label")).toContainText("From I-24 Westbound (Exit 11)");
    await saveShot(page, "park-approach-label-hover.png");

    await page.mouse.move(8, 8);
    await dismissApproachLabel(page);
    await expect(park.locator(".leaflet-tooltip.approach-route-label")).toHaveCount(0);

    const westAgain = await approachPoint(page, "approach-route-a");
    await page.mouse.click(westAgain.x, westAgain.y);
    await expect(park.locator(".leaflet-tooltip.approach-route-label")).toContainText("From I-24 Westbound (Exit 11)");
    await saveShot(page, "park-approach-label-click.png");

    await dismissApproachLabel(page);
    await expect(park.locator(".leaflet-tooltip.approach-route-label")).toHaveCount(0);
    await expect(park.locator("path.approach-route")).toHaveCount(2);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("rotation controls are compact glyph buttons with accessible labels and still rotate the maps", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    for (const [id, label] of [
      ["#rotateLeftBtn", "Rotate left"],
      ["#rotateRightBtn", "Rotate right"],
      ["#resetNorthBtn", "Reset north"],
    ]) {
      const btn = page.locator(id);
      await expect(btn).toBeVisible();
      await expect(btn).toHaveAttribute("aria-label", label);
      await expect(btn).toHaveAttribute("title", label);
      await expect(btn).not.toContainText("Rotate");
      await expect(btn).not.toContainText("Reset");
      await expect(btn.locator("svg")).toHaveCount(1);
      const box = await btn.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await page.locator("#rotateRightBtn").click();
    await expect.poll(async () => page.evaluate(() => mainLeaflet.getBearing())).toBeGreaterThan(10);
    await page.locator("#resetNorthBtn").click();
    await expect.poll(async () => Math.abs(await page.evaluate(() => mainLeaflet.getBearing()))).toBeLessThan(1);

    await openParkMap(page);
    await expect(page.locator("#pinDetailsPanel #parkRotateLeft")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel #parkRotateRight")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel #parkResetNorth")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel #parkSatBtn")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel #parkStreetBtn")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel #turningOverlayToggle")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel #parkMapFullscreenBtn")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel #fitHazardsBtn")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel #parkMapTitle")).toBeHidden();
    await expect(page.locator("#parkLeaflet .approach-route-label")).toHaveCount(0);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "park-rotate-glyphs-hidden-approach-labels.png") });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test.describe("touch", () => {
    test.use({ hasTouch: true });
    test("tapping the blue or orange approach line shows the label and tapping the map dismisses it", async ({ page }) => {
    const errors = await boot(page, { width: 430, height: 932 });
    await openParkMap(page);
    if (await page.locator("#satTabSnapshot").count()) await page.locator("#satTabSnapshot").click();
    const park = page.locator("#parkLeaflet");
    await expect(park.locator(".leaflet-tooltip.approach-route-label")).toHaveCount(0);

    const east = await approachPoint(page, "approach-route-b");
    expect(east).toBeTruthy();
    await page.touchscreen.tap(east.x, east.y);
    await expect(park.locator(".leaflet-tooltip.approach-route-label")).toContainText("From I-24 Eastbound (Exit 11)");
    await saveShot(page, "park-approach-label-tap.png");

    const box = await park.boundingBox();
    await page.touchscreen.tap(box.x + box.width - 18, box.y + 18);
    await expect(park.locator(".leaflet-tooltip.approach-route-label")).toHaveCount(0);
    await expect(park.locator("path.approach-route-a")).toHaveCount(1);
    await expect(park.locator("path.approach-route-b")).toHaveCount(1);
    expect(errors, errors.join("\n")).toEqual([]);
    });
  });

  test("Directions and Satellite links show the Google Maps pin on a white badge", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    await revealMapPin(page, "m32");
    await page.locator('.mpin[data-key="m32"]').click({ force: true });
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Left", exact: true }).click();
    await expect(panel).toHaveAttribute("data-dock", "left");

    const dir = panel.locator(".pin-details-primary-actions a.dirlink").first();
    const sat = panel.locator(".pin-details-primary-actions a.satlink");
    await expect(dir).toContainText("Directions");
    await expect(sat).toContainText("Satellite");
    await expect(dir.locator(".gmaps-pin-badge svg.gmaps-pin")).toHaveCount(1);
    await expect(sat.locator(".gmaps-pin-badge svg.gmaps-pin")).toHaveCount(1);
    await expect(dir.locator("svg.gmaps-pin path[fill='#EA4335']")).toHaveCount(1);
    await expect(dir.locator("svg.gmaps-pin path[fill='#4285F4']")).toHaveCount(1);
    await expect(dir.locator("svg.gmaps-pin path[fill='#FBBC04']")).toHaveCount(1);
    await expect(dir.locator("svg.gmaps-pin path[fill='#34A853']")).toHaveCount(1);
    const badgeBg = await dir.locator(".gmaps-pin-badge").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(badgeBg).toBe("rgb(255, 255, 255)");
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pin-details-directions-satellite-gmaps-badges.png") });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("map tooltip Directions and Satellite links keep the Google Maps pin badge", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    await revealMapPin(page, "m32");
    await page.evaluate(() => {
      document.documentElement.classList.remove("desktop-details");
      const pin = allPins().find((p) => Number(p.number) === 32);
      const marker = document.querySelector('.mpin[data-key="m32"]');
      showTip(marker, pin);
    });
    const tip = page.locator("#mapTip");
    await expect(tip).toBeVisible();
    await expect(tip.locator("a.dirlink").first()).toContainText("Directions");
    await expect(tip.locator("a.satlink")).toContainText("Satellite");
    await expect(tip.locator("a.dirlink").first().locator(".gmaps-pin-badge svg.gmaps-pin")).toHaveCount(1);
    await expect(tip.locator("a.satlink .gmaps-pin-badge svg.gmaps-pin")).toHaveCount(1);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "map-tip-directions-satellite-gmaps-badges.png") });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Pin Details section headers align under the dock bar on expand and stay anchored on collapse", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    await revealMapPin(page, "m32");
    await page.locator('.mpin[data-key="m32"]').click({ force: true });
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Bottom", exact: true }).click();
    await expect(panel).toHaveAttribute("data-dock", "bottom");

    async function headerGap(section) {
      return page.evaluate((key) => {
        const head = document.getElementById("pinDetailsHead");
        const header = document.querySelector('#pinDetailsPanel .pin-sec[data-section="' + key + '"] .pin-sec-h');
        return header.getBoundingClientRect().top - head.getBoundingClientRect().bottom;
      }, section);
    }

    const park = panel.locator('.pin-sec[data-section="park"] .pin-sec-h');
    await park.click();
    await expect(panel.locator('.pin-sec[data-section="park"]')).toHaveClass(/open/);
    await expect.poll(() => headerGap("park")).toBeGreaterThanOrEqual(2);
    await expect.poll(() => headerGap("park")).toBeLessThanOrEqual(12);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pin-details-section-expand-under-dock.png") });

    await park.click();
    await expect(panel.locator('.pin-sec[data-section="park"]')).toHaveClass(/collapsed/);
    await expect.poll(() => headerGap("park")).toBeGreaterThanOrEqual(2);
    await expect.poll(() => headerGap("park")).toBeLessThanOrEqual(12);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pin-details-section-collapse-anchored.png") });

    const videos = panel.locator('.pin-sec[data-section="videos"] .pin-sec-h');
    await videos.click();
    await expect.poll(() => headerGap("videos")).toBeGreaterThanOrEqual(2);
    await expect.poll(() => headerGap("videos")).toBeLessThanOrEqual(12);

    const pad = await panel.locator("#pinDetailsBody").evaluate((el) => getComputedStyle(el).paddingBottom);
    expect(parseFloat(pad)).toBeGreaterThan(200);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

const LONG_ROAD_PIN = {
  number: 44,
  place: "Long Entrance Road RV Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
  snapshot_url: "/tests/fixtures/turning-snapshot.png",
  access_geometry: {
    status: "clean",
    snapshot_url: "/tests/fixtures/turning-snapshot.png",
    entrance_lat: 30.9784,
    entrance_lon: -99.0,
    route_segments: [
      {
        kind: "approach",
        label: "From US-190 Westbound",
        direction: "westbound",
        highway: "US-190",
        distance_mi: 1.5,
        severity: "green",
        coords: [[30.9784, -99.0], [30.9892, -99.0], [31.0, -99.0]],
        note: "Turn off US-190 and follow the 1.5 mile entrance road to the campground.",
      },
    ],
    pads: [
      { label: "Site 8", length_ft: 72, type: "pull_through", coords: [[31.00018, -99.00022], [31.00018, -98.99978], [30.99982, -98.99978], [30.99982, -99.00022]] },
    ],
  },
};

test.describe("HDT Pin Map v2026.12.29.16 Park Map vs Approach zoom", () => {
  test("Park Map zooms tightly onto the campground while Approach fits the full long entrance road", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1366, height: 1024 });
    await mockApi(page, {
      pins: {
        updated_at: "2026-12-27T22:00:00Z",
        legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
        pins: [LONG_ROAD_PIN],
      },
      watched: {},
    });
    await unlock(page, { keepDrawerClosed: true });
    await closePinsDrawer(page);
    await revealMapPin(page, "m44");
    await page.locator('.mpin[data-key="m44"]').click({ force: true });
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("tab", { name: "Park Map" })).toBeVisible();
    await expect(panel.getByRole("tab", { name: "Approach" })).toBeVisible();
    await expect(panel.locator("#satTabLive")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await expect(panel.locator(".pin-details-sat > h3")).toHaveText("Satellite View");
    await expect(panel.locator("#parkMapTitle")).toBeHidden();
    await expect(panel.locator("#parkSatBtn")).toBeHidden();
    await expect(panel.locator("#parkStreetBtn")).toBeHidden();
    await expect(panel.locator("#turningOverlayToggle")).toBeHidden();
    await expect(panel.locator("#parkMapFullscreenBtn")).toBeHidden();
    await expect(panel.locator("#parkRotateLeft")).toBeHidden();
    await expect(panel.locator("#parkRotateRight")).toBeHidden();
    await expect(panel.locator("#parkResetNorth")).toBeHidden();
    await expect(panel.locator("#fitHazardsBtn")).toBeHidden();
    await panel.locator(".pin-details-sat").screenshot({ path: path.join(ARTIFACT_DIR, "satellite-view-simplified-card.png") });

    const parkZoom = await page.evaluate(() => parkLeaflet.getZoom());
    expect(parkZoom).toBeGreaterThanOrEqual(17);
    const parkBounds = await page.evaluate(() => {
      const b = parkLeaflet.getBounds();
      return { south: b.getSouth(), north: b.getNorth(), west: b.getWest(), east: b.getEast() };
    });
    expect(parkBounds.south).toBeGreaterThan(30.99);
    expect(parkBounds.north).toBeLessThan(31.01);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "park-map-tight-campground-zoom.png") });

    await panel.getByRole("tab", { name: "Approach" }).click();
    await expect(panel.locator("#satTabSnapshot")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(1);
    const approachZoom = await page.evaluate(() => parkLeaflet.getZoom());
    expect(approachZoom).toBeLessThan(parkZoom);
    const approachBounds = await page.evaluate(() => {
      const b = parkLeaflet.getBounds();
      return { south: b.getSouth(), north: b.getNorth() };
    });
    expect(approachBounds.south).toBeLessThan(30.98);
    expect(approachBounds.north).toBeGreaterThan(30.999);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "approach-full-geometry-zoom.png") });

    await panel.getByRole("tab", { name: "Park Map" }).click();
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await expect.poll(async () => page.evaluate(() => parkLeaflet.getZoom())).toBeGreaterThan(approachZoom);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
