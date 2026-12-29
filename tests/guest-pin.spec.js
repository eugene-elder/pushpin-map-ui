const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  openAdminMenuControls,
  openPinsDrawer,
  attachConsoleGuard,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-23T12:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Green", hex: "#2e7d32", meaning: "Family" },
    ],
    pins: [
      {
        number: 1,
        place: "Guest Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        phone: "(435) 680-3101",
        hdt_videos: [
          {
            id: "vid-guest-1",
            title: "Guest Park walkthrough",
            url: "https://www.youtube.com/watch?v=guest1",
            channel: "HDT Driver",
            published: "2026-12-01",
          },
        ],
      },
    ],
  },
  watched: {},
};

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

async function mockThumbs(page) {
  await page.route("https://i.ytimg.com/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
}

async function captureWrites(page) {
  const writes = [];
  await page.route("https://pinmap-service.eugene-elder.workers.dev/watched", async (route) => {
    writes.push({ method: route.request().method(), body: route.request().postDataJSON() });
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ watched: { "vid-guest-1": { watched: true } } }),
    });
  });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/pin", async (route) => {
    writes.push({ method: route.request().method(), path: "pin", body: route.request().postDataJSON() });
    return route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({ error: "guest_read_only" }),
    });
  });
  return writes;
}

async function openGuestCard(page) {
  await openPinsDrawer(page);
  const card = page.locator('#list details.pin[data-pin="1"]');
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  await expect(card).toHaveJSProperty("open", true);
  return card;
}

test.describe("Guest PIN read-only UI", () => {
  test("guest PIN hides Edit Mode, shows the read-only badge, and stores watched locally", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page, DATA, null, { role: "guest" });
    await mockThumbs(page);
    const writes = await captureWrites(page);
    await unlock(page, { pin: "0000" });

    await expect(page.locator("#guestBadge")).toBeVisible();
    await expect(page.locator("#guestBadge")).toHaveText("Guest (read-only)");
    await expect(page.locator("#editModePill")).toHaveCount(0);
    await expect(page.locator("#list .edit-pin-btn")).toHaveCount(0);
    await expect(page.locator("#list .move-pin-btn")).toHaveCount(0);

    await openSettings(page);
    await expect(page.locator("#setAdminGroup")).toBeHidden();
    await expect(page.locator("#setEditModeGroup")).toBeHidden();
    await expect(page.locator("#setEditMode")).toBeHidden();
    await expect(page.locator("#setWarnGroup")).toBeHidden();
    await expect(page.locator("#setStartStatus")).toBeHidden();
    await page.evaluate(() => {
      const box = document.getElementById("setEditMode");
      box.checked = true;
      box.dispatchEvent(new Event("change"));
    });
    await page.locator("#setClose").click();
    await expect(page.locator("#editModePill")).toHaveCount(0);
    await expect(page.locator("#list .edit-pin-btn")).toHaveCount(0);
    await expect(page.locator("#list .move-pin-btn")).toHaveCount(0);

    const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem("pinmapSession")));
    expect(session.role).toBe("guest");

    const card = await openGuestCard(page);
    await expect(card.getByText("Watched checkmarks in guest mode are saved on this device only.")).toBeVisible();
    await expect(card.locator(".edit-pin-btn")).toHaveCount(0);
    await expect(card.locator(".move-pin-btn")).toHaveCount(0);
    await card.locator("#w_vid-guest-1").check();
    await expect(page.locator("#msg")).toHaveText("Saved on this device.");

    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapGuestWatched") || "{}"));
    expect(stored["vid-guest-1"].watched).toBe(true);
    expect(writes.filter((w) => w.method === "POST")).toEqual([]);

    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await expect(page.locator("#guestBadge")).toBeVisible();
    const again = await openGuestCard(page);
    await expect(again.locator("#w_vid-guest-1")).toBeChecked();
    expect(writes.filter((w) => String(w.path || "").includes("watched") || w.body)).toEqual([]);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("admin PIN keeps Edit Mode and server-backed watched toggles", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page, DATA, null, { role: "admin" });
    await mockThumbs(page);
    const writes = await captureWrites(page);
    const prefWrites = [];
    await page.route("https://pinmap-service.eugene-elder.workers.dev/preferences", async (route) => {
      prefWrites.push({ method: route.request().method(), body: route.request().postDataJSON() });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, preferences: (route.request().postDataJSON() || {}).preferences || {}, updated_at: "2026-12-25T16:00:00Z" }),
      });
    });
    await unlock(page, { pin: "1234" });

    await expect(page.locator("#guestBadge")).toBeHidden();
    const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem("pinmapSession")));
    expect(session.role).toBe("admin");

    await openAdminMenuControls(page);
    await expect(page.locator("#menuAdminBlock")).toBeVisible();
    await expect(page.locator("#setEditModeGroup")).toBeVisible();
    await expect(page.locator("#setWarnGroup")).toBeVisible();
    await expect(page.locator("#setStartStatus")).toBeVisible();
    await page.locator("#setEditMode").check();
    await expect(page.locator("#editModePill")).toHaveCount(0);
    await page.locator("#appMenuBtn").click();

    const card = await openGuestCard(page);
    await expect(card.locator(".edit-pin-btn")).toBeVisible();
    await expect(card.locator(".move-pin-btn")).toBeVisible();
    await expect(card.getByText("Watched checkmarks in guest mode are saved on this device only.")).toHaveCount(0);
    await card.locator("#w_vid-guest-1").check();
    await expect(page.locator("#msg")).toHaveText("Saved.");
    await expect.poll(() => prefWrites.filter((w) => w.method === "PATCH" && w.body && w.body.preferences && Array.isArray(w.body.preferences.watched_videos) && w.body.preferences.watched_videos.includes("vid-guest-1")).length).toBeGreaterThan(0);
    expect(writes.filter((w) => w.method === "POST" && w.body && w.body.id === "vid-guest-1")).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem("pinmapGuestWatched"))).toBeNull();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("unlock without a role stays admin for backwards compatibility", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page, DATA);
    await unlock(page);
    const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem("pinmapSession")));
    expect(session.role).toBe("admin");
    await expect(page.locator("#guestBadge")).toBeHidden();
    await openAdminMenuControls(page);
    await expect(page.locator("#setEditMode")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
