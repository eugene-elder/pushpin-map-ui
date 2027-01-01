const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  assertTouchTargets,
  useOutlineMap,
  closePinsDrawer,
  revealMapPin,
  sseFrame,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-27T12:00:00Z",
    legend: [
      { color: "Green", hex: "#2e7d32", meaning: "Family" },
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
    ],
    pins: [
      {
        number: 1,
        place: "Test Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        notes: "Old notes",
        is_rv_park: true,
        site_type: "rv_park",
        access_geometry: {
          satellite_image: "satellite/pin-1.webp",
          entrance_lat: 31.0,
          entrance_lon: -99.0,
        },
      },
    ],
  },
  watched: {},
};

const PROJ = { k: 1347.4002408914419, tx: 510.41629749243685, ty: 381.5511605784516, n: 0.6028370046288244, C: 1.351221325417899, rho0: 1.3032624269880215, lon0: -96 };

function project(lat, lon) {
  const r = Math.PI / 180, rho = Math.sqrt(Math.max(0, PROJ.C - 2 * PROJ.n * Math.sin(lat * r))) / PROJ.n, th = PROJ.n * (lon - PROJ.lon0) * r;
  return [PROJ.k * rho * Math.sin(th) + PROJ.tx, -PROJ.k * (PROJ.rho0 - rho * Math.cos(th)) + PROJ.ty];
}

function liveSseFrames() {
  return [
    sseFrame("step", { step: "satellite", status: "running" }),
    sseFrame("step", { step: "satellite", status: "done", summary: "Satellite thumbnail refreshed for the new pin location." }),
    sseFrame("step", { step: "routes", status: "running" }),
    sseFrame("step", { step: "routes", status: "done", summary: "Highway-to-entrance approaches and swept path were recalculated." }),
    sseFrame("step", { step: "bridges", status: "running" }),
    sseFrame("step", { step: "bridges", status: "skipped", summary: "No posted bridge limits were found near this pin." }),
    sseFrame("step", { step: "railroads", status: "running" }),
    sseFrame("step", { step: "railroads", status: "done", summary: "No train-horn risk was found at the new location." }),
    sseFrame("step", { step: "videos", status: "running" }),
    sseFrame("step", { step: "videos", status: "done", summary: "YouTube lookup finished with 1 nearby video." }),
    sseFrame("step", { step: "nearby", status: "running" }),
    sseFrame("step", { step: "nearby", status: "done", summary: "3 nearby big-rig RV parks within 25 miles." }),
    sseFrame("commit", { status: "running" }),
    sseFrame("commit", { status: "done", summary: "Moved pin saved." }),
    sseFrame("complete", {
      committed: true,
      pin: {
        number: 1,
        place: "Test Park",
        lat: 32.75,
        lon: -97.25,
        needs_reverification: true,
        access_geometry: { satellite_image: "satellite/pin-1.webp", entrance_lat: 32.75, entrance_lon: -97.25 },
      },
      background: { message: "Full AI & video review queued on the server — usually completes within ~60 minutes" },
    }),
  ];
}

