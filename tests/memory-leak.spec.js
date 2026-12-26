const { test, expect } = require("@playwright/test");
const {
  unlock,
  attachConsoleGuard,
  revealMapPin,
  openPinsDrawer,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const PIN_COUNT = 446;
const COE_COUNT = 508;

function liteAccess(i) {
  const lat = 25 + (i % 40) * 0.4;
  const lon = -120 + (i % 50) * 0.5;
  return {
    _lite_geometry: true,
    has_approaches: true,
    status: "clean",
    notes: "Highway-to-entrance last-mile approaches.",
    entrance_lat: lat,
    entrance_lon: lon,
    satellite_image: "satellite/pin-" + i + ".webp",
    route_segments: [
      {
        kind: "approach",
        label: "From I-10",
        direction: "westbound",
        highway: "I-10",
        distance_mi: 1.2,
        severity: "green",
        note: "Take the exit.",
      },
    ],
  };
}

function fullAccess(i) {
  const lat = 25 + (i % 40) * 0.4;
  const lon = -120 + (i % 50) * 0.5;
  return {
    status: "clean",
    notes: "Highway-to-entrance last-mile approaches.",
    entrance_lat: lat,
    entrance_lon: lon,
    satellite_image: "satellite/pin-" + i + ".webp",
    route_segments: [
      {
        kind: "approach",
        label: "From I-10 Westbound",
        direction: "westbound",
        highway: "I-10",
        distance_mi: 1.2,
        severity: "green",
        coords: [[lat - 0.02, lon - 0.02], [lat - 0.01, lon - 0.01], [lat, lon]],
        note: "Take the exit.",
      },
    ],
  };
}

function makePins() {
  const pins = [];
  for (let i = 1; i <= PIN_COUNT; i++) {
    pins.push({
      number: i,
      place: "Park " + i,
      region: "TX",
      color: i % 3 === 0 ? "Green" : i % 3 === 1 ? "Blue" : "Orange",
      meaning: "Locations",
      status: "confirmed",
      fit_verified: true,
      lat: 25 + (i % 40) * 0.4,
      lon: -120 + (i % 50) * 0.5,
      is_rv_park: true,
      access_geometry: liteAccess(i),
      bridges: { _lite_bridges: true, status: "flagged", summary: "Low clearance", min_clearance_in: 150, count: 1 },
      recommended_approach: { _lite_geometry: true, has_coords: true, label: "Suggested approach" },
      hdt_videos: [
        {
          id: "vid" + String(i).padStart(8, "0"),
          title: "Approach video " + i,
          url: "https://www.youtube.com/watch?v=vid" + String(i).padStart(8, "0"),
          channel: "HDT",
          published: "2026-10-01T12:00:00Z",
        },
      ],
    });
  }
  return pins;
}

function makeCoe() {
  const parks = [];
  for (let i = 1; i <= COE_COUNT; i++) {
    parks.push({
      id: "coe-" + i,
      name: "COE Park " + i,
      lat: 30 + (i % 30) * 0.3,
      lon: -110 + (i % 40) * 0.4,
      state: "TX",
      status: "open",
    });
  }
  return { parks, total_count: COE_COUNT, plotted_count: COE_COUNT };
}

async function mockFullScaleApi(page, fetches) {
  const pins = makePins();
  const coe = makeCoe();
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    fetches.tiles += 1;
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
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
      fetches.data += 1;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          lite: url.searchParams.get("lite") === "1",
          pins: {
            updated_at: "2026-12-26T12:00:00Z",
            legend: [
              { color: "Blue", hex: "#1565c0" },
              { color: "Green", hex: "#2e7d32" },
              { color: "Orange", hex: "#ef6c00" },
            ],
            pins,
          },
          watched: {},
          personal_pins: [],
        }),
      });
    }
    if (url.pathname.endsWith("/pin-geometry")) {
      fetches.geometry += 1;
      const number = Number(url.searchParams.get("number") || 1);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          collection: url.searchParams.get("collection"),
          number: url.searchParams.get("number"),
          access_geometry: fullAccess(number),
          bridges: {
            status: "flagged",
            summary: "Low clearance 12'6\"",
            min_clearance_in: 150,
            count: 1,
            items: [{ lat: 31.01, lon: -99.01, severity: "warning", road_name: "US-190", reason: "low clearance", clearance_in: 150, nbi_structure_id: "TX:" + number }],
          },
          recommended_approach: { label: "Suggested Last-Mile Approach", coords: [[30.99, -99.02], [31.0, -99.0]] },
        }),
      });
    }
    if (url.pathname.includes("/satellite/")) {
      fetches.satellite += 1;
      return route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
    }
    if (url.pathname.endsWith("/preferences")) {
      fetches.prefs += 1;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, preferences: {}, updated_at: "2026-12-26T16:00:00Z" }),
      });
    }
    if (url.pathname.endsWith("/coe_parks") || url.pathname.endsWith("/coe")) {
      fetches.coe += 1;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(coe) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found" }) });
  });
}

