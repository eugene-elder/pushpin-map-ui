const { test, expect } = require("@playwright/test");
const { mockApi, unlock } = require("./helpers");

async function start(page) {
  await mockApi(page, null, null, { role: "admin" });
  await unlock(page, { keepDrawerClosed: true });
}

function makePin() {
  const base = DATA.pins[0];
  return Object.assign({}, base, {
    place: "All Checks RV Resort", layer: undefined,
    status: "confirmed", verified_by: "human", fit_verified: true,
    needs_reverification: false, warnings: [], previous_location_data: [],
    primary: { name: "All Checks RV Resort", max_ft: 85 },
    hdt_videos: [], other_videos: [],
    bridges: {
      status: "clear", summary: "Approach routes checked.", checked_count: 2, items: [],
      hazard_count: 0, flagged_directions: [], check_scope: "route_corridor",
      min_clearance_in: 184,
      routes: [{ index: 0, status: "clear", checked_count: 1 }, { index: 1, status: "clear", checked_count: 1 }],
    },
    access_geometry: {
      status: "pass",
      route_segments: [
        { kind: "approach", label: "From west", direction: "eastbound", severity: "green", coords: [[32, -97], [32.001, -97]], tight_turn_details: [] },
        { kind: "approach", label: "From east", direction: "westbound", severity: "green", coords: [[32.002, -97], [32.001, -97]], tight_turn_details: [] },
      ],
      swept_path: {
        status: "clean", tight_turns: [], visual_review_pending: 0,
        approaches: [
          { label: "From west", status: "clean", turns_detected: 1, scored_turns: [{ severity: "clean", final_verdict: "not_tight" }] },
          { label: "From east", status: "clean", turns_detected: 0, scored_turns: [] },
        ],
      },
    },
  });
}

async function show(page, change) {
  await page.evaluate(({ make, change }) => {
    const p = (0, eval)("(" + make + ")")();
    settings.rigLengthFt = 72;
    settings.rigHeightInches = 159;
    settings.grossCombinedWeightLbs = null;
    const a = p.access_geometry;
    switch (change) {
      case "video":
        p.hdt_videos = [{ video_id: "oldvideo001", id: "oldvideo001", title: "Arrival at the park", url: "https://www.youtube.com/watch?v=oldvideo001" }];
        break;
      case "missing":
        delete p.bridges; delete p.access_geometry;
        p.verified_by = "unverified"; p.fit_verified = null; p.status = "unverified";
        break;
      case "unknown":
        p.bridges.status = "unknown";
        a.swept_path.status = "unknown";
        p.needs_reverification = true;
        break;
      case "weight-warning":
        p.bridges.status = "flagged";
        p.bridges.hazard_count = 1;
        p.bridges.min_operating_tons = 10;
        p.bridges.items = [{ severity: "warning", operating_tons: 10, reason: "weight-posted (10t operating)" }];
        p.bridges.routes[0].status = "flagged";
        break;
      case "posted-weight-allowed":
        settings.grossCombinedWeightLbs = 30000;
        p.bridges.items = [{ severity: "clear", weight_tons: 40 }];
        break;
      case "clearance-warning":
        p.bridges.min_clearance_in = 155;
        break;
      case "fit-warning":
        p.verified_by = "human";
        p.primary.max_ft = 60;
        p.warnings = [{ category: "length", severity: "danger", max_length_ft: 60, text: "Site is too short for this rig." }];
        break;
      case "fit-too-short":
        p.primary.max_ft = 70;
        break;
      case "longer-rig":
        settings.rigLengthFt = 90;
        break;
      case "blank-length":
        settings.rigLengthFt = "";
        p.primary.max_ft = 72;
        break;
      case "blank-length-short":
        settings.rigLengthFt = "";
        p.primary.max_ft = 71;
        break;
      case "one-route":
        a.route_segments.pop();
        break;
      case "tight":
        a.swept_path.status = "tight";
        a.swept_path.approaches[0].status = "tight";
        a.swept_path.approaches[0].scored_turns = [{ lat:32, lon:-97, approach_index:0, severity:"tight", final_verdict:"tight" }];
        a.swept_path.tight_turns = a.swept_path.approaches[0].scored_turns;
        a.status = "tight";
        break;
      case "blocked":
        a.swept_path.approaches[1].scored_turns = [{ severity: "blocked", final_verdict: "blocked" }];
        break;
      case "visual-clear":
        a.swept_path.approaches[0].scored_turns = [{ severity: "tight", final_verdict: "not_tight", visual_review: { verdict: "not_tight" } }];
        break;
      case "stale":
        p.previous_location_data = ["routes", "bridges"];
        break;
    }
    openPinDetails(p);
  }, { make: makePin.toString(), change });
  await expect(page.locator("#pinDetailsPanel")).toBeVisible();
}

