const { test, expect } = require("@playwright/test");
const { mockApi, unlock, attachConsoleGuard } = require("./helpers");

function pin(extra) {
  return Object.assign({
    region: "TX",
    color: "Blue",
    meaning: "Locations",
    location_type: "commercial_rv_park",
    visibility: "public",
    status: "confirmed",
    is_rv_park: true,
  }, extra);
}

const DATA = {
  pins: {
    updated_at: "2026-12-25T18:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      pin({
        number: 1,
        place: "Wall Confirmed Park",
        fit_verified: true,
        lat: 29.4,
        lon: -98.5,
        source_channel: "Wall Map / Manual",
      }),
      pin({
        number: 2,
        place: "Wall Unverified Lot",
        fit_verified: false,
        lat: 30.1,
        lon: -97.7,
        source_channel: "Wall Map",
      }),
      pin({
        number: 3,
        place: "Nearby Sweep Stop",
        fit_verified: true,
        lat: 32.8,
        lon: -96.8,
        source_channel: "nearby_25mi_sweep",
      }),
      pin({
        number: 4,
        place: "Nearby Sweep Unverified",
        fit_verified: false,
        lat: 33.2,
        lon: -97.1,
        source_channel: "nearby_25mi_sweep",
      }),
      pin({
        number: 5,
        place: "Endless Confirmed Stop",
        fit_verified: true,
        lat: 35.4,
        lon: -101.8,
        source_channel: "Endless RVing",
        hdt_videos: [{ id: "endlessok01", title: "Endless overnight", url: "https://www.youtube.com/watch?v=endlessok01", channel: "Endless RVing" }],
      }),
      pin({
        number: 6,
        place: "Endless Unverified Pad",
        fit_verified: false,
        lat: 35.9,
        lon: -102.2,
        source_channel: "Endless RVing",
      }),
      pin({
        number: 7,
        place: "Driver Confirmed Pad",
        fit_verified: true,
        lat: 27.8,
        lon: -97.4,
        origin: "driver",
      }),
      pin({
        number: 8,
        place: "Switch Confirmed Stop",
        fit_verified: true,
        lat: 39.1,
        lon: -94.6,
        source_channel: "Switch It Up",
        hdt_videos: [{ id: "switchok001", title: "Switch overnight", url: "https://www.youtube.com/watch?v=switchok001", channel: "Switch It Up" }],
      }),
      pin({
        number: 9,
        place: "Switch Jeep Day Stop",
        fit_verified: false,
        lat: 39.4,
        lon: -105.0,
        source_channel: "Switch It Up",
        notes: "Jeep day trip, not an overnight RV stop.",
        hdt_videos: [{ id: "switchday01", title: "Jeep day trip", url: "https://www.youtube.com/watch?v=switchday01", channel: "Switch It Up" }],
      }),
      pin({
        number: 10,
        place: "Switch Entrance Work",
        fit_verified: false,
        lat: 38.6,
        lon: -90.4,
        source_channel: "Switch It Up",
        notes: "Overnight RV stop still needs the exact entrance pin.",
        hdt_videos: [{ id: "switchent01", title: "Switch overnight entrance", url: "https://www.youtube.com/watch?v=switchent01", channel: "Switch It Up" }],
      }),
    ],
    btbt_pins: [
      pin({
        number: 90,
        place: "BTBT Confirmed Pullout",
        color: "Purple",
        meaning: "BTBT",
        fit_verified: true,
        lat: 31.8,
        lon: -106.4,
        hdt_videos: [{ id: "btbtok0001", title: "BTBT overnight", url: "https://www.youtube.com/watch?v=btbtok0001", channel: "Big Truck Big Travels" }],
      }),
      pin({
        number: 91,
        place: "BTBT Entrance Work",
        color: "Purple",
        meaning: "BTBT",
        fit_verified: false,
        lat: 32.3,
        lon: -106.8,
        notes: "Overnight pullout still needs the exact RV entrance pin.",
        hdt_videos: [{ id: "btbtent001", title: "BTBT overnight entrance", url: "https://www.youtube.com/watch?v=btbtent001", channel: "Big Truck Big Travels" }],
      }),
      pin({
        number: 92,
        place: "BTBT Scenic Overlook",
        color: "Purple",
        meaning: "BTBT",
        fit_verified: false,
        lat: 32.7,
        lon: -107.2,
        notes: "Sightseeing day stop, not an overnight.",
        hdt_videos: [{ id: "btbtday001", title: "Scenic drive-through", url: "https://www.youtube.com/watch?v=btbtday001", channel: "Big Truck Big Travels" }],
      }),
    ],
    stay_away: [
      {
        id: "SA-DRV",
        name: "Driver Stay Away Ramp",
        location: "El Paso, TX",
        lat: 31.7,
        lon: -106.3,
        warning_reason: "Too tight for a 70 ft rig",
        source_channel: "Driver Submitted",
      },
    ],
  },
  watched: {},
};

