const { test, expect } = require("@playwright/test");
const {
  mockTiles,
  unlock,
  enterPin,
  openAppMenu,
  openSettings,
  attachConsoleGuard,
  dismissLaunchSplash,
  openPinsDrawer,
  closePinsDrawer,
  detailsRoot,
  dismissRigWizardIfOpen,
  revealMapPin,
  openMapFilters,
} = require("./helpers");

const LABEL = "I am a veteran, active duty, or have authorized military base access (DoD/MWR)";
const TIP = "Why we ask: Turning on this checkbox unlocks military location data for Military Family Camps and MWR parks on your map. Eligible users (veterans, active duty, retirees, and authorized DoD cardholders) would want to turn this on. We will never ask for military ID or paperwork, and this setting or information is never shared publicly with anybody.";
const HELP = TIP;

const COMMERCIAL = {
  number: 70,
  place: "Lakeside RV Resort",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  location_type: "commercial_rv_park",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
};
const FAMCAMP = {
  number: 12,
  place: "Lackland FamCamp",
  region: "TX",
  color: "Green",
  meaning: "Family",
  location_type: "military_famcamp",
  military_branch: "Air Force",
  status: "confirmed",
  fit_verified: true,
  lat: 35.8,
  lon: -101.8,
  is_rv_park: true,
};
const BTBT = {
  number: 90,
  place: "BTBT Pullout",
  region: "TX",
  color: "Purple",
  meaning: "BTBT",
  location_type: "dispersed_public_land",
  status: "confirmed",
  fit_verified: true,
  lat: 27.6,
  lon: -97.4,
};
const GUESS = {
  number: 8,
  place: "Best Guess Stop",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  location_type: "overnight_parking",
  status: "best guess",
  fit_verified: true,
  map_placement: "best guess",
  lat: 33.9,
  lon: -94.2,
};
const COE = {
  version: "1.0",
  plotted_count: 1,
  parks: [{
    id: "COE-1",
    facility_id: "1",
    name: "Canyon Lake COE",
    state: "TX",
    lake_or_project: "Canyon Lake",
    lat: 29.4,
    lon: -103.6,
    status: "open",
    status_label: "Open",
    sites_45_plus: 4,
    sites_60_plus: 2,
    sites_70_plus: 1,
    max_site_length_ft: 75,
    pull_through_count: 3,
  }],
};

function dataPayload(role, isVeteran, pins) {
  const payload = {
    pins: {
      updated_at: "2026-12-25T12:00:00Z",
      legend: [
        { color: "Green", hex: "#2e7d32", meaning: "Family" },
        { color: "Blue", hex: "#1565c0", meaning: "Locations" },
        { color: "Purple", hex: "#6d28d9", meaning: "BTBT" },
      ],
      pins: pins || [COMMERCIAL, FAMCAMP, GUESS],
      btbt_pins: [BTBT],
    },
    watched: {},
    personal_pins: [],
    role,
    is_veteran: role === "admin" ? true : !!isVeteran,
    veteran_attested_at: isVeteran || role === "admin" ? "2026-12-25T12:00:00Z" : null,
  };
  if (role !== "guest") {
    payload.user = {
      id: role === "admin" ? "admin" : "user-1",
      first_name: role === "admin" ? "Admin" : "Pat",
      last_name: "Driver",
      email: role === "admin" ? null : "pat.driver@example.com",
      role,
      is_veteran: payload.is_veteran,
      veteran_attested_at: payload.veteran_attested_at,
    };
    payload.user_preferences = {};
  }
  return payload;
}

