const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  closePinsDrawer,
  openPinsDrawer,
  openMapFilters,
  unclusterMapPins,
  revealMapPin,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-29T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "BTBT Pullout",
        region: "TX",
        color: "Purple",
        meaning: "BTBT",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        hdt_videos: [{ id: "btbtvid0001", title: "BTBT pullout", url: "https://www.youtube.com/watch?v=btbtvid0001", channel: "Big Truck Big Travels" }],
      },
      {
        number: 2,
        place: "Endless Stop",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.2,
        lon: -98.8,
        hdt_videos: [{ id: "endlessvid1", title: "Endless overnight", url: "https://www.youtube.com/watch?v=endlessvid1", channel: "Endless RVing" }],
      },
      {
        number: 3,
        place: "Switch Pad",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.4,
        lon: -98.6,
        hdt_videos: [{ id: "switchvid01", title: "Switch overnight", url: "https://www.youtube.com/watch?v=switchvid01", channel: "Switch It Up" }],
      },
    ],
  },
  watched: {},
};

const CHANNELS = ["Big Truck Big Travels", "Endless RVing", "Switch It Up"];

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize(viewport || { width: 1366, height: 1024 });
  await mockApi(page, DATA);
  await unlock(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.10");
  return errors;
}

async function openSourceMenu(page) {
  await openPinsDrawer(page);
  await expect(page.locator("#filtersPanel")).toBeVisible();
  if ((await page.locator("#srcTrigger").getAttribute("aria-expanded")) !== "true") {
    await page.locator("#srcTrigger").click();
  }
  await expect(page.locator("#srcMenu")).toBeVisible();
}

async function expectDrawerOrder(page) {
  const order = await page.locator("#srcMenu").evaluate((menu) => {
    const kids = [...menu.children];
    return kids.map((el) => el.id || el.className);
  });
  expect(order[0]).toContain("src-channel-search");
  expect(order[1]).toContain("catdd-actions");
  await expect(page.locator("#srcMenu .catdd-actions #srcAll")).toHaveText("All");
  await expect(page.locator("#srcMenu .catdd-actions #srcClear")).toHaveText("None");
}

async function expectMapOrder(page) {
  const afterSearch = await page.locator("#mapSrcChannelSearch").evaluate((input) => {
    const search = input.closest(".src-channel-search");
    const next = search && search.nextElementSibling;
    return next ? { className: next.className, all: next.querySelector("#mapSrcAll") && next.querySelector("#mapSrcAll").textContent, none: next.querySelector("#mapSrcClear") && next.querySelector("#mapSrcClear").textContent } : null;
  });
  expect(afterSearch).toEqual({ className: "map-filter-actions", all: "All", none: "None" });
}

async function expectChannelsChecked(page, root, checked) {
  for (const name of CHANNELS) {
    const box = page.locator(`${root} input[aria-label="${name}"]`);
    if (checked) await expect(box).toBeChecked();
    else await expect(box).not.toBeChecked();
  }
}

async function expectYoutubePinsVisible(page, visible) {
  await unclusterMapPins(page);
  for (const [key, place] of [["m1", "BTBT Pullout"], ["m2", "Endless Stop"], ["m3", "Switch Pad"]]) {
    if (visible) {
      await revealMapPin(page, key);
      await expect(page.locator(`#mainLeaflet .mpin[data-key="${key}"]`)).toBeVisible();
      await expect(page.locator("#list")).toContainText(place);
    } else {
      await expect(page.locator(`#mainLeaflet .mpin[data-key="${key}"]`)).toHaveCount(0);
      await expect(page.locator("#list")).not.toContainText(place);
    }
  }
}

