const { test, expect } = require("@playwright/test");
const {
  mockApi,
  mockTiles,
  unlock,
  openAppMenu,
  openSettings,
  attachConsoleGuard,
  dismissLaunchSplash,
  openPinsDrawer,
  closePinsDrawer,
  revealMapPin,
  showStayAwayStatus,
  openMapFilters,
} = require("./helpers");

const PARK = {
  number: 1,
  place: "Quiet Dock Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  location_type: "commercial_rv_park",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
  notes: "Wide pull-through.",
};

const HAZARD_PARK = {
  number: 2,
  place: "Low Bridge Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  location_type: "commercial_rv_park",
  status: "confirmed",
  fit_verified: true,
  lat: 31.08,
  lon: -99.08,
  is_rv_park: true,
  last_verified_at: "2026-12-21T15:00:00Z",
  verification_rules_version: "v2",
  bridges: {
    status: "flagged",
    summary: "US-190 bridge, 2.1 mi east: weight-posted (35t op)",
    min_clearance_in: 180,
    min_operating_tons: 35,
    min_clearance_threshold_in: 162,
    checked_count: 4,
  },
};

const NEAR_PARK = {
  number: 3,
  place: "Sister Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  location_type: "commercial_rv_park",
  status: "confirmed",
  fit_verified: true,
  lat: 31.28,
  lon: -99.0,
  is_rv_park: true,
};

const FAR_PARK = {
  number: 4,
  place: "Far Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  location_type: "commercial_rv_park",
  status: "confirmed",
  fit_verified: true,
  lat: 31.7,
  lon: -99.0,
  is_rv_park: true,
};

const FAMCAMP = {
  number: 12,
  place: "Fort Sample FamCamp",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  location_type: "military_famcamp",
  military_branch: "Army",
  status: "confirmed",
  fit_verified: true,
  lat: 31.04,
  lon: -99.04,
  is_rv_park: true,
};

const STAY = { id: "SA1", name: "Steep Lot", location: "Amarillo, TX", lat: 31.02, lon: -99.12, warning_reason: "Steep drop at the pad." };

function dataPayload(role, pins) {
  return {
    pins: {
      updated_at: "2026-12-25T12:00:00Z",
      legend: [
        { color: "Blue", hex: "#1565c0", meaning: "Locations" },
        { color: "Green", hex: "#2e7d32", meaning: "Family" },
      ],
      pins: pins || [PARK, HAZARD_PARK, NEAR_PARK, FAR_PARK, FAMCAMP],
      stay_away: [STAY],
    },
    watched: {},
    personal_pins: [],
    role,
    is_veteran: role === "admin",
    user: role === "guest" ? undefined : {
      id: role === "admin" ? "admin" : "user-1",
      first_name: role === "admin" ? "Admin" : "Pat",
      last_name: "Driver",
      email: role === "admin" ? null : "pat.driver@example.com",
      role,
      is_veteran: role === "admin",
    },
  };
}

