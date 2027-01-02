const { test, expect } = require("@playwright/test");
const h = require("./helpers");

function makeWpPayload() {
  return {
    ok: true,
    open_count: 2,
    ramp_pending_count: 1,
    badge_count: 4,
    brake_active: true,
    brake_reason: "Nightly run stopped after 5 failed rechecks (limit 5).",
    brake_run_id: "wpnight_abc",
    settings: {
      automation_enabled: false,
      auto_move_on_unanimous: true,
      mode: "review_first",
      nightly_cap: 25,
      nightly_failure_brake: 5,
      consecutive_clean_rounds: 1,
      brake_active: true,
    },
    items: [
      {
        id: "wp_coe_parks_COE-100",
        collection: "coe_parks",
        pin_key: "COE-100",
        record_code: "C100",
        name: "River Bend COE",
        state: "AR",
        current_lat: 35.1,
        current_lon: -92.1,
        suggested_lat: 35.12,
        suggested_lon: -92.1,
        distance_m: 420,
        reason: "Location checks disagree on the right entrance spot.",
        flag_kind: "disagreement",
        sources: { outline: { lat: 35.12, lon: -92.1 }, satellite_ai: { lat: 35.11, lon: -92.1 } },
        consensus: "disagree",
        status: "open",
      },
      {
        id: "wp_b_pins_B73",
        collection: "b_pins",
        pin_key: "B73",
        record_code: "B73",
        name: "Oak Ridge RV",
        state: "TX",
        current_lat: 33.2,
        current_lon: -97.2,
        suggested_lat: 33.205,
        suggested_lon: -97.2,
        distance_m: 556,
        reason: "Driver reported this pin is on the highway instead of the gate.",
        flag_kind: "driver_report",
        sources: { driver_report: { unresolved: true } },
        consensus: "single_source",
        status: "open",
      },
    ],
    active_ramp: {
      id: "wpramp_1",
      round_number: 2,
      total_count: 1,
      yes_count: 0,
      no_count: 0,
      pending_count: 1,
      items: [
        {
          id: "wpri_1",
          run_id: "wpramp_1",
          item_order: 1,
          collection: "pins",
          pin_key: "830",
          record_code: "830",
          name: "Lake Jackson RV Park",
          state: "TX",
          before_lat: 29.01,
          before_lon: -95.44,
          after_lat: 29.015,
          after_lon: -95.44,
          reason: "Place lookup, park outline, and satellite check all agree on the entrance location.",
          sources: {},
          answer: null,
        },
      ],
    },
    recent_moves: [
      {
        id: "wpmv_1",
        run_id: "wpnight_abc",
        collection: "pins",
        pin_key: "501",
        record_code: "501",
        name: "Pine Crest RV",
        state: "OK",
        from_lat: 35.4,
        from_lon: -97.5,
        to_lat: 35.405,
        to_lon: -97.5,
        move_source: "auto_move",
        recheck_passed: true,
        auto_published: true,
        undone: false,
        created_at: "2027-01-01T18:00:00Z",
      },
    ],
    recent_runs: [
      {
        id: "wpnight_abc",
        run_type: "nightly",
        batch_number: 1,
        status: "braked",
        total_count: 5,
        moved_count: 1,
        failed_count: 4,
        brake_triggered: true,
        brake_reason: "Nightly run stopped after 5 failed rechecks (limit 5).",
      },
    ],
  };
}

