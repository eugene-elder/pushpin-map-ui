const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  revealMapPin,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

function pin(extra) {
  return Object.assign(
    {
      number: extra.number,
      place: extra.place,
      region: extra.region || "TX",
      color: "Blue",
      status: "confirmed",
      fit_verified: true,
      lat: extra.lat,
      lon: extra.lon,
      is_rv_park: true,
    },
    extra
  );
}

const SAT_PIN = pin({
  number: 13,
  place: "Four Sisters Ranch",
  lat: 31.0,
  lon: -99.0,
  access_geometry: {
    status: "tight",
    summary: "Fit overlay from satellite.",
    satellite_image: "satellite/pin-13.webp",
  },
});

const FALLBACK_PIN = pin({
  number: 14,
  place: "Snapshot Fallback Park",
  lat: 32.2,
  lon: -97.4,
  access_geometry: {
    status: "pass",
    snapshot_url: "satellite/pin-14.webp",
  },
});

const HTTPS_PIN = pin({
  number: 15,
  place: "Https Snapshot Park",
  lat: 33.1,
  lon: -96.8,
  access_geometry: {
    satellite_image: "https://example.test/sat/pin-15.webp",
  },
});

const MISSING_PIN = pin({
  number: 16,
  place: "Missing Satellite Park",
  lat: 34.0,
  lon: -95.5,
  access_geometry: {
    status: "needs_visual_review",
    satellite_image: "satellite/missing.webp",
  },
});

function payload(pins) {
  return {
    pins: {
      updated_at: "2026-12-21T12:00:00Z",
      legend: [{ color: "Blue", hex: "#1565c0" }],
      pins,
    },
    watched: {},
  };
}

async function mockTiles(page) {
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
}

async function boot(page, pins, satelliteHandler) {
  const errors = attachConsoleGuard(page);
  await mockTiles(page);
  await mockApi(page, payload(pins));
  const fetches = { satellite: 0, files: [] };
  await page.route("https://pinmap-service.eugene-elder.workers.dev/satellite/**", async (route) => {
    fetches.satellite += 1;
    const url = new URL(route.request().url());
    fetches.files.push(url.pathname);
    const auth = route.request().headers()["authorization"] || "";
    if (auth !== "Bearer test-token") {
      return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "no_session" }) });
    }
    if (satelliteHandler) return satelliteHandler(route, url, fetches);
    if (url.pathname.endsWith("/missing.webp")) {
      return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found" }) });
    }
    return route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await page.route("https://example.test/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await unlock(page);
  return { errors, fetches };
}

async function openCard(page, number) {
  await revealMapPin(page, "m" + number);
  const marker = page.locator(`.mpin[data-key="m${number}"]`);
  await marker.scrollIntoViewIfNeeded();
  await marker.click();
  if (await page.locator("#rigAlert.open").count()) await page.locator("#rigAlertDismiss").click();
  const card = page.locator(`#list details.pin[data-pin="${number}"]`);
  await expect(card).toBeVisible();
  return card;
}

test.describe("Satellite fit-view thumbnails", () => {
  test("satellite_image loads through the authenticated worker and opens a lightbox", async ({ page }) => {
    const { errors, fetches } = await boot(page, [SAT_PIN]);
    const card = await openCard(page, 13);
    await expect(card.locator(".sat-snap-cap")).toHaveText("Click to expand · Double-click for interactive map");
    const thumb = card.locator(".sat-snap-btn");
    await expect(thumb).toBeVisible();
    await expect(thumb.locator("img")).toHaveAttribute("src", /^blob:/);
    const box = await thumb.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(fetches.files).toContain("/satellite/pin-13.webp");
    await thumb.click();
    const lightbox = page.locator("#satLightbox");
    await expect(lightbox).toBeVisible();
    await expect(page.locator("#satLightboxImg")).toHaveAttribute("src", /^blob:/);
    const close = page.locator("#satLightboxClose");
    await expect(close).toHaveText("×");
    const closeBox = await close.boundingBox();
    expect(closeBox.height).toBeGreaterThanOrEqual(48);
    expect(closeBox.width).toBeGreaterThanOrEqual(48);
    await close.click();
    await expect(lightbox).toBeHidden();
    await thumb.click();
    await expect(lightbox).toBeVisible();
    await page.locator("#satLightbox").click({ position: { x: 8, y: 8 } });
    await expect(lightbox).toBeHidden();
    await thumb.click();
    await expect(lightbox).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(lightbox).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("snapshot_url is used when satellite_image is absent", async ({ page }) => {
    const { errors, fetches } = await boot(page, [FALLBACK_PIN]);
    const card = await openCard(page, 14);
    await expect(card.locator(".sat-snap-btn img")).toHaveAttribute("src", /^blob:/);
    expect(fetches.files).toContain("/satellite/pin-14.webp");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("https satellite_image renders directly without a worker image fetch", async ({ page }) => {
    const { errors, fetches } = await boot(page, [HTTPS_PIN]);
    const card = await openCard(page, 15);
    await expect(card.locator(".sat-snap-btn img")).toHaveAttribute("src", "https://example.test/sat/pin-15.webp");
    expect(fetches.satellite).toBe(0);
    await card.locator(".sat-snap-btn").click();
    await expect(page.locator("#satLightbox")).toBeVisible();
    await expect(page.locator("#satLightboxImg")).toHaveAttribute("src", "https://example.test/sat/pin-15.webp");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("missing satellite images hide cleanly with no broken image icon", async ({ page }) => {
    const { errors } = await boot(page, [MISSING_PIN]);
    const card = await openCard(page, 16);
    await expect(card.locator(".access-card")).toBeVisible();
    await expect(card.locator(".sat-snap")).toBeHidden();
    await expect(card.locator(".sat-snap-btn img")).toBeHidden();
    const unexpected = errors.filter((text) => !/Failed to load resource: the server responded with a status of 404/.test(text));
    expect(unexpected, unexpected.join("\n")).toEqual([]);
  });

  test("reopening a pin reuses the cached blob URL", async ({ page }) => {
    const { errors, fetches } = await boot(page, [SAT_PIN]);
    const card = await openCard(page, 13);
    await expect(card.locator(".sat-snap-btn img")).toHaveAttribute("src", /^blob:/);
    const first = fetches.satellite;
    await page.locator("#list").click({ position: { x: 4, y: 4 } });
    await openCard(page, 13);
    await expect(page.locator('#list details.pin[data-pin="13"] .sat-snap-btn img')).toHaveAttribute("src", /^blob:/);
    expect(fetches.satellite).toBe(first);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("tablet sunlight thumbnail stays tappable with no overflow", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 1024 });
    const { errors } = await boot(page, [SAT_PIN]);
    const card = await openCard(page, 13);
    await expect(card.locator(".sat-snap-btn")).toBeVisible();
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