async function installSseMock(page, opts) {
  opts = opts || {};
  await page.addInitScript((mockOpts) => {
    window.__recalcPosts = [];
    window.__pinGeometryFresh = [];
    const orig = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = String(typeof input === "string" ? input : (input && input.url) || "");
      if (url.includes("/pin-geometry") && url.includes("fresh=1")) {
        window.__pinGeometryFresh.push(url);
      }
      if (!url.includes("/api/pins/recalc-moved")) return orig(input, init);
      const headers = (init && init.headers) || {};
      const body = init && init.body ? JSON.parse(init.body) : {};
      window.__recalcPosts.push({ url, method: (init && init.method) || "GET", headers, body });
      if (mockOpts.status === 409) {
        return new Response(JSON.stringify(mockOpts.body || { error: "conflict", message: "This pin was updated by someone else." }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }
      const frames = mockOpts.frames || [];
      const delayMs = mockOpts.delayMs || 0;
      const errorAfter = mockOpts.errorAfter || 0;
      const stream = new ReadableStream({
        async start(controller) {
          const enc = new TextEncoder();
          for (let i = 0; i < frames.length; i++) {
            if (init && init.signal && init.signal.aborted) {
              controller.error(new DOMException("Aborted", "AbortError"));
              return;
            }
            controller.enqueue(enc.encode(frames[i]));
            if (errorAfter && i + 1 === errorAfter) {
              controller.enqueue(enc.encode("event: error\ndata: " + JSON.stringify({ message: "Bridge lookup failed on the server." }) + "\n\n"));
              controller.close();
              return;
            }
            if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
          }
          if (mockOpts.hang) return;
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
      });
    };
  }, {
    status: opts.status || 200,
    body: opts.body || null,
    frames: opts.frames || liveSseFrames(),
    delayMs: opts.delayMs || 0,
    errorAfter: opts.errorAfter || 0,
    hang: !!opts.hang,
  });
}

async function boot(page, viewport, mockOpts) {
  if (viewport) await page.setViewportSize(viewport);
  const errors = attachConsoleGuard(page);
  await mockApi(page, DATA);
  await installSseMock(page, mockOpts);
  await unlock(page);
  await useOutlineMap(page);
  await expect(page.locator("#uiVer")).toHaveText("v2027.01.01.12");
  return errors;
}

async function enableEditMode(page) {
  await openSettings(page);
  await page.locator("#setEditMode").check();
  await expect(page.locator("#editModePill")).toHaveCount(0);
  await page.locator("#setClose").click();
  await expect(page.locator("#settingsDrawer.open")).toHaveCount(0);
}

async function mapPointFor(page, lat, lon) {
  await page.locator("#usmap").scrollIntoViewIfNeeded();
  const box = await page.locator("#usmap").boundingBox();
  const view = (await page.locator("#usmap").getAttribute("viewBox")).split(" ").map(Number);
  const [x, y] = project(lat, lon);
  return {
    x: box.x + ((x - view[0]) / view[2]) * box.width,
    y: box.y + ((y - view[1]) / view[3]) * box.height,
  };
}

async function startMovedSave(page) {
  await enableEditMode(page);
  const card = page.locator('#list details.pin[data-pin="1"]');
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  await card.locator(".move-pin-btn").click();
  await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeVisible();
    await expect(page.locator("#movePinCancel")).toBeVisible();
  await closePinsDrawer(page);
  const dest = await mapPointFor(page, 32.75, -97.25);
  await page.mouse.click(dest.x, dest.y);
  await page.locator("#movePinSave").click();
}

test.describe("Live Move Pin Recalculation Checklist", () => {
  test("streams live steps, skipped warning, complete notice, and stores the moved pin", async ({ page }) => {
    const errors = await boot(page, { width: 1440, height: 900 }, { delayMs: 80 });
    await startMovedSave(page);
    const modal = page.locator("#movePinRecalcModal");
    await expect(modal).toBeVisible();
    await expect(page.locator("#movePinRecalcTitle")).toHaveText("Updating pin data…");
    await expect(page.locator("#movePinRecalcOk")).toHaveText("OK — Continue in background");
    await expect(page.locator('#movePinRecalcList .move-recalc-row[data-step="satellite"]')).toHaveAttribute("data-status", /running|done/);
    await expect(page.locator('#movePinRecalcList .move-recalc-row[data-step="satellite"]')).toHaveAttribute("data-status", "done");
    await expect(page.locator('#movePinRecalcList .move-recalc-row[data-step="satellite"] .move-recalc-summary')).toContainText("Satellite thumbnail refreshed");
    await expect(page.locator('#movePinRecalcList .move-recalc-row[data-step="bridges"]')).toHaveAttribute("data-status", "done");
    await expect(page.locator('#movePinRecalcList .move-recalc-row[data-step="bridges"] .move-recalc-icon')).toHaveText("✓");
    await expect(page.locator('#movePinRecalcList .move-recalc-row[data-step="bridges"] .move-recalc-summary')).toContainText("Not needed for this pin");
    await expect(page.locator('#movePinRecalcList .move-recalc-row[data-step="nearby"]')).toHaveAttribute("data-status", "done");
    await expect(page.locator("#movePinRecalcCommit")).toHaveAttribute("data-status", "done");
    await expect(page.locator("#movePinRecalcNotice")).toContainText("Full AI & video review queued on the server");
    await expect(page.locator("#movePinRecalcOk")).toHaveText("OK");
    const stored = await page.evaluate(() => {
      const pin = DATA.pins.find((p) => p.number === 1);
      return { lat: pin.lat, lon: pin.lon, needs: pin.needs_reverification, place: pin.place };
    });
    expect(stored.needs).toBe(true);
    expect(stored.place).toBe("Test Park");
    expect(stored.lat).toBeCloseTo(32.75, 5);
    expect(stored.lon).toBeCloseTo(-97.25, 5);
    const captured = await page.evaluate(() => window.__recalcPosts);
    expect(captured).toHaveLength(1);
    expect(captured[0].method).toBe("POST");
    expect(captured[0].headers.Authorization || captured[0].headers.authorization).toBe("Bearer test-token");
    expect(captured[0].body).toMatchObject({ collection: "pins", number: 1, dry_run: false, original_lat: 31, original_lon: -99 });
    await expect.poll(async () => page.evaluate(() => window.__pinGeometryFresh.length)).toBeGreaterThan(0);
    await assertTouchTargets(page, ["#movePinRecalcOk"]);
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: "/workspace/ssb210/artifacts/move-pin-recalc-desktop-complete.png", fullPage: false });
    await page.locator("#movePinRecalcOk").click();
    await expect(modal).toBeHidden();
    expect(errors.filter((e) => !/AbortError|status of 409/.test(e)), errors.join("\n")).toEqual([]);
  });

  test("OK — Continue in background closes mid-stream without errors", async ({ page }) => {
    const errors = await boot(page, { width: 1440, height: 900 }, { delayMs: 400, hang: false });
    await startMovedSave(page);
    await expect(page.locator("#movePinRecalcModal")).toBeVisible();
    await expect(page.locator("#movePinRecalcOk")).toHaveText("OK — Continue in background");
    await page.screenshot({ path: "/workspace/ssb210/artifacts/move-pin-recalc-desktop-progress.png", fullPage: false });
    await page.locator("#movePinRecalcOk").click();
    await expect(page.locator("#movePinRecalcModal")).toBeHidden();
    await page.waitForTimeout(300);
    expect(errors.filter((e) => !/AbortError/.test(e)), errors.join("\n")).toEqual([]);
  });

  test("409 conflict shows a clear error and lets the Admin close or retry", async ({ page }) => {
    const errors = await boot(page, { width: 1024, height: 768 }, { status: 409 });
    await startMovedSave(page);
    await expect(page.locator("#movePinRecalcModal")).toBeVisible();
    await expect(page.locator("#movePinRecalcError")).toBeVisible();
    await expect(page.locator("#movePinRecalcError")).toContainText("This pin was updated by someone else.");
    await expect(page.locator("#movePinRecalcRetry")).toBeVisible();
    await expect(page.locator("#movePinRecalcOk")).toHaveText("OK");
    await page.locator("#movePinRecalcOk").click();
    await expect(page.locator("#movePinRecalcModal")).toBeHidden();
    expect(errors.filter((e) => !/status of 409/.test(e)), errors.join("\n")).toEqual([]);
  });

  test("error event renders a clear error state", async ({ page }) => {
    const errors = await boot(page, { width: 1440, height: 900 }, { errorAfter: 2, delayMs: 20 });
    await startMovedSave(page);
    await expect(page.locator("#movePinRecalcModal")).toBeVisible();
    await expect(page.locator("#movePinRecalcError")).toBeVisible();
    await expect(page.locator("#movePinRecalcError")).toContainText("Bridge lookup failed on the server.");
    await expect(page.locator("#movePinRecalcRetry")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("iPhone layout stays readable mid-progress and when complete", async ({ page }) => {
    const errors = await boot(page, { width: 390, height: 844 }, { delayMs: 120 });
    await startMovedSave(page);
    const modal = page.locator("#movePinRecalcModal");
    await expect(modal).toBeVisible();
    await expect(page.locator("#movePinRecalcTitle")).toHaveText("Updating pin data…");
    const box = await modal.boundingBox();
    expect(box.width).toBeGreaterThan(360);
    expect(box.y + box.height).toBeGreaterThan(800);
    await page.screenshot({ path: "/workspace/ssb210/artifacts/move-pin-recalc-iphone-progress.png", fullPage: false });
    await expect(page.locator("#movePinRecalcNotice")).toContainText("Full AI & video review queued on the server");
    await expect(page.locator("#movePinRecalcOk")).toHaveText("OK");
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: "/workspace/ssb210/artifacts/move-pin-recalc-iphone-complete.png", fullPage: false });
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
