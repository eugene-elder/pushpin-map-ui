const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  closePinsDrawer,
  openPinsDrawer,
  revealMapPin,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const GEOM_PIN = {
  number: 1,
  place: "Approach Geometry Park",
  region: "TX",
  color: "Blue",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
  snapshot_url: "/tests/fixtures/turning-snapshot.png",
  recommended_approach: {
    label: "Suggested Last-Mile Approach — verify posted signs",
    coords: [[30.992, -99.012], [30.996, -99.006], [31.0, -99.0]],
  },
  access_geometry: {
    status: "tight",
    notes: "Highway approaches from both directions.",
    summary: "72 ft pull-through after the westbound or eastbound last-mile approach.",
    entrance_lat: 30.99962,
    entrance_lon: -99.00055,
    max_rig_observed_ft: 72,
    turning_radius_note: "Keep the tractor wide at the entrance turn.",
    snapshot_url: "/tests/fixtures/turning-snapshot.png",
    route_segments: [
      { label: "From I-24 Westbound (Exit 11)", kind: "approach", direction: "westbound", highway: "I-24", distance_mi: 1.23, severity: "green", coords: [[30.9924, -99.0122], [30.9961, -99.0064], [30.99962, -99.00055]], note: "From I-24 Westbound, take Exit 11 to the entrance." },
      { label: "From I-24 Eastbound (Exit 11)", kind: "approach", direction: "eastbound", highway: "I-24", distance_mi: 1.04, severity: "amber", coords: [[31.0068, -98.9912], [31.0031, -98.9958], [30.99962, -99.00055]], note: "From I-24 Eastbound, take Exit 11 to the entrance." },
      { label: "Clear entry", kind: "entry", severity: "green", coords: [[30.99955, -99.00062], [30.99978, -99.00028]], note: "Legacy interior loop" },
      { label: "Tight corner", kind: "interior", severity: "amber", coords: [[30.99978, -99.00028], [31.00002, -99.00004]], note: "Legacy interior loop" },
      { label: "Drive through", kind: "drive_through", severity: "green", coords: [[31.00002, -99.00004], [31.00022, -98.99978]], note: "Legacy interior loop" },
      { label: "Clear exit", kind: "exit", severity: "green", coords: [[31.00022, -98.99978], [31.00048, -98.99942]], note: "Legacy interior loop" },
    ],
    pads: [
      { label: "Site 12", length_ft: 72, type: "pull_through", coords: [[31.00008, -98.99992], [31.00008, -98.99962], [30.99988, -98.99962], [30.99988, -98.99992]] },
      { label: "Site 8", length_ft: 55, type: "back_in", coords: [[30.99992, -99.00022], [30.99992, -99.00002], [30.99976, -99.00002], [30.99976, -99.00022]] },
    ],
    swept_path: {
      status: "tight",
      tight_turns: [
        { lat: 30.9997, lon: -99.0004, severity: "tight", reason: "Entrance turn radius ~47 ft", approach_label: "From I-24 Westbound (Exit 11)" },
      ],
    },
  },
};

const PLAIN_PIN = {
  number: 2,
  place: "Plain Test Park",
  region: "TX",
  color: "Blue",
  status: "confirmed",
  fit_verified: true,
  lat: 32.2,
  lon: -97.4,
  is_rv_park: true,
};

const SUMMARY_PIN = {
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
    entrance_lat: 35.4002,
    entrance_lon: -97.5003,
    max_rig_observed_ft: 70,
    turning_radius_note: "Open apron, no pinch points observed.",
  },
};

function payload(pins) {
  return {
    pins: {
      updated_at: "2026-12-21T12:00:00Z",
      legend: [
        { color: "Green", hex: "#2e7d32" },
        { color: "Orange", hex: "#ef6c00" },
        { color: "Blue", hex: "#1565c0" },
      ],
      pins,
    },
    watched: {},
  };
}

async function mockTiles(page) {
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
}

