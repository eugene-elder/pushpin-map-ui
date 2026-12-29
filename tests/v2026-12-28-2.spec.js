const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const {
  mockApi,
  unlock,
  openAppMenu,
  attachConsoleGuard,
} = require("./helpers");

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const US_STICKER_CODES = ["AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY"];
const SHOWCASE = ["AK", "NY", "TX", "MI", "WI", "MT", "NV", "UT", "FL", "LA", "VT", "SD", "GA", "AL", "MS", "IN", "CA", "AZ", "WA", "CO"];

const DATA = {
  pins: {
    updated_at: "2026-12-28T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [{
      number: 1,
      place: "Test Park",
      region: "TX",
      color: "Blue",
      meaning: "Locations",
      status: "confirmed",
      fit_verified: true,
      lat: 31.0,
      lon: -99.0,
      is_rv_park: true,
    }],
  },
  watched: {},
};

async function openVisitedMap(page) {
  const btn = page.locator("#visitedMapBtn");
  if (await btn.isVisible()) await btn.click();
  else {
    await openAppMenu(page);
    await page.locator("#menuVisitedMap").click();
  }
  await expect(page.locator("#visitedMapView")).toBeVisible();
  await expect(page.locator("#visitedMapSvg")).toBeVisible();
}

async function bootVisited(page, visited) {
  const errors = attachConsoleGuard(page);
  await mockApi(page, Object.assign({}, DATA, { user_preferences: { visited_states: visited || [] } }));
  await unlock(page, { keepDrawerClosed: true });
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.12");
  await openVisitedMap(page);
  return errors;
}

test("V2 Bold RV sticker assets exist and load", async ({ page }) => {
  for (const code of US_STICKER_CODES) {
    const file = path.join(__dirname, "..", "assets", "state-stickers", code + ".webp");
    expect(fs.existsSync(file), file).toBeTruthy();
    expect(fs.statSync(file).size).toBeGreaterThan(400);
    const res = await page.request.get("/assets/state-stickers/" + code + ".webp");
    expect(res.status(), code).toBe(200);
    const body = await res.body();
    expect(body.length, code).toBeGreaterThan(400);
    expect(body.subarray(0, 4).toString("ascii"), code).toBe("RIFF");
    expect(body.subarray(8, 12).toString("ascii"), code).toBe("WEBP");
  }
  const dcFile = path.join(__dirname, "..", "assets", "state-stickers", "DC.svg");
  expect(fs.existsSync(dcFile), dcFile).toBeTruthy();
  const dcRes = await page.request.get("/assets/state-stickers/DC.svg");
  expect(dcRes.status()).toBe(200);
  expect((await dcRes.body()).toString("utf8")).toContain("<svg");
});

