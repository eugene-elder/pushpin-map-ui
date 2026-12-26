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
} = require("./helpers");

const LEGEND = [
  { color: "Green", hex: "#2e7d32", meaning: "Family" },
  { color: "Blue", hex: "#1565c0", meaning: "Locations" },
];

const DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: LEGEND,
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

async function mockMoveApi(page, opts) {
  const captured = { posts: [] };
  await mockApi(page, DATA);
  await page.route("https://pinmap-service.eugene-elder.workers.dev/pin", async (route) => {
    const req = route.request();
    captured.posts.push({
      method: req.method(),
      headers: req.headers(),
      body: req.postDataJSON(),
    });
    if (opts && opts.badCoordinates) {
      return route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          error: "bad_coordinates",
          field: "lat",
          message: "lat must be a finite JSON number between -90 and 90",
        }),
      });
    }
    const body = req.postDataJSON();
    const updates = body.updates || {};
    const current = DATA.pins.pins.find((p) => p.number === body.number) || {};
    const moved = (updates.lat != null && Number(updates.lat) !== Number(current.lat))
      || (updates.lon != null && Number(updates.lon) !== Number(current.lon));
    const updated = Object.assign({}, current, updates);
    if (moved) updated.needs_reverification = true;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        pin: updated,
        updated_at: "2026-12-21T19:00:00Z",
      }),
    });
  });
  return captured;
}

