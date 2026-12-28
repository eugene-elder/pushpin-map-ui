const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  useOutlineMap,
  closePinsDrawer,
  revealMapPin,
} = require("./helpers");

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const LONG_LENGTH = "72 ft pull-through pads on the north loop, confirm the listed pad length with the office before you roll in";

const DATA = {
  pins: {
    updated_at: "2026-12-28T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 31,
        place: "Long Length Bridge Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        last_verified_at: "2026-12-24T15:00:00Z",
        train_noise: true,
        train_noise_note: "Active railroad tracks run nearby.",
        hdt_videos: [{ id: "vid31", title: "Long Length Bridge Park walkthrough", url: "https://www.youtube.com/watch?v=vid31xxxx" }],
        primary: { max_ft: LONG_LENGTH, type: "pull-through" },
        bridges: {
          status: "flagged",
          summary: "US-190 bridge, 2.1 mi east: weight-posted (35t op)",
          min_clearance_in: 180,
          min_operating_tons: 35,
          min_clearance_threshold_in: 162,
          checked_at: "2026-12-24T12:00:00Z",
          checked_count: 4,
        },
        access_geometry: {
          status: "tight",
          summary: "Turn-in is tight for a 72 ft rig.",
          largest_parked_rig_ft: 70,
          min_outer_turn_radius_ft: 42,
          swept_width_90deg_ft: 18,
          entrance_lat: 31.0,
          entrance_lon: -99.0,
        },
        fees: {
          source_label: "Park rates page",
          source_url: "https://fees.example-park.test/rates",
          checked_at: "2026-12-20",
          items: [{ name: "Nightly site", amount: "$45", frequency: "per night", applicability: "mandatory" }],
        },
      },
      {
        number: 32,
        place: "Unverified Quiet Park With A Very Long Campground Name That Should Wrap",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "best_guess",
        fit_verified: false,
        lat: 31.2,
        lon: -99.1,
        is_rv_park: true,
        primary: { max_ft: "60 ft" },
        bridges: {
          status: "flagged",
          summary: "County road bridge flagged for review.",
          min_operating_tons: 30,
        },
      },
    ],
  },
  watched: {},
};

