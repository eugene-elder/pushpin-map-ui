const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  assertTouchTargets,
  closePinsDrawer,
  openPinsDrawer,
  revealMapPin,
  defaultRecalcSseBody,
  movePinCoordText,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-24T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Leaflet Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        notes: "Move me",
        is_rv_park: true,
        site_type: "rv_park",
        person: "Sister",
        access_geometry: {
          status: "pass",
          summary: "Open apron.",
          entrance_lat: 31.0,
          entrance_lon: -99.0,
        },
      },
    ],
    btbt_pins: [
      {
        number: 90,
        place: "BTBT Pullout",
        color: "Purple",
        meaning: "BTBT",
        status: "confirmed",
        fit_verified: true,
        lat: 31.02,
        lon: -99.03,
      },
    ],
  },
  watched: {},
};

async function mockMoveApi(page) {
  const captured = { posts: [] };
  await mockApi(page, DATA);
  await page.route("https://pinmap-service.eugene-elder.workers.dev/api/pins/recalc-moved", async (route) => {
    const req = route.request();
    const body = req.postDataJSON();
    captured.posts.push({ method: req.method(), headers: req.headers(), body });
    const source = body.collection === "btbt_pins" ? DATA.pins.btbt_pins : DATA.pins.pins;
    const current = source.find((p) => p.number === body.number) || {};
    const pin = Object.assign({}, current, { lat: body.lat, lon: body.lon, needs_reverification: true });
    if (current.access_geometry) {
      pin.access_geometry = Object.assign({}, current.access_geometry, {
        entrance_lat: body.lat,
        entrance_lon: body.lon,
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: defaultRecalcSseBody(body, pin),
    });
  });
  return captured;
}

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  if (viewport) await page.setViewportSize(viewport);
  const captured = await mockMoveApi(page);
  await unlock(page, { keepDrawerClosed: true });
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.27.5");
  await expect(page.locator("#mainLeaflet")).toBeVisible();
  return { errors, captured };
}

async function enableEditMode(page) {
  await openSettings(page);
  await page.locator("#setEditMode").check();
  await expect(page.locator("#editModePill")).toBeVisible();
  await page.locator("#setClose").click();
  await expect(page.locator("#settingsDrawer.open")).toHaveCount(0);
}

async function startMoveFromCard(page, number) {
  await openPinsDrawer(page);
  const card = page.locator(`#list details.pin[data-pin="${number}"]`);
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  await expect(card.locator(".move-pin-btn")).toBeVisible();
  await card.locator(".move-pin-btn").click();
  await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeVisible();
    await expect(page.locator("#movePinCancel")).toBeVisible();
  await closePinsDrawer(page);
}

async function startMoveFromEditModal(page, number) {
  await openPinsDrawer(page);
  const card = page.locator(`#list details.pin[data-pin="${number}"]`);
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  await card.locator(".edit-pin-btn").click();
  await expect(page.locator("#editPinModal")).toBeVisible();
  await page.locator("#editMovePin").click();
  await expect(page.locator("#editPinModal")).toBeHidden();
  await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeVisible();
    await expect(page.locator("#movePinCancel")).toBeVisible();
  await closePinsDrawer(page);
}

async function movingPinBox(page) {
  const pin = page.locator("#mainLeaflet .mpin.moving");
  await expect(pin).toBeVisible();
  const box = await pin.boundingBox();
  if (!box) throw new Error("moving pin is not on screen");
  return box;
}

async function previewLatLon(page) {
  const preview = await movePinCoordText(page);
  const match = /^Lat (-?\d+\.\d{6}) · Lon (-?\d+\.\d{6})$/.exec(preview);
  expect(match).toBeTruthy();
  return { lat: Number(match[1]), lon: Number(match[2]), preview };
}

async function mouseDragPin(page, dx, dy) {
  const box = await movingPinBox(page);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + dx, cy + dy, { steps: 12 });
  await page.mouse.up();
}

async function touchDragPin(page, dx, dy) {
  const box = await movingPinBox(page);
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: from.x, y: from.y }],
  });
  for (let i = 1; i <= 10; i++) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: from.x + (dx * i) / 10, y: from.y + (dy * i) / 10 }],
    });
  }
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

async function clickMapSpot(page) {
  const box = await page.locator("#mainLeaflet").boundingBox();
  await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.38);
}

