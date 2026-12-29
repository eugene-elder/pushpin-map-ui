const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  openAdminMenuControls,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  closePinsDrawer,
  revealMapPin,
  showAllStatuses,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const LEGEND = [
  { color: "Green", hex: "#2e7d32", meaning: "Family" },
  { color: "Orange", hex: "#ef6c00", meaning: "Friends" },
  { color: "Blue", hex: "#1565c0", meaning: "Locations" },
];

function pin(extra) {
  return {
    number: extra.number,
    place: extra.place,
    region: extra.region || "TX",
    color: extra.color,
    meaning: extra.meaning,
    status: extra.status || "confirmed",
    fit_verified: extra.fit_verified,
    lat: extra.lat,
    lon: extra.lon,
    is_rv_park: true,
    notes: extra.notes || "Pull-through notes stay below the satellite map.",
    snapshot_url: "/tests/fixtures/turning-snapshot.png",
    warnings: extra.warnings,
    bridges: extra.bridges,
    last_verified_at: extra.last_verified_at,
    verification_rules_version: extra.verification_rules_version,
  };
}

const DATA = {
  pins: {
    updated_at: "2026-12-23T18:00:00Z",
    legend: LEGEND,
    pins: [
      pin({
        number: 1,
        place: "Verified Family Camp",
        color: "Green",
        meaning: "Family",
        fit_verified: true,
        lat: 31.1,
        lon: -99.1,
        last_verified_at: "2026-12-21T15:00:00Z",
        verification_rules_version: "v2",
        bridges: {
          status: "flagged",
          summary: "US-190 bridge, 2.1 mi east: weight-posted (35t op)",
          min_clearance_in: 156,
          min_operating_tons: 35,
          min_clearance_threshold_in: 162,
          checked_count: 4,
        },
        warnings: [
          { category: "low_clearance", severity: "red", source: "nbi_bridge", text: "Main Street underpass 13'0\"", clearance_in: 156 },
          { category: "weight_limit", severity: "red", source: "nbi_bridge", text: "US-190 posted 35t", operating_tons: 35 },
        ],
      }),
      pin({
        number: 2,
        place: "Unverified Family Stop",
        color: "Green",
        meaning: "Family",
        fit_verified: false,
        lat: 32.2,
        lon: -98.2,
      }),
      pin({
        number: 3,
        place: "Verified Friend Yard",
        color: "Orange",
        meaning: "Friends",
        fit_verified: true,
        lat: 33.3,
        lon: -97.3,
      }),
      pin({
        number: 4,
        place: "Unchecked Location",
        color: "Blue",
        meaning: "Locations",
        fit_verified: null,
        status: "best guess",
        lat: 34.4,
        lon: -96.4,
      }),
      pin({
        number: 5,
        place: "Verified Location Dock",
        color: "Blue",
        meaning: "Locations",
        fit_verified: true,
        lat: 35.5,
        lon: -95.5,
      }),
    ],
  },
  watched: {},
};

const VIEWPORTS = [
  { name: "Desktop", width: 1366, height: 1024 },
  { name: "Tablet", width: 800, height: 900 },
  { name: "Phone", width: 390, height: 844 },
];
const THEMES = [
  { name: "Sunlight", value: "day" },
  { name: "Night", value: "night" },
];

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  if (viewport) await page.setViewportSize(viewport);
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await mockApi(page, DATA);
  await unlock(page);
  await showAllStatuses(page);
  return errors;
}

async function setTheme(page, theme) {
  await openSettings(page);
  await page.locator("#setTheme").selectOption(theme);
  await page.locator("#setClose").click();
  await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
}

async function openCategory(page) {
  if (await page.locator("#statusMenu").isVisible()) {
    await page.locator("#statusTrigger").click();
    await expect(page.locator("#statusMenu")).toBeHidden();
  }
  if (!(await page.locator("#catMenu").isVisible())) {
    await page.locator("#catTrigger").click();
    await expect(page.locator("#catMenu")).toBeVisible();
  }
}

function catCount(page, value) {
  return page.locator(`#catOptions input[type=checkbox][value="${value}"]`).locator("xpath=ancestor::label[1]").locator(".catdd-count");
}

function parseCount(text) {
  const m = String(text).match(/\((\d+)\)/);
  return m ? Number(m[1]) : NaN;
}

async function openStatus(page) {
  if (await page.locator("#catMenu").isVisible()) {
    await page.locator("#catTrigger").click();
    await expect(page.locator("#catMenu")).toBeHidden();
  }
  if ((await page.locator("#statusTrigger").getAttribute("aria-expanded")) !== "true") {
    await page.locator("#statusTrigger").click();
  }
  await page.locator("#statusMenu").waitFor({ state: "visible" });
}

