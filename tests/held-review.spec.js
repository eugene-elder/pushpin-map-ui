const { test, expect } = require("@playwright/test");
const { mockApi, unlock, openAppMenu, openSettings } = require("./helpers");

function sampleHeldItems() {
  return [
    {
      id: "new-A1",
      code: "A1",
      name: "Cedar Creek RV Resort",
      state: "TX",
      type: "new park",
      reason: "Needs final review before adding to the live map.",
      lat: 32.35,
      lon: -96.12,
      collection: "pins",
      pin_key: "A1",
      routes: [{ label: "Approach", coords: [[32.34, -96.13], [32.35, -96.12]] }],
      pads: [],
      live: null,
      proposed: { label: "Proposed new park", lat: 32.35, lon: -96.12 },
      decision_record: null,
    },
    {
      id: "field-414-notes",
      code: "414",
      name: "Starlite Camping Resort, Stevens, PA",
      state: "PA",
      type: "field edit",
      reason: "Proposed updated park notes for review.",
      lat: 40.23,
      lon: -76.19,
      collection: "pins",
      pin_key: "414",
      routes: [],
      pads: [],
      live: { label: "Live now", text: "Old notes" },
      proposed: { label: "Proposed change", text: "Clean updated notes" },
      decision_record: null,
    },
    {
      id: "corps-move-C79",
      code: "C79",
      name: "Piney Creek Park",
      state: "AR",
      type: "Corps move",
      reason: "Proposed move to the campground entrance gate.",
      lat: 35.42,
      lon: -93.31,
      collection: "coe_parks",
      pin_key: "COE-79",
      routes: [],
      pads: [],
      live: { label: "Live now", lat: 35.42, lon: -93.31 },
      proposed: { label: "Proposed move", lat: 35.425, lon: -93.315 },
      decision_record: null,
    },
  ];
}