test("unvisited states stay muted and visited states get clipped V2 sticker fills", async ({ page }) => {
  const errors = await bootVisited(page, ["TX"]);
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="CA"]')).toHaveClass(/unvisited/);
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="CA"]')).toHaveAttribute("fill", "#d5dbe3");
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="TX"]')).toHaveClass(/visited/);
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="TX"]')).toHaveClass(/vm-art/);
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="TX"]')).toHaveAttribute("fill", "url(#vm-sticker-TX)");
  await expect(page.locator("#vm-sticker-TX")).toHaveCount(1);
  await expect(page.locator("#vm-sticker-TX")).toHaveAttribute("patternUnits", "userSpaceOnUse");
  await expect(page.locator("#vm-sticker-TX image")).toHaveAttribute("preserveAspectRatio", "xMidYMid slice");
  await expect(page.locator("#vm-sticker-TX image")).toHaveAttribute("href", "assets/state-stickers/TX.webp");
  const art = await page.evaluate(() => window.getStateStickerArtwork("TX"));
  expect(art).toBe("assets/state-stickers/TX.webp");
  const dc = await page.evaluate(() => window.getStateStickerArtwork("DC"));
  expect(dc).toBe("assets/state-stickers/DC.svg");
  const custom = await page.evaluate(() => {
    window.customStatePhotoMap.TX = "assets/state-stickers/CA.webp";
    return window.getStateStickerArtwork("TX");
  });
  expect(custom).toBe("assets/state-stickers/CA.webp");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("tapping a state applies sticker artwork, crisp border, and pop-in class", async ({ page }) => {
  const errors = await bootVisited(page, []);
  await page.locator('#visitedMapSvg .vm-shape[data-code="CO"]').click();
  const co = page.locator('#visitedMapSvg .vm-shape[data-code="CO"]');
  await expect(co).toHaveClass(/visited/);
  await expect(co).toHaveClass(/vm-art/);
  await expect(co).toHaveClass(/vm-sticker-pop/);
  await expect(co).toHaveAttribute("fill", "url(#vm-sticker-CO)");
  const stroke = await co.evaluate((el) => getComputedStyle(el).strokeWidth);
  expect(Number.parseFloat(stroke)).toBeGreaterThan(2);
  await expect(page.locator('#visitedMapSvg .vm-label-pill[data-code="CO"]')).toHaveAttribute("visibility", "visible");
  await page.locator('#visitedMapSvg .vm-shape[data-code="CO"]').click();
  await expect(co).toHaveClass(/unvisited/);
  await expect(co).toHaveAttribute("fill", "#d5dbe3");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("My Visited Map tap-to-toggle, zoom, pan, and reset still work with sticker fills", async ({ page }) => {
  const errors = await bootVisited(page, ["TX"]);
  await expect(page.locator("#visitedMapSvg")).toHaveAttribute("viewBox", "0 0 1000 780");
  await page.locator("#visitedZoomIn").click();
  await page.locator("#visitedZoomIn").click();
  const zoomed = await page.locator("#visitedMapSvg").getAttribute("viewBox");
  expect(Number(String(zoomed).split(/\s+/)[2])).toBeLessThan(1000);

  await page.locator('#visitedMapSvg .vm-shape[data-code="TX"]').click();
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="TX"]')).toHaveClass(/unvisited/);
  await page.locator('#visitedMapSvg .vm-hit[data-code="RI"]').click();
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="RI"]')).toHaveClass(/visited/);
  await expect(page.locator('#visitedMapSvg .vm-shape[data-code="RI"]')).toHaveAttribute("fill", "url(#vm-sticker-RI)");

  await page.locator("#visitedMapSvg").hover();
  await page.mouse.wheel(0, -240);
  const wheeledW = Number(String(await page.locator("#visitedMapSvg").getAttribute("viewBox")).split(/\s+/)[2]);
  expect(wheeledW).toBeLessThan(Number(String(zoomed).split(/\s+/)[2]));

  const box = await page.locator("#visitedMapSvg").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 8 });
  await page.mouse.up();
  const panned = await page.locator("#visitedMapSvg").getAttribute("viewBox");
  expect(panned).not.toBe(zoomed);

  await page.locator("#visitedZoomReset").click();
  await expect(page.locator("#visitedMapSvg")).toHaveAttribute("viewBox", "0 0 1000 780");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("showcase sticker map screenshots with Great Lakes and requested visited states", async ({ page }) => {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const errors = await bootVisited(page, SHOWCASE);
  await expect(page.locator("#visitedMapCounter")).toContainText(SHOWCASE.length + " of 50 States");
  for (const code of SHOWCASE) {
    await expect(page.locator('#visitedMapSvg .vm-shape[data-code="' + code + '"]')).toHaveAttribute("fill", "url(#vm-sticker-" + code + ")");
    await expect(page.locator("#vm-sticker-" + code + " image")).toHaveAttribute("href", "assets/state-stickers/" + code + ".webp");
    await expect(page.locator("#vm-sticker-" + code + " image")).toHaveAttribute("preserveAspectRatio", "xMidYMid slice");
  }
  const miRings = await page.locator('#visitedMapSvg .vm-shape[data-code="MI"]').getAttribute("d");
  expect((miRings.match(/M/g) || []).length).toBeGreaterThanOrEqual(2);
  await page.waitForTimeout(500);
  await page.locator("#visitedMapView").screenshot({ path: path.join(ARTIFACT_DIR, "visited_map_v2_stickers_overview.png") });

  await page.evaluate(() => {
    const svg = document.getElementById("visitedMapSvg");
    svg.setAttribute("viewBox", "470 345 230 175");
  });
  await page.waitForTimeout(250);
  await page.locator("#visitedMapView").screenshot({ path: path.join(ARTIFACT_DIR, "visited_map_v2_stickers_great_lakes_northeast.png") });
  for (const code of ["MI", "WI", "NY", "VT"]) {
    await expect(page.locator('#visitedMapSvg .vm-shape[data-code="' + code + '"]')).toHaveAttribute("fill", "url(#vm-sticker-" + code + ")");
  }
  expect(errors, errors.join("\n")).toEqual([]);
});
