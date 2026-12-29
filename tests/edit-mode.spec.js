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
  openPinsDrawer,
  revealMapPin,
  showStayAwayStatus,
  ensureCoeLayerOn,
} = require("./helpers");

const LEGEND = [
  { color: "Green", hex: "#2e7d32", meaning: "Family" },
  { color: "Orange", hex: "#ef6c00", meaning: "Friends" },
  { color: "Pink", hex: "#c2185b", meaning: "National Park" },
  { color: "Blue", hex: "#1565c0", meaning: "Locations" },
];

function pin(extra) {
  return {
    number: extra.number,
    place: extra.place,
    region: extra.region || "TX",
    color: extra.color,
    meaning: extra.meaning,
    person: extra.person || "",
    status: extra.status || "confirmed",
    fit_verified: extra.fit_verified !== false,
    lat: extra.lat,
    lon: extra.lon,
    notes: extra.notes || "",
    is_rv_park: extra.is_rv_park !== false,
    site_type: extra.site_type || "rv_park",
  };
}

const DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: LEGEND,
    pins: [
      pin({
        number: 1,
        place: "Test Park",
        color: "Blue",
        meaning: "Locations",
        lat: 31.0,
        lon: -99.0,
        notes: "Old notes",
      }),
      pin({
        number: 2,
        place: "Family Camp",
        color: "Green",
        meaning: "Family",
        person: "Sister",
        lat: 32.2,
        lon: -98.2,
      }),
    ],
    btbt_pins: [
      pin({
        number: 90,
        place: "BTBT Pullout",
        color: "Purple",
        meaning: "BTBT",
        lat: 36.6,
        lon: -94.6,
      }),
    ],
    stay_away: [
      {
        id: "SA1",
        name: "Steep Lot",
        location: "Amarillo, TX",
        lat: 35.2,
        lon: -101.8,
        warning_reason: "Too sloped to level",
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
      recreation_gov_url: "https://www.recreation.gov/camping/campgrounds/1",
      status: "open",
      status_label: "Open",
      status_updated_at: "2026-12-21T12:00:00Z",
      sites_45_plus: 4,
      sites_70_plus: 2,
    },
  ],
};

const PROJ = { k: 1347.4002408914419, tx: 510.41629749243685, ty: 381.5511605784516, n: 0.6028370046288244, C: 1.351221325417899, rho0: 1.3032624269880215, lon0: -96 };

function project(lat, lon) {
  const r = Math.PI / 180, rho = Math.sqrt(Math.max(0, PROJ.C - 2 * PROJ.n * Math.sin(lat * r))) / PROJ.n, th = PROJ.n * (lon - PROJ.lon0) * r;
  return [PROJ.k * rho * Math.sin(th) + PROJ.tx, -PROJ.k * (PROJ.rho0 - rho * Math.cos(th)) + PROJ.ty];
}

async function tapCoePark(page, park) {
  await closePinsDrawer(page);
  await page.evaluate((p) => {
    const w = PROJ.W / 8;
    const h = w * PROJ.H / PROJ.W;
    const [x, y] = project(p.lat, p.lon);
    setView({ x: x - w / 2, y: y - h / 2, w, h });
  }, park);
  await page.locator("#usmap").scrollIntoViewIfNeeded();
  const box = await page.locator("#usmap").boundingBox();
  const view = (await page.locator("#usmap").getAttribute("viewBox")).split(" ").map(Number);
  const [x, y] = project(park.lat, park.lon);
  const px = box.x + ((x - view[0]) / view[2]) * box.width;
  const py = box.y + ((y - view[1]) / view[3]) * box.height;
  await page.mouse.click(px, py);
}

