const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  useOutlineMap,
  closePinsDrawer,
  openPinsDrawer,
  revealMapPin,
  ensureCoeLayerOn,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const DATA = {
  pins: {
    updated_at: "2026-12-23T12:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Purple", hex: "#6d28d9", meaning: "BTBT" },
    ],
    pins: [
      {
        number: 1,
        place: "Dock Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        phone: "(435) 680-3101",
        notes: "Wide pull-through with a tight exit.",
        snapshot_url: "/tests/fixtures/turning-snapshot.png",
        last_verified_at: "2026-12-21T15:00:00Z",
        verification_rules_version: "v2",
        bridges: {
          status: "flagged",
          summary: "US-190 bridge, 2.1 mi east: weight-posted (35t op)",
          min_clearance_in: 180,
          min_operating_tons: 35,
          min_clearance_threshold_in: 162,
          checked_count: 4,
        },
        access_geometry: {
          status: "pass",
          summary: "Pad and turn-in fit a 72 ft rig.",
          snapshot_url: "/tests/fixtures/turning-snapshot.png",
          entrance_lat: 31.0,
          entrance_lon: -99.0,
        },
      },
      {
        number: 2,
        place: "Second Dock Park",
        region: "OK",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 38.6,
        lon: -90.2,
        is_rv_park: true,
      },
    ],
    btbt_pins: [
      {
        number: 90,
        place: "BTBT Dock Pullout",
        color: "Purple",
        meaning: "BTBT",
        status: "confirmed",
        fit_verified: true,
        lat: 36.6,
        lon: -94.6,
        phone: "(918) 555-0190",
      },
    ],
    stay_away: [
      {
        id: "SA1",
        name: "Steep Dock Lot",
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
        name: "Draft Dock Stop",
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
      name: "Dock COE Park",
      state: "TX",
      lake_or_project: "Test Lake",
      lat: 31.4,
      lon: -97.1,
      phone: "(512) 555-0140",
      status: "open",
      status_label: "Open",
      sites_45_plus: 4,
      sites_70_plus: 1,
    },
  ],
};

const PROJ = { k: 1347.4002408914419, tx: 510.41629749243685, ty: 381.5511605784516, n: 0.6028370046288244, C: 1.351221325417899, rho0: 1.3032624269880215, lon0: -96 };

function project(lat, lon) {
  const r = Math.PI / 180, rho = Math.sqrt(Math.max(0, PROJ.C - 2 * PROJ.n * Math.sin(lat * r))) / PROJ.n, th = PROJ.n * (lon - PROJ.lon0) * r;
  return [PROJ.k * rho * Math.sin(th) + PROJ.tx, -PROJ.k * (PROJ.rho0 - rho * Math.cos(th)) + PROJ.ty];
}

async function boot(page, opts = {}) {
  const errors = attachConsoleGuard(page);
  if (opts.viewport) await page.setViewportSize(opts.viewport);
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await mockApi(page, DATA, COE);
  await unlock(page);
  await useOutlineMap(page);
  await closePinsDrawer(page);
  if (opts.gcw != null) {
    await openSettings(page);
    await page.locator("#setRigGcw").fill(String(opts.gcw));
    await page.locator("#setRigGcw").blur();
    await page.locator("#setClose").click();
    await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
  }
  return errors;
}

