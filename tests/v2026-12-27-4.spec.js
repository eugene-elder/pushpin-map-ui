const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const {
  mockApi,
  mockRecalcMoved,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  assertTouchTargets,
  closePinsDrawer,
  revealMapPin,
  movePinCoordText,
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
        place: "Header Move Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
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
  await mockRecalcMoved(page, { posts: [] });
  await unlock(page);
  await closePinsDrawer(page);
  return errors;
}

async function enableEditMode(page) {
  await openSettings(page);
  await page.locator("#setEditMode").check();
  await expect(page.locator("#editModePill")).toBeVisible();
  await page.locator("#setClose").click();
  await expect(page.locator("#settingsDrawer.open")).toHaveCount(0);
}

async function startMove(page) {
  await revealMapPin(page, "m1");
  await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
  const detailsBtn = page.locator("#pinDetailsPanel .move-pin-btn");
  const tipBtn = page.locator("#mapTip .move-pin-btn");
  if (await detailsBtn.isVisible().catch(() => false)) await detailsBtn.click();
  else await tipBtn.click();
  await expect(page.locator("#movePinSave")).toBeVisible();
}

async function assertHeaderMovePill(page) {
  await expect(page.locator("#movePinBar")).toHaveCount(0);
  await expect(page.locator("#movePinTitle")).toHaveCount(0);
  await expect(page.locator("#movePinHint")).toHaveCount(0);
  await expect(page.locator("#movePinPreview")).toHaveCount(0);
  await expect(page.locator("#editModeGroup")).toHaveClass(/is-moving/);
  await expect(page.locator("#movePinCancel")).toBeVisible();
  await expect(page.locator("#movePinSave")).toBeVisible();
  await expect(page.locator("#editModePill")).toBeVisible();
  await expect(page.locator("#editModePill")).toHaveText("Edit Mode ON");

  const group = page.locator("#editModeGroup");
  const cancel = await page.locator("#movePinCancel").boundingBox();
  const save = await page.locator("#movePinSave").boundingBox();
  const pill = await page.locator("#editModePill").boundingBox();
  const header = await page.locator(".topbar").boundingBox();
  const box = await group.boundingBox();
  expect(cancel && save && pill && header && box).toBeTruthy();
  expect(cancel.x + cancel.width).toBeLessThanOrEqual(save.x + 1);
  expect(save.x + save.width).toBeLessThanOrEqual(pill.x + 1);
  expect(box.y).toBeGreaterThanOrEqual(header.y - 1);
  expect(box.y + box.height).toBeLessThanOrEqual(header.y + header.height + 2);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual((page.viewportSize() || { width: 0 }).width + 1);

  const border = await group.evaluate((el) => {
    const style = getComputedStyle(el);
    return { width: style.borderTopWidth, radius: style.borderRadius };
  });
  expect(parseFloat(border.width)).toBeGreaterThan(0);
  expect(parseFloat(border.width)).toBeLessThanOrEqual(2);

  const map = await page.locator("#mainLeaflet").boundingBox();
  expect(map.y + map.height).toBeGreaterThan((page.viewportSize() || { height: 0 }).height - 8);

  await assertTouchTargets(page, ["#movePinCancel", "#movePinSave", "#editModePill"]);
  await assertNoHorizontalOverflow(page);
}

async function saveShot(page, name) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const dest = path.join(ARTIFACT_DIR, name);
  await page.screenshot({ path: dest, fullPage: false });
  return dest;
}

