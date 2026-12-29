const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  openSettings,
  closePinsDrawer,
} = require("./helpers");

const ROOT = path.join(__dirname, "..");

const FAMILY_PIN = {
  number: 11,
  place: "Sister's Driveway",
  region: "TX",
  color: "Green",
  meaning: "Family",
  location_type: "friend",
  status: "confirmed",
  fit_verified: true,
  lat: 31.1,
  lon: -99.1,
  is_rv_park: false,
  address: "100 Oak Lane, Austin TX",
  phone: "512-555-0199",
  notes: "Park along the fence. Dogs are friendly.",
  website: "https://example-family.test/",
  videos: [{ id: "vid-family", title: "Family walkthrough", published: "2026-12-01" }],
  train_noise: true,
  fees: { items: [{ name: "Nightly", amount: "$40" }] },
  hookups: { electric: "30A", water: "yes", sewer: "no" },
  driveway_level: "Needs blocks",
  overhead_clearance: "Watch branches",
  overhead_clearance_note: "Oak limb over the pad",
  gate_code: "2468",
};

const FRIEND_PIN = {
  number: 12,
  place: "Mike's Place",
  region: "OK",
  color: "Orange",
  meaning: "Friends",
  location_type: "friend",
  status: "confirmed",
  fit_verified: true,
  lat: 32.2,
  lon: -98.2,
  notes: "Call when you turn off the highway.",
};

const PARK_PIN = {
  number: 21,
  place: "Lakeside RV Resort",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  location_type: "commercial_rv_park",
  status: "confirmed",
  fit_verified: true,
  lat: 31.4,
  lon: -97.8,
  is_rv_park: true,
  website: "https://www.example-park.test/",
  videos: [{ id: "vid-park", title: "Park walkthrough", published: "2026-12-01" }],
  fees: { items: [{ name: "Nightly full hookup", amount: "$65" }] },
  hookups: { electric: "50A", water: "yes", sewer: "at_site" },
};

const FAMCAMP_PIN = {
  number: 31,
  place: "Fort Hood Family Camp",
  region: "TX",
  color: "Green",
  meaning: "Family",
  location_type: "military_famcamp",
  status: "confirmed",
  fit_verified: true,
  lat: 31.13,
  lon: -97.78,
  is_rv_park: true,
};

const PERSONAL_FAMILY_PIN = {
  id: "pp-family-1",
  is_personal: true,
  visibility: "private",
  personal_label: "Personal — Only visible to you",
  label: "Mom's Driveway",
  place: "Mom's Driveway",
  person: "Mom",
  region: "TX",
  color: "Green",
  meaning: "Family",
  tags: ["family"],
  location_type: "friend",
  lat: 31.25,
  lon: -99.15,
  notes: "Park by the barn.",
  phone: "512-555-0144",
  hookups: { electric: "30A", water: "yes", sewer: "no" },
  driveway_level: "Yes",
  overhead_clearance: "Clear",
  gate_code: "7788",
};

const PERSONAL_VISITED_PIN = {
  id: "pp-visited-1",
  is_personal: true,
  visibility: "private",
  personal_label: "Personal — Only visible to you",
  label: "Lake Stay",
  place: "Lake Stay",
  region: "TX",
  color: "Visited",
  meaning: "Visited",
  tags: ["visited"],
  location_type: "friend",
  lat: 31.3,
  lon: -99.3,
  notes: "Weekend stop.",
};

const DATA = {
  pins: {
    updated_at: "2026-12-28T16:00:00Z",
    legend: [
      { color: "Green", hex: "#2e7d32", meaning: "Family" },
      { color: "Orange", hex: "#ef6c00", meaning: "Friends" },
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
    ],
    pins: [FAMILY_PIN, FRIEND_PIN, PARK_PIN, FAMCAMP_PIN],
  },
  watched: {},
  personal_pins: [PERSONAL_FAMILY_PIN, PERSONAL_VISITED_PIN],
};

const VIEWPORTS = [
  { name: "Desktop", width: 1440, height: 900, layout: "desktop" },
  { name: "Tablet", width: 1024, height: 768, layout: "tablet" },
  { name: "Phone", width: 390, height: 844, layout: "phone" },
];

