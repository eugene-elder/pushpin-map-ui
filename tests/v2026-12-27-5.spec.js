const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const {
  mockApi,
  unlock,
  enterPin,
  attachConsoleGuard,
  closePinsDrawer,
  revealMapPin,
  openAppMenu,
  openSettings,
  showStayAwayStatus,
  showAllStatuses,
  dismissRigWizardIfOpen,
  dismissLaunchSplash,
  acceptDisclaimerIfOpen,
  ensureCoeLayerOn,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const ARTIFACT_DIR = "/opt/cursor/artifacts";

const DATA = {
  pins: {
    updated_at: "2026-12-27T18:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Verified Ridge RV",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      },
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
        access_geometry: { status: "caution", summary: "Pad is tight for a 72 ft rig." },
        approach_summary: "East highway approach is the easier turn-in.",
        bridge_summary: "No posted low bridge on the last mile.",
        train_noise: "Quiet — no active rail line nearby.",
        past_negative_reports: "One tight-fit note last season.",
      },
    ],
    stay_away: [
      {
        id: "SA1",
        name: "Steep Trap Lot",
        location: "Amarillo, TX",
        lat: 35.2,
        lon: -101.8,
        warning_reason: "Too sloped to level",
      },
    ],
  },
  watched: {},
};

const BADGES = {
  badges: [
    { id: "stay_away_scout", tier: "bronze", progress: 1, goal: 5, earned: true },
    { id: "trailblazer", tier: "silver", progress: 5, goal: 20, earned: true },
    { id: "state_collector", tier: "gold", progress: 49, goal: 49, earned: true },
  ],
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
  reasons: ["too_tight", "steep_slope"],
  notes: { too_tight: "Could not swing the trailer", steep_slope: "Bottomed out at the pad" },
  rig: { length_ft: 72, height_label: "13' 3\"" },
  past_negative_reports: "One tight-fit note last season.",
  geometry_summary: "Pad is tight for a 72 ft rig.",
  highway_approaches: "East highway approach is the easier turn-in.",
  bridge_hazards: "No posted low bridge on the last mile.",
  railroad_noise: "Quiet — no active rail line nearby.",
};

async function mockTiles(page) {
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
}

async function mockFeatureApi(page, opts) {
  opts = opts || {};
  const captured = opts.captured || { stayAway: [], postStay: [], decide: [], callQueue: [] };
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (url.includes("/reports/stay-away") && method === "POST") {
      captured.stayAway.push(route.request().postDataJSON() || {});
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    }
    if (url.includes("/reports/post-stay") && method === "POST") {
      captured.postStay.push(route.request().postDataJSON() || {});
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, badge_credit: true }) });
    }
    if (url.includes("/admin/reports/") && url.includes("/decide") && method === "POST") {
      captured.decide.push(route.request().postDataJSON() || {});
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    }
    if (url.includes("/admin/reports")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ reports: opts.reports || [PENDING_REPORT], pending_count: (opts.reports || [PENDING_REPORT]).length }),
      });
    }
    if (url.includes("/badges/me")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(opts.badges || BADGES) });
    }
    if (url.includes("/admin/users")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ users: [] }) });
    }
    if (url.includes("/admin/call-queue")) {
      if (method === "POST") captured.callQueue.push(route.request().postDataJSON() || {});
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          parks: opts.parks || [{ pin_id: "2", pin_name: "Unverified Canyon Park", phone: "806-555-0100", notes: "Call after 9am" }],
        }),
      });
    }
    return route.fallback();
  });
  return captured;
}

async function boot(page, viewport, opts) {
  opts = opts || {};
  const errors = attachConsoleGuard(page);
  await page.setViewportSize(viewport || { width: 1280, height: 800 });
  await mockTiles(page);
  await mockApi(page, DATA, null, { role: opts.role || "viewer" });
  const captured = await mockFeatureApi(page, opts);
  if (opts.gps) {
    await page.addInitScript((gps) => { window.__hdtPinMapGps = gps; }, opts.gps);
  }
  if (opts.beforeUnlock) await opts.beforeUnlock(page);
  await unlock(page, { keepDrawerClosed: true });
  await closePinsDrawer(page);
  return { errors, captured };
}

