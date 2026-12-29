const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  enterPin,
  openAppMenu,
  attachConsoleGuard,
  dismissLaunchSplash,
  acceptDisclaimerIfOpen,
  openPinsDrawer,
  assertNoHorizontalOverflow,
} = require("./helpers");

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "iPhone", width: 390, height: 844 },
];

const SHARED_PIN = {
  number: 1,
  place: "Public Test Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
  hdt_videos: [
    {
      id: "vid-tester-1",
      title: "Public park walkthrough",
      url: "https://www.youtube.com/watch?v=tester1",
      channel: "HDT Driver",
      published: "2026-12-01",
    },
  ],
};

const PERSONAL_PIN = {
  id: "pp-family-1",
  is_personal: true,
  visibility: "private",
  personal_label: "Personal — Only visible to you",
  label: "Mom's Driveway",
  place: "Mom's Driveway",
  person: "Mom",
  region: "TX",
  color: "Green",
  location_type: "friend",
  lat: 31.2,
  lon: -99.2,
  notes: "Gate code stays private.",
};

function dataPayload(role, personalPins) {
  return {
    pins: {
      updated_at: "2026-12-25T12:00:00Z",
      legend: [
        { color: "Green", hex: "#2e7d32", meaning: "Family" },
        { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      ],
      pins: [SHARED_PIN],
    },
    watched: {},
    personal_pins: personalPins || [],
    role,
  };
}

async function mockPinmap(page, opts) {
  opts = opts || {};
  const state = {
    role: opts.role || "admin",
    users: (opts.users || []).slice(),
    personalPins: (opts.personalPins || []).slice(),
    inviteToken: opts.inviteToken || "invite-token-abcdefghijklmnopqrstuvwxyz012345",
    writes: [],
    revoked: false,
  };
  await mockApi(page, dataPayload(state.role, state.personalPins), null, { role: state.role });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (state.revoked && req.headers()["authorization"]) return json(401, { error: "revoked" });

    if (path === "/unlock" && method === "POST") {
      const body = req.postDataJSON() || {};
      if (body.email) {
        state.role = "viewer";
        return json(200, {
          token: "viewer-token",
          expires_at: Date.now() + 12 * 3600 * 1000,
          role: "viewer",
          user: { id: "user-1", first_name: "Pat", last_name: "Driver", email: body.email, role: "viewer" },
        });
      }
      const role = body.pin === "0000" ? "guest" : "admin";
      state.role = role;
      return json(200, {
        token: role + "-token",
        expires_at: Date.now() + 12 * 3600 * 1000,
        role,
        user: { id: role, first_name: role === "guest" ? "Guest" : "Admin", last_name: "", email: null, role },
      });
    }
    if (path === "/auth/login" && method === "POST") {
      const body = req.postDataJSON() || {};
      state.role = "viewer";
      return json(200, {
        token: "viewer-token",
        expires_at: Date.now() + 12 * 3600 * 1000,
        role: "viewer",
        user: { id: "user-1", first_name: "Pat", last_name: "Driver", email: body.email, role: "viewer" },
      });
    }
    if (path === "/auth/invite" && method === "GET") {
      const token = url.searchParams.get("token");
      if (token !== state.inviteToken) return json(404, { error: "invite_not_found", valid: false });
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
      if (body.token !== state.inviteToken) return json(404, { error: "invite_not_found" });
      state.role = "viewer";
      return json(200, {
        ok: true,
        token: "viewer-token",
        expires_at: Date.now() + 12 * 3600 * 1000,
        role: "viewer",
        user: { id: "user-1", first_name: "Pat", last_name: "Driver", email: "pat.driver@example.com", role: "viewer" },
      });
    }
    if (path === "/data" && method === "GET") {
      return json(200, dataPayload(state.role, state.role === "guest" ? [] : state.personalPins));
    }
    if (path === "/preferences") {
      if (state.role === "guest") return json(403, { error: "guest_read_only" });
      const body = method === "GET" ? {} : (req.postDataJSON() || {});
      if (method === "PATCH" || method === "PUT") state.writes.push({ method, path, body });
      const incoming = body.preferences && typeof body.preferences === "object" ? body.preferences : body;
      state.preferences = Object.assign({}, state.preferences || {}, incoming);
      if (incoming.rig && typeof incoming.rig === "object") {
        state.preferences.rig = Object.assign({}, (state.preferences && state.preferences.rig) || {}, incoming.rig);
      }
      return json(200, { ok: true, preferences: state.preferences || {}, updated_at: "2026-12-25T16:00:00Z" });
    }
    if (path === "/admin/users" && method === "GET") return json(200, { users: state.users });
    if (path === "/admin/submissions" && method === "GET") return json(200, { submissions: [], pending_count: 0 });
    if (path === "/admin/invites" && method === "POST") {
      const body = req.postDataJSON() || {};
      const user = {
        id: "user-new",
        first_name: body.first_name,
        last_name: body.last_name,
        email: String(body.email || "").toLowerCase(),
        role: body.role || "viewer",
        status: "invited",
        created_at: new Date().toISOString(),
        last_login_at: null,
      };
      state.users = [user].concat(state.users.filter((u) => u.email !== user.email));
      state.inviteToken = "fresh-invite-token-abcdefghijklmnopqrstuvwxyz";
      return json(201, { user, invite_token: state.inviteToken, expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString() });
    }
    const revoke = /^\/admin\/users\/([^/]+)\/revoke$/.exec(path);
    if (revoke && method === "POST") {
      state.users = state.users.map((u) => (u.id === revoke[1] ? Object.assign({}, u, { status: "revoked" }) : u));
      const user = state.users.find((u) => u.id === revoke[1]);
      return json(200, { ok: true, user });
    }
    const reset = /^\/admin\/users\/([^/]+)\/reset-invite$/.exec(path);
    if (reset && method === "POST") {
      state.users = state.users.map((u) => (u.id === reset[1] ? Object.assign({}, u, { status: "invited" }) : u));
      state.inviteToken = "reset-invite-token-abcdefghijklmnopqrstuvwxyz";
      const user = state.users.find((u) => u.id === reset[1]);
      return json(200, { ok: true, user, invite_token: state.inviteToken, expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString() });
    }
    if (path === "/personal-pins" && method === "POST") {
      const body = req.postDataJSON() || {};
      const pin = Object.assign({}, PERSONAL_PIN, body, {
        id: "pp-new-" + (state.personalPins.length + 1),
        place: body.place || body.label,
        label: body.label,
        is_personal: true,
        personal_label: "Personal — Only visible to you",
      });
      state.personalPins.push(pin);
      state.writes.push({ method, path, body });
      return json(201, { ok: true, pin });
    }
    const personalId = /^\/personal-pins\/([^/]+)$/.exec(path);
    if (personalId && method === "PUT") {
      const body = req.postDataJSON() || {};
      state.personalPins = state.personalPins.map((p) => (p.id === personalId[1] ? Object.assign({}, p, body, { place: body.place || body.label || p.place }) : p));
      const pin = state.personalPins.find((p) => p.id === personalId[1]);
      state.writes.push({ method, path, body });
      return json(200, { ok: true, pin });
    }
    if (personalId && method === "DELETE") {
      state.personalPins = state.personalPins.filter((p) => p.id !== personalId[1]);
      state.writes.push({ method, path });
      return json(200, { ok: true, id: personalId[1] });
    }
    if (path === "/watched" && method === "POST") {
      state.writes.push({ method, path, body: req.postDataJSON() });
      return json(200, { ok: true, watched: {} });
    }
    if (path === "/pin" && method === "POST") {
      state.writes.push({ method, path, body: req.postDataJSON() });
      return json(403, { error: state.role === "guest" ? "guest_read_only" : "Read-only tester access" });
    }
    if (path === "/coe_parks") return json(200, { parks: [], plotted_count: 0, total_count: 0 });
    return json(404, { error: "not_found" });
  });
  return state;
}

