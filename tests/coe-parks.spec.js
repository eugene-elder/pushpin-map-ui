const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  useOutlineMap,
  closePinsDrawer,
  openPinsDrawer,
  revealMapPin,
  unclusterMapPins,
  ensureCoeLayerOn,
} = require("./helpers");

const PINS = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: [
      { color: "Green", hex: "#2e7d32" },
      { color: "Orange", hex: "#ef6c00" },
      { color: "Blue", hex: "#1565c0" },
    ],
    pins: [
      {
        number: 1,
        place: "Curated Test Park",
        region: "TX",
        color: "Blue",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

function park(extra) {
  return {
    id: extra.id,
    facility_id: extra.facility_id || extra.id.replace("COE-", ""),
    name: extra.name,
    state: extra.state || "TX",
    lake_or_project: extra.lake_or_project || "Test Lake",
    lat: extra.lat,
    lon: extra.lon,
    phone: extra.phone === undefined ? "(512) 555-0140" : extra.phone,
    recreation_gov_url: extra.recreation_gov_url || "https://www.recreation.gov/camping/campgrounds/1",
    status: extra.status,
    status_label: extra.status_label,
    status_updated_at: "2026-12-21T12:00:00Z",
    sites_45_plus: extra.sites_45_plus,
    sites_50_plus: extra.sites_50_plus || 0,
    sites_60_plus: extra.sites_60_plus,
    sites_70_plus: extra.sites_70_plus,
    sites_72_plus: extra.sites_72_plus || 0,
    max_site_length_ft: extra.max_site_length_ft,
    pull_through_count: extra.pull_through_count,
    back_in_count: extra.back_in_count || 0,
    total_rv_sites: extra.total_rv_sites || 10,
    hookups: extra.hookups || "Electric 10 sites (50-amp); Water 10 sites",
    wooded_shaded: !!extra.wooded_shaded,
    warnings: extra.warnings || [],
    call_verification: extra.call_verification || {
      verified_at: null,
      gatehouse_clearance_in: null,
      low_tree_limbs_note: null,
      tractor_overflow_allowed: null,
      tractor_overflow_note: null,
      interior_loop_note: null,
    },
  };
}

const COE = {
  version: "1.0",
  updated_at: "2026-12-21T11:30:28-06:00",
  source: "Recreation.gov RIDB + USACE",
  min_pad_length_ft: 45,
  total_count: 5,
  plotted_count: 5,
  parks: [
    park({
      id: "COE-1001",
      name: "Open Pull Through Park",
      lat: 32.8,
      lon: -96.8,
      status: "open",
      status_label: "Open",
      sites_45_plus: 20,
      sites_60_plus: 12,
      sites_70_plus: 6,
      max_site_length_ft: 90,
      pull_through_count: 8,
      wooded_shaded: true,
      warnings: [
        { category: "approach_road", severity: "red", source: "ridb_directions", text: "DO NOT FOLLOW GPS DIRECTIONS TO THIS PARK" },
        { category: "gatehouse", severity: "amber", source: "ridb_directions", text: "Gatehouse clearance not listed, verify by call" },
        { category: "low_clearance", severity: "info", source: "ridb_directions", text: "Info only note" },
      ],
    }),
    park({
      id: "COE-1002",
      name: "Seasonal Back In Park",
      lat: 35.5,
      lon: -97.5,
      status: "seasonal",
      status_label: "Seasonal Closure",
      sites_45_plus: 14,
      sites_60_plus: 0,
      sites_70_plus: 0,
      max_site_length_ft: 50,
      pull_through_count: 0,
      warnings: [{ category: "flood_closure", severity: "amber", source: "usace_status", text: "Seasonal closure" }],
    }),
    park({
      id: "COE-1003",
      name: "Closed Park",
      lat: 29.7,
      lon: -95.3,
      status: "closed",
      status_label: "Closed",
      sites_45_plus: 8,
      sites_60_plus: 2,
      sites_70_plus: 0,
      max_site_length_ft: 62,
      pull_through_count: 3,
      warnings: [{ category: "flood_closure", severity: "red", source: "usace_status", text: "Campground closed" }],
    }),
    park({
      id: "COE-1004",
      name: "Open Back In Sixty",
      lat: 38.6,
      lon: -90.2,
      status: "open",
      status_label: "Open",
      sites_45_plus: 10,
      sites_60_plus: 4,
      sites_70_plus: 0,
      max_site_length_ft: 65,
      pull_through_count: 0,
      warnings: [],
    }),
    park({
      id: "COE-1005",
      name: "Info Only Park",
      lat: 41.8,
      lon: -87.6,
      status: "open",
      status_label: "Open",
      phone: null,
      sites_45_plus: 9,
      sites_60_plus: 1,
      sites_70_plus: 0,
      max_site_length_ft: 60,
      pull_through_count: 1,
      warnings: [{ category: "gatehouse", severity: "info", source: "ridb_directions", text: "Gatehouse listed" }],
    }),
  ],
};

const PROJ = { k: 1347.4002408914419, tx: 510.41629749243685, ty: 381.5511605784516, n: 0.6028370046288244, C: 1.351221325417899, rho0: 1.3032624269880215, lon0: -96 };

function project(lat, lon) {
  const r = Math.PI / 180, rho = Math.sqrt(Math.max(0, PROJ.C - 2 * PROJ.n * Math.sin(lat * r))) / PROJ.n, th = PROJ.n * (lon - PROJ.lon0) * r;
  return [PROJ.k * rho * Math.sin(th) + PROJ.tx, -PROJ.k * (PROJ.rho0 - rho * Math.cos(th)) + PROJ.ty];
}

async function boot(page, opts = {}) {
  const errors = attachConsoleGuard(page);
  if (opts.viewport) await page.setViewportSize(opts.viewport);
  const fetches = { data: 0, coe: 0 };
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("/coe_parks")) fetches.coe += 1;
    if (url.split("?")[0].endsWith("/data")) fetches.data += 1;
  });
  await mockApi(page, PINS, COE);
  await unlock(page);
  await useOutlineMap(page);
  if (opts.theme) {
    await openSettings(page);
    await page.locator("#setTheme").selectOption(opts.theme);
    await page.locator("#setClose").click();
    await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
  }
  return { errors, fetches };
}

