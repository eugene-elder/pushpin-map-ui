const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const GEOM_PIN = {
  number: 1,
  place: "Desktop Scroll Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
  snapshot_url: "/tests/fixtures/turning-snapshot.png",
  notes: "Check the satellite preview at the bottom of this card before rolling in. ".repeat(8),
  access_geometry: {
    status: "tight",
    notes: "Wide entry, tight interior corner, pinch-point exit swing.",
    summary: "72 ft pull-through fits if the pinch-point turn is taken wide.",
    entrance_lat: 30.99962,
    entrance_lon: -99.00055,
    max_rig_observed_ft: 72,
    turning_radius_note: "Keep the tractor wide through the red pinch-point.",
    snapshot_url: "/tests/fixtures/turning-snapshot.png",
  },
};

const DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [GEOM_PIN],
  },
  watched: {},
};

async function mockTiles(page) {
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
}

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize(viewport);
  await mockTiles(page);
  await mockApi(page, DATA);
  await unlock(page);
  await expect(page.locator('#pinLayer .mpin[data-key="m1"]')).toBeVisible();
  return errors;
}

async function pinCenter(page) {
  const marker = page.locator('#pinLayer .mpin[data-key="m1"]');
  await marker.scrollIntoViewIfNeeded();
  const box = await marker.boundingBox();
  if (!box) throw new Error("Missing pin m1");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function dismissRigAlert(page) {
  const alert = page.locator("#rigAlert.open");
  if (await alert.count()) {
    await page.locator("#rigAlertDismiss").click();
    await expect(page.locator("#rigAlert")).toBeHidden();
  }
}

async function mapZoomState(page) {
  return page.evaluate(() => ({
    viewBox: document.getElementById("usmap").getAttribute("viewBox"),
    parkZoom: document.getElementById("parkLeaflet") && document.getElementById("parkLeaflet").dataset.zoom || null,
  }));
}

async function satelliteReachable(locator) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box).toBeTruthy();
  const viewport = locator.page().viewportSize();
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
  await expect(locator).toBeEnabled();
  return box;
}

async function wheelInside(page, locator, deltaY) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Missing wheel target");
  await page.mouse.move(box.x + Math.min(40, box.width / 2), box.y + Math.min(40, box.height / 2));
  await page.mouse.wheel(0, deltaY);
}

