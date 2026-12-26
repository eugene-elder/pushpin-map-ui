const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  closePinsDrawer,
  revealMapPin,
} = require("./helpers");

const APPROACH_PIN = {
  number: 32,
  place: "Duck Creek RV Park",
  region: "KY",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 37.021194,
  lon: -88.58759,
  is_rv_park: true,
  recommended_approach: {
    label: "Suggested Last-Mile Approach — verify posted signs",
    coords: [[37.011446, -88.578963], [37.01642, -88.591202], [37.021194, -88.58759]],
  },
  access_geometry: {
    status: "clean",
    notes: "Highway-to-entrance last-mile approaches from I-24.",
    entrance_lat: 37.021194,
    entrance_lon: -88.58759,
    route_segments: [
      {
        kind: "approach",
        label: "From I-24 Westbound (Exit 11)",
        direction: "westbound",
        highway: "I-24",
        distance_mi: 1.23,
        severity: "green",
        coords: [[37.011446, -88.578963], [37.01642, -88.591202], [37.021194, -88.58759]],
        note: "From I-24 Westbound, take Exit 11 to the Duck Creek RV Park entrance.",
      },
      {
        kind: "approach",
        label: "From I-24 Eastbound (Exit 11)",
        direction: "eastbound",
        highway: "I-24",
        distance_mi: 1.04,
        severity: "green",
        coords: [[37.016713, -88.598228], [37.0189, -88.5924], [37.021194, -88.58759]],
        note: "From I-24 Eastbound, take Exit 11 to the Duck Creek RV Park entrance.",
      },
      { kind: "entry", label: "Legacy entry", severity: "green", coords: [[37.021194, -88.58759], [37.0214, -88.5871]] },
      { kind: "interior", label: "Legacy interior", severity: "amber", coords: [[37.0214, -88.5871], [37.0216, -88.5866]] },
      { kind: "drive_through", label: "Legacy drive through", severity: "green", coords: [[37.0216, -88.5866], [37.0218, -88.5862]] },
      { kind: "exit", label: "Legacy exit", severity: "green", coords: [[37.0218, -88.5862], [37.0220, -88.5858]] },
    ],
    pads: [
      { label: "Site 12", length_ft: 72, type: "pull_through", coords: [[37.02135, -88.5872], [37.02135, -88.5869], [37.02115, -88.5869], [37.02115, -88.5872]] },
    ],
    swept_path: {
      status: "tight",
      tight_turns: [
        { lat: 37.01642, lon: -88.591202, severity: "tight", reason: "Exit ramp turn", approach_label: "From I-24 Westbound (Exit 11)" },
      ],
    },
  },
};

const SISTER_PIN = {
  number: 70,
  place: "Vanderburgh 4-H Center",
  region: "IN",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 38.09396,
  lon: -87.56244,
  is_rv_park: true,
  access_geometry: {
    status: "tight",
    entrance_lat: 38.09396,
    entrance_lon: -87.56244,
    route_segments: [
      {
        kind: "approach",
        label: "From US-41 Southbound",
        direction: "southbound",
        highway: "US-41",
        distance_mi: 1.04,
        severity: "green",
        coords: [[38.1036, -87.55422], [38.09383, -87.55589], [38.09396, -87.56244]],
        note: "From US-41 Southbound, turn west to the main north entrance.",
      },
      {
        kind: "approach",
        label: "From US-41 Northbound",
        direction: "northbound",
        highway: "US-41",
        distance_mi: 1.05,
        severity: "amber",
        coords: [[38.0842, -87.5541], [38.09383, -87.55589], [38.09396, -87.56244]],
        note: "From US-41 Northbound, turn west to the main north entrance.",
      },
    ],
  },
};

const DATA = {
  pins: {
    updated_at: "2026-12-24T14:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [APPROACH_PIN, SISTER_PIN],
  },
  watched: {},
};

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  if (viewport) await page.setViewportSize(viewport);
  await mockApi(page, DATA);
  await unlock(page, { keepDrawerClosed: true });
  await closePinsDrawer(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.25.12");
  await expect(page.locator("#mainLeaflet")).toBeVisible();
  return errors;
}

async function openPin(page, key) {
  await closePinsDrawer(page);
  await revealMapPin(page, key);
  await page.locator(`.mpin[data-key="${key}"]`).click({ force: true });
  await expect(page.locator("#parkMapPanel")).toBeVisible();
  await expect(page.locator("#parkLeaflet")).toBeVisible();
}

async function spyParkInvalidate(page) {
  await page.evaluate(() => {
    window.__parkInvalidate = 0;
    if (!parkLeaflet || parkLeaflet.__invalidateSpied) return;
    const orig = parkLeaflet.invalidateSize.bind(parkLeaflet);
    parkLeaflet.invalidateSize = function () {
      window.__parkInvalidate += 1;
      return orig.apply(this, arguments);
    };
    parkLeaflet.__invalidateSpied = true;
  });
}

