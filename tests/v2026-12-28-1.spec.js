const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  closePinsDrawer,
  openPinsDrawer,
  ensureCoeLayerOn,
} = require("./helpers");

const ARTIFACT_DIR = "/opt/cursor/artifacts";
const FEES_PAGE = "https://fees.example-park.test/rates";
const PARK_SITE = "https://www.example-park.test/";

const FEE_PIN = {
  number: 21,
  place: "Lakeside Fee Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.0,
  lon: -99.0,
  is_rv_park: true,
  website: PARK_SITE,
  fees: {
    source_label: "Park rates page",
    source_url: FEES_PAGE,
    site_effective_date: "2026-01-01",
    checked_at: "2026-12-28",
    content_hash: "sha256-demo-not-for-drivers",
    items: [
      {
        name: "Nightly full hookup",
        amount: "$65",
        frequency: "per night",
        applicability: "mandatory",
        timeframe: "Year-round",
        description: "Required nightly rate for a full-hookup pull-through site.",
      },
      {
        name: "Extra vehicle fee",
        amount: "$10",
        frequency: "per night",
        applicability: "conditional",
        timeframe: "Memorial Day – Labor Day",
        description: "Applies to a second vehicle. Not charged for a single tow vehicle.",
        previous_amount: "$8",
        previous_date: "2025-05-01",
      },
    ],
    history: [
      { date: "2024-06-15", amount: 55, nightly_rate: 55, resort_fee: 6, combined_mandatory_total: 61, season: "Summer", label: "Summer rates posted", items: [{ name: "Extra vehicle fee", amount: 8 }] },
      { date: "2025-05-01", amount: 60, nightly_rate: 60, resort_fee: 6, combined_mandatory_total: 66, season: "Summer", label: "Summer rates posted", items: [{ name: "Extra vehicle fee", amount: 8 }] },
      { date: "2026-03-01", amount: 62, nightly_rate: 62, resort_fee: 8, combined_mandatory_total: 70, season: "Peak", label: "Peak rates posted", items: [{ name: "Extra vehicle fee", amount: 10 }] },
      { date: "2026-04-10", amount: 65, nightly_rate: 65, resort_fee: 8, combined_mandatory_total: 73, season: "Peak", effective_range: "Apr–Oct", label: "Peak rates posted", items: [{ name: "Extra vehicle fee", amount: 10 }] },
    ],
  },
};

const EMPTY_PIN = {
  number: 22,
  place: "Quiet Empty Stop",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.35,
  lon: -98.7,
  is_rv_park: true,
};

const ARRAY_FALLBACK_PIN = {
  number: 23,
  place: "Array Fallback Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.18,
  lon: -98.85,
  is_rv_park: true,
  website: PARK_SITE,
  fees_checked_at: "2026-12-02",
  fees: [
    { label: "Pet fee", amount: "$5", period: "per stay", note: "Two pets maximum." },
    "Dump station fee",
  ],
};

const SHORT_HISTORY_PIN = {
  number: 24,
  place: "One History Point Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.22,
  lon: -98.9,
  is_rv_park: true,
  fees: {
    source_label: "Park fees page",
    source_url: "https://one-history.example-park.test/fees",
    checked_at: "2026-12-20",
    items: [{ name: "Boat trailer fee", amount: "$8", frequency: "per night", applicability: "conditional" }],
    history: [{ date: "2026-12-20", amount: 8, label: "Boat trailer fee" }],
  },
};

const MULTI_YEAR_HISTORY_PIN = {
  number: 25,
  place: "Multi Year Rate Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.28,
  lon: -98.75,
  is_rv_park: true,
  fees: {
    source_label: "Park rates page",
    source_url: "https://multi-year.example-park.test/rates",
    checked_at: "2026-11-15",
    items: [{ name: "Nightly full hookup", amount: "$70", frequency: "per night", applicability: "mandatory" }],
    history: [
      { date: "2021-03-01", amount: 40, nightly_rate: 40, label: "Older nightly rate" },
      { date: "2024-12-01", amount: 55, nightly_rate: 55, label: "Winter rates" },
      { date: "2025-08-01", amount: 62, nightly_rate: 62, season: "Summer", label: "Summer rates" },
      { date: "2026-11-15", amount: 70, nightly_rate: 70, label: "Nightly full hookup" },
    ],
  },
};