test.describe("Desktop popup and details scrolling", () => {
  test("clicking a pin lets the map popup wheel-scroll to the satellite preview without zooming the map", async ({ page }) => {
    const errors = await boot(page, { width: 1440, height: 900 });
    await page.locator('#pinLayer .mpin[data-key="m1"]').click();
    const tip = page.locator("#mapTip");
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("Desktop Scroll Park");
    await dismissRigAlert(page);

    const metrics = await tip.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        overflowY: style.overflowY,
        maxHeight: style.maxHeight,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        scrollTop: el.scrollTop,
        scrollbar: el.offsetWidth - el.clientWidth,
      };
    });
    expect(metrics.overflowY).toBe("auto");
    expect(parseFloat(metrics.maxHeight)).toBeGreaterThan(120);
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight + 20);
    expect(metrics.scrollbar).toBeGreaterThanOrEqual(8);

    const sat = tip.locator(".sat-snap-btn");
    await expect(sat).toHaveCount(1);
    const beforeSat = await sat.boundingBox();
    const tipBox = await tip.boundingBox();
    expect(beforeSat.y).toBeGreaterThan(tipBox.y + tipBox.height - 8);

    const zoomBefore = await mapZoomState(page);
    await wheelInside(page, tip, 900);
    await expect.poll(async () => tip.evaluate((el) => el.scrollTop)).toBeGreaterThan(metrics.scrollTop + 20);

    await sat.scrollIntoViewIfNeeded();
    await satelliteReachable(sat);
    await sat.click();
    await expect(page.locator("#satLightbox")).toBeVisible();
    await page.locator("#satLightboxClose").click();
    await expect(page.locator("#satLightbox")).toBeHidden();

    const zoomAfter = await mapZoomState(page);
    expect(zoomAfter.viewBox).toBe(zoomBefore.viewBox);
    expect(zoomAfter.parkZoom).toBe(zoomBefore.parkZoom);
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("hovering a pin keeps the popup open while the cursor moves onto it and scrolls to satellite", async ({ page }) => {
    const errors = await boot(page, { width: 1440, height: 900 });
    const tip = page.locator("#mapTip");
    const center = await pinCenter(page);

    await page.mouse.move(center.x, center.y);
    await page.waitForTimeout(280);
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("Desktop Scroll Park");

    const tipBox = await tip.boundingBox();
    await page.mouse.move(tipBox.x + 28, tipBox.y + 28, { steps: 12 });
    await page.waitForTimeout(320);
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("Desktop Scroll Park");

    const sat = tip.locator(".sat-snap-btn");
    await wheelInside(page, tip, 900);
    await expect.poll(async () => tip.evaluate((el) => el.scrollTop)).toBeGreaterThan(20);
    await sat.scrollIntoViewIfNeeded();
    await satelliteReachable(sat);

    await page.mouse.move(12, 12);
    await page.waitForTimeout(80);
    await expect(tip).toBeVisible();
    await page.waitForTimeout(280);
    await expect(tip).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  for (const viewport of [
    { name: "1280x800", width: 1280, height: 800 },
    { name: "1440x900", width: 1440, height: 900 },
    { name: "1920x1080", width: 1920, height: 1080 },
  ]) {
    test(`right-hand details pane scrolls fully to the satellite preview at ${viewport.name}`, async ({ page }) => {
      const errors = await boot(page, viewport);
      await page.locator('#pinLayer .mpin[data-key="m1"]').click();
      await expect(page.locator("#mapTip")).toBeVisible();
      await dismissRigAlert(page);

      const listcol = page.locator(".listcol");
      const sat = page.locator('#list details.pin[data-pin="1"] .sat-snap-btn');
      const preview = page.locator('#list details.pin[data-pin="1"] .access-preview-btn');
      await expect(sat).toHaveCount(1);
      await expect(preview).toHaveCount(1);

      const pane = await listcol.evaluate((el) => {
        const style = getComputedStyle(el);
        return {
          overflowY: style.overflowY,
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
          scrollbar: el.offsetWidth - el.clientWidth,
        };
      });
      expect(["auto", "scroll"]).toContain(pane.overflowY);
      expect(pane.scrollHeight).toBeGreaterThan(pane.clientHeight + 8);

      await listcol.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await sat.scrollIntoViewIfNeeded();
      await satelliteReachable(sat);
      const satClip = await page.evaluate(() => {
        const satBtn = document.querySelector('#list details.pin[data-pin="1"] .sat-snap-btn');
        const paneEl = document.querySelector(".listcol");
        const paneBox = paneEl.getBoundingClientRect();
        const satBox = satBtn.getBoundingClientRect();
        return satBox.top >= paneBox.top - 2 && satBox.bottom <= paneBox.bottom + 2 && satBox.bottom <= innerHeight + 1;
      });
      expect(satClip).toBeTruthy();

      await preview.scrollIntoViewIfNeeded();
      const previewBox = await preview.boundingBox();
      expect(previewBox).toBeTruthy();
      expect(previewBox.y).toBeGreaterThanOrEqual(-1);
      expect(previewBox.y + previewBox.height).toBeLessThanOrEqual(viewport.height + 1);

      const clipped = await page.evaluate(() => {
        const previewBtn = document.querySelector('#list details.pin[data-pin="1"] .access-preview-btn');
        const paneEl = document.querySelector(".listcol");
        const dock = document.querySelector(".dock");
        const paneBox = paneEl.getBoundingClientRect();
        const previewBoxNow = previewBtn.getBoundingClientRect();
        const dockHidden = !dock || getComputedStyle(dock).display === "none";
        return {
          previewInsidePane: previewBoxNow.bottom <= paneBox.bottom + 1 && previewBoxNow.top >= paneBox.top - 1,
          dockHidden,
        };
      });
      expect(clipped.previewInsidePane).toBeTruthy();
      expect(clipped.dockHidden).toBeTruthy();
      await sat.scrollIntoViewIfNeeded();
      await sat.click();
      await expect(page.locator("#satLightbox")).toBeVisible();
      await page.keyboard.press("Escape");
      await assertNoHorizontalOverflow(page);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
});
