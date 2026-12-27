const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  detailsRoot,
  clickLock,
  revealMapPin,
  ensureCoeLayerOn,
} = require("./helpers");

function daysAgo(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

const DATA = {
  pins: {
    updated_at: "2026-12-24T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Train Noise Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        visibility: "public",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        train_noise: true,
        train_noise_note: "Horns at the Oak Street crossing.",
        last_verified_at: "2026-12-20T15:00:00Z",
        hookups: { electric: "50A", water: true, sewer: "at_site" },
        gatehouse: { present: true, width_ft: 8.0, overhead_height_ft: 12.5, bypass_lane: true, notes: "Call ahead for the bypass." },
        recommended_approach: [[30.99, -99.02], [30.995, -99.01], [31.0, -99.0]],
        hdt_videos: [
          {
            id: "oldpubvid01",
            title: "Older BTBT walkthrough",
            url: "https://www.youtube.com/watch?v=oldpubvid01",
            channel: "Big Truck Big Travels",
            published: "2024-01-15T12:00:00Z",
            date_added: daysAgo(1),
          },
        ],
      },
      {
        number: 2,
        place: "Endless Stop",
        region: "TX",
        color: "Purple",
        meaning: "BTBT",
        location_type: "overnight_parking",
        visibility: "public",
        status: "confirmed",
        fit_verified: true,
        lat: 31.2,
        lon: -98.8,
        is_rv_park: true,
        hookups: { electric: "30A", water: false, sewer: "dump_station" },
        hdt_videos: [
          {
            id: "endlessvid1",
            title: "Endless overnight",
            url: "https://www.youtube.com/watch?v=endlessvid1",
            channel: "Endless RVing",
            published: daysAgo(1),
            date_added: daysAgo(1),
          },
        ],
      },
      {
        number: 3,
        place: "Private Friend Pad",
        region: "TX",
        color: "Orange",
        meaning: "Friends",
        location_type: "friend",
        visibility: "private",
        status: "confirmed",
        fit_verified: true,
        lat: 31.4,
        lon: -98.6,
        is_rv_park: false,
      },
      {
        number: 4,
        place: "Dispersed BLM",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "dispersed_public_land",
        visibility: "public",
        status: "confirmed",
        fit_verified: true,
        lat: 31.6,
        lon: -98.4,
        is_boondock: true,
        hookups: { electric: "none", water: false, sewer: "none" },
      },
    ],
    btbt_pins: [
      {
        number: 90,
        place: "BTBT Pullout",
        region: "TX",
        color: "Purple",
        meaning: "BTBT",
        location_type: "overnight_parking",
        visibility: "public",
        status: "confirmed",
        fit_verified: true,
        lat: 31.8,
        lon: -98.2,
        hdt_videos: [
          {
            id: "btbtvid0001",
            title: "BTBT pullout",
            url: "https://www.youtube.com/watch?v=btbtvid0001",
            channel: "Big Truck Big Travels",
            published: "2023-06-01",
            date_added: daysAgo(0),
          },
        ],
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
        source_channel: "Endless RVing",
      },
    ],
  },
  watched: {},
};

const COE = {
  parks: [
    {
      id: "COE-2001",
      facility_id: "2001",
      name: "Video COE Park",
      state: "TX",
      lake_or_project: "Test Lake",
      lat: 32.1,
      lon: -97.4,
      phone: "(512) 555-0199",
      recreation_gov_url: "https://www.recreation.gov/camping/campgrounds/2001",
      status: "open",
      status_label: "Open",
      sites_45_plus: 8,
      sites_60_plus: 4,
      sites_70_plus: 2,
      max_site_length_ft: 80,
      pull_through_count: 3,
      hookups: "Electric",
      hdt_videos: [
        {
          id: "coevideo001",
          title: "COE HDT approach",
          url: "https://www.youtube.com/watch?v=coevideo001",
          channel: "Switch It Up",
          published: "2025-05-01",
        },
      ],
    },
  ],
};