async function mockPinApi(page, opts) {
  const captured = { posts: [], personalWrites: [] };
  const personalPins = JSON.parse(JSON.stringify((opts && opts.personalPins) || DATA.personal_pins || []));
  await mockApi(page, Object.assign({}, DATA, { personal_pins: personalPins }), null, { role: (opts && opts.role) || "admin" });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/pin", async (route) => {
    const body = route.request().postDataJSON();
    captured.posts.push(body);
    const current = DATA.pins.pins.find((p) => p.number === body.number) || {};
    const updated = Object.assign({}, current, body.updates || {});
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, pin: updated, updated_at: "2026-12-28T16:30:00Z" }),
    });
  });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/personal-pins**", async (route) => {
    const req = route.request();
    const method = req.method();
    const url = new URL(req.url());
    const body = method === "GET" ? {} : (req.postDataJSON() || {});
    if (method === "POST" && url.pathname.endsWith("/personal-pins")) {
      const pin = Object.assign({}, PERSONAL_FAMILY_PIN, body, {
        id: "pp-new-" + (personalPins.length + 1),
        place: body.place || body.label,
        is_personal: true,
      });
      personalPins.push(pin);
      captured.personalWrites.push({ method, path: url.pathname, body });
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ ok: true, pin }) });
    }
    const match = /\/personal-pins\/([^/]+)$/.exec(url.pathname);
    if (match && method === "PUT") {
      const id = decodeURIComponent(match[1]);
      const current = personalPins.find((p) => String(p.id) === id) || {};
      const pin = Object.assign({}, current, body, { id, is_personal: true });
      const idx = personalPins.findIndex((p) => String(p.id) === id);
      if (idx >= 0) personalPins[idx] = pin;
      captured.personalWrites.push({ method, path: url.pathname, body });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, pin }) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found" }) });
  });
  return captured;
}

