const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  clickLock,
  openSettings,
  openAdminMenuControls,
  attachConsoleGuard,
  dismissLaunchSplash,
  dismissRigWizardIfOpen,
  revealMapPin,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-25T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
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
        access_geometry: {
          status: "clean",
          entrance_lat: 31.0,
          entrance_lon: -99.0,
          route_segments: [
            { kind: "approach", label: "From I-10 Westbound", coords: [[30.99, -99.04], [31.0, -99.0]] },
            { kind: "approach", label: "From I-10 Eastbound", coords: [[31.01, -98.96], [31.0, -99.0]] },
          ],
        },
      },
    ],
  },
  watched: {},
  personal_pins: [],
};

const SENT_MSG = "If an account exists for that email, we sent a one-time PIN reset link. Check your inbox (and spam folder) — the link expires in 15 minutes.";

async function mockPinRecoveryApi(page, opts) {
  opts = opts || {};
  const state = {
    role: opts.role || "viewer",
    loginEmail: opts.loginEmail || "pat.driver@example.com",
    loginPin: opts.loginPin || "2468",
    currentPin: opts.currentPin || "2468",
    resetToken: opts.resetToken || "reset-token-abcdefghijklmnopqrstuvwxyz012345",
    resetStatus: opts.resetStatus || 200,
    forgotStatus: opts.forgotStatus || 200,
    forgotRetry: opts.forgotRetry || 125,
    changeStatus: opts.changeStatus || 200,
    changeBody: opts.changeBody || { ok: true },
    resetSaveStatus: opts.resetSaveStatus || 200,
    resetSaveBody: opts.resetSaveBody || { ok: true },
    sessionAlive: true,
    lastForgot: null,
    lastResetSave: null,
    lastChange: null,
    lastChangeEmail: null,
    takenEmails: opts.takenEmails || ["taken.driver@example.com"],
  };
  await mockApi(page, DATA, null, { role: state.role });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathName = url.pathname;
    const method = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (pathName === "/unlock" && method === "POST") {
      const body = req.postDataJSON() || {};
      if (body.pin === "0000") {
        state.role = "guest";
        return json(200, {
          token: "guest-token",
          expires_at: Date.now() + 12 * 3600 * 1000,
          role: "guest",
          user: { id: "guest", first_name: "Guest", last_name: "", email: null, role: "guest" },
        });
      }
      if (body.pin === "1234") {
        state.role = "admin";
        return json(200, {
          token: "admin-token",
          expires_at: Date.now() + 12 * 3600 * 1000,
          role: "admin",
          user: { id: "admin", first_name: "Admin", last_name: "", email: null, role: "admin" },
        });
      }
      return json(401, { error: "bad_pin", remaining: 4 });
    }
    if (pathName === "/auth/login" && method === "POST") {
      const body = req.postDataJSON() || {};
      if (String(body.email || "").toLowerCase() !== String(state.loginEmail || "").toLowerCase() || body.pin !== state.loginPin) {
        return json(401, { error: "invalid_credentials", remaining: 4 });
      }
      state.role = "viewer";
      state.sessionAlive = true;
      return json(200, {
        token: "viewer-token",
        expires_at: Date.now() + 12 * 3600 * 1000,
        role: "viewer",
        user: { id: "user-1", first_name: "Pat", last_name: "Driver", email: state.loginEmail, role: "viewer" },
      });
    }
    if (pathName === "/auth/forgot-pin" && method === "POST") {
      const body = req.postDataJSON() || {};
      state.lastForgot = body;
      if (!body.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email) || state.forgotStatus === 400) {
        return json(400, { error: "invalid_email" });
      }
      if (state.forgotStatus === 429) {
        return json(429, { error: "rate_limited", retry_after_sec: state.forgotRetry });
      }
      return json(200, { ok: true });
    }
    if (pathName === "/auth/reset-pin" && method === "GET") {
      const token = url.searchParams.get("token");
      if (state.resetStatus === 410) return json(410, { error: "reset_expired" });
      if (state.resetStatus === 400 || token !== state.resetToken) return json(400, { error: "reset_invalid" });
      return json(200, { ok: true, email: state.loginEmail, name: "Pat Driver", first_name: "Pat" });
    }
    if (pathName === "/auth/reset-pin" && method === "POST") {
      const body = req.postDataJSON() || {};
      state.lastResetSave = body;
      if (!/^\d{4,8}$/.test(String(body.pin || ""))) return json(400, { error: "bad_pin_format" });
      if (state.resetSaveStatus === 410) return json(410, { error: "reset_expired" });
      if (state.resetSaveStatus === 400 || body.token !== state.resetToken) return json(400, { error: "reset_invalid" });
      return json(state.resetSaveStatus, state.resetSaveBody);
    }
    if (pathName === "/auth/change-pin" && method === "POST") {
      const body = req.postDataJSON() || {};
      state.lastChange = body;
      if (state.role === "guest" || state.role === "admin") return json(403, { error: "forbidden" });
      if (body.current_pin !== state.currentPin) return json(401, { error: "wrong_pin" });
      if (!/^\d{4,8}$/.test(String(body.new_pin || ""))) return json(400, { error: "bad_pin_format" });
      state.currentPin = body.new_pin;
      state.loginPin = body.new_pin;
      if (state.changeBody && state.changeBody.token) state.sessionAlive = true;
      return json(state.changeStatus, state.changeBody);
    }
    if (pathName === "/auth/change-email" && method === "POST") {
      const body = req.postDataJSON() || {};
      state.lastChangeEmail = body;
      if (state.role === "guest" || state.role === "admin") return json(403, { error: "forbidden" });
      if (body.current_pin !== state.currentPin) return json(401, { error: "wrong_pin" });
      const nextEmail = String(body.new_email || "").trim();
      if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) return json(400, { error: "invalid_email" });
      if (state.takenEmails.map((e) => e.toLowerCase()).includes(nextEmail.toLowerCase())) {
        return json(409, { error: "email_in_use" });
      }
      state.loginEmail = nextEmail.toLowerCase();
      return json(200, { ok: true, email: state.loginEmail });
    }
    if (pathName === "/data" && method === "GET") {
      return json(200, Object.assign({}, DATA, { role: state.role, personal_pins: [] }));
    }
    if (pathName === "/preferences") {
      if (state.role === "guest") return json(403, { error: "guest_read_only" });
      return json(200, { ok: true, preferences: {}, updated_at: "2026-12-25T16:00:00Z" });
    }
    if (pathName === "/auth/me" && method === "GET") {
      if (!state.sessionAlive) return json(401, { error: "no_session" });
      return json(200, {
        role: state.role,
        user: state.role === "viewer"
          ? { id: "user-1", first_name: "Pat", last_name: "Driver", email: state.loginEmail, role: "viewer" }
          : { id: state.role, first_name: state.role === "guest" ? "Guest" : "Admin", email: null, role: state.role },
      });
    }
    if (pathName.includes("/admin/submissions")) return json(200, { submissions: [], pending_count: 0 });
    if (pathName.includes("/admin/reports")) return json(200, { reports: [], pending_count: 0 });
    if (pathName === "/coe_parks") return json(200, { parks: [], plotted_count: 0, total_count: 0 });
    return json(404, { error: "not_found" });
  });
  return state;
}