const SHORT_SPAN_HISTORY_PIN = {
  number: 26,
  place: "Short Span Rate Park",
  region: "TX",
  color: "Blue",
  meaning: "Locations",
  status: "confirmed",
  fit_verified: true,
  lat: 31.12,
  lon: -98.95,
  is_rv_park: true,
  fees: {
    source_label: "Park fees page",
    source_url: "https://short-span.example-park.test/fees",
    checked_at: "2026-04-10",
    items: [{ name: "Dump station fee", amount: "$12", frequency: "per use", applicability: "conditional" }],
    history: [
      { date: "2026-03-01", amount: 10, label: "Dump station fee" },
      { date: "2026-04-10", amount: 12, label: "Dump station fee" },
    ],
  },
};

const BTBT_PIN = {
  number: 70,
  place: "B70 Port Aransas",
  region: "TX",
  color: "Purple",
  meaning: "BTBT",
  status: "confirmed",
  fit_verified: true,
  lat: 27.83,
  lon: -97.06,
  fees: {
    source_label: "BTBT rates",
    source_url: "https://btbt.example-park.test/fees",
    checked_at: "2026-12-10",
    items: [{ name: "Big-rig site fee", amount: "$12", frequency: "per night", applicability: "mandatory", description: "Pull-through sites only." }],
  },
};

const DATA = {
  pins: {
    updated_at: "2026-12-28T12:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Purple", hex: "#6d28d9", meaning: "BTBT" },
    ],
    pins: [FEE_PIN, EMPTY_PIN, ARRAY_FALLBACK_PIN, SHORT_HISTORY_PIN, MULTI_YEAR_HISTORY_PIN, SHORT_SPAN_HISTORY_PIN],
    btbt_pins: [BTBT_PIN],
  },
  watched: {},
};

const COE = {
  parks: [
    {
      id: "COE-FEE1",
      facility_id: "FEE1",
      name: "Fee COE Park",
      state: "TX",
      lake_or_project: "Test Lake",
      lat: 31.4,
      lon: -97.1,
      phone: "(512) 555-0140",
      recreation_gov_url: "https://www.recreation.gov/camping/campgrounds/1",
      status: "open",
      status_label: "Open",
      website: "https://www.coe-fee-park.test/",
      fees: {
        source_label: "Corps camping fees",
        source_url: "https://www.coe-fee-park.test/camping-fees",
        checked_at: "2026-12-08",
        items: [{ name: "Day-use parking", amount: "$5", frequency: "per day", applicability: "mandatory" }],
      },
    },
  ],
};

