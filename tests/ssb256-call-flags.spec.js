const { test, expect } = require("@playwright/test");
const { mockApi, openAppMenu, openPinsDrawer, dismissLaunchSplash, dismissRigWizardIfOpen } = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2027-01-01T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0" }],
    pins: [
      { number: 1461, place: "Arrowhead RV Park", region: "AZ", color: "Blue", status: "confirmed", lat: 32.67, lon: -114.13, is_rv_park: true, phone: "(928) 785-3648" },
      { number: 1500, place: "No Phone Park", region: "TX", color: "Blue", status: "confirmed", lat: 31.0, lon: -99.0, is_rv_park: true, website: "https://example.com" },
      { number: 1501, place: "Plain Park", region: "TX", color: "Blue", status: "confirmed", lat: 31.2, lon: -99.2, is_rv_park: true, phone: "555-0100" },
    ],
  },
  watched: {},
};
const QUESTIONS = [
  { key: "overnight_gatekeeper", category: "Overnight stays", wording: "Do you accept overnight or short-term RV stays, or are you full-time/long-term residents only?", answer_type: "choice", choices: ["overnight_ok", "full_time_only"], gatekeeper: true, active: true, sort_order: 0 },
  { key: "manufactured_homes", category: "Manufactured homes", wording: "Is the park mostly manufactured homes, and do you still take overnight or short-term RVs?", answer_type: "text", choices: null, gatekeeper: false, active: true, sort_order: 20 },
  { key: "age_restriction", category: "Age restriction", wording: "Do you have an age restriction, such as 55 and over?", answer_type: "text", choices: null, gatekeeper: false, active: true, sort_order: 90 },
];
const FLAGS = [
  { id: "call_1798844260110_07be108987", pin_collection: "pins", pin_id: "1461", pin_name: "Arrowhead RV Park, Wellton, AZ", phone: "(928) 785-3648", reason_category: "Manufactured homes", reason: "Satellite imagery shows manufactured homes", question_key: "manufactured_homes", question_wording: QUESTIONS[1].wording, priority: "normal", status: "queued", flagged_by: "admin", flagged_at: "2027-01-01T22:57:40Z", attempt_count: 0 },
  { id: "f2", pin_collection: "pins", pin_id: "1461", pin_name: "Arrowhead RV Park, Wellton, AZ", phone: "(928) 785-3648", reason_category: "Age restriction", reason: "Listing mentions 55+", question_key: "age_restriction", question_wording: QUESTIONS[2].wording, priority: "high", status: "queued", flagged_by: "admin", flagged_at: "2027-01-01T22:57:40Z", attempt_count: 0 },
  { id: "f3", pin_collection: "pins", pin_id: "1500", pin_name: "No Phone Park", reason_category: "Age restriction", reason: "check", question_key: "age_restriction", question_wording: QUESTIONS[2].wording, priority: "low", status: "in_progress", flagged_by: "admin", flagged_at: "2027-01-01T22:57:40Z", attempt_count: 0 },
  { id: "f4", pin_collection: "pins", pin_id: "1501", pin_name: "Plain Park", reason_category: "Seasonal opening", reason: "ai", question_key: null, question_text: "Open in winter?", question_wording: "Open in winter?", priority: "normal", status: "suggested", flagged_by: "ai", flagged_at: "2027-01-01T22:57:40Z", attempt_count: 0 },
];

async function mockCalls(page, role) {
  await page.route("https://pinmap-service.eugene-elder.workers.dev/auth/login", async (route) => {
    const reqBody = route.request().postDataJSON() || {};
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ token: "test-token", expires_at: Date.now() + 12 * 60 * 60 * 1000, role, user: { id: "user-1", first_name: "Pat", last_name: "Tester", email: reqBody.email || null, role } }) });
  });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (path === "/call-flags/open") {
      const pins = {};
      for (const f of FLAGS.filter((x) => x.status === "queued" || x.status === "in_progress")) {
        const k = f.pin_collection + ":" + f.pin_id;
        const item = { flag_id: f.id, question_key: f.question_key, question: f.question_wording, category: f.reason_category };
        if (role === "admin") Object.assign(item, { reason: f.reason, flagged_by: f.flagged_by, flagged_at: f.flagged_at, status: f.status });
        (pins[k] = pins[k] || []).push(item);
      }
      return json({ ok: true, pins });
    }
    if (path === "/admin/call-flags") {
      const parks = {};
      FLAGS.forEach((f) => { const k = f.pin_id; parks[k] = parks[k] || { pin_collection: "pins", pin_id: f.pin_id, pin_name: f.pin_name, phone: f.phone || "", open_count: 0, call_needed_count: 0, suggested_count: 0, categories: [], highest_priority: f.priority, follow_up_at: null, flags: [] }; parks[k].flags.push(f); if (f.status !== "suggested") parks[k].call_needed_count++; parks[k].open_count++; if (!parks[k].categories.includes(f.reason_category)) parks[k].categories.push(f.reason_category); if (f.status === "suggested") parks[k].suggested_count++; });
      return json({ ok: true, parks: Object.values(parks), flags: FLAGS, questions: QUESTIONS });
    }
    if (path === "/admin/call-questions") return json({ ok: true, questions: QUESTIONS });
    if (path === "/admin/call-flags/park") {
      const id = url.searchParams.get("pin_id");
      const flags = FLAGS.filter((f) => f.pin_id === id);
      const open = flags.filter((f) => f.status === "queued" || f.status === "in_progress");
      const script = [{ step: 1, key: "overnight_gatekeeper", wording: QUESTIONS[0].wording, answer_type: "choice", choices: QUESTIONS[0].choices, gatekeeper: true }].concat(open.map((f, i) => ({ step: i + 2, key: f.question_key, flag_id: f.id, wording: f.question_wording, answer_type: "text", gatekeeper: false })));
      return json({ ok: true, park: { pin_collection: "pins", pin_id: id, pin_name: flags[0] && flags[0].pin_name, phone: flags[0] && flags[0].phone }, flags, attempts: [], script, questions: QUESTIONS });
    }
    if (path === "/admin/users") return json({ users: [] });
    return route.fallback();
  });
}