async function mockV8(page, opts) {
  opts = opts || {};
  const state = {
    role: opts.role || "admin",
    users: (opts.users || [
      { id: "admin", first_name: "Admin", last_name: "", email: null, role: "admin", status: "active" },
      { id: "user-pat", first_name: "Pat", last_name: "Driver", email: "pat.driver@example.com", role: "viewer", status: "invited" },
    ]).slice(),
    submissions: (opts.submissions || []).slice(),
    submissionsFail: !!opts.submissionsFail,
    inviteToken: "fresh-invite-token-abcdefghijklmnopqrstuvwxyz",
    writes: [],
    deleted: [],
  };
  await mockTiles(page);
  await page.route("https://i.ytimg.com/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
  });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathName = url.pathname;
    const method = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (pathName === "/unlock" && method === "POST") {
      const body = req.postDataJSON() || {};
      const role = body.email ? "viewer" : body.pin === "0000" ? "guest" : "admin";
      state.role = role;
      return json(200, {
        token: role + "-token",
        expires_at: Date.now() + 12 * 3600 * 1000,
        role,
        user: { id: role, first_name: role === "viewer" ? "Pat" : "Admin", last_name: "", email: body.email || null, role },
      });
    }
    if (pathName === "/auth/invite" && method === "GET") {
      return json(200, {
        valid: true,
        first_name: "Pat",
        last_name: "Driver",
        email: "pat.driver@example.com",
        role: "viewer",
        expires_at: new Date(Date.now() + 3600 * 1000).toISOString(),
      });
    }
    if (pathName === "/data" && method === "GET") return json(200, dataPayload(state.role, opts.pins));
    if (pathName === "/preferences") return json(200, { ok: true, preferences: {}, updated_at: "2026-12-25T16:00:00Z" });
    if (pathName === "/coe_parks") return json(200, { parks: [], plotted_count: 0, total_count: 0 });
    if (pathName === "/admin/users" && method === "GET") return json(200, { users: state.users });
    if (pathName === "/admin/invites" && method === "POST") {
      const body = req.postDataJSON() || {};
      const user = {
        id: "user-new",
        first_name: body.first_name,
        last_name: body.last_name,
        email: String(body.email || "").toLowerCase(),
        role: body.role || "viewer",
        status: "invited",
      };
      state.users = [user].concat(state.users.filter((u) => u.email !== user.email));
      state.writes.push({ method, path: pathName, body });
      return json(201, { user, invite_token: state.inviteToken, expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString() });
    }
    const del = /^\/admin\/users\/([^/]+)$/.exec(pathName);
    if (del && method === "DELETE") {
      const id = del[1];
      if (id === "admin") return json(400, { error: "cannot_delete_self" });
      const before = state.users.length;
      state.users = state.users.filter((u) => String(u.id) !== String(id));
      if (state.users.length === before) return json(404, { error: "user_not_found" });
      state.deleted.push(id);
      state.writes.push({ method, path: pathName });
      return json(200, { ok: true, deleted_user_id: id });
    }
    if (pathName === "/admin/reports" && method === "GET") {
      return json(200, { reports: [], pending_count: 0 });
    }
    if (pathName === "/admin/submissions" && method === "GET") {
      if (state.submissionsFail) return json(500, { error: "server_error" });
      const status = url.searchParams.get("status") || "pending";
      const pending = state.submissions.filter((s) => s.status === "pending");
      const rows = status === "all" ? state.submissions : state.submissions.filter((s) => s.status === status);
      return json(200, { submissions: rows, pending_count: pending.length });
    }
    if (pathName === "/pin" && method === "POST") {
      const body = req.postDataJSON() || {};
      state.writes.push({ method, path: pathName, body });
      const updates = body.updates || {};
      return json(200, { ok: true, pin: Object.assign({}, PARK, updates, { needs_reverification: true, reverification_reason: "pin_moved" }), updated_at: "2026-12-25T19:00:00Z" });
    }
    if (pathName === "/api/pins/recalc-moved" && method === "POST") {
      const body = req.postDataJSON() || {};
      state.writes.push({ method, path: pathName, body });
      const pin = Object.assign({}, PARK, { lat: body.lat, lon: body.lon, needs_reverification: true, reverification_reason: "pin_moved" });
      const sse = [
        "event: step\ndata: " + JSON.stringify({ step: "satellite", status: "done", summary: "Satellite thumbnail refreshed." }) + "\n\n",
        "event: commit\ndata: " + JSON.stringify({ status: "done" }) + "\n\n",
        "event: complete\ndata: " + JSON.stringify({ committed: true, pin, background: { message: "Full AI & video review queued on the server — usually completes within ~60 minutes" } }) + "\n\n",
      ].join("");
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse });
    }
    if (pathName === "/pin-geometry") {
      return json(200, { collection: url.searchParams.get("collection") || "pins", number: url.searchParams.get("number"), access_geometry: {}, bridges: {} });
    }
    return json(404, { error: "not_found" });
  });
  return state;
}