async function tapMapSpot(page) {
  const box = await page.locator("#mainLeaflet").boundingBox();
  await page.touchscreen.tap(box.x + box.width * 0.62, box.y + box.height * 0.38);
}

async function assertMoveChrome(page) {
  await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toHaveText("Save / Confirm");
    await expect(page.locator("#movePinCancel")).toBeVisible();
  await expect(page.locator("#editModeGroup")).toHaveClass(/is-moving/);
  await expect(page.locator("#editModePill")).toBeVisible();
  await expect(page.locator("#mainLeaflet .mpin.moving")).toBeVisible();
  await expect(page.locator("#mainLeaflet .mpin.moving .move-halo")).toBeVisible();
  await expect(page.locator("#parkMapPanel")).toBeHidden();
  await expect(page.locator("#mapTip")).toBeHidden();
  const group = await page.locator("#editModeGroup").boundingBox();
  const header = await page.locator(".topbar").boundingBox();
  expect(group).toBeTruthy();
  expect(header).toBeTruthy();
  expect(group.y).toBeGreaterThanOrEqual(header.y - 1);
  expect(group.y + group.height).toBeLessThanOrEqual(header.y + header.height + 2);
  await assertTouchTargets(page, ["#movePinSave", "#movePinCancel", "#editModePill"]);
  await assertNoHorizontalOverflow(page);
}

