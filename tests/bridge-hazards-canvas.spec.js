const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  closePinsDrawer,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

function manyBridges(count) {
  const items = [];
  for (let i = 0; i < count; i += 1) {
    const col = i % 40;
    const row = Math.floor(i / 40);
    items.push({
      lat: 31.0 + (row - 14) * 0.012,
      lon: -99.0 + (col - 20) * 0.014,
      severity: i % 5 === 0 ? "warning" : "caution",
      direction: "East",
      distance_mi: 1 + (i % 9) * 0.1,
      road_name: "GRID BRIDGE " + i,
      reason: i % 5 === 0 ? "low clearance 12'6\"" : "weight-posted (26t operating)",
      clearance_in: i % 5 === 0 ? 150 : 180,
      operating_tons: 26,
      nbi_structure_id: "TX:GRID" + String(i).padStart(4, "0"),
    });
  }
  items.push({
    lat: 44.5,
    lon: -69.0,
    severity: "warning",
    direction: "North",
    distance_mi: 8,
    road_name: "MAINE OFFSCREEN BRIDGE",
    reason: "bridge closed",
    clearance_in: 140,
    operating_tons: 20,
    nbi_structure_id: "ME:OFFSCREEN001",
  });
  return items;
}

const LOCAL = {
  lat: 31.012,
  lon: -99.018,
  severity: "caution",
  direction: "East",
  distance_mi: 1.1,
  road_name: "TRACKSIDE RD",
  reason: "weight-posted (30t operating)",
  clearance_in: 180,
  operating_tons: 30,
  nbi_structure_id: "TX:TRACKSIDE001",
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
  };
}

function dataWithBridges(items) {
  return {
    pins: {
      updated_at: "2026-12-24T00:00:00Z",
      legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
      pins: [
        pin({
          number: 1,
          place: "Canvas Hazard Park",
          lat: 31.0,
          lon: -99.0,
          bridges: { status: "flagged", items },
        }),
      ],
    },
    watched: {},
  };
}

async function boot(page, data, opts = {}) {
  const errors = attachConsoleGuard(page);
  if (opts.viewport) await page.setViewportSize(opts.viewport);
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await mockApi(page, data);
  await unlock(page, { keepDrawerClosed: true });
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.25.12");
  await expect(page.locator("#mainLeaflet")).toBeVisible();
  return errors;
}

async function canvasState(page) {
  return page.evaluate(() => mainBridgeHazardState());
}