async function openFreshLock(page, path) {
  await page.goto(path || "/app.html");
  await dismissLaunchSplash(page);
  await expect(page.locator("#lockBox")).toBeVisible();
}

async function signInViewer(page) {
  await openFreshLock(page);
  await page.locator("#signInEmail").fill("pat.driver@example.com");
  await page.locator("#signInPin").fill("2468");
  await page.locator("#signInSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  await dismissRigWizardIfOpen(page);
}

test("Forgot PIN is on the fresh Email + PIN screen and sends a reset link", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockPinRecoveryApi(page);
  await openFreshLock(page);
  await expect(page.locator("#forgotPinLink")).toBeVisible();
  await expect(page.locator("#forgotPinLink")).toHaveText("Forgot PIN?");
  await expect(page.locator("#signInForm")).toHaveAttribute("autocomplete", "off");
  await expect(page.locator("#signInForm")).toHaveAttribute("data-form-type", "other");
  await expect(page.locator("#signInEmail")).toHaveAttribute("autocomplete", "email");
  await expect(page.locator("#signInPin")).toHaveAttribute("data-form-type", "other");
  await expect(page.locator("#signInPin")).toHaveAttribute("autocomplete", "off");
  await expect(page.locator("#signInPin")).not.toHaveAttribute("autocomplete", "current-password");
  await expect(page.locator("#signInPin")).toHaveAttribute("type", "text");
  await page.locator("#signInEmail").fill("pat.driver@example.com");
  await page.locator("#forgotPinLink").click();
  await expect(page.locator("#forgotPinView")).toBeVisible();
  await expect(page.locator("#forgotPinEmail")).toHaveValue("pat.driver@example.com");
  await expect(page.locator("#signInForm")).toBeHidden();
  await page.locator("#forgotPinSubmit").click();
  await expect(page.locator("#forgotPinMsg")).toHaveText(SENT_MSG);
  expect(state.lastForgot).toEqual({ email: "pat.driver@example.com" });
  await expect(page.locator("#lockBox")).not.toContainText("Eugene");
  await page.locator("#forgotPinBack").click();
  await expect(page.locator("#signInForm")).toBeVisible();
  await expect(page.locator("#forgotPinLink")).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Forgot PIN stays available on remembered-device PIN-only sign-in and prefills email", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockPinRecoveryApi(page);
  await signInViewer(page);
  await clickLock(page);
  await expect(page.locator("#welcomeBack")).toHaveText("Welcome back, Pat");
  await expect(page.locator("#signInEmail")).toBeHidden();
  await expect(page.locator("#forgotPinLink")).toBeVisible();
  await page.locator("#forgotPinLink").click();
  await expect(page.locator("#forgotPinEmail")).toHaveValue("pat.driver@example.com");
  await page.locator("#forgotPinSubmit").click();
  await expect(page.locator("#forgotPinMsg")).toHaveText(SENT_MSG);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Forgot PIN shows a wait message on 429 and a clear error for invalid email", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockPinRecoveryApi(page, { forgotStatus: 429, forgotRetry: 125 });
  await openFreshLock(page);
  await page.locator("#forgotPinLink").click();
  await page.locator("#forgotPinEmail").fill("foo@bar");
  await page.locator("#forgotPinSubmit").click();
  await expect(page.locator("#forgotPinMsg")).toHaveText("Please enter a valid email address.");
  expect(state.lastForgot).toBeNull();

  await page.locator("#forgotPinEmail").fill("pat.driver@example.com");
  await page.locator("#forgotPinSubmit").click();
  await expect(page.locator("#forgotPinMsg")).toHaveText("Please wait 3 min before requesting another reset link.");
  expect(state.lastForgot).toEqual({ email: "pat.driver@example.com" });

  state.forgotStatus = 400;
  await page.locator("#forgotPinSubmit").click();
  await expect(page.locator("#forgotPinMsg")).toHaveText("Please enter a valid email address.");
  expect(errors.filter((t) => !/400|429/.test(t)), errors.join("\n")).toEqual([]);
});