test.describe("Leaflet Move Pin drag and drop", () => {
  test("desktop satellite: drag the pin, tap to place, save new lat/lon", async ({ page }) => {
    const { errors, captured } = await boot(page, { width: 1280, height: 800 });
    await enableEditMode(page);
    await startMoveFromCard(page, 1);
    await assertMoveChrome(page);
    expect(await movePinCoordText(page)).toBe("Lat 31.000000 · Lon -99.000000");

    await mouseDragPin(page, 90, 55);
    const dragged = await previewLatLon(page);
    expect(dragged.lat).not.toBe(31);
    expect(dragged.lon).not.toBe(-99);
    const afterDrag = await movingPinBox(page);

    await clickMapSpot(page);
    const tapped = await previewLatLon(page);
    expect(tapped.preview).not.toBe(dragged.preview);

    await page.locator("#movePinSave").click();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeHidden();
    await expect(page.locator("#editToast")).toHaveText("Pin moved and flagged for re-verification");
    expect(captured.posts).toHaveLength(1);
    expect(captured.posts[0].method).toBe("POST");
    expect(captured.posts[0].headers.authorization).toBe("Bearer test-token");
    expect(captured.posts[0].body.collection).toBe("pins");
    expect(captured.posts[0].body.number).toBe(1);
    expect(typeof captured.posts[0].body.lat).toBe("number");
    expect(typeof captured.posts[0].body.lon).toBe("number");
    expect(captured.posts[0].body.lat).toBeCloseTo(tapped.lat, 6);
    expect(captured.posts[0].body.lon).toBeCloseTo(tapped.lon, 6);

    const saved = await page.evaluate(() => {
      const pin = DATA.pins.find((p) => p.number === 1);
      return {
        lat: pin.lat,
        lon: pin.lon,
        person: pin.person,
        entrance_lat: pin.access_geometry && pin.access_geometry.entrance_lat,
        entrance_lon: pin.access_geometry && pin.access_geometry.entrance_lon,
      };
    });
    expect(saved.lat).toBeCloseTo(tapped.lat, 6);
    expect(saved.lon).toBeCloseTo(tapped.lon, 6);
    expect(saved.person).toBe("Sister");
    expect(saved.entrance_lat).toBeCloseTo(tapped.lat, 6);
    expect(saved.entrance_lon).toBeCloseTo(tapped.lon, 6);

    const marker = page.locator('#mainLeaflet .mpin[data-key="m1"]');
    await expect(marker).toBeVisible();
    const afterSave = await marker.boundingBox();
    expect(Math.hypot(afterSave.x - afterDrag.x, afterSave.y - afterDrag.y)).toBeGreaterThan(4);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("desktop street view: Move Pin from the Edit modal still drags", async ({ page }) => {
    const { errors, captured } = await boot(page, { width: 1280, height: 800 });
    await page.locator("#layerStreetBtn").click();
    await expect(page.locator("#mainLeaflet")).toHaveAttribute("data-layer", "street");
    await enableEditMode(page);
    await startMoveFromEditModal(page, 1);
    await assertMoveChrome(page);
    await mouseDragPin(page, -70, 40);
    const moved = await previewLatLon(page);
    expect(moved.lat).not.toBe(31);
    await page.locator("#movePinSave").click();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeHidden();
    expect(captured.posts).toHaveLength(1);
    expect(captured.posts[0].body.lat).toBeCloseTo(moved.lat, 6);
    expect(captured.posts[0].body.lon).toBeCloseTo(moved.lon, 6);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("desktop: tapping a selected pin keeps Move Pin reachable and the marker visible", async ({ page }) => {
    const { errors } = await boot(page, { width: 1280, height: 800 });
    await enableEditMode(page);
    await closePinsDrawer(page);
    await revealMapPin(page, "m1");
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel .move-pin-btn")).toBeVisible();
    await page.locator("#pinDetailsPanel .move-pin-btn").click();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeVisible();
    await expect(page.locator("#movePinCancel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();
    await assertMoveChrome(page);
    await mouseDragPin(page, 60, -35);
    expect(await movePinCoordText(page)).not.toBe("Lat 31.000000 · Lon -99.000000");
    await page.locator("#movePinCancel").click();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("BTBT pin can be dragged on the satellite map", async ({ page }) => {
    const { errors, captured } = await boot(page, { width: 1280, height: 800 });
    await enableEditMode(page);
    await startMoveFromCard(page, 90);
    await assertMoveChrome(page);
    await mouseDragPin(page, 50, 30);
    const moved = await previewLatLon(page);
    await page.locator("#movePinSave").click();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeHidden();
    expect(captured.posts[0].body.collection).toBe("btbt_pins");
    expect(captured.posts[0].body.number).toBe(90);
    expect(captured.posts[0].body.lat).toBeCloseTo(moved.lat, 6);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

test.describe("iPhone touch Move Pin", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });

  test("phone tip Move Pin is tappable, touch-drag works, and save persists", async ({ page }) => {
    const { errors, captured } = await boot(page);
    await enableEditMode(page);
    await closePinsDrawer(page);
    await revealMapPin(page, "m1");
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').tap();
    const detailsMove = page.locator("#pinDetailsPanel .move-pin-btn");
    const tipMove = page.locator("#mapTip .move-pin-btn");
    if (await detailsMove.isVisible().catch(() => false)) await detailsMove.tap();
    else {
      await expect(tipMove).toBeVisible();
      await tipMove.tap();
    }
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeVisible();
    await expect(page.locator("#movePinCancel")).toBeVisible();
    await assertMoveChrome(page);

    await touchDragPin(page, 70, 48);
    const dragged = await previewLatLon(page);
    expect(dragged.lat).not.toBe(31);
    expect(dragged.lon).not.toBe(-99);

    await tapMapSpot(page);
    const tapped = await previewLatLon(page);
    expect(tapped.preview).not.toBe("Lat 31.000000 · Lon -99.000000");

    await page.locator("#movePinSave").tap();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeHidden();
    await expect(page.locator("#editToast")).toHaveText("Pin moved and flagged for re-verification");
    expect(captured.posts).toHaveLength(1);
    expect(captured.posts[0].body.lat).toBeCloseTo(tapped.lat, 6);
    expect(captured.posts[0].body.lon).toBeCloseTo(tapped.lon, 6);
    const saved = await page.evaluate(() => {
      const pin = DATA.pins.find((p) => p.number === 1);
      return { lat: pin.lat, lon: pin.lon };
    });
    expect(saved.lat).toBeCloseTo(tapped.lat, 6);
    expect(saved.lon).toBeCloseTo(tapped.lon, 6);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("phone Edit modal Move Pin and street layer still accept a touch drag", async ({ page }) => {
    const { errors, captured } = await boot(page);
    await page.locator("#layerStreetBtn").click();
    await enableEditMode(page);
    await startMoveFromEditModal(page, 1);
    await assertMoveChrome(page);
    await touchDragPin(page, -55, 36);
    const moved = await previewLatLon(page);
    expect(moved.preview).not.toBe("Lat 31.000000 · Lon -99.000000");
    await page.locator("#movePinSave").tap();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeHidden();
    expect(captured.posts).toHaveLength(1);
    expect(captured.posts[0].body.lat).toBeCloseTo(moved.lat, 6);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
