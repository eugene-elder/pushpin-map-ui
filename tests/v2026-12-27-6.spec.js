const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  openPinsDrawer,
  closePinsDrawer,
  openSettings,
  showAllStatuses,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const DATA = {
  pins: {
    updated_at: "2026-12-27T20:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 12,
        place: "Highway 35 Overflow Lot",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.1,
        lon: -99.1,
        is_rv_park: true,
        nearest: "Exit 35 / 512-555-0135",
        videos: [{ id: "vid-12", title: "Highway 35 walkthrough", published: "2026-12-20" }],
      },
      {
        number: 135,
        place: "Cedar Ridge RV",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.2,
        lon: -99.2,
        is_rv_park: true,
        videos: [{ id: "vid-135", title: "Cedar Ridge", published: "2026-12-18" }],
      },
      {
        number: 35,
        place: "Exact Pin Park",
        region: "OK",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 35.4,
        lon: -97.5,
        is_rv_park: true,
        videos: [{ id: "vid-35", title: "Exact Pin Park", published: "2026-12-01" }],
      },
      {
        number: 64,
        label: "B64",
        place: "Boondock Sixty Four",
        region: "NM",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 34.0,
        lon: -106.0,
        is_rv_park: false,
        videos: [{ id: "vid-b64", title: "Boondock Sixty Four", published: "2026-11-01" }],
      },
    ],
    stay_away: [
      {
        id: "SA9",
        name: "Steep Trap Lot",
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
      id: "COE77",
      facility_id: "77",
      name: "Lakeview COE Camp",
      state: "TX",
      status: "open",
      lat: 31.4,
      lon: -98.4,
    },
  ],
  plotted_count: 1,
  total_count: 1,
};

const VIEWPORTS = [
  { name: "iPhone", width: 390, height: 844 },
  { name: "Tablet", width: 1024, height: 768 },
  { name: "Desktop", width: 1440, height: 900 },
];

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize(viewport);
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await mockApi(page, DATA, COE, { role: "viewer" });
  await unlock(page, { keepDrawerClosed: true });
  await showAllStatuses(page);
  await closePinsDrawer(page);
  return errors;
}

async function assertUnobstructed(page, selector) {
  const loc = page.locator(selector);
  await expect(loc).toBeVisible();
  const box = await loc.boundingBox();
  expect(box, selector + " should have a bounding box").toBeTruthy();
  expect(box.width).toBeGreaterThan(40);
  expect(box.height).toBeGreaterThan(24);
  const points = [
    [box.x + box.width / 2, box.y + box.height / 2],
    [box.x + 10, box.y + box.height / 2],
    [box.x + box.width - 10, box.y + box.height / 2],
  ];
  for (const [x, y] of points) {
    const hit = await page.evaluate(
      ([px, py, sel]) => {
        const el = document.elementFromPoint(px, py);
        const target = document.querySelector(sel);
        if (!el || !target) return false;
        return el === target || target.contains(el) || !!(el.closest && el.closest(sel));
      },
      [x, y, selector]
    );
    expect(hit, selector + " should receive pointer events at " + x + "," + y).toBe(true);
  }
}

async function firstListPinText(page) {
  const card = page.locator("#list details.pin").first();
  await expect(card).toBeVisible();
  return (await card.innerText()).replace(/\s+/g, " ");
}

test.describe("HDT Pin Map v2026.12.29.14 search bar and pin-number search", () => {
  test("version is v2026.12.29.14", async ({ page }) => {
    await boot(page, { width: 1280, height: 800 });
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.14");
    await expect(page.locator("#q")).toHaveAttribute("placeholder", "Search place, park, #pin, state, video");
  });

  for (const viewport of VIEWPORTS) {
    test(`Report Stay Away is off the main screen and search stays clear on ${viewport.name}`, async ({ page }) => {
      const errors = await boot(page, viewport);
      await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.14");
      await expect(page.locator("#mapReportStayAwayBtn")).toHaveCount(0);
      await expect(page.locator(".topbar button", { hasText: "Report Stay Away" })).toHaveCount(0);
      await expect(page.locator(".map-quick button", { hasText: "Report Stay Away" })).toHaveCount(0);
      await expect(page.locator("#mapSearch")).toBeVisible();
      await assertUnobstructed(page, "#mapSearch");

      await page.locator("#mapSearch").click();
      await page.locator("#mapSearch").fill("typing check");
      await expect(page.locator("#mapSearch")).toHaveValue("typing check");
      await page.locator("#mapSearch").fill("");

      await openPinsDrawer(page);
      await expect(page.locator("#q")).toBeVisible();
      await expect(page.locator("#q")).toHaveAttribute("placeholder", "Search place, park, #pin, state, video");
      await expect.poll(async () => {
        const box = await page.locator("#q").boundingBox();
        return box ? box.x : -1;
      }).toBeGreaterThanOrEqual(0);
      await assertUnobstructed(page, "#q");
      await page.locator("#q").click();
      await page.locator("#q").fill("visible typing");
      await expect(page.locator("#q")).toHaveValue("visible typing");
      await page.locator("#q").fill("");

      await openSettings(page);
      await expect(page.locator("#setReportStayAwayBtn")).toBeVisible();
      await page.locator("#setClose").click();
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }

  test("typing 35 or #35 finds Pin #35 at the top of the results", async ({ page }) => {
    const errors = await boot(page, { width: 1280, height: 800 });
    await openPinsDrawer(page);

    await page.locator("#q").fill("35");
    await expect(page.locator("#list details.pin").first()).toContainText("Exact Pin Park");
    const plainFirst = await firstListPinText(page);
    expect(plainFirst, "35 should rank Pin 35 first").toMatch(/35\.\s*Exact Pin Park/);
    await expect(page.locator("#list")).toContainText("Highway 35 Overflow Lot");

    for (const query of ["#35", "pin 35"]) {
      await page.locator("#q").fill(query);
      await expect(page.locator("#list details.pin").first()).toContainText("Exact Pin Park");
      const first = await firstListPinText(page);
      expect(first, query + " should rank Pin 35 first").toMatch(/35\.\s*Exact Pin Park/);
      await expect(page.locator("#list details.pin")).toHaveCount(1);
      await expect(page.locator("#list")).not.toContainText("Highway 35 Overflow Lot");
    }

    await page.locator("#q").fill("B64");
    await expect(page.locator("#list details.pin").first()).toContainText("Boondock Sixty Four");

    await page.locator("#q").fill("SA9");
    await expect(page.locator('#mainLeaflet .mpin[data-key="s0"], #usmap .mpin[data-key="s0"]')).toHaveCount(1);

    await closePinsDrawer(page);
    await page.locator("#mapSearch").fill("#35");
    await expect(page.locator("#q")).toHaveValue("#35");
    await openPinsDrawer(page);
    await expect(page.locator("#list details.pin").first()).toContainText("Exact Pin Park");

    expect(errors, errors.join("\n")).toEqual([]);
  });
});