async function boot(page, opts) {
  const errors = attachConsoleGuard(page);
  const state = await mockV8(page, opts);
  await unlock(page, { keepDrawerClosed: true });
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.10");
  return { errors, state };
}

async function zoomCluster(page) {
  await page.evaluate(() => {
    if (typeof mainLeaflet !== "undefined" && mainLeaflet) mainLeaflet.setView([31.18, -99.04], 10);
  });
  await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
}

async function enableEditMode(page) {
  await openSettings(page);
  await page.locator("#setEditMode").check();
  await expect(page.locator("#editModePill")).toHaveCount(0);
  await page.locator("#setClose").click();
}

test("HDT Pin Map branding appears on lock, topbar, Help / About, disclaimer, visited map, and invite screens", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockV8(page);
  await page.goto("/app.html");
  await expect(page).toHaveTitle("HDT Pin Map · v2026.12.28.10");
  await dismissLaunchSplash(page);
  await expect(page.locator(".lock-title")).toHaveText("HDT Pin Map");
  await page.screenshot({ path: "/opt/cursor/artifacts/hdt-lock-branding.png", fullPage: false });
  await unlock(page, { keepDrawerClosed: true });
  await expect(page.locator(".brand-name")).toContainText("HDT Pin Map");
  await page.screenshot({ path: "/opt/cursor/artifacts/hdt-topbar-branding.png", fullPage: false });

  await openAppMenu(page);
  await page.locator("#menuHelpAbout").click();
  await expect(page.locator("#aboutModal")).toBeVisible();
  await expect(page.locator(".about-kicker h1")).toHaveText("HDT Pin Map");
  await expect(page.locator("#aboutTitle")).toHaveText("About HDT Pin Map");
  await expect(page.locator("#aboutDisclaimer")).toContainText("HDT Pin Map");
  await page.locator("#aboutClose").click();

  await openAppMenu(page);
  await page.locator("#menuVisitedMap").click();
  await expect(page.locator("#visitedMapView")).toBeVisible();
  await expect(page.locator("#visitedMapTitle")).toHaveText("My Visited Map");
  await expect(page.locator("#visitedMapCaption")).toBeVisible();
  await expect(page.locator("#visitedMapCaption")).toHaveText("Your digital RV sticker map — track every state and province your rig has rolled through. Zoom in and tap any state to place or peel off its sticker.");
  await page.locator("#visitedMapClose").click();

  await page.goto("/app.html?invite=fresh-invite-token-abcdefghijklmnopqrstuvwxyz");
  await dismissLaunchSplash(page);
  await expect(page.locator("#inviteBox h1")).toHaveText("HDT Pin Map");
  const manifest = await page.request.get("/manifest.webmanifest");
  expect(await manifest.json()).toMatchObject({ name: "HDT Pin Map", short_name: "HDT Pin Map" });
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Pin Detail left sections start collapsed, auto-expand red hazards, and keep Satellite and Nearby open", async ({ page }) => {
  const { errors } = await boot(page);
  await closePinsDrawer(page);
  await zoomCluster(page);
  await revealMapPin(page, "m1");
  await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  for (const key of ["weight", "fit", "approach", "park"]) {
    await expect(panel.locator(`.pin-sec[data-section="${key}"]`)).toHaveClass(/collapsed/);
    await expect(panel.locator(`.pin-sec[data-section="${key}"] .pin-sec-h`)).toHaveAttribute("aria-expanded", "false");
  }
  await expect(panel.locator(".pin-details-sat > h3")).toHaveText("Satellite View");
  await expect(panel.locator(".pin-details-nearby h3")).toHaveText("Nearby Locations");
  await expect(panel.locator(".pin-details-nearby")).toBeVisible();
  await expect(panel.locator(".pin-details-sat")).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/pin-detail-collapsed.png", fullPage: false });

  await panel.locator('.pin-sec[data-section="fit"] .pin-sec-h').click();
  await expect(panel.locator('.pin-sec[data-section="fit"]')).toHaveClass(/open/);
  await panel.locator('.pin-sec[data-section="fit"] .pin-sec-h').click();
  await expect(panel.locator('.pin-sec[data-section="fit"]')).toHaveClass(/collapsed/);

  await page.locator("#pinDetailsClose").click();
  await openSettings(page);
  await page.locator("#setRigGcw").fill("75000");
  await page.locator("#setRigGcw").blur();
  await page.locator("#setClose").click();
  await revealMapPin(page, "m2");
  await page.locator('#mainLeaflet .mpin[data-key="m2"]').click();
  await expect(panel.locator('.pin-sec[data-section="weight"]')).toHaveClass(/open/);
  await expect(panel.locator('.pin-sec[data-section="weight"]')).toHaveClass(/danger/);
  await expect(panel.locator(".pin-details-weight")).toContainText("OVER BRIDGE WEIGHT");
  await page.screenshot({ path: "/opt/cursor/artifacts/pin-detail-red-warning.png", fullPage: false });

  await page.locator("#pinDetailsClose").click();
  await showStayAwayStatus(page);
  await closePinsDrawer(page);
  await revealMapPin(page, "s0");
  await page.locator('#mainLeaflet .mpin[data-key="s0"]').click();
  await expect(panel.locator('.pin-sec[data-section="park"]')).toHaveClass(/open/);
  await expect(panel.locator(".sa-banner")).toContainText("STAY AWAY — Do not bring a 70+ ft rig");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Help / About is full width with stats, Device vs Shared Data, and one Map Legend on desktop and iPhone", async ({ page }) => {
  const { errors } = await boot(page);
  await openAppMenu(page);
  await page.locator("#menuHelpAbout").click();
  await expect(page.locator("#aboutModal")).toBeVisible();
  await expect(page.locator(".about-rail")).toHaveCount(0);
  await expect(page.locator("#aboutStatsBar")).toBeVisible();
  await expect(page.locator("#aboutVersion")).toHaveText("v2026.12.28.10");
  await expect(page.locator("#aboutPinCount")).toBeVisible();
  await expect(page.locator("#aboutBridgeCount")).toBeVisible();
  await expect(page.locator("#aboutRouteCount")).toBeVisible();
  await expect(page.locator(".about-pv-main")).toContainText("Device vs. Shared Data");
  await page.locator("#aboutTabHelp").click();
  await expect(page.locator("#aboutHelpLegendList")).toBeVisible();
  await expect(page.locator(".about-lglist")).toHaveCount(1);
  await expect(page.locator("#aboutPrivacy")).toContainText("Privacy, PIN Security");
  await expect(page.locator("#aboutFamcamp")).toBeVisible();
  await expect(page.locator("#aboutDisclaimer")).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/about-fullwidth-desktop.png", fullPage: false });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".about-rail")).toHaveCount(0);
  await expect(page.locator(".about-lglist")).toHaveCount(1);
  await page.screenshot({ path: "/opt/cursor/artifacts/about-fullwidth-iphone.png", fullPage: false });
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Admin invites use HDT Pin Map copy, Delete removes a tester, Pending Submissions never stays blank, and Testers show role badges", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const state = await mockV8(page, { submissions: [] });
  await unlock(page, { keepDrawerClosed: true });
  await openAppMenu(page);
  await page.locator("#menuAdminInvites").click();
  await expect(page.locator("#adminInvitesModal")).toBeVisible();
  await expect(page.locator("#adminUsersList")).toContainText("Pat Driver");
  await expect(page.locator("#adminUsersList")).toContainText("Tester");
  await expect(page.locator("#adminUsersList")).toContainText("Read-Only");
  await expect(page.locator("#adminUsersList")).toContainText("Invited");
  await expect(page.locator("#adminUsersList")).toContainText("Admin");
  await expect(page.locator(".delete-user-btn").first()).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/admin-testers-delete.png", fullPage: false });

  await page.locator("#inviteFirstName").fill("Riley");
  await page.locator("#inviteLastName").fill("Camp");
  await page.locator("#inviteEmailField").fill("riley.camp@example.com");
  await page.locator("#adminInviteSubmit").click();
  await expect(page.locator("#adminInviteResult")).toBeVisible();
  await expect(page.locator("#adminUsersList")).toContainText("Riley Camp");
  await expect(page.locator("#adminUsersList")).toContainText("Invited");
  const inviteUrl = await page.locator(".invite-link-url").textContent();

  await page.locator("#copyEmailInviteBtn").click();
  const emailClip = await page.evaluate(() => navigator.clipboard.readText());
  expect(emailClip).toContain("Subject: You're invited to test HDT Pin Map (70+ ft HDT / Big-Rig RV Map)");
  expect(emailClip).toContain("Hi Riley,");
  expect(emailClip).toContain(inviteUrl);
  expect(emailClip).toContain("one-way hashed");

  await page.locator("#copyTextInviteBtn").click();
  const textClip = await page.evaluate(() => navigator.clipboard.readText());
  expect(textClip).toBe("Hi Riley, I'm inviting you to try HDT Pin Map — a free map built specifically for 70+ ft HDT/big-rig RVs (verified parks, bridge clearances, highway approaches, and your own private pins). Tap your personal 48-hr invite link below to pick your own private PIN (hashed so nobody can see it), then log in anytime with your email + PIN: " + inviteUrl);

  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toBe("Permanently delete Pat Driver (pat.driver@example.com)? This removes their account, invite links, and personal pins.");
    await dialog.accept();
  });
  await page.locator('.admin-user-row[data-user-id="user-pat"] .delete-user-btn').click();
  await expect(page.locator("#adminInviteMsg")).toContainText("Deleted Pat Driver");
  await expect(page.locator("#adminUsersList")).not.toContainText("pat.driver@example.com");
  expect(state.deleted).toEqual(["user-pat"]);

  await page.locator("#adminTabSubmissions").click();
  await expect(page.locator("#adminSubmissionsPane")).toBeVisible();
  await expect(page.locator("#adminSubmissionsList")).toContainText("No pending submissions — all caught up!");
  await page.screenshot({ path: "/opt/cursor/artifacts/admin-pending-submissions.png", fullPage: false });

  await page.locator("#adminSubmissionFilter").selectOption("approved");
  await expect(page.locator("#adminSubmissionsList")).toContainText("No approved submissions in this list.");
  await page.locator("#adminSubmissionFilter").selectOption("rejected");
  await expect(page.locator("#adminSubmissionsList")).toContainText("No rejected submissions in this list.");
  await page.locator("#adminSubmissionFilter").selectOption("all");
  await expect(page.locator("#adminSubmissionsList")).toContainText("No submissions in this list.");

  state.submissionsFail = true;
  await page.locator("#adminSubmissionFilter").selectOption("pending");
  await expect(page.locator("#adminSubmissionsList")).toContainText("Could not load submissions. Try again.");

  state.submissionsFail = false;
  state.submissions = [{
    id: "sub-1",
    place: "New River Park",
    location_type: "commercial_rv_park",
    lat: 31.3,
    lon: -99.3,
    status: "pending",
    submitter_name: "Riley Camp",
    submitter_email: "riley.camp@example.com",
    created_at: "2026-12-25T18:00:00Z",
    pin: { place: "New River Park", notes: "Need a 70 ft pull-through." },
  }];
  await page.locator("#adminSubmissionFilter").selectOption("all");
  await page.locator("#adminSubmissionFilter").selectOption("pending");
  await expect(page.locator("#adminSubmissionsList")).toContainText("New River Park");
  await expect(page.locator("#adminSubmissionsList .admin-sub-row")).toHaveCount(1);
  expect(errors.filter((e) => !/status of 500/.test(e)), errors.join("\n")).toEqual([]);
});