async function boot(page, pins, opts = {}) {
  const errors = attachConsoleGuard(page);
  if (opts.viewport) await page.setViewportSize(opts.viewport);
  await mockTiles(page);
  await mockApi(page, payload(pins));
  await unlock(page);
  if (opts.theme) {
    await openSettings(page);
    await page.locator("#setTheme").selectOption(opts.theme);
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

async function expectOverlays(page) {
  const map = page.locator("#parkLeaflet");
  await expect(page.locator("#parkMapPanel")).toBeVisible();
  await expect(map).toBeVisible();
  await expect(map.locator("path.approach-route")).toHaveCount(2);
  await expect(map.locator("path.approach-route-a")).toHaveCount(1);
  await expect(map.locator("path.approach-route-b")).toHaveCount(1);
  await expect(map.locator("path.approach-line")).toHaveCount(0);
  await expect(map.locator("path.turn-seg-green")).toHaveCount(0);
  await expect(map.locator("path.turn-seg-amber")).toHaveCount(0);
  await expect(map.locator("path.turn-seg-red")).toHaveCount(0);
  await expect(map.locator(".approach-arrow")).toHaveCount(4);
  await expect(map.locator(".tight-turn-marker")).toHaveCount(1);
  await expect(map.locator("path.turn-pad")).toHaveCount(2);
  await expect(map.locator(".turn-pad-label", { hasText: "72 ft PT" })).toHaveCount(1);
  await expect(map.locator(".turn-pad-label", { hasText: "55 ft BI" })).toHaveCount(1);
  await expect(map.locator(".turn-entry-marker")).toHaveCount(0);
  await expect(map.locator(".park-entrance-dot")).toHaveCount(1);
}

test.describe("RV Park Highway Approach Routes Visualization", () => {
  test("selecting a pin with approach routes, pads, and snapshot draws overlays on Satellite and Street", async ({ page }) => {
    const errors = await boot(page, [GEOM_PIN, PLAIN_PIN]);
    await tapPin(page, 1);
    await expect(page.locator("#turningOverlayToggle")).toHaveText("Approach");
    await expect(page.locator("#turningOverlayToggle")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#parkLeaflet")).toHaveAttribute("data-basemap", "satellite");
    await expectOverlays(page);
    const streetTiles = [];
    const osmTiles = [];
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("World_Street_Map")) streetTiles.push(url);
      if (url.includes("tile.openstreetmap.org")) osmTiles.push(url);
    });
    await page.locator("#parkStreetBtn").click();
    await expect(page.locator("#parkLeaflet")).toHaveAttribute("data-basemap", "street");
    await expect(page.locator("#parkStreetBtn")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#parkMapAttr")).toHaveText("Esri World Street Map © Esri, HERE, Garmin, USGS, Intermap, iPC, NRCAN, Esri Japan, METI, Esri China (Hong Kong), Esri (Thailand), TomTom");
    await expect.poll(() => streetTiles.length).toBeGreaterThan(0);
    expect(streetTiles.every((url) => /\/World_Street_Map\/MapServer\/tile\/\d+\/\d+\/\d+/.test(url))).toBe(true);
    expect(osmTiles).toEqual([]);
    const streetUrl = await page.evaluate(() => parkStreetLayer && parkStreetLayer._url);
    expect(streetUrl).toBe("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}");
    await expectOverlays(page);
    await page.locator("#parkSatBtn").click();
    await expect(page.locator("#parkLeaflet")).toHaveAttribute("data-basemap", "satellite");
    await expect(page.locator("#parkMapAttr")).toHaveText("Satellite imagery © Esri");
    await expectOverlays(page);
    await page.locator("#turningOverlayToggle").click();
    await expect(page.locator("#turningOverlayToggle")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(0);
    await expect(page.locator("#parkLeaflet path.turn-pad")).toHaveCount(2);
    await expect(page.locator("#parkLeaflet .turn-entry-marker")).toHaveCount(0);
    await expect(page.locator("#parkLeaflet .park-entrance-dot")).toHaveCount(1);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("annotated satellite snapshot opens a full-screen lightbox and closes cleanly", async ({ page }) => {
    const errors = await boot(page, [GEOM_PIN]);
    await tapPin(page, 1);
    if (await page.locator("#rigAlert.open").count()) await page.locator("#rigAlertDismiss").click();
    await openPinsDrawer(page);
    const card = page.locator('#list details.pin[data-pin="1"]');
    await expect(card).toBeVisible();
    await expect(card.locator(".sat-snap-cap")).toContainText("Click to expand · Double-click for interactive map");
    await expect(card.locator(".access-card")).toContainText("Access & Approach Routes");
    await card.locator(".sat-snap-btn").scrollIntoViewIfNeeded();
    await expect(card.locator(".sat-approach-preview")).toBeVisible();
    await expect(card.locator(".sat-approach-preview polyline.approach-route")).toHaveCount(2);
    await expect(card.locator(".sat-approach-preview .sat-approach-entrance")).toHaveCount(1);
    await expect(card.locator(".sat-snap-btn img[src*='turning-snapshot']")).toHaveCount(0);
    await card.locator(".sat-snap-btn").click();
    const lightbox = page.locator("#satLightbox");
    await expect(lightbox).toBeVisible();
    await expect(lightbox.locator(".sat-approach-preview polyline.approach-route")).toHaveCount(2);
    const close = page.locator("#satLightboxClose");
    const box = await close.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(48);
    expect(box.width).toBeGreaterThanOrEqual(48);
    await close.click();
    await expect(lightbox).toBeHidden();
    await card.locator(".sat-snap-btn").click();
    await expect(lightbox).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(lightbox).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("double-clicking the satellite fit view opens the full-screen interactive park map with Approach on", async ({ page }) => {
    const errors = await boot(page, [GEOM_PIN]);
    await tapPin(page, 1);
    if (await page.locator("#rigAlert.open").count()) await page.locator("#rigAlertDismiss").click();
    await openPinsDrawer(page);
    const card = page.locator('#list details.pin[data-pin="1"]');
    await expect(card.locator(".sat-approach-preview")).toBeVisible();
    await card.locator(".sat-snap-btn").dblclick();
    await expect(page.locator("#satLightbox")).toBeHidden();
    await expect(page.locator("#parkMapPanel")).toHaveClass(/park-map-fullscreen/);
    await expect(page.locator("#turningOverlayToggle")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(2);
    await expect(page.locator("#parkMapExitFullscreen")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pins without approach routes show No approach route yet and draw zero placeholder lines", async ({ page }) => {
    const errors = await boot(page, [SUMMARY_PIN]);
    await tapPin(page, 3);
    await openPinsDrawer(page);
    const card = page.locator('#list details.pin[data-pin="3"] .access-card');
    await expect(card).toBeVisible();
    await expect(card.locator(".access-status")).toHaveText("Pass");
    await expect(card).toContainText("Largest observed rig: 70 ft");
    await expect(card).toContainText("Open apron, no pinch points observed.");
    await expect(card).toContainText("No approach route yet");
    await expect(card.locator(".access-preview-btn")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /preview sample/i })).toHaveCount(0);
    await expect(page.locator("#parkMapPanel")).toBeVisible();
    await expect(page.locator("#parkLeaflet .park-entrance-dot")).toBeVisible();
    await expect(page.locator("#parkTurnNote")).toHaveText("No approach route yet");
    await expect(page.locator("#turningOverlayToggle")).toBeDisabled();
    await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(0);
    await expect(page.locator("#parkLeaflet path.turn-seg-green")).toHaveCount(0);
    await expect(page.locator("#parkLeaflet path.turn-seg-amber")).toHaveCount(0);
    await expect(page.locator("#parkLeaflet path.turn-seg-red")).toHaveCount(0);
    await expect(page.locator("#parkLeaflet path.turn-pad")).toHaveCount(0);
    const removed = await page.evaluate(() => typeof sampleTurningGeometry === "undefined" && typeof showSampleTurningOverlay === "undefined");
    expect(removed).toBe(true);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pins without access_geometry behave as before with no park overlays or broken images", async ({ page }) => {
    const errors = await boot(page, [PLAIN_PIN]);
    await tapPin(page, 2);
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel")).toContainText("Plain Test Park");
    await expect(page.locator("#parkMapPanel")).toBeHidden();
    await expect(page.locator("#satLightbox")).toBeHidden();
    await expect(page.locator("#list details.pin[data-pin='2'] .access-card")).toHaveCount(0);
    await expect(page.locator("#list details.pin[data-pin='2'] .sat-snap")).toHaveCount(0);
    await expect(page.locator("#list img[src*='turning-snapshot']")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("In-Truck Tablet Preview has no sample turning overlay", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockTiles(page);
    await mockApi(page, payload([PLAIN_PIN]));
    await unlock(page);
    await openSettings(page);
    await page.locator("#setPreviewTablet").click();
    await expect(page.locator("html")).toHaveClass(/cab-preview/);
    await expect(page.locator("#cabPreviewTurn")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /sample turning|test turning overlay/i })).toHaveCount(0);
    const frame = page.frameLocator("#cabPreviewFrame");
    await frame.locator("#app").waitFor({ state: "visible" });
    const removed = await frame.locator("body").evaluate(() => typeof sampleTurningGeometry === "undefined" && typeof showSampleTurningOverlay === "undefined");
    expect(removed).toBe(true);
    await frame.locator('.mpin[data-key="m2"]').click();
    await expect(frame.locator(".access-preview-btn")).toHaveCount(0);
    await expect(frame.locator("#parkLeaflet path.approach-route")).toHaveCount(0);
    await expect(frame.locator("#parkLeaflet path.turn-pad")).toHaveCount(0);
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
    test(`${viewport.name} ${theme.name}: approach overlays and snapshot card stay readable with no overflow`, async ({ page }) => {
      const errors = await boot(page, [GEOM_PIN], { viewport, theme: theme.value });
      await tapPin(page, 1);
      await expectOverlays(page);
      await openPinsDrawer(page);
      await expect(page.locator('#list details.pin[data-pin="1"] .sat-snap-btn')).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme.value);
      const toggle = await page.locator("#turningOverlayToggle").boundingBox();
      expect(toggle.height).toBeGreaterThanOrEqual(44);
      await assertNoHorizontalOverflow(page);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
}
