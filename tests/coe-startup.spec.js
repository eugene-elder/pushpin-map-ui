const { test, expect } = require("@playwright/test");
const { mockApi } = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0" }],
    pins: [{ number: 1, place: "Curated Test Park", region: "TX", color: "Blue", status: "confirmed", lat: 31, lon: -99, is_rv_park: true }],
  },
  watched: {},
};
const COE_DATA = {
  version: "1",
  total_count: 2,
  plotted_count: 2,
  parks: [
    { id: "COE-1001", name: "Startup Corps Park", state: "TX", lat: 32.8, lon: -96.8, status: "open", warnings: [] },
    { id: "COE-1002", name: "Second Corps Park", state: "OK", lat: 35.5, lon: -97.5, status: "open", warnings: [] },
  ],
};

function deferred() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

async function setup(page) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await mockApi(page, DATA, COE_DATA);
  const control = { dataGate: null, coeGate: null, failCoe: false, coeRequests: 0 };
  await page.route(/pinmap-service\.eugene-elder\.workers\.dev\/(data|coe_parks)(\?.*)?$/, async (route) => {
    const path = new URL(route.request().url()).pathname;
    try {
      if (path === "/data" && control.dataGate) await control.dataGate.promise;
      if (path === "/coe_parks") {
        control.coeRequests++;
        if (control.coeGate) await control.coeGate.promise;
        if (control.failCoe) {
          await route.fulfill({
            status: 502,
            contentType: "application/json",
            headers: { "Access-Control-Allow-Origin": "*" },
            body: JSON.stringify({ error: "upstream" }),
          });
          return;
        }
      }
      await route.fallback();
    } catch (_) {
      // The page may close while a deliberately delayed request is pending.
    }
  });
  await page.addInitScript(() => {
    localStorage.setItem("pinmapDisclaimerVersion", "2026-12-25.2");
    localStorage.setItem("pinmapRigWizard", JSON.stringify({ status: "skipped", at: new Date().toISOString() }));
    if (!sessionStorage.getItem("pinmapSession")) {
      sessionStorage.setItem("pinmapSession", JSON.stringify({
        token: "test-token", expires_at: Date.now() + 12 * 60 * 60 * 1000, role: "viewer",
        user: { id: "user-1", email: "driver@example.com", role: "viewer" },
      }));
    }
  });
  await page.goto("/app.html");
  await page.locator("#app").waitFor({ state: "visible" });
  await expect.poll(() => page.evaluate(async () => {
    const c = await readStartupCache();
    return !!(c && c.coe && c.coe.parks.length === 2);
  })).toBe(true);
  return { control, errors };
}

async function removeCachedCoe(page) {
  await page.evaluate(async () => {
    const c = await readStartupCache();
    const db = await startupCacheDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put({ at: c.at, data: c.data }, "startup:" + startupCacheIdentity());
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  });
}

async function zoomToCorps(page) {
  await page.evaluate(() => {
    if (mainLeaflet && mainMapIsLeaflet()) mainLeaflet.setView([32.8, -96.8], 13, { animate: false });
    renderMap();
  });
}

async function expectCorpsRendered(page) {
  await expect.poll(() => page.evaluate(() => ({
    on: coeOn,
    visible: visibleCoeParks().length,
    checked: document.querySelector("#showCoe").getAttribute("aria-pressed"),
  }))).toEqual({ on: true, visible: 2, checked: "true" });
  await zoomToCorps(page);
  await expect(page.locator('.leaflet-marker-icon[title="Startup Corps Park"]')).toBeVisible();
}