test.describe("HDT Pin Map v2026.12.28.2 top-header Move Pin pill and client error log", () => {
  test("idle header shows only Edit Mode and hides Cancel/Save", async ({ page }) => {
    const errors = await boot(page, { width: 1280, height: 800 });
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.2");
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await expect(page.locator("#movePinCancel")).toBeHidden();
    await expect(page.locator("#movePinSave")).toBeHidden();
    await expect(page.locator("#editModePill")).toBeVisible();
    await expect(page.locator("#editModeGroup")).not.toHaveClass(/is-moving/);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("desktop 1280x800 groups Cancel, Save, and Edit Mode ON in the top header", async ({ page }) => {
    const errors = await boot(page, { width: 1280, height: 800 });
    await enableEditMode(page);
    await startMove(page);
    await assertHeaderMovePill(page);
    expect(await movePinCoordText(page)).toBe("Lat 31.000000 · Lon -99.000000");
    await saveShot(page, "hdt-pin-map-move-pin-desktop.png");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("tablet keeps the grouped Move Pin pill tappable in the header", async ({ page }) => {
    const errors = await boot(page, { width: 820, height: 1180 });
    await enableEditMode(page);
    await startMove(page);
    await assertHeaderMovePill(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("iPhone 390x844 groups Cancel, Save, and Edit Mode ON with no bottom bar", async ({ page }) => {
    const errors = await boot(page, { width: 390, height: 844 });
    await enableEditMode(page);
    await startMove(page);
    await assertHeaderMovePill(page);
    await saveShot(page, "hdt-pin-map-move-pin-iphone.png");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("move-pin save errors use the brief toast instead of a bottom bar", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
      await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
    });
    await mockApi(page, DATA);
    await page.route("https://pinmap-service.eugene-elder.workers.dev/api/pins/recalc-moved", async (route) => {
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          error: "bad_coordinates",
          message: "lat must be a finite JSON number between -90 and 90",
        }),
      });
    });
    await unlock(page);
    await closePinsDrawer(page);
    await enableEditMode(page);
    await startMove(page);
    const map = await page.locator("#mainLeaflet").boundingBox();
    await page.mouse.click(map.x + map.width * 0.62, map.y + map.height * 0.42);
    await page.locator("#movePinSave").click();
    await expect(page.locator("#movePinRecalcModal")).toBeVisible();
    await expect(page.locator("#movePinBar")).toHaveCount(0);
    await page.locator("#movePinRecalcOk").click();
    expect(errors.filter((e) => !/status of 400/.test(e)), errors.join("\n")).toEqual([]);
  });

  test("client error reporter posts failed writes and uncaught errors, and stays quiet when signed out", async ({ page }) => {
    const reports = [];
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
      await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
    });
    await mockApi(page, DATA);
    await page.route("https://pinmap-service.eugene-elder.workers.dev/client-error", async (route) => {
      reports.push({
        headers: route.request().headers(),
        body: route.request().postDataJSON(),
      });
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await page.route("https://pinmap-service.eugene-elder.workers.dev/api/pins/recalc-moved", async (route) => {
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ error: "upstream", message: "recalc failed" }),
      });
    });

    await page.goto("/app.html");
    await page.evaluate(() => {
      window.dispatchEvent(new ErrorEvent("error", { message: "signed-out boom", filename: "app.html" }));
    });
    await page.waitForTimeout(200);
    expect(reports).toHaveLength(0);

    await unlock(page);
    await closePinsDrawer(page);
    await enableEditMode(page);
    await startMove(page);
    const map = await page.locator("#mainLeaflet").boundingBox();
    await page.mouse.click(map.x + map.width * 0.62, map.y + map.height * 0.42);
    await page.locator("#movePinSave").click();
    await expect.poll(() => reports.length).toBeGreaterThan(0);
    const writeReport = reports.find((r) => r.body && r.body.path === "/api/pins/recalc-moved");
    expect(writeReport).toBeTruthy();
    expect(writeReport.headers.authorization).toBe("Bearer test-token");
    expect(writeReport.body.method).toBe("POST");
    expect(writeReport.body.status).toBe(502);
    expect(writeReport.body.app_version).toBe("v2026.12.28.2");
    expect(writeReport.body).toEqual(expect.objectContaining({
      path: "/api/pins/recalc-moved",
      method: "POST",
      status: 502,
      code: "upstream",
      message: "recalc failed",
      app_version: "v2026.12.28.2",
    }));

    await page.evaluate(() => {
      window.dispatchEvent(new ErrorEvent("error", { message: "header boom", filename: "app.html" }));
    });
    await expect.poll(() => reports.some((r) => r.body && r.body.code === "window_error")).toBeTruthy();
  });

  test("offline client errors queue in localStorage and flush after a signed-in reload", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
      await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
    });
    await mockApi(page, DATA);
    await mockRecalcMoved(page, { posts: [] });
    let failReports = true;
    const flushed = [];
    await page.route("https://pinmap-service.eugene-elder.workers.dev/client-error", async (route) => {
      if (failReports) {
        await route.abort("failed");
        return;
      }
      flushed.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await unlock(page);
    await page.evaluate(() => {
      window.dispatchEvent(new ErrorEvent("error", { message: "offline boom", filename: "app.html" }));
    });
    await expect.poll(async () => page.evaluate(() => localStorage.getItem("pinmap_pending_errors"))).toBeTruthy();
    const queued = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmap_pending_errors") || "[]"));
    expect(queued.length).toBeGreaterThan(0);
    expect(queued.length).toBeLessThanOrEqual(20);
    expect(queued[0].app_version).toBe("v2026.12.28.2");

    failReports = false;
    await page.reload();
    if (await page.locator("#signInPin").isVisible().catch(() => false)) await unlock(page);
    else await page.locator("#app").waitFor({ state: "visible" });
    await expect.poll(() => flushed.length).toBeGreaterThan(0);
    await expect.poll(async () => page.evaluate(() => localStorage.getItem("pinmap_pending_errors"))).toBeFalsy();
  });

  test("Mark as Visited markup stays in the visited map helper", async () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "assets", "visited-map.js"), "utf8");
    expect(src).toContain('b.textContent = on ? "Visited ✓" : "Mark as Visited";');
  });
});
