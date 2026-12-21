const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  assertTouchTargets,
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
    status: "confirmed",
    fit_verified: true,
    lat: extra.lat,
    lon: extra.lon,
    is_rv_park: true,
  };
}

const DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: LEGEND,
    pins: [
      pin({ number: 1, place: "Family Camp", color: "Green", meaning: "Family", lat: 31.1, lon: -99.1 }),
      pin({ number: 2, place: "Friend Stop", color: "Orange", meaning: "Friends", lat: 32.2, lon: -98.2 }),
      pin({ number: 3, place: "Park Loop", color: "Pink", meaning: "National Park", lat: 33.3, lon: -97.3 }),
      pin({ number: 4, place: "Location Yard", color: "Blue", meaning: "Locations", lat: 34.4, lon: -96.4 }),
      pin({ number: 5, place: "Second Location", color: "Blue", meaning: "Locations", lat: 35.5, lon: -95.5 }),
    ],
    btbt_pins: [
      pin({ number: 90, place: "BTBT Pullout", color: "Purple", meaning: "BTBT", lat: 36.6, lon: -94.6 }),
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

async function mockCategoryApi(page) {
  await mockApi(page);
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/unlock")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ token: "test-token", expires_at: Date.now() + 12 * 60 * 60 * 1000 }),
      });
    }
    if (url.endsWith("/data")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(DATA),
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

const CATEGORY_VALUES = ["Green", "Orange", "Pink", "Blue", "Purple", "StayAway"];

function catBox(page, value) {
  return page.locator(`#catOptions input[type=checkbox][value="${value}"]`);
}

async function onlyCategories(page, values) {
  if (!(await page.locator("#catMenu").isVisible())) await openCategory(page);
  await page.locator("#catClear").click();
  for (const value of values) await catBox(page, value).check();
}

async function expectCategoryChecks(page, checked) {
  for (const value of CATEGORY_VALUES) {
    if (checked.includes(value)) await expect(catBox(page, value)).toBeChecked();
    else await expect(catBox(page, value)).not.toBeChecked();
  }
}

test.describe("Category multi-select dropdown", () => {
  test("closed trigger is a compact single line and summary updates with selections", async ({ page }) => {
    const errors = await boot(page);
    const trigger = page.locator("#catTrigger");
    await expect(trigger).toHaveAttribute("aria-haspopup", "listbox");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#catTriggerLabel")).toHaveText("Category: All");
    await expect(page.locator("#catMenu")).toBeHidden();

    const box = await trigger.boundingBox();
    expect(box).toBeTruthy();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeLessThanOrEqual(56);

    await onlyCategories(page, ["Blue"]);
    await expect(page.locator("#catTriggerLabel")).toHaveText("Category: Locations");
    await catBox(page, "Purple").check();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Category: Locations, BTBT");
    await catBox(page, "Green").check();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Category: 3 selected");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("checkbox rows keep labels, indicators, live counts, and All/Clear reset", async ({ page }) => {
    const errors = await boot(page);
    await openCategory(page);
    const rows = page.locator("#catOptions .catdd-opt");
    await expect(rows).toHaveCount(6);
    await expect(rows.nth(0)).toContainText("Family");
    await expect(rows.nth(0).locator(".catdd-count")).toHaveText("(1)");
    await expect(rows.nth(0).locator(".dot")).toBeVisible();
    await expect(rows.nth(3)).toContainText("Locations");
    await expect(rows.nth(3).locator(".catdd-count")).toHaveText("(2)");
    await expect(rows.nth(4)).toContainText("BTBT");
    await expect(rows.nth(4).locator(".catdd-count")).toHaveText("(1)");
    await expect(rows.nth(5)).toContainText("Stay Away");
    await expect(rows.nth(5).locator(".catdd-count")).toHaveText("(1)");
    await expect(rows.nth(5).locator(".sakey")).toBeVisible();
    await expect(page.locator("#catAll")).toHaveText("All");
    await expect(page.locator("#catClear")).toHaveText("Clear");
    await expectCategoryChecks(page, CATEGORY_VALUES);

    await page.locator("#catClear").click();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Category: None");
    await expectCategoryChecks(page, []);
    await expect(page.locator("#count")).toHaveText("0 of 6 pins");
    await expect(page.locator("#list")).not.toContainText("Family Camp");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator("#pinLayer .mpin")).toHaveCount(0);

    await catBox(page, "Green").check();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Category: Family");
    await expect(page.locator("#count")).toHaveText("1 of 6 pins");
    await page.locator("#catAll").click();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Category: All");
    await expectCategoryChecks(page, CATEGORY_VALUES);
    await expect(page.locator("#count")).toHaveText("6 of 6 pins");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("selecting one, multiple, and all categories updates pins and counts", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#count")).toHaveText("6 of 6 pins");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");

    await onlyCategories(page, ["Blue"]);
    await expect(page.locator("#count")).toHaveText("2 of 6 pins");
    await expect(page.locator("#list")).toContainText("Location Yard");
    await expect(page.locator("#list")).toContainText("Second Location");
    await expect(page.locator("#list")).not.toContainText("Family Camp");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");

    await catBox(page, "Purple").check();
    await expect(page.locator("#count")).toHaveText("3 of 6 pins");
    await expect(page.locator("#list")).toContainText("BTBT Pullout");
    await expect(page.locator("#list")).toContainText("Location Yard");

    await catBox(page, "StayAway").check();
    await expect(page.locator("#count")).toHaveText("3 of 6 pins");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");

    await page.locator("#catAll").click();
    await expectCategoryChecks(page, CATEGORY_VALUES);
    await expect(page.locator("#count")).toHaveText("6 of 6 pins");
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

  test("Stay Away stays hidden on the whole-US map until zoomed in, unless selected alone or searched", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#catTriggerLabel")).toHaveText("Category: All");
    await expect(page.locator("#count")).toHaveText("6 of 6 pins");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator('#pinLayer .mpin[data-key="s0"]')).toHaveCount(0);

    await onlyCategories(page, ["Blue", "StayAway"]);
    await expect(page.locator("#count")).toHaveText("2 of 6 pins");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator('#pinLayer .mpin[data-key="s0"]')).toHaveCount(0);

    await page.locator("#catAll").click();
    await page.locator("#catTrigger").click();
    await expect(page.locator("#catMenu")).toBeHidden();

    await page.locator("#zoomIn").click();
    await page.locator("#zoomIn").click();
    await expect(page.locator('#pinLayer .mpin[data-key="s0"]')).toHaveCount(0);
    await page.locator("#zoomIn").click();
    await expect(page.locator("#count")).toContainText("6 of 6 pins");
    await expect(page.locator("#count")).toContainText("1 stay away");
    await expect(page.locator("#list")).toContainText("Steep Lot");
    await expect(page.locator('#pinLayer .mpin[data-key="s0"]')).toBeVisible();

    await page.locator("#zoomReset").click();
    await expect(page.locator("#count")).toHaveText("6 of 6 pins");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator('#pinLayer .mpin[data-key="s0"]')).toHaveCount(0);

    await onlyCategories(page, ["StayAway"]);
    await expect(page.locator("#catTriggerLabel")).toHaveText("Category: Stay Away");
    await expect(page.locator("#count")).toContainText("1 stay away");
    await expect(page.locator("#list")).toContainText("Steep Lot");
    await expect(page.locator('#pinLayer .mpin[data-key="s0"]')).toBeVisible();

    await page.locator("#catAll").click();
    await page.locator("#catTrigger").click();
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator('#pinLayer .mpin[data-key="s0"]')).toHaveCount(0);

    await page.locator("#q").fill("Steep Lot");
    await expect(page.locator("#count")).toContainText("1 stay away");
    await expect(page.locator("#list")).toContainText("Steep Lot");
    await expect(page.locator('#pinLayer .mpin[data-key="s0"]')).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("menu stays open while toggling and closes on outside click, trigger, and Escape", async ({ page }) => {
    const errors = await boot(page);
    await onlyCategories(page, ["Blue"]);
    await expect(page.locator("#catMenu")).toBeVisible();
    await catBox(page, "Purple").check();
    await expect(page.locator("#catMenu")).toBeVisible();
    await catBox(page, "Blue").uncheck();
    await expect(page.locator("#catMenu")).toBeVisible();
    await expect(page.locator("#catTriggerLabel")).toHaveText("Category: BTBT");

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
    test(`${theme.name} ${viewport.name}: Category dropdown stays usable with no overflow or console errors`, async ({ page }) => {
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
      await onlyCategories(page, ["Blue"]);
      await expect(page.locator("#catMenu")).toBeVisible();
      await expect(page.locator("#count")).toHaveText("2 of 6 pins");
      await assertNoHorizontalOverflow(page);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
}
