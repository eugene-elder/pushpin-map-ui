const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  closePinsDrawer,
  revealMapPin,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const ARTIFACT_DIR = "/opt/cursor/artifacts";

const DATA = {
  pins: {
    updated_at: "2026-12-27T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Polish Ridge RV",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        notes: "Long pull-through with SupercalifragilisticexpialidociousUnbrokenNoteToken that must wrap inside the docked pane without clipping.",
        hdt_videos: [
          { id: "hdtvid00001", title: "HDT arrival loop", url: "https://www.youtube.com/watch?v=hdtvid00001", channel: "HDT Miles", published: "2026-11-01T12:00:00Z" },
        ],
        other_videos: [
          { id: "othvid00002", title: "Other channel walkthrough", url: "https://www.youtube.com/watch?v=othvid00002", channel: "Park Tours", published: "2026-11-08T12:00:00Z" },
        ],
        snapshot_url: "/tests/fixtures/turning-snapshot.png",
        access_geometry: {
          status: "pass",
          summary: "Pad and turn-in fit a 72 ft rig.",
          snapshot_url: "/tests/fixtures/turning-snapshot.png",
          entrance_lat: 31.0,
          entrance_lon: -99.0,
        },
      },
      {
        number: 2,
        place: "Quiet Polish Park",
        region: "OK",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 35.4,
        lon: -97.5,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize(viewport);
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await mockApi(page, DATA);
  await unlock(page);
  await closePinsDrawer(page);
  return errors;
}

async function openPin(page, key) {
  await revealMapPin(page, key);
  await page.locator('.mpin[data-key="' + key + '"]').click({ force: true });
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  return panel;
}

async function saveShot(page, name) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const dest = path.join(ARTIFACT_DIR, name);
  await page.screenshot({ path: dest, fullPage: false });
  return dest;
}

async function dragBy(page, locator, dx, dy) {
  const grip = await locator.boundingBox();
  if (!grip) throw new Error("Missing drag target");
  const startX = grip.x + Math.min(10, Math.max(2, grip.width / 2));
  const startY = grip.y + grip.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + dx, startY + dy, { steps: 10 });
  await page.mouse.up();
}

