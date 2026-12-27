const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  assertTouchTargets,
  revealMapPin,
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
    location_type: extra.location_type,
    status: "confirmed",
    fit_verified: true,
    lat: extra.lat,
    lon: extra.lon,
    is_rv_park: true,
    source_channel: extra.source_channel,
  };
}

const DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: LEGEND,
    pins: [
      pin({ number: 1, place: "Family Camp", color: "Green", meaning: "Family", location_type: "friend", lat: 31.1, lon: -99.1 }),
      pin({ number: 2, place: "Friend Stop", color: "Orange", meaning: "Friends", location_type: "friend", lat: 32.2, lon: -98.2 }),
      pin({ number: 3, place: "Park Loop", color: "Pink", meaning: "National Park", location_type: "public_campground", lat: 33.3, lon: -97.3 }),
      pin({ number: 4, place: "Location Yard", color: "Blue", meaning: "Locations", location_type: "commercial_rv_park", lat: 34.4, lon: -96.4 }),
      pin({ number: 5, place: "Second Location", color: "Blue", meaning: "Locations", location_type: "commercial_rv_park", lat: 35.5, lon: -95.5 }),
    ],
    btbt_pins: [
      pin({ number: 90, place: "BTBT Pullout", color: "Purple", meaning: "BTBT", location_type: "overnight_parking", lat: 36.6, lon: -94.6 }),
    ],
    stay_away: [
      {
        id: "SA1",
        name: "Steep Lot",
        location: "Amarillo, TX",
        lat: 35.2,
        lon: -101.8,
        warning_reason: "Too sloped to level",
        source_channel: "Endless RVing",
      },
    ],
  },
  watched: {},
};

async function mockCategoryApi(page) {
  await mockApi(page);
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const url = route.request().url();
    const path = url.split("?")[0];
    if (path.endsWith("/unlock") || path.endsWith("/auth/login")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ token: "test-token", expires_at: Date.now() + 12 * 60 * 60 * 1000 }),
      });
    }
    if (path.endsWith("/data")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(DATA),
      });
    }
    if (path.endsWith("/preferences")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, preferences: {}, updated_at: "2026-12-25T16:00:00Z" }),
      });
    }
    if (url.includes("/admin/submissions")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ submissions: [], pending_count: 0 }),
      });
    }
    if (path.endsWith("/coe_parks") || path.endsWith("/coe")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ parks: [], plotted_count: 0, total_count: 0 }),
      });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found" }) });
  });
}

async function boot(page) {
  const errors = attachConsoleGuard(page);
  await mockCategoryApi(page);
  await unlock(page);
  await expect(page.locator("#catTrigger")).toBeVisible();
  return errors;
}

async function openCategory(page) {
  await page.locator("#catTrigger").click();
  await expect(page.locator("#catMenu")).toBeVisible();
  await expect(page.locator("#catTrigger")).toHaveAttribute("aria-expanded", "true");
}

async function closeSettingsIfOpen(page) {
  if (await page.locator("#settingsDrawer.open").isVisible()) {
    await page.locator("#setClose").click();
    await expect(page.locator("#settingsDrawer.open")).toHaveCount(0);
  }
}

async function setTheme(page, theme) {
  await openSettings(page);
  await page.locator("#setTheme").selectOption(theme);
  await closeSettingsIfOpen(page);
}

const LOCATION_VALUES = [
  "commercial_rv_park",
  "public_campground",
  "military_famcamp",
  "dispersed_public_land",
  "overnight_parking",
  "host_club_stop",
  "friend",
];

function catBox(page, value) {
  return page.locator(`#catOptions input[type=checkbox][value="${value}"]`);
}

async function onlyCategories(page, values) {
  if (!(await page.locator("#catMenu").isVisible())) await openCategory(page);
  await page.locator("#catClear").click();
  for (const value of values) await catBox(page, value).check();
}

async function expectCategoryChecks(page, checked) {
  for (const value of LOCATION_VALUES) {
    if (checked.includes(value)) await expect(catBox(page, value)).toBeChecked();
    else await expect(catBox(page, value)).not.toBeChecked();
  }
}

