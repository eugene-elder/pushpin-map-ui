const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  closePinsDrawer,
  openAppMenu,
  clickLock,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-27T22:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 2,
        place: "Unverified Canyon Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "best guess",
        fit_verified: false,
        lat: 31.2,
        lon: -99.2,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

const PENDING_REPORT = {
  id: "rep-1",
  type: "stay_away",
  report_type: "Stay Away",
  status: "pending",
  pin_collection: "pins",
  pin_id: 2,
  pin_name: "Unverified Canyon Park",
  lat: 31.2,
  lon: -99.2,
  fit: "Stay Away (Unsafe / Trap)",
  reasons: ["too_tight"],
  notes: { too_tight: "Could not swing the trailer" },
  rig: { length_ft: 72, height_label: "13' 3\"" },
};

async function mockAdminApi(page, opts) {
  opts = opts || {};
  const captured = { reports: [], submissions: [], decide: [] };
  const reports = Array.isArray(opts.reports) ? opts.reports.slice() : [];
  const submissions = Array.isArray(opts.submissions) ? opts.submissions.slice() : [];
  await mockApi(page, DATA, null, { role: opts.role || "admin" });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (url.includes("/admin/reports/") && url.includes("/decide") && method === "POST") {
      captured.decide.push(route.request().postDataJSON() || {});
      reports.splice(0, reports.length);
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    }
    if (url.includes("/admin/reports")) {
      captured.reports.push(url);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ reports, pending_count: reports.length }),
      });
    }
    if (url.includes("/admin/submissions")) {
      captured.submissions.push(url);
      const pending = submissions.filter((s) => s.status === "pending");
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ submissions: pending, pending_count: pending.length }),
      });
    }
    return route.fallback();
  });
  return captured;
}

async function boot(page, opts) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  const captured = await mockAdminApi(page, opts);
  await unlock(page, { keepDrawerClosed: true });
  await closePinsDrawer(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.11");
  return { errors, captured };
}

test.describe("HDT Pin Map v2026.12.29.11 admin pending driver reports", () => {
  test("admin login auto-opens Pending Driver Reports when at least one report is waiting", async ({ page }) => {
    const { errors, captured } = await boot(page, { role: "admin", reports: [PENDING_REPORT] });
    await expect(page.locator("#adminInvitesModal")).toBeVisible();
    await expect(page.locator("#adminTabReports")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#adminReportsList")).toContainText("Unverified Canyon Park");
    await expect(page.locator("#appMenuPendingBadge")).toHaveText("1");
    expect(captured.reports.length).toBeGreaterThan(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("admin login does not auto-open when there are no pending driver reports", async ({ page }) => {
    const { errors, captured } = await boot(page, { role: "admin", reports: [] });
    await expect.poll(() => captured.reports.length).toBeGreaterThan(0);
    await expect(page.locator("#adminInvitesModal")).toBeHidden();
    await expect(page.locator("#appMenuPendingBadge")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("menu badge combines pending submissions and pending driver reports", async ({ page }) => {
    const { errors } = await boot(page, {
      role: "admin",
      reports: [PENDING_REPORT],
      submissions: [
        { id: "sub-1", status: "pending", place: "Lakeview RV Park" },
        { id: "sub-2", status: "pending", place: "County Camp" },
      ],
    });
    await expect(page.locator("#adminInvitesModal")).toBeVisible();
    await expect(page.locator("#appMenuPendingBadge")).toHaveText("3");
    await page.locator("#adminInvitesClose").click();
    await openAppMenu(page);
    await expect(page.locator("#menuAdminPendingBadge")).toHaveText("3");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("closing or deciding a report returns to the refreshed Pending Driver Reports list", async ({ page }) => {
    const { errors, captured } = await boot(page, { role: "admin", reports: [PENDING_REPORT] });
    await expect(page.locator("#adminReportsList .admin-report-row")).toHaveCount(1);
    await page.locator("#adminReportsList .admin-report-row").click();
    await expect(page.locator("#adminReviewOverlay")).toBeVisible();
    await expect(page.locator("#adminInvitesModal")).toBeHidden();
    await page.locator("#adminReviewClose").click();
    await expect(page.locator("#adminReviewOverlay")).toBeHidden();
    await expect(page.locator("#adminInvitesModal")).toBeVisible();
    await expect(page.locator("#adminTabReports")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#adminReportsList")).toContainText("Unverified Canyon Park");

    await page.locator("#adminReportsList .admin-report-row").click();
    await expect(page.locator("#adminReviewOverlay")).toBeVisible();
    await page.locator('#adminReviewOverlay button[data-decision="keep_unverified"]').click();
    await expect(page.locator("#hdtToast")).toContainText("keep unverified");
    await expect(page.locator("#adminReviewOverlay")).toBeHidden();
    await expect(page.locator("#adminInvitesModal")).toBeVisible();
    await expect(page.locator("#adminReportsList")).toContainText("No pending driver reports.");
    expect(captured.decide[0]).toMatchObject({ decision: "keep_unverified" });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("viewer and guest never fetch admin reports or see the pending reports popup", async ({ page }) => {
    const viewer = await boot(page, { role: "viewer", reports: [PENDING_REPORT] });
    await expect(page.locator("#mainLeaflet")).toBeVisible();
    await expect(page.locator("#adminInvitesModal")).toBeHidden();
    await expect.poll(() => viewer.captured.reports.length, { timeout: 1500 }).toBe(0);
    expect(viewer.errors, viewer.errors.join("\n")).toEqual([]);

    const guestErrors = attachConsoleGuard(page);
    await clickLock(page);
    const guestCaptured = await mockAdminApi(page, { role: "guest", reports: [PENDING_REPORT] });
    await unlock(page, { keepDrawerClosed: true, pin: "0000" });
    await expect(page.locator("#mainLeaflet")).toBeVisible();
    await expect(page.locator("#adminInvitesModal")).toBeHidden();
    await expect.poll(() => guestCaptured.reports.length, { timeout: 1500 }).toBe(0);
    expect(guestErrors, guestErrors.join("\n")).toEqual([]);
  });
});