test("valid reset link lets the driver save a new PIN and clears the URL", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockPinRecoveryApi(page);
  await openFreshLock(page, "/app.html?reset=" + state.resetToken);
  await expect(page.locator("#resetPinView")).toBeVisible();
  await expect(page.locator("#resetPinView")).toContainText("Set a new PIN");
  await expect(page.locator("#resetPinIdentity")).toContainText("pat.driver@example.com");
  await expect(page.locator("#resetPinIdentity")).toContainText("Pat");
  await page.locator("#resetPinNew").fill("1357");
  await page.locator("#resetPinConfirm").fill("1357");
  await page.locator("#resetPinSubmit").click();
  await expect(page.locator("#pinMsg")).toHaveText("Your new PIN is saved. Sign in with your new PIN.");
  await expect(page.locator("#signInForm")).toBeVisible();
  expect(page.url()).not.toMatch(/[?&]reset=/);
  expect(state.lastResetSave).toEqual({ token: state.resetToken, pin: "1357" });
  const remembered = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmap_remembered_user_v1")));
  expect(remembered.email).toBe("pat.driver@example.com");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("expired and invalid reset links offer a new reset request", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockPinRecoveryApi(page, { resetStatus: 410 });
  await openFreshLock(page, "/app.html?reset=expired-token");
  await expect(page.locator("#resetPinProblemText")).toHaveText("This reset link expired after 15 minutes.");
  await expect(page.locator("#resetPinRequestNew")).toHaveText("Request a new reset link");
  await page.locator("#resetPinRequestNew").click();
  await expect(page.locator("#forgotPinView")).toBeVisible();
  expect(page.url()).not.toMatch(/[?&]reset=/);

  await mockPinRecoveryApi(page, { resetStatus: 400 });
  await openFreshLock(page, "/app.html?reset=used-token");
  await expect(page.locator("#resetPinProblemText")).toHaveText("This reset link has already been used or isn't valid anymore.");
  await page.locator("#resetPinRequestNew").click();
  await expect(page.locator("#forgotPinView")).toBeVisible();
  expect(errors.filter((t) => !/400|410/.test(t)), errors.join("\n")).toEqual([]);
});