async function clickDrawnBridge(page, nbi, useTap) {
  const hit = await page.evaluate((id) => {
    const drawn = mainBridgeHazardState().drawn.find((row) => row.nbi === id);
    if (!drawn) throw new Error("Bridge " + id + " is not drawn on the canvas");
    return drawn;
  }, nbi);
  const box = await page.locator("#mainLeaflet").boundingBox();
  if (!box) throw new Error("Leaflet map is not visible");
  const x = box.x + hit.x;
  const y = box.y + hit.y - 10;
  if (useTap) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

test.describe("Bridge Hazards canvas layer", () => {
  test("toggling Bridge Hazards with 1,000+ bridges creates a single canvas and zero SVG markers", async ({ page }) => {
    const errors = await boot(page, dataWithBridges(manyBridges(1131)));
    await expect(page.locator("#mainLeaflet")).toHaveAttribute("data-zoom", "4");
    await page.locator("#mapBridgeBtn").click();
    await expect(page.locator("#mapBridgeBtn")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#bridgeZoomHint")).toHaveText("Zoom in for bridges");

    let state = await canvasState(page);
    expect(state.canvasCount).toBe(1);
    expect(state.iconCount).toBe(0);
    expect(state.markerCount).toBe(0);
    expect(state.dropShadowCount).toBe(0);
    expect(state.drawnCount).toBe(0);
    await expect(page.locator("#mainLeaflet .bridge-hazard-icon")).toHaveCount(0);
    await expect(page.locator("#mainLeaflet .bridge-hazard-icon svg")).toHaveCount(0);
    await expect(page.locator("#mainLeaflet .bridge-hazard")).toHaveCount(0);

    await page.evaluate(() => mainLeaflet.setView([31.0, -99.0], 10));
    await expect(page.locator("#mapBridgeBtn")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await canvasState(page)).drawnCount).toBeGreaterThan(0);

    state = await canvasState(page);
    expect(state.canvasCount).toBe(1);
    expect(state.iconCount).toBe(0);
    expect(state.markerCount).toBe(0);
    expect(state.dropShadowCount).toBe(0);
    expect(state.eligibleCount).toBeGreaterThanOrEqual(1131);
    expect(state.drawnCount).toBeLessThan(state.eligibleCount);
    expect(state.nbis).not.toContain("ME:OFFSCREEN001");
    await expect(page.locator("#mainLeaflet canvas.bridge-hazard-canvas")).toHaveCount(1);
    await expect(page.locator("#mainLeaflet .bridge-hazard-icon")).toHaveCount(0);
    const filters = await page.evaluate(() => [...document.querySelectorAll("#mainLeaflet *")].filter((n) => /drop-shadow/i.test(getComputedStyle(n).filter || "")).length);
    expect(filters).toBe(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("bridge triangles stay hidden below zoom 10 and resume on the canvas at zoom 10+", async ({ page }) => {
    const errors = await boot(page, dataWithBridges([LOCAL]));
    await expect.poll(async () => (await canvasState(page)).drawnCount).toBe(0);
    await expect(page.locator("#bridgeZoomHint")).toBeVisible();

    await page.evaluate(() => mainLeaflet.setView([31.012, -99.018], 9));
    await expect.poll(async () => (await canvasState(page)).drawnCount).toBe(0);
    await page.locator("#mapBridgeBtn").click();
    await expect(page.locator("#mapBridgeBtn")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#bridgeZoomHint")).toHaveText("Zoom in for bridges");

    await page.evaluate(() => mainLeaflet.setView([31.012, -99.018], 10));
    await expect.poll(async () => (await canvasState(page)).nbis.includes("TX:TRACKSIDE001")).toBe(true);
    await expect(page.locator("#bridgeZoomHint")).toBeHidden();
    await expect(page.locator("#mapBridgeBtn")).toHaveAttribute("aria-pressed", "true");

    await page.locator("#mapBridgeBtn").click();
    await expect(page.locator("#mapBridgeBtn")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(async () => (await canvasState(page)).drawnCount).toBe(0);

    await page.locator("#mapBridgeBtn").click();
    await expect(page.locator("#mapBridgeBtn")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await canvasState(page)).drawnCount).toBe(1);

    await page.locator("#fitUsBtn").click();
    await expect(page.locator("#mainLeaflet")).toHaveAttribute("data-zoom", "4");
    await expect.poll(async () => (await canvasState(page)).drawnCount).toBe(0);
    await expect(page.locator("#bridgeZoomHint")).toHaveText("Zoom in for bridges");
    await expect(page.locator("#mapBridgeBtn")).toHaveAttribute("aria-pressed", "true");

    await page.evaluate(() => mainLeaflet.setView([31.012, -99.018], 11));
    await expect.poll(async () => (await canvasState(page)).drawnCount).toBe(1);
    await expect(page.locator("#bridgeZoomHint")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("clicking a visible canvas triangle opens the bridge hazard popup on desktop", async ({ page }) => {
    const errors = await boot(page, dataWithBridges([LOCAL]));
    await page.evaluate(() => mainLeaflet.setView([31.012, -99.018], 12));
    await expect.poll(async () => (await canvasState(page)).drawnCount).toBe(1);
    await clickDrawnBridge(page, "TX:TRACKSIDE001", false);
    const pop = page.locator("#bridgeHazardPop");
    await expect(pop).toBeVisible();
    await expect(pop.locator(".bh-badge")).toHaveText("CAUTION");
    await expect(pop).toContainText("TRACKSIDE RD");
    await expect(pop).toContainText("TX:TRACKSIDE001");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test.describe("mobile tap", () => {
    test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
    test("tapping a visible canvas triangle opens the bridge hazard popup on an iPhone-sized viewport", async ({ page }) => {
      const errors = await boot(page, dataWithBridges([LOCAL]), { viewport: { width: 390, height: 844 } });
      await closePinsDrawer(page).catch(() => {});
      await page.evaluate(() => mainLeaflet.setView([31.012, -99.018], 12));
      await expect.poll(async () => (await canvasState(page)).drawnCount).toBe(1);
      await clickDrawnBridge(page, "TX:TRACKSIDE001", true);
      const pop = page.locator("#bridgeHazardPop");
      await expect(pop).toBeVisible();
      await expect(pop).toContainText("TRACKSIDE RD");
      await expect(pop).toContainText("weight-posted (30t operating)");
      expect(errors, errors.join("\n")).toEqual([]);
    });
  });
});
