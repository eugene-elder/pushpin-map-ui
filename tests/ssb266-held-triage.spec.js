const { test, expect } = require("@playwright/test");
const { mockApi, unlock, openAppMenu } = require("./helpers");

const LAYOUTS = [
  { name: "iPhone", viewport: { width: 390, height: 844 } },
  { name: "tablet", viewport: { width: 820, height: 1180 } },
  { name: "desktop", viewport: { width: 1366, height: 1024 } },
];
const THEMES = ["day", "night"];

function items() {
  return [
    {
      id: "field-391-hookups.sewer", code: "391", name: "Wright-Patterson Family Camp", state: "OH", type: "field edit",
      reason: "The website lists full-hookup sites, so sewer dump station understates the hookups.",
      lat: 39.834958, lon: -84.053142, collection: "pins", pin_key: "391", routes: [], pads: [],
      field: "hookups.sewer",
      live: { label: "Live now", text: "{\"electric\": \"unknown\", \"water\": null, \"sewer\": \"unknown\"}" },
      proposed: { label: "Proposed change", text: "{\"electric\": \"unknown\", \"water\": null, \"sewer\": \"dump_station\"}" },
      plain_live: "Electric: unknown; Water: not listed; Sewer: unknown",
      plain_proposed: "Electric: unknown; Water: not listed; Sewer: dump station only",
      website: "https://wrightpattfss.com/famcamp/",
      triage: { outcome: "questionable", reason: "Sources disagree about sewer hookups." },
      decision_record: null,
    },
    {
      id: "corps-decision-C504", code: "C504", name: "East Fork", state: "WV", type: "Corps move",
      reason: "Bridge question.", lat: 38.093173, lon: -82.319012, collection: "coe_parks", pin_key: "COE-233493",
      routes: [], pads: [],
      live: { label: "Live now", lat: 38.093173, lon: -82.319012 },
      proposed: { label: "Proposed entrance", lat: 38.0783, lon: -82.3156 },
      live_position: { lat: 38.07391, lon: -82.302736 },
      website: "https://www.recreation.gov/camping/campgrounds/233493",
      triage: { outcome: "already_handled", reason: "The pin has already been moved on the live map." },
      decision_record: null,
    },
    {
      id: "new-A4", code: "A4", name: "Stoner Rv Campground", state: "CO", type: "new park",
      reason: "Possible duplicate.", lat: 37.589057, lon: -108.357346, routes: [], pads: [],
      proposed: { label: "Proposed new park", lat: 37.589057, lon: -108.357346 },
      website: "https://projectstoner.com/",
      triage: { outcome: "approve", reason: "Clean." },
      decision_record: null,
    },
  ];
}

async function setup(page, opts = {}) {
  await mockApi(page, null, null, { role: "admin" });
  // Email sign-in goes through /auth/login, which the shared mock answers as a viewer.
  await page.route("https://pinmap-service.eugene-elder.workers.dev/auth/login", (route) => {
    const reqBody = route.request().postDataJSON() || {};
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ token: "test-token", expires_at: Date.now() + 12 * 60 * 60 * 1000, role: "admin", user: { id: "admin-1", first_name: "Admin", last_name: "User", email: reqBody.email || null, role: "admin" } }) });
  });
  const calls = [];
  const data = items();
  await page.route("https://pinmap-service.eugene-elder.workers.dev/admin/held-review", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, total: 3, undecided_count: 3, counts: {}, items: data }) }));
  await page.route("https://pinmap-service.eugene-elder.workers.dev/admin/held-review/triage/summary", (route) =>
    route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify(opts.noRun
        ? { ok: true, run: null, counts: {}, items: [] }
        : { ok: true, run: { run_id: "triage-1", started_at: "t", undone_at: opts.undone ? "u" : null }, counts: { questionable: 1, approve: 1, reject: 0, wrong_position: 0, already_handled: 1 }, items: [] }),
    }));
  await page.route("https://pinmap-service.eugene-elder.workers.dev/admin/held-review/triage/undo", (route) => {
    calls.push(route.request().postDataJSON());
    opts.undone = true;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, run_id: "triage-1", restored: 2 }) });
  });
  await page.route("https://server.arcgisonline.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="280"><rect width="360" height="280" fill="#3b5d3a"/></svg>' }));
  await page.addInitScript(() => {
    setInterval(() => { const e = document.getElementById("signInEmail"); if (e && !e.value) e.value = "admin@example.com"; }, 100);
  });
  await unlock(page, { keepDrawerClosed: true });
  await page.waitForTimeout(900);
  return calls;
}