function statusCount(page, value) {
  return page.locator(`#statusOptions input[type=checkbox][value="${value}"]`).locator("xpath=ancestor::label[1]").locator(".catdd-count");
}

async function openDetails(page, viewport) {
  await closePinsDrawer(page);
  await revealMapPin(page, "m1");
  await page.locator('.mpin[data-key="m1"]').click();
  if (!viewport || viewport.width >= 768) {
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    return panel;
  }
  await expect(page.locator("#mapTip")).toBeVisible();
  await expect(page.locator("#pinDetailsPanel")).toBeHidden();
  return page.locator("#mapTip");
}

async function dragBy(page, locator, dx, dy) {
  const grip = await locator.boundingBox();
  if (!grip) throw new Error("Missing drag target");
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + dx, grip.y + grip.height / 2 + dy, { steps: 12 });
  await page.mouse.up();
}

test.describe("Dec 23 UI cleanup backlog SSB-110", () => {
  test("version is v2026.12.29.14", async ({ page }) => {
    const errors = await boot(page, VIEWPORTS[0]);
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.14");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("category and Status counts follow active filters and fit Status options complete All", async ({ page }) => {
    const errors = await boot(page, VIEWPORTS[0]);
    await expect(page.locator("#fitSel")).toHaveCount(0);
    await expect(page.locator("#hdtFilterTitle")).toHaveCount(0);
    await expect(page.locator("#count")).toContainText("5 of 5 pins");
    await openStatus(page);
    await expect(statusCount(page, "confirmed")).toHaveText("(3)");
    await expect(statusCount(page, "best guess")).toHaveText("(1)");
    await expect(statusCount(page, "no verified fit")).toHaveText("(1)");

    await openCategory(page);
    await expect(catCount(page, "friend")).toHaveText("(3)");
    await expect(catCount(page, "commercial_rv_park")).toHaveText("(2)");

    await openStatus(page);
    await page.locator("#statusClear").click();
    await page.locator('#statusOptions input[type=checkbox][value="confirmed"]').check();
    await expect(page.locator("#count")).toContainText("3 of 5 pins");
    await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: Confirmed Fit");
    await openCategory(page);
    await expect(catCount(page, "friend")).toHaveText("(2)");
    await expect(catCount(page, "commercial_rv_park")).toHaveText("(1)");

    await openStatus(page);
    await page.locator("#statusClear").click();
    await page.locator('#statusOptions input[type=checkbox][value="best guess"]').check();
    await page.locator('#statusOptions input[type=checkbox][value="no verified fit"]').check();
    await expect(page.locator("#count")).toContainText("2 of 5 pins");
    await openCategory(page);
    await expect(catCount(page, "friend")).toHaveText("(1)");
    await expect(catCount(page, "commercial_rv_park")).toHaveText("(1)");

    await openStatus(page);
    await page.locator("#statusAll").click();
    await openCategory(page);
    await page.locator("#catClear").click();
    await page.locator('#catOptions input[type=checkbox][value="friend"]').check();
    await expect(page.locator("#count")).toContainText("3 of 5 pins");
    await openStatus(page);
    await expect(statusCount(page, "confirmed")).toHaveText("(2)");
    await expect(statusCount(page, "no verified fit")).toHaveText("(1)");
    const confirmed = parseCount(await statusCount(page, "confirmed").textContent());
    const review = parseCount(await statusCount(page, "best guess").textContent());
    const noFit = parseCount(await statusCount(page, "no verified fit").textContent());
    expect(confirmed + review + noFit).toBe(3);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("My Rig combined length drives live  N+ ft labels and clears back to 70+ ft", async ({ page }) => {
    const errors = await boot(page, VIEWPORTS[0]);
    await expect(page.locator(".hdt-tag")).toHaveText("72+ ft HDT/big-rig");
    await expect(page.locator("#lockHdt")).toHaveText("72+ ft HDT/big-rig");
    await expect(page.locator("#fitSel")).toHaveCount(0);
    await expect(page.locator("#hdtFilterTitle")).toHaveCount(0);
    await expect(page.locator("#statusSel option[value='confirmed']")).toContainText("Confirmed Fit");
    await expect(page.locator("#statusSel option[value='best guess']")).toContainText("Needs Review");
    await expect(page.locator("#statusSel option[value='no verified fit']")).toContainText("No Fit / Too Small");
    await expect(page.locator("#setStartStatus option[value='confirmed']")).toHaveText("Confirmed Fit");
    await expect(page.locator("#setStartStatus option[value='no verified fit']")).toHaveText("No Fit / Too Small");
    await expect(page.locator(".hdt-tag")).toHaveAttribute("title", /70\+ ft HDT standard/);
    await openSettings(page);
    await expect(page.locator("#setSatZoomHint")).toContainText("72+ ft HDT/big-rig turn-in");
    await page.locator("#setRigLength").fill("68");
    await page.locator("#setRigLength").blur();
    await openAdminMenuControls(page);
    await expect(page.locator("#menuAdminBlock")).toBeVisible();
    await expect(page.locator("#setStartStatus")).toBeVisible();
    await expect(page.locator("#setStartFit")).toHaveCount(0);
    await expect(page.locator("#setStartStatus option[value='confirmed']")).toHaveText("Confirmed Fit");
    await expect(page.locator("#infoRigCategory")).toHaveText("68+ ft HDT/big-rig");
    await expect(page.locator("#setSatZoomHint")).toContainText("68+ ft HDT/big-rig turn-in");
    await page.locator("#setClose").click();
    await expect(page.locator(".hdt-tag")).toHaveText("68+ ft HDT/big-rig");
    await expect(page.locator("#statusSel option[value='confirmed']")).toContainText("Confirmed Fit");
    await expect(page.locator("#statusSel option[value='no verified fit']")).toContainText("No Fit / Too Small");

    await openSettings(page);
    await page.locator("#setRigLength").fill("");
    await page.locator("#setRigLength").blur();
    await expect(page.locator("#setRigLength")).toHaveValue("");
    await expect(page.locator("#setStartStatus option[value='confirmed']")).toHaveText("Confirmed Fit");
    await expect(page.locator("#setStartStatus option[value='no verified fit']")).toHaveText("No Fit / Too Small");
    await page.locator("#setClose").click();
    await expect(page.locator(".hdt-tag")).toHaveText("70+ ft HDT/big-rig");
    await expect(page.locator("#statusSel option[value='confirmed']")).toContainText("Confirmed Fit");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("My Rig copy uses Combined Length and drops duplicate helper text", async ({ page }) => {
    const errors = await boot(page, VIEWPORTS[0]);
    await openSettings(page);
    await expect(page.locator('label[for="setRigLength"]')).toHaveText("Combined Length (ft)");
    await expect(page.getByText("Combined Length Ceiling")).toHaveCount(0);
    await expect(page.locator("#setRigGroup p.set-hint", { hasText: "Rear-mounted pin. Default 31 ft." })).toHaveCount(0);
    await expect(page.locator("#setRigGroup p.set-hint", { hasText: "Tractor + trailer overall" })).toHaveCount(0);
    await page.locator('button[aria-label="About Tractor Length"]').click();
    await expect(page.locator("#infoPop")).toContainText("Default is 31 ft");
    await page.locator('button[aria-label="About Combined Length"]').click();
    await expect(page.locator("#infoPop")).toContainText("bumper to bumper");
    await page.locator('button[aria-label="About Sensitivity"]').click();
    await expect(page.locator("#infoPop")).toContainText("Controls how strict your safety warnings are on this device. Standard is balanced for most drivers. Conservative warns earlier — good if you're new to big rigs. Relaxed alerts only on serious hazards — for experienced drivers who want fewer warnings. Warning colors appear on each park's safety badge, warning cards, and the slide-in alert banner.");
    await expect(page.locator("#infoPop")).not.toContainText("Maps 1–5 warning scores");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pin details warnings stay collapsed with chips, then expand from the summary header", async ({ page }) => {
    const errors = await boot(page, VIEWPORTS[0]);
    await openSettings(page);
    await page.locator("#setRigGcw").fill("75000");
    await page.locator("#setRigGcw").blur();
    await page.locator("#setClose").click();
    const panel = await openDetails(page, VIEWPORTS[0]);
    await expect(panel.locator(".pin-warn-toggle")).toBeVisible();
    await expect(panel.locator(".pin-warn-count")).toHaveText(/^[2-9]/);
    await expect(panel.locator(".pin-warn-chip").first()).toBeVisible();
    await expect(panel.locator(".pin-warn-expand")).toHaveCount(0);
    await expect(panel.locator(".pin-warn-toggle")).toHaveAttribute("aria-expanded", "false");

    const sat = panel.locator(".pin-details-sat");
    const notes = panel.locator(".pin-details-park");
    await expect(sat).toBeVisible();
    await expect(notes).toBeVisible();

    await panel.locator(".pin-warn-toggle").click();
    await expect(panel.locator(".pin-warn-toggle")).toHaveAttribute("aria-expanded", "true");
    await expect(panel.locator(".pin-warn-toggle")).toContainText("Warnings (");
    await expect(panel.locator(".pin-warn-chevron")).toHaveText("▾");
    await expect(panel.locator(".pin-warn-expand").first()).toBeVisible();
    await expect(panel.locator(".pin-warn-expand")).toHaveCount(Number(await panel.locator(".pin-warn-count").textContent()));
    await panel.locator(".pin-warn-toggle").click();
    await expect(panel.locator(".pin-warn-expand")).toHaveCount(0);
    await expect(panel.locator(".pin-warn-chip").first()).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("compact pin details header stays one nowrap row on desktop", async ({ page }) => {
    const errors = await boot(page, VIEWPORTS[0]);
    const panel = await openDetails(page, VIEWPORTS[0]);
    const head = panel.locator(".pin-details-head");
    const metrics = await head.evaluate((el) => {
      const style = getComputedStyle(el);
      const docks = el.querySelector(".pin-details-docks");
      return {
        wrap: style.flexWrap,
        pad: style.padding,
        height: el.getBoundingClientRect().height,
        docksWrap: getComputedStyle(docks).flexWrap,
      };
    });
    expect(metrics.wrap).toBe("nowrap");
    expect(metrics.docksWrap).toBe("nowrap");
    expect(metrics.height).toBeGreaterThanOrEqual(36);
    expect(metrics.height).toBeLessThanOrEqual(42);
    for (const sel of ["#pinDetailsDrag", "#pinDetailsClose", ".pin-details-docks button"]) {
      const boxes = await panel.locator(sel).evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().height));
      for (const h of boxes) {
        expect(h).toBeGreaterThanOrEqual(28);
        expect(h).toBeLessThanOrEqual(32);
      }
    }
    const drag = await panel.locator("#pinDetailsDrag").boundingBox();
    const close = await panel.locator("#pinDetailsClose").boundingBox();
    expect(Math.abs(drag.y - close.y)).toBeLessThan(4);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

for (const viewport of VIEWPORTS) {
  for (const theme of THEMES) {
    test(`${viewport.name} ${theme.name}: backlog items stay usable`, async ({ page }) => {
      test.setTimeout(90000);
      const errors = await boot(page, viewport);
      await setTheme(page, theme.value);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme.value);
      await expect(page.locator("#uiVer")).toHaveText("v2026.12.29.14");
      await expect(page.locator(".hdt-tag")).toHaveText("72+ ft HDT/big-rig");
      await expect(page.locator("#fitSel")).toHaveCount(0);
      await expect(page.locator("#hdtFilterTitle")).toHaveCount(0);
      await expect(page.locator("#btbtSort")).toBeVisible();
      await expect(page.locator("#btbtSort option")).toHaveText(["State", "Name A-Z", "Newest video"]);

      await openSettings(page);
      await expect(page.locator('label[for="setRigLength"]')).toHaveText("Combined Length (ft)");
      await page.locator("#setClose").click();

      const details = await openDetails(page, viewport);
      if (viewport.width >= 768) {
        await expect(details.locator(".pin-warn-toggle")).toBeVisible();
        await expect(details.locator(".pin-warn-chip").first()).toBeVisible();
        await expect(details.locator(".pin-warn-expand")).toHaveCount(0);
        const head = details.locator(".pin-details-head");
        const headBox = await head.boundingBox();
        expect(headBox.height).toBeLessThanOrEqual(42);
        const wrap = await head.evaluate((el) => getComputedStyle(el).flexWrap);
        expect(wrap).toBe("nowrap");
      } else {
        await expect(page.locator("#pinDetailsPanel")).toBeHidden();
        await expect(page.locator("#mapTip")).toBeVisible();
      }

      if (viewport.width >= 768 && viewport.width <= 1024) {
        const panel = page.locator("#pinDetailsPanel");
        await panel.getByRole("button", { name: "Left", exact: true }).click();
        await expect(panel).toHaveAttribute("data-dock", "left");
        const handle = panel.locator("#pinDetailsWidth");
        await expect(handle).toBeVisible();
        const before = await panel.boundingBox();
        await dragBy(page, handle, 40, 0);
        const after = await panel.boundingBox();
        expect(after.width).toBeGreaterThan(before.width + 10);
        expect(after.width).toBeLessThanOrEqual(viewport.width * 0.6 + 1);
        expect(viewport.width - after.width).toBeGreaterThanOrEqual(300);
        const saved = await page.evaluate(() => Number(localStorage.getItem("pinmapDetailsTabletWidth")));
        expect(saved).toBeGreaterThan(200);
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.locator("#launchSplash").click({ force: true }).catch(() => {});
        await page.locator("#app").waitFor({ state: "visible" });
        await showAllStatuses(page);
        await closePinsDrawer(page);
        await revealMapPin(page, "m1");
        await page.locator('.mpin[data-key="m1"]').click();
        await page.locator("#pinDetailsPanel").getByRole("button", { name: "Left", exact: true }).click();
        const restored = await page.locator("#pinDetailsPanel").boundingBox();
        expect(Math.abs(restored.width - after.width)).toBeLessThan(8);
      }

      await assertNoHorizontalOverflow(page);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
}