test.describe("HDT Pin Map v2026.12.28.13 pin detail polish", () => {
  test("desktop left dock shows Google Maps pins, Satellite label, wrap, Videos count, and resize edge", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.13");
    const panel = await openPin(page, "m1");
    await panel.getByRole("button", { name: "Left", exact: true }).click();
    await expect(panel).toHaveAttribute("data-dock", "left");

    const dir = panel.locator(".pin-details-primary-actions a.dirlink").first();
    const sat = panel.locator(".pin-details-primary-actions a.satlink");
    await expect(dir).toContainText("Directions");
    await expect(dir.locator(".gmaps-pin-badge")).toHaveCount(1);
    await expect(dir.locator("svg.gmaps-pin")).toHaveCount(1);
    await expect(dir.locator("svg.gmaps-pin path[fill='#EA4335']")).toHaveCount(1);
    await expect(sat).toHaveText("Satellite");
    await expect(sat.locator(".gmaps-pin-badge")).toHaveCount(1);
    await expect(sat.locator("svg.gmaps-pin")).toHaveCount(1);
    await expect(sat).not.toContainText("Satellite View");

    const wrap = await panel.locator(".notes").evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        whiteSpace: style.whiteSpace,
        overflowWrap: style.overflowWrap,
        minWidth: style.minWidth,
        maxWidth: style.maxWidth,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      };
    });
    expect(wrap.whiteSpace).toBe("normal");
    expect(wrap.overflowWrap).toBe("anywhere");
    expect(wrap.minWidth).toBe("0px");
    expect(wrap.scrollWidth).toBeLessThanOrEqual(wrap.clientWidth + 1);

    await expect(panel.locator('.pin-sec[data-section="videos"] .pin-sec-h')).toContainText("Videos (2)");
    const widthHandle = panel.locator("#pinDetailsWidth");
    await expect(widthHandle).toBeVisible();
    expect(await widthHandle.evaluate((el) => getComputedStyle(el).cursor)).toBe("col-resize");
    const before = await panel.boundingBox();
    await dragBy(page, widthHandle, 70, 0);
    const after = await panel.boundingBox();
    expect(after.width).toBeGreaterThan(before.width + 30);
    expect(after.width).toBeLessThanOrEqual(Math.floor(1366 * 0.60) + 2);

    await saveShot(page, "hdt-pin-map-desktop-left-dock.png");
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("desktop Float mode uses the full header as the drag bar and has no 6-dot grip", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    const panel = await openPin(page, "m1");
    await panel.getByRole("button", { name: "Float", exact: true }).click();
    await expect(panel).toHaveAttribute("data-dock", "float");
    await expect(panel.locator("#pinDetailsDrag")).toHaveCount(0);
    await expect(panel.locator("#pinDetailsHead")).toBeVisible();
    await expect(panel.locator("#pinDetailsHead")).not.toContainText("⋮⋮");
    await expect(panel.locator("#pinDetailsClose")).toBeVisible();

    const before = await panel.boundingBox();
    await dragBy(page, panel.locator("#pinDetailsHead"), -90, -50);
    const after = await panel.boundingBox();
    expect(Math.abs(after.x - before.x) + Math.abs(after.y - before.y)).toBeGreaterThan(20);

    await panel.getByRole("button", { name: "Left", exact: true }).click();
    await expect(panel).toHaveAttribute("data-dock", "left");
    await panel.getByRole("button", { name: "Float", exact: true }).click();
    await saveShot(page, "hdt-pin-map-desktop-float-header.png");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("right and bottom docks expose map-facing resize handles and persist size", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    const panel = await openPin(page, "m1");
    await panel.getByRole("button", { name: "Right", exact: true }).click();
    await expect(panel.locator("#pinDetailsWidth")).toBeVisible();
    expect(await panel.locator("#pinDetailsWidth").evaluate((el) => getComputedStyle(el).cursor)).toBe("col-resize");
    const rightBefore = await panel.boundingBox();
    await dragBy(page, panel.locator("#pinDetailsWidth"), -60, 0);
    const rightAfter = await panel.boundingBox();
    expect(rightAfter.width).toBeGreaterThan(rightBefore.width + 20);

    await panel.getByRole("button", { name: "Bottom", exact: true }).click();
    const heightHandle = panel.locator("#pinDetailsHeight");
    await expect(heightHandle).toBeVisible();
    expect(await heightHandle.evaluate((el) => getComputedStyle(el).cursor)).toBe("row-resize");
    const bottomBefore = await panel.boundingBox();
    await dragBy(page, heightHandle, 0, -50);
    const bottomAfter = await panel.boundingBox();
    expect(bottomAfter.height).toBeGreaterThan(bottomBefore.height + 20);
    expect(bottomAfter.height).toBeGreaterThanOrEqual(160);
    expect(bottomAfter.height).toBeLessThanOrEqual(Math.floor(1024 * 0.75) + 2);

    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapDetailsDockSize") || "null"));
    expect(saved).toBeTruthy();
    expect(saved.rightWidth).toBeGreaterThan(280);
    expect(saved.bottomHeight).toBeGreaterThan(160);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pins with no videos show Videos (0) in the collapsed header", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    const panel = await openPin(page, "m2");
    await expect(panel.locator('.pin-sec[data-section="videos"] .pin-sec-h')).toContainText("Videos (0)");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("iPhone 390x844 uses a bottom sheet and compact dock-position glyphs", async ({ page }) => {
    const errors = await boot(page, { width: 390, height: 844 });
    const panel = await openPin(page, "m1");
    await expect(panel).toHaveAttribute("data-dock", "bottom");
    await expect(panel.locator("#pinDetailsSheetHandle")).toBeVisible();
    for (const name of ["Float", "Left", "Right", "Bottom"]) {
      const btn = panel.getByRole("button", { name, exact: true });
      await expect(btn).toBeVisible();
      await expect(btn).toHaveAttribute("aria-label", name);
      await expect(btn).toHaveAttribute("title", name);
      await expect(btn.locator(".dock-glyph")).toBeVisible();
      await expect(btn.locator(".dock-label")).toBeHidden();
    }
    const box = await panel.boundingBox();
    expect(box.width).toBeGreaterThan(370);
    expect(box.y + box.height).toBeGreaterThan(700);
    await saveShot(page, "hdt-pin-map-iphone-dock-glyphs.png");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