for (const layout of [
  { name: "phone", viewport: { width: 390, height: 844 } },
  { name: "desktop", viewport: { width: 1366, height: 1024 } },
]) {
  test.describe(layout.name, () => {
    test.use({ viewport: layout.viewport });

    test("cached pins and then fresh pins appear before delayed Corps parks", async ({ page }) => {
      const { control, errors } = await setup(page);
      await removeCachedCoe(page);
      control.dataGate = deferred();
      control.coeGate = deferred();

      await page.reload();
      await expect.poll(() => page.evaluate(() => typeof DATA !== "undefined" && !!DATA && startupShownFromCache)).toBe(true);
      expect(await page.evaluate(() => ({ fresh: startupFreshApplied, on: coeOn, loaded: !!COE })))
        .toEqual({ fresh: false, on: true, loaded: false });
      await zoomToCorps(page);
      expect(await page.evaluate(() => visibleCoeParks().length)).toBe(0);

      control.dataGate.release();
      await expect.poll(() => page.evaluate(() => startupFreshApplied)).toBe(true);
      expect(await page.evaluate(() => !!COE)).toBe(false);

      control.coeGate.release();
      await expect(page.locator('.leaflet-marker-icon[title="Startup Corps Park"]')).toBeVisible();
      await expectCorpsRendered(page);
      await expect.poll(() => page.evaluate(async () => {
        const c = await readStartupCache();
        return c && c.coe ? c.coe.parks.length : 0;
      })).toBe(2);
      expect(errors).toEqual([]);
    });
  });
}

test("cached Corps parks remain visible until the delayed refresh arrives", async ({ page }) => {
  const { control, errors } = await setup(page);
  control.dataGate = deferred();
  control.coeGate = deferred();
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof DATA !== "undefined" && !!DATA && startupShownFromCache)).toBe(true);
  await expectCorpsRendered(page);

  control.dataGate.release();
  await expect.poll(() => page.evaluate(() => startupFreshApplied)).toBe(true);
  await expectCorpsRendered(page);

  control.coeGate.release();
  await expect.poll(() => page.evaluate(() => coeFreshLoaded)).toBe(true);
  await expectCorpsRendered(page);
  expect(errors).toEqual([]);
});

test("failed Corps fetch keeps the layer on and retries quietly", async ({ page }) => {
  const { control, errors } = await setup(page);
  await removeCachedCoe(page);
  control.failCoe = true;
  control.coeRequests = 0;
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof startupFreshApplied !== "undefined" && startupFreshApplied)).toBe(true);
  await expect.poll(() => page.evaluate(() => ({
    on: coeOn,
    loaded: !!COE,
    checked: document.querySelector("#showCoe").getAttribute("aria-pressed"),
    retry: !!coeRetryTimer,
  }))).toEqual({ on: true, loaded: false, checked: "true", retry: true });

  const failedRequests = control.coeRequests;
  control.failCoe = false;
  await expect.poll(() => page.evaluate(() => !!COE), { timeout: 10000 }).toBe(true);
  expect(control.coeRequests).toBeGreaterThan(failedRequests);
  await expectCorpsRendered(page);
  expect(errors).toEqual([]);
});

test("saved Corps layer choice survives reloads and delayed fetches", async ({ page }) => {
  const { control, errors } = await setup(page);
  await page.evaluate(() => {
    saveCoeLayerChoice(false);
    coeOn = false;
    syncCoeUi();
    renderMap();
  });

  control.dataGate = deferred();
  control.coeGate = deferred();
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof DATA !== "undefined" && !!DATA && startupShownFromCache)).toBe(true);
  expect(await page.evaluate(() => coeOn)).toBe(false);
  control.dataGate.release();
  await expect.poll(() => page.evaluate(() => startupFreshApplied)).toBe(true);
  control.coeGate.release();
  await expect.poll(() => page.evaluate(() => coeFreshLoaded)).toBe(true);
  expect(await page.evaluate(() => ({
    on: coeOn,
    visible: visibleCoeParks().length,
    saved: localStorage.getItem("pinmapCoeLayerOn"),
  }))).toEqual({ on: false, visible: 0, saved: "0" });

  await page.evaluate(() => toggleCoeLayer());
  await expectCorpsRendered(page);
  expect(await page.evaluate(() => localStorage.getItem("pinmapCoeLayerOn"))).toBe("1");
  expect(errors).toEqual([]);
});