async function mockHeldApi(page, opts = {}) {
  const items = sampleHeldItems();
  const calls = [];
  await page.route("https://pinmap-service.eugene-elder.workers.dev/admin/held-review", async (route) => {
    calls.push({ method: route.request().method(), url: route.request().url() });
    const undecided = items.filter((it) => !it.decision_record || it.decision_record.decision === "later").length;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, total: items.length, undecided_count: undecided, counts: {}, items }),
    });
  });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/admin/held-review/*/decide", async (route) => {
    const body = route.request().postDataJSON();
    const id = decodeURIComponent(route.request().url().split("/admin/held-review/")[1].replace(/\/decide$/, ""));
    calls.push({ method: "POST", id, body });
    const item = items.find((x) => x.id === id);
    let decision;
    if (opts.failId === id) {
      decision = {
        item_id: id, decision: body.decision, note: body.note || "", immediate: !!body.immediate,
        who: "Eugene", when: "2026-12-29T17:00:00Z", status: "failed",
        result: "Live pin record was not found in the database.",
      };
    } else if (body.decision === "later") {
      decision = {
        item_id: id, decision: "later", note: body.note || "", immediate: false,
        who: "Eugene", when: "2026-12-29T17:00:00Z", status: "pending",
        result: "Left held for later review.",
      };
    } else if (body.immediate) {
      decision = {
        item_id: id, decision: body.decision, note: body.note || "", immediate: true,
        new_lat: body.lat ?? null, new_lon: body.lon ?? null,
        who: "Eugene", when: "2026-12-29T17:00:00Z", status: "applied",
        result: body.decision === "fix"
          ? "Moved pin to the new entrance and queued immediate route and bridge rebuilds."
          : "Published approved change to the live map.",
      };
    } else {
      decision = {
        item_id: id, decision: body.decision, note: body.note || "", immediate: false,
        new_lat: body.lat ?? null, new_lon: body.lon ?? null,
        who: "Eugene", when: "2026-12-29T17:00:00Z", status: "queued_review",
        result: "Decision saved and queued for review before going live.",
      };
    }
    if (item) item.decision_record = decision;
    const undecided = items.filter((it) => !it.decision_record || it.decision_record.decision === "later").length;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: decision.status !== "failed", decision, undecided_count: undecided }),
    });
  });
  return { calls, items };
}

async function boot(page, role, heldOpts) {
  await mockApi(page, null, null, { role });
  const held = await mockHeldApi(page, heldOpts);
  await unlock(page, { keepDrawerClosed: true, pin: role === "guest" ? "0000" : undefined });
  await page.waitForTimeout(900);
  return held;
}

test.describe("Held for review (wired to worker API)", () => {
  test.use({ viewport: { width: 1180, height: 900 } });

  test("admin menu order, badge from server, and Settings without an Admin section", async ({ page }) => {
    await boot(page, "admin");
    await openAppMenu(page);
    const labels = await page.locator("#appMenuPanel").evaluate((panel) =>
      [...panel.children].filter((n) => !n.hidden && getComputedStyle(n).display !== "none").map((n) => n.id || n.tagName)
    );
    expect(labels.slice(0, 7)).toEqual(["menuHelpAbout", "menuAddPersonalPin", "menuVisitedMap", "menuMyBadges", "menuSettings", "reload", "lock"]);
    expect(labels).toContain("menuAdminDivider");
    const block = await page.locator("#menuAdminBlock").evaluate((n) => [...n.children].map((c) => c.id || c.className));
    expect(block.slice(0, 5)).toEqual(["menuAdminInvites", "menuHeldReview", "setEditModeGroup", "setCabPreviewGroup", "set-row"]);
    await expect(page.locator("#menuHeldReviewBadge")).toHaveText("3");
    await page.keyboard.press("Escape");
    await openSettings(page);
    await expect(page.locator("#settingsDrawer")).not.toContainText("Edit Mode");
    await expect(page.locator("#settingsDrawer")).not.toContainText("Screen Preview");
    await expect(page.locator("#setAdminGroup")).toHaveCount(0);
  });

  test("driver sees no admin menu items, no divider, and never calls held-review API", async ({ page }) => {
    const { calls } = await boot(page, "viewer");
    await openAppMenu(page);
    await expect(page.locator("#menuAdminDivider")).toBeHidden();
    await expect(page.locator("#menuHeldReview")).toBeHidden();
    await expect(page.locator("#menuAdminInvites")).toBeHidden();
    const shown = await page.locator("#appMenuPanel").innerText();
    expect(shown).not.toContain("Held for review");
    expect(calls).toEqual([]);
  });

  test("queued Keep, immediate Keep, Remove Stay Away, Fix, Later, and Failed status banner", async ({ page }) => {
    const { calls } = await boot(page, "admin", { failId: "corps-move-C79" });
    await openAppMenu(page);
    await page.locator("#menuHeldReview").click();
    await expect(page.locator("#heldReviewScreen")).toBeVisible();
    await expect(page.locator("#heldReviewScreen")).toContainText("3 items");

    // 1. Queued Keep (checkbox OFF by default)
    await page.locator('.held-row[data-id="new-A1"]').click();
    await expect(page.locator("#heldImmediate")).not.toBeChecked();
    await page.locator("#heldReviewNotes").fill("Check satellite once more");
    await page.locator('[data-held-action="keep"]').click();
    await expect(page.locator("#heldStatusBanner")).toContainText("Queued for review");
    await expect(page.locator("#menuHeldReviewBadge")).toHaveText("2");
    expect(await page.evaluate(() => localStorage.getItem("pinmapHeldReviewDecisions"))).toBeNull();

    // 2. Immediate Keep (checkbox ON) on next item
    await page.locator("#heldNext").click();
    await expect(page.locator("#adminReviewTitle")).toContainText("414");
    await page.locator("#heldImmediate").check();
    await page.locator('[data-held-action="keep"]').click();
    await expect(page.locator("#heldStatusBanner")).toContainText("Published");
    await expect(page.locator("#menuHeldReviewBadge")).toHaveText("1");

    // 3. Remove -> Stay Away choice
    await page.locator('[data-held-action="remove"]').click();
    await expect(page.locator("#heldRemoveChoices")).toBeVisible();
    await page.locator('[data-held-remove="remove_stay_away"]').click();
    expect(calls.some((c) => c.method === "POST" && c.id === "field-414-notes" && c.body.decision === "remove_stay_away" && c.body.immediate === true)).toBe(true);

    // 4. Fix sends lat/lon via movePinBar Save
    await page.locator('[data-held-action="fix"]').click();
    await expect(page.locator("#movePinBar")).toBeVisible();
    await page.locator("#movePinBarSave").click();
    expect(calls.some((c) => c.method === "POST" && c.id === "field-414-notes" && c.body.decision === "fix" && Number.isFinite(c.body.lat))).toBe(true);

    // 5. Failed server response displays Failed banner with reason
    await page.locator("#heldNext").click();
    await expect(page.locator("#adminReviewTitle")).toContainText("C79");
    await page.locator('[data-held-action="keep"]').click();
    await expect(page.locator("#heldStatusBanner")).toContainText("Failed");
    await expect(page.locator("#heldStatusBanner")).toContainText("Live pin record was not found");

    // 6. Later advances to next item without deciding
    await page.locator('[data-held-action="later"]').click();
    await expect(page.locator("#adminReviewTitle")).toContainText("A1");
    expect(calls.some((c) => c.method === "POST" && c.id === "corps-move-C79" && c.body.decision === "later")).toBe(true);
  });
});