for (const [name, viewport] of [
  ["phone", { width: 390, height: 844 }],
  ["tablet", { width: 1138, height: 712 }],
  ["desktop", { width: 1366, height: 1024 }],
]) {
  test("Admin menu redesign & Wrong Position screen on " + name + " (night & day)", async ({ page }) => {
    const errors = h.attachConsoleGuard(page);
    await page.setViewportSize(viewport);
    const state = makeWpPayload();
    const calls = [];

    await h.mockApi(page, null, null, { role: "admin" });
    await page.route("**/auth/login", async (route) => {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          token: "test-token",
          expires_at: Date.now() + 12 * 60 * 60 * 1000,
          role: "admin",
          user: { id: "admin-1", first_name: "Admin", last_name: "User", email: "admin@example.com", role: "admin" },
        }),
      });
    });
    await page.route("**/call-flags/open", async (route) => {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, flags: {} }) });
    });
    await page.route("**/admin/pins/incomplete", async (route) => {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, count: 3, items: [] }) });
    });
    await page.route("**/admin/wrong-position**", async (route) => {
      const url = route.request().url();
      const method = route.request().method();
      calls.push({ method, url });
      if (url.endsWith("/correct")) {
        state.items = state.items.filter((i) => !url.includes(encodeURIComponent(i.id)));
        state.open_count = state.items.length;
        state.badge_count = state.open_count + state.ramp_pending_count + (state.brake_active ? 1 : 0);
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, suppressed: true }) });
      }
      if (url.endsWith("/move")) {
        state.items = state.items.filter((i) => !url.includes(encodeURIComponent(i.id)));
        state.open_count = state.items.length;
        state.badge_count = state.open_count + state.ramp_pending_count + (state.brake_active ? 1 : 0);
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, recheck_passed: true, recheck_summary: "Move recheck passed and auto-published." }) });
      }
      if (url.includes("/ramp/") && url.endsWith("/answer")) {
        state.active_ramp.items[0].answer = "yes";
        state.ramp_pending_count = 0;
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, switched_to_auto: false }) });
      }
      if (url.includes("/moves/") && url.endsWith("/undo")) {
        state.recent_moves[0].undone = true;
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
      }
      if (url.includes("/runs/") && url.endsWith("/undo")) {
        state.recent_runs[0].status = "undone";
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, reverted_count: 1 }) });
      }
      if (url.endsWith("/settings")) {
        const body = route.request().postDataJSON() || {};
        if (body.clear_brake) state.brake_active = false;
        if (typeof body.nightly_cap === "number") state.settings.nightly_cap = body.nightly_cap;
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, settings: state.settings }) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(state) });
    });

    await page.goto("/app.html");
    await h.dismissLaunchSplash(page);
    await h.dismissLaunchSplash(page);
    await h.acceptDisclaimerIfOpen(page);
    if (await page.locator("#signInEmail").isVisible().catch(() => false)) {
      await page.locator("#signInEmail").fill("admin@example.com");
    }
    await h.enterPin(page, "1234");
    await h.acceptDisclaimerIfOpen(page);
    await h.dismissRigWizardIfOpen(page);
    await page.locator("#app").waitFor({ state: "visible" });

    for (const theme of ["night", "day"]) {
      await page.evaluate((t) => {
        settings.theme = t;
        applySetting("theme");
        document.documentElement.dataset.theme = t;
      }, theme);

      // Open menu, verify single expandable Admin item and no duplicate Held for Review
      await page.evaluate(() => openAppMenu());
      await expect(page.locator("#menuHeldReview")).toHaveCount(0);
      await expect(page.locator("#adminTabHeld")).toHaveCount(0);
      const adminBtn = page.locator("#menuAdminInvites");
      await expect(adminBtn).toBeVisible();
      if ((await adminBtn.getAttribute("aria-expanded")) !== "true") {
        await adminBtn.click();
      }
      const sub = page.locator("#menuAdminSubmenu");
      await expect(sub).toBeVisible();

      // Verify all 7 items exist in order
      const labels = await sub.locator(".admin-submenu-item > span:first-child").allTextContents();
      expect(labels).toEqual([
        "Invites",
        "Pending Submissions",
        "Driver Reports",
        "Phone Verification",
        "Incomplete Pins",
        "Held for Review",
        "Wrong Position",
      ]);

      // Verify downward expansion on phone (submenu sits below Admin button)
      const btnBox = await adminBtn.boundingBox();
      const subBox = await sub.boundingBox();
      expect(subBox.y).toBeGreaterThanOrEqual(btnBox.y + btnBox.height - 2);

      // Verify opening Pending Submissions opens straight to its screen with NO tabs
      await page.locator("#menuAdminItemSubmissions").click();
      await expect(page.locator("#adminInvitesModal")).toBeVisible();
      await expect(page.locator("#adminInvitesTitle")).toHaveText("Pending Submissions");
      await expect(page.locator("#adminInvitesModal .admin-tabs")).toBeHidden();
      await page.locator("#adminInvitesClose").click();

      // Open Wrong Position screen
      await page.evaluate(() => openAppMenu());
      if ((await adminBtn.getAttribute("aria-expanded")) !== "true") {
        await adminBtn.click();
      }
      await page.locator("#menuAdminItemWrongPosition").click();
      const screen = page.locator("#wrongPositionScreen");
      await expect(screen).toBeVisible();

      // Verify no "Eugene" or raw coordinates or file paths appear in visible text
      const screenText = await screen.innerText();
      expect(screenText).not.toMatch(/\bEugene\b/i);
      expect(screenText).not.toMatch(/\/workspace\//);
      expect(screenText).not.toMatch(/\b-?\d{1,2}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}\b/);

      if (theme === "night") {
        // Test brake alert, ramp Yes, settings panel (off by default), Move here, It's correct
        await expect(page.locator("#wpBrakeAlert")).toBeVisible();
        await expect(page.locator("#wpRampPanel")).toBeVisible();
        await page.locator(".wp-ramp-yes").first().click();

        await page.locator("#wpSettingsToggle").click();
        await expect(page.locator("#wpSetAutoEnabled")).not.toBeChecked();
        await expect(page.locator("#wpSetNightlyCap")).toHaveValue("25");

        await expect(page.locator(".wp-row")).toHaveCount(2);
        await page.locator(".wp-row").first().locator(".wp-correct-btn").click();
        await expect(page.locator(".wp-row")).toHaveCount(1);
        await page.locator(".wp-row").first().locator(".wp-move-btn").click();
        await expect(page.locator(".wp-row")).toHaveCount(0);
      }

      await page.locator("#wrongPositionClose").click();
      await expect(screen).toBeHidden();
    }

    // Verify all 11 Admin menu info (i) buttons remain intact with no overlap or orphan
      const infoCount = await page.locator("#menuAdminBlock .info-i[data-info-title]").count();
      expect(infoCount).toBe(11);
      expect(await page.evaluate(() => cleanupInfoButtons())).toEqual([]);
    expect(errors, errors.join("\n")).toEqual([]);
  });
}