async function openSharedCard(page) {
  await openPinsDrawer(page);
  const card = page.locator('#list details.pin[data-pin="1"]');
  if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
  await expect(card).toHaveJSProperty("open", true);
  return card;
}

test("referrer policy and version ship in both HTML shells", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockPinmap(page, { role: "admin" });
  await page.goto("/app.html");
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "strict-origin-when-cross-origin");
  await unlock(page, { keepDrawerClosed: true });
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.13");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("iPhone sign-in screen keeps the version and Refresh reachable", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPinmap(page, { role: "admin" });
  await page.goto("/app.html");
  await dismissLaunchSplash(page);
  await expect(page.locator("#signInEmail")).toBeVisible();
  await expect(page.locator("#signInPin")).toBeVisible();
  await expect(page.locator("#signInSubmit")).toBeVisible();
  await expect(page.locator("#loginTabAdmin")).toHaveCount(0);
  await expect(page.locator("#loginTabTester")).toHaveCount(0);
  await expect(page.locator("#pinRefresh")).toBeVisible();
  const refresh = await page.locator("#pinRefresh").boundingBox();
  expect(refresh, "Refresh button should be on screen").toBeTruthy();
  expect(refresh.y + refresh.height).toBeLessThanOrEqual(844);
  await assertNoHorizontalOverflow(page);
  expect(errors, errors.join("\n")).toEqual([]);
});