test("Edit Mode lets an admin drag a pin on the main map, cancel snaps back, and Save posts moved coordinates", async ({ page }) => {
  const { errors, state } = await boot(page);
  await zoomCluster(page);
  await enableEditMode(page);
  await revealMapPin(page, "m1");
  await page.evaluate(() => {
    const pin = (DATA.pins || []).find((x) => x.number === 1);
    if (pin && window.mainLeaflet) mainLeaflet.setView([pin.lat, pin.lon], 16, { animate: false });
  });
  await expect(page.locator('#mainLeaflet .mpin[data-key="m1"]')).toBeVisible();
  await page.waitForTimeout(180);
  await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
  await expect(page.locator("#pinDetailsPanel")).toBeVisible();
  await expect(page.locator("#pinDetailsPanel")).toContainText("Quiet Dock Park");
  await page.locator("#pinDetailsClose").click();
  await page.waitForTimeout(180);

  const pin = page.locator('#mainLeaflet .mpin[data-key="m1"]');
  await expect(pin).toBeVisible();
  const box = await pin.locator("svg.pushpin").boundingBox() || await pin.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy + 40, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator("#movePinBar")).toHaveCount(0);
  await expect(page.locator("#movePinSave")).toBeVisible();
  await expect(page.locator("#movePinCancel")).toBeVisible();
  await expect(page.locator("#movePinSave")).toHaveText("Save");
  await expect(page.locator("#editModeGroup")).toHaveClass(/is-moving/);

  await page.locator("#movePinCancel").click();
  await expect(page.locator("#movePinBar")).toHaveCount(0);
  await expect(page.locator("#movePinSave")).toBeHidden();
  const afterCancel = await page.evaluate(() => {
    const p = (DATA.pins || []).find((x) => x.number === 1);
    return { lat: p.lat, lon: p.lon };
  });
  expect(afterCancel).toEqual({ lat: 31, lon: -99 });

  const box2 = await pin.boundingBox();
  await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
  await page.mouse.down();
  await page.mouse.move(box2.x + box2.width / 2 + 70, box2.y + box2.height / 2 + 30, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator("#movePinBar")).toHaveCount(0);
  await expect(page.locator("#movePinSave")).toBeVisible();
  await expect(page.locator("#movePinCancel")).toBeVisible();
  await page.locator("#movePinSave").click();
  await expect(page.locator("#movePinBar")).toHaveCount(0);
  await expect(page.locator("#movePinSave")).toBeHidden();
  const post = state.writes.filter((w) => w.path === "/api/pins/recalc-moved").pop();
  expect(post.body.dry_run).toBe(false);
  expect(post.body.lat).not.toBe(31);
  expect(post.body.lon).not.toBe(-99);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Nearby radius defaults to 25 mi and the 15 / 25 / 50 / 100 pills resize the map circle and list", async ({ page }) => {
  const { errors } = await boot(page);
  await zoomCluster(page);
  await revealMapPin(page, "m1");
  await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel.locator('.nb-radius button[aria-pressed="true"]')).toHaveText("25 mi");
  await expect(panel.locator(".nb-list")).toContainText("Sister Park");
  await expect(panel.locator(".nb-list")).not.toContainText("Far Park");
  const radius25 = await page.evaluate(() => mainNearbyCircle && mainNearbyCircle.getRadius());
  expect(radius25).toBeGreaterThan(39000);
  expect(radius25).toBeLessThan(41000);

  await panel.locator('.nb-radius button[data-mi="15"]').click();
  await expect(panel.locator('.nb-radius button[aria-pressed="true"]')).toHaveText("15 mi");
  await expect(panel.locator(".nb-list")).toContainText("Low Bridge Park");
  await expect(panel.locator(".nb-list")).not.toContainText("Sister Park");
  const radius15 = await page.evaluate(() => mainNearbyCircle && mainNearbyCircle.getRadius());
  expect(radius15).toBeLessThan(radius25);

  await panel.locator('.nb-radius button[data-mi="50"]').click();
  await expect(panel.locator(".nb-list")).toContainText("Far Park");
  const radius50 = await page.evaluate(() => mainNearbyCircle && mainNearbyCircle.getRadius());
  expect(radius50).toBeGreaterThan(radius25);

  await panel.locator('.nb-radius button[data-mi="100"]').click();
  await expect(panel.locator('.nb-radius button[aria-pressed="true"]')).toHaveText("100 mi");
  const radius100 = await page.evaluate(() => mainNearbyCircle && mainNearbyCircle.getRadius());
  expect(radius100).toBeGreaterThan(radius50);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Stay-Away pins stay on the map with a red warning and no legend or filter hide control", async ({ page }) => {
  const { errors } = await boot(page);
  await expect(page.locator('#mainLeaflet .mpin[data-key="s0"]')).toHaveCount(0);
  await expect(page.locator('#mapLegend button[data-legend="StayAway"]')).toHaveCount(0);
  await showStayAwayStatus(page);
  await expect(page.locator('#statusOptions input[value="stay_away"]')).toHaveCount(1);
  await closePinsDrawer(page);
  await zoomCluster(page);
  await expect(page.locator('#mainLeaflet .mpin[data-key="s0"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .leaflet-marker-icon', { has: page.locator('.mpin[data-key="s0"]') })).toHaveAttribute("title", "STAY AWAY — Do not bring a 70+ ft rig");
  await revealMapPin(page, "s0");
  const stayBox = await page.locator('#mainLeaflet .mpin[data-key="s0"]').boundingBox();
  await page.mouse.move(stayBox.x + stayBox.width / 2, stayBox.y + stayBox.height / 2);
  await expect(page.locator("#mainLeaflet .leaflet-tooltip")).toContainText("STAY AWAY — Do not bring a 70+ ft rig");
  await revealMapPin(page, "s0");
  await page.locator('#mainLeaflet .mpin[data-key="s0"]').click();
  const stayPanel = page.locator("#pinDetailsPanel");
  await expect(stayPanel.locator(".sa-banner")).toContainText("STAY AWAY — Do not bring a 70+ ft rig");
  await expect(stayPanel.locator(".sa-banner")).toContainText("Steep drop at the pad.");
  await expect(stayPanel.locator(".sa-banner a.dirlink, .sa-banner a.coe-call, .sa-banner a.satlink")).toHaveCount(0);
  await expect(stayPanel.locator(".pin-details-primary-actions a.dirlink").first()).toContainText("Directions");
  await expect(stayPanel.locator(".pin-details-primary-actions a.satlink")).toContainText("Satellite");
  const stayOrder = await stayPanel.evaluate((panel) => {
    const actions = panel.querySelector(".pin-details-primary-actions");
    const alert = panel.querySelector(".pin-details-stay-alert");
    const banner = panel.querySelector(".sa-banner");
    return !!(actions && alert && banner && (actions.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING) && alert.contains(banner));
  });
  expect(stayOrder).toBeTruthy();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Military FamCamp uses the slate star and service-chevron glyph on the map and in Help / About", async ({ page }) => {
  const { errors } = await boot(page);
  await zoomCluster(page);
  const fam = page.locator('#mainLeaflet .mpin[data-key="m12"]');
  await expect(fam).toBeVisible();
  await expect(fam).toHaveAttribute("data-glyph", "military_famcamp");
  await expect(fam.locator("svg.pushpin path.head")).toHaveAttribute("fill", "#334155");
  await expect(fam.locator('svg.pushpin path[fill="#fbbf24"]')).toHaveCount(1);
  await expect(fam.locator('svg.pushpin path[fill="#ffffff"]')).toHaveCount(2);
  await openMapFilters(page);
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="military_famcamp"] svg.pushpin path[fill="#fbbf24"]')).toHaveCount(1);

  await openAppMenu(page);
  await page.locator("#menuHelpAbout").click();
  await page.locator("#aboutTabHelp").click();
  await expect(page.locator("#aboutHelpLegendList")).toContainText("Military Family Camp");
  await expect(page.locator('#aboutHelpLegendList .about-lg.famcamp svg.pushpin path[fill="#fbbf24"]')).toHaveCount(1);
  expect(errors, errors.join("\n")).toEqual([]);
});