async function expectApproachOverlays(page) {
  const park = page.locator("#parkLeaflet");
  await expect(page.locator("#turningOverlayToggle")).toHaveText("Approach");
  await expect(page.locator("#mainTurningToggle")).toHaveText("Approach Routes");
  await expect(park.locator("path.approach-route")).toHaveCount(2);
  await expect(park.locator("path.approach-route-a")).toHaveCount(1);
  await expect(park.locator("path.approach-route-b")).toHaveCount(1);
  await expect(park.locator("path.approach-line")).toHaveCount(0);
  await expect(park.locator("path.turn-seg-green, path.turn-seg-amber, path.turn-seg-red")).toHaveCount(0);
  expect(await park.locator(".approach-arrow").count()).toBeGreaterThanOrEqual(4);
  await expect(park.locator(".approach-route-label", { hasText: "From I-24 Westbound (Exit 11)" })).toHaveCount(1);
  await expect(park.locator(".approach-route-label", { hasText: "From I-24 Eastbound (Exit 11)" })).toHaveCount(1);
  await expect(park.locator(".tight-turn-marker")).toHaveCount(1);
  await expect(park.locator(".turn-entry-marker")).toHaveCount(0);
  await expect(park.locator(".park-entrance-dot")).toHaveCount(0);
  await expect(park.locator("path.turn-pad")).toHaveCount(1);
  await page.evaluate(() => {
    parkOverlayGroup.eachLayer((layer) => {
      if (layer && layer.openPopup && layer.options && String(layer.options.className || "").includes("approach-route-a")) layer.openPopup();
    });
  });
  await expect(page.locator("#parkLeaflet .leaflet-popup")).toContainText("From I-24 Westbound (Exit 11)");
  await expect(page.locator("#parkLeaflet .leaflet-popup")).toContainText("1.23 mi");
  await expect(page.locator("#parkLeaflet .leaflet-popup")).toContainText("take Exit 11");
  await page.evaluate(() => { if (parkLeaflet) parkLeaflet.closePopup(); });
}

async function expectFullscreenOverlay(page) {
  const metrics = await page.evaluate(() => {
    const panel = document.getElementById("parkMapPanel");
    const map = document.getElementById("parkLeaflet");
    const exit = document.getElementById("parkMapExitFullscreen");
    const style = getComputedStyle(panel);
    const box = panel.getBoundingClientRect();
    const mapBox = map.getBoundingClientRect();
    const exitBox = exit.getBoundingClientRect();
    return {
      position: style.position,
      top: style.top,
      right: style.right,
      bottom: style.bottom,
      left: style.left,
      zIndex: Number(style.zIndex || 0),
      widthRatio: box.width / window.innerWidth,
      heightRatio: box.height / window.innerHeight,
      mapHeight: mapBox.height,
      exitText: exit.textContent,
      exitVisible: exitBox.width >= 52 && exitBox.height >= 52 && getComputedStyle(exit).display !== "none",
      nativeFs: !!document.fullscreenElement,
      bodyOverflow: getComputedStyle(document.body).overflow,
      htmlClass: document.documentElement.classList.contains("park-map-fs"),
    };
  });
  expect(metrics.position).toBe("fixed");
  expect(metrics.zIndex).toBeGreaterThanOrEqual(1900);
  expect(metrics.widthRatio).toBeGreaterThanOrEqual(0.98);
  expect(metrics.heightRatio).toBeGreaterThanOrEqual(0.98);
  expect(metrics.mapHeight).toBeGreaterThan(180);
  expect(metrics.exitText).toBe("Exit Full Screen");
  expect(metrics.exitVisible).toBe(true);
  expect(metrics.nativeFs).toBe(false);
  expect(metrics.htmlClass).toBe(true);
  expect(metrics.bodyOverflow).toBe("hidden");
}