async function tapCoePark(page, park) {
  await closePinsDrawer(page);
  await page.evaluate((p) => {
    const w = PROJ.W / 8;
    const h = w * PROJ.H / PROJ.W;
    const [x, y] = project(p.lat, p.lon);
    setView({ x: x - w / 2, y: y - h / 2, w, h });
  }, park);
  await page.waitForTimeout(200);
  await page.locator("#usmap").scrollIntoViewIfNeeded();
  const pt = await page.evaluate((p) => {
    const svg = document.getElementById("usmap");
    const r = svg.getBoundingClientRect();
    const [x, y] = project(p.lat, p.lon);
    return {
      x: r.left + ((x - mapView.x) / mapView.w) * r.width,
      y: r.top + ((y - mapView.y) / mapView.h) * r.height,
    };
  }, park);
  await page.mouse.click(pt.x, pt.y);
}

async function coeCount(page) {
  return Number(await page.locator("#coeLayer").getAttribute("data-count") || "0");
}

async function unclusterOutline(page) {
  await page.evaluate(() => {
    if (typeof setView !== "function" || typeof PROJ === "undefined") return;
    const w = PROJ.W / 8;
    const h = w * PROJ.H / PROJ.W;
    setView({ x: (PROJ.W - w) / 2, y: (PROJ.H - h) / 2, w, h });
  });
  await page.waitForTimeout(200);
}