async function mockVeteranApi(page, opts) {
  opts = opts || {};
  const state = {
    role: opts.role || "admin",
    isVeteran: opts.role === "admin" ? true : !!opts.isVeteran,
    pins: opts.pins || [COMMERCIAL, FAMCAMP, GUESS],
    users: opts.users || [{
      id: "user-1",
      first_name: "Pat",
      last_name: "Driver",
      email: "pat.driver@example.com",
      role: "viewer",
      status: "active",
      is_veteran: false,
      veteran_attested_at: null,
    }],
    acceptBodies: [],
    mePatches: [],
    adminPatches: [],
    inviteToken: "invite-token-abcdefghijklmnopqrstuvwxyz012345",
  };
  await mockTiles(page);
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const sessionBody = () => ({
      token: state.role + "-token",
      expires_at: Date.now() + 12 * 3600 * 1000,
      role: state.role,
      is_veteran: state.role === "admin" ? true : state.role === "guest" ? false : state.isVeteran,
      veteran_attested_at: state.isVeteran || state.role === "admin" ? "2026-12-25T12:00:00Z" : null,
      user: {
        id: state.role === "viewer" ? "user-1" : state.role,
        first_name: state.role === "guest" ? "Guest" : state.role === "admin" ? "Admin" : "Pat",
        last_name: "Driver",
        email: state.role === "viewer" ? "pat.driver@example.com" : null,
        role: state.role,
        is_veteran: state.role === "admin" ? true : state.role === "guest" ? false : state.isVeteran,
        veteran_attested_at: state.isVeteran || state.role === "admin" ? "2026-12-25T12:00:00Z" : null,
      },
    });

    if (path === "/unlock" && method === "POST") {
      const body = req.postDataJSON() || {};
      if (body.email) state.role = "viewer";
      else state.role = body.pin === "0000" ? "guest" : "admin";
      if (state.role === "admin") state.isVeteran = true;
      if (state.role === "guest") state.isVeteran = false;
      return json(200, sessionBody());
    }
    if (path === "/auth/login" && method === "POST") {
      state.role = "viewer";
      return json(200, sessionBody());
    }
    if (path === "/auth/invite" && method === "GET") {
      return json(200, {
        valid: true,
        first_name: "Pat",
        last_name: "Driver",
        email: "pat.driver@example.com",
        role: "viewer",
        expires_at: new Date(Date.now() + 3600 * 1000).toISOString(),
      });
    }
    if (path === "/auth/accept-invite" && method === "POST") {
      const body = req.postDataJSON() || {};
      state.acceptBodies.push(body);
      state.role = "viewer";
      state.isVeteran = !!body.is_veteran;
      return json(200, Object.assign({ ok: true }, sessionBody()));
    }
    if ((path === "/auth/me" || path === "/session" || path === "/me") && method === "GET") {
      return json(200, sessionBody());
    }
    if (path === "/auth/me" && method === "PATCH") {
      if (state.role === "guest") return json(403, { error: "guest_read_only" });
      const body = req.postDataJSON() || {};
      state.mePatches.push(body);
      if (state.role !== "admin") state.isVeteran = !!body.is_veteran;
      return json(200, {
        ok: true,
        is_veteran: state.role === "admin" ? true : state.isVeteran,
        veteran_attested_at: state.isVeteran || state.role === "admin" ? "2026-12-25T16:00:00Z" : null,
        user: sessionBody().user,
      });
    }
    if (path === "/data" && method === "GET") {
      const pins = (state.pins || []).filter((p) => state.role === "admin" || state.isVeteran || p.location_type !== "military_famcamp");
      return json(200, dataPayload(state.role, state.isVeteran, pins));
    }
    if (path === "/preferences") {
      if (state.role === "guest") return json(403, { error: "guest_read_only" });
      return json(200, { ok: true, preferences: {}, updated_at: "2026-12-25T16:00:00Z" });
    }
    if (path === "/coe_parks" || path === "/coe") return json(200, COE);
    if (path === "/admin/users" && method === "GET") return json(200, { users: state.users });
    if (path.startsWith("/admin/users/") && method === "PATCH") {
      const id = decodeURIComponent(path.slice("/admin/users/".length));
      const body = req.postDataJSON() || {};
      state.adminPatches.push({ id, body });
      state.users = state.users.map((u) => String(u.id) === String(id) ? Object.assign({}, u, { is_veteran: !!body.is_veteran, veteran_attested_at: body.is_veteran ? "2026-12-25T16:00:00Z" : null }) : u);
      const user = state.users.find((u) => String(u.id) === String(id));
      return json(200, { ok: true, user });
    }
    if (path === "/admin/submissions") return json(200, { submissions: [], pending_count: 0 });
    if (path === "/admin/reports") return json(200, { reports: [], pending_count: 0 });
    if (path === "/personal-pins") return json(200, { pins: [] });
    return json(404, { error: "not_found" });
  });
  return state;
}

