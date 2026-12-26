const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  closePinsDrawer,
  revealMapPin,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const ROUTED_PIN = {
  number: 1,
  place: "Traced Satellite Park",
  region: "TX",
  color: "Blue",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
  snapshot_url: "/tests/fixtures/turning-snapshot.png",
  access_geometry: {
    status: "pass",
    snapshot_url: "/tests/fixtures/turning-snapshot.png",
    entrance_lat: 31.0,
    entrance_lon: -99.0,
    route_segments: [
      { label: "From I-24 Westbound (Exit 11)", kind: "approach", direction: "westbound", highway: "I-24", distance_mi: 1.23, severity: "green", coords: [[30.99955, -99.00062], [30.99978, -99.00028], [31.0, -99.0]], note: "Take Exit 11 to the park entrance." },
    ],
  },
};

const SNAPSHOT_ONLY_PIN = {
  number: 2,
  place: "Snapshot Only Park",
  region: "TX",
  color: "Blue",
  status: "confirmed",
  fit_verified: true,
  lat: 32.2,
  lon: -97.4,
  is_rv_park: true,
  snapshot_url: "/tests/fixtures/turning-snapshot.png",
  access_geometry: {
    status: "tight",
    snapshot_url: "/tests/fixtures/turning-snapshot.png",
    entrance_lat: 32.2,
    entrance_lon: -97.4,
    notes: "Reviewed from satellite.",
  },
};

const LIVE_ONLY_PIN = {
  number: 3,
  place: "Live Only Park",
  region: "OK",
  color: "Blue",
  status: "confirmed",
  fit_verified: true,
  lat: 35.4,
  lon: -97.5,
  is_rv_park: true,
  access_geometry: {
    status: "pass",
    entrance_lat: 35.4,
    entrance_lon: -97.5,
    notes: "No snapshot on file.",
  },
};

function payload(pins) {
  return {
    pins: {
      updated_at: "2026-12-23T12:00:00Z",
      legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
      pins,
    },
    watched: {},
  };
}

async function boot(page, pins, opts = {}) {
  const errors = attachConsoleGuard(page);
  if (opts.viewport) await page.setViewportSize(opts.viewport);
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await mockApi(page, payload(pins));
  await unlock(page);
  await closePinsDrawer(page);
  if (opts.theme) {
    await openSettings(page);
    await page.locator("#setTheme").selectOption(opts.theme);
    await page.locator("#setClose").click();
    await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
  }
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.25.11");
  return errors;
}

async function openDesktopPin(page, key) {
  await revealMapPin(page, key);
  await page.locator(`.mpin[data-key="${key}"]`).click();
  await expect(page.locator("#pinDetailsPanel")).toBeVisible();
}

async function leafletBox(page) {
  return page.locator("#parkLeaflet").evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { width: box.width, height: box.height, tiles: el.querySelectorAll("img.leaflet-tile").length };
  });
}