async function boot(page, opts = {}) {
  const errors = attachConsoleGuard(page);
  if (opts.viewport) await page.setViewportSize(opts.viewport);
  await mockApi(page, DATA, opts.coe ? COE : undefined, { role: "viewer" });
  await unlock(page, { keepDrawerClosed: true });
  await closePinsDrawer(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.11");
  return { errors };
}

async function openPin(page, key) {
  const btbt = String(key).startsWith("b");
  const number = Number(String(key).slice(1));
  await page.evaluate(({ number, btbt }) => {
    const pin = allPins().find((p) => Number(p.number) === number && (btbt ? String(p.meaning || "") === "BTBT" : String(p.meaning || "") !== "BTBT"));
    if (!pin) throw new Error("pin missing " + number);
    openPinDetails(pin);
  }, { number, btbt });
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  return panel;
}

async function openCoe(page) {
  await openPinsDrawer(page);
  await ensureCoeLayerOn(page);
  await closePinsDrawer(page);
  await page.evaluate(() => {
    const park = (typeof coeParks === "function" ? coeParks() : [])[0];
    if (!park) throw new Error("COE park missing");
    openPinDetails(park);
  });
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  return panel;
}

test.describe("HDT Pin Map v2026.12.28.11 Pin Details Fees section", () => {
  test("collapsed Fees header shows the accurate item count and stays collapsed by default", async ({ page }) => {
    const { errors } = await boot(page, { viewport: { width: 1366, height: 1024 } });
    const panel = await openPin(page, "m21");
    const fees = panel.locator('.pin-sec[data-section="fees"]');
    await expect(fees.locator(".pin-sec-h")).toContainText("Fees (2)");
    await expect(fees).toHaveClass(/collapsed/);
    await expect(fees.locator(".pin-sec-h")).toHaveAttribute("aria-expanded", "false");
    await expect(fees.locator(".pin-fees-list")).toBeHidden();

    await page.locator("#pinDetailsClose").click();
    const emptyPanel = await openPin(page, "m22");
    const emptyFees = emptyPanel.locator('.pin-sec[data-section="fees"]');
    await expect(emptyFees.locator(".pin-sec-h")).toContainText("Fees (0)");
    await expect(emptyFees).toHaveClass(/collapsed/);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("expanding Fees shows checklist details, source line, short-label link, and price history", async ({ page }) => {
    const { errors } = await boot(page, { viewport: { width: 1366, height: 1024 } });
    const panel = await openPin(page, "m21");
    const fees = panel.locator('.pin-sec[data-section="fees"]');
    await fees.locator(".pin-sec-h").click();
    await expect(fees).toHaveClass(/open/);
    const chart = fees.locator(".pin-fees-history");
    await expect(chart).toBeVisible();
    const order = await fees.evaluate((node) => {
      const graph = node.querySelector(".pin-fees-history");
      const list = node.querySelector(".pin-fees-list");
      return graph && list ? graph.getBoundingClientRect().bottom <= list.getBoundingClientRect().top + 1 : false;
    });
    expect(order).toBe(true);
    await expect(fees.locator(".pin-fee-item")).toHaveCount(1);
    await expect(fees.locator(".pin-fee-check")).toHaveCount(1);
    await expect(fees.locator(".pin-fee-item").filter({ hasText: "Nightly full hookup" })).toHaveCount(0);

    const extra = fees.locator(".pin-fee-item").filter({ hasText: "Extra vehicle fee" });
    await expect(extra.locator(".pin-fee-badge")).toHaveText("$10 · per night");
    await expect(extra.locator(".pin-fee-kind")).toHaveText("Conditional");
    await expect(extra.locator(".pin-fee-time")).toHaveText("Memorial Day – Labor Day");
    await expect(extra.locator(".pin-fee-was")).toHaveText("was $8 on 2025-05-01");
    await expect(extra.locator(".pin-fee-note")).toContainText("second vehicle");

    const source = fees.locator(".pin-fees-source");
    await expect(source).toBeVisible();
    await expect(source).toContainText("Located on the park's website.");
    await expect(source.locator(".pin-fees-updated")).toHaveCount(1);
    await expect(source.locator(".pin-fees-updated")).toContainText("Last updated");
    await expect(source.locator(".pin-fees-updated")).toContainText("2026");
    await expect(source.locator(".pin-fees-updated")).toContainText(/Dec|December/);
    await expect(source.locator(".pin-fees-effective")).toContainText("Rates effective");
    await expect(source.locator(".pin-fees-effective")).toContainText(/Jan|January/);
    const link = source.locator("a.pin-fees-source-link");
    await expect(link).toHaveText("Park rates page");
    await expect(link).toHaveAttribute("href", FEES_PAGE);
    await expect(link).toHaveAttribute("target", "_blank");
    const sourceText = await source.innerText();
    expect(sourceText).not.toContain(FEES_PAGE);
    expect(sourceText).not.toMatch(/https?:\/\//);
    await expect(fees).not.toContainText("sha256-demo-not-for-drivers");
    await expect(fees).not.toContainText("content_hash");

    await expect(chart.locator("svg")).toHaveCount(1);
    await expect(chart.locator(".pin-fees-history-key.nightly")).toHaveText("Nightly Rate");
    await expect(chart.locator(".pin-fees-history-key.resort")).toHaveText("Resort Fee");
    await expect(chart.locator("button")).toHaveCount(0);
    await expect(chart.locator(".pin-fees-history-dot.nightly")).toHaveCount(4);
    await expect(chart.locator(".pin-fees-history-dot.resort")).toHaveCount(4);
    await expect(chart.locator(".pin-fees-history-seg.nightly.gap")).toHaveCount(2);
    await expect(chart.locator(".pin-fees-history-seg.resort.gap")).toHaveCount(2);
    await expect(chart.locator(".pin-fees-history-max")).toHaveText("$65");
    await expect(chart.locator(".pin-fees-history-min")).toHaveText("$6");
    await expect(chart.locator("svg")).toHaveAttribute("data-span-start", "2024-06-15");
    await expect(chart.locator("svg")).toHaveAttribute("data-span-end", "2026-04-10");
    await expect(chart.locator(".pin-fees-history-x-start")).toHaveText("2024");
    await expect(chart.locator(".pin-fees-history-x-end")).toHaveText("2026");
    await expect(chart.locator(".pin-fees-history-x-mid")).toHaveText("2025");
    await chart.locator(".pin-fees-history-dot.nightly").last().hover();
    await expect(chart.locator(".pin-fees-history-tip")).toBeVisible();
    await expect(chart.locator(".pin-fees-history-tip")).toContainText("Nightly $65");
    await expect(chart.locator(".pin-fees-history-tip")).toContainText("Resort $8");
    await expect(chart.locator(".pin-fees-history-tip")).toContainText("Combined $73");
    await expect(chart.locator(".pin-fees-history-tip")).toContainText("Peak");
    await expect(chart.locator(".pin-fees-history-tip")).toContainText("Peak rates posted");
    await expect(chart.locator(".pin-fees-history-tip")).toContainText("2026");
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pin-details-fees-expanded.png"), fullPage: false });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("empty Fees section shows Fees (0) and a plain-English empty state", async ({ page }) => {
    const { errors } = await boot(page);
    const panel = await openPin(page, "m22");
    const fees = panel.locator('.pin-sec[data-section="fees"]');
    await expect(fees.locator(".pin-sec-h")).toContainText("Fees (0)");
    await fees.locator(".pin-sec-h").click();
    await expect(fees).toHaveClass(/open/);
    await expect(fees.locator(".pin-details-fees-empty")).toHaveText("No fees recorded from the park website yet.");
    await expect(fees.locator(".pin-fee-item")).toHaveCount(0);
    await expect(fees.locator(".pin-fees-history")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("plain-array fees still render, and a one-point history stays hidden", async ({ page }) => {
    const { errors } = await boot(page);
    const panel = await openPin(page, "m23");
    const fees = panel.locator('.pin-sec[data-section="fees"]');
    await expect(fees.locator(".pin-sec-h")).toContainText("Fees (2)");
    await fees.locator(".pin-sec-h").click();
    await expect(fees.locator(".pin-fee-item")).toHaveCount(2);
    await expect(fees.locator(".pin-fee-item").filter({ hasText: "Pet fee" }).locator(".pin-fee-badge")).toHaveText("$5 · per stay");
    await expect(fees.locator(".pin-fee-item").filter({ hasText: "Dump station fee" })).toBeVisible();
    const source = fees.locator(".pin-fees-source");
    await expect(source.locator("a.pin-fees-source-link")).toHaveText("View on park website");
    await expect(source.locator("a.pin-fees-source-link")).toHaveAttribute("href", PARK_SITE);
    expect(await source.innerText()).not.toMatch(/https?:\/\//);
    await expect(fees.locator(".pin-fees-history")).toHaveCount(0);

    await page.locator("#pinDetailsClose").click();
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();
    await page.evaluate(() => {
      const pin = allPins().find((p) => Number(p.number) === 24);
      if (!pin) throw new Error("history pin missing");
      openPinDetails(pin);
    });
    const shortPanel = page.locator("#pinDetailsPanel");
    await expect(shortPanel).toBeVisible();
    await expect(shortPanel).toContainText("One History Point Park");
    const shortFees = shortPanel.locator('.pin-sec[data-section="fees"]');
    await shortFees.locator(".pin-sec-h").click();
    await expect(shortFees.locator(".pin-fee-item")).toHaveCount(1);
    await expect(shortFees.locator(".pin-fees-history")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Fees info icon shows the website checklist explanation without toggling the section", async ({ page }) => {
    const { errors } = await boot(page);
    const panel = await openPin(page, "m21");
    const fees = panel.locator('.pin-sec[data-section="fees"]');
    await expect(fees).toHaveClass(/collapsed/);
    const info = fees.locator(".pin-sec-info");
    await expect(info).toBeVisible();
    await expect(info).toHaveAttribute("aria-label", "About Fees");
    await info.click();
    const pop = page.locator("#filterInfoPop");
    await expect(pop).toBeVisible();
    await expect(pop).toContainText("Checklist of fees located from the park's website.");
    await expect(fees).toHaveClass(/collapsed/);
    await expect(fees.locator(".pin-sec-h")).toHaveAttribute("aria-expanded", "false");
    await expect(info).toHaveAttribute("aria-expanded", "true");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("collapsing and expanding Fees keeps the header aligned under the dock bar", async ({ page }) => {
    const { errors } = await boot(page, { viewport: { width: 1366, height: 1024 } });
    const panel = await openPin(page, "m21");
    await panel.getByRole("button", { name: "Bottom", exact: true }).click();
    await expect(panel).toHaveAttribute("data-dock", "bottom");

    async function headerGap() {
      return page.evaluate(() => {
        const head = document.getElementById("pinDetailsHead");
        const header = document.querySelector('#pinDetailsPanel .pin-sec[data-section="fees"] .pin-sec-h');
        return header.getBoundingClientRect().top - head.getBoundingClientRect().bottom;
      });
    }

    const fees = panel.locator('.pin-sec[data-section="fees"] .pin-sec-h');
    await fees.click();
    await expect(panel.locator('.pin-sec[data-section="fees"]')).toHaveClass(/open/);
    await expect.poll(() => headerGap()).toBeGreaterThanOrEqual(2);
    await expect.poll(() => headerGap()).toBeLessThanOrEqual(12);

    await fees.click();
    await expect(panel.locator('.pin-sec[data-section="fees"]')).toHaveClass(/collapsed/);
    await expect.poll(() => headerGap()).toBeGreaterThanOrEqual(2);
    await expect.poll(() => headerGap()).toBeLessThanOrEqual(12);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("price history axis spans the full recorded date range with readable labels", async ({ page }) => {
    const { errors } = await boot(page, { viewport: { width: 1366, height: 1024 } });
    await page.evaluate(() => {
      const pin = allPins().find((p) => Number(p.number) === 25);
      if (!pin) throw new Error("multi-year history pin missing");
      openPinDetails(pin);
    });
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Multi Year Rate Park");
    const fees = panel.locator('.pin-sec[data-section="fees"]');
    await fees.locator(".pin-sec-h").click();
    const chart = fees.locator(".pin-fees-history");
    await expect(chart).toBeVisible();
    await expect(chart.locator("svg")).toHaveAttribute("data-span-start", "2024-12-01");
    await expect(chart.locator("svg")).toHaveAttribute("data-span-end", "2026-11-15");
    await expect(chart.locator(".pin-fees-history-x-start")).toHaveText("2024");
    await expect(chart.locator(".pin-fees-history-x-end")).toHaveText("2026");
    await expect(chart.locator(".pin-fees-history-x-mid")).toHaveCount(0);
    await expect(chart.locator(".pin-fees-history-key.nightly")).toHaveText("Nightly Rate");
    await expect(chart.locator(".pin-fees-history-key.resort")).toHaveCount(0);
    await expect(chart.locator(".pin-fees-history-dot.nightly")).toHaveCount(3);
    await expect(chart.locator(".pin-fees-history-dot.resort")).toHaveCount(0);
    await expect(chart.locator(".pin-fees-history-seg.gap")).toHaveCount(2);

    const placement = await chart.evaluate((node) => {
      const dots = [...node.querySelectorAll(".pin-fees-history-dot.nightly")].map((dot) => Number(dot.getAttribute("cx")));
      const start = new Date(2024, 11, 1).getTime();
      const mid = new Date(2025, 7, 1).getTime();
      const end = new Date(2026, 10, 15).getTime();
      const expectedMid = 38 + ((mid - start) / (end - start)) * (268 - 38);
      return { first: dots[0], mid: dots[1], last: dots[2], expectedMid };
    });
    expect(placement.first).toBeCloseTo(38, 1);
    expect(placement.last).toBeCloseTo(268, 1);
    expect(placement.mid).toBeCloseTo(placement.expectedMid, 1);
    expect(placement.mid).toBeGreaterThan(placement.first + 20);
    expect(placement.mid).toBeLessThan(placement.last - 20);

    await chart.locator(".pin-fees-history-dot.nightly").nth(1).hover();
    await expect(chart.locator(".pin-fees-history-tip")).toContainText("Nightly $62");
    await expect(chart.locator(".pin-fees-history-tip")).toContainText("Summer");
    await expect(chart.locator(".pin-fees-history-tip")).toContainText("Summer rates");

    await page.locator("#pinDetailsClose").click();
    await page.evaluate(() => {
      const pin = allPins().find((p) => Number(p.number) === 26);
      if (!pin) throw new Error("short-span history pin missing");
      openPinDetails(pin);
    });
    await expect(panel).toContainText("Short Span Rate Park");
    const shortFees = panel.locator('.pin-sec[data-section="fees"]');
    await shortFees.locator(".pin-sec-h").click();
    const shortChart = shortFees.locator(".pin-fees-history");
    await expect(shortChart.locator("svg")).toHaveAttribute("data-span-start", "2026-03-01");
    await expect(shortChart.locator("svg")).toHaveAttribute("data-span-end", "2026-04-10");
    await expect(shortChart.locator(".pin-fees-history-x-start")).toHaveText("Mar 1");
    await expect(shortChart.locator(".pin-fees-history-x-end")).toHaveText("Apr 10");
    await expect(shortChart.locator(".pin-fees-history-dot")).toHaveCount(2);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("BTBT and COE Pin Details also show the Fees checklist", async ({ page }) => {
    const { errors } = await boot(page, { coe: true });
    const btbt = await openPin(page, "b70");
    const btbtFees = btbt.locator('.pin-sec[data-section="fees"]');
    await expect(btbtFees.locator(".pin-sec-h")).toContainText("Fees (1)");
    await btbtFees.locator(".pin-sec-h").click();
    await expect(btbtFees).toContainText("Big-rig site fee");
    await expect(btbtFees.locator(".pin-fee-badge")).toHaveText("$12 · per night");
    await expect(btbtFees.locator(".pin-fee-kind")).toHaveText("Mandatory");
    await expect(btbtFees.locator("a.pin-fees-source-link")).toHaveText("BTBT rates");

    await page.locator("#pinDetailsClose").click();
    const coe = await openCoe(page);
    await expect(coe).toContainText("Fee COE Park");
    const coeFees = coe.locator('.pin-sec[data-section="fees"]');
    await expect(coeFees.locator(".pin-sec-h")).toContainText("Fees (1)");
    await coeFees.locator(".pin-sec-h").click();
    await expect(coeFees).toContainText("Day-use parking");
    await expect(coeFees.locator("a.pin-fees-source-link")).toHaveText("Corps camping fees");
    await expect(coeFees.locator("a.pin-fees-source-link")).toHaveAttribute("href", "https://www.coe-fee-park.test/camping-fees");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("signed-in users can refresh one park's fees and see cooldown, unchanged, updated, and rate-limit states", async ({ page }) => {
    const { errors } = await boot(page, { viewport: { width: 1366, height: 1024 } });
    const posts = [];
    let next = { status: 200, body: { status: "cooldown" } };
    await page.route("https://pinmap-service.eugene-elder.workers.dev/api/pins/refresh-fees", async (route) => {
      const req = route.request();
      posts.push({
        method: req.method(),
        authorization: req.headers().authorization || "",
        body: req.postDataJSON() || {},
      });
      await route.fulfill({
        status: next.status,
        contentType: "application/json",
        body: JSON.stringify(next.body),
      });
    });

    const panel = await openPin(page, "m21");
    const fees = panel.locator('.pin-sec[data-section="fees"]');
    await fees.locator(".pin-sec-h").click();
    const update = fees.locator("button.pin-fees-update");
    await expect(update).toBeVisible();
    await expect(update).toHaveText("Update");

    await update.click();
    await expect(fees.locator(".pin-fees-refresh-status")).toHaveText("Already checked today.");
    expect(posts[0]).toMatchObject({
      method: "POST",
      authorization: "Bearer test-token",
      body: { collection: "pins", pin_key: "m21" },
    });

    next = {
      status: 200,
      body: {
        status: "unchanged",
        fees: Object.assign({}, FEE_PIN.fees, { checked_at: "2026-12-29" }),
      },
    };
    await update.click();
    await expect(fees.locator(".pin-fees-refresh-status")).toHaveText("No change — fees are up to date.");
    await expect(fees.locator(".pin-fees-updated")).toContainText(/Dec|December/);
    await expect(fees.locator(".pin-fees-updated")).toContainText("29");
    await expect(fees.locator(".pin-sec-h")).toContainText("Fees (2)");

    next = {
      status: 200,
      body: {
        status: "updated",
        fees: {
          source_label: "Park rates page",
          source_url: FEES_PAGE,
          site_effective_date: "2026-01-01",
          checked_at: "2026-12-30",
          items: FEE_PIN.fees.items.concat([
            { name: "Pet fee", amount: "$7", frequency: "per stay", applicability: "conditional", description: "Two pets maximum." },
          ]),
          history: FEE_PIN.fees.history.concat([
            { date: "2026-12-30", nightly_rate: 68, resort_fee: 8, combined_mandatory_total: 76, season: "Peak", label: "Holiday rates posted" },
          ]),
        },
      },
    };
    await fees.locator("button.pin-fees-update").click();
    await expect(panel.locator('.pin-sec[data-section="fees"] .pin-sec-h')).toContainText("Fees (3)");
    await expect(panel.locator('.pin-sec[data-section="fees"]')).toHaveClass(/open/);
    await expect(panel.locator('.pin-sec[data-section="fees"] .pin-fee-item').filter({ hasText: "Pet fee" })).toBeVisible();
    await expect(panel.locator('.pin-sec[data-section="fees"] .pin-fees-refresh-status')).toHaveText("Fees updated from park website.");
    await expect(panel.locator('.pin-sec[data-section="fees"] .pin-fees-history svg')).toHaveAttribute("data-span-end", "2026-12-30");
    await expect(panel.locator('.pin-sec[data-section="fees"] .pin-fees-history-dot.nightly')).toHaveCount(4);

    next = {
      status: 429,
      body: { error: "rate_limited", message: "Refresh limit reached (5 per hour). Try again later." },
    };
    await panel.locator('.pin-sec[data-section="fees"] button.pin-fees-update').click();
    await expect(panel.locator('.pin-sec[data-section="fees"] .pin-fees-refresh-status')).toHaveText("Refresh limit reached (5 per hour). Try again later.");
    expect(posts).toHaveLength(4);
    expect(errors.filter((msg) => !/429/.test(msg)), errors.join("\n")).toEqual([]);
  });
});