async function boot(page, opts = {}) {
  const errors = attachConsoleGuard(page);
  if (opts.viewport) await page.setViewportSize(opts.viewport);
  await mockApi(page, DATA, undefined, { role: "viewer" });
  await unlock(page, { keepDrawerClosed: true });
  await useOutlineMap(page);
  await closePinsDrawer(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.7");
  return errors;
}

async function dismissTrainHorn(page) {
  const ok = page.locator("#trainHornExplainerOk");
  if (await ok.isVisible().catch(() => false)) await ok.click();
}

async function openPin(page, key) {
  const marker = page.locator(`.mpin[data-key="${key}"]`);
  try {
    await revealMapPin(page, key);
    await marker.first().click({ timeout: 4000 });
  } catch (_) {
    await page.evaluate((pinKey) => {
      const pools = typeof allPins === "function" ? allPins() : [];
      const hit = pools.find((p) => (typeof pinKey === "function" ? pinKey(p) : ("m" + p.number)) === pinKey);
      if (hit && typeof openPinDetails === "function") openPinDetails(hit);
    }, key);
  }
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  await dismissTrainHorn(page);
  return panel;
}

async function assertSectionUnderDock(page, key) {
  await page.waitForTimeout(80);
  const metrics = await page.evaluate((sectionKey) => {
    const head = document.getElementById("pinDetailsHead");
    const handle = document.getElementById("pinDetailsSheetHandle");
    const header = sectionKey === "warnings"
      ? document.querySelector("#pinDetailsPanel .pin-warn-toggle")
      : document.querySelector('#pinDetailsPanel .pin-sec[data-section="' + sectionKey + '"] .pin-sec-h');
    const titleRow = document.querySelector("#pinDetailsPanel .pin-details-title-row");
    const headBottom = head.getBoundingClientRect().bottom;
    const handleVisible = !!(handle && handle.getClientRects().length && getComputedStyle(handle).display !== "none");
    const titleBottom = titleRow ? titleRow.getBoundingClientRect().bottom : headBottom;
    const top = Math.max(headBottom, handleVisible ? handle.getBoundingClientRect().bottom : headBottom, titleBottom);
    return {
      headerTop: header.getBoundingClientRect().top,
      top,
      delta: header.getBoundingClientRect().top - top,
    };
  }, key);
  expect(metrics.delta, key + " sits under the dock bar").toBeGreaterThanOrEqual(-4);
  expect(metrics.delta, key + " stays near the top of the form").toBeLessThan(28);
}

async function dockLeft(panel) {
  const leftDock = panel.locator('.pin-details-docks button[aria-label="Left"]');
  if (await leftDock.count()) await leftDock.click();
  await expect(panel).toHaveAttribute("data-dock", "left");
}

async function expandSection(panel, key) {
  const section = panel.locator(`.pin-sec[data-section="${key}"]`);
  if ((await section.getAttribute("class") || "").includes("collapsed")) {
    await section.locator(".pin-sec-h").click();
  }
  await expect(section).toHaveClass(/open/);
  return section;
}

async function assertInlineAsOf(card, pillSelector) {
  const pill = card.locator(pillSelector).first();
  const stamp = card.locator(".pin-asof").first();
  await expect(pill).toBeVisible();
  await expect(stamp).toBeVisible();
  await expect(stamp).toHaveText(/as of [A-Z][a-z]{2} \d{1,2}, \d{4}/);
  const metrics = await card.evaluate((node, sel) => {
    const pillEl = node.querySelector(sel);
    const stampEl = node.querySelector(".pin-asof");
    const pillBox = pillEl.getBoundingClientRect();
    const stampBox = stampEl.getBoundingClientRect();
    return {
      pillRight: pillBox.right,
      stampLeft: stampBox.left,
      pillMid: pillBox.top + pillBox.height / 2,
      stampMid: stampBox.top + stampBox.height / 2,
    };
  }, pillSelector);
  expect(metrics.stampLeft).toBeGreaterThanOrEqual(metrics.pillRight - 1);
  expect(Math.abs(metrics.stampMid - metrics.pillMid)).toBeLessThan(10);
}

test.describe("HDT Pin Map v2026.12.28.7 Access & Fit wrap and external as-of stamps", () => {
  test("long Access & Fit length pill wraps inside the Pin Details panel", async ({ page }) => {
    const errors = await boot(page, { viewport: { width: 1366, height: 1024 } });
    const panel = await openPin(page, "m31");
    await dockLeft(panel);
    const fit = await expandSection(panel, "fit");
    const lengthPill = fit.locator(".badge.b-len");
    await expect(lengthPill).toBeVisible();
    await expect(lengthPill).toContainText("72 ft pull-through pads");

    for (const size of ["normal", "large", "xlarge"]) {
      if (size !== "normal") {
        await openSettings(page);
        await page.locator("#setTextSize").selectOption(size);
        await page.locator("#setClose").click();
        await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
      }
      const metrics = await page.evaluate(() => {
        const panelEl = document.getElementById("pinDetailsPanel");
        const pill = document.querySelector('#pinDetailsPanel .pin-sec[data-section="fit"] .badge.b-len');
        const row = pill && pill.closest(".thdt");
        const range = document.createRange();
        range.selectNodeContents(pill);
        const lineTops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        const cs = getComputedStyle(pill);
        return {
          panelRight: panelEl.getBoundingClientRect().right,
          pillRight: pill.getBoundingClientRect().right,
          pillLeft: pill.getBoundingClientRect().left,
          rowRight: row.getBoundingClientRect().right,
          rowScroll: row.scrollWidth - row.clientWidth,
          pillScroll: pill.scrollWidth - pill.clientWidth,
          lines: lineTops.size,
          whiteSpace: cs.whiteSpace,
          maxWidth: cs.maxWidth,
          overflowWrap: cs.overflowWrap,
        };
      });
      expect(metrics.whiteSpace, size + " white-space").toBe("normal");
      expect(metrics.overflowWrap, size + " overflow-wrap").toBe("break-word");
      expect(metrics.lines, size + " wrapped lines").toBeGreaterThanOrEqual(2);
      expect(metrics.pillRight, size + " pill stays in panel").toBeLessThanOrEqual(metrics.panelRight + 0.5);
      expect(metrics.rowRight, size + " Access & Fit row stays in panel").toBeLessThanOrEqual(metrics.panelRight + 0.5);
      expect(metrics.rowScroll, size + " Access & Fit row overflow").toBeLessThanOrEqual(1);
      expect(metrics.pillScroll, size + " length pill overflow").toBeLessThanOrEqual(1);
    }

    await page.screenshot({ path: path.join(ARTIFACT_DIR, "access-fit-length-pill-wrap.png"), fullPage: false });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("externally sourced cards show as of date inline beside the pill", async ({ page }) => {
    const errors = await boot(page, { viewport: { width: 1366, height: 1024 } });
    const panel = await openPin(page, "m31");
    await dockLeft(panel);

    const train = panel.locator(".pin-train-asof");
    await expect(train.locator(".badge.b-train")).toHaveText("Train Noise");
    await assertInlineAsOf(train, ".badge.b-train");
    await expect(train.locator(".pin-asof")).toHaveText("as of Dec 24, 2026");

    const weight = await expandSection(panel, "weight");
    const bridgeCard = weight.locator(".pin-weight-card").filter({ hasText: "Weight Limit" }).first();
    await expect(bridgeCard.locator(".rig-cat-pill")).toHaveText("Weight Limit");
    await expect(bridgeCard.locator(".warn-head")).toContainText(/BRIDGE CAUTION|OVER BRIDGE WEIGHT|TIGHT OVERPASS|LOW OVERPASS/);
    await expect(bridgeCard.locator(".warn-detail")).toBeVisible();
    await assertInlineAsOf(bridgeCard, ".rig-cat-pill");
    await expect(bridgeCard.locator(".pin-asof")).toHaveText("as of Dec 24, 2026");

    const toggle = panel.locator(".pin-warn-toggle");
    if (await toggle.count()) {
      if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
      const warnCard = panel.locator(".pin-warn-expand").filter({ hasText: "Weight Limit" }).first();
      await expect(warnCard.locator(".warn-head")).toBeVisible();
      await expect(warnCard.locator(".warn-detail")).toBeVisible();
      await assertInlineAsOf(warnCard, ".rig-cat-pill");
    }

    const approach = await expandSection(panel, "approach");
    await expect(approach).toContainText(/Access|Approach|tight|Turn/i);
    await expect(approach.locator(".pin-asof")).toHaveCount(0);
    await expect(approach).not.toContainText("as of ");

    const tight = weight.locator(".pin-weight-card").filter({ hasText: "Tight Turn" });
    if (await tight.count()) {
      await expect(tight.locator(".pin-asof")).toHaveCount(0);
      await expect(tight).not.toContainText("as of ");
    }

    const fees = await expandSection(panel, "fees");
    await expect(fees.locator(".pin-fees-updated")).toContainText("Last updated");
    await expect(fees.locator(".pin-asof")).toHaveCount(0);
    await expect(fees).not.toContainText("as of ");

    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pin-details-as-of-stamps.png"), fullPage: false });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("unverified pin without a timestamp omits as of, and local approach cards stay unstamped", async ({ page }) => {
    const errors = await boot(page);
    const panel = await openPin(page, "m32");
    await expect(panel.locator(".pin-asof")).toHaveCount(0);
    await expect(panel).not.toContainText("as of ");
    const approach = panel.locator('.pin-sec[data-section="approach"]');
    await expect(approach.locator(".pin-asof")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("app.html and index.html stay in sync for the wrap and as-of helpers", async () => {
    const app = fs.readFileSync(path.join(__dirname, "..", "app.html"), "utf8");
    const index = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    expect(app).toBe(index);
    expect(app).toContain("white-space: normal; max-width: 100%; min-width: 0; box-sizing: border-box;");
    expect(app).toContain('return label ? "as of " + label : "";');
    expect(app).toContain("function pinAlertPillsRow");
    expect(app).toContain("function trainNoiseFact");
    expect(app).toContain("function closeAllDetailsDropdowns");
    expect(app).toContain("pin-details-title-actions");
    expect(app).toContain("Center and zoom the map closely on this park's location and approach routes.");
  });

  test("Pin Details dropdowns start as a single-open accordion and scroll the opened section under the dock bar", async ({ page }) => {
    const errors = await boot(page, { viewport: { width: 1366, height: 1024 } });
    const panel = await openPin(page, "m31");
    await dockLeft(panel);

    await expect(panel.locator(".pin-warn-toggle")).toHaveAttribute("aria-expanded", "true");
    await expect(panel.locator('.pin-sec[data-section="videos"]')).toHaveClass(/collapsed/);
    await expect(panel.locator('.pin-sec[data-section="weight"]')).toHaveClass(/collapsed/);
    await expect(panel.locator('.pin-sec[data-section="fit"]')).toHaveClass(/collapsed/);

    await panel.locator('.pin-sec[data-section="videos"] .pin-sec-h').click();
    await expect(panel.locator(".pin-warn-toggle")).toHaveAttribute("aria-expanded", "false");
    await expect(panel.locator('.pin-sec[data-section="videos"]')).toHaveClass(/open/);
    await expect(panel.locator('.pin-sec[data-section="weight"]')).toHaveClass(/collapsed/);
    await assertSectionUnderDock(page, "videos");

    await panel.locator('.pin-sec[data-section="weight"] .pin-sec-h').click();
    await expect(panel.locator('.pin-sec[data-section="videos"]')).toHaveClass(/collapsed/);
    await expect(panel.locator('.pin-sec[data-section="weight"]')).toHaveClass(/open/);
    await assertSectionUnderDock(page, "weight");

    const beforeClose = await page.locator("#pinDetailsBody").evaluate((el) => el.scrollTop);
    await panel.locator('.pin-sec[data-section="weight"] .pin-sec-h').click();
    await expect(panel.locator('.pin-sec[data-section="weight"]')).toHaveClass(/collapsed/);
    const afterClose = await page.locator("#pinDetailsBody").evaluate((el) => el.scrollTop);
    expect(Math.abs(afterClose - beforeClose)).toBeLessThan(8);

    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pin-details-accordion-desktop.png"), fullPage: false });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("mobile Pin Details accordion tap closes other sections and aligns the tapped section", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    try {
    const errors = await boot(page, { viewport: { width: 390, height: 844 } });
    const panel = await openPin(page, "m31");
    await expect(panel.locator(".pin-warn-toggle")).toHaveAttribute("aria-expanded", "true");
    await expect(panel.locator('.pin-sec[data-section="videos"]')).toHaveClass(/collapsed/);

    await panel.locator('.pin-sec[data-section="videos"] .pin-sec-h').tap();
    await expect(panel.locator(".pin-warn-toggle")).toHaveAttribute("aria-expanded", "false");
    await expect(panel.locator('.pin-sec[data-section="videos"]')).toHaveClass(/open/);
    await assertSectionUnderDock(page, "videos");

    const title = panel.locator(".pin-details-title");
    const visited = panel.locator(".pin-details-title-actions .mark-visited-btn");
    const zoom = panel.locator(".pin-details-title-actions .zoom-park-btn");
    await expect(visited).toBeVisible();
    await expect(zoom).toBeVisible();
    const layout = await page.evaluate(() => {
      const panelEl = document.getElementById("pinDetailsPanel");
      const titleEl = document.querySelector("#pinDetailsPanel .pin-details-title");
      const actions = document.querySelector("#pinDetailsPanel .pin-details-title-actions");
      const close = document.getElementById("pinDetailsClose");
      return {
        panelRight: panelEl.getBoundingClientRect().right,
        titleRight: titleEl.getBoundingClientRect().right,
        actionsRight: actions.getBoundingClientRect().right,
        closeRight: close.getBoundingClientRect().right,
        overflow: panelEl.scrollWidth - panelEl.clientWidth,
      };
    });
    expect(layout.actionsRight).toBeLessThanOrEqual(layout.panelRight + 1);
    expect(layout.closeRight).toBeLessThanOrEqual(layout.panelRight + 1);
    expect(layout.overflow).toBeLessThanOrEqual(1);
    await expect(title).toBeVisible();

    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pin-details-accordion-mobile.png"), fullPage: false });
    expect(errors, errors.join("\n")).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("Mark as Visited and Zoom to Park stay on the title row with descriptive tooltips", async ({ page }) => {
    const errors = await boot(page, { viewport: { width: 1366, height: 1024 } });
    const panel = await openPin(page, "m31");
    await dockLeft(panel);

    const titleRow = panel.locator(".pin-details-title-row");
    const visited = titleRow.locator(".mark-visited-btn");
    const zoom = titleRow.locator(".zoom-park-btn");
    await expect(visited).toBeVisible();
    await expect(zoom).toBeVisible();
    await expect(panel.locator(".pin-details-actions .mark-visited-btn")).toHaveCount(0);
    await expect(panel.locator(".pin-details-actions .zoom-park-btn")).toHaveCount(0);
    await expect(visited).toHaveAttribute("title", "Record that you've visited this park and add its state to your My Visited Map.");
    await expect(zoom).toHaveAttribute("title", "Center and zoom the map closely on this park's location and approach routes.");
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pin-details-title-row-buttons.png"), fullPage: false });

    const row = await page.evaluate(() => {
      const title = document.querySelector("#pinDetailsPanel .pin-details-title");
      const visitedBtn = document.querySelector("#pinDetailsPanel .pin-details-title-actions .mark-visited-btn");
      const zoomBtn = document.querySelector("#pinDetailsPanel .pin-details-title-actions .zoom-park-btn");
      const close = document.getElementById("pinDetailsClose");
      const panelEl = document.getElementById("pinDetailsPanel");
      const titleBox = title.getBoundingClientRect();
      const visitedBox = visitedBtn.getBoundingClientRect();
      const zoomBox = zoomBtn.getBoundingClientRect();
      return {
        titleMid: titleBox.top + titleBox.height / 2,
        visitedMid: visitedBox.top + visitedBox.height / 2,
        zoomMid: zoomBox.top + zoomBox.height / 2,
        visitedLeft: visitedBox.left,
        titleRight: titleBox.right,
        zoomRight: zoomBox.right,
        panelRight: panelEl.getBoundingClientRect().right,
        closeBottom: close.getBoundingClientRect().bottom,
        titleTop: titleBox.top,
      };
    });
    expect(row.zoomRight).toBeLessThanOrEqual(row.panelRight + 1);
    expect(row.titleTop).toBeGreaterThan(row.closeBottom - 2);
    expect(row.visitedMid).toBeGreaterThan(row.closeBottom);
    const titleRowBox = await titleRow.boundingBox();
    const zoomBox = await zoom.boundingBox();
    expect(zoomBox.x + zoomBox.width).toBeGreaterThan(titleRowBox.x + titleRowBox.width - 16);
    expect(zoomBox.y).toBeGreaterThanOrEqual(titleRowBox.y - 1);
    expect(zoomBox.y + zoomBox.height).toBeLessThanOrEqual(titleRowBox.y + titleRowBox.height + 1);

    await zoom.hover();
    const tip = page.locator("#pinDetailsActionTip");
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText("Center and zoom the map closely on this park's location and approach routes.");
    const tipBox = await tip.boundingBox();
    const panelBox = await panel.boundingBox();
    expect(tipBox.x + tipBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1);
    expect(tipBox.y).toBeGreaterThanOrEqual(panelBox.y - 1);

    await page.evaluate(() => {
      PERSONAL_PINS = [{
        id: "pp-visit-31",
        is_personal: true,
        source_pin_key: "pin-31",
        tags: ["visited"],
        color: "Visited",
        lat: 31.0,
        lon: -99.0,
      }];
      refreshOpenPinDetails();
    });
    await expect(panel.locator(".pin-details-title-actions .mark-visited-btn")).toHaveAttribute(
      "title",
      "Marked as visited — click to remove this park from your visited list."
    );

    await page.locator("#pinDetailsBody").evaluate((el) => { el.scrollTop = 180; });
    await expect(panel.locator(".pin-details-title-actions .mark-visited-btn")).toBeVisible();
    await expect(panel.locator(".pin-details-title-actions .zoom-park-btn")).toBeVisible();
    const stuck = await page.evaluate(() => {
      const body = document.getElementById("pinDetailsBody");
      const visited = document.querySelector("#pinDetailsPanel .pin-details-title-actions .mark-visited-btn");
      const zoom = document.querySelector("#pinDetailsPanel .pin-details-title-actions .zoom-park-btn");
      const bodyBox = body.getBoundingClientRect();
      return {
        visitedTop: visited.getBoundingClientRect().top,
        zoomTop: zoom.getBoundingClientRect().top,
        bodyTop: bodyBox.top,
        bodyBottom: bodyBox.bottom,
      };
    });
    expect(stuck.visitedTop).toBeGreaterThanOrEqual(stuck.bodyTop - 1);
    expect(stuck.zoomTop).toBeGreaterThanOrEqual(stuck.bodyTop - 1);
    expect(stuck.visitedTop).toBeLessThan(stuck.bodyBottom);
    expect(stuck.zoomTop).toBeLessThan(stuck.bodyBottom);

    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pin-details-title-actions-tooltips.png"), fullPage: false });
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