async function openFamCampFilter(page) {
  await openPinsDrawer(page);
  await page.locator("#catTrigger").click();
  await expect(page.locator("#catMenu")).toBeVisible();
}

async function famCampLegend(page) {
  await openMapFilters(page);
  return page.locator('#mapLegend .map-filter-opt[data-legend="military_famcamp"]');
}

test("invite signup veteran checkbox is unchecked, labeled, and sent to accept-invite", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockVeteranApi(page, { role: "viewer", isVeteran: false });
  await page.goto("/app.html?invite=" + state.inviteToken);
  await dismissLaunchSplash(page);
  await expect(page.locator("#inviteForm")).toBeVisible();
  const box = page.locator("#inviteVeteranCheck");
  await expect(box).toBeVisible();
  await expect(box).not.toBeChecked();
  await expect(page.locator('label[for="inviteVeteranCheck"]')).toHaveText(LABEL);
  await expect(page.locator('label[for="inviteVeteranCheck"]')).toHaveAttribute("title", TIP);
  await expect(page.locator("#inviteVeteranHelp")).toHaveText(HELP);
  await expect(page.locator("#inviteVeteranInfo")).toHaveAttribute("title", TIP);
  await page.locator("#inviteVeteranInfo").click();
  await expect(page.locator("#inviteVeteranPop")).toBeVisible();
  await expect(page.locator("#inviteVeteranPop")).toHaveText(TIP);
  await page.locator("#invitePin").fill("2468");
  await page.locator("#invitePinConfirm").fill("2468");
  await box.check();
  await page.locator("#inviteSubmit").click();
  await expect(page.locator("#app")).toBeVisible();
  expect(state.acceptBodies).toHaveLength(1);
  expect(state.acceptBodies[0].is_veteran).toBe(true);
  expect(state.acceptBodies[0].token).toBe(state.inviteToken);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("invite signup sends is_veteran false when the box stays unchecked", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockVeteranApi(page, { role: "viewer", isVeteran: false });
  await page.goto("/app.html?invite=" + state.inviteToken);
  await dismissLaunchSplash(page);
  await expect(page.locator("#inviteVeteranCheck")).not.toBeChecked();
  await page.locator("#invitePin").fill("2468");
  await page.locator("#invitePinConfirm").fill("2468");
  await page.locator("#inviteSubmit").click();
  await expect(page.locator("#app")).toBeVisible();
  expect(state.acceptBodies[0].is_veteran).toBe(false);
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="military_famcamp"]')).toHaveCount(0);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("viewer can toggle Military FamCamp access in Settings and the map updates", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockVeteranApi(page, { role: "viewer", isVeteran: false });
  await page.goto("/app.html");
  await dismissLaunchSplash(page);
  await page.locator("#signInEmail").fill("pat.driver@example.com");
  await page.locator("#signInPin").fill("2468");
  await page.locator("#signInSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  await dismissRigWizardIfOpen(page);
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="military_famcamp"]')).toHaveCount(0);
  await openFamCampFilter(page);
  await expect(page.locator('#catOptions input[type=checkbox][value="military_famcamp"]')).toHaveCount(0);
  await expect(page.locator('#catOptions input[type=checkbox][value="commercial_rv_park"]')).toHaveCount(1);
  await page.locator("#q").click();
  await closePinsDrawer(page);

  await openSettings(page);
  await expect(page.locator("#setProfileGroup")).toBeVisible();
  await expect(page.locator("#setVeteranCheck")).toBeVisible();
  await expect(page.locator("#setVeteranCheck")).not.toBeChecked();
  await expect(page.locator('label[for="setVeteranCheck"]')).toHaveAttribute("title", TIP);
  await expect(page.locator("#setVeteranInfo")).toHaveAttribute("title", TIP);
  await expect(page.locator("#setVeteranHelp")).toHaveText(HELP);
  await page.locator("#setVeteranInfo").click();
  await expect(page.locator("#setVeteranPop")).toBeVisible();
  await expect(page.locator("#setVeteranPop")).toHaveText(TIP);
  await page.locator("#setVeteranCheck").check();
  await expect.poll(() => state.mePatches.length).toBe(1);
  expect(state.mePatches[0]).toEqual({ is_veteran: true });
  await expect(page.locator("#setVeteranStatus")).toContainText("Military Family Camps are now on your map.");
  await page.locator("#setClose").click();
  await expect(await famCampLegend(page)).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-key="m12"]')).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Guest 0000 cannot see or change Military FamCamp access", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockVeteranApi(page, { role: "guest", isVeteran: false });
  await page.goto("/app.html");
  await enterPin(page, "0000");
  await page.locator("#app").waitFor({ state: "visible" });
  await dismissRigWizardIfOpen(page);
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="military_famcamp"]')).toHaveCount(0);
  await openPinsDrawer(page);
  await expect(page.locator("#showCoe")).toBeVisible();
  await openFamCampFilter(page);
  await expect(page.locator('#catOptions input[type=checkbox][value="military_famcamp"]')).toHaveCount(0);
  await page.locator("#q").click();
  await closePinsDrawer(page);
  await openSettings(page);
  await expect(page.locator("#setProfileGroup")).toBeHidden();
  expect(state.mePatches).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("admin always sees Military FamCamps and can toggle a tester from Admin / Invites", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockVeteranApi(page, { role: "admin", isVeteran: true });
  await unlock(page, { keepDrawerClosed: true });
  await expect(await famCampLegend(page)).toBeVisible();
  await openSettings(page);
  await expect(page.locator("#setVeteranCheck")).toBeChecked();
  await expect(page.locator("#setVeteranCheck")).toBeDisabled();
  await expect(page.locator("#setVeteranAdminNote")).toBeVisible();
  await page.locator("#setClose").click();

  await openAppMenu(page);
  await page.locator("#menuAdminInvites").click();
  await expect(page.locator("#adminInvitesModal")).toBeVisible();
  const row = page.locator('.admin-user-row[data-user-id="user-1"]');
  await expect(row.locator(".admin-vet-badge")).toHaveText("Military Family Camps off");
  await row.locator(".admin-vet-toggle").check();
  await expect.poll(() => state.adminPatches.length).toBe(1);
  expect(state.adminPatches[0]).toEqual({ id: "user-1", body: { is_veteran: true } });
  await expect(row.locator(".admin-vet-badge")).toHaveText("Military Family Camps on");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Help / About includes the Military FamCamps callout", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockVeteranApi(page, { role: "admin" });
  await unlock(page, { keepDrawerClosed: true });
  await openAppMenu(page);
  await page.locator("#menuHelpAbout").click();
  await expect(page.locator("#aboutFamcamp")).toBeVisible();
  await expect(page.locator("#aboutFamcampTitle")).toHaveText("Military Family Camps (Veterans & Authorized DoD Access)");
  await expect(page.locator("#aboutFamcamp")).toContainText("Army, Air Force, Navy, Marine Corps, Coast Guard, and Space Force");
  await expect(page.locator("#aboutFamcamp")).toContainText("We never ask for military IDs, service numbers, or documentation.");
  await expect(page.locator("#aboutFamcamp")).toContainText("your status is never shared publicly");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("approved pushpin glyphs replace map numbers and keep numbers in Pin Detail", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockVeteranApi(page, { role: "admin", isVeteran: true });
  await unlock(page, { keepDrawerClosed: true });
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.10");

  await revealMapPin(page, "m70");
  const commercial = page.locator('#mainLeaflet .mpin[data-key="m70"]');
  await expect(commercial).toBeVisible();
  await expect(commercial).toHaveAttribute("data-glyph", "commercial_rv_park");
  await expect(commercial.locator("svg.pushpin")).toBeVisible();
  await expect(commercial.locator("svg.pushpin path.head")).toHaveAttribute("fill", "#2563eb");
  await expect(commercial.locator(".pin-num")).toBeHidden();

  await revealMapPin(page, "m12");
  const fam = page.locator('#mainLeaflet .mpin[data-key="m12"]');
  await expect(fam).toHaveAttribute("data-glyph", "military_famcamp");
  await expect(fam).toHaveAttribute("data-fill", "#334155");
  await expect(fam.locator("svg.pushpin path.head")).toHaveAttribute("fill", "#334155");
  await expect(fam.locator('svg.pushpin path[fill="#fbbf24"]')).toHaveCount(1);

  await revealMapPin(page, "b90");
  const btbt = page.locator('#mainLeaflet .mpin[data-key="b90"]');
  await expect(btbt).toHaveAttribute("data-glyph", "dispersed_public_land");
  await expect(btbt).toHaveAttribute("data-fill", "#6d28d9");
  await expect(btbt.locator("svg.pushpin path.head")).toHaveAttribute("fill", "#6d28d9");

  await revealMapPin(page, "m8");
  const guess = page.locator('#mainLeaflet .mpin[data-key="m8"]');
  await expect(guess.locator("svg.pushpin circle.ring")).toHaveAttribute("stroke", "#f59e0b");
  await expect(guess.locator("svg.pushpin circle.ring")).toHaveAttribute("stroke-dasharray", "4.5 3");
  await expect(guess.locator("svg.pushpin .guess-q")).toHaveText("?");

  await openMapFilters(page);
  await expect(page.locator('#mapLegend .map-filter-opt[data-legend="military_famcamp"] svg.pushpin path[fill="#fbbf24"]')).toHaveCount(1);
  await page.locator("#mapFiltersBtn").click();
  await expect(page.locator("#mapFiltersPanel")).toBeHidden();
  await openPinsDrawer(page);
  await expect(page.locator("#showCoe")).toBeVisible();
  await expect(page.locator("#showCoe")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('#mainLeaflet .mpin[data-glyph="coe"]')).toBeVisible();
  await expect(page.locator('#mainLeaflet .mpin[data-glyph="coe"] svg.pushpin path.head')).toHaveAttribute("fill", "#0f766e");

  await revealMapPin(page, "m70");
  await page.locator('#mainLeaflet .mpin[data-key="m70"]').click();
  const details = detailsRoot(page);
  await expect(details).toBeVisible();
  await expect(details).toContainText("70");
  await expect(details).toContainText("Lakeside RV Resort");

  await revealMapPin(page, "m12");
  await page.locator('#mainLeaflet .mpin[data-key="m12"]').click();
  await expect(detailsRoot(page)).toContainText("12");
  await expect(detailsRoot(page)).toContainText("Lackland FamCamp");
  await expect(detailsRoot(page)).toContainText("Air Force");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("veteran viewer sees FamCamp legend and filter while COE stays available", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockVeteranApi(page, { role: "viewer", isVeteran: true });
  await page.goto("/app.html");
  await dismissLaunchSplash(page);
  await page.locator("#signInEmail").fill("pat.driver@example.com");
  await page.locator("#signInPin").fill("2468");
  await page.locator("#signInSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  await dismissRigWizardIfOpen(page);
  await expect(await famCampLegend(page)).toBeVisible();
  await openPinsDrawer(page);
  await expect(page.locator("#showCoe")).toBeVisible();
  await openFamCampFilter(page);
  await expect(page.locator('#catOptions input[type=checkbox][value="military_famcamp"]')).toHaveCount(1);
  expect(errors, errors.join("\n")).toEqual([]);
});