test.describe("Location Type multi-select dropdown", () => {
  test("closed trigger is a compact single line and summary updates with selections", async ({ page }) => {
    const errors = await boot(page);
    const trigger = page.locator("#catTrigger");
    await expect(trigger).toHaveAttribute("aria-haspopup", "listbox");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#catTriggerLabel")).toHaveText("Location Type: All");
    await expect(page.locator("#catMenu")).toBeHidden();

    const box = await trigger.boundingBox();
    expect(box).toBeTruthy();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeLessThanOrEqual(56);

    await onlyCategories(page, ["commercial_rv_park"]);
    await expect(page.locator("#catTriggerLabel")).toHaveText("Location Type: Commercial RV Park/Resort");
    await catBox(page, "overnight_parking").check();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Location Type: Commercial RV Park/Resort, Overnight Lot / Casino");
    await catBox(page, "friend").check();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Location Type: 3 selected");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("checkbox rows keep labels, live counts, and All/None reset", async ({ page }) => {
    const errors = await boot(page);
    await openCategory(page);
    const rows = page.locator("#catOptions .catdd-opt");
    await expect(rows).toHaveCount(7);
    await expect(rows.nth(0)).toContainText("Commercial RV Park/Resort");
    await expect(rows.nth(0).locator(".catdd-count")).toHaveText("(2)");
    await expect(rows.nth(1)).toContainText("Public Campground");
    await expect(rows.nth(1).locator(".catdd-count")).toHaveText("(1)");
    await expect(rows.nth(4)).toContainText("Overnight Lot / Casino");
    await expect(rows.nth(4).locator(".catdd-count")).toHaveText("(1)");
    await expect(rows.nth(6)).toContainText("Friend");
    await expect(rows.nth(6).locator(".catdd-count")).toHaveText("(2)");
    await expect(page.locator("#catAll")).toHaveText("All");
    await expect(page.locator("#catClear")).toHaveText("None");
    await expect(page.locator("#catOptions")).not.toContainText("Stay Away");
    await expectCategoryChecks(page, LOCATION_VALUES);

    await page.locator("#catClear").click();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Location Type: None");
    await expectCategoryChecks(page, []);
    await expect(page.locator("#count")).toHaveText("0 of 6 pins");
    await expect(page.locator("#list")).not.toContainText("Family Camp");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator('.mpin[data-key="s0"]')).toHaveCount(0);
    await expect(page.locator(".mpin")).toHaveCount(0);

    await catBox(page, "friend").check();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Location Type: Friend");
    await expect(page.locator("#count")).toHaveText("2 of 6 pins");
    await page.locator("#catAll").click();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Location Type: All");
    await expectCategoryChecks(page, LOCATION_VALUES);
    await expect(page.locator("#count")).toContainText("6 of 6 pins");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("selecting one, multiple, and all location types updates pins and counts", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#count")).toContainText("6 of 6 pins");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");

    await onlyCategories(page, ["commercial_rv_park"]);
    await expect(page.locator("#count")).toHaveText("2 of 6 pins");
    await expect(page.locator("#list")).toContainText("Location Yard");
    await expect(page.locator("#list")).toContainText("Second Location");
    await expect(page.locator("#list")).not.toContainText("Family Camp");

    await catBox(page, "overnight_parking").check();
    await expect(page.locator("#count")).toHaveText("3 of 6 pins");
    await expect(page.locator("#list")).toContainText("BTBT Pullout");
    await expect(page.locator("#list")).toContainText("Location Yard");

    await page.locator("#catAll").click();
    await expectCategoryChecks(page, LOCATION_VALUES);
    await expect(page.locator("#count")).toContainText("6 of 6 pins");
    await expect(page.locator("#list")).toContainText("Family Camp");
    await expect(page.locator("#list")).toContainText("Friend Stop");
    await expect(page.locator("#list")).toContainText("Park Loop");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Settings has no Stay Away checkbox", async ({ page }) => {
    const errors = await boot(page);
    await openSettings(page);
    await expect(page.locator("#setShowStayAway")).toHaveCount(0);
    await expect(page.locator('label[for="setShowStayAway"]')).toHaveCount(0);
    await expect(page.locator("#setShowDrafts")).toHaveCount(1);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Stay Away stays off the pin list and appears on the map when Status Stay Away is checked", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: Confirmed Fit");
    await expect(page.locator("#count")).toContainText("6 of 6 pins");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator('#list details.pin[data-stayaway="s0"]')).toHaveCount(0);
    await expect(page.locator("#list .sa-banner")).toHaveCount(0);
    await expect(page.locator('.mpin[data-key="s0"]')).toHaveCount(0);

    await page.locator("#statusTrigger").click();
    await expect(page.locator("#statusMenu")).toBeVisible();
    await expect(page.locator("#statusOptions")).toContainText("Stay Away");
    await expect(page.locator('#statusOptions input[type=checkbox][value="stay_away"]')).toHaveCount(1);
    await expect(page.locator('#statusOptions input[type=checkbox][value="stay_away"]')).not.toBeChecked();
    await page.locator('#statusOptions input[type=checkbox][value="stay_away"]').check();
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator('#list details.pin[data-stayaway="s0"]')).toHaveCount(0);
    await revealMapPin(page, "s0");
    await expect(page.locator('.mpin[data-key="s0"]')).toBeVisible();
    await expect(page.locator("#list a.dirlink, #list a.satlink, #list a.coe-call")).toHaveCount(0);
    await page.locator("#statusClear").click();
    await page.locator('#statusOptions input[type=checkbox][value="confirmed"]').check();
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator('.mpin[data-key="s0"]')).toHaveCount(0);
    await expect(page.locator("#list")).toContainText("Family Camp");
    await expect(page.locator('#mapLegend button[data-legend="StayAway"]')).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("menu stays open while toggling and closes on outside click, trigger, and Escape", async ({ page }) => {
    const errors = await boot(page);
    await onlyCategories(page, ["commercial_rv_park"]);
    await expect(page.locator("#catMenu")).toBeVisible();
    await catBox(page, "overnight_parking").check();
    await expect(page.locator("#catMenu")).toBeVisible();
    await catBox(page, "commercial_rv_park").uncheck();
    await expect(page.locator("#catMenu")).toBeVisible();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Location Type: Overnight Lot / Casino");

    await page.locator("#q").click();
    await expect(page.locator("#catMenu")).toBeHidden();
    await expect(page.locator("#catTrigger")).toHaveAttribute("aria-expanded", "false");

    await openCategory(page);
    await page.locator("#catTrigger").click();
    await expect(page.locator("#catMenu")).toBeHidden();

    await openCategory(page);
    await page.keyboard.press("Escape");
    await expect(page.locator("#catMenu")).toBeHidden();
    await expect(page.locator("#catTrigger")).toHaveAttribute("aria-expanded", "false");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

for (const theme of [
  { name: "Sunlight", value: "day" },
  { name: "Night", value: "night" },
]) {
  for (const viewport of [
    { name: "tablet", width: 1366, height: 1024 },
    { name: "iPhone", width: 390, height: 844 },
  ]) {
    test(`${theme.name} ${viewport.name}: Location Type dropdown stays usable with no overflow or console errors`, async ({ page }) => {
      const errors = attachConsoleGuard(page);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await mockCategoryApi(page);
      await unlock(page);
      await setTheme(page, theme.value);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme.value);
      await assertTouchTargets(page, ["#catTrigger"]);
      await openCategory(page);
      await expect(page.locator("#catMenu")).toBeVisible();
      const menuBox = await page.locator("#catMenu").boundingBox();
      expect(menuBox).toBeTruthy();
      expect(menuBox.x).toBeGreaterThanOrEqual(-1);
      expect(menuBox.y).toBeGreaterThanOrEqual(-1);
      expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(viewport.height + 1);
      await onlyCategories(page, ["commercial_rv_park"]);
      await expect(page.locator("#catMenu")).toBeVisible();
      await expect(page.locator("#count")).toHaveText("2 of 6 pins");
      await assertNoHorizontalOverflow(page);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
}