test.describe("Tabbed satellite views in Pin Details", () => {
  test("defaults to Park Map when route_segments exist and keeps Leaflet sharp after tab switches", async ({ page }) => {
    const errors = await boot(page, [ROUTED_PIN, SNAPSHOT_ONLY_PIN, LIVE_ONLY_PIN], { viewport: { width: 1366, height: 1024 } });
    await openDesktopPin(page, "m1");
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel.getByRole("tab", { name: "Park Map" })).toBeVisible();
    await expect(panel.getByRole("tab", { name: "Approach" })).toBeVisible();
    await expect(panel.locator("#satTabLive")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(1);
    await expect(panel.locator("#pinDetailsSnapPane")).toBeHidden();

    await panel.getByRole("tab", { name: "Approach" }).click();
    await expect(panel.locator("#satTabSnapshot")).toHaveAttribute("aria-selected", "true");
    await expect(panel.locator(".sat-approach-preview")).toBeVisible();
    await expect(panel.locator(".sat-approach-preview polyline.approach-route")).toHaveCount(1);
    await expect(panel.locator(".sat-snap-cap")).toHaveText("Click to expand · Double-click for interactive map");
    await expect(page.locator("#parkLeaflet")).toBeHidden();

    await panel.getByRole("tab", { name: "Park Map" }).click();
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await expect.poll(async () => leafletBox(page)).toMatchObject({ width: expect.any(Number) });
    const live = await leafletBox(page);
    expect(live.width).toBeGreaterThan(80);
    expect(live.height).toBeGreaterThan(80);
    await expect.poll(async () => (await leafletBox(page)).tiles).toBeGreaterThan(0);
    await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(1);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("defaults to Approach when there is no traced path but a static preview exists", async ({ page }) => {
    const errors = await boot(page, [SNAPSHOT_ONLY_PIN], { viewport: { width: 1440, height: 900 } });
    await openDesktopPin(page, "m2");
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel.locator("#satTabSnapshot")).toHaveAttribute("aria-selected", "true");
    await expect(panel.locator(".sat-snap-btn")).toBeVisible();
    await expect(panel.locator(".sat-snap-btn img")).toHaveAttribute("src", /turning-snapshot\.png/);
    await expect(page.locator("#parkTurnNote")).toBeHidden();
    await expect(page.locator("#parkLeaflet")).toBeHidden();

    await panel.getByRole("tab", { name: "Park Map" }).click();
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await expect(page.locator("#parkTurnNote")).toHaveText("No approach route yet");
    const live = await leafletBox(page);
    expect(live.width).toBeGreaterThan(80);
    expect(live.height).toBeGreaterThan(80);
    await panel.getByRole("tab", { name: "Approach" }).click();
    await expect(panel.locator(".sat-snap-btn")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("shows the live map cleanly when neither route_segments nor a static preview exist", async ({ page }) => {
    const errors = await boot(page, [LIVE_ONLY_PIN], { viewport: { width: 1366, height: 1024 } });
    await openDesktopPin(page, "m3");
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel.locator(".sat-tabs")).toHaveCount(0);
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await expect(page.locator("#parkTurnNote")).toHaveText("No approach route yet");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  for (const dock of ["bottom", "left", "right", "float"]) {
    test(`tabbed satellite view stays usable in ${dock} dock`, async ({ page }) => {
      const errors = await boot(page, [SNAPSHOT_ONLY_PIN], { viewport: { width: 1366, height: 1024 } });
      await openDesktopPin(page, "m2");
      const panel = page.locator("#pinDetailsPanel");
      await panel.getByRole("button", { name: dock === "float" ? "Float" : dock[0].toUpperCase() + dock.slice(1) }).click();
      await expect(panel).toHaveAttribute("data-dock", dock);
      await expect(panel.locator("#satTabSnapshot")).toHaveAttribute("aria-selected", "true");
      await panel.getByRole("tab", { name: "Park Map" }).click();
      await expect(page.locator("#parkLeaflet")).toBeVisible();
      const live = await leafletBox(page);
      expect(live.width).toBeGreaterThan(60);
      expect(live.height).toBeGreaterThan(60);
      await assertNoHorizontalOverflow(page);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }

  for (const theme of [
    { name: "Sunlight", value: "day" },
    { name: "Night", value: "night" },
  ]) {
    test(`${theme.name} theme keeps tabbed satellite views readable`, async ({ page }) => {
      const errors = await boot(page, [ROUTED_PIN], { viewport: { width: 1366, height: 1024 }, theme: theme.value });
      await openDesktopPin(page, "m1");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme.value);
      const liveTab = page.locator("#satTabLive");
      const snapTab = page.locator("#satTabSnapshot");
      await expect(liveTab).toBeVisible();
      await expect(snapTab).toBeVisible();
      const liveBox = await liveTab.boundingBox();
      const snapBox = await snapTab.boundingBox();
      expect(liveBox.height).toBeGreaterThanOrEqual(44);
      expect(snapBox.height).toBeGreaterThanOrEqual(44);
      await snapTab.click();
      await expect(page.locator("#pinDetailsPanel .sat-snap-btn")).toBeVisible();
      await liveTab.click();
      await expect(page.locator("#parkLeaflet")).toBeVisible();
      await assertNoHorizontalOverflow(page);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }

  test("phone layout keeps the park map and list snapshot without a desktop tab bar", async ({ page }) => {
    const errors = await boot(page, [SNAPSHOT_ONLY_PIN], { viewport: { width: 390, height: 844 } });
    await revealMapPin(page, "m2");
    await page.locator('.mpin[data-key="m2"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();
    await expect(page.locator("#parkMapPanel")).toBeVisible();
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await expect(page.locator("#satTabLive")).toHaveCount(0);
    await page.locator("#pinsDrawerToggle").click();
    const card = page.locator('#list details.pin[data-pin="2"]');
    if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
    await expect(card.locator(".sat-snap-btn")).toBeVisible();
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