test("reset form rejects mismatched confirmation PINs", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockPinRecoveryApi(page);
  await openFreshLock(page, "/app.html?reset=" + state.resetToken);
  await expect(page.locator("#resetPinForm")).toBeVisible();
  await page.locator("#resetPinNew").fill("1357");
  await page.locator("#resetPinConfirm").fill("2468");
  await page.locator("#resetPinSubmit").click();
  await expect(page.locator("#resetPinMsg")).toHaveText("The two PINs do not match.");
  expect(state.lastResetSave).toBeNull();
  expect(page.url()).toMatch(/[?&]reset=/);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Settings Change PIN updates a signed-in driver, rejects a wrong current PIN, and checks matching new PINs", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockPinRecoveryApi(page);
  await signInViewer(page);
  await openSettings(page);
  await expect(page.locator("#setChangePinGroup")).toBeVisible();
  await page.locator("#setChangePinCurrent").fill("2468");
  await page.locator("#setChangePinNew").fill("1357");
  await page.locator("#setChangePinConfirm").fill("9999");
  await page.locator("#setChangePinSubmit").click();
  await expect(page.locator("#setChangePinStatus")).toHaveText("The two new PINs do not match.");
  expect(state.lastChange).toBeNull();

  await page.locator("#setChangePinConfirm").fill("1357");
  await page.locator("#setChangePinSubmit").click();
  await expect(page.locator("#setChangePinStatus")).toHaveText("Your PIN is updated. Other devices will need the new PIN.");
  expect(state.lastChange).toEqual({ current_pin: "2468", new_pin: "1357" });
  await expect(page.locator("#app")).toBeVisible();

  await page.locator("#setChangePinCurrent").fill("0000");
  await page.locator("#setChangePinNew").fill("2468");
  await page.locator("#setChangePinConfirm").fill("2468");
  await page.locator("#setChangePinSubmit").click();
  await expect(page.locator("#setChangePinStatus")).toHaveText("That current PIN is not correct.");
  expect(errors.filter((t) => !/401/.test(t)), errors.join("\n")).toEqual([]);
});

test("Settings Change PIN stays hidden for guest 0000", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockPinRecoveryApi(page, { role: "guest" });
  await unlock(page, { pin: "0000" });
  await openSettings(page, { expand: false });
  await expect(page.locator("#setChangePinGroup")).toBeHidden();
  await expect(page.locator("#setAccountGroup")).toBeHidden();
  await expect(page.locator("#setChangeEmailForm")).toBeHidden();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Settings Change Email updates the signed-in address and remembered login email", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  const state = await mockPinRecoveryApi(page);
  await signInViewer(page);
  await openSettings(page);
  await expect(page.locator("#setAccountGroup")).toBeVisible();
  await expect(page.locator("#setAccountEmail")).toHaveText("pat.driver@example.com");
  await expect(page.locator("#setChangeEmailForm")).toBeVisible();
  await page.locator("#setChangeEmailNew").fill("pat.new@example.com");
  await page.locator("#setChangeEmailPin").fill("0000");
  await page.locator("#setChangeEmailSubmit").click();
  await expect(page.locator("#setChangeEmailStatus")).toHaveText("That current PIN is not correct.");
  expect(state.lastChangeEmail).toEqual({ current_pin: "0000", new_email: "pat.new@example.com" });

  await page.locator("#setChangeEmailNew").fill("taken.driver@example.com");
  await page.locator("#setChangeEmailPin").fill("2468");
  await page.locator("#setChangeEmailSubmit").click();
  await expect(page.locator("#setChangeEmailStatus")).toHaveText("That email is already used by another account.");

  await page.locator("#setChangeEmailNew").fill("pat.new@example.com");
  await page.locator("#setChangeEmailPin").fill("2468");
  await page.locator("#setChangeEmailSubmit").click();
  await expect(page.locator("#setChangeEmailStatus")).toHaveText("Your email is updated. Use this email the next time you sign in.");
  await expect(page.locator("#setAccountEmail")).toHaveText("pat.new@example.com");
  expect(state.lastChangeEmail).toEqual({ current_pin: "2468", new_email: "pat.new@example.com" });
  const remembered = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmap_remembered_user_v1")));
  expect(remembered).toEqual({ mode: "user", email: "pat.new@example.com", first_name: "Pat" });

  await page.locator("#setClose").click();
  await clickLock(page);
  await expect(page.locator("#rememberedEmail")).toHaveText("pat.new@example.com");
  await page.locator("#signInPin").fill("2468");
  await page.locator("#signInSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  expect(errors.filter((t) => !/401|409/.test(t)), errors.join("\n")).toEqual([]);
});

