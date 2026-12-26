const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  closePinsDrawer,
  revealMapPin,
} = require("./helpers");

function pin(n, extra) {
  return Object.assign({
    number: n,
    place: extra.place || ("Park " + n),
    region: "TX",
    color: "Blue",
    meaning: "Locations",
    location_type: extra.location_type || "commercial_rv_park",
    status: "confirmed",
    fit_verified: true,
    lat: 31 + n * 0.02,
    lon: -99,
    is_rv_park: true,
    hookups: extra.hookups || { electric: "50A", water: "yes", sewer: "at_site" },
    notes: extra.notes || ("Long pull-through notes for reading on a phone. ".repeat(10)),
    primary: extra.primary || { name: extra.place || ("Park " + n), max_ft: "80 ft", type: "pull-through" },
    warnings: extra.warnings,
    bridges: extra.bridges,
    hdt_videos: extra.hdt_videos || [{ id: "abcdefghijk", title: "HDT park tour", url: "https://www.youtube.com/watch?v=abcdefghijk" }],
  }, extra);
}

const PINS = [];
for (let i = 1; i <= 18; i += 1) {
  PINS.push(pin(i, {
    location_type: i <= 11 ? "commercial_rv_park" : (i <= 15 ? "public_campground" : "friend"),
    place: i === 1 ? "Hookup Ridge RV" : (i === 2 ? "Second Ridge RV" : ("Park " + i)),
  }));
}
PINS[0].warnings = undefined;
PINS[0].bridges = {
  status: "flagged",
  summary: "US-190 bridge, 2.1 mi east: weight-posted (35t op)",
  min_clearance_in: 180,
  min_operating_tons: 35,
  min_clearance_threshold_in: 162,
  checked_count: 4,
};

const DATA = {
  pins: {
    updated_at: "2026-12-24T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: PINS,
  },
  watched: {},
};

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  if (viewport) await page.setViewportSize(viewport);
  await mockApi(page, DATA);
  await unlock(page, { keepDrawerClosed: true });
  await closePinsDrawer(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.25.12");
  await expect(page.locator("#mainLeaflet")).toBeVisible();
  return errors;
}

async function pillContainment(page) {
  return page.evaluate(() => {
    const pills = [...document.querySelectorAll("#mapLegend button")];
    return pills.map((btn) => {
      const br = btn.getBoundingClientRect();
      const parts = [...btn.querySelectorAll(".lg-label, .lg-count")];
      const boxes = (parts.length ? parts : [btn]).map((node) => {
        const r = node.getBoundingClientRect();
        return {
          text: node.textContent,
          inside: r.left >= br.left - 0.75 && r.right <= br.right + 0.75 && r.top >= br.top - 0.75 && r.bottom <= br.bottom + 0.75,
          overflowX: node.scrollWidth - node.clientWidth,
          overflowY: node.scrollHeight - node.clientHeight,
        };
      });
      return {
        text: btn.getAttribute("aria-label") || btn.textContent,
        width: br.width,
        height: br.height,
        scrollOverflowX: btn.scrollWidth - btn.clientWidth,
        scrollOverflowY: btn.scrollHeight - btn.clientHeight,
        parts: boxes,
      };
    });
  });
}

function detailRoot(page, viewport) {
  return viewport.width >= 768 ? page.locator("#pinDetailsPanel") : page.locator("#mapTip");
}

async function openPin(page, key) {
  await revealMapPin(page, key);
  await page.locator('.mpin[data-key="' + key + '"]').click({ force: true });
}