async function checks(page, expected) {
  for (const [i, key] of ["weight", "fit", "approach"].entries()) {
    const c = page.locator('#pinDetailsPanel .pin-sec[data-section="' + key + '"] .pin-sec-h .pin-sec-ok');
    await expect(c, key).toHaveCount(expected[i] ? 1 : 0);
    if (expected[i]) {
      await expect(c).toBeVisible();
      await expect(c).toHaveAttribute("aria-label", "No issues");
    }
  }
}

test("Videos section is hidden with no videos and shown when a video exists", async ({ page }) => {
  await start(page);
  const videos = page.locator('#pinDetailsPanel .pin-sec[data-section="videos"]');
  await show(page, "");
  await expect(videos).toHaveCount(0);
  await expect(page.locator("#pinDetailsPanel").getByText("Videos (0)", { exact: true })).toHaveCount(0);
  await expect(page.locator('#pinDetailsPanel .pin-sec[data-section="weight"]')).toBeVisible();

  await show(page, "video");
  await expect(videos).toBeVisible();
  await expect(videos.locator(".pin-sec-h")).toContainText("Videos (1)");
  await videos.locator(".pin-sec-h").click();
  await expect(page.locator('#pinDetailsPanel .pin-sec[data-section="videos"] .vid')).toHaveCount(1);

  await show(page, "");
  await expect(videos).toHaveCount(0);
});

test("section checks require confirmed clear weight, fit, and approach data", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await show(page, "");
  await checks(page, [true, true, true]);
  for (const [theme, color] of [["light", "rgb(21, 128, 61)"], ["night", "rgb(74, 222, 128)"]]) {
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    await expect(page.locator("#pinDetailsPanel .pin-sec-ok").first()).toHaveCSS("color", color);
  }
  const position = await page.locator('#pinDetailsPanel .pin-sec[data-section="weight"] .pin-sec-label').evaluate(n => ({
    first: n.firstChild.textContent, last: n.lastElementChild.className,
  }));
  expect(position).toEqual({ first: "Weight Limit", last: "pin-sec-ok" });

  await show(page, "missing");
  await checks(page, [false, false, false]);
  await expect(page.locator('#pinDetailsPanel .pin-sec[data-section="weight"]')).toContainText("No weight, bridge, or clearance warnings listed");
  await show(page, "unknown");
  await checks(page, [false, false, false]);

  await show(page, "weight-warning");
  await checks(page, [false, true, false]);
  await expect(page.locator('#pinDetailsPanel .pin-sec[data-section="weight"] .warn-head')).toContainText(/BRIDGE CAUTION/i);
  await show(page, "posted-weight-allowed");
  await checks(page, [true, true, true]);
  await show(page, "clearance-warning");
  // The Weight Limit card also displays clearance warnings.
  await checks(page, [false, true, false]);
  await expect(page.locator('#pinDetailsPanel .pin-sec[data-section="weight"] .warn-head')).toContainText(/LOW OVERPASS/i);

  await show(page, "fit-warning");
  await expect(page.locator('#pinDetailsPanel .pin-sec[data-section="fit"] .pin-sec-ok')).toHaveCount(0);
  await expect(page.locator("#pinDetailsPanel .pin-warn-block")).toContainText("TOO LONG");
  await show(page, "fit-too-short");
  await checks(page, [true, false, true]);
  await show(page, "longer-rig");
  await checks(page, [true, false, false]);
  await show(page, "blank-length");
  await checks(page, [true, true, true]);
  await show(page, "blank-length-short");
  await checks(page, [true, false, true]);

  await show(page, "one-route");
  await checks(page, [true, true, false]);
  await show(page, "tight");
  await checks(page, [true, false, false]);
  await expect(page.locator('#pinDetailsPanel .pin-sec[data-section="weight"]')).toContainText("TIGHT ACCESS");
  await show(page, "blocked");
  await checks(page, [true, true, false]);
  await show(page, "visual-clear");
  await checks(page, [true, true, true]);
  await show(page, "stale");
  await checks(page, [false, true, false]);
});
