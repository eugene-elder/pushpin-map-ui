const { test, expect, devices, webkit } = require("@playwright/test");
const fs = require("fs");
const h = require("./helpers");
const live = JSON.parse(fs.readFileSync("/tmp/ds-live-data.json", "utf8"));

function sharedPin(collection, key) {
  const row = live.shared.find((x) => x.collection === collection && String(x.pin_key) === String(key));
  const p = JSON.parse(row.lite_json);
  if (row.geometry_json) {
    const g = JSON.parse(row.geometry_json);
    for (const k of ["access_geometry", "bridges", "recommended_approach"]) if (k in g) p[k] = g[k];
  }
  if (row.collection === "btbt_pins") p.layer = "btbt";
  return p;
}

async function boot(page) {
  await h.mockApi(page, null, null, { role: "admin" });
  await page.goto("/app.html?zoombar=" + Date.now());
  await h.dismissLaunchSplash(page);
  await h.enterPin(page, "1234");
  await h.acceptDisclaimerIfOpen(page);
  await h.dismissRigWizardIfOpen(page);
  await page.locator("#app").waitFor({ state: "visible" });
}

async function openPin(page, pin, kind) {
  await page.evaluate(({ pin, kind }) => {
    const record = kind === "personal" ? normalizePersonalPin(pin) : kind === "corps" ? normCoePark(pin, 0) : pin;
    openPinDetails(record);
  }, { pin, kind });
  await expect(page.locator("#pinDetailsPanel")).toBeVisible();
}

async function barInfo(page) {
  return page.evaluate(() => {
    const bar = document.querySelector("#pinDetailsPanel .pin-details-action-bar");
    const items = bar ? [...bar.children].map((n) => {
      const r = n.getBoundingClientRect();
      const label = n.querySelector(".pin-action-label");
      return {
        label: label ? label.textContent.trim() : n.textContent.trim(),
        icon: !!n.querySelector(".pin-action-icon svg"),
        h: Math.round(r.height),
        top: Math.round(r.top),
      };
    }) : [];
    return {
      items,
      tiny: document.querySelectorAll("#pinDetailsPanel .pin-details-title-row .zoom-park-btn, #pinDetailsPanel .pin-details-title-row .mark-visited-btn").length,
      call: (document.querySelector("#pinDetailsPanel a.coe-call") || {}).textContent || "",
    };
  });
}

test.describe("iPhone 13", () => {
  test("one tap on Zoom to Park zooms and shows no tooltip", async () => {
    const browser = await webkit.launch({ headless: true, channel: "webkit" });
    const context = await browser.newContext({ ...devices["iPhone 13"], baseURL: "http://127.0.0.1:4356", serviceWorkers: "block" });
    const page = await context.newPage();
    try {
    await boot(page);
    await openPin(page, sharedPin("pins", "238"));
    const before = await page.evaluate(() => mainLeaflet.getZoom());
    const info = await barInfo(page);
    expect(info.items.map((i) => i.label)).toEqual(["Directions", "Satellite", "Zoom to Park", "Mark as Visited"]);
    expect(info.items.every((i) => i.icon)).toBe(true);
    expect(new Set(info.items.map((i) => i.h)).size).toBe(1);
    const tops = [...new Set(info.items.map((i) => i.top))];
    expect(tops.length).toBe(2);
    expect(info.tiny).toBe(0);
    expect(info.call).toContain("Call");

    await page.locator("#pinDetailsPanel .zoom-park-btn").tap();
    await page.waitForTimeout(500);
    const after = await page.evaluate(() => {
      const tip = document.getElementById("pinDetailsActionTip");
      const panel = document.getElementById("pinDetailsPanel");
      return {
        zoom: mainLeaflet.getZoom(),
        tipVisible: !!(tip && !tip.classList.contains("hidden")),
        panelHidden: panel.classList.contains("hidden") || panel.hidden,
        center: mainLeaflet.getCenter(),
      };
    });
    expect(after.zoom).toBeGreaterThan(before + 2);
    expect(after.tipVisible).toBe(false);
    expect(after.panelHidden).toBe(true);
    expect(after.center.lat).toBeGreaterThan(35);
    expect(after.center.lat).toBeLessThan(37);
    } finally {
      await browser.close();
    }
  });

  test("Mark as Visited does not show a hover tooltip on touch", async () => {
    const browser = await webkit.launch({ headless: true, channel: "webkit" });
    const context = await browser.newContext({ ...devices["iPhone 13"], baseURL: "http://127.0.0.1:4356", serviceWorkers: "block" });
    const page = await context.newPage();
    try {
    await boot(page);
    await openPin(page, sharedPin("pins", "238"));
    await page.locator("#pinDetailsPanel .mark-visited-btn").tap();
    await page.waitForTimeout(300);
    const tipVisible = await page.evaluate(() => {
      const tip = document.getElementById("pinDetailsActionTip");
      return !!(tip && !tip.classList.contains("hidden"));
    });
    expect(tipVisible).toBe(false);
    } finally {
      await browser.close();
    }
  });
});

test("tablet and desktop zoom to park", async ({ browser }) => {
  for (const view of [
    { name: "tablet", viewport: { width: 1024, height: 1180 }, hasTouch: true },
    { name: "desktop", viewport: { width: 1366, height: 900 } },
  ]) {
    const context = await browser.newContext({ viewport: view.viewport, hasTouch: !!view.hasTouch, serviceWorkers: "block" });
    const page = await context.newPage();
    await boot(page);
    await openPin(page, sharedPin("pins", "238"));
    const info = await barInfo(page);
    expect(info.items.map((i) => i.label)).toEqual(["Directions", "Satellite", "Zoom to Park", "Mark as Visited"]);
    expect(new Set(info.items.map((i) => i.top)).size).toBe(1);
    const before = await page.evaluate(() => mainLeaflet.getZoom());
    const btn = page.locator("#pinDetailsPanel .zoom-park-btn");
    if (view.hasTouch) await btn.tap();
    else await btn.click();
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => mainLeaflet.getZoom());
    expect(after, view.name).toBeGreaterThan(before + 2);
    await context.close();
  }
});

test("personal pin action bar hides Mark as Visited", async ({ page }) => {
  await boot(page);
  const row = live.personal.find((x) => x.user_id === "admin");
  const personal = Object.assign(JSON.parse(row.pin_json), { id: row.id, is_personal: true, layer: "personal" });
  await openPin(page, personal, "personal");
  const info = await barInfo(page);
  expect(info.items.map((i) => i.label)).not.toContain("Mark as Visited");
  expect(info.items.some((i) => i.label === "Zoom to Park")).toBe(true);
});