for (const viewport of VIEWPORTS) {
  test.describe(`HDT Pin Map v2026.12.29.13 ${viewport.name}`, () => {
    test("admin can invite, copy, list, revoke, and reset a tester", async ({ page }) => {
      const errors = attachConsoleGuard(page);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      page.on("dialog", (d) => d.accept());
      await mockPinmap(page, { role: "admin", users: [] });
      await unlock(page, { keepDrawerClosed: true });
      await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.13");

      await openAppMenu(page);
      await expect(page.locator("#menuAdminInvites")).toBeVisible();
      const menuColor = await page.locator("#menuAdminInvites").evaluate((el) => getComputedStyle(el).color);
      expect(menuColor).not.toBe("rgb(255, 255, 255)");
      await page.locator("#menuAdminInvites").click();
      await expect(page.locator("#adminInvitesModal")).toBeVisible();
      await assertNoHorizontalOverflow(page);

      await page.locator("#inviteFirstName").fill("Pat");
      await page.locator("#inviteLastName").fill("Driver");
      await page.locator("#inviteEmailField").fill("pat.driver@example.com");
      await expect(page.locator("#inviteRole")).toHaveValue("viewer");
      await page.locator("#adminInviteSubmit").click();
      await expect(page.locator("#adminInviteResult")).toBeVisible();
      await expect(page.locator(".invite-link-url")).toContainText("?invite=");
      await expect(page.locator("#copyEmailInviteBtn")).toHaveText("Copy Email Invite");
      await expect(page.locator("#copyTextInviteBtn")).toHaveText("Copy Text Invite");
      await expect(page.getByRole("button", { name: "Copy Link Only" })).toHaveCount(0);
      await page.locator("#copyEmailInviteBtn").click();
      await expect(page.locator("#copyEmailInviteBtn")).toHaveText("Copied!");

      await expect(page.locator("#adminUsersList")).toContainText("Pat Driver");
      await expect(page.locator("#adminUsersList")).toContainText("pat.driver@example.com");
      await expect(page.locator("#adminUsersList")).toContainText("Invited");
      await expect(page.locator("#adminUsersList")).toContainText("Read-Only");
      await expect(page.locator("#adminUsersList")).toContainText("Tester");

      await page.locator(".revoke-user-btn").click();
      await expect(page.locator("#adminUsersList")).toContainText("Revoked");
      await page.locator(".reset-invite-btn").click();
      await expect(page.locator(".invite-link-url")).toContainText("reset-invite-token");
      await page.locator("#copyTextInviteBtn").click();
      await expect(page.locator("#copyTextInviteBtn")).toHaveText("Copied!");
      await expect(page.locator("#adminUsersList")).toContainText("Invited");
      expect(errors, errors.join("\n")).toEqual([]);
    });

    test("one-time invite link sets a personal PIN and opens the map as a tester", async ({ page }) => {
      const errors = attachConsoleGuard(page);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await mockPinmap(page, { role: "viewer", personalPins: [PERSONAL_PIN] });
      await page.goto("/app.html?invite=invite-token-abcdefghijklmnopqrstuvwxyz012345");
      await acceptDisclaimerIfOpen(page);
      await dismissLaunchSplash(page);
      await expect(page.locator("#inviteBox")).toBeVisible();
      await expect(page.locator("#inviteName")).toHaveText("Pat Driver");
      await expect(page.locator("#inviteEmail")).toHaveText("pat.driver@example.com");
      await expect(page.locator("#inviteBox")).toContainText("Your PIN is one-way hashed on the server — neither the admin nor the server can ever read or recover it.");
      await page.locator("#invitePin").fill("2468");
      await page.locator("#invitePinConfirm").fill("2468");
      await page.locator("#inviteSubmit").click();
      await page.locator("#app").waitFor({ state: "visible" });
      expect(page.url()).not.toContain("invite=");
      const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem("pinmapSession")));
      expect(session.role).toBe("viewer");
      await expect(page.locator("#guestBadge")).toHaveText("Tester (read-only)");
      expect(errors, errors.join("\n")).toEqual([]);
    });

    test("tester login with email and personal PIN works", async ({ page }) => {
      const errors = attachConsoleGuard(page);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await mockPinmap(page, { role: "viewer", personalPins: [PERSONAL_PIN] });
      await page.goto("/app.html");
      await dismissLaunchSplash(page);
      await expect(page.locator("#signInEmail")).toBeVisible();
      await page.locator("#signInEmail").fill("pat.driver@example.com");
      await page.locator("#signInPin").fill("2468");
      await page.locator("#signInSubmit").click();
      await page.locator("#app").waitFor({ state: "visible" });
      const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem("pinmapSession")));
      expect(session.role).toBe("viewer");
      await expect(page.locator("#guestBadge")).toHaveText("Tester (read-only)");
      expect(errors, errors.join("\n")).toEqual([]);
    });

    test("viewer is read-only on shared pins and can manage personal pins", async ({ page }) => {
      const errors = attachConsoleGuard(page);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      page.on("dialog", (d) => d.accept());
      const state = await mockPinmap(page, { role: "viewer", personalPins: [PERSONAL_PIN] });
      await page.goto("/app.html");
      await dismissLaunchSplash(page);
      await page.locator("#signInEmail").fill("pat.driver@example.com");
      await page.locator("#signInPin").fill("2468");
      await page.locator("#signInSubmit").click();
      await page.locator("#app").waitFor({ state: "visible" });
      const wiz = page.locator("#rigWizard");
      if (await wiz.isVisible()) await page.locator("#wizSkip").click();

      await openAppMenu(page);
      await expect(page.locator("#menuAdminInvites")).toBeHidden();
      await page.keyboard.press("Escape");

      await expect(page.locator("#editModePill")).toHaveCount(0);
      const shared = await openSharedCard(page);
      await expect(shared.locator(".edit-pin-btn")).toHaveCount(0);
      await expect(shared.locator(".move-pin-btn")).toHaveCount(0);
      await expect(shared.locator(".delete-personal-btn")).toHaveCount(0);
      await shared.locator("#w_vid-tester-1").check();
      await expect(page.locator("#msg")).toHaveText("Saved.");
      expect(state.writes.filter((w) => w.path === "/watched")).toEqual([]);
      await expect.poll(() => state.writes.filter((w) => w.path === "/preferences" && w.method === "PATCH").length).toBeGreaterThan(0);

      const personal = page.locator('#list details.pin[data-pin="ppp-family-1"]');
      await expect(personal).toBeVisible();
      await expect(personal).toContainText("Personal — Only visible to you");
      if (!(await personal.evaluate((el) => el.open))) await personal.locator("summary.pinhead").click();
      await expect(personal.locator(".personal-pin-label")).toHaveText("Personal — Only visible to you");
      await expect(personal.locator(".edit-personal-btn")).toBeVisible();
      await expect(personal.locator(".move-personal-btn")).toBeVisible();
      await expect(personal.locator(".delete-personal-btn")).toBeVisible();

      await page.locator("#addPersonalPinBtn").click();
      await expect(page.locator("#personalPinModal")).toBeVisible();
      await page.locator("#personalPinLabel").fill("Brother Shop");
      await page.locator("#personalPinManualCoords").locator("summary").click();
      await page.locator("#personalPinLat").fill("31.4");
      await page.locator("#personalPinLon").fill("-99.4");
      await page.locator("#personalPinLon").dispatchEvent("change");
      await page.locator("#personalPinSave").click();
      await expect(page.locator("#personalPinModal")).toBeHidden();
      await expect(page.locator("#list")).toContainText("Brother Shop");
      expect(state.writes.some((w) => w.method === "POST" && w.path === "/personal-pins")).toBeTruthy();

      const added = page.locator("#list details.pin", { hasText: "Brother Shop" });
      if (!(await added.evaluate((el) => el.open))) await added.locator("summary.pinhead").click();
      await added.locator(".edit-personal-btn").click();
      await page.locator("#personalPinLabel").fill("Brother Shop Updated");
      await page.locator("#personalPinSave").click();
      await expect(page.locator("#list")).toContainText("Brother Shop Updated");

      const updated = page.locator("#list details.pin", { hasText: "Brother Shop Updated" });
      if (!(await updated.evaluate((el) => el.open))) await updated.locator("summary.pinhead").click();
      await updated.locator(".delete-personal-btn").click();
      await expect(page.locator("#list")).not.toContainText("Brother Shop Updated");
      expect(state.writes.some((w) => w.method === "DELETE" && String(w.path).startsWith("/personal-pins/"))).toBeTruthy();
      expect(errors, errors.join("\n")).toEqual([]);
    });
  });
}

test("expired invite links show a clear error", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockApi(page, dataPayload("admin", []), null, { role: "admin" });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/auth/invite**", async (route) => {
    await route.fulfill({ status: 410, contentType: "application/json", body: JSON.stringify({ error: "invite_expired", valid: false }) });
  });
  await page.goto("/app.html?invite=expired-token-abcdefghijklmnopqrstuvwxyz");
  await acceptDisclaimerIfOpen(page);
  await dismissLaunchSplash(page);
  await expect(page.locator("#inviteBox")).toBeVisible();
  await expect(page.locator("#inviteMsg")).toContainText("expired");
  expect(errors.filter((t) => !/410/.test(t)), errors.join("\n")).toEqual([]);
});