test.describe("HDT Pin Map v2026.12.28.10 YouTube channel All/None", () => {
  test("drawer All/None sit after the channel search and update pins, counts, and map", async ({ page }) => {
    const errors = await boot(page);
    await openSourceMenu(page);
    await expectDrawerOrder(page);
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: All");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)");
    await expectYoutubePinsVisible(page, true);

    await page.locator("#srcClear").click();
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: None");
    await expectChannelsChecked(page, "#srcOptions", false);
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (0)");
    await expect(page.locator("#count")).toHaveText("0 of 3 pins");
    await expectYoutubePinsVisible(page, false);

    await page.locator("#srcAll").click();
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: All");
    await expectChannelsChecked(page, "#srcOptions", true);
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)");
    await expect(page.locator("#count")).toContainText("3 of 3 pins");
    await expectYoutubePinsVisible(page, true);

    if ((await page.locator("#srcTrigger").getAttribute("aria-expanded")) === "true") {
      await page.locator("#srcTrigger").click();
    }
    await openSourceMenu(page);
    await expectChannelsChecked(page, "#srcOptions", true);
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: All");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("All/None apply to every channel while search is filtering the list", async ({ page }) => {
    const errors = await boot(page);
    await openSourceMenu(page);
    const search = page.locator("#srcChannelSearch");
    await search.fill("endless");
    await expect(page.locator('#srcOptions .src-tree[data-source="Endless RVing"]')).toBeVisible();
    await expect(page.locator('#srcOptions .src-tree[data-source="Big Truck Big Travels"]')).toBeHidden();
    await expect(page.locator('#srcOptions .src-tree[data-source="Switch It Up"]')).toBeHidden();

    await page.locator("#srcClear").click();
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: None");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (0)");
    await search.fill("");
    await expectChannelsChecked(page, "#srcOptions", false);

    await search.fill("switch");
    await expect(page.locator('#srcOptions .src-tree[data-source="Switch It Up"]')).toBeVisible();
    await expect(page.locator('#srcOptions .src-tree[data-source="Endless RVing"]')).toBeHidden();
    await page.locator("#srcAll").click();
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: All");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)");
    await search.fill("");
    await expectChannelsChecked(page, "#srcOptions", true);
    await expectYoutubePinsVisible(page, true);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("map Filters All/None match the channel list and stay in sync with the drawer", async ({ page }) => {
    const errors = await boot(page);
    await closePinsDrawer(page);
    await openMapFilters(page);
    await expect(page.locator("#mapFiltersPanel")).toBeVisible();
    await expectMapOrder(page);
    await expectChannelsChecked(page, "#mapSourceFilters", true);

    await page.locator("#mapSrcClear").click();
    await expectChannelsChecked(page, "#mapSourceFilters", false);
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (0)");
    await expectYoutubePinsVisible(page, false);

    await openPinsDrawer(page);
    await openSourceMenu(page);
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: None");
    await expectChannelsChecked(page, "#srcOptions", false);
    await closePinsDrawer(page);

    await openMapFilters(page);
    await page.locator("#mapSrcAll").click();
    await expectChannelsChecked(page, "#mapSourceFilters", true);
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)");
    await expectYoutubePinsVisible(page, true);

    await page.locator("#mapSrcChannelSearch").fill("endless");
    await expect(page.locator('#mapSourceFilters .map-filter-opt', { hasText: "Endless RVing" })).toBeVisible();
    await expect(page.locator('#mapSourceFilters .map-filter-opt', { hasText: "Switch It Up" })).toBeHidden();
    await page.locator("#mapSrcClear").click();
    await page.locator("#mapSrcChannelSearch").fill("");
    await expectChannelsChecked(page, "#mapSourceFilters", false);
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (0)");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("mobile Filters panel All/None hide and restore YouTube pins", async ({ page }) => {
    const errors = await boot(page, { width: 390, height: 844 });
    await closePinsDrawer(page);
    await openMapFilters(page);
    await expect(page.locator("#mapFiltersPanel")).toBeVisible();
    await expectMapOrder(page);
    await expect(page.locator("#mapSrcAll")).toBeVisible();
    await expect(page.locator("#mapSrcClear")).toBeVisible();

    await page.locator("#mapSrcClear").click();
    await expectChannelsChecked(page, "#mapSourceFilters", false);
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (0)");
    await expectYoutubePinsVisible(page, false);

    await page.locator("#mapSrcAll").click();
    await expectChannelsChecked(page, "#mapSourceFilters", true);
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)");
    await expectYoutubePinsVisible(page, true);

    await openSourceMenu(page);
    await expectDrawerOrder(page);
    await page.locator("#srcClear").click();
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: None");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (0)");
    await page.locator("#srcAll").click();
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: All");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("channel checkboxes and All/None paint immediately and filter after 1000 ms", async ({ page }) => {
    const errors = await boot(page);
    await openSourceMenu(page);
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)");

    await page.locator('#srcOptions input[aria-label="Endless RVing"]').uncheck();
    await expect(page.locator('#srcOptions input[aria-label="Endless RVing"]')).not.toBeChecked();
    await expect(page.locator("#srcTriggerLabel")).not.toHaveText("Source: All");
    expect(await page.locator("#pinsDrawerToggle").textContent()).toContain("Pins (3)");

    if ((await page.locator("#srcTrigger").getAttribute("aria-expanded")) === "true") {
      await page.locator("#srcTrigger").click();
    }
    await openSourceMenu(page);
    await expect(page.locator('#srcOptions input[aria-label="Endless RVing"]')).not.toBeChecked();
    await expect(page.locator('#srcOptions input[aria-label="Switch It Up"]')).toBeChecked();

    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (2)", { timeout: 2500 });
    await expect(page.locator("#list")).not.toContainText("Endless Stop");
    await expect(page.locator("#list")).toContainText("Switch Pad");

    await page.locator("#srcClear").click();
    await expectChannelsChecked(page, "#srcOptions", false);
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: None");
    expect(await page.locator("#pinsDrawerToggle").textContent()).toContain("Pins (2)");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (0)", { timeout: 2500 });

    await page.locator("#srcAll").click();
    await expectChannelsChecked(page, "#srcOptions", true);
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: All");
    expect(await page.locator("#pinsDrawerToggle").textContent()).toContain("Pins (0)");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)", { timeout: 2500 });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("status checkboxes use the same delayed filter render", async ({ page }) => {
    const errors = await boot(page);
    await openPinsDrawer(page);
    if ((await page.locator("#statusTrigger").getAttribute("aria-expanded")) !== "true") {
      await page.locator("#statusTrigger").click();
    }
    await page.locator("#statusClear").click();
    await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: None");
    expect(await page.locator("#pinsDrawerToggle").textContent()).toContain("Pins (3)");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (0)", { timeout: 2500 });
    await page.locator("#statusAll").click();
    await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: All");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (3)", { timeout: 2500 });
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