test.describe("HDT Pin Map v2026.12.25.12 mobile and Pin Detail UI", () => {
  for (const width of [375, 430]) {
    test(`iPhone ${width}px legend pills keep labels and counts inside the pill backgrounds`, async ({ page }) => {
      const errors = await boot(page, { width, height: 812 });
      await expect(page.locator("#mapLegend")).toBeVisible();
      const pills = await pillContainment(page);
      expect(pills.length).toBeGreaterThanOrEqual(6);
      for (const pill of pills) {
        expect(pill.scrollOverflowX, pill.text + " horizontal overflow").toBeLessThanOrEqual(1);
        expect(pill.scrollOverflowY, pill.text + " vertical overflow").toBeLessThanOrEqual(1);
        for (const part of pill.parts) {
          expect(part.inside, pill.text + " part " + part.text + " spilled outside the pill").toBeTruthy();
        }
      }
      const commercial = page.locator('#mapLegend button[data-legend="commercial_rv_park"]');
      await expect(commercial.locator(".lg-label")).toHaveText("Commercial RV Park/Resort");
      await expect(commercial.locator(".lg-count")).toHaveText("(11)");
      await expect(commercial).toContainText("Commercial RV Park/Resort (11)");
      await expect(page.locator('#mapLegend button[data-legend="friend"] .lg-count')).toHaveText("(3)");
      await assertNoHorizontalOverflow(page);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }

  test("Reset Map is a one-tap action button, not a pressed toggle", async ({ page }) => {
    const errors = await boot(page, { width: 390, height: 844 });
    const btn = page.locator("#fitUsBtn");
    await expect(btn).toHaveText("Reset Map");
    await expect(btn).toHaveAttribute("aria-label", "Reset Map");
    await expect(btn).not.toHaveAttribute("aria-pressed");
    const look = await btn.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        text: el.textContent,
        pressed: el.hasAttribute("aria-pressed"),
        bg: style.backgroundColor,
        color: style.color,
        whiteSpace: style.whiteSpace,
      };
    });
    expect(look.pressed).toBeFalsy();
    expect(look.whiteSpace).toBe("nowrap");
    const locate = await page.locator("#locateBtn").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(look.bg).not.toBe(locate);
    await page.evaluate(() => mainLeaflet.setView([31.2, -99.1], 10));
    await btn.click();
    await expect.poll(async () => page.locator("#mainLeaflet").getAttribute("data-zoom")).toBe("4");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  for (const viewport of [
    { width: 375, height: 812 },
    { width: 430, height: 932 },
    { width: 1366, height: 1024 },
  ]) {
    test(`Pin Detail hookups sit under the fit pill at ${viewport.width}px`, async ({ page }) => {
      const errors = await boot(page, viewport);
      await openPin(page, "m1");
      const root = detailRoot(page, viewport);
      await expect(root).toBeVisible();
      await expect(root).toContainText("Hookup Ridge RV");
      const order = await root.evaluate((el) => {
        const fit = el.querySelector(".thdt .badge, .pin-details-fit .badge");
        const line = el.querySelector(".pin-length-site");
        const hooks = el.querySelector(".hookups-block, .hookups-grid");
        const notes = [...el.querySelectorAll(".tsec, .notes, .pin-details-col")].find((n) => /notes/i.test(n.textContent || "") && n.classList.contains("tsec"))
          || el.querySelector(".notes");
        const warn = el.querySelector(".warn-list, .pin-warn-block, .pin-warn-toggle");
        const vids = [...el.querySelectorAll(".tsec, h3, .vhead")].find((n) => /video/i.test(n.textContent || ""));
        const before = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
        return {
          fitText: fit ? fit.textContent : "",
          lineText: line ? line.textContent : "",
          hooksText: hooks ? hooks.textContent : "",
          fitThenLine: before(fit, line),
          lineThenHooks: before(line, hooks),
          hooksThenNotes: notes ? before(hooks, notes) : true,
          hooksThenWarn: warn ? before(hooks, warn) : true,
          hooksThenVids: vids ? before(hooks, vids) : true,
        };
      });
      expect(order.fitText).toMatch(/HDT\/big-rig: fits/i);
      expect(order.lineText).toMatch(/Length:/);
      expect(order.lineText).toMatch(/pull-through/i);
      expect(order.hooksText).toMatch(/Electric/);
      expect(order.hooksText).toMatch(/Water/);
      expect(order.hooksText).toMatch(/Sewer/);
      expect(order.fitThenLine).toBeTruthy();
      expect(order.lineThenHooks).toBeTruthy();
      expect(order.hooksThenNotes).toBeTruthy();
      expect(order.hooksThenWarn).toBeTruthy();
      expect(order.hooksThenVids).toBeTruthy();
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }

  for (const width of [375, 430]) {
    test(`iPhone ${width}px Pin Detail action bar hides on scroll down and returns on scroll up`, async ({ page }) => {
      const errors = await boot(page, { width, height: 812 });
      await openPin(page, "m1");
      const tip = page.locator("#mapTip");
      await expect(tip).toBeVisible();
      const actions = tip.locator(".tip-actions");
      await expect(actions.getByText("Directions")).toBeVisible();
      await expect(actions.getByText("Satellite View")).toBeVisible();
      await expect(actions.getByText("More")).toBeVisible();
      await expect(tip).not.toHaveClass(/actions-away/);

      const scrolled = await tip.evaluate((el) => {
        el.scrollTop = Math.min(220, Math.max(80, el.scrollHeight - el.clientHeight));
        el.dispatchEvent(new Event("scroll"));
        return { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
      });
      expect(scrolled.scrollHeight).toBeGreaterThan(scrolled.clientHeight + 20);
      await expect(tip).toHaveClass(/actions-away/);
      await page.waitForTimeout(280);
      const hidden = await actions.evaluate((el) => {
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        const tipBox = el.parentElement.getBoundingClientRect();
        return { opacity: Number(style.opacity), below: box.top >= tipBox.bottom - 4 };
      });
      expect(hidden.opacity).toBeLessThan(0.2);
      expect(hidden.below).toBeTruthy();

      await tip.evaluate((el) => {
        el.scrollTop = Math.max(0, el.scrollTop - 60);
        el.dispatchEvent(new Event("scroll"));
      });
      await expect(tip).not.toHaveClass(/actions-away/);
      await page.waitForTimeout(280);
      await expect(actions.getByText("Directions")).toBeVisible();
      const shown = await actions.evaluate((el) => Number(getComputedStyle(el).opacity));
      expect(shown).toBeGreaterThan(0.8);

      await tip.evaluate((el) => {
        el.scrollTop = 0;
        el.dispatchEvent(new Event("scroll"));
      });
      await expect(tip).not.toHaveClass(/actions-away/);

      await openPin(page, "m2");
      await expect(page.locator("#mapTip")).toContainText("Second Ridge RV");
      await expect(page.locator("#mapTip")).not.toHaveClass(/actions-away/);
      await expect(page.locator("#mapTip .tip-actions").getByText("Directions")).toBeVisible();
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }

  test("desktop Pin Detail action bar hides on scroll down and returns on scroll up", async ({ page }) => {
    const errors = await boot(page, { width: 1366, height: 1024 });
    await openPin(page, "m1");
    const body = page.locator("#pinDetailsBody");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    const actions = body.locator(".pin-details-primary-actions");
    await expect(actions.getByText("Directions")).toBeVisible();
    await expect(actions.getByText("Satellite View")).toBeVisible();
    await body.evaluate((el) => {
      el.scrollTop = Math.min(260, Math.max(90, el.scrollHeight - el.clientHeight));
      el.dispatchEvent(new Event("scroll"));
    });
    await expect(body).toHaveClass(/actions-away/);
    await body.evaluate((el) => {
      el.scrollTop = Math.max(1, el.scrollTop - 70);
      el.dispatchEvent(new Event("scroll"));
    });
    await expect(body).not.toHaveClass(/actions-away/);
    await openPin(page, "m2");
    await expect(page.locator("#pinDetailsPanel")).toContainText("Second Ridge RV");
    await expect(body).not.toHaveClass(/actions-away/);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