test.describe("HDT Pin Map v2026.12.25.12 Approach Routes and Full Screen park map", () => {
  test("Approach Routes toggle draws both highway approaches without legacy loops or recommended_approach duplicates", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    await openPin(page, "m32");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expectApproachOverlays(page);
    await page.locator("#pinDetailsPanel .zoom-park-btn").click();
    await expect(page.locator("#mainLeaflet path.approach-route")).toHaveCount(4);
    await expect(page.locator("#mainLeaflet path.approach-line")).toHaveCount(0);
    await expect(page.locator("#mainLeaflet path.turn-seg-green")).toHaveCount(0);
    await page.locator("#turningOverlayToggle").click();
    await expect(page.locator("#parkLeaflet path.approach-route")).toHaveCount(0);
    await expect(page.locator("#parkLeaflet path.turn-pad")).toHaveCount(1);
    await expect(page.locator("#parkLeaflet .turn-entry-marker")).toHaveCount(0);
    await expect(page.locator("#parkLeaflet .park-entrance-dot")).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  for (const viewport of [
    { name: "desktop", width: 1366, height: 1024 },
    { name: "iPhone 375", width: 375, height: 812 },
    { name: "iPhone 430", width: 430, height: 932 },
  ]) {
    test(`${viewport.name}: Full Screen uses a CSS overlay, Exit restores the embedded map, and Leaflet invalidateSize runs`, async ({ page }) => {
      const errors = await boot(page, viewport);
      await openPin(page, "m32");
      await expect(page.locator("#parkMapFullscreenBtn")).toBeVisible();
      await expect(page.locator("#parkMapFullscreenBtn")).toHaveText("Full Screen");
      await expect(page.locator("#parkOpenGoogleMaps")).toBeHidden();
      const embedded = await page.locator("#parkLeaflet").boundingBox();
      expect(embedded.height).toBeLessThan(viewport.height * 0.7);
      await spyParkInvalidate(page);
      await page.locator("#parkMapFullscreenBtn").scrollIntoViewIfNeeded();
      await page.locator("#parkMapFullscreenBtn").click();
      await expect(page.locator("#parkMapPanel")).toHaveClass(/park-map-fullscreen/);
      await expect(page.locator("#parkMapExitFullscreen")).toBeVisible();
      const gmaps = page.locator("#parkOpenGoogleMaps");
      await expect(gmaps).toBeVisible();
      await expect(gmaps).toHaveAttribute("aria-label", "Open in Google Maps");
      await expect(gmaps).toHaveAttribute("title", "Open in Google Maps");
      await expect(gmaps).toHaveAttribute("target", "_blank");
      await expect(gmaps).toHaveAttribute("rel", "noopener noreferrer");
      await expect(gmaps.locator("svg")).toHaveCount(1);
      await expect(gmaps).toHaveText("");
      const gmapsBox = await gmaps.boundingBox();
      expect(gmapsBox).toBeTruthy();
      expect(gmapsBox.x).toBeGreaterThanOrEqual(0);
      expect(gmapsBox.y).toBeGreaterThanOrEqual(0);
      expect(gmapsBox.x + gmapsBox.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(gmapsBox.y + gmapsBox.height).toBeLessThanOrEqual(viewport.height + 1);
      expect(gmapsBox.width).toBeGreaterThanOrEqual(44);
      expect(gmapsBox.height).toBeGreaterThanOrEqual(44);
      const gmapsHref = await gmaps.getAttribute("href");
      expect(gmapsHref).toMatch(/^https:\/\/www\.google\.com\/maps\/@-?\d+\.\d+,-?\d+\.\d+,\d+z\/data=!3m1!1e3$/);
      await expectFullscreenOverlay(page);
      await expect.poll(async () => page.evaluate(() => window.__parkInvalidate)).toBeGreaterThan(0);
      const entered = await page.evaluate(() => window.__parkInvalidate);
      await expectApproachOverlays(page);

      if (viewport.width >= 768) {
        await page.keyboard.press("Escape");
      } else {
        await page.locator("#parkMapExitFullscreen").click();
      }
      await expect(page.locator("#parkMapPanel")).not.toHaveClass(/park-map-fullscreen/);
      await expect(page.locator("#parkMapExitFullscreen")).toBeHidden();
      await expect(page.locator("#parkMapFullscreenBtn")).toBeVisible();
      await expect.poll(async () => page.evaluate(() => window.__parkInvalidate)).toBeGreaterThan(entered);
      const restored = await page.locator("#parkLeaflet").boundingBox();
      expect(restored.height).toBeLessThan(viewport.height * 0.7);
      if (viewport.width >= 768) {
        await expect(page.locator("#pinDetailsPanel #parkMapPanel")).toHaveCount(1);
        await page.locator("#parkMapFullscreenBtn").click();
        await expect(page.locator("#parkMapExitFullscreen")).toBeVisible();
        await page.locator("#parkMapExitFullscreen").click();
        await expect(page.locator("#parkMapPanel")).not.toHaveClass(/park-map-fullscreen/);
        await page.locator("#parkMapFullscreenBtn").click();
        await expect(page.locator("#parkMapPanel")).toHaveClass(/park-map-fullscreen/);
        await page.evaluate(() => closePinDetails());
        await expect(page.locator("#parkMapPanel")).toBeHidden();
        await expect(page.locator("html")).not.toHaveClass(/park-map-fs/);
      } else {
        await page.locator("#parkMapFullscreenBtn").click();
        await expect(page.locator("#parkMapExitFullscreen")).toBeVisible();
        await page.evaluate(() => {
          const pin = document.querySelector('.mpin[data-key="m70"]');
          pin.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
        await expect(page.locator("#parkMapPanel")).not.toHaveClass(/park-map-fullscreen/);
        await expect(page.locator("#parkMapTitle")).toContainText("Vanderburgh 4-H Center");
      }
      await assertNoHorizontalOverflow(page);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
});
