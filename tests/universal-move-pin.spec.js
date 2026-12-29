const { test, expect } = require("@playwright/test");
const { mockApi, mockRecalcMoved, unlock, openSettings, attachConsoleGuard, useOutlineMap, revealMapPin, showStayAwayStatus, movePinCoordText, ensureCoeLayerOn } = require("./helpers");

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
        is_rv_park: true,
        site_type: "rv_park",
        phone: "(435) 680-3101",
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
        lat: 36.6,
        lon: -94.6,
        phone: "(918) 555-0190",
      },
      {
        label: "BT-9",
        place: "Label Only BTBT",
        color: "Purple",
        meaning: "BTBT",
        status: "confirmed",
        fit_verified: true,
        lat: 34.1,
        lon: -95.2,
      },
    ],
    stay_away: [
      {
        id: "SA1",
        name: "Steep Lot",
        location: "Amarillo, TX",
        lat: 35.2,
        lon: -101.8,
        warning_reason: "Too sloped to level",
        phone: "(806) 555-0142",
      },
    ],
    draft_pins: [
      {
        draft_id: "D1",
        name: "Draft Stop",
        location: "Oklahoma City, OK",
        lat: 35.5,
        lon: -97.5,
        phone: "(405) 555-0177",
      },
    ],
  },
  watched: {},
};

const COE = {
  parks: [
    {
      id: "COE-1",
      facility_id: "1",
      name: "Test COE Park",
      state: "TX",
      lake_or_project: "Test Lake",
      lat: 31.4,
      lon: -97.1,
      phone: "(512) 555-0140",
      status: "open",
      status_label: "Open",
      status_updated_at: "2026-12-21T12:00:00Z",
      sites_45_plus: 4,
      sites_70_plus: 2,
    },
    {
      facility_id: "FAC-7",
      name: "Facility Fallback Park",
      state: "OK",
      lat: 35.1,
      lon: -96.4,
      phone: "",
      status: "open",
      status_label: "Open",
    },
  ],
};

const PROJ = { k: 1347.4002408914419, tx: 510.41629749243685, ty: 381.5511605784516, n: 0.6028370046288244, C: 1.351221325417899, rho0: 1.3032624269880215, lon0: -96 };

function project(lat, lon) {
  const r = Math.PI / 180, rho = Math.sqrt(Math.max(0, PROJ.C - 2 * PROJ.n * Math.sin(lat * r))) / PROJ.n, th = PROJ.n * (lon - PROJ.lon0) * r;
  return [PROJ.k * rho * Math.sin(th) + PROJ.tx, -PROJ.k * (PROJ.rho0 - rho * Math.cos(th)) + PROJ.ty];
}

async function mockMoveApi(page) {
  const captured = { posts: [] };
  await mockApi(page, DATA, COE);
  await mockRecalcMoved(page, captured);
  await page.route("https://pinmap-service.eugene-elder.workers.dev/pin", async (route) => {
    const body = route.request().postDataJSON();
    captured.posts.push({ method: route.request().method(), headers: route.request().headers(), body });
    const updates = body.updates || {};
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        pin: { lat: updates.lat, lon: updates.lon, needs_reverification: true },
        updated_at: "2026-12-21T19:40:00Z",
      }),
    });
  });
  return captured;
}

