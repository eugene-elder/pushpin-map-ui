const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openAppMenu,
  openSettings,
  attachConsoleGuard,
  openPinsDrawer,
  closePinsDrawer,
  detailsRoot,
  revealMapPin,
} = require("./helpers");

const SHARED_PIN = {
  number: 1,
  place: "Public Test Park",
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
  tags: ["family"],
  location_type: "friend",
  lat: 31.2,
  lon: -99.2,
  notes: "Gate code stays private.",
};

const TRAIN_A = {
  number: 32,
  place: "Trackside Stop",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
  train_noise: true,
  train_noise_note: "Horns at the Oak Street crossing.",
};

const TRAIN_B = {
  number: 33,
  place: "Second Trackside Stop",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.08,
  lon: -98.92,
  is_rv_park: true,
  train_noise: true,
};

const OFFSET_PIN = {
  number: 70,
  place: "Offset Entrance Park",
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
    entrance_lat: 30.99962,
    entrance_lon: -99.00055,
  },
};

const SAME_PIN = {
  number: 71,
  place: "Same Spot Entrance Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 32.0,
  lon: -98.0,
  is_rv_park: true,
  access_geometry: {
    status: "clean",
    entrance_lat: 32.0,
    entrance_lon: -98.0,
  },
};

function dataPayload(role, personalPins, pins) {
  return {
    pins: {
      updated_at: "2026-12-25T12:00:00Z",
      legend: [
        { color: "Green", hex: "#2e7d32", meaning: "Family" },
        { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      ],
      pins: pins || [SHARED_PIN],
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
    personalPins: (opts.personalPins || []).slice(),
    submissions: (opts.submissions || []).slice(),
    users: (opts.users || []).slice(),
    inviteToken: "",
    writes: [],
  };
  await mockApi(page, dataPayload(state.role, state.personalPins, opts.pins), null, { role: state.role });
  await page.route("https://nominatim.openstreetmap.org/**", async (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get("q") || "";
    if (/offline/i.test(q)) return route.abort();
    if (/nowhere/i.test(q)) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          lat: "31.4501",
          lon: "-99.4502",
          display_name: "Lakeview RV Park, Texas",
          address: { state: "Texas" },
        },
      ]),
    });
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
    if (pathName === "/data" && method === "GET") {
      return json(200, dataPayload(state.role, state.role === "guest" ? [] : state.personalPins, opts.pins));
    }
    if (pathName === "/preferences") {
      if (state.role === "guest") return json(403, { error: "guest_read_only" });
      const body = method === "GET" ? {} : (req.postDataJSON() || {});
      if (method === "PATCH" || method === "PUT") state.writes.push({ method, path: pathName, body });
      return json(200, { ok: true, preferences: (body && body.preferences) || {}, updated_at: "2026-12-25T16:00:00Z" });
    }
    if (pathName === "/personal-pins" && method === "POST") {
      const body = req.postDataJSON() || {};
      const pin = Object.assign({}, PERSONAL_PIN, body, {
        id: "pp-new-" + (state.personalPins.length + 1),
        place: body.place || body.label,
        is_personal: true,
        personal_label: "Personal — Only visible to you",
      });
      state.personalPins.push(pin);
      state.writes.push({ method, path: pathName, body });
      return json(201, { ok: true, pin });
    }
    const personalId = /^\/personal-pins\/([^/]+)$/.exec(pathName);
    if (personalId && method === "PUT") {
      const body = req.postDataJSON() || {};
      state.personalPins = state.personalPins.map((p) => (p.id === personalId[1] ? Object.assign({}, p, body) : p));
      const pin = state.personalPins.find((p) => p.id === personalId[1]);
      state.writes.push({ method, path: pathName, body });
      return json(200, { ok: true, pin });
    }
    if (pathName === "/submissions" && method === "POST") {
      const body = req.postDataJSON() || {};
      state.writes.push({ method, path: pathName, body });
      const pin = body.pin || body;
      const submission = {
        id: "sub-" + (state.submissions.length + 1),
        user_id: "viewer",
        submitter_name: "Pat Driver",
        submitter_email: "pat.driver@example.com",
        pin,
        place: pin.place,
        location_type: pin.location_type,
        lat: pin.lat,
        lon: pin.lon,
        status: "pending",
        created_at: new Date().toISOString(),
        reviewed_at: null,
      };
      state.submissions.push(submission);
      return json(201, { ok: true, submission });
    }
    if (pathName === "/admin/submissions" && method === "GET") {
      const status = url.searchParams.get("status") || "pending";
      const pending = state.submissions.filter((s) => s.status === "pending");
      const rows = status === "all" ? state.submissions : state.submissions.filter((s) => s.status === status);
      return json(200, { submissions: rows, pending_count: pending.length });
    }
    const review = /^\/admin\/submissions\/([^/]+)\/(approve|reject)$/.exec(pathName);
    if (review && method === "POST") {
      state.submissions = state.submissions.map((s) => (s.id === review[1] ? Object.assign({}, s, { status: review[2] === "approve" ? "approved" : "rejected", reviewed_at: new Date().toISOString() }) : s));
      const submission = state.submissions.find((s) => s.id === review[1]);
      state.writes.push({ method, path: pathName });
      return json(200, { ok: true, submission });
    }
    if (pathName === "/admin/users" && method === "GET") return json(200, { users: state.users });
    if (pathName.includes("/admin/reports") || pathName.includes("/reports/stay-away") || pathName.includes("/reports/post-stay") || pathName.includes("/badges/me") || pathName.includes("/admin/call-queue")) {
      return json(200, { ok: true, reports: [], badges: [], parks: [], queue: [], pending_count: 0 });
    }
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
      state.inviteToken = "fresh-invite-token-abcdefghijklmnopqrstuvwxyz";
      state.writes.push({ method, path: pathName, body });
      return json(201, { user, invite_token: state.inviteToken, expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString() });
    }
    if (pathName === "/coe_parks") return json(200, { parks: [], plotted_count: 0, total_count: 0 });
    return json(404, { error: "not_found" });
  });
  return state;
}