async function boot(page, viewport, opts) {
  if (viewport) await page.setViewportSize(viewport);
  const errors = attachConsoleGuard(page);
  const captured = await mockPinApi(page, opts);
  await unlock(page, { keepDrawerClosed: true });
  await closePinsDrawer(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.15");
  return { errors, captured };
}

async function openPin(page, number) {
  await page.evaluate((n) => {
    const pin = allPins().find((p) => Number(p.number) === n);
    if (!pin) throw new Error("pin missing " + n);
    openPinDetails(pin);
  }, number);
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  return panel;
}

async function openPersonalPin(page, id) {
  await page.evaluate((pinId) => {
    const pin = allPins().find((p) => String(p.id) === pinId);
    if (!pin) throw new Error("personal pin missing " + pinId);
    openPinDetails(pin);
  }, id);
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  return panel;
}

async function ffLayout(page) {
  return page.evaluate(() => {
    const panel = document.getElementById("pinDetailsPanel");
    const styles = panel ? getComputedStyle(panel) : null;
    return {
      kind: panel && panel.getAttribute("data-pin-kind"),
      flagged: !!(panel && panel.classList.contains("pin-family-friend")),
      layout: styles ? styles.getPropertyValue("--ff-layout").trim() : "",
      screen: document.documentElement.dataset.ffScreen || "",
    };
  });
}

test.describe("HDT Pin Map v2026.12.29.15 Family & Friends view", () => {
  test("ships three scoped Family & Friends stylesheets", () => {
    const html = fs.readFileSync(path.join(ROOT, "app.html"), "utf8");
    const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    expect(html).toBe(indexHtml);
    for (const name of ["desktop", "tablet", "phone"]) {
      const css = fs.readFileSync(path.join(ROOT, "css", "family-friends-" + name + ".css"), "utf8");
      expect(html).toContain("css/family-friends-" + name + ".css");
      const rules = css.split("}").map((chunk) => chunk.trim()).filter((chunk) => chunk && !chunk.startsWith("/*") && chunk.includes("{"));
      for (const rule of rules) {
        const selector = rule.slice(0, rule.indexOf("{"));
        if (selector.includes("@media") || selector.includes("@supports")) continue;
        expect(selector, name + " selector must stay scoped: " + selector).toMatch(/pin-family-friend|data-pin-kind="family-friend"/);
      }
    }
    expect(html).toContain('media="(min-width: 1101px)"');
    expect(html).toContain('media="(min-width: 768px) and (max-width: 1100px)"');
    expect(html).toContain('media="(max-width: 767px)"');
  });

  for (const viewport of VIEWPORTS) {
    test(`${viewport.name} loads the matching Family & Friends stylesheet only on Family/Friends pins`, async ({ page }) => {
      const { errors } = await boot(page, viewport);
      const sheets = await page.evaluate(() => [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.getAttribute("href")));
      expect(sheets).toEqual(expect.arrayContaining([
        "css/family-friends-desktop.css",
        "css/family-friends-tablet.css",
        "css/family-friends-phone.css",
      ]));

      const family = await openPin(page, 11);
      await expect(family).toHaveClass(/pin-family-friend/);
      await expect(family).toHaveAttribute("data-pin-kind", "family-friend");
      const familyLayout = await ffLayout(page);
      expect(familyLayout.layout).toBe(viewport.layout);
      expect(familyLayout.screen).toBe(viewport.layout);
      await expect(family.locator(".pin-details-title")).toContainText("Sister's Driveway");
      await expect(family.locator(".pin-details-loc")).toContainText("TX");
      await expect(family.locator(".ff-address")).toContainText("100 Oak Lane");
      await expect(family.locator("a.dirlink").first()).toContainText("Directions");
      await expect(family.locator(".pin-details-sat")).toContainText("Satellite View");
      await expect(family.locator("a.coe-call")).toContainText("512-555-0199");
      await expect(family.locator(".ff-notes")).toContainText("Park along the fence");
      await expect(family.locator(".pin-details-nearby")).toContainText("Nearby Locations");
      await expect(family.locator(".mark-visited-btn")).toBeVisible();

      await page.locator("#pinDetailsClose").click();
      const park = await openPin(page, 21);
      await expect(park).not.toHaveClass(/pin-family-friend/);
      await expect(park).not.toHaveAttribute("data-pin-kind", "family-friend");
      const parkLayout = await ffLayout(page);
      expect(parkLayout.flagged).toBe(false);
      expect(parkLayout.layout).toBe("");
      await expect(park.locator('.pin-sec[data-section="fees"]')).toBeVisible();
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }

  test("hides commercial RV-park sections on Family & Friends pins and keeps them on regular parks", async ({ page }) => {
    const { errors } = await boot(page, { width: 1440, height: 900 });
    const family = await openPin(page, 11);
    await expect(family.locator('.pin-sec[data-section="fees"]')).toHaveCount(0);
    await expect(family.locator('.pin-sec[data-section="approach"]')).toHaveCount(0);
    await expect(family.locator('.pin-sec[data-section="videos"]')).toHaveCount(0);
    await expect(family.locator(".report-stay-away-btn")).toHaveCount(0);
    await expect(family.locator(".train-tracks-btn")).toHaveCount(0);
    await expect(family.locator("a[href*='youtube']")).toHaveCount(0);
    await expect(family.getByText("Fees")).toHaveCount(0);
    await expect(family.getByText("Report Stay Away")).toHaveCount(0);

    await page.locator("#pinDetailsClose").click();
    const park = await openPin(page, 21);
    await expect(park.locator('.pin-sec[data-section="fees"]')).toBeVisible();
    await expect(park.locator('.pin-sec[data-section="approach"]')).toBeVisible();
    await expect(park.locator('.pin-sec[data-section="videos"]')).toBeVisible();
    await expect(park.locator(".report-stay-away-btn")).toBeVisible();

    await page.locator("#pinDetailsClose").click();
    const famcamp = await openPin(page, 31);
    await expect(famcamp).not.toHaveClass(/pin-family-friend/);
    await expect(famcamp.locator('.pin-sec[data-section="fees"]')).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("shows optional hookups and moochdocking fields, hides unset clutter, and saves edits", async ({ page }) => {
    const { errors, captured } = await boot(page, { width: 1366, height: 1024 });
    const family = await openPin(page, 11);
    await expect(family.locator(".ff-mooch")).toContainText("Electric");
    await expect(family.locator(".ff-mooch")).toContainText("30A");
    await expect(family.locator(".ff-mooch")).toContainText("Water");
    await expect(family.locator(".ff-mooch")).toContainText("Yes");
    await expect(family.locator(".ff-mooch")).toContainText("Sewer");
    await expect(family.locator(".ff-mooch")).toContainText("No");
    await expect(family.locator(".ff-mooch")).toContainText("Is the driveway level?");
    await expect(family.locator(".ff-mooch")).toContainText("Needs blocks");
    await expect(family.locator(".ff-mooch")).toContainText("Overhead clearance");
    await expect(family.locator(".ff-mooch")).toContainText("Watch branches");
    await expect(family.locator(".ff-mooch")).toContainText("Oak limb over the pad");
    await expect(family.locator(".ff-mooch")).toContainText("Gate code");
    await expect(family.locator(".ff-mooch")).toContainText("2468");

    await page.locator("#pinDetailsClose").click();
    const friend = await openPin(page, 12);
    await expect(friend.locator(".ff-mooch")).toHaveCount(0);
    await expect(friend.locator("a.coe-call")).toHaveCount(0);
    await expect(friend.locator(".ff-notes")).toContainText("Call when you turn off the highway.");

    await openSettings(page);
    await page.locator("#setEditMode").check();
    await page.locator("#setClose").click();
    await expect(page.locator("#editModePill")).toHaveCount(0);
    const editing = await openPin(page, 12);
    await editing.locator(".edit-pin-btn").click();
    await expect(page.locator("#editPinModal")).toBeVisible();
    await expect(page.locator("#editPinModal")).toHaveAttribute("data-pin-kind", "family-friend");
    await expect(page.locator("#editFfMooch")).toBeVisible();
    await expect(page.locator("#editGateCode")).toHaveAttribute("autocomplete", "off");
    await expect(page.locator("#editGateCode")).toHaveAttribute("data-form-type", "other");
    await page.locator("#editHookElectric").selectOption("50A");
    await page.locator("#editHookWater").selectOption("yes");
    await page.locator("#editHookSewer").selectOption("unknown");
    await page.locator("#editDrivewayLevel").selectOption("Yes");
    await page.locator("#editOverheadClearance").selectOption("Clear");
    await page.locator("#editOverheadNote").fill("No wires");
    await page.locator("#editGateCode").fill("1357");
    await page.locator("#editPhone").fill("405-555-0100");
    await page.locator("#editPinSave").click();
    await expect(page.locator("#editPinModal")).toBeHidden();
    expect(captured.posts.length).toBeGreaterThan(0);
    const updates = captured.posts[captured.posts.length - 1].updates;
    expect(updates.hookups).toEqual({ electric: "50A", water: "yes", sewer: "unknown" });
    expect(updates.driveway_level).toBe("Yes");
    expect(updates.overhead_clearance).toBe("Clear");
    expect(updates.overhead_clearance_note).toBe("No wires");
    expect(updates.gate_code).toBe("1357");
    expect(updates.phone).toBe("405-555-0100");

    const refreshed = page.locator("#pinDetailsPanel");
    await expect(refreshed.locator(".ff-mooch")).toContainText("50A");
    await expect(refreshed.locator(".ff-mooch")).toContainText("Is the driveway level?");
    await expect(refreshed.locator(".ff-mooch")).toContainText("Yes");
    await expect(refreshed.locator(".ff-mooch")).toContainText("Clear");
    await expect(refreshed.locator(".ff-mooch")).toContainText("1357");
    await expect(refreshed.locator("a.coe-call")).toContainText("405-555-0100");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Admin Screen Preview applies the matching Family & Friends stylesheet", async ({ page }) => {
    const { errors } = await boot(page, { width: 1440, height: 900 });
    await openSettings(page);
    await page.locator("#setPreviewTablet").click();
    await expect(page.locator("html")).toHaveAttribute("data-screen-preview", "tablet");
    const tabletFrame = page.frameLocator("#cabPreviewFrame");
    await tabletFrame.locator("#app").waitFor({ state: "visible" });
    await tabletFrame.locator("#pinDetailsPanel").waitFor({ state: "attached" });
    await page.evaluate(() => {
      const frame = document.getElementById("cabPreviewFrame");
      const win = frame && frame.contentWindow;
      const pin = win.allPins().find((p) => Number(p.number) === 11);
      win.openPinDetails(pin);
    });
    await expect(tabletFrame.locator("#pinDetailsPanel")).toBeVisible();
    await expect(tabletFrame.locator("#pinDetailsPanel")).toHaveAttribute("data-pin-kind", "family-friend");
    const tabletLayout = await tabletFrame.locator("#pinDetailsPanel").evaluate((panel) => getComputedStyle(panel).getPropertyValue("--ff-layout").trim());
    expect(tabletLayout).toBe("tablet");

    await page.locator("#cabPreviewPhone").click();
    await expect(page.locator("#cabPreviewFrame")).toHaveAttribute("width", "390");
    const phoneFrame = page.frameLocator("#cabPreviewFrame");
    await phoneFrame.locator("#app").waitFor({ state: "visible" });
    await page.evaluate(() => {
      const frame = document.getElementById("cabPreviewFrame");
      const win = frame && frame.contentWindow;
      const pin = win.allPins().find((p) => Number(p.number) === 11);
      win.openPinDetails(pin);
    });
    await expect(phoneFrame.locator("#pinDetailsPanel")).toBeVisible();
    const phoneLayout = await phoneFrame.locator("#pinDetailsPanel").evaluate((panel) => getComputedStyle(panel).getPropertyValue("--ff-layout").trim());
    expect(phoneLayout).toBe("phone");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("personal Family pins use the Family & Friends view and can be edited without Admin Edit Mode", async ({ page }) => {
    const { errors, captured } = await boot(page, { width: 1366, height: 1024 }, { role: "viewer" });
    await expect(page.locator("#editModePill")).toHaveCount(0);
    const family = await openPersonalPin(page, "pp-family-1");
    await expect(family).toHaveClass(/pin-family-friend/);
    await expect(family).toHaveAttribute("data-pin-kind", "family-friend");
    await expect(family.locator(".ff-mooch")).toContainText("30A");
    await expect(family.locator(".ff-mooch")).toContainText("Is the driveway level?");
    await expect(family.locator(".ff-mooch")).toContainText("Yes");
    await expect(family.locator(".ff-mooch")).toContainText("Clear");
    await expect(family.locator(".ff-mooch")).toContainText("7788");
    await expect(family.locator('.pin-sec[data-section="fees"]')).toHaveCount(0);
    await expect(family.locator(".edit-personal-btn")).toBeVisible();
    await family.locator(".edit-personal-btn").click();
    await expect(page.locator("#personalPinModal")).toBeVisible();
    await expect(page.locator("#personalPinModal")).toHaveAttribute("data-pin-kind", "family-friend");
    await expect(page.locator("#personalFfMooch")).toBeVisible();
    await expect(page.locator("#personalPinHookElectric")).toHaveValue("30A");
    await expect(page.locator("#personalPinGateCode")).toHaveValue("7788");
    await expect(page.locator("#personalPinGateCode")).toHaveAttribute("autocomplete", "off");
    await expect(page.locator("#personalPinGateCode")).toHaveAttribute("data-form-type", "other");
    await page.locator("#personalPinHookElectric").selectOption("50A");
    await page.locator("#personalPinHookWater").selectOption("yes");
    await page.locator("#personalPinHookSewer").selectOption("unknown");
    await page.locator("#personalPinDrivewayLevel").selectOption("Needs blocks");
    await page.locator("#personalPinOverheadClearance").selectOption("Watch branches");
    await page.locator("#personalPinOverheadNote").fill("Low oak limb");
    await page.locator("#personalPinGateCode").fill("2468");
    await page.locator("#personalPinSave").click();
    await expect(page.locator("#personalPinModal")).toBeHidden();
    expect(captured.personalWrites.length).toBeGreaterThan(0);
    const body = captured.personalWrites[captured.personalWrites.length - 1].body;
    expect(body.hookups).toEqual({ electric: "50A", water: "yes", sewer: "unknown" });
    expect(body.driveway_level).toBe("Needs blocks");
    expect(body.overhead_clearance).toBe("Watch branches");
    expect(body.overhead_clearance_note).toBe("Low oak limb");
    expect(body.gate_code).toBe("2468");
    const refreshed = page.locator("#pinDetailsPanel");
    await expect(refreshed.locator(".ff-mooch")).toContainText("50A");
    await expect(refreshed.locator(".ff-mooch")).toContainText("Needs blocks");
    await expect(refreshed.locator(".ff-mooch")).toContainText("Watch branches");
    await expect(refreshed.locator(".ff-mooch")).toContainText("2468");

    await page.locator("#pinDetailsClose").click();
    const visited = await openPersonalPin(page, "pp-visited-1");
    await expect(visited).not.toHaveClass(/pin-family-friend/);
    await expect(visited).not.toHaveAttribute("data-pin-kind", "family-friend");
    await expect(visited.locator(".ff-mooch")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
