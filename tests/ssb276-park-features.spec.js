const { test, expect } = require("@playwright/test");
const { mockApi, acceptDisclaimerIfOpen, dismissRigWizardIfOpen, dismissLaunchSplash } = require("./helpers");

const feat = (label) => ({ source_label: label || "Park website", source_url: "https://example.com/park", checked_at: "2027-01-02T10:00:00Z" });
const DATA = {
  pins: {
    updated_at: "2027-01-02T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      { number: 1, place: "Feature Park", region: "TX", color: "Blue", status: "confirmed", fit_verified: true, lat: 31.0, lon: -99.0, is_rv_park: true, site_type: "rv_park", location_type: "commercial_rv_park",
        features: { dog_park: feat("Driver"), pool: feat(), laundry: feat("Admin") } },
      { number: 2, place: "Nearby Dog Park Stop", region: "TX", color: "Blue", status: "confirmed", fit_verified: true, lat: 31.2, lon: -99.2, is_rv_park: true, site_type: "rv_park", location_type: "commercial_rv_park",
        features: { showers: feat() }, nearby_dog_park: { value: "yes", distance_mi: 1.4, source_label: "OpenStreetMap", source_url: "https://www.openstreetmap.org/way/1", checked_at: "2027-01-02T10:00:00Z" } },
      { number: 3, place: "Plain Stop", region: "TX", color: "Blue", status: "confirmed", fit_verified: true, lat: 31.4, lon: -99.4, is_rv_park: true, site_type: "rv_park", location_type: "commercial_rv_park",
        features: { pool: false, wifi: { value: false } } },
    ],
  },
  watched: {},
};

async function signIn(page) {
  await page.goto("/app.html");
  await dismissLaunchSplash(page);
  const email = page.locator("#signInEmail");
  await email.waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
  if (await email.isVisible().catch(() => false)) await email.fill("driver@example.com");
  const pin = page.locator("#signInPin");
  await pin.waitFor({ state: "visible" });
  await pin.fill("1234");
  await page.locator("#signInSubmit").click();
  const gate = page.locator("#disclaimerGate");
  await gate.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
  if (await gate.isVisible().catch(() => false)) {
    await page.locator("#disclaimerCheck").check({ force: true });
    await page.locator("#disclaimerAgree").click({ force: true });
    await gate.waitFor({ state: "hidden" });
  }
  await page.locator("#app").waitFor({ state: "visible" });
  await acceptDisclaimerIfOpen(page);
  await dismissRigWizardIfOpen(page);
  const toggle = page.locator("#pinsDrawerToggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click().catch(() => {});
}

async function boot(page, viewport) {
  if (viewport) await page.setViewportSize(viewport);
  const posts = [];
  await mockApi(page, DATA);
  // Admin session (the shared mock answers email sign-in as a read-only viewer).
  await page.route("https://pinmap-service.eugene-elder.workers.dev/auth/login", async (route) => {
    const reqBody = route.request().postDataJSON() || {};
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ token: "test-token", expires_at: Date.now() + 12 * 60 * 60 * 1000, role: "admin", user: { id: "acct-1", first_name: "Admin", email: reqBody.email || "admin@example.com", role: "admin", account_role: "super_admin" }, account_role: "super_admin" }) });
  });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/pin", async (route) => {
    const body = route.request().postDataJSON();
    posts.push(body);
    const cur = DATA.pins.pins.find((p) => p.number === body.number) || {};
    const upd = Object.assign({}, cur, body.updates || {});
    if (body.updates && Array.isArray(body.updates.features)) {
      upd.features = {};
      body.updates.features.forEach((k) => { upd.features[k] = (cur.features && cur.features[k]) || feat("Admin"); });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, pin: upd, updated_at: "2027-01-02T12:30:00Z" }) });
  });
  await signIn(page);
  return posts;
}

async function openCard(page, n) {
  const card = page.locator('#list details.pin[data-pin="' + n + '"]');
  await card.waitFor({ state: "attached" });
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  return card;
}

test("pin cards show only true features, plus nearby dog park note; never false", async ({ page }) => {
  await boot(page);
  const c1 = await openCard(page, 1);
  await expect(c1.locator(".park-feature-chip")).toHaveText(["Dog park", "Pool", "Laundry"]);
  await expect(c1.locator(".park-feature-chip").first()).toHaveAttribute("title", "Source: Driver report");
  const c2 = await openCard(page, 2);
  await expect(c2.locator(".park-feature-chip")).toHaveText(["Showers"]);
  await expect(c2.locator(".park-feature-nearby")).toHaveText("Public dog park nearby");
  const c3 = await openCard(page, 3);
  await expect(c3.locator(".park-features")).toHaveCount(0);
  await expect(c3.locator(".park-feature-nearby")).toHaveCount(0);
  const txt = await page.locator("#list").innerText();
  expect(txt).not.toMatch(/Wi-Fi/);
});