test.describe("COE Campgrounds layer", () => {
  test("loads ON by default, fetches COE data once, and leaves curated pins available", async ({ page }) => {
    const { errors, fetches } = await boot(page);
    await expect(page.locator("#showCoe")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#showCoe")).toContainText("COE Parks (5)");
    await expect(page.locator("#coeFilters")).toBeVisible();
    await unclusterOutline(page);
    await expect(page.locator("#coeLayer")).toBeVisible();
    await expect.poll(() => coeCount(page)).toBe(5);
    await expect(page.locator('.mpin[data-key="m1"]')).toBeVisible();
    await expect(page.locator("#count")).toContainText("1 of 1 pins");
    expect(fetches.coe).toBeGreaterThan(0);
    expect(fetches.data).toBeGreaterThan(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("toggles OFF and back ON, renders COE markers, and caches on the second toggle", async ({ page }) => {
    const { errors, fetches } = await boot(page);
    await ensureCoeLayerOn(page);
    await expect(page.locator("#showCoe")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#showCoe")).toContainText("COE Parks (5)");
    await unclusterOutline(page);
    await expect(page.locator("#coeFilters")).toBeVisible();
    await expect(page.locator("#coeLayer")).toBeVisible();
    await expect.poll(() => coeCount(page)).toBe(5);
    await expect(page.locator('.mpin[data-key="m1"]')).toBeVisible();
    await expect(page.locator("#count")).toContainText("1 of 1 pins");
    const loaded = fetches.coe;
    await page.locator("#showCoe").click();
    await expect(page.locator("#showCoe")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#coeLayer")).toBeHidden();
    await page.locator("#showCoe").click();
    await unclusterOutline(page);
    await expect.poll(() => coeCount(page)).toBe(5);
    expect(fetches.coe).toBe(loaded);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Open Only, Pull-Through Only, and pad pills filter COE markers", async ({ page }) => {
    const { errors } = await boot(page);
    await ensureCoeLayerOn(page);
    await unclusterOutline(page);
    await expect.poll(() => coeCount(page)).toBe(5);

    await page.locator("#coeOpenOnly").click();
    await expect(page.locator("#coeOpenOnly")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => coeCount(page)).toBe(3);

    await page.locator("#coePullThru").click();
    await expect.poll(() => coeCount(page)).toBe(2);

    await page.locator("#coePad70").click();
    await expect.poll(() => coeCount(page)).toBe(1);

    await page.locator("#coePad70").click();
    await page.locator("#coePad60").click();
    await expect.poll(() => coeCount(page)).toBe(2);

    await page.locator("#coeOpenOnly").click();
    await page.locator("#coePullThru").click();
    await page.locator("#coePad60").click();
    await page.locator("#coePad45").click();
    await expect.poll(() => coeCount(page)).toBe(5);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("tapping a COE park shows pad counts, tel link, status, call-ahead, and categorized rig warnings", async ({ page }) => {
    const { errors } = await boot(page);
    await ensureCoeLayerOn(page);
    await unclusterOutline(page);
    await expect.poll(() => coeCount(page)).toBe(5);
    await tapCoePark(page, COE.parks[0]);
    const tip = page.locator("#pinDetailsPanel");
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("Open Pull Through Park");
    await expect(tip).toContainText("Test Lake");
    await expect(tip.locator(".coe-status.open")).toHaveText("Open");
    await expect(tip).toContainText("45+ ft sites");
    await expect(tip).toContainText("20");
    await expect(tip).toContainText("60+ ft sites");
    await expect(tip).toContainText("12");
    await expect(tip).toContainText("70+ ft sites");
    await expect(tip).toContainText("6");
    await expect(tip).toContainText("Max pad length");
    await expect(tip).toContainText("90 ft");
    await expect(tip).toContainText("Pull-through");
    await expect(tip).toContainText("8");
    await expect(tip).toContainText("Wooded / shaded sites");
    await expect(tip.locator("a.coe-call")).toHaveAttribute("href", "tel:5125550140");
    await expect(tip.locator("a.coe-rec")).toHaveAttribute("href", /recreation\.gov/);
    await expect(tip).toContainText("Not yet call-verified");
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    await expect(tip.locator(".pin-warn-chip").first()).toBeVisible();
    await tip.locator(".pin-warn-toggle").click();
    const panel = tip.locator(".pin-warn-expands");
    await expect(panel).toBeVisible();
    await expect(panel.locator(".rig-cat-pill", { hasText: "Approach Road" })).toBeVisible();
    await expect(panel.locator(".rig-src-pill", { hasText: "RIDB directions" }).first()).toBeVisible();
    await expect(tip.locator(".pin-warn-chip", { hasText: /gatehouse/i })).toBeVisible();
    await expect(panel).toContainText("DO NOT FOLLOW GPS DIRECTIONS TO THIS PARK");
    await expect(panel.locator(".pin-warn-expand")).toHaveCount(await tip.locator(".pin-warn-chip").count());
    await expect(panel).toContainText("Info only note");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("info-only COE warnings stay quiet and do not open the rig alert", async ({ page }) => {
    const { errors } = await boot(page);
    await ensureCoeLayerOn(page);
    await unclusterOutline(page);
    await expect.poll(() => coeCount(page)).toBe(5);
    await tapCoePark(page, COE.parks[4]);
    await expect(page.locator("#pinDetailsPanel")).toContainText("Info Only Park");
    await expect(page.locator("#rigAlert.open")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Has videos and Unwatched filters hide COE parks without matching videos", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    const parks = COE.parks.map((p) => Object.assign({}, p));
    parks[0] = Object.assign({}, parks[0], {
      videos: [{ id: "coeunwatch1", title: "Open park walkthrough", url: "https://www.youtube.com/watch?v=coeunwatch1" }],
    });
    parks[3] = Object.assign({}, parks[3], {
      videos: [{ id: "coewatched1", title: "Already watched loop", url: "https://www.youtube.com/watch?v=coewatched1" }],
    });
    const coe = Object.assign({}, COE, { parks, total_count: parks.length, plotted_count: parks.length });
    const pins = Object.assign({}, PINS, {
      watched: { coewatched1: { watched: true } },
    });
    await mockApi(page, pins, coe);
    await unlock(page);

    await expect(page.locator("#onlyVideos")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#onlyUnwatched")).toHaveAttribute("aria-pressed", "false");
    await ensureCoeLayerOn(page);
    await unclusterOutline(page);
    await expect.poll(() => coeCount(page)).toBe(5);

    await page.locator("#onlyVideos").click();
    await expect(page.locator("#onlyVideos")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => coeCount(page)).toBe(2);

    await page.locator("#onlyVideos").click();
    await expect(page.locator("#onlyVideos")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => coeCount(page)).toBe(5);

    await page.locator("#onlyUnwatched").click();
    await expect(page.locator("#onlyUnwatched")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => coeCount(page)).toBe(1);

    await page.locator("#onlyUnwatched").click();
    await expect(page.locator("#onlyUnwatched")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => coeCount(page)).toBe(5);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

for (const viewport of [
  { name: "tablet", width: 1366, height: 1024 },
  { name: "iPhone", width: 390, height: 844 },
]) {
  for (const theme of [
    { name: "Sunlight", value: "day" },
    { name: "Night", value: "night" },
  ]) {
    test(`${viewport.name} ${theme.name}: COE layer, popup, and warning slide-in stay readable with no overflow`, async ({ page }) => {
      const { errors } = await boot(page, { viewport, theme: theme.value });
      await openPinsDrawer(page);
      await ensureCoeLayerOn(page);
      await unclusterOutline(page);
      await expect(page.locator("#showCoe")).toContainText("COE Parks (5)");
      await expect.poll(() => coeCount(page)).toBe(5);
      await tapCoePark(page, COE.parks[0]);
      await expect(page.locator("#pinDetailsPanel")).toBeVisible();
      await expect(page.locator("#pinDetailsPanel .coe-status.open")).toHaveText("Open");
      await expect(page.locator("#rigAlert.open")).toHaveCount(0);
      await expect(page.locator("#pinDetailsPanel .pin-warn-chip").first()).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme.value);
      await openPinsDrawer(page);
      const toggle = await page.locator("#showCoe").boundingBox();
      expect(toggle.height).toBeGreaterThanOrEqual(44);
      await assertNoHorizontalOverflow(page);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
}