async function readMetrics(page, client) {
  try { await client.send("HeapProfiler.collectGarbage"); } catch (_) {}
  const perf = await client.send("Performance.getMetrics");
  const map = {};
  for (const metric of perf.metrics) map[metric.name] = metric.value;
  const dom = await page.evaluate(() => ({
    nodes: document.getElementsByTagName("*").length,
    imgs: document.images.length,
    cards: document.querySelectorAll("#list details.pin").length,
    previews: document.querySelectorAll(".sat-approach-preview").length,
    canvases: document.querySelectorAll("canvas").length,
    canvasBytes: [...document.querySelectorAll("canvas")].reduce((sum, canvas) => sum + canvas.width * canvas.height * 4, 0),
  }));
  return {
    heap: map.JSHeapUsedSize || 0,
    nodes: map.Nodes || dom.nodes,
    listeners: map.JSEventListeners || 0,
    ...dom,
  };
}

test.describe("HDT Pin Map memory bounds", () => {
  test("full-scale login, Rig Setup idle, and repeated map interactions stay bounded", async ({ page }) => {
    test.setTimeout(120000);
    const errors = attachConsoleGuard(page);
    const fetches = { data: 0, geometry: 0, satellite: 0, tiles: 0, prefs: 0, coe: 0 };
    await mockFullScaleApi(page, fetches);

    const client = await page.context().newCDPSession(page);
    await client.send("Performance.enable");
    await client.send("HeapProfiler.enable");

    const loginStarted = Date.now();
    await unlock(page, { keepWizard: true, keepDrawerClosed: true });
    await expect(page.locator("#rigWizard")).toBeVisible();
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.26.3");
    expect(Date.now() - loginStarted).toBeLessThan(15000);

    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 2 of 4");
    await page.locator("#wizBack").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 1 of 4");

    await page.waitForTimeout(1500);
    const afterLogin = await readMetrics(page, client);
    expect(fetches.geometry).toBe(0);
    expect(fetches.satellite).toBe(0);
    expect(afterLogin.cards).toBe(PIN_COUNT);
    expect(afterLogin.previews).toBe(0);

    await page.waitForTimeout(10000);
    const afterIdle = await readMetrics(page, client);
    expect(fetches.geometry).toBe(0);
    expect(fetches.satellite).toBe(0);
    expect(afterIdle.heap).toBeLessThan(afterLogin.heap + 25 * 1024 * 1024);
    expect(afterIdle.nodes).toBeLessThan(afterLogin.nodes + 400);
    expect(afterIdle.listeners).toBeLessThan(afterLogin.listeners + 150);
    expect(afterIdle.previews).toBe(0);

    await page.locator("#wizSkip").click();
    await expect(page.locator("#rigWizard")).toBeHidden();

    for (let i = 0; i < 4; i++) {
      await page.evaluate((step) => {
        if (typeof mainLeaflet !== "undefined" && mainLeaflet) {
          mainLeaflet.setZoom(mainLeaflet.getZoom() + (step % 2 === 0 ? 1 : -1), { animate: false });
          mainLeaflet.panBy([40, -30], { animate: false });
        }
      }, i);
      await page.waitForTimeout(180);
    }

    await page.locator("#layerStreetBtn").click();
    await page.waitForTimeout(200);
    await page.locator("#layerSatBtn").click();
    await page.waitForTimeout(200);

    await openPinsDrawer(page);
    const coeBtn = page.locator("#showCoe");
    if (await coeBtn.count()) {
      await coeBtn.click();
      await expect.poll(() => fetches.coe).toBeGreaterThanOrEqual(1);
      await page.waitForTimeout(300);
    }

    await revealMapPin(page, "m1");
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').click({ force: true });
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect.poll(() => fetches.geometry).toBeGreaterThanOrEqual(1);
    expect(fetches.geometry).toBeLessThan(5);
    await page.locator("#pinDetailsClose").click();
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();

    for (let n = 2; n <= 5; n++) {
      await revealMapPin(page, "m" + n);
      await page.locator('#mainLeaflet .mpin[data-key="m' + n + '"]').dblclick({ force: true });
      await page.waitForTimeout(200);
      if (await page.locator("#pinDetailsPanel").isVisible()) {
        await page.locator("#pinDetailsClose").click();
      }
    }

    await openPinsDrawer(page);
    const filter = page.locator("#q");
    if (await filter.count()) {
      await filter.fill("Park 12");
      await page.waitForTimeout(200);
      await filter.fill("");
    }

    await page.waitForTimeout(1500);
    const afterUse = await readMetrics(page, client);
    expect(fetches.geometry).toBeLessThan(12);
    expect(fetches.satellite).toBeLessThan(12);
    expect(afterUse.heap).toBeLessThan(afterLogin.heap + 60 * 1024 * 1024);
    expect(afterUse.nodes).toBeLessThan(Math.max(afterLogin.nodes * 1.8, afterLogin.nodes + 8000));
    expect(afterUse.listeners).toBeLessThan(Math.max(afterLogin.listeners * 2.2, afterLogin.listeners + 4000));
    expect(afterUse.canvasBytes).toBeLessThan(40 * 1024 * 1024);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
