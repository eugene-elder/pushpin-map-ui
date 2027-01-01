const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  closePinsDrawer,
  openMapFilters,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-27T22:00:00Z",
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
      {
        number: 4,
        place: "Endless Ridge",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.6,
        lon: -98.4,
        hdt_videos: [{ id: "endlessvid2", title: "Endless ridge", url: "https://www.youtube.com/watch?v=endlessvid2", channel: "Endless RVing" }],
      },
      {
        number: 5,
        place: "Endless Unverified Pad",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "best guess",
        fit_verified: false,
        lat: 31.8,
        lon: -98.2,
        hdt_videos: [{ id: "endlessvid3", title: "Endless unverified", url: "https://www.youtube.com/watch?v=endlessvid3", channel: "Endless RVing" }],
      },
    ],
  },
  watched: {},
};

async function expectChannelCount(page, name, n) {
  const tree = page.locator(`#srcOptions .src-tree[data-source="${name}"]`);
  await expect(tree.locator(".src-parent .catdd-count")).toHaveText("(" + n + ")");
}

async function boot(page) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1366, height: 1024 });
  await mockApi(page, DATA);
  await unlock(page);
  await closePinsDrawer(page);
  await expect(page.locator("#uiVer")).toHaveText("v2027.01.01.10");
  return errors;
}

test.describe("HDT Pin Map v2027.01.01.10 Source / YouTube Channel search", () => {
  test("typing in the channel search narrows the list and clearing restores it", async ({ page }) => {
    const errors = await boot(page);
    await page.locator("#pinsDrawerToggle").click();
    await expect(page.locator("#filtersPanel")).toBeVisible();
    await page.locator("#srcTrigger").click();
    await expect(page.locator("#srcMenu")).toBeVisible();

    const search = page.locator("#srcChannelSearch");
    await expect(search).toBeVisible();
    await expect(search).toHaveAttribute("type", "search");
    await expect(search).toHaveAttribute("placeholder", "Search channels…");
    await expect(search).toHaveAttribute("aria-label", "Search YouTube channels");
    await expect(page.locator("#srcOptions")).toContainText("Big Truck Big Travels");
    await expect(page.locator("#srcOptions")).toContainText("Endless RVing");
    await expect(page.locator("#srcOptions")).toContainText("Switch It Up");
    const channelRows = page.locator("#srcOptions .src-tree");
    await expect(channelRows).not.toHaveCount(0);
    const channelCount = await channelRows.count();
    const channelNames = [];
    for (let i = 0; i < channelCount; i++) {
      const row = channelRows.nth(i);
      const name = await row.getAttribute("data-source");
      channelNames.push(name);
      await expect(row.locator(".src-parent .catdd-count")).toHaveText(/\(\d+\)/);
      const childCounts = row.locator(".src-child .catdd-count");
      const childCount = await childCounts.count();
      for (let c = 0; c < childCount; c++) {
        await expect(childCounts.nth(c)).toHaveText(/\(\d+\)/);
      }
    }
    expect(channelNames).toEqual(channelNames.slice().sort((a, b) => a.localeCompare(b)));
    await expectChannelCount(page, "Big Truck Big Travels", 1);
    fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
    await page.locator("#srcMenu").screenshot({ path: path.join("/opt/cursor/artifacts", "youtube-channel-counts.png") });
    await expectChannelCount(page, "Endless RVing", 2);
    await expectChannelCount(page, "Switch It Up", 1);

    await page.locator("#srcClear").click();
    await page.locator('#srcOptions input[aria-label="Endless RVing"]').check();
    await expect(page.locator("#srcTriggerLabel")).toContainText("Endless RVing");

    await search.fill("endless");
    await expect(page.locator('#srcOptions .src-tree[data-source="Endless RVing"]')).toBeVisible();
    await expect(page.locator('#srcOptions .src-tree[data-source="Big Truck Big Travels"]')).toBeHidden();
    await expect(page.locator('#srcOptions .src-tree[data-source="Switch It Up"]')).toBeHidden();
    await expectChannelCount(page, "Endless RVing", 2);
    await expect(page.locator('#srcOptions input[aria-label="Endless RVing"]')).toBeChecked();
    await expect(page.locator("#srcChannelSearchEmpty")).toBeHidden();

    await search.fill("zzzz-no-channel");
    await expect(page.locator("#srcChannelSearchEmpty")).toHaveText("No matching channels");
    await expect(page.locator("#srcChannelSearchEmpty")).toBeVisible();
    await expect(page.locator('#srcOptions .src-tree[data-source="Endless RVing"]')).toBeHidden();
    await expect(page.locator("#srcTriggerLabel")).toContainText("Endless RVing");

    await search.fill("");
    await expect(page.locator('#srcOptions .src-tree[data-source="Endless RVing"]')).toBeVisible();
    await expect(page.locator('#srcOptions .src-tree[data-source="Big Truck Big Travels"]')).toBeVisible();
    await expect(page.locator('#srcOptions .src-tree[data-source="Switch It Up"]')).toBeVisible();
    await expectChannelCount(page, "Big Truck Big Travels", 1);
    await expectChannelCount(page, "Endless RVing", 2);
    await expectChannelCount(page, "Switch It Up", 1);
    await expect(page.locator('#srcOptions input[aria-label="Endless RVing"]')).toBeChecked();
    await expect(page.locator("#srcChannelSearchEmpty")).toBeHidden();

    if ((await page.locator("#srcTrigger").getAttribute("aria-expanded")) === "true") {
      await page.locator("#srcTrigger").click();
    }
    await page.locator("#statusTrigger").click();
    await page.locator("#statusAll").click();
    if ((await page.locator("#statusTrigger").getAttribute("aria-expanded")) === "true") {
      await page.locator("#statusTrigger").click();
    }
    await page.locator("#srcTrigger").click();
    await expect(page.locator("#srcMenu")).toBeVisible();
    await expectChannelCount(page, "Endless RVing", 3);

    if ((await page.locator("#srcTrigger").getAttribute("aria-expanded")) === "true") {
      await page.locator("#srcTrigger").click();
    }
    await closePinsDrawer(page);
    await openMapFilters(page);
    await expect(page.locator("#mapFiltersPanel")).toBeVisible();
    const mapSearch = page.locator("#mapSrcChannelSearch");
    await expect(mapSearch).toHaveAttribute("placeholder", "Search channels…");
    await mapSearch.fill("switch");
    await expect(page.locator('#mapSourceFilters .map-filter-opt', { hasText: "Switch It Up" })).toBeVisible();
    await expect(page.locator('#mapSourceFilters .map-filter-opt', { hasText: "Endless RVing" })).toBeHidden();
    await mapSearch.fill("");
    await expect(page.locator('#mapSourceFilters .map-filter-opt', { hasText: "Endless RVing" })).toBeVisible();
    await expect(page.locator('#mapSourceFilters input[aria-label="Endless RVing"]')).toBeChecked();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