async function boot(page) {
  const errors = attachConsoleGuard(page);
  const captured = await mockMoveApi(page);
  await unlock(page);
  await useOutlineMap(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.11");
  return { errors, captured };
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

async function pinMapXY(page, key) {
  await revealMapPin(page, key);
  return page.locator(`.mpin[data-key="${key}"]`).evaluate((g) => ({
    x: Number(g.dataset.x),
    y: Number(g.dataset.y),
  }));
}

async function openCard(page, selector) {
  const card = page.locator(selector);
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  await expect(card).toHaveJSProperty("open", true);
  return card;
}

async function moveByClick(page, button, lat, lon) {
  await button.click();
  await expect(page.locator("#movePinBar")).toHaveCount(0);
  await expect(page.locator("#movePinSave")).toBeVisible();
  await expect(page.locator("#movePinCancel")).toBeVisible();
  const dest = await mapPointFor(page, lat, lon);
  await page.mouse.click(dest.x, dest.y);
  const preview = await movePinCoordText(page);
  const match = /^Lat (-?\d+\.\d{6}) · Lon (-?\d+\.\d{6})$/.exec(preview);
  expect(match).toBeTruthy();
  await expect(page.locator("#editToast")).toBeHidden({ timeout: 6000 });
  await page.locator("#movePinSave").click();
  await expect(page.locator("#movePinBar")).toHaveCount(0);
  await expect(page.locator("#movePinSave")).toBeHidden();
  await expect(page.locator("#editToast")).toHaveText("Pin moved and flagged for re-verification");
  return { lat: Number(match[1]), lon: Number(match[2]) };
}

async function closeRecalcIfOpen(page) {
  const recalc = page.locator("#movePinRecalcModal");
  if (await recalc.isVisible()) {
    await expect(page.locator("#movePinRecalcOk")).toHaveText("OK");
    await page.locator("#movePinRecalcOk").click();
    await expect(recalc).toBeHidden();
  }
}

test.describe("Universal Move Pin", () => {
  test("Edit Mode off cannot move any layer, and Edit stays limited to pins and btbt", async ({ page }) => {
    const { errors, captured } = await boot(page);
    const before = await page.evaluate(() => ({
      pins: canMovePin(DATA.pins[0]),
      btbt: canMovePin(btbtPins()[0]),
      stay: canMovePin(stayAwayPins()[0]),
      draft: canMovePin(draftPins()[0]),
      coe: false,
      editStay: canEditPin(stayAwayPins()[0]),
      editDraft: canEditPin(draftPins()[0]),
    }));
    expect(before).toEqual({ pins: false, btbt: false, stay: false, draft: false, coe: false, editStay: false, editDraft: false });
    await expect(page.locator("#list .move-pin-btn, #mapTip .move-pin-btn, #pinDetailsPanel .move-pin-btn")).toHaveCount(0);
    await ensureCoeLayerOn(page);
    await expect(page.locator("#coeLayer")).toBeVisible();
    const coeOff = await page.evaluate(() => canMovePin(coeParks()[0]) || canEditPin(coeParks()[0]));
    expect(coeOff).toBe(false);
    expect(captured.posts).toHaveLength(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("canMovePin identities and POST /pin payloads cover all 5 layers", async ({ page }) => {
    test.setTimeout(90000);
    const { errors, captured } = await boot(page);
    await enableEditMode(page);
    const ids = await page.evaluate(() => ({
      pins: pinMoveIdentity(DATA.pins[0]),
      btbt: pinMoveIdentity(btbtPins().find((p) => p.number === 90)),
      btbtLabel: pinMoveIdentity(btbtPins().find((p) => p.label === "BT-9" && p.number == null)),
      stay: pinMoveIdentity(stayAwayPins()[0]),
      draft: pinMoveIdentity(draftPins()[0]),
      coeFacility: pinMoveIdentity({ layer: "coe", facility_id: "FAC-7", lat: 35.1, lon: -96.4 }),
      can: {
        pins: canMovePin(DATA.pins[0]),
        btbt: canMovePin(btbtPins()[0]),
        stay: canMovePin(stayAwayPins()[0]),
        draft: canMovePin(draftPins()[0]),
      },
      editBlocked: {
        stay: canEditPin(stayAwayPins()[0]),
        draft: canEditPin(draftPins()[0]),
      },
    }));
    expect(ids.pins).toEqual({ collection: "pins", number: 1 });
    expect(ids.btbt).toEqual({ collection: "btbt_pins", number: 90 });
    expect(ids.btbtLabel).toEqual({ collection: "btbt_pins", number: "BT-9" });
    expect(ids.stay).toEqual({ collection: "stay_away", number: "SA1" });
    expect(ids.draft).toEqual({ collection: "draft_pins", number: "D1" });
    expect(ids.coeFacility).toEqual({ collection: "coe", number: "FAC-7" });
    expect(ids.can).toEqual({ pins: true, btbt: true, stay: true, draft: true });
    expect(ids.editBlocked).toEqual({ stay: false, draft: false });

    const pinCard = await openCard(page, '#list details.pin[data-pin="1"]');
    await expect(pinCard.locator(".move-pin-btn")).toBeVisible();
    await expect(pinCard.locator(".edit-pin-btn")).toBeVisible();
    let moved = await moveByClick(page, pinCard.locator(".move-pin-btn"), 33.2, -102.4);
    expect(captured.posts.at(-1).body).toMatchObject({ collection: "pins", number: 1, dry_run: false });
    expect(captured.posts.at(-1).body.lat).toBeCloseTo(moved.lat, 6);
    expect(captured.posts.at(-1).body.lon).toBeCloseTo(moved.lon, 6);
    await closeRecalcIfOpen(page);

    const btbt = await openCard(page, '#list details.pin[data-pin="90"]');
    await expect(btbt.locator(".move-pin-btn")).toBeVisible();
    moved = await moveByClick(page, btbt.locator(".move-pin-btn"), 29.8, -94.2);
    expect(captured.posts.at(-1).body.collection).toBe("btbt_pins");
    expect(captured.posts.at(-1).body.number).toBe(90);
    expect(captured.posts.at(-1).body.lat).toBeCloseTo(moved.lat, 6);
    expect(captured.posts.at(-1).body.lon).toBeCloseTo(moved.lon, 6);
    await closeRecalcIfOpen(page);

    await showStayAwayStatus(page);
    await page.locator("#q").fill("Steep Lot");
    await expect(page.locator('#list details.pin[data-stayaway="s0"]')).toHaveCount(0);
    await revealMapPin(page, "s0");
    await page.locator('.mpin[data-key="s0"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel .edit-pin-btn")).toHaveCount(0);
    await expect(page.locator("#pinDetailsPanel .move-pin-btn")).toBeVisible();
    moved = await moveByClick(page, page.locator("#pinDetailsPanel .move-pin-btn"), 40.1, -100.4);
    expect(captured.posts.at(-1).body).toMatchObject({ collection: "stay_away", number: "SA1", dry_run: false });
    expect(captured.posts.at(-1).body.lat).toBeCloseTo(moved.lat, 6);
    expect(captured.posts.at(-1).body.lon).toBeCloseTo(moved.lon, 6);
    const stayMem = await page.evaluate(() => {
      const p = DATA.stay_away.find((x) => x.id === "SA1");
      return { lat: p.lat, lon: p.lon, needs: p.needs_reverification };
    });
    expect(stayMem.needs).toBe(true);
    expect(stayMem.lat).toBeCloseTo(moved.lat, 6);
    expect(stayMem.lon).toBeCloseTo(moved.lon, 6);
    await closeRecalcIfOpen(page);
    await page.locator("#q").fill("");

    const draft = await openCard(page, '#list details.pin[data-draft="d0"]');
    await expect(draft.locator(".edit-pin-btn")).toHaveCount(0);
    await expect(draft.locator(".move-pin-btn")).toBeVisible();
    moved = await moveByClick(page, draft.locator(".move-pin-btn"), 44.4, -99.3);
    expect(captured.posts.at(-1).body).toMatchObject({ collection: "draft_pins", number: "D1", dry_run: false });
    const draftMem = await page.evaluate(() => {
      const p = DATA.draft_pins.find((x) => x.draft_id === "D1");
      return { lat: p.lat, lon: p.lon, needs: p.needs_reverification };
    });
    expect(draftMem.needs).toBe(true);
    expect(draftMem.lat).toBeCloseTo(moved.lat, 6);
    const draftXY = await pinMapXY(page, "d0");
    const expectedDraft = project(draftMem.lat, draftMem.lon);
    expect(draftXY.x).toBeCloseTo(expectedDraft[0], 3);
    expect(draftXY.y).toBeCloseTo(expectedDraft[1], 3);
    await closeRecalcIfOpen(page);

    await ensureCoeLayerOn(page);
    await expect(page.locator("#coeLayer")).toBeVisible();
    const coeCan = await page.evaluate(() => ({
      move: canMovePin(coeParks().find((p) => p.id === "COE-1")),
      edit: canEditPin(coeParks().find((p) => p.id === "COE-1")),
    }));
    expect(coeCan).toEqual({ move: true, edit: false });
    const coeId = await page.evaluate(() => pinMoveIdentity(coeParks().find((p) => p.id === "COE-1")));
    expect(coeId).toEqual({ collection: "coe", number: "COE-1" });
    const coePt = await mapPointFor(page, 31.4, -97.1);
    await page.mouse.click(coePt.x, coePt.y);
    const tip = page.locator("#pinDetailsPanel");
    await expect(tip).toBeVisible();
    await expect(tip.locator(".edit-pin-btn")).toHaveCount(0);
    await expect(tip.locator(".move-pin-btn")).toBeVisible();
    moved = await moveByClick(page, tip.locator(".move-pin-btn"), 38.9, -90.6);
    expect(captured.posts.at(-1).body).toMatchObject({ collection: "coe", number: "COE-1" });
    expect(Object.keys(captured.posts.at(-1).body.updates).sort()).toEqual(["lat", "lon"]);
    const coeMem = await page.evaluate(() => {
      const p = COE.parks.find((x) => x.id === "COE-1");
      return { lat: p.lat, lon: p.lon, needs: p.needs_reverification };
    });
    expect(coeMem.needs).toBe(true);
    expect(coeMem.lat).toBeCloseTo(moved.lat, 6);
    expect(coeMem.lon).toBeCloseTo(moved.lon, 6);
    await page.evaluate(() => { applyMapZoom(); drawCoeLayer(); });
    const painted = await page.evaluate(() => {
      const park = COE.parks.find((x) => x.id === "COE-1");
      const canvas = document.getElementById("coeLayer");
      const pt = coeCanvasPoint(park.lat, park.lon);
      const old = coeCanvasPoint(31.4, -97.1);
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const ctx = canvas.getContext("2d");
      const alphaAt = (point) => {
        let max = 0;
        for (let dy = -6; dy <= 2; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            max = Math.max(max, ctx.getImageData(Math.round((point.x + dx) * dpr), Math.round((point.y + dy) * dpr), 1, 1).data[3]);
          }
        }
        return max;
      };
      return { next: alphaAt(pt), previous: alphaAt(old) };
    });
    expect(painted.next).toBeGreaterThan(0);
    expect(painted.previous).toBe(0);

    expect(captured.posts).toHaveLength(5);
    expect(captured.posts.every((post) => post.method === "POST" && post.headers.authorization === "Bearer test-token")).toBe(true);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