const SEARCH_DATA = {
  pins: {
    updated_at: "2026-12-29T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 5,
        place: "Pin Five Stop",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      },
      {
        number: 51,
        place: "Exact Fifty One Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.2,
        lon: -98.8,
        is_rv_park: true,
      },
      {
        number: 151,
        place: "One Fifty One Lot",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.4,
        lon: -98.6,
        is_rv_park: true,
      },
      {
        number: 510,
        place: "Five Ten Ridge",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.6,
        lon: -98.4,
        is_rv_park: true,
        nearest: "Call 512-555-0151",
      },
    ],
  },
  watched: {},
};

async function bootSearch(page, viewport) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize(viewport || { width: 1366, height: 1024 });
  await mockApi(page, SEARCH_DATA);
  await unlock(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.10");
  return errors;
}

test.describe("HDT Pin Map v2026.12.28.10 exact pin search and debounce", () => {
  test("#51 returns exactly one pin and opens that pin's detail card", async ({ page }) => {
    const errors = await bootSearch(page);
    await openPinsDrawer(page);
    await expect(page.locator("#list")).toContainText("Exact Fifty One Park");
    await expect(page.locator("#list")).toContainText("One Fifty One Lot");

    await page.locator("#q").fill("#51");
    await expect(page.locator("#q")).toHaveValue("#51");
    await expect(page.locator("#list details.pin")).toHaveCount(1);
    await expect(page.locator("#list")).toContainText("Exact Fifty One Park");
    await expect(page.locator("#list")).not.toContainText("One Fifty One Lot");
    await expect(page.locator("#list")).not.toContainText("Five Ten Ridge");
    await expect(page.locator("#list")).not.toContainText("Pin Five Stop");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel")).toContainText("Exact Fifty One Park");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (1)");

    await page.locator("#pinDetailsClose").click();
    await page.locator("#q").fill("51");
    await expect(page.locator("#list details.pin").first()).toContainText("Exact Fifty One Park");
    await expect(page.locator("#list")).toContainText("One Fifty One Lot");
    await expect(page.locator("#list")).toContainText("Five Ten Ridge");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("typing paints immediately and results wait for the 500 ms debounce", async ({ page }) => {
    const errors = await bootSearch(page);
    await openPinsDrawer(page);
    await expect(page.locator("#count")).toContainText("4 of 4 pins");

    await page.locator("#q").fill("Exact Fifty One Park");
    await expect(page.locator("#q")).toHaveValue("Exact Fifty One Park");
    expect(await page.locator("#count").textContent()).toContain("4 of 4 pins");
    expect(await page.locator("#list").textContent()).toContain("Pin Five Stop");

    await expect(page.locator("#count")).toHaveText("1 of 4 pins", { timeout: 2000 });
    await expect(page.locator("#list")).toContainText("Exact Fifty One Park");
    await expect(page.locator("#list")).not.toContainText("Pin Five Stop");

    await page.locator("#q").fill("Five Ten");
    await page.locator("#q").press("Enter");
    await expect(page.locator("#count")).toHaveText("1 of 4 pins", { timeout: 1000 });
    await expect(page.locator("#list")).toContainText("Five Ten Ridge");

    await page.locator("#q").fill("");
    await expect(page.locator("#count")).toContainText("4 of 4 pins", { timeout: 1000 });
    await expect(page.locator("#list")).toContainText("Pin Five Stop");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("shared scheduler waits for the longest outstanding delay", async ({ page }) => {
    const errors = await boot(page);
    await openSourceMenu(page);
    await page.locator('#srcOptions input[aria-label="Endless RVing"]').uncheck();
    await page.locator("#q").fill("Switch");
    await expect(page.locator("#q")).toHaveValue("Switch");
    expect(await page.locator("#pinsDrawerToggle").textContent()).toContain("Pins (3)");
    await page.waitForTimeout(650);
    expect(await page.locator("#pinsDrawerToggle").textContent()).toContain("Pins (3)");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (1)", { timeout: 2500 });
    await expect(page.locator("#list")).toContainText("Switch Pad");
    await expect(page.locator("#list")).not.toContainText("Endless Stop");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("typing #5 on the way to #51 does not open pin 5", async ({ page }) => {
    const errors = await bootSearch(page);
    await openPinsDrawer(page);
    await page.locator("#q").pressSequentially("#5");
    await expect(page.locator("#q")).toHaveValue("#5");
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();
    await page.locator("#q").pressSequentially("1");
    await expect(page.locator("#q")).toHaveValue("#51");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel .pin-details-title-row .tt")).toHaveText("51. Exact Fifty One Park");
    await expect(page.locator("#list details.pin")).toHaveCount(1);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("mobile map search #51 opens pin 51 details", async ({ page }) => {
    const errors = await bootSearch(page, { width: 390, height: 844 });
    await closePinsDrawer(page);
    await page.locator("#mapSearch").fill("#51");
    await expect(page.locator("#mapSearch")).toHaveValue("#51");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel")).toContainText("Exact Fifty One Park");
    await expect(page.locator("#pinsDrawerToggle")).toContainText("Pins (1)");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

const HDT_MISS_DATA = {
  pins: {
    updated_at: "2026-12-29T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 61,
        place: "Sweep Data Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        bridges: {
          status: "flagged",
          summary: "US-190 bridge, 2.1 mi east: weight-posted (35t op)",
          notes_summary: "Approach bridge is weight-posted at 35t.",
          min_clearance_in: 180,
          min_operating_tons: 35,
          items: [
            {
              lat: 31.01,
              lon: -98.99,
              reason: "weight-posted (35t operating)",
              operating_tons: 35,
              clearance_in: 180,
            },
          ],
        },
        access_geometry: {
          status: "ok",
          swept_path: { status: "ok", tight_turns: [] },
          min_outer_turn_radius_ft: 48,
        },
      },
      {
        number: 62,
        place: "Bare Data Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.3,
        lon: -98.7,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

async function openFitCheck(page, key) {
  await revealMapPin(page, key);
  await page.locator(`.mpin[data-key="${key}"]`).click();
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  const fit = panel.locator('.pin-sec[data-section="fit"]');
  if ((await fit.getAttribute("class") || "").includes("collapsed")) {
    await fit.locator(".pin-sec-h").click();
  }
  await expect(fit).toHaveClass(/open/);
  return panel;
}

test.describe("HDT Pin Map v2026.12.28.10 HDT check missing-data line", () => {
  test("bridge and swept_path data are not listed as missing weight limit or turning room", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1366, height: 1024 });
    await mockApi(page, HDT_MISS_DATA);
    await unlock(page);
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.10");

    const swept = await openFitCheck(page, "m61");
    const sweptMiss = swept.locator(".hdtmiss");
    await expect(sweptMiss).toBeVisible();
    await expect(sweptMiss).toContainText("Check before you roll.");
    await expect(sweptMiss).not.toContainText("weight limit");
    await expect(sweptMiss).not.toContainText("turning room");
    await expect(swept.locator(".hdtgrid")).not.toContainText("Weight limit");
    await expect(swept.locator(".hdtgrid")).not.toContainText("Turning room");
    const missColor = await sweptMiss.evaluate((el) => getComputedStyle(el).color);
    const stopColor = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--stop").trim());
    expect(missColor).toBe(await page.evaluate((hex) => {
      const probe = document.createElement("span");
      probe.style.color = hex;
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }, stopColor));

    await page.locator("#pinDetailsClose").click();
    const bare = await openFitCheck(page, "m62");
    await expect(bare.locator(".hdtmiss")).toContainText("weight limit");
    await expect(bare.locator(".hdtmiss")).toContainText("turning room");
    await expect(bare.locator(".hdtmiss")).toContainText("Check before you roll.");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

const TURN_PIN_DATA = {
  pins: {
    updated_at: "2026-12-29T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1075,
        place: "Pin 1075 Turn Park",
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
          summary: "ample turning space for 70-ft HDT + 5th wheel",
          geometry_note: "Pad apron is wide enough for a 70 ft rig.",
          entrance_lat: 31.0,
          entrance_lon: -99.0,
          swept_path: {
            status: "pass",
            approach_evals: [
              { label: "West approach", rig: { length_ft: 70, min_kingpin_radius_ft: 32 } },
            ],
          },
        },
      },
    ],
  },
  watched: {},
};

async function openApproachSection(page) {
  await revealMapPin(page, "m1075");
  await page.locator('.mpin[data-key="m1075"]').click();
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  const approach = panel.locator('.pin-sec[data-section="approach"]');
  if ((await approach.getAttribute("class") || "").includes("collapsed")) {
    await approach.locator(".pin-sec-h").click();
  }
  await expect(approach).toHaveClass(/open/);
  return approach;
}

test.describe("HDT Pin Map v2026.12.28.10 Approach Routes rig wording", () => {
  test("neutralizes pin 1075 turning text and shows the saved rig line", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1366, height: 1024 });
    await mockApi(page, TURN_PIN_DATA);
    await unlock(page);
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.10");

    const generic = await openApproachSection(page);
    await expect(generic).toContainText("ample turning space for your rig");
    await expect(generic).toContainText("No approach route listed yet.");
    await expect(generic).not.toContainText("70-ft HDT");
    await expect(generic).not.toContainText("70 ft rig");
    await expect(generic).not.toContainText("Largest observed rig");
    await expect(generic.locator(".access-rig")).toHaveText("Turning checks assume a 72 ft truck and fifth wheel.");

    await page.evaluate(() => {
      localStorage.setItem("pinmapSettings", JSON.stringify({
        tractorLengthFt: 33,
        trailerLengthFt: 43,
        rigLengthFt: 76,
        kingpinToAxleCenterFt: 34,
      }));
    });
    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    const personalized = await openApproachSection(page);
    await expect(personalized.locator(".access-rig")).toHaveText("Your rig: 76 ft combined (33 ft truck + 43 ft fifth wheel), kingpin to axle 34 ft.");
    await expect(personalized.locator(".access-turn-warn")).toHaveText("Turns were checked for a smaller rig than yours. Check before you roll.");
    await expect(personalized).toContainText("ample turning space for your rig");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("combined length stays the saved rigLengthFt when truck plus trailer is longer", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1366, height: 1024 });
    await mockApi(page, TURN_PIN_DATA);
    await unlock(page);
    await page.evaluate(() => {
      localStorage.setItem("pinmapSettings", JSON.stringify({
        tractorLengthFt: 30,
        trailerLengthFt: 40,
        rigLengthFt: 68,
        kingpinToAxleCenterFt: 31,
      }));
    });
    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    const approach = await openApproachSection(page);
    await expect(approach.locator(".access-rig")).toHaveText("Your rig: 68 ft combined (30 ft truck + 40 ft fifth wheel), kingpin to axle 31 ft.");
    await expect(approach.locator(".access-rig")).not.toContainText("70 ft combined");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

test.describe("HDT Pin Map v2026.12.28.10 combined length source of truth", () => {
  test("wizard keeps the 72 ft default and does not auto-sum truck plus trailer", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockApi(page, TURN_PIN_DATA);
    await unlock(page, { keepWizard: true });
    await expect(page.locator("#rigWizard")).toBeVisible();
    await page.locator("#wizTractor").fill("30");
    await page.locator("#wizTrailer").fill("40");
    await page.locator("#wizNext").click();
    await expect(page.locator("#rigWizardStep")).toHaveText("Step 2 of 4");
    await expect(page.locator("#wizCombined")).toHaveValue("72");
    await expect(page.locator("#wizCombined")).not.toHaveValue("70");
    await expect(page.locator("#rigWizard .wiz-hint")).toHaveText("Measure bumper to bumper; usually less than truck + trailer added together.");
    await expect(page.locator('button[aria-label="About combined length"]')).toHaveAttribute(
      "data-tip",
      "Measure bumper to bumper; usually less than truck + trailer added together. Default 72 ft."
    );
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Stay Away reasons and questions use saved rigLengthFt with a 72 ft fallback", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockApi(page, TURN_PIN_DATA);
    await unlock(page);
    await revealMapPin(page, "m1075");
    await page.locator('.mpin[data-key="m1075"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.locator("#pinDetailsPanel .report-stay-away-btn").click();
    await page.locator("#stayAwayConfirmContinue").click();
    await expect(page.locator("#stayAwayFormModal")).toBeVisible();
    await expect(page.locator("#stayAwayReasonList")).toContainText("Too tight / sharp turns for 72 ft HDT");
    await expect(page.locator("#stayAwayRigLength")).toHaveValue("72");
    const fallbackScript = await page.evaluate(() => callVerifyScript());
    expect(fallbackScript).toContain("a 72 ft HDT would have trouble");

    await page.evaluate(() => {
      localStorage.setItem("pinmapSettings", JSON.stringify({
        tractorLengthFt: 30,
        trailerLengthFt: 40,
        rigLengthFt: 68,
      }));
    });
    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await revealMapPin(page, "m1075");
    await page.locator('.mpin[data-key="m1075"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.locator("#pinDetailsPanel .report-stay-away-btn").click();
    await page.locator("#stayAwayConfirmContinue").click();
    await expect(page.locator("#stayAwayFormModal")).toBeVisible();
    await expect(page.locator("#stayAwayReasonList")).toContainText("Too tight / sharp turns for 68 ft HDT");
    await expect(page.locator("#stayAwayReasonList")).not.toContainText("72 ft HDT");
    await expect(page.locator("#stayAwayReasonList")).not.toContainText("70 ft HDT");
    await expect(page.locator("#stayAwayRigLength")).toHaveValue("68");
    const savedScript = await page.evaluate(() => callVerifyScript());
    expect(savedScript).toContain("a 68 ft HDT would have trouble");
    expect(savedScript).not.toContain("a 72 ft HDT");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Rig Fit labels and pills compare against rigLengthFt, not truck plus trailer", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1366, height: 1024 });
    await mockApi(page, TURN_PIN_DATA);
    await unlock(page);
    await page.evaluate(() => {
      localStorage.setItem("pinmapSettings", JSON.stringify({
        tractorLengthFt: 30,
        trailerLengthFt: 40,
        rigLengthFt: 68,
      }));
    });
    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await expect(page.locator(".hdt-tag")).toHaveText("68+ ft HDT/big-rig");
    await expect(page.locator(".hdt-tag")).not.toHaveText("70+ ft HDT/big-rig");
    const panel = await openFitCheck(page, "m1075");
    const fit = panel.locator('.pin-sec[data-section="fit"]');
    await expect(fit.locator(".pin-sec-h")).toContainText("Rig Fit");
    await expect(fit).toContainText("68+ ft HDT/big-rig check");
    await expect(fit).not.toContainText("70+ ft HDT/big-rig check");
    await expect(fit).not.toContainText("72+ ft HDT/big-rig check");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});