async function openHeld(page) {
  await openAppMenu(page);
  // Since the Admin menu redesign, Held for Review is inside the expandable Admin item.
  const adminBtn = page.locator("#menuAdminInvites");
  if ((await adminBtn.getAttribute("aria-expanded")) !== "true") await adminBtn.click();
  await page.locator("#menuAdminItemHeld").click();
  await expect(page.locator("#heldReviewScreen")).toBeVisible();
}

for (const layout of LAYOUTS) {
  for (const theme of THEMES) {
    test.describe(layout.name + " " + theme, () => {
      test.use({ viewport: layout.viewport });

      test("triage summary, only questionable items, plain English, website and satellite", async ({ page }) => {
        await setup(page);
        await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
        await openHeld(page);
        const summary = page.locator("#heldTriageSummary");
        await expect(summary).toBeVisible();
        await expect(summary).toContainText("Needs Admin review: 1");
        await expect(summary).toContainText("Already handled: 1");
        await expect(page.locator(".held-row")).toHaveCount(1);
        await expect(page.locator('.held-row[data-id="field-391-hookups.sewer"]')).toBeVisible();

        await page.locator('.held-row[data-id="field-391-hookups.sewer"]').click();
        const detail = page.locator("#adminReviewOverlay.held-detail");
        await expect(detail).toBeVisible();
        const cmp = detail.locator(".held-compare");
        await expect(cmp).toContainText("Sewer: dump station only");
        await expect(cmp).not.toContainText("{");
        await expect(cmp).not.toContainText("dump_station");
        await expect(detail.locator("#heldWebsite a")).toHaveAttribute("href", "https://wrightpattfss.com/famcamp/");
        await expect(detail.locator("#heldSatPair figure")).toHaveCount(1);
        await expect(detail.locator("#heldTriageNote")).toContainText("Needs Admin review");
        const text = await detail.innerText();
        expect(text).not.toMatch(/Eugene/);
        expect(text).not.toMatch(/\d+\.\d{4,}/);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(1);
        const box = await detail.boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(layout.viewport.width + 1);

        await page.locator("#adminReviewClose").click();
        await page.locator("#heldTriageShowAll").click();
        await expect(page.locator(".held-row")).toHaveCount(3);
        await page.locator('.held-row[data-id="corps-decision-C504"]').click();
        await expect(detail.locator("#heldSatPair figcaption")).toHaveText(["Before", "Proposed", "Where the pin is now"]);
        const caps = detail.locator("#heldSatPair");
        await expect(caps).not.toContainText("38.0");
      });

      test("batch undo from the summary", async ({ page }) => {
        const calls = await setup(page);
        await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
        page.on("dialog", (d) => d.accept());
        await openHeld(page);
        await page.locator("#heldTriageUndo").click();
        await expect.poll(() => calls.length).toBe(1);
        expect(calls[0].run_id).toBe("triage-1");
        await expect(page.locator("#heldTriageSummary")).toBeHidden();
        await expect(page.locator(".held-row")).toHaveCount(3);
      });
    });
  }
}

test("without a triage run the list is unchanged", async ({ page }) => {
  await setup(page, { noRun: true });
  await openHeld(page);
  await expect(page.locator("#heldTriageSummary")).toBeHidden();
  await expect(page.locator(".held-row")).toHaveCount(3);
});
