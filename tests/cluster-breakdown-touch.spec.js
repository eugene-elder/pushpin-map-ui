const { test, expect } = require("@playwright/test");
const { mockApi, unlock, closePinsDrawer, showAllStatuses, attachConsoleGuard } = require("./helpers");

function data() {
  const locations = [
    [36, -116], [36.1, -116.1],
    [36, -82], [36.1, -82.1], [36.2, -82],
    [48, -99]
  ];
  return {
    pins: {
      pins: locations.map(([lat, lon], i) => ({
        number: i + 1, place: "Test Park " + (i + 1), region: "TX", color: "Blue",
        status: "confirmed", fit_verified: true, lat, lon, is_rv_park: true,
        location_type: "commercial_rv_park"
      })),
      legend: [{ color: "Blue", hex: "#1565c0" }]
    }
  };
}

async function start(page, outline = false) {
  const errors = attachConsoleGuard(page);
  await mockApi(page, data(), null, { role: "viewer" });
  await unlock(page, { keepDrawerClosed: true });
  await showAllStatuses(page);
  await closePinsDrawer(page);
  if (outline) {
    await page.evaluate(() => setMainLayer("outline", { persist: false }));
    await page.locator("#usmap").waitFor({ state: "visible" });
  }
  else await page.evaluate(() => mainLeaflet.setView([40, -99], 3, { animate: false }));
  await page.waitForTimeout(400);
  await page.mouse.move(0, 0);
  return errors;
}

async function view(page) {
  return page.evaluate(() => {
    const c = mainLeaflet.getCenter();
    return { lat: c.lat, lon: c.lng, zoom: c && mainLeaflet.getZoom() };
  });
}

async function emptyMapPoint(page) {
  return page.evaluate(() => {
    const map = document.querySelector("#mainLeaflet");
    const r = map.getBoundingClientRect();
    for (let y = r.top + 30; y < r.bottom - 30; y += 25) {
      for (let x = r.left + 20; x < r.right - 20; x += 25) {
        const hit = document.elementFromPoint(x, y);
        if (hit && map.contains(hit) && !hit.closest(".leaflet-marker-icon, .leaflet-control, .pin-cluster, .mpin")) {
          return { x, y };
        }
      }
    }
    throw new Error("No empty map point");
  });
}

test.describe("Touch cluster breakdown", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  let errors;
  test.beforeEach(async ({ page }) => { errors = await start(page); });
  test.afterEach(async () => { expect(errors, errors.join(", ")).toEqual([]); });

  const cluster = (page, n) => page.locator('#mainLeaflet .pin-cluster[data-count="' + n + '"]');

  test("tap opens breakdown without zooming; zoom, pan, and breakdown zoom button close it", async ({ page }) => {
    const tip = page.locator("#pinClusterTip");
    const first = cluster(page, 2);
    await expect(first).toBeVisible();
    const initial = await view(page);

    await first.tap();
    await expect(tip).toBeVisible();
    await expect(tip.locator("b")).toHaveText("2 pins");
    await page.waitForTimeout(300);
    await expect(tip).toBeVisible();
    expect(await view(page)).toEqual(initial);

    await page.evaluate(() => mainLeaflet.setZoom(4, { animate: false }));
    await expect(tip).toBeHidden();
    await page.evaluate(() => mainLeaflet.setView([40, -99], 3, { animate: false }));
    await expect(first).toBeVisible();

    await first.tap();
    await expect(tip).toBeVisible();
    await page.evaluate(() => mainLeaflet.panBy([40, 20], { animate: false }));
    await expect(tip).toBeHidden();
    await page.evaluate(() => mainLeaflet.setView([40, -99], 3, { animate: false }));

    await first.tap();
    await expect(tip).toBeVisible();
    const startPoint = await emptyMapPoint(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [startPoint] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: startPoint.x + 30, y: startPoint.y + 40 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: startPoint.x + 60, y: startPoint.y + 80 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(tip).toBeHidden();
    await cdp.detach();
    await page.evaluate(() => mainLeaflet.setView([40, -99], 3, { animate: false }));

    await first.tap();
    await expect(tip).toBeVisible();
    await tip.getByRole("button", { name: "Zoom in to these pins" }).tap();
    await expect(tip).toBeHidden();
    await expect.poll(async () => (await view(page)).zoom).toBeGreaterThan(initial.zoom);
    await page.waitForTimeout(300);
    await expect(tip).toBeHidden();
  });

  test("another cluster replaces the breakdown; map, pin, close button, and dragging dismiss it", async ({ page }) => {
    const tip = page.locator("#pinClusterTip");
    const first = cluster(page, 2);
    const second = cluster(page, 3);
    await expect(first).toBeInViewport();
    await expect(second).toBeInViewport();

    await first.tap();
    await expect(tip.locator("b")).toHaveText("2 pins");
    await second.tap();
    await expect(tip).toBeVisible();
    await expect(tip.locator("b")).toHaveText("3 pins");

    const point = await emptyMapPoint(page);
    await page.touchscreen.tap(point.x, point.y);
    await expect(tip).toBeHidden();

    await first.tap();
    await expect(tip).toBeVisible();
    await tip.getByRole("button", { name: "Close cluster breakdown" }).tap();
    await expect(tip).toBeHidden();
    await page.waitForTimeout(200);
    await expect(tip).toBeHidden();

    // Dragging starting on a cluster must not leave a breakdown behind.
    const box = await first.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 25, y: y + 30 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 50, y: y + 60 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await page.waitForTimeout(300);
    await expect(tip).toBeHidden();

    await page.evaluate(() => mainLeaflet.setView([40, -99], 3, { animate: false }));
    await first.tap();
    await expect(tip).toBeVisible();
    const lone = page.locator('#mainLeaflet .mpin[data-key="m6"]');
    await expect(lone).toBeVisible();
    await lone.tap();
    await expect(tip).toBeHidden();
    await expect(page.locator("body")).toContainText("Test Park 6");
  });
});

test.describe("Outline map touch cluster breakdown", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  test("tap opens the outline breakdown and changing the view closes it", async ({ page }) => {
    const errors = await start(page, true);
    const first = page.locator('#usmap .pin-cluster-mark[data-count="2"]');
    await expect(first).toBeVisible();
    const before = await page.locator("#usmap").getAttribute("viewBox");
    await first.tap();
    const tip = page.locator("#pinClusterTip");
    await expect(tip).toBeVisible();
    await expect(tip.locator("b")).toHaveText("2 pins");
    expect(await page.locator("#usmap").getAttribute("viewBox")).toBe(before);
    await page.evaluate(() => zoomBy(1.5));
    await expect(tip).toBeHidden();
    expect(errors, errors.join(", ")).toEqual([]);
  });
});

test("desktop cluster hover, close button, and click to zoom still work", async ({ page }) => {
  const errors = await start(page);
  const first = page.locator('#mainLeaflet .pin-cluster[data-count="2"]');
  const tip = page.locator("#pinClusterTip");
  await first.hover();
  await expect(tip).toBeVisible();
  await tip.getByRole("button", { name: "Close cluster breakdown" }).click();
  await expect(tip).toBeHidden();

  await page.mouse.move(0, 0);
  await first.hover();
  await expect(tip).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(tip).toBeHidden();

  await first.click();
  await expect(tip).toBeHidden();
  await expect.poll(async () => (await view(page)).zoom).toBeGreaterThanOrEqual(7);
  expect(errors, errors.join(", ")).toEqual([]);
});