test("Features filter shows only pins with every checked feature", async ({ page }) => {
  await boot(page);
  const sec = page.locator("#featuresFilterSection");
  await expect(sec).toHaveCount(1);
  await expect(sec.locator(".pin-sec-label")).toHaveText("Features");
  await sec.locator('input[data-feature-filter="dog_park"]').check();
  await expect(page.locator("#list details.pin")).toHaveCount(1);
  await expect(page.locator('#list details.pin[data-pin="1"]')).toHaveCount(1);
  await sec.locator('input[data-feature-filter="pool"]').check();
  await expect(page.locator("#list details.pin")).toHaveCount(1);
  await sec.locator('input[data-feature-filter="dog_park"]').uncheck();
  await expect(page.locator("#list details.pin")).toHaveCount(1);
  await sec.locator('input[data-feature-filter="laundry"]').check();
  await expect(page.locator("#list details.pin")).toHaveCount(1);
  await page.locator("#filterResetBtn").click();
  await expect(page.locator("#list details.pin")).toHaveCount(3);
});

test("edit form has the feature checkbox group with one info button and saves checked features", async ({ page }) => {
  const posts = await boot(page);
  await page.evaluate(() => { editModeOn = true; const p = DATA.pins.find((x) => x.number === 2); openEditPin(p); });
  await expect(page.locator("#editPinModal")).toBeVisible();
  const group = page.locator("#editFeaturesGroup");
  await expect(group).toHaveCount(1);
  await expect(group.locator("input[type=checkbox]")).toHaveCount(17);
  await expect(group.locator(".park-features-info")).toHaveCount(1);
  await expect(group.locator("#editFeature_showers")).toBeChecked();
  await expect(group.locator("#editFeature_dog_park")).not.toBeChecked();
  await group.locator(".park-features-info").click();
  await expect(group.locator(".park-features-pop")).toBeVisible();
  await group.locator("#editFeature_dog_park").check();
  await group.locator("#editFeature_wifi").check();
  await page.locator("#editPinSave").click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].updates.features.sort()).toEqual(["dog_park", "showers", "wifi"]);
});

test("personal add-pin form has the same feature group and sends checked features", async ({ page }) => {
  await boot(page);
  const sent = [];
  await page.route("https://pinmap-service.eugene-elder.workers.dev/personal-pins", async (route) => {
    if (route.request().method() === "POST") {
      const b = route.request().postDataJSON();
      sent.push(b);
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ ok: true, pin: Object.assign({ id: "pp1" }, b) }) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ personal_pins: [] }) });
  });
  await page.evaluate(() => openPersonalPinModal(null));
  const group = page.locator("#personalFeaturesGroup");
  await expect(group).toHaveCount(1);
  await expect(group.locator("input[type=checkbox]")).toHaveCount(17);
  await expect(group.locator(".park-features-info")).toHaveCount(1);
  await group.locator("#personalFeature_pool").check();
  const body = await page.evaluate(() => personalPinFormBody());
  expect(body.features).toEqual(["pool"]);
});

const VIEWS = [
  ["iPhone", { width: 390, height: 844 }],
  ["tablet", { width: 820, height: 1180 }],
  ["Windows desktop", { width: 1366, height: 1024 }],
];
for (const [name, vp] of VIEWS) {
  for (const theme of ["night", "day"]) {
    test("info buttons are placed and not overlapping: " + name + " " + theme, async ({ page }) => {
      await boot(page, vp);
      await page.evaluate((t) => { document.documentElement.setAttribute("data-theme", t); }, theme);
      const card = await openCard(page, 1);
      const check = async (scope) => {
        return page.evaluate((sel) => {
          const root = sel ? document.querySelector(sel) : document;
          const btns = Array.prototype.filter.call(root.querySelectorAll(".info-i"), (b) => b.offsetParent !== null && b.getClientRects().length);
          const bad = [];
          btns.forEach((b) => {
            if (!b.isConnected || !b.parentElement) bad.push("orphan");
            const r = b.getBoundingClientRect();
            if (r.width < 8 || r.height < 8) bad.push("tiny");
          });
          for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
            const a = btns[i].getBoundingClientRect(), c = btns[j].getBoundingClientRect();
            if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) bad.push("overlap");
          }
          const ours = root.querySelectorAll(".park-features-info").length;
          return { bad, ours, total: btns.length };
        }, scope);
      };
      const inCard = await check('#list details.pin[data-pin="1"]');
      expect(inCard.bad).toEqual([]);
      expect(inCard.ours).toBeGreaterThan(0);
      const filt = await check("#featuresFilterSection");
      expect(filt.bad).toEqual([]);
      expect(filt.ours).toBe(1);
      await page.evaluate(() => openPersonalPinModal(null));
      const pf = await check("#personalPinModal");
      expect(pf.bad).toEqual([]);
      expect(pf.ours).toBe(1);
      await page.evaluate(() => closePersonalPinModal());
      await page.evaluate(() => { const p = DATA.pins.find((x) => x.number === 1); editModeOn = true; openEditPin(p); });
      const ef = await check("#editPinModal");
      expect(ef.bad).toEqual([]);
      expect(ef.ours).toBe(1);
    });
  }
}