async function boot(page, opts) {
  const errors = attachConsoleGuard(page);
  await page.addInitScript(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("pinmapSettings") || "{}");
      saved.hideTrainHornExplainer = true;
      localStorage.setItem("pinmapSettings", JSON.stringify(saved));
    } catch (_) {}
  });
  await mockApi(page, DATA, COE, opts);
  await unlock(page, opts);
  return errors;
}

test.describe("HDT Pin Map v2026.12.27.5", () => {
  test("multi-select Location Type, Status, and Source filters work with All/None", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.27.5");
    await expect(page.locator("#catTriggerLabel")).toHaveText("Location Type: All");
    await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: Confirmed Fit");
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: All");
    await expect(page.locator("#listHead")).toContainText("Matching Pins");

    await page.locator("#catTrigger").click();
    await page.locator("#catClear").click();
    await page.locator('#catOptions input[value="overnight_parking"]').check();
    await expect(page.locator("#list")).toContainText("Endless Stop");
    await expect(page.locator("#list")).toContainText("BTBT Pullout");
    await expect(page.locator("#list")).not.toContainText("Train Noise Park");
    await page.locator("#catAll").click();
    await page.locator("#catTrigger").click();
    await expect(page.locator("#catMenu")).toBeHidden();

    await page.locator("#srcTrigger").click();
    await expect(page.locator("#srcOptions")).toContainText("Big Truck Big Travels");
    await expect(page.locator("#srcOptions")).toContainText("Endless RVing");
    await page.locator("#srcClear").click();
    await page.locator('#srcOptions input[value="Endless RVing"]').check();
    await expect(page.locator("#list")).toContainText("Endless Stop");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator("#list")).not.toContainText("BTBT Pullout");
    await expect(page.locator("#list")).not.toContainText("Train Noise Park");
    await page.locator("#srcAll").click();
    await page.locator("#srcTrigger").click();
    await expect(page.locator("#srcMenu")).toBeHidden();
    await expect(page.locator("#list")).toContainText("BTBT Pullout");
    await expect(page.locator("#list")).toContainText("Train Noise Park");

    await page.locator("#statusTrigger").click();
    await page.locator("#statusClear").click();
    await page.locator('#statusOptions input[value="confirmed"]').check();
    await expect(page.locator('#statusOptions input[value="stay_away"]')).toHaveCount(1);
    await expect(page.locator("#list")).toContainText("Train Noise Park");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator('.mpin[data-key="s0"]')).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("New filter uses YouTube publish date rather than import date", async ({ page }) => {
    const errors = await boot(page);
    await page.locator("#statusTrigger").click();
    await page.locator("#statusClear").click();
    await page.locator('#statusOptions input[value="new"]').check();
    await expect(page.locator("#list")).toContainText("Endless Stop");
    await expect(page.locator("#list")).not.toContainText("Train Noise Park");
    await expect(page.locator("#list")).not.toContainText("BTBT Pullout");
    await page.locator("#statusAll").click();
    await page.locator('#list details.pin[data-pin="2"] summary').click();
    await expect(page.locator('#list details.pin[data-pin="2"] .badge.b-new').first()).toBeVisible();
    await page.locator('#list details.pin[data-pin="1"] summary').click();
    await expect(page.locator('#list details.pin[data-pin="1"] .badge.b-new')).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Train Noise badge, hookups, gatehouse, last verified, and private badge render", async ({ page }) => {
    const errors = await boot(page);
    await revealMapPin(page, "m1");
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').dispatchEvent("click");
    const panel = detailsRoot(page);
    await expect(panel).toBeVisible();
    await expect(panel.locator(".badge.b-train")).toHaveText("Train Noise");
    await expect(panel.locator(".badge.b-train")).toHaveAttribute("title", "Horns at the Oak Street crossing.");
    await expect(panel.locator(".hookups-grid")).toContainText("50A");
    await expect(panel.locator(".hookups-grid")).toContainText("Yes");
    await expect(panel.locator(".hookups-grid")).toContainText("At-site");
    await expect(panel.locator(".gatehouse-grid")).toContainText("8 ft");
    await expect(panel.locator(".gatehouse-grid")).toContainText("12.5 ft");
    await expect(panel.locator(".gatehouse-grid")).toContainText("Yes");
    await expect(panel.locator(".last-verified")).toContainText("Last verified:");
    await expect(panel.locator(".pin-warn-chip", { hasText: /gatehouse/i }).first()).toBeVisible();

    await revealMapPin(page, "m3");
    await page.locator('#mainLeaflet .mpin[data-key="m3"]').dispatchEvent("click");
    await expect(detailsRoot(page).locator(".badge.b-private")).toHaveText("Private");

    await revealMapPin(page, "m2");
    await page.locator('#mainLeaflet .mpin[data-key="m2"]').dispatchEvent("click");
    await expect(detailsRoot(page).locator(".hookups-grid")).toContainText("Dump station");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Train-horn alert toggle persists and guest mode hides private pins", async ({ page }) => {
    const errors = await boot(page);
    await openSettings(page);
    await expect(page.locator("#setTrainHornAlert")).toBeChecked();
    await page.locator("#setTrainHornAlert").uncheck();
    await page.locator("#setClose").click();
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapSettings") || "{}"));
    expect(stored.trainHornAlert).toBe(false);
    expect(stored.muteTrainHorn).toBe(true);

    await clickLock(page);
    await mockApi(page, DATA, COE, { role: "guest" });
    await unlock(page, { pin: "1234" });
    await expect(page.locator("#list")).not.toContainText("Private Friend Pad");
    await expect(page.locator('.mpin[data-key="m3"]')).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Dispersed/Public Land stays public in Edit Mode", async ({ page }) => {
    const errors = await boot(page);
    await openSettings(page);
    await page.locator("#setEditMode").check();
    await page.locator("#setClose").click();
    await page.locator("#pinsDrawerClose").click();
    await revealMapPin(page, "m4");
    await page.locator('#mainLeaflet .mpin[data-key="m4"]').dispatchEvent("click");
    await page.locator("#pinDetailsPanel .edit-pin-btn").click();
    await expect(page.locator("#editLocationType")).toHaveValue("dispersed_public_land");
    await expect(page.locator("#editVisibility")).toHaveValue("public");
    await expect(page.locator("#editVisibility")).toBeDisabled();
    await expect(page.locator("#editVisibilityHint")).toBeVisible();
    await page.locator("#editLocationType").selectOption("friend");
    await expect(page.locator("#editVisibility")).toBeEnabled();
    await page.locator("#editVisibility").selectOption("private");
    await page.locator("#editLocationType").selectOption("dispersed_public_land");
    await expect(page.locator("#editVisibility")).toHaveValue("public");
    await expect(page.locator("#editVisibility")).toBeDisabled();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("suggested last-mile approach and COE hdt_videos render", async ({ page }) => {
    const errors = await boot(page);
    await page.locator("#pinsDrawerClose").click();
    await revealMapPin(page, "m1");
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').dispatchEvent("click");
    await expect(page.locator("#mainLeaflet .approach-line")).toHaveCount(1);
    await expect(page.locator("#mainLeaflet .approach-label").first()).toContainText("Suggested Last-Mile Approach — verify posted signs");

    await page.locator("#pinDetailsClose").click();
    await page.locator("#pinsDrawerToggle").click();
    await ensureCoeLayerOn(page);
    await page.locator("#pinsDrawerClose").click();
    await revealMapPin(page, "cCOE-2001");
    await page.locator('#mainLeaflet .mpin[data-key="cCOE-2001"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel")).toContainText("Video COE Park");
    await expect(page.locator("#pinDetailsPanel")).toContainText("COE HDT approach");
    await expect(page.locator("#pinDetailsPanel a[href*='coevideo001']").first()).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("hookups filters keep dump station distinct from at-site sewer", async ({ page }) => {
    const errors = await boot(page);
    await page.locator('#hookSewerBox input[value="dump_station"]').check();
    await expect(page.locator("#list")).toContainText("Endless Stop");
    await expect(page.locator("#list")).not.toContainText("Train Noise Park");
    await page.locator("#hookSewerAll").click();
    await page.locator('#hookElectricBox input[value="50A"]').check();
    await expect(page.locator("#list")).toContainText("Train Noise Park");
    await expect(page.locator("#list")).not.toContainText("Endless Stop");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