async function pinCenter(page, key) {
  await revealMapPin(page, key);
  const marker = page.locator(`.mpin[data-key="${key}"]`);
  await marker.scrollIntoViewIfNeeded();
  const box = await marker.boundingBox();
  if (!box) throw new Error("Missing pin " + key);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function tapCoe(page) {
  await ensureCoeLayerOn(page);
  await expect(page.locator("#coeLayer")).toBeVisible();
  await page.locator("#usmap").scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const svg = document.getElementById("usmap");
    const r = svg.getBoundingClientRect();
    const lat = 31.4, lon = -97.1;
    const rad = Math.PI / 180;
    const rho = Math.sqrt(Math.max(0, 1.351221325417899 - 2 * 0.6028370046288244 * Math.sin(lat * rad))) / 0.6028370046288244;
    const th = 0.6028370046288244 * (lon - (-96)) * rad;
    const x = 1347.4002408914419 * rho * Math.sin(th) + 510.41629749243685;
    const y = -1347.4002408914419 * (1.3032624269880215 - rho) + 381.5511605784516;
    const view = svg.getAttribute("viewBox").split(" ").map(Number);
    const px = r.left + ((x - view[0]) / view[2]) * r.width;
    const py = r.top + ((y - view[1]) / view[3]) * r.height;
    const target = document.elementFromPoint(px, py) || svg;
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: px, clientY: py, view: window }));
  });
}

