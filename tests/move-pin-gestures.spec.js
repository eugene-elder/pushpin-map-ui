const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  useOutlineMap,
  closePinsDrawer,
  revealMapPin,
  movePinCoordText,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-23T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Gesture Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        access_geometry: {
          status: "pass",
          summary: "Open apron.",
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

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  if (viewport) await page.setViewportSize(viewport);
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
    });
  });
  await mockApi(page, DATA);
  await unlock(page);
  await useOutlineMap(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.11");
  return errors;
}

async function enableEditMode(page) {
  await openSettings(page);
  await page.locator("#setEditMode").check();
  await expect(page.locator("#editModePill")).toHaveCount(0);
  await page.locator("#setClose").click();
  await expect(page.locator("#settingsDrawer.open")).toHaveCount(0);
}

async function startMoveFromDetails(page) {
  await closePinsDrawer(page);
  await revealMapPin(page, "m1");
  await page.locator('.mpin[data-key="m1"]').click();
  const details = page.locator("#pinDetailsPanel");
  if (await details.isVisible()) {
    await details.locator(".move-pin-btn").click();
  } else {
    const card = page.locator('#list details.pin[data-pin="1"]');
    if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
    await card.locator(".move-pin-btn").click();
  }
  await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeVisible();
    await expect(page.locator("#movePinCancel")).toBeVisible();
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

async function previewText(page) {
  return movePinCoordText(page);
}

async function pinchMap(page) {
  const box = await page.locator("#usmap").boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.evaluate(({ cx, cy }) => {
    const svg = document.getElementById("usmap");
    const fire = (type, id, x, y) => {
      svg.dispatchEvent(new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: id,
        pointerType: "touch",
        isPrimary: id === 1,
        clientX: x,
        clientY: y,
        buttons: type === "pointerup" ? 0 : 1,
      }));
    };
    fire("pointerdown", 1, cx - 28, cy);
    fire("pointerdown", 2, cx + 28, cy);
    fire("pointermove", 1, cx - 96, cy);
    fire("pointermove", 2, cx + 96, cy);
    fire("pointerup", 1, cx - 96, cy);
    fire("pointerup", 2, cx + 96, cy);
    svg.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: cx, clientY: cy, view: window }));
  }, { cx, cy });
}

test.describe("Move Pin pinch and double-click guards", () => {
  test.use({ hasTouch: true });

  test("pinch and multi-touch do not place the pin, while a single tap does", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    await enableEditMode(page);
    await startMoveFromDetails(page);
    const original = await previewText(page);
    expect(original).toBe("Lat 31.000000 · Lon -99.000000");

    const zoomBefore = await page.locator("#usmap").getAttribute("viewBox");
    await pinchMap(page);
    expect(await previewText(page)).toBe(original);
    const zoomAfter = await page.locator("#usmap").getAttribute("viewBox");
    expect(zoomAfter).not.toBe(zoomBefore);

    await page.waitForTimeout(450);
    const mapBox = await page.locator("#usmap").boundingBox();
    await page.mouse.click(mapBox.x + mapBox.width * 0.42, mapBox.y + mapBox.height * 0.38);
    expect(await previewText(page)).not.toBe(original);
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeVisible();
    await expect(page.locator("#movePinCancel")).toBeVisible();
    await expect(page.locator("#movePinSave")).toHaveText("Save / Confirm");
    await expect(page.locator("#movePinCancel")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("double-click zoom does not place the pin", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    await enableEditMode(page);
    await startMoveFromDetails(page);
    const original = await previewText(page);
    const dest = await mapPointFor(page, 32.4, -98.1);
    const zoomBefore = await page.locator("#usmap").getAttribute("viewBox");
    await page.mouse.dblclick(dest.x, dest.y);
    expect(await previewText(page)).toBe(original);
    const zoomAfter = await page.locator("#usmap").getAttribute("viewBox");
    expect(zoomAfter).not.toBe(zoomBefore);

    await page.mouse.click(dest.x, dest.y);
    expect(await previewText(page)).not.toBe(original);
    await page.locator("#movePinCancel").click();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Leaflet touchZoom, pinch, and dragging stay enabled during Move Pin", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    await enableEditMode(page);
    await closePinsDrawer(page);
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    const liveTab = page.locator("#satTabLive");
    if (await liveTab.count()) await liveTab.click();
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await page.locator("#pinDetailsPanel .move-pin-btn").click();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeVisible();
    await expect(page.locator("#movePinCancel")).toBeVisible();
    if (await liveTab.count()) await liveTab.click();
    const handlers = await page.evaluate(() => {
      if (!parkLeaflet) return null;
      return {
        touchZoom: !!(parkLeaflet.touchZoom && parkLeaflet.touchZoom.enabled()),
        dragging: !!(parkLeaflet.dragging && parkLeaflet.dragging.enabled()),
        doubleClickZoom: !!(parkLeaflet.doubleClickZoom && parkLeaflet.doubleClickZoom.enabled()),
        tap: parkLeaflet.tap ? parkLeaflet.tap.enabled() : true,
        optionTouchZoom: parkLeaflet.options.touchZoom !== false,
        optionDragging: parkLeaflet.options.dragging !== false,
      };
    });
    expect(handlers).toEqual({
      touchZoom: true,
      dragging: true,
      doubleClickZoom: false,
      tap: true,
      optionTouchZoom: true,
      optionDragging: true,
    });
    expect(await previewText(page)).toBe("Lat 31.000000 · Lon -99.000000");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("phone single tap still places the pin after Move Pin opens", async ({ page }) => {
    const errors = await boot(page, { width: 390, height: 844 });
    await enableEditMode(page);
    await closePinsDrawer(page);
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    const detailsMove = page.locator("#pinDetailsPanel .move-pin-btn");
    const tipMove = page.locator("#mapTip .move-pin-btn");
    if (await detailsMove.isVisible().catch(() => false)) await detailsMove.click();
    else {
      await expect(tipMove).toBeVisible();
      await tipMove.click();
    }
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeVisible();
    await expect(page.locator("#movePinCancel")).toBeVisible();
    const box = await page.locator("#usmap").boundingBox();
    await page.touchscreen.tap(box.x + box.width * 0.55, box.y + box.height * 0.55);
    expect(await previewText(page)).not.toBe("Lat 31.000000 · Lon -99.000000");
    await page.locator("#movePinCancel").click();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
