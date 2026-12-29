const { test, expect } = require("@playwright/test");
const {
  unlock,
  attachConsoleGuard,
  revealMapPin,
  openPinsDrawer,
  mockApi,
  dismissLaunchSplash,
  ensureCoeLayerOn,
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

async function mockFullScaleApi(page, fetches, opts) {
  const geometryDelayMs = opts && opts.geometryDelayMs ? opts.geometryDelayMs : 0;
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
      if (geometryDelayMs) await new Promise((resolve) => setTimeout(resolve, geometryDelayMs));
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

async function injectDashlaneLikeUi(page) {
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "dashlane-sim";
    host.setAttribute("data-dashlane-rid", "sim");
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = "<style>:host{all:initial} .wrap{position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#0b1f3a;color:#fff;padding:8px 10px;border-radius:8px;font:12px sans-serif}</style><div class='wrap'>Dashlane</div>";
    document.documentElement.append(host);
    const pin = document.getElementById("signInPin");
    if (pin) {
      pin.setAttribute("data-dashlane-rid", "pin");
      pin.dispatchEvent(new Event("focus", { bubbles: true }));
    }
  });
}

test.describe("HDT Pin Map memory bounds", () => {
  test("pre-login sign-in stays light while focusing PIN and simulating Dashlane", async ({ page }) => {
    test.setTimeout(60000);
    const errors = attachConsoleGuard(page);
    const fetches = { tiles: 0 };
    await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
      fetches.tiles += 1;
      await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
    });
    await mockApi(page);
    const client = await page.context().newCDPSession(page);
    await client.send("Performance.enable");
    await client.send("HeapProfiler.enable");

    await page.goto("/app.html");
    await dismissLaunchSplash(page);
    await expect(page.locator("#signInPin")).toBeVisible();
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.13");
    expect(await page.evaluate(() => typeof mainLeaflet === "undefined" || !mainLeaflet)).toBe(true);
    expect(fetches.tiles).toBe(0);

    const before = await readMetrics(page, client);
    await page.locator("#signInPin").click();
    await page.locator("#signInPin").fill("2468");
    await injectDashlaneLikeUi(page);
    await page.waitForTimeout(4000);
    const after = await readMetrics(page, client);
    expect(await page.evaluate(() => typeof mainLeaflet === "undefined" || !mainLeaflet)).toBe(true);
    expect(fetches.tiles).toBe(0);
    expect(after.heap).toBeLessThan(before.heap + 12 * 1024 * 1024);
    expect(after.nodes).toBeLessThan(before.nodes + 250);
    expect(after.listeners).toBeLessThan(before.listeners + 80);
    expect(after.canvases).toBe(before.canvases);
    expect(await page.locator("#mainLeaflet canvas").count()).toBe(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("double-click zoom stays under 300ms and does not rebuild the pin list", async ({ page }) => {
    test.setTimeout(90000);
    const errors = attachConsoleGuard(page);
    const fetches = { data: 0, geometry: 0, satellite: 0, tiles: 0, prefs: 0, coe: 0 };
    await mockFullScaleApi(page, fetches);
    const client = await page.context().newCDPSession(page);
    await client.send("Performance.enable");
    await client.send("HeapProfiler.enable");
    await unlock(page, { keepDrawerClosed: true });
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.13");
    await page.evaluate(() => { mainLeaflet.setView([39.5, -98.35], 4, { animate: false }); });
    await page.waitForTimeout(180);
    const afterLogin = await readMetrics(page, client);

    const zoomRuns = [];
    for (let i = 0; i < 6; i++) {
      const elapsed = await page.evaluate(async () => {
        window.__listRenders = 0;
        if (!window.__listWrapped) {
          const orig = renderList;
          renderList = function () {
            window.__listRenders += 1;
            return orig.apply(this, arguments);
          };
          window.__listWrapped = true;
        }
        const start = performance.now();
        const next = Math.min(11, mainLeaflet.getZoom() + 1);
        await new Promise((resolve) => {
          mainLeaflet.once("zoomend", () => {
            const waitRefresh = () => {
              if (mainLeafletRenderedZoom === mainLeaflet.getZoom()) resolve();
              else setTimeout(waitRefresh, 8);
            };
            waitRefresh();
          });
          mainLeaflet.setZoom(next, { animate: false });
        });
        return { ms: performance.now() - start, listRenders: window.__listRenders, zoom: mainLeaflet.getZoom() };
      });
      zoomRuns.push(elapsed);
      expect(elapsed.ms).toBeLessThan(300);
      expect(elapsed.listRenders).toBe(0);
    }

    await page.evaluate(() => {
      window.__dblZoomMs = null;
      document.getElementById("mainLeaflet").addEventListener("dblclick", () => {
        const start = performance.now();
        const waitDone = () => {
          if (mainLeafletRenderedZoom === mainLeaflet.getZoom() && mainLeaflet.getZoom() >= 5) {
            window.__dblZoomMs = performance.now() - start;
            return;
          }
          if (performance.now() - start > 2000) {
            window.__dblZoomMs = performance.now() - start;
            return;
          }
          setTimeout(waitDone, 8);
        };
        waitDone();
      }, true);
    });
    await page.evaluate(() => { mainLeaflet.setView([39.5, -98.35], 4, { animate: false }); });
    await page.waitForTimeout(180);
    await page.evaluate(() => {
      window.__dblZoomMs = null;
      window.__dblZoomFrom = mainLeaflet.getZoom();
      document.getElementById("mainLeaflet").addEventListener("dblclick", () => {
        const start = performance.now();
        const from = window.__dblZoomFrom;
        const waitDone = () => {
          if (mainLeaflet.getZoom() > from && mainLeafletRenderedZoom === mainLeaflet.getZoom()) {
            window.__dblZoomMs = performance.now() - start;
            return;
          }
          if (performance.now() - start > 2000) {
            window.__dblZoomMs = performance.now() - start;
            return;
          }
          setTimeout(waitDone, 8);
        };
        waitDone();
      }, true);
    });
    const box = await page.locator("#mainLeaflet").boundingBox();
    await page.mouse.dblclick(box.x + box.width * 0.55, box.y + box.height * 0.5);
    await expect.poll(() => page.evaluate(() => window.__dblZoomMs)).not.toBeNull();
    expect(await page.evaluate(() => window.__dblZoomMs)).toBeLessThan(300);

    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => {
        mainLeaflet.setZoom(Math.max(4, mainLeaflet.getZoom() - 1), { animate: false });
      });
      await page.waitForTimeout(160);
    }

    await page.waitForTimeout(800);
    const afterZoom = await readMetrics(page, client);
    expect(afterZoom.heap).toBeLessThan(afterLogin.heap + 30 * 1024 * 1024);
    expect(afterZoom.nodes).toBeLessThan(afterLogin.nodes + 2500);
    expect(afterZoom.listeners).toBeLessThan(afterLogin.listeners + 1500);
    // The drawer stayed closed, so the list is intentionally not built yet.
    expect(afterZoom.cards).toBe(0);
    await openPinsDrawer(page);
    await expect.poll(() => page.locator("#list details.pin").count()).toBe(PIN_COUNT);
    expect(zoomRuns.every((run) => run.ms < 300)).toBe(true);
    expect(errors, errors.join("\n")).toEqual([]);
  });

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
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.13");
    expect(Date.now() - loginStarted).toBeLessThan(15000);

    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 2 of 4");
    await page.locator("#wizBack").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 1 of 4");

    await page.waitForTimeout(1500);
    const afterLogin = await readMetrics(page, client);
    expect(fetches.geometry).toBe(0);
    expect(fetches.satellite).toBe(0);
    // The drawer stayed closed, so the list is intentionally not built yet.
    expect(afterLogin.cards).toBe(0);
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
      await ensureCoeLayerOn(page);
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
    // The pins list is built when the drawer opens (after login), so allow for the built list.
    expect(afterUse.nodes).toBeLessThan(Math.max(afterLogin.nodes * 1.8, afterLogin.nodes + 45000));
    expect(afterUse.listeners).toBeLessThan(Math.max(afterLogin.listeners * 2.2, afterLogin.listeners + 8000));
    expect(afterUse.canvasBytes).toBeLessThan(40 * 1024 * 1024);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("seeded open pins stay bounded after lite login and drawer open", async ({ page }) => {
    test.setTimeout(120000);
    const errors = attachConsoleGuard(page);
    const fetches = { data: 0, geometry: 0, satellite: 0, tiles: 0, prefs: 0, coe: 0 };
    const seededOpen = Array.from({ length: 30 }, (_, i) => i + 1);
    await page.addInitScript((payload) => {
      localStorage.setItem("pinmapOpenPins", JSON.stringify(payload.open));
      localStorage.setItem("pinmapSettings", JSON.stringify({
        theme: "night",
        nearbyMi: 40,
        startStatus: "",
        tractorLengthFt: 29,
        trailerLengthFt: 41,
        rigLengthFt: 70,
        cardState: "remember",
      }));
      localStorage.setItem("pinmapTrainHornHeardPins", JSON.stringify(["m7", "m11"]));
    }, { open: seededOpen });
    await mockFullScaleApi(page, fetches, { geometryDelayMs: 120 });
    const client = await page.context().newCDPSession(page);
    await client.send("Performance.enable");
    await client.send("HeapProfiler.enable");

    await unlock(page, { keepDrawerClosed: true });
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.13");
    await expect(page.locator("#pinsDrawer")).toHaveAttribute("data-open", "false");
    await page.evaluate(() => {
      window.__listRenders = 0;
      const orig = renderList;
      renderList = function () {
        window.__listRenders += 1;
        return orig.apply(this, arguments);
      };
    });

    const afterLogin = await readMetrics(page, client);
    expect(await page.evaluate(() => OPEN.size)).toBe(0);
    expect(await page.locator("#list details.pin[open]").count()).toBe(0);
    expect(fetches.geometry).toBe(0);
    // The drawer stayed closed, so the list is intentionally not built yet.
    expect(afterLogin.cards).toBe(0);

    await page.waitForTimeout(2500);
    const afterIdle = await readMetrics(page, client);
    expect(fetches.geometry).toBe(0);
    expect(await page.evaluate(() => window.__listRenders)).toBe(0);
    expect(afterIdle.heap).toBeLessThan(afterLogin.heap + 25 * 1024 * 1024);
    expect(afterIdle.nodes).toBeLessThan(afterLogin.nodes + 400);
    expect(afterIdle.listeners).toBeLessThan(afterLogin.listeners + 150);
    expect(afterIdle.nodes).toBeLessThan(80000);

    await openPinsDrawer(page);
    await page.waitForTimeout(2500);
    const afterDrawer = await readMetrics(page, client);
    expect(await page.locator("#list details.pin[open]").count()).toBe(0);
    expect(fetches.geometry).toBe(0);
    // Opening the dirty drawer builds the list once.
    expect(await page.evaluate(() => window.__listRenders)).toBe(1);
    expect(await page.locator("#list details.pin").count()).toBe(PIN_COUNT);
    expect(afterDrawer.heap).toBeLessThan(afterLogin.heap + 30 * 1024 * 1024);
    // The list is built on drawer open now, so compare against the built list.
    expect(afterDrawer.nodes).toBeLessThan(Math.max(afterLogin.nodes * 1.8, afterLogin.nodes + 45000));
    expect(afterDrawer.listeners).toBeLessThan(Math.max(afterLogin.listeners * 2.2, afterLogin.listeners + 8000));
    expect(afterDrawer.nodes).toBeLessThan(80000);

    await page.evaluate((count) => {
      [...document.querySelectorAll("#list details.pin")].slice(0, count).forEach((card) => {
        card.open = true;
      });
    }, 25);
    await expect.poll(() => fetches.geometry, { timeout: 15000 }).toBeGreaterThanOrEqual(1);
    await page.waitForTimeout(2500);
    const afterExpand = await readMetrics(page, client);
    const listRenders = await page.evaluate(() => window.__listRenders);
    expect(fetches.geometry).toBeGreaterThanOrEqual(25);
    expect(fetches.geometry).toBeLessThan(40);
    expect(listRenders).toBe(1);
    expect(afterExpand.cards).toBe(PIN_COUNT);
    expect(afterExpand.heap).toBeLessThan(afterLogin.heap + 45 * 1024 * 1024);
    expect(afterExpand.nodes).toBeLessThan(Math.max(afterLogin.nodes * 1.8, afterLogin.nodes + 45000));
    expect(afterExpand.listeners).toBeLessThan(Math.max(afterLogin.listeners * 2.2, afterLogin.listeners + 8000));
    expect(afterExpand.nodes).toBeLessThan(120000);

    const kept = await page.evaluate(() => ({
      settings: JSON.parse(localStorage.getItem("pinmapSettings") || "{}"),
      heard: JSON.parse(localStorage.getItem("pinmapTrainHornHeardPins") || "[]"),
    }));
    expect(kept.settings.theme).toBe("night");
    expect(kept.settings.nearbyMi).toBe(40);
    expect(kept.settings.rigLengthFt).toBe(70);
    expect(kept.heard).toEqual(["m7", "m11"]);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