async function boot(page) {
  const errors = attachConsoleGuard(page);
  await mockApi(page, DATA);
  await unlock(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.25.11");
  return errors;
}

async function openSources(page) {
  if ((await page.locator("#srcTrigger").getAttribute("aria-expanded")) !== "true") {
    await page.locator("#srcTrigger").click();
  }
  await expect(page.locator("#srcMenu")).toBeVisible();
}

async function expandSource(page, name) {
  const tree = page.locator(`#srcOptions .src-tree[data-source="${name}"]`);
  const expand = tree.locator(".src-expand");
  if ((await expand.getAttribute("aria-expanded")) !== "true") await expand.click();
  await expect(tree.locator(".src-children")).toBeVisible();
  return tree;
}

test.describe("HDT Pin Map v2026.12.25.11 uniform source tree", () => {
  test("every source is a collapsed parent with clean labels and subtype children", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: All");
    await expect(page.locator("#fitSel")).toHaveCount(0);
    await expect(page.locator("#hdtFilterTitle")).toHaveCount(0);
    await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: Confirmed Fit");
    await expect(page.locator("#list")).toContainText("Wall Confirmed Park");
    await expect(page.locator("#list")).toContainText("BTBT Confirmed Pullout");
    await expect(page.locator("#list")).not.toContainText("Driver Stay Away Ramp");
    await expect(page.locator("#list")).not.toContainText("Wall Unverified Lot");
    await expect(page.locator("#list")).not.toContainText("BTBT Entrance Work");
    await expect(page.locator("#list")).not.toContainText("BTBT Scenic Overlook");
    await expect(page.locator("#list")).not.toContainText("Endless Unverified Pad");
    await expect(page.locator("#list")).not.toContainText("Nearby Sweep Unverified");

    await openSources(page);
    const parents = [
      "Big Truck Big Travels",
      "Driver Submitted",
      "Endless RVing",
      "Nearby Park Sweep",
      "Switch It Up",
      "Wall Map",
    ];
    for (const name of parents) {
      const tree = page.locator(`#srcOptions .src-tree[data-source="${name}"]`);
      await expect(tree.locator(".src-parent")).toBeVisible();
      await expect(tree.locator(`input[aria-label="${name}"]`)).toBeChecked();
      await expect(tree.locator(".src-expand")).toHaveAttribute("aria-expanded", "false");
      await expect(tree.locator(".src-children")).toBeHidden();
      await expect(tree.locator(".src-parent .catdd-count")).toHaveText(/\(\d+\)/);
    }
    await expect(page.locator("#srcOptions")).toContainText("Nearby Park Sweep");
    await expect(page.locator("#srcOptions")).not.toContainText("nearby_25mi_sweep");
    await expect(page.locator("#srcOptions")).not.toContainText("Wall Map / Manual");

    const wall = await expandSource(page, "Wall Map");
    await expect(wall.locator('.src-child input[data-subtype="confirmed"]')).toBeVisible();
    await expect(wall.locator('.src-child input[data-subtype="needs_verification"]')).toBeVisible();
    await expect(wall).toContainText("Confirmed RV Stops");
    await expect(wall).toContainText("Needs Verification");
    await expect(wall.locator('.src-child input[data-subtype="stay_away"]')).toHaveCount(0);

    const nearby = await expandSource(page, "Nearby Park Sweep");
    await expect(nearby.locator('.src-child input[data-subtype="confirmed"]')).toBeVisible();
    await expect(nearby.locator('.src-child input[data-subtype="needs_verification"]')).toBeVisible();

    const endless = await expandSource(page, "Endless RVing");
    await expect(endless.locator('.src-child input[data-subtype="needs_verification"]')).toBeVisible();

    const driver = await expandSource(page, "Driver Submitted");
    await expect(driver.locator('.src-child input[data-subtype="confirmed"]')).toBeVisible();
    await expect(driver.locator('.src-child input[data-subtype="stay_away"]')).toBeVisible();
    await expect(driver).toContainText("Stay Away");

    const btbt = await expandSource(page, "Big Truck Big Travels");
    await expect(btbt.locator('.src-child input[data-subtype="confirmed"]')).toBeVisible();
    await expect(btbt.locator('.src-child input[data-subtype="needs_entrance"]')).toBeVisible();
    await expect(btbt.locator('.src-child input[data-subtype="sightseeing"]')).toBeVisible();
    await expect(btbt).toContainText("Needs RV Entrance");
    await expect(btbt).toContainText("Sightseeing / Day Stops");

    const future = await expandSource(page, "Switch It Up");
    await expect(future.locator('.src-child input[data-subtype="needs_entrance"]')).toBeVisible();
    await expect(future.locator('.src-child input[data-subtype="sightseeing"]')).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Wall Map Needs Verification and BTBT work queues show only after those children are checked", async ({ page }) => {
    const errors = await boot(page);
    await openSources(page);
    await page.locator("#srcClear").click();
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: None");
    await expect(page.locator("#list")).not.toContainText("Wall Unverified Lot");

    const wall = await expandSource(page, "Wall Map");
    await wall.locator('input[aria-label="Wall Map Needs Verification"]').check();
    await expect(page.locator("#srcTriggerLabel")).toContainText("Wall Map");
    await expect(page.locator("#srcTriggerLabel")).toContainText("Needs Verification");
    await expect(page.locator("#list")).toContainText("Wall Unverified Lot");
    await expect(page.locator("#list")).not.toContainText("Wall Confirmed Park");
    await expect(page.locator("#list")).not.toContainText("BTBT Entrance Work");
    await expect(page.locator("#list")).not.toContainText("Endless Unverified Pad");
    await expect(page.locator("#list")).not.toContainText("Nearby Sweep Unverified");
    await page.evaluate(() => { mainLeaflet.setView([30.1, -97.7], 8, { animate: false }); });
    await expect(page.locator('#mainLeaflet .mpin[data-key="m2"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toHaveCount(0);

    const parent = wall.locator('input[aria-label="Wall Map"]');
    await wall.locator('input[aria-label="Wall Map Confirmed RV Stops"]').check();
    await expect(parent).toBeChecked();
    await wall.locator('input[aria-label="Wall Map Needs Verification"]').uncheck();
    expect(await parent.evaluate((cb) => cb.indeterminate)).toBe(true);
    await expect(page.locator("#list")).toContainText("Wall Confirmed Park");
    await expect(page.locator("#list")).not.toContainText("Wall Unverified Lot");

    await page.locator("#srcClear").click();
    const btbt = await expandSource(page, "Big Truck Big Travels");
    await btbt.locator('input[aria-label="Big Truck Big Travels Needs RV Entrance"]').check();
    await expect(page.locator("#list")).toContainText("BTBT Entrance Work");
    await expect(page.locator("#list")).not.toContainText("BTBT Confirmed Pullout");
    await expect(page.locator("#list")).not.toContainText("BTBT Scenic Overlook");
    await expect(page.locator("#list")).not.toContainText("Wall Unverified Lot");

    await page.locator("#srcClear").click();
    await expandSource(page, "Big Truck Big Travels");
    await page.locator('input[aria-label="Big Truck Big Travels Sightseeing / Day Stops"]').check();
    await expect(page.locator("#list")).toContainText("BTBT Scenic Overlook");
    await expect(page.locator("#list")).not.toContainText("BTBT Entrance Work");
    await expect(page.locator("#list")).not.toContainText("Wall Unverified Lot");

    await page.locator("#srcClear").click();
    await expandSource(page, "Nearby Park Sweep");
    await page.locator('input[aria-label="Nearby Park Sweep Needs Verification"]').check();
    await expect(page.locator("#list")).toContainText("Nearby Sweep Unverified");
    await expect(page.locator("#list")).not.toContainText("Nearby Sweep Stop");
    await expect(page.locator("#srcOptions")).not.toContainText("nearby_25mi_sweep");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