test.describe("Desktop dockable pin details", () => {
  test("defaults to Bottom dock, switches Float Left Right Bottom, and persists dock plus float position", async ({ page }) => {
    const errors = await boot(page, { viewport: { width: 1366, height: 1024 } });
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute("data-dock", "bottom");
    await expect(panel.locator("#pinDetailsDrag")).toHaveCount(0);
    await expect(panel.locator("#pinDetailsHead")).toBeVisible();
    await expect(panel.locator("#pinDetailsHead")).not.toContainText("⋮⋮");
    await expect(panel.getByRole("button", { name: "Float" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Left" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Right" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Bottom" })).toBeVisible();
    await expect(panel.locator("#pinDetailsClose")).toBeVisible();

    const cols = await panel.locator(".pin-details-cols").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    expect(cols).toBeGreaterThanOrEqual(2);
    await expect(panel.locator('.pin-details-access .pin-sec-h')).toContainText("Rig Fit");
    await expect(panel.locator('.pin-details-approach .pin-sec-h')).toContainText("Approach Routes");
    await expect(panel.locator('.pin-details-park .pin-sec-h')).toContainText("Park Info");
    await expect(panel.locator(".pin-details-sat > h3")).toHaveText("Satellite View");
    await expect(panel.getByRole("tab", { name: "Approach" })).toBeVisible();
    await expect(panel.getByRole("tab", { name: "Park Map" })).toBeVisible();

    await panel.getByRole("button", { name: "Left" }).click();
    await expect(panel).toHaveAttribute("data-dock", "left");
    await panel.getByRole("button", { name: "Right" }).click();
    await expect(panel).toHaveAttribute("data-dock", "right");
    await panel.getByRole("button", { name: "Float" }).click();
    await expect(panel).toHaveAttribute("data-dock", "float");

    const handle = panel.locator("#pinDetailsHead");
    const before = await panel.boundingBox();
    const grip = await handle.boundingBox();
    await page.mouse.move(grip.x + 10, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + 90, grip.y + grip.height / 2 + 40, { steps: 8 });
    await page.mouse.up();
    const after = await panel.boundingBox();
    expect(Math.abs(after.x - before.x) + Math.abs(after.y - before.y)).toBeGreaterThan(20);

    const saved = await page.evaluate(() => ({
      dock: localStorage.getItem("pinmapDetailsDock"),
      pos: JSON.parse(localStorage.getItem("pinmapDetailsFloat") || "null"),
    }));
    expect(saved.dock).toBe("float");
    expect(saved.pos).toBeTruthy();
    expect(saved.pos.left).toBeGreaterThan(0);
    expect(saved.pos.width).toBeGreaterThan(0);
    expect(saved.pos.height).toBeGreaterThan(0);

    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    await expect(page.locator("#pinDetailsPanel")).toHaveAttribute("data-dock", "float");
    const restored = await page.locator("#pinDetailsPanel").boundingBox();
    expect(Math.abs(restored.x - after.x)).toBeLessThan(12);
    expect(Math.abs(restored.y - after.y)).toBeLessThan(12);

    await page.locator('#pinDetailsPanel').getByRole("button", { name: "Bottom" }).click();
    await expect(page.locator("#pinDetailsPanel")).toHaveAttribute("data-dock", "bottom");
    expect(await page.evaluate(() => localStorage.getItem("pinmapDetailsDock"))).toBe("bottom");
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("phone layout opens a full-width bottom sheet with compact dock glyphs", async ({ page }) => {
    const errors = await boot(page, { viewport: { width: 390, height: 844 } });
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Dock Park");
    await expect(panel).toHaveAttribute("data-dock", "bottom");
    await expect(panel.locator("#pinDetailsSheetHandle")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Float" })).toBeVisible();
    await expect(panel.locator(".pin-details-docks .dock-glyph").first()).toBeVisible();
    await expect(panel.locator(".pin-details-docks .dock-label").first()).toBeHidden();
    const box = await panel.boundingBox();
    expect(box.width).toBeGreaterThan(360);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("hovering a pin does not open a popup, click opens details, and mouseleave keeps it open", async ({ page }) => {
    const errors = await boot(page);
    const center = await pinCenter(page, "m1");
    await page.mouse.move(center.x, center.y);
    await page.waitForTimeout(400);
    await expect(page.locator("#mapTip")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();

    await page.mouse.click(center.x, center.y);
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel")).toContainText("Dock Park");
    await expect(page.locator("#pinDetailsPanel .pin-details-fit")).not.toContainText("null");
    await page.mouse.move(12, 12);
    await page.waitForTimeout(350);
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();

    const second = await pinCenter(page, "m2");
    await page.mouse.click(second.x, second.y);
    await expect(page.locator("#pinDetailsPanel")).toContainText("Second Dock Park");
    await page.locator("#usmap").click({ position: { x: 220, y: 180 } });
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.locator("#pinDetailsClose").click();
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();

    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("warning chips sit under the park name, start open when warnings exist, expand inline, and support dismiss and undo", async ({ page }) => {
    const errors = await boot(page, { gcw: 75000 });
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    await expect(page.locator("#rigAlert")).toBeHidden();
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);

    const title = panel.locator(".pin-details-title");
    const chips = panel.locator(".pin-warn-chips");
    await expect(chips).toBeVisible();
    const titleBox = await title.boundingBox();
    const chipBox = await chips.boundingBox();
    expect(chipBox.y).toBeGreaterThan(titleBox.y);
    await expect(panel.locator(".pin-warn-toggle")).toHaveAttribute("aria-expanded", "true");
    await expect(panel.locator(".pin-warn-expand").first()).toBeVisible();
    await expect(chips.locator(".pin-warn-chip").first()).toHaveAttribute("aria-pressed", "true");
    await expect(panel.locator(".pin-warn-expands")).toContainText("OVER BRIDGE WEIGHT");
    await expect(panel.locator(".warn-ok").first()).toHaveText("Dismiss warning");
    await panel.locator(".warn-ok").first().click();
    await expect(panel.locator(".pin-warn-chip").first()).toBeVisible();
    if ((await panel.locator(".pin-warn-toggle").getAttribute("aria-expanded")) !== "true") {
      await panel.locator(".pin-warn-toggle").click();
    }
    await expect(panel).toContainText("Reviewed by you");
    await panel.locator(".warn-undo").click();
    await expect(panel.locator(".pin-warn-chip").first()).toBeVisible();
    if ((await panel.locator(".pin-warn-toggle").getAttribute("aria-expanded")) !== "true") {
      await panel.locator(".pin-warn-toggle").click();
    }
    await expect(panel.locator(".pin-warn-expands")).toContainText("OVER BRIDGE WEIGHT");

    await panel.locator(".pin-warn-toggle").click();
    await expect(panel.locator(".pin-warn-expand")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("in-map popup overlay is gone and all 5 layers keep Call, Directions, Edit, and Move Pin", async ({ page }) => {
    const errors = await boot(page);
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    await expect(page.locator("#mapTip")).toBeHidden();
    const overlay = await page.evaluate(() => {
      const park = document.getElementById("parkMapPanel");
      const details = document.getElementById("pinDetailsPanel");
      const mapPanel = document.getElementById("mapPanel");
      return {
        inDetails: !!(park && details && details.contains(park)),
        inMapPanel: !!(park && mapPanel && mapPanel.contains(park) && !details.contains(park)),
      };
    });
    expect(overlay.inDetails).toBeTruthy();
    expect(overlay.inMapPanel).toBeFalsy();
    await expect(panel.locator("a.coe-call")).toHaveAttribute("href", "tel:4356803101");
    await expect(panel.locator("a.dirlink").first()).toContainText("Directions");
    await expect(panel.locator(".edit-pin-btn")).toHaveCount(0);
    await expect(page.locator("#satTabLive")).toHaveAttribute("aria-selected", "true");
    await page.locator("#satTabLive").click();
    await expect(page.locator("#parkLeaflet")).toBeVisible();

    await openSettings(page);
    await page.locator("#setEditMode").check();
    await page.locator("#setClose").click();
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    await expect(panel.locator(".edit-pin-btn")).toBeVisible();
    await expect(panel.locator(".move-pin-btn")).toBeVisible();
    await panel.locator(".move-pin-btn").click();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeVisible();
    await expect(page.locator("#movePinCancel")).toBeVisible();
    await page.locator("#movePinCancel").click();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinSave")).toBeHidden();

    await revealMapPin(page, "b90");
    await page.locator('.mpin[data-key="b90"]').click();
    await expect(panel).toContainText("BTBT Dock Pullout");
    await expect(panel.locator("a.coe-call")).toHaveAttribute("href", "tel:9185550190");
    await expect(panel.locator(".move-pin-btn")).toBeVisible();

    await page.locator("#pinDetailsClose").click();
    await expect(panel).toBeHidden();
    await revealMapPin(page, "d0");
    await page.locator('.mpin[data-key="d0"]').click();
    await expect(panel).toContainText("Draft Dock Stop");
    await expect(panel.locator("a.coe-call")).toHaveAttribute("href", "tel:4055550177");
    await expect(panel.locator(".edit-pin-btn")).toHaveCount(0);
    await expect(panel.locator(".move-pin-btn")).toBeVisible();

    await openPinsDrawer(page);
    await page.locator("#q").fill("Steep Dock Lot");
    await closePinsDrawer(page);
    await page.locator("#pinDetailsClose").click();
    await expect(panel).toBeHidden();
    await revealMapPin(page, "s0");
    await page.locator(".mpin.mstay").dispatchEvent("click");
    await expect(panel).toContainText("Steep Dock Lot");
    await expect(panel.locator(".pin-details-primary-actions a.coe-call")).toHaveAttribute("href", "tel:8065550142");
    await expect(panel.locator(".sa-banner a.coe-call, .sa-banner a.dirlink")).toHaveCount(0);
    await expect(panel.locator(".pin-details-primary-actions a.dirlink").first()).toContainText("Directions");
    await expect(panel.locator(".pin-details-primary-actions a.satlink")).toContainText("Satellite");
    await expect(panel.locator(".move-pin-btn")).toBeVisible();
    await openPinsDrawer(page);
    await page.locator("#q").fill("");
    await closePinsDrawer(page);

    await openPinsDrawer(page);
    await page.locator("#pinDetailsClose").click();
    await expect(panel).toBeHidden();
    await openPinsDrawer(page);
    await tapCoe(page);
    await closePinsDrawer(page);
    await expect(panel).toContainText("Dock COE Park");
    await expect(panel.locator("a.coe-call")).toHaveAttribute("href", "tel:5125550140");
    await expect(panel.locator(".edit-pin-btn")).toHaveCount(0);
    await expect(panel.locator(".move-pin-btn")).toBeVisible();
    await expect(page.locator("#parkMapPanel")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