async function bootAdmin(page, opts) {
  const errors = attachConsoleGuard(page);
  const state = await mockPinmap(page, opts);
  await unlock(page, { keepDrawerClosed: true });
  return { errors, state };
}

async function openPersonalModal(page) {
  await openAppMenu(page);
  await page.locator("#menuAddPersonalPin").click();
  await expect(page.locator("#personalPinModal")).toBeVisible();
}

test("privacy labels appear in legend, Filters help, personal pin form, pin detail, and Help / About", async ({ page }) => {
  const { errors } = await bootAdmin(page, { personalPins: [PERSONAL_PIN] });
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.16");
  await expect(page.locator('#mapLegend [data-legend="friend"]')).toContainText("Friends · Private");
  await expect(page.locator('#mapLegend [data-legend="friend"] .lg-private-lock')).toHaveCount(1);

  await openPinsDrawer(page);
  await page.locator("#catTitleInfo").click();
  await expect(page.locator("#filterInfoPop")).toContainText("Friends / Personal pins are strictly private to your own account and never shown to anyone else.");

  await openPersonalModal(page);
  await expect(page.locator("#personalPinPrivacyBanner")).toHaveText("Private to your account only — never visible to other drivers");
  await page.locator("#personalPinCancel").click();

  await openPinsDrawer(page);
  const personal = page.locator('#list details.pin[data-pin="ppp-family-1"]');
  await expect(personal).toContainText("Personal — Only visible to you");
  await closePinsDrawer(page);
  await page.evaluate(() => mainLeaflet.setView([31.2, -99.2], 12));
  await revealMapPin(page, "ppp-family-1");
  await page.locator('#mainLeaflet .mpin[data-key="ppp-family-1"]').click();
  await expect(detailsRoot(page)).toContainText("Personal — Only visible to you");

  await openAppMenu(page);
  await page.locator("#menuHelpAbout").click();
  await expect(page.locator("#aboutPrivacy")).toContainText("never visible to other drivers");
  await expect(page.locator("#aboutPrivacy")).toContainText("cannot be submitted to the shared community map");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("personal pin tags, privacy lock, and visited-only community submission", async ({ page }) => {
  const { errors, state } = await bootAdmin(page, { personalPins: [PERSONAL_PIN] });
  await openPersonalModal(page);
  await expect(page.locator("#personalPinLabel")).toBeVisible();
  await expect(page.locator('label[for="personalPinLabel"]')).toHaveText("Place or Pin Name");
  await expect(page.locator('label[for="personalPinPerson"]')).toHaveText("Person or Relationship (optional)");
  await expect(page.locator("#personalPinPerson")).toHaveAttribute("placeholder", "e.g., Sister, Bob & Sue");
  await expect(page.locator("#personalPinTagFamily")).toBeChecked();
  await expect(page.locator("#personalPinSubmitShared")).toBeDisabled();
  await expect(page.locator("#personalPinSubmitLock")).toBeVisible();

  await page.locator("#personalPinTagFamily").uncheck();
  await page.locator("#personalPinTagVisited").check();
  await expect(page.locator("#personalPinSubmitShared")).toBeEnabled();
  await page.locator("#personalPinSubmitShared").check();
  await expect(page.locator("#personalPinPublicType")).toBeVisible();
  await expect(page.locator("#personalPinPublicType")).toHaveValue("commercial_rv_park");

  await page.locator("#personalPinTagFriend").check();
  await expect(page.locator("#personalPinSubmitShared")).not.toBeChecked();
  await expect(page.locator("#personalPinSubmitShared")).toBeDisabled();

  await page.locator("#personalPinTagFriend").uncheck();
  await page.locator("#personalPinTagFamily").uncheck();
  await expect(page.locator("#personalPinTagVisited")).toBeChecked();
  await page.locator("#personalPinLabel").fill("Lakeview RV Park");
  await page.locator("#personalPinUseMap").click();
  await expect(page.locator("#personalPinLocReadout")).toBeVisible();
  await page.locator("#personalPinSubmitShared").check();
  await page.locator("#personalPinSave").click();
  await expect(page.locator("#personalPinModal")).toBeHidden();
  await expect(page.locator("#msg")).toContainText("Saved to your personal pins and submitted for admin review");
  const created = state.writes.find((w) => w.method === "POST" && w.path === "/personal-pins");
  expect(created.body.tags).toEqual(["visited"]);
  expect(created.body.location_type).toBe("commercial_rv_park");
  expect(created.body.color).toBe("Visited");
  const submitted = state.writes.find((w) => w.method === "POST" && w.path === "/submissions");
  expect(submitted.body.pin.personal_pin_id).toBeTruthy();
  expect(submitted.body.pin.location_type).toBe("commercial_rv_park");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("personal pin location picker starts empty and supports search, GPS, map center, and manual coords", async ({ page, context }) => {
  const { errors } = await bootAdmin(page, { personalPins: [] });
  await openPersonalModal(page);
  await expect(page.locator("#personalPinLat")).toHaveValue("");
  await expect(page.locator("#personalPinLon")).toHaveValue("");
  await expect(page.locator("#personalPinLocReadout")).toBeHidden();
  await expect(page.locator("#personalPinManualCoords")).not.toHaveAttribute("open", "");
  await page.locator("#personalPinLabel").fill("Need a spot");
  await page.locator("#personalPinSave").click();
  await expect(page.locator("#personalPinMsg")).toContainText("Choose a location before saving");

  await page.locator("#personalPinSearch").fill("Lakeview RV Park");
  await page.locator("#personalPinSearchBtn").click();
  await page.locator("#personalPinSearchResults button").click();
  await expect(page.locator("#personalPinLocReadout")).toContainText("31.45010");
  await expect(page.locator("#personalPinRegion")).toHaveValue("Texas");

  await page.locator("#personalPinSearch").fill("nowhere");
  await page.locator("#personalPinSearchBtn").click();
  await expect(page.locator("#personalPinMsg")).toContainText("No matching places found");

  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 32.11, longitude: -97.22 });
  await page.locator("#personalPinUseGps").click();
  await expect(page.locator("#personalPinLocReadout")).toContainText("Your current location");
  await expect(page.locator("#personalPinLocReadout")).toContainText("32.11000");

  await page.locator("#personalPinUseMap").click();
  await expect(page.locator("#personalPinLocReadout")).toContainText("Current map center");

  await page.locator("#personalPinManualCoords summary").click();
  await page.locator("#personalPinLat").fill("30.1");
  await page.locator("#personalPinLon").fill("-98.2");
  await page.locator("#personalPinLon").dispatchEvent("change");
  await expect(page.locator("#personalPinLocReadout")).toContainText("Entered coordinates");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("denied location permission shows a plain-English message", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, err) => {
      err({ code: 1, message: "denied" });
    };
  });
  await mockPinmap(page, { personalPins: [] });
  await unlock(page, { keepDrawerClosed: true });
  await openPersonalModal(page);
  await page.locator("#personalPinUseGps").click();
  await expect(page.locator("#personalPinMsg")).toContainText("Location permission was denied");
  expect(errors, errors.join("\n")).toEqual([]);
});