async function boot(page, opts) {
  const errors = attachConsoleGuard(page);
  const captured = await mockMoveApi(page, opts);
  await unlock(page);
  await useOutlineMap(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.25.12");
  return { errors, captured };
}

async function enableEditMode(page) {
  await openSettings(page);
  await page.locator("#setEditMode").check();
  await expect(page.locator("#editModePill")).toBeVisible();
  await page.locator("#setClose").click();
  await expect(page.locator("#settingsDrawer.open")).toHaveCount(0);
}

async function openPinCard(page, number) {
  const card = page.locator(`#list details.pin[data-pin="${number}"]`);
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  await expect(card).toHaveJSProperty("open", true);
  return card;
}

async function pinScreenBox(page, key) {
  await revealMapPin(page, key);
  const pin = page.locator(`.mpin[data-key="${key}"]`);
  await pin.scrollIntoViewIfNeeded();
  const box = await pin.boundingBox();
  if (!box) throw new Error("missing pin " + key);
  return { pin, box };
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

async function pinMapXY(page, key) {
  await revealMapPin(page, key);
  return page.locator(`.mpin[data-key="${key}"]`).evaluate((g) => ({
    x: Number(g.dataset.x),
    y: Number(g.dataset.y),
  }));
}

test.describe("Tablet-safe Move Pin", () => {
  test("normal map view does not drag pins", async ({ page }) => {
    const { errors, captured } = await boot(page);
    await expect(page.locator(".move-pin-btn:visible")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /move pin/i })).toHaveCount(0);
    const before = await pinMapXY(page, "m1");
    const { box } = await pinScreenBox(page, "m1");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 70, box.y + box.height / 2 + 40, { steps: 8 });
    await page.mouse.up();
    const after = await pinMapXY(page, "m1");
    expect(after.x).toBeCloseTo(before.x, 5);
    expect(after.y).toBeCloseTo(before.y, 5);
    expect(captured.posts).toHaveLength(0);
    await expect(page.locator("#movePinBar")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Edit Mode shows Move Pin and activating it previews a tapped map spot", async ({ page }) => {
    const { errors } = await boot(page);
    await enableEditMode(page);
    const card = await openPinCard(page, 1);
    await expect(card.locator(".move-pin-btn")).toBeVisible();
    await expect(card.getByRole("button", { name: "Move pin 1" })).toBeVisible();
    await card.locator(".edit-pin-btn").click();
    await expect(page.locator("#editPinModal")).toBeVisible();
    await expect(page.locator("#editMovePin")).toBeVisible();
    await assertTouchTargets(page, ["#editMovePin"]);
    await page.locator("#editMovePin").click();
    await expect(page.locator("#editPinModal")).toBeHidden();
    await expect(page.locator("#movePinBar")).toBeVisible();
    await expect(page.locator("#movePinPreview")).toHaveText("Lat 31.000000 · Lon -99.000000");
    await expect(page.locator("#movePinSave")).toHaveText("Save / Confirm");
    await expect(page.locator("#movePinCancel")).toBeVisible();
    await assertTouchTargets(page, ["#movePinSave", "#movePinCancel"]);

    await closePinsDrawer(page);
    const dest = await mapPointFor(page, 33.2, -97.4);
    await page.mouse.click(dest.x, dest.y);
    await expect(page.locator("#movePinPreview")).not.toHaveText("Lat 31.000000 · Lon -99.000000");
    const preview = await page.locator("#movePinPreview").textContent();
    expect(preview).toMatch(/^Lat -?\d+\.\d{6} · Lon -?\d+\.\d{6}$/);
    const moved = await pinMapXY(page, "m1");
    const orig = project(31.0, -99.0);
    expect(Math.hypot(moved.x - orig[0], moved.y - orig[1])).toBeGreaterThan(2);
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Cancel restores the original pin position with no save", async ({ page }) => {
    const { errors, captured } = await boot(page);
    await enableEditMode(page);
    const card = await openPinCard(page, 1);
    const before = await pinMapXY(page, "m1");
    await card.locator(".move-pin-btn").click();
    await expect(page.locator("#movePinBar")).toBeVisible();
    await closePinsDrawer(page);
    const dest = await mapPointFor(page, 34.1, -96.8);
    await page.mouse.click(dest.x, dest.y);
    const previewMoved = await pinMapXY(page, "m1");
    expect(previewMoved.x).not.toBeCloseTo(before.x, 3);
    await page.locator("#movePinCancel").click();
    await expect(page.locator("#movePinBar")).toBeHidden();
    const after = await pinMapXY(page, "m1");
    expect(after.x).toBeCloseTo(before.x, 5);
    expect(after.y).toBeCloseTo(before.y, 5);
    await expect(page.locator("#movePinPreview")).toBeHidden();
    expect(captured.posts).toHaveLength(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Confirm sends updated lat/lon and needs_reverification true", async ({ page }) => {
    const { errors, captured } = await boot(page);
    await enableEditMode(page);
    const card = await openPinCard(page, 1);
    await card.locator(".move-pin-btn").click();
    await expect(page.locator("#movePinBar")).toBeVisible();

    await closePinsDrawer(page);
    const { box } = await pinScreenBox(page, "m1");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 48, box.y + box.height / 2 - 36, { steps: 10 });
    await page.mouse.up();
    await expect(page.locator("#movePinPreview")).not.toHaveText("Lat 31.000000 · Lon -99.000000");

    await closePinsDrawer(page);
    const dest = await mapPointFor(page, 32.75, -97.25);
    await page.mouse.click(dest.x, dest.y);
    const preview = await page.locator("#movePinPreview").textContent();
    const match = /^Lat (-?\d+\.\d{6}) · Lon (-?\d+\.\d{6})$/.exec(preview);
    expect(match).toBeTruthy();
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    expect(lat).not.toBe(31);
    expect(lon).not.toBe(-99);

    await page.locator("#movePinSave").click();
    await expect(page.locator("#movePinBar")).toBeHidden();
    await expect(page.locator("#editToast")).toHaveText("Pin moved and flagged for re-verification");
    expect(captured.posts).toHaveLength(1);
    expect(captured.posts[0].method).toBe("POST");
    expect(captured.posts[0].headers.authorization).toBe("Bearer test-token");
    expect(captured.posts[0].body.collection).toBe("pins");
    expect(captured.posts[0].body.number).toBe(1);
    expect(Object.keys(captured.posts[0].body.updates).sort()).toEqual(["lat", "lon"]);
    expect(typeof captured.posts[0].body.updates.lat).toBe("number");
    expect(typeof captured.posts[0].body.updates.lon).toBe("number");
    expect(captured.posts[0].body.updates.lat).toBeCloseTo(lat, 6);
    expect(captured.posts[0].body.updates.lon).toBeCloseTo(lon, 6);
    const saved = await page.evaluate(() => {
      const pin = DATA.pins.find((p) => p.number === 1);
      return { lat: pin.lat, lon: pin.lon, needs: pin.needs_reverification };
    });
    expect(saved.needs).toBe(true);
    expect(saved.lat).toBeCloseTo(lat, 6);
    expect(saved.lon).toBeCloseTo(lon, 6);

    const after = await pinMapXY(page, "m1");
    const expected = project(captured.posts[0].body.updates.lat, captured.posts[0].body.updates.lon);
    expect(after.x).toBeCloseTo(expected[0], 3);
    expect(after.y).toBeCloseTo(expected[1], 3);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("bad_coordinates from the worker keeps Move Pin open with a clear error", async ({ page }) => {
    const { errors, captured } = await boot(page, { badCoordinates: true });
    await enableEditMode(page);
    const card = await openPinCard(page, 1);
    const before = await pinMapXY(page, "m1");
    await card.locator(".move-pin-btn").click();
    await closePinsDrawer(page);
    const dest = await mapPointFor(page, 32.75, -97.25);
    await page.mouse.click(dest.x, dest.y);
    await page.locator("#movePinSave").click();
    await expect(page.locator("#movePinBar")).toBeVisible();
    await expect(page.locator("#movePinError")).toBeVisible();
    await expect(page.locator("#movePinError")).toContainText("The pin was not moved.");
    await expect(page.locator("#movePinError")).toContainText("lat must be a finite JSON number between -90 and 90");
    const after = await pinMapXY(page, "m1");
    expect(after.x).not.toBeCloseTo(before.x, 3);
    expect(captured.posts).toHaveLength(1);
    expect(typeof captured.posts[0].body.updates.lat).toBe("number");
    expect(typeof captured.posts[0].body.updates.lon).toBe("number");
    await page.locator("#movePinCancel").click();
    const restored = await pinMapXY(page, "m1");
    expect(restored.x).toBeCloseTo(before.x, 5);
    expect(restored.y).toBeCloseTo(before.y, 5);
    expect(errors.filter((e) => !/status of 400/.test(e)), errors.join("\n")).toEqual([]);
  });
});