async function saveShot(page, name) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const dest = path.join(ARTIFACT_DIR, name);
  await page.screenshot({ path: dest, fullPage: false });
  return dest;
}

async function openStayAwayChecklist(page) {
  await revealMapPin(page, "m1");
  await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
  await expect(page.locator("#pinDetailsPanel")).toBeVisible();
  await page.locator("#pinDetailsPanel .report-stay-away-btn").click();
  await expect(page.locator("#stayAwayConfirmModal")).toBeVisible();
  await expect(page.locator("#stayAwayConfirmTitle")).toHaveText("Are you sure?");
  await expect(page.locator("#stayAwayConfirmModal")).toContainText("serious access, fit, safety, or management");
  await expect(page.locator("#stayAwayConfirmModal")).toContainText("visible to other drivers");
  await expect(page.locator("#stayAwayConfirmModal")).toContainText("approved by an admin");
  await page.locator("#stayAwayConfirmContinue").click();
  await expect(page.locator("#stayAwayFormModal")).toBeVisible();
}

test.describe("HDT Pin Map v2027.01.01.14 driver reports, badges, and admin review", () => {
  test("Report Stay Away asks for confirmation, shows the 11-item checklist, and requires an Other note", async ({ page }) => {
    const { errors, captured } = await boot(page, { width: 1280, height: 800 });
    await expect(page.locator("#uiVer")).toHaveText("v2027.01.01.14");
    await openStayAwayChecklist(page);
    await expect(page.locator("#stayAwayReasonList .stay-away-reason")).toHaveCount(11);
    await expect(page.locator("#stayAwayReasonList")).toContainText("Too tight / sharp turns for 72 ft HDT");
    await expect(page.locator("#stayAwayReasonList")).toContainText("Other (note required)");
    await expect(page.locator("#stayAwayRigLength")).toHaveValue("72");
    await page.locator("#stayAwayReason_other").check();
    await page.locator("#stayAwaySubmitBtn").click();
    await expect(page.locator("#stayAwayFormMsg")).toHaveText("Other needs a note.");
    await page.locator("#stayAwayNote_other").fill("Gate is locked and staff refused a 72 ft rig");
    await page.locator("#stayAwaySubmitBtn").click();
    await expect(page.locator("#hdtToast")).toContainText("sent for admin review");
    expect(captured.stayAway).toHaveLength(1);
    expect(captured.stayAway[0]).toMatchObject({
      pin_collection: "pins",
      pin_id: 1,
      pin_name: "Verified Ridge RV",
    });
    expect(captured.stayAway[0].reasons).toContain("other");
    expect(captured.stayAway[0].rig.length_ft).toBe(72);
    await openStayAwayChecklist(page);
    await saveShot(page, "hdt-pin-map-stay-away-desktop.png");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("iPhone Stay Away checklist stays usable", async ({ page }) => {
    const { errors } = await boot(page, { width: 390, height: 844 });
    await revealMapPin(page, "m1");
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
    const reportBtn = page.locator("#mapTip .report-stay-away-btn, #pinDetailsPanel .report-stay-away-btn").first();
    await expect(reportBtn).toBeVisible();
    await reportBtn.click();
    await page.locator("#stayAwayConfirmContinue").click();
    await expect(page.locator("#stayAwayFormModal")).toBeVisible();
    await expect(page.locator("#stayAwayReasonList .stay-away-reason")).toHaveCount(11);
    await saveShot(page, "hdt-pin-map-stay-away-iphone.png");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("map-level Report Stay Away uses the same confirmation flow", async ({ page }) => {
    const { errors } = await boot(page, { width: 1280, height: 800 }, { gps: { lat: 31.05, lon: -99.05 } });
    await expect(page.locator("#mapReportStayAwayBtn")).toHaveCount(0);
    await openSettings(page);
    await page.locator("#setReportStayAwayBtn").click();
    await expect(page.locator("#stayAwayConfirmModal")).toBeVisible();
    await page.locator("#stayAwayConfirmCancel").click();
    await expect(page.locator("#stayAwayConfirmModal")).toBeHidden();
    await openSettings(page);
    await page.locator("#setReportStayAwayBtn").click();
    await page.locator("#stayAwayConfirmContinue").click();
    await expect(page.locator("#stayAwayFormModal")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("post-departure prompt waits 12 hours and does not appear for pin view or Directions", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockTiles(page);
    await mockApi(page, DATA, null, { role: "viewer" });
    await mockFeatureApi(page);
    await page.addInitScript(() => { window.__hdtPinMapGps = { lat: 31.2, lon: -99.2 }; });
    await page.goto("/app.html");
    await enterPin(page, "1234");
    await page.locator("#app").waitFor({ state: "visible" });
    await dismissRigWizardIfOpen(page);
    await showAllStatuses(page);
    await closePinsDrawer(page);
    await revealMapPin(page, "m2");
    await page.locator('#mainLeaflet .mpin[data-key="m2"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#postStayPrompt")).toBeHidden();
    const directions = page.locator("#pinDetailsPanel a.dirlink").first();
    await expect(directions).toContainText("Directions");
    await directions.evaluate((a) => a.removeAttribute("target"));
    await expect(page.locator("#postStayPrompt")).toBeHidden();

    await page.evaluate(() => {
      localStorage.setItem("pinmap_unverified_visits", JSON.stringify([{
        pin_id: "2",
        pin_collection: "pins",
        pin_name: "Unverified Canyon Park",
        lat: 31.2,
        lon: -99.2,
        first_seen: Date.now() - (13 * 60 * 60 * 1000),
        prompted: false,
      }]));
      window.__hdtPinMapGps = { lat: 32.4, lon: -100.4 };
    });
    await page.addInitScript(() => { window.__hdtPinMapGps = { lat: 32.4, lon: -100.4 }; });
    await page.reload();
    await dismissLaunchSplash(page);
    await acceptDisclaimerIfOpen(page);
    if (await page.locator("#app").isVisible().catch(() => false)) {
      // Session restored after reload.
    } else {
      await enterPin(page, "1234");
    }
    await page.locator("#app").waitFor({ state: "visible" });
    await dismissRigWizardIfOpen(page);
    await expect(page.locator("#postStayPrompt")).toBeVisible();
    await expect(page.locator("#postStayPromptText")).toContainText("We noticed you may have stayed at Unverified Canyon Park");
    await page.locator("#postStayYes").click();
    await expect(page.locator("#postStayFitModal")).toBeVisible();
    await page.locator('#postStayFitChoices button[data-fit="tight_caution"]').click();
    await page.locator("#postStaySubmitBtn").click();
    await expect(page.locator("#hdtToast")).toContainText("HDT badge credit");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("admin one-click Satellite review shows decision info and four decision buttons", async ({ page }) => {
    const { errors, captured } = await boot(page, { width: 1280, height: 800 }, { role: "admin" });
    await expect(page.locator("#adminInvitesModal")).toBeVisible();
    await expect(page.locator("#adminTabReports")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#adminReportsList")).toContainText("Unverified Canyon Park");
    await page.locator("#adminReportsList .admin-report-row").click();
    await expect(page.locator("#adminReviewOverlay")).toBeVisible();
    await expect(page.locator("#adminReviewOverlay")).toContainText("Stay Away");
    await expect(page.locator("#adminReviewOverlay")).toContainText("Too tight / sharp turns for 72 ft HDT");
    await expect(page.locator("#adminReviewOverlay")).toContainText("72 ft");
    await expect(page.locator("#adminReviewOverlay")).toContainText("Pad is tight for a 72 ft rig.");
    await expect(page.locator("#adminReviewOverlay")).toContainText("East highway approach");
    await expect(page.locator("#adminReviewOverlay")).toContainText("Bridge hazards");
    await expect(page.locator("#adminReviewOverlay")).toContainText("Railroad noise");
    await expect(page.locator('#adminReviewOverlay button[data-decision="confirmed_fit"]')).toHaveText("Confirmed Fit");
    await expect(page.locator('#adminReviewOverlay button[data-decision="no_confirmed_fit"]')).toHaveText("No Confirmed Fit");
    await expect(page.locator('#adminReviewOverlay button[data-decision="stay_away"]')).toHaveText("Stay Away");
    await expect(page.locator('#adminReviewOverlay button[data-decision="keep_unverified"]')).toHaveText("Keep Unverified");
    const zoom = await page.evaluate(() => mainLeaflet.getZoom());
    expect(zoom).toBeGreaterThanOrEqual(17);
    expect(zoom).toBeLessThanOrEqual(18);
    const layer = await page.locator("#mainLeaflet").getAttribute("data-layer");
    expect(layer).toBe("satellite");
    await saveShot(page, "hdt-pin-map-admin-review-desktop.png");
    await page.locator('#adminReviewOverlay button[data-decision="confirmed_fit"]').click();
    await expect(page.locator("#hdtToast")).toContainText("confirmed fit");
    await expect(page.locator("#adminReviewOverlay")).toBeHidden();
    await expect(page.locator("#adminInvitesModal")).toBeVisible();
    await expect(page.locator("#adminTabReports")).toHaveAttribute("aria-selected", "true");
    expect(captured.decide[0]).toMatchObject({ decision: "confirmed_fit" });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("My Badges renders all 17 HDT Driver Badges with tiers and progress", async ({ page }) => {
    const { errors } = await boot(page, { width: 1280, height: 800 });
    await openAppMenu(page);
    await page.locator("#menuMyBadges").click();
    await expect(page.locator("#badgesModal")).toBeVisible();
    await expect(page.locator("#badgesList .badge-card")).toHaveCount(17);
    await expect(page.locator("#badgesList")).toContainText("Stay Away Scout");
    await expect(page.locator("#badgesList")).toContainText("Bridge & Canopy Spotter");
    await expect(page.locator("#badgesList")).toContainText("Clearance Guardian");
    await expect(page.locator("#badgesList")).toContainText("Trailblazer");
    await expect(page.locator("#badgesList")).toContainText("Pin Polisher");
    await expect(page.locator("#badgesList")).toContainText("Boondock Pioneer");
    await expect(page.locator("#badgesList")).toContainText("Shop Finder");
    await expect(page.locator("#badgesList")).toContainText("Heavy Hauler");
    await expect(page.locator("#badgesList")).toContainText("State Collector");
    await expect(page.locator("#badgesList")).toContainText("Coast to Coast");
    await expect(page.locator("#badgesList")).toContainText("Alaska/Alcan Hauler");
    await expect(page.locator("#badgesList")).toContainText("Rally Regular");
    await expect(page.locator("#badgesList")).toContainText("Good Neighbor");
    await expect(page.locator("#badgesList")).toContainText("Video Scout");
    await expect(page.locator("#badgesList")).toContainText("Founding Driver");
    await expect(page.locator("#badgesList")).toContainText("Trusted Contributor");
    await expect(page.locator("#badgesList")).toContainText("Road Captain");
    await expect(page.locator('#badgesList [data-badge="stay_away_scout"]')).toContainText("Bronze");
    await expect(page.locator('#badgesList [data-badge="stay_away_scout"]')).toContainText("Progress: 1 of 5");
    await saveShot(page, "hdt-pin-map-badges-desktop.png");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Phone Verification Queue shows the 5-part script and queued parks", async ({ page }) => {
    const { errors, captured } = await boot(page, { width: 1280, height: 800 }, { role: "admin", reports: [] });
    await openAppMenu(page);
    await page.locator("#menuAdminInvites").click();
    await page.locator("#adminTabCallQueue").click();
    await expect(page.locator("#adminCallScript")).toContainText("Question 1 (gatekeeper)");
    await expect(page.locator("#adminCallScript")).toContainText("full-time residents only");
    await expect(page.locator("#adminCallScript")).toContainText("pull-through sites");
    await expect(page.locator("#adminCallScript")).toContainText("31-foot semi-tractor");
    await expect(page.locator("#adminCallScript")).toContainText("steep slopes or inclines a 72 ft HDT would have trouble with");
    await expect(page.locator("#adminCallScript")).toContainText("private creek bridges, culverts, or weight limits");
    await expect(page.locator("#adminCallQueueList")).toContainText("Unverified Canyon Park");
    await page.locator("#callQueuePinId").fill("2");
    await page.locator("#callQueuePinName").fill("Unverified Canyon Park");
    await page.locator("#adminCallQueueSave").click();
    await expect(page.locator("#adminCallQueueMsg")).toContainText("phone verification queue");
    expect(captured.callQueue[0]).toMatchObject({ pin_id: "2", pin_name: "Unverified Canyon Park" });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Stay Away pins stay hidden at overview zoom and appear at detail zoom", async ({ page }) => {
    const { errors } = await boot(page, { width: 1280, height: 800 });
    await showStayAwayStatus(page);
    await closePinsDrawer(page);
    await page.evaluate(() => { mainLeaflet.setView([35.2, -101.8], 5, { animate: false }); });
    await page.waitForTimeout(200);
    await expect(page.locator('#mainLeaflet .mpin[data-key="s0"]')).toHaveCount(0);
    await page.evaluate(() => { mainLeaflet.setView([35.2, -101.8], 8, { animate: false }); });
    await page.waitForTimeout(250);
    await expect(page.locator('#mainLeaflet .mpin.mstay[data-key="s0"]')).toBeVisible();
    await page.evaluate(() => { mainLeaflet.setView([39.5, -98.35], 5, { animate: false }); });
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      const box = document.querySelector('#statusOptions input[type=checkbox][value="confirmed"]');
      if (box && box.checked) box.click();
    });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("details resize handles stay clear of the vertical scrollbar gutter", async ({ page }) => {
    const { errors } = await boot(page, { width: 1366, height: 1024 });
    await revealMapPin(page, "m1");
    await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Left", exact: true }).click();
    await expect(panel).toHaveAttribute("data-dock", "left");
    await expect(panel.locator("#pinDetailsWidth")).toBeVisible();

    const leftDock = await page.evaluate(() => {
      const body = document.getElementById("pinDetailsBody");
      const handle = document.getElementById("pinDetailsWidth");
      const bodyBox = body.getBoundingClientRect();
      const handleBox = handle.getBoundingClientRect();
      const zone = { left: bodyBox.right - 18, right: bodyBox.right, top: bodyBox.top, bottom: bodyBox.bottom };
      const overlaps = !(handleBox.right <= zone.left || handleBox.left >= zone.right
        || handleBox.bottom <= zone.top || handleBox.top >= zone.bottom);
      return { overlaps, handleWidth: handleBox.width, handleLeft: handleBox.left, zoneLeft: zone.left };
    });
    expect(leftDock.handleWidth).toBeLessThanOrEqual(6.5);
    expect(leftDock.overlaps).toBe(false);
    expect(leftDock.handleLeft).toBeGreaterThanOrEqual(leftDock.zoneLeft + 18);

    await panel.getByRole("button", { name: "Float", exact: true }).click();
    await expect(panel).toHaveAttribute("data-dock", "float");
    await expect(panel.locator("#pinDetailsResize")).toBeVisible();
    const floated = await page.evaluate(() => {
      const body = document.getElementById("pinDetailsBody");
      const handle = document.getElementById("pinDetailsResize");
      const bodyBox = body.getBoundingClientRect();
      const handleBox = handle.getBoundingClientRect();
      const zone = { left: bodyBox.right - 18, right: bodyBox.right, top: bodyBox.top, bottom: bodyBox.bottom };
      const overlaps = !(handleBox.right <= zone.left || handleBox.left >= zone.right
        || handleBox.bottom <= zone.top || handleBox.top >= zone.bottom);
      return { overlaps, handleLeft: handleBox.left, zoneRight: zone.right };
    });
    expect(floated.overlaps).toBe(false);
    expect(floated.handleLeft).toBeGreaterThanOrEqual(floated.zoneRight);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("overview clusters include COE parks and numbered bubbles show a breakdown tooltip", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockTiles(page);
    const clusterData = {
      pins: {
        updated_at: "2026-12-27T18:00:00Z",
        legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
        pins: [
          { number: 1, place: "Cluster Park A", region: "TX", color: "Blue", status: "confirmed", fit_verified: true, lat: 31.0, lon: -99.0, is_rv_park: true, location_type: "commercial_rv_park" },
          { number: 2, place: "Cluster Park B", region: "TX", color: "Blue", status: "best guess", fit_verified: false, lat: 31.05, lon: -99.04, is_rv_park: true, location_type: "commercial_rv_park" },
        ],
        stay_away: [{ id: "SA1", name: "Steep Trap Lot", location: "Texas", lat: 31.02, lon: -99.02, warning_reason: "Too sloped to level" }],
      },
      watched: {},
    };
    const coe = {
      parks: [
        { id: "COE-9", facility_id: "9", name: "Cluster COE Park", state: "TX", lat: 31.03, lon: -99.01, status: "open" },
      ],
      plotted_count: 1,
      total_count: 1,
    };
    await mockApi(page, clusterData, coe);
    await mockFeatureApi(page, { reports: [] });
    await unlock(page, { keepDrawerClosed: true });
    await showAllStatuses(page);
    await closePinsDrawer(page);
    await page.evaluate(() => { mainLeaflet.setView([31.02, -99.02], 4, { animate: false }); });
    await page.waitForTimeout(250);
    const cluster = page.locator("#mainLeaflet .pin-cluster").first();
    await expect(cluster).toBeVisible();
    const count = Number(await cluster.getAttribute("data-count"));
    expect(count).toBeGreaterThanOrEqual(3);
    await cluster.hover();
    const tip = page.locator("#pinClusterTip");
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(String(count) + " pins");
    await expect(tip).toContainText("Confirmed Fit (verified)");
    await expect(tip).toContainText("Unverified / Awaiting Review");
    await expect(tip).toContainText("Stay Away");
    await expect(tip).toContainText("zoom in to view");
    await expect(tip).toContainText("Corps of Engineers");
    await expect(tip).toContainText("Regular RV Parks / Campgrounds");
    await expect(tip).not.toContainText("Military Family Camps");
    await expect(tip).not.toContainText("Member Stay");
    await page.mouse.move(10, 10);
    await expect(tip).toBeHidden();
    await page.evaluate(() => { mainLeaflet.setView([31.0, -99.0], 9, { animate: false }); });
    await page.waitForTimeout(250);
    const lone = page.locator('#mainLeaflet .mpin[data-key="m1"]');
    await expect(lone).toBeVisible();
    await expect(lone).not.toHaveAttribute("data-count");
    await expect(page.locator("#mainLeaflet .pin-cluster")).toHaveCount(0);
    await lone.hover();
    await expect(page.locator("#pinClusterTip")).toBeHidden();
    await expect(page.locator("#pinClusterTip")).toHaveText("");
    await page.evaluate(() => { if (typeof toggleCoeLayer === "function" && coeOn) toggleCoeLayer(); });
    await page.evaluate(() => { mainLeaflet.setView([31.02, -99.02], 4, { animate: false }); });
    await page.waitForTimeout(250);
    const withoutCoe = Number(await page.locator("#mainLeaflet .pin-cluster").first().getAttribute("data-count"));
    expect(withoutCoe).toBe(count - 1);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