test("double-clicking the pin detail pane opens the full-screen park map", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1366, height: 1024 });
  await mockApi(page, DATA);
  await unlock(page, { keepDrawerClosed: true });
  await revealMapPin(page, "m1");
  await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
  await expect(page.locator("#pinDetailsPanel")).toBeVisible();
  await page.locator('#pinDetailsPanel [data-dock="left"]').click();
  await expect(page.locator("#pinDetailsPanel")).toHaveAttribute("data-dock", "left");
  await expect(page.locator("#parkMapPanel")).toBeVisible();
  await expect(page.locator("#pinDetailsPanel #parkMapPanel")).toHaveCount(1);

  await page.locator('#pinDetailsPanel [data-dock="left"]').dblclick();
  await expect(page.locator("#parkMapPanel")).not.toHaveClass(/park-map-fullscreen/);

  await page.locator("#pinDetailsPanel .pin-details-title").dblclick();
  await expect(page.locator("#parkMapPanel")).toHaveClass(/park-map-fullscreen/);
  await expect(page.locator("#parkMapExitFullscreen")).toBeVisible();
  await expect(page.locator("#parkSatBtn")).toBeHidden();
  await expect(page.locator("#parkStreetBtn")).toBeHidden();
  await expect(page.locator("#turningOverlayToggle")).toBeHidden();
  await expect(page.locator("#parkOpenGoogleMaps")).toBeVisible();
  await expect(page.locator("#parkOpenGoogleMaps")).toHaveAttribute("aria-label", "Open in Google Maps");
  await expect(page.locator("#parkRotateLeft")).toBeHidden();
  await expect(page.locator("#parkRotateRight")).toBeHidden();
  await expect(page.locator("#parkResetNorth")).toBeHidden();

  await page.locator("#parkMapExitFullscreen").click();
  await expect(page.locator("#parkMapPanel")).not.toHaveClass(/park-map-fullscreen/);
  await expect(page.locator("#pinDetailsPanel")).toHaveAttribute("data-dock", "left");

  await expect.poll(async () => page.evaluate(() => parkLeaflet.getZoom())).toBeGreaterThan(0);
  const zoomBefore = await page.evaluate(() => parkLeaflet.getZoom());
  await page.locator("#parkLeaflet").dblclick();
  await expect(page.locator("#parkMapPanel")).toHaveClass(/park-map-fullscreen/);
  await expect(page.locator("#parkMapExitFullscreen")).toBeVisible();
  await expect(page.locator("#parkOpenGoogleMaps")).toBeVisible();
  const zoomAfterOpen = await page.evaluate(() => parkLeaflet.getZoom());
  expect(zoomAfterOpen).toBeGreaterThanOrEqual(zoomBefore);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("every Settings section starts collapsed and expands or collapses on click", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockApi(page);
  await unlock(page);
  await openSettings(page, { expand: false });

  const groups = page.locator("#settingsDrawer .drawer-body > .set-group:not(.hidden)");
  const count = await groups.count();
  expect(count).toBeGreaterThan(6);
  for (let i = 0; i < count; i++) {
    const group = groups.nth(i);
    const header = group.locator(":scope > .set-sec-h");
    const body = group.locator(":scope > .set-sec-body");
    await expect(group).toHaveClass(/collapsed/);
    await expect(header).toHaveAttribute("aria-expanded", "false");
    await expect(body).toBeHidden();
    await header.click();
    await expect(group).toHaveClass(/open/);
    await expect(header).toHaveAttribute("aria-expanded", "true");
    await expect(body).toBeVisible();
    await header.click();
    await expect(group).toHaveClass(/collapsed/);
    await expect(body).toBeHidden();
  }

  const first = groups.first().locator(":scope > .set-sec-h");
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(groups.first()).toHaveClass(/open/);
  await page.keyboard.press(" ");
  await expect(groups.first()).toHaveClass(/collapsed/);

  await page.locator("#setClose").click();
  await openSettings(page, { expand: false });
  await expect(page.locator("#settingsDrawer .drawer-body > .set-group:not(.hidden).open")).toHaveCount(0);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("Screen Preview is hidden for guests and drivers, and visible for Admin", async ({ page }) => {
  const errors = attachConsoleGuard(page);

  await mockApi(page, DATA, null, { role: "guest" });
  await unlock(page, { pin: "0000" });
  await openSettings(page, { expand: false });
  await expect(page.locator("#setAdminGroup")).toBeHidden();
  await expect(page.locator("#setCabPreviewGroup")).toBeHidden();
  await page.locator("#setClose").click();
  await clickLock(page);

  await mockApi(page, DATA, null, { role: "viewer" });
  await unlock(page);
  await openSettings(page, { expand: false });
  await expect(page.locator("#setAdminGroup")).toBeHidden();
  await expect(page.locator("#setCabPreviewGroup")).toBeHidden();
  await page.locator("#setClose").click();
  await clickLock(page);

  await mockApi(page, DATA, null, { role: "admin" });
  await unlock(page);
  await openAdminMenuControls(page);
  await expect(page.locator("#menuAdminBlock")).toBeVisible();
  await expect(page.locator("#setCabPreviewGroup")).toBeVisible();
  await expect(page.locator("#setCabPreviewGroup h3")).toHaveText("Screen Preview");
  await page.locator('#setCabPreviewGroup .info-i').click();
  await expect(page.locator("#infoPop")).toContainText("Admin only");
  await expect(page.locator("#infoPop")).toContainText("Desktop");
  await expect(page.locator("#infoPop")).toContainText("Tablet");
  await expect(page.locator("#infoPop")).toContainText("Phone");
  expect(errors, errors.join("\n")).toEqual([]);
});

for (const viewport of [
  { name: "landscape", width: 1440, height: 900 },
  { name: "portrait", width: 900, height: 1400 },
]) {
  test(`Admin Screen Preview switches Desktop, Tablet, and Phone on a ${viewport.name} desktop window`, async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockApi(page, DATA, null, { role: "admin" });
    await unlock(page);
    await openSettings(page);
    await expect(page.locator("#setPreviewDesktop")).toBeEnabled();
    await expect(page.locator("#setPreviewTablet")).toBeEnabled();
    await expect(page.locator("#setPreviewPhone")).toBeEnabled();
    await expect(page.locator("#setPreviewDesktop")).toHaveAttribute("aria-pressed", "true");

    await page.locator("#setPreviewTablet").click();
    await expect(page.locator("html")).toHaveClass(/cab-preview/);
    await expect(page.locator("html")).toHaveAttribute("data-screen-preview", "tablet");
    await expect(page.locator("#cabPreviewFrame")).toHaveAttribute("width", "1280");
    const tabletBox = await page.locator("#cabTablet").boundingBox();
    expect(tabletBox.x + tabletBox.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(tabletBox.y + tabletBox.height).toBeLessThanOrEqual(viewport.height + 1);

    await page.locator("#cabPreviewPhone").click();
    await expect(page.locator("html")).toHaveAttribute("data-screen-preview", "phone");
    await expect(page.locator("#cabPreviewFrame")).toHaveAttribute("width", "390");
    await expect(page.locator("#cabPreviewFrame")).toHaveAttribute("height", "844");
    const phoneBox = await page.locator("#cabTablet").boundingBox();
    expect(phoneBox.x + phoneBox.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(phoneBox.y + phoneBox.height).toBeLessThanOrEqual(viewport.height + 1);

    await page.locator("#cabPreviewDesktop").click();
    await expect(page.locator("html")).not.toHaveClass(/cab-preview/);
    await expect(page.locator("#app")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
}

function sourceFilterFixture() {
  const channels = ["Endless RVing", "Keep Your Daydream", "Long Long Honeymoon", "Changing Lanes", "RV Miles", "Wall Drug Regular"];
  const pins = [];
  for (let i = 1; i <= 240; i++) {
    const btbt = i <= 44;
    pins.push({
      number: i,
      place: btbt ? ("BTBT Stop " + i) : ("Other Stop " + i),
      region: "TX",
      color: btbt ? "Purple" : "Blue",
      meaning: btbt ? "BTBT" : "Locations",
      location_type: i % 2 ? "commercial_rv_park" : "overnight_parking",
      visibility: "public",
      status: "confirmed",
      fit_verified: true,
      lat: 31 + (i % 20) * 0.01,
      lon: -99 - (i % 15) * 0.01,
      is_rv_park: true,
      hdt_videos: [{
        id: "vid" + i,
        title: "Walkthrough " + i,
        url: "https://www.youtube.com/watch?v=vid" + i,
        channel: btbt ? "Big Truck Big Travels" : channels[i % channels.length],
        published: "2024-06-01T12:00:00Z",
        date_added: "2026-12-20",
      }],
    });
  }
  return {
    pins: {
      updated_at: "2026-12-25T12:00:00Z",
      legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
      pins,
    },
    watched: {},
  };
}

for (const viewport of [
  { name: "landscape", width: 1440, height: 900 },
  { name: "portrait", width: 900, height: 1400 },
]) {
  test(`Source dropdown stays responsive after Location Type None/All on a ${viewport.name} desktop window`, async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockApi(page, sourceFilterFixture());
    await unlock(page);
    if (!(await page.locator("#pinsDrawer[data-open='true']").isVisible())) {
      await page.locator("#pinsDrawerToggle").click();
    }
    await expect(page.locator("#pinsDrawer")).toBeVisible();

    await page.locator("#catTrigger").click();
    await expect(page.locator("#catMenu")).toBeVisible();
    await page.locator("#catClear").click();
    await page.locator("#catAll").click();
    await page.locator("#catTrigger").click();
    await expect(page.locator("#catMenu")).toBeHidden();

    await page.locator("#srcTrigger").click();
    await expect(page.locator("#srcMenu")).toBeVisible();
    await expect(page.locator("#srcOptions")).toContainText("Big Truck Big Travels");
    await expect(page.locator("#catMenu")).toBeHidden();
    await expect(page.locator("#statusMenu")).toBeHidden();

    const noneStarted = Date.now();
    await page.locator("#srcClear").click();
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: None");
    expect(Date.now() - noneStarted).toBeLessThan(1500);

    await page.locator('#srcOptions input[aria-label="Big Truck Big Travels"]').check();
    await expect(page.locator("#srcTriggerLabel")).toContainText("Big Truck Big Travels");
    await expect(page.locator("#list")).toContainText("BTBT Stop 1");
    await expect(page.locator("#list")).not.toContainText("Other Stop 45");
    await expect(page.locator("#list details.pin")).toHaveCount(44);

    const timings = await page.evaluate(() => {
      const mark = (fn) => { const t0 = performance.now(); fn(); return performance.now() - t0; };
      fillChips(); fillLegend(); fillStatusCounts(); fillSiteTypeCounts(); render();
      const filters = [];
      const renders = [];
      for (let i = 0; i < 5; i++) {
        filters.push(mark(() => { fillChips(); fillLegend(); fillStatusCounts(); fillSiteTypeCounts(); }));
        renders.push(mark(() => render()));
      }
      return { filters: Math.min(...filters), render: Math.min(...renders) };
    });
    expect(timings.filters).toBeLessThan(50);
    expect(timings.render).toBeLessThan(300);

    await page.locator("#srcAll").click();
    await expect(page.locator("#srcTriggerLabel")).toHaveText("Source: All");
    await page.locator("#srcClear").click();
    await page.locator('#srcOptions input[aria-label="Big Truck Big Travels"]').check();
    await expect(page.locator("#list details.pin")).toHaveCount(44);

    await page.locator("#srcTrigger").click();
    await expect(page.locator("#srcMenu")).toBeHidden();
    await expect(page.locator("#srcTrigger")).toHaveAttribute("aria-expanded", "false");
    expect(errors, errors.join("\n")).toEqual([]);
  });
}