test("admin pending submissions badge, list, approve, and reject", async ({ page }) => {
  const submissions = [
    {
      id: "sub-1",
      user_id: "user-1",
      submitter_name: "Pat Driver",
      submitter_email: "pat.driver@example.com",
      pin: { place: "Lakeview RV Park", notes: "Pull-throughs look good.", location_type: "commercial_rv_park" },
      place: "Lakeview RV Park",
      location_type: "commercial_rv_park",
      lat: 31.45,
      lon: -99.45,
      status: "pending",
      created_at: "2026-12-25T12:00:00Z",
      reviewed_at: null,
    },
    {
      id: "sub-2",
      user_id: "user-2",
      submitter_name: "Riley Driver",
      submitter_email: "riley.driver@example.com",
      pin: { place: "County Camp", notes: "Quiet overnight.", location_type: "public_campground" },
      place: "County Camp",
      location_type: "public_campground",
      lat: 32.1,
      lon: -98.1,
      status: "pending",
      created_at: "2026-12-25T13:00:00Z",
      reviewed_at: null,
    },
  ];
  const { errors, state } = await bootAdmin(page, { submissions });
  await expect(page.locator("#appMenuPendingBadge")).toHaveText("2");
  await openAppMenu(page);
  await expect(page.locator("#menuAdminPendingBadge")).toHaveText("2");
  await page.locator("#menuAdminInvites").click();
  await expect(page.locator("#adminInvitesModal")).toBeVisible();
  await expect(page.locator("#adminTabPendingBadge")).toHaveText("2");
  await page.locator("#adminTabSubmissions").click();
  await expect(page.locator("#adminSubmissionsPane")).toContainText("does not yet add the stop to the shared map");
  await expect(page.locator("#adminSubmissionsList")).toContainText("Lakeview RV Park");
  await expect(page.locator("#adminSubmissionsList")).toContainText("pat.driver@example.com");
  await page.locator('.admin-sub-row[data-submission-id="sub-1"] .approve-sub-btn').click();
  await expect(page.locator("#appMenuPendingBadge")).toHaveText("1");
  await page.locator("#adminSubmissionFilter").selectOption("approved");
  await expect(page.locator("#adminSubmissionsList")).toContainText("Lakeview RV Park");
  await page.locator("#adminSubmissionFilter").selectOption("pending");
  await page.locator('.admin-sub-row[data-submission-id="sub-2"] .reject-sub-btn').click();
  await expect(page.locator("#appMenuPendingBadge")).toBeHidden();
  expect(state.writes.some((w) => String(w.path).includes("/approve"))).toBeTruthy();
  expect(state.writes.some((w) => String(w.path).includes("/reject"))).toBeTruthy();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("train-horn plays once per park, glyph toggles, and Settings reset clears heard parks", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.addInitScript(() => {
    window.__trainHornPlays = 0;
    const Orig = window.Audio;
    window.Audio = function (src) {
      const audio = new Orig(src);
      const play = audio.play.bind(audio);
      audio.play = function () {
        window.__trainHornPlays += 1;
        return play();
      };
      return audio;
    };
    window.Audio.prototype = Orig.prototype;
  });
  await mockApi(page, dataPayload("admin", [], [TRAIN_A, TRAIN_B]));
  await unlock(page, { keepDrawerClosed: true });

  await revealMapPin(page, "m32");
  await page.locator('#mainLeaflet .mpin[data-key="m32"]').dispatchEvent("click");
  await expect(page.locator("#trainHornExplainer")).toBeVisible();
  expect(await page.evaluate(() => window.__trainHornPlays)).toBeGreaterThan(0);
  const heard = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapTrainHornHeardPins") || "[]"));
  expect(heard).toContain("m32");
  await page.locator("#trainHornExplainerOk").click();

  const panel = detailsRoot(page);
  const glyph = panel.locator(".train-tracks-btn");
  await expect(glyph).toHaveAttribute("aria-pressed", "false");
  await expect(glyph).toHaveAttribute("aria-label", "Train tracks nearby — tap to re-enable horn for this park");
  await expect(glyph.locator("svg")).toHaveAttribute("viewBox", "0 0 24 24");
  await expect(glyph.locator("rect")).toHaveAttribute("rx", "3");
  await expect(glyph).toHaveCSS("width", "44px");
  await expect(glyph).toHaveCSS("height", "44px");

  await page.locator("#pinDetailsClose").click();
  const playsAfterFirst = await page.evaluate(() => window.__trainHornPlays);
  await revealMapPin(page, "m32");
  await page.locator('#mainLeaflet .mpin[data-key="m32"]').dispatchEvent("click");
  await expect(page.locator("#trainHornExplainer")).toBeHidden();
  expect(await page.evaluate(() => window.__trainHornPlays)).toBe(playsAfterFirst);

  await page.locator("#pinDetailsClose").click();
  await revealMapPin(page, "m33");
  await page.locator('#mainLeaflet .mpin[data-key="m33"]').dispatchEvent("click");
  await expect(page.locator("#trainHornExplainer")).toBeVisible();
  expect(await page.evaluate(() => window.__trainHornPlays)).toBeGreaterThan(playsAfterFirst);
  await page.locator("#trainHornExplainerOk").click();

  await openPinsDrawer(page);
  await expect(page.locator('#list details.pin[data-pin="32"] .train-tracks-ind')).toHaveCount(1);

  const glyph2 = detailsRoot(page).locator(".train-tracks-btn");
  await glyph2.click();
  await expect(glyph2).toHaveAttribute("aria-pressed", "true");
  await expect(glyph2).toHaveAttribute("aria-label", "Train tracks nearby — horn armed, tap to mute for this park");
  await glyph2.click();
  await expect(glyph2).toHaveAttribute("aria-pressed", "false");

  await openSettings(page);
  await expect(page.locator("#setTrainHornExplainerReset")).toHaveText("Reset train-horn alerts");
  await page.locator("#setTrainHornExplainerReset").click();
  const cleared = await page.evaluate(() => localStorage.getItem("pinmapTrainHornHeardPins"));
  expect(cleared).toBeNull();
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapSettings") || "{}"));
  expect(!!settings.hideTrainHornExplainer).toBe(false);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("main map never shows the Entrance pill and park map uses a subtle dot only when offset", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockApi(page, dataPayload("admin", [], [OFFSET_PIN, SAME_PIN]));
  await unlock(page, { keepDrawerClosed: true });

  await page.evaluate(() => mainLeaflet.setView([31, -99], 8));
  await revealMapPin(page, "m70");
  await page.locator('#mainLeaflet .mpin[data-key="m70"]').click();
  await expect(page.locator("#pinDetailsPanel")).toBeVisible();
  await expect(page.locator("#mainLeaflet .turn-entry-marker")).toHaveCount(0);
  await expect(page.locator("#mainLeaflet")).not.toContainText("Entrance");
  await expect(page.locator('#mainLeaflet .mpin[data-key="m70"]')).toBeVisible();
  await expect(page.locator("#parkLeaflet .park-entrance-dot")).toHaveCount(1);
  await page.locator("#parkLeaflet").evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
  await expect(page.locator("#parkLeaflet")).toBeVisible();
  await page.locator("#parkLeaflet .park-entrance-dot").hover();
  await expect(page.locator("#parkLeaflet .leaflet-tooltip")).toContainText("Park Entrance");

  await page.locator("#pinDetailsClose").click();
  await page.evaluate(() => mainLeaflet.setView([32, -98], 8));
  await revealMapPin(page, "m71");
  await page.locator('#mainLeaflet .mpin[data-key="m71"]').click();
  await expect(page.locator("#mainLeaflet .turn-entry-marker")).toHaveCount(0);
  await expect(page.locator("#parkLeaflet .park-entrance-dot")).toHaveCount(0);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("admin invite result copies a personalized email and text invite", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockPinmap(page, { role: "admin", users: [] });
  await unlock(page, { keepDrawerClosed: true });
  await openAppMenu(page);
  await page.locator("#menuAdminInvites").click();
  await expect(page.locator("#adminInvitesModal")).toBeVisible();
  await page.locator("#inviteFirstName").fill("Pat");
  await page.locator("#inviteLastName").fill("Driver");
  await page.locator("#inviteEmailField").fill("pat.driver@example.com");
  await page.locator("#adminInviteSubmit").click();
  await expect(page.locator("#adminInviteResult")).toBeVisible();
  await expect(page.locator("#copyEmailInviteBtn")).toHaveText("Copy Email Invite");
  await expect(page.locator("#copyTextInviteBtn")).toHaveText("Copy Text Invite");
  await expect(page.locator("#adminInviteResult").getByRole("button", { name: "Copy Link Only" })).toHaveCount(0);
  await expect(page.locator("#adminInviteResult").getByRole("button", { name: "Copy Invite Link" })).toHaveCount(0);
  const inviteUrl = (await page.locator(".invite-link-url").innerText()).trim();
  expect(inviteUrl).toContain("?invite=fresh-invite-token-abcdefghijklmnopqrstuvwxyz");

  await page.locator("#copyEmailInviteBtn").click();
  await expect(page.locator("#copyEmailInviteBtn")).toHaveText("Copied!");
  const emailClip = await page.evaluate(() => navigator.clipboard.readText());
  expect(emailClip).toContain("Pat");
  expect(emailClip).toContain(inviteUrl);
  expect(emailClip).toContain("HDT Pin Map");
  expect(emailClip).toContain("48 hours");
  expect(emailClip).toContain("one-way hashed");
  expect(emailClip).toContain("email and personal PIN");

  await page.locator("#copyTextInviteBtn").click();
  await expect(page.locator("#copyTextInviteBtn")).toHaveText("Copied!");
  const textClip = await page.evaluate(() => navigator.clipboard.readText());
  expect(textClip).toBe("Hi Pat, I'm inviting you to try HDT Pin Map — a free map built specifically for 70+ ft HDT/big-rig RVs (verified parks, bridge clearances, highway approaches, and your own private pins). Tap your personal 48-hr invite link below to pick your own private PIN (hashed so nobody can see it), then log in anytime with your email + PIN: " + inviteUrl);
  await expect(page.locator("#copyEmailInviteBtn")).toHaveText("Copy Email Invite", { timeout: 3000 });
  await expect(page.locator("#copyTextInviteBtn")).toHaveText("Copy Text Invite", { timeout: 3000 });
  expect(errors, errors.join("\n")).toEqual([]);
});

test("USACE disclaimer link is present on the first-run gate and Help / About", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await mockApi(page, dataPayload("admin", [], [SHARED_PIN]));
  await page.goto("/app.html");
  const gateLink = page.locator('#disclaimerGate a', { hasText: /^USACE$/ });
  await expect(gateLink).toBeVisible();
  await expect(gateLink).toHaveAttribute("href", "https://www.usace.army.mil/About/");
  await expect(gateLink).toHaveAttribute("target", "_blank");
  await expect(gateLink).toHaveAttribute("rel", "noopener noreferrer");
  await unlock(page, { keepDrawerClosed: true });
  await openAppMenu(page);
  await page.locator("#menuHelpAbout").click();
  const aboutLink = page.locator('#aboutDisclaimer a', { hasText: /^USACE$/ });
  await expect(aboutLink).toBeVisible();
  await expect(aboutLink).toHaveAttribute("href", "https://www.usace.army.mil/About/");
  await expect(aboutLink).toHaveAttribute("target", "_blank");
  await expect(aboutLink).toHaveAttribute("rel", "noopener noreferrer");
  expect(errors, errors.join("\n")).toEqual([]);
});