async function mockEditApi(page, opts) {
  const fail = opts && opts.fail;
  const captured = { posts: [] };
  await mockApi(page, DATA, COE);
  await page.route("https://pinmap-service.eugene-elder.workers.dev/pin", async (route) => {
    const req = route.request();
    captured.posts.push({
      method: req.method(),
      headers: req.headers(),
      body: req.postDataJSON(),
    });
    if (fail) {
      return route.fulfill({
        status: fail,
        contentType: "application/json",
        body: JSON.stringify({ error: "save_failed" }),
      });
    }
    const body = req.postDataJSON();
    const updates = body.updates || {};
    const source = body.collection === "btbt_pins" ? DATA.pins.btbt_pins : DATA.pins.pins;
    const current = source.find((p) => p.number === body.number) || {};
    const updated = Object.assign({}, current, updates, {
      is_rv_park: updates.site_type === "rv_park",
      is_boondock: updates.site_type === "boondock",
      is_other: updates.site_type === "other",
      is_unknown: updates.site_type === "unknown",
    });
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        pin: updated,
        updated_at: "2026-12-21T18:30:00Z",
      }),
    });
  });
  return captured;
}

async function boot(page, opts) {
  const errors = attachConsoleGuard(page);
  const captured = await mockEditApi(page, opts);
  await unlock(page);
  await useOutlineMap(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.16");
  return { errors, captured };
}

async function enableEditMode(page) {
  await openSettings(page);
  await expect(page.locator("#setEditMode")).not.toBeChecked();
  await page.locator("#setEditMode").check();
  await expect(page.locator("#editModePill")).toHaveCount(0);
  await page.locator("#setClose").click();
  await expect(page.locator("#settingsDrawer.open")).toHaveCount(0);
}

async function openPinCard(page, number) {
  const card = page.locator(`#list details.pin[data-pin="${number}"]`);
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  await expect(card).toHaveJSProperty("open", true);
  return card;
}

async function setTheme(page, theme) {
  await openSettings(page);
  await page.locator("#setTheme").selectOption(theme);
  await page.locator("#setClose").click();
  await expect(page.locator("#settingsDrawer.open")).toHaveCount(0);
}

test.describe("Edit Mode", () => {
  test("hides Edit buttons when Edit Mode is OFF and shows them when ON", async ({ page }) => {
    const { errors } = await boot(page);
    await expect(page.locator("#setEditMode")).toHaveCount(1);
    await expect(page.locator("#editModePill")).toHaveCount(0);
    await expect(page.locator(".edit-pin-btn")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /add pin/i })).toHaveCount(0);

    const card = await openPinCard(page, 1);
    await expect(card.locator(".edit-pin-btn")).toHaveCount(0);
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel .edit-pin-btn")).toHaveCount(0);

    await enableEditMode(page);
    await expect(page.locator("#editModePill")).toHaveCount(0);
    const edited = await openPinCard(page, 1);
    await expect(edited.locator(".edit-pin-btn")).toBeVisible();
    if (await page.locator("#pinDetailsPanel").isVisible()) await page.locator("#pinDetailsClose").click();
    const btbt = await openPinCard(page, 90);
    await expect(btbt.locator(".edit-pin-btn")).toBeVisible();
    await showStayAwayStatus(page);
    await page.locator("#q").fill("Steep Lot");
    await expect(page.locator('#list details.pin[data-stayaway="s0"]')).toHaveCount(0);
    await revealMapPin(page, "s0");
    await page.locator('.mpin[data-key="s0"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel .edit-pin-btn")).toHaveCount(0);
    await page.locator("#pinDetailsClose").click();
    await page.locator("#q").fill("");

    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel .edit-pin-btn")).toBeVisible();
    await revealMapPin(page, "b90");
    await page.locator('.mpin[data-key="b90"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel .edit-pin-btn")).toBeVisible();
    await page.locator("#pinDetailsClose").click();
    await expect(page.locator("#list .edit-pin-btn")).toHaveCount(3);

    await openPinsDrawer(page);
    await ensureCoeLayerOn(page);
    await expect(page.locator("#coeLayer")).toBeVisible();
    await tapCoePark(page, COE.parks[0]);
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel .edit-pin-btn")).toHaveCount(0);

    await openSettings(page);
    await page.locator("#setEditMode").uncheck();
    await page.locator("#setClose").click();
    await expect(page.locator("#editModePill")).toHaveCount(0);
    await expect(page.locator("#setEditMode")).not.toBeChecked();
    // The closed drawer keeps its old cards until it opens again (v2026.12.29.16+).
    await openPinsDrawer(page);
    await expect(page.locator(".edit-pin-btn")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("opens Edit Pin prefilled, saves the exact POST /pin payload, and updates the live UI", async ({ page }) => {
    const { errors, captured } = await boot(page);
    await enableEditMode(page);
    const card = await openPinCard(page, 1);
    await card.locator(".edit-pin-btn").click();
    await expect(page.locator("#editPinModal")).toBeVisible();
    await expect(page.locator("#editPinTitle")).toHaveText("Edit Pin 1");
    await expect(page.locator("#editPlace")).toHaveValue("Test Park");
    await expect(page.locator("#editRegion")).toHaveValue("TX");
    await expect(page.locator("#editMovePin")).toBeVisible();
    const moveBox = await page.locator("#editMovePin").boundingBox();
    const placeBox = await page.locator("#editPlace").boundingBox();
    expect(moveBox.y).toBeLessThan(placeBox.y);
    await expect(page.locator("#editCategory")).toHaveCount(0);
    await expect(page.locator("#editStatus")).toHaveCount(0);
    await expect(page.locator("#editFitVerified")).toHaveCount(0);
    await expect(page.locator('label[for="editPerson"]')).toHaveText("Friend / Family Name");
    await expect(page.locator("#editPerson")).toHaveValue("");
    await expect(page.locator("#editSiteType")).toHaveValue("rv_park");
    await expect(page.locator("#editSiteType option[value='unknown']")).toHaveCount(0);
    await expect(page.locator("#editLocationType")).toHaveValue("commercial_rv_park");
    await expect(page.locator("#editLocationType option[value='host_club_stop']")).toHaveText("Member Stay");
    await page.locator("#editSiteTypeInfo").click();
    await expect(page.locator("#editSiteTypeInfoPop")).toContainText("RV Park: Commercial or public RV park/campground with designated RV sites.");
    await expect(page.locator("#editSiteTypeInfoPop")).toContainText("Boondock: Dispersed/dry camping on public land or open lot with no hookups.");
    await expect(page.locator("#editSiteTypeInfoPop")).toContainText("Other: Known overnight stop that is neither an RV park nor boondocking");
    await expect(page.locator("#editNotes")).toHaveValue("Old notes");

    await page.locator("#editPlace").fill("Updated Family Stop");
    await page.locator("#editRegion").fill("OK");
    await page.locator("#editLocationType").selectOption("friend");
    await page.locator("#editPerson").fill("Sister");
    await page.locator("#editNotes").fill("Saved from Edit Mode");
    await page.locator("#editPinSave").click();

    await expect(page.locator("#editPinModal")).toBeHidden();
    await expect(page.locator("#editToast")).toHaveText("Saved to live database");
    expect(captured.posts).toHaveLength(1);
    expect(captured.posts[0].method).toBe("POST");
    expect(captured.posts[0].headers.authorization).toBe("Bearer test-token");
    expect(captured.posts[0].headers["content-type"]).toContain("application/json");
    expect(captured.posts[0].body).toEqual({
      collection: "pins",
      number: 1,
      updates: {
        place: "Updated Family Stop",
        region: "OK",
        person: "Sister",
        color: "Orange",
        meaning: "Friends",
        site_type: "rv_park",
        notes: "Saved from Edit Mode",
        location_type: "friend",
        visibility: "public",
        phone: "",
        hookups: null,
        driveway_level: "",
        overhead_clearance: "",
        overhead_clearance_note: "",
        gate_code: "",
      },
    });

    await expect(page.locator('#list details.pin[data-pin="1"] .htitle')).toHaveText("Updated Family Stop");
    await expect(page.locator('#list details.pin[data-pin="1"] .meaning')).toHaveText("Friend");
    await expect(page.locator("#updated")).toContainText("Last updated:");
    await page.locator("#catTrigger").click();
    await expect(page.locator("#catOptions .catdd-opt").filter({ hasText: "Friend" }).locator(".catdd-count")).toHaveText("(2)");
    await expect(page.locator("#catOptions .catdd-opt").filter({ hasText: "Commercial RV Park/Resort" }).locator(".catdd-count")).toHaveText("(1)");
    await page.locator("#catTrigger").click();

    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel .tt")).toHaveText("Updated Family Stop");
    await expect(page.locator("#count")).toContainText("3 of 3 pins");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("keeps unsaved form values and shows an inline error when POST /pin fails", async ({ page }) => {
    const { errors, captured } = await boot(page, { fail: 500 });
    await enableEditMode(page);
    const card = await openPinCard(page, 1);
    await card.locator(".edit-pin-btn").click();
    await page.locator("#editPlace").fill("Unsaved Place");
    await page.locator("#editNotes").fill("Do not lose this");
    await page.locator("#editPinSave").click();
    await expect(page.locator("#editPinModal")).toBeVisible();
    await expect(page.locator("#editPinError")).toBeVisible();
    await expect(page.locator("#editPinError")).toContainText("Your edits were not saved.");
    await expect(page.locator("#editPlace")).toHaveValue("Unsaved Place");
    await expect(page.locator("#editNotes")).toHaveValue("Do not lose this");
    await expect(page.locator("#editPinSave")).toHaveText("Save Changes");
    await expect(page.locator("#editPinSave")).toBeEnabled();
    await expect(page.locator('#list details.pin[data-pin="1"] .htitle')).toHaveText("Test Park");
    expect(captured.posts).toHaveLength(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("#editPinModal")).toBeHidden();
    expect(errors.filter((e) => !/status of 500/.test(e)), errors.join("\n")).toEqual([]);
  });

  test("stays OFF after reload and Cancel / Escape close without saving", async ({ page }) => {
    const { errors, captured } = await boot(page);
    await enableEditMode(page);
    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await expect(page.locator("#editModePill")).toHaveCount(0);
    await openSettings(page);
    await expect(page.locator("#setEditMode")).not.toBeChecked();
    await page.locator("#setClose").click();
    await expect(page.locator(".edit-pin-btn")).toHaveCount(0);

    await enableEditMode(page);
    await openPinsDrawer(page);
    const card = await openPinCard(page, 1);
    await card.locator(".edit-pin-btn").click();
    await page.locator("#editPlace").fill("Should Not Save");
    await page.locator("#editPinCancel").click();
    await expect(page.locator("#editPinModal")).toBeHidden();
    await expect(page.locator('#list details.pin[data-pin="1"] .htitle')).toHaveText("Test Park");
    expect(captured.posts).toHaveLength(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  for (const viewport of [
    { name: "Tablet", width: 1366, height: 1024 },
    { name: "iPhone", width: 390, height: 844 },
  ]) {
    for (const theme of ["day", "night"]) {
      test(`${viewport.name} ${theme === "day" ? "Sunlight" : "Night"} Edit Pin modal has no overflow or console errors`, async ({ page }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        const { errors } = await boot(page);
        await setTheme(page, theme);
        await enableEditMode(page);
        const card = await openPinCard(page, 1);
        await card.locator(".edit-pin-btn").click();
        await expect(page.locator("#editPinModal")).toBeVisible();
        await expect(page.locator("#editPinSave")).toBeVisible();
        await expect(page.locator("#editPinCancel")).toBeVisible();
        await assertTouchTargets(page, ["#editPinSave", "#editPinCancel", "#editPlace", "#editMovePin"]);
        await assertNoHorizontalOverflow(page);
        expect(errors, errors.join("\n")).toEqual([]);
      });
    }
  }
});