async function boot(page) {
  await page.goto("/app.html");
  await dismissLaunchSplash(page);
  await page.locator("#signInEmail").fill("admin@example.com");
  await page.locator("#signInPin").fill("1234");
  await page.locator("#signInSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  await dismissRigWizardIfOpen(page);
}

const LAYOUTS = [
  { name: "iphone", width: 390, height: 844 },
  { name: "tablet", width: 820, height: 1180 },
  { name: "desktop", width: 1366, height: 900 },
];

for (const layout of LAYOUTS) {
  for (const theme of ["day", "night"]) {
    test(`${layout.name} ${theme}: admin queue, pill, filter`, async ({ page }) => {
      await page.setViewportSize({ width: layout.width, height: layout.height });
      await mockApi(page, DATA, null, { role: "admin" });
      await mockCalls(page, "admin");
      await boot(page);
      await page.evaluate((t) => { document.documentElement.setAttribute("data-theme", t); }, theme);
      await expect(page.locator("#uiVer")).toHaveText("v2027.01.01.15");

      // Admin filter
      await openPinsDrawer(page);
      const filter = page.locator("#onlyOpenCallFlags");
      await expect(filter).toBeVisible();
      await expect(page.locator("#onlyOpenCallFlagsInfo")).toBeVisible();
      await filter.click();
      await expect(filter).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#list details.pin")).toHaveCount(2);
      await filter.click();

      // Admin tab
      await openAppMenu(page);
      await page.locator("#menuAdminInvites").click();
      await page.locator("#adminTabCallQueue").click();
      await expect(page.locator("#cfParkList .cf-park-row")).toHaveCount(3);
      await expect(page.locator("#cfSuggestedList .cf-flag")).toHaveCount(1);
      await expect(page.locator("#cfAddQuestion option")).toHaveCount(4);
      await page.locator("#cfParkList .cf-park-row", { hasText: "Arrowhead" }).click();
      await expect(page.locator("#cfParkDetail")).toBeVisible();
      await expect(page.locator("#cfLogCallForm .cf-step-q").first()).toContainText("gatekeeper");
      await expect(page.locator("#cfLogCallForm")).toContainText("manufactured homes");
      const small = await page.locator("#adminCallQueuePane button.cf-btn").evaluateAll((bs) => bs.filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).length);
      expect(small).toBe(0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      await page.locator("#adminInvitesClose").click();

      // Pill on details
      await page.evaluate(() => {
        const p = allPins().find((x) => String(x.number) === "1461");
        if (typeof openPinDetails === "function") openPinDetails(p);
        if (typeof showTip === "function" && !document.querySelector("#pinDetailsPanel:not(.hidden)")) { /* fallback */ }
      });
      await page.waitForTimeout(600);
      if (!(await page.locator(".call-needed-pill:visible").count())) {
        await page.evaluate(() => { const p = allPins().find((x) => String(x.number) === "1461"); const t = document.getElementById("mapTip"); if (t && typeof showTip === "function") showTip(p, p); });
        await page.waitForTimeout(600);
      }
      const pill = page.locator(".call-needed-pill:visible").first();
      await expect(pill).toBeVisible({ timeout: 8000 });
      await expect(pill).toHaveText("📞? Call needed (2)");
      const st = await pill.evaluate((b) => { const c = getComputedStyle(b); return { border: c.borderTopStyle + " " + c.borderTopWidth + " " + c.borderTopColor, bg: c.backgroundColor, color: c.color, h: b.getBoundingClientRect().height, weight: c.fontWeight }; });
      expect(st.border).toBe("dashed 2px rgb(15, 118, 110)");
      expect(st.color).toBe("rgb(15, 118, 110)");
      expect(st.bg).toBe(theme === "night" ? "rgb(55, 65, 81)" : "rgb(255, 255, 255)");
      expect(Math.round(st.h)).toBe(36);
      const pos = await pill.evaluate((b) => { const w = b.closest(".call-needed-wrap"); const call = w && w.querySelector("a.coe-call"); if (!call) return null; const a = call.getBoundingClientRect(), p = b.getBoundingClientRect(); return { below: p.top >= a.bottom, right: p.left >= a.right - 1, gap: p.top - a.bottom }; });
      if (pos) {
        if (layout.name === "iphone") { expect(pos.below).toBe(true); expect(Math.round(pos.gap)).toBe(6); }
        else expect(pos.right).toBe(true);
      }
      await pill.click();
      const cardEl = page.locator(".call-needed-card");
      await expect(cardEl).toBeVisible();
      await expect(cardEl).toContainText("Questions for a call");
      await expect(cardEl).toContainText("Reason: Satellite imagery");
      await expect(cardEl.locator(".info-i")).toHaveAttribute("title", "Admin plans to call this park to confirm these details.");
      await expect(cardEl).toContainText("Open in Phone Verification Queue");
      await page.mouse.click(5, layout.height - 5);
      await expect(cardEl).toHaveCount(0);
    });
  }
}

test("driver sees question wording only", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await mockApi(page, DATA, null, { role: "viewer" });
  await mockCalls(page, "viewer");
  await boot(page);
  await openPinsDrawer(page);
  await expect(page.locator("#onlyOpenCallFlags")).toBeHidden();
});
