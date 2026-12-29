const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  useOutlineMap,
  openMapFilters,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-25T12:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Green", hex: "#2e7d32", meaning: "Family" },
    ],
    pins: [
      {
        number: 11,
        place: "Cluster Park A",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      },
      {
        number: 12,
        place: "Cluster Park B",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        status: "confirmed",
        fit_verified: true,
        lat: 31.04,
        lon: -99.03,
        is_rv_park: true,
      },
      {
        number: 13,
        place: "Far Family Park",
        region: "TX",
        color: "Green",
        meaning: "Family",
        location_type: "family",
        status: "confirmed",
        fit_verified: true,
        lat: 35.8,
        lon: -101.8,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
  personal_pins: [],
};

async function boot(page, opts) {
  opts = opts || {};
  const errors = attachConsoleGuard(page);
  await mockApi(page, DATA, null, { role: opts.role || "viewer" });
  await unlock(page, { pin: opts.pin || "1234", keepDrawerClosed: true });
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.10");
  return errors;
}

async function setLeafletZoom(page, zoom) {
  await page.evaluate((zoom) => {
    mainLeaflet.setView([31.02, -99.015], zoom, { animate: false });
  }, zoom);
  await page.waitForTimeout(160);
}

async function leafletState(page) {
  return page.evaluate(() => {
    const map = document.getElementById("mainLeaflet");
    const pin = document.querySelector('#mainLeaflet .mpin[data-key="m13"] svg.pushpin')
      || document.querySelector("#mainLeaflet .mpin svg.pushpin");
    const box = pin ? pin.getBoundingClientRect() : null;
    const glyph = pin && pin.querySelector(".glyph");
    const num = pin && pin.querySelector(".pin-num");
    const shown = (el) => !!(el && getComputedStyle(el).visibility !== "hidden" && Number(getComputedStyle(el).opacity) > 0.05);
    return {
      zoom: mainLeaflet.getZoom(),
      scale: Number(map.dataset.pinScale),
      pinW: box ? box.width : 0,
      glyphVisible: shown(glyph),
      numVisible: shown(num),
      clusters: Array.from(document.querySelectorAll("#mainLeaflet .pin-cluster")).map((el) => el.getAttribute("data-count") || el.textContent),
      pinKeys: Array.from(document.querySelectorAll("#mainLeaflet .mpin")).map((el) => el.dataset.key),
    };
  });
}

async function setOutlineZoom(page, zoom) {
  await page.evaluate((zoom) => {
    const w = PROJ.W / zoom;
    const h = w * PROJ.H / PROJ.W;
    const [x, y] = project(31.02, -99.015);
    setView({ x: x - w / 2, y: y - h / 2, w });
  }, zoom);
}

async function outlineState(page) {
  return page.evaluate(() => {
    const svg = document.getElementById("usmap");
    const pin = document.querySelector('#pinLayer .mpin[data-key="m13"] path.head')
      || document.querySelector("#pinLayer .mpin path.head");
    const box = pin ? pin.getBoundingClientRect() : null;
    const glyph = document.querySelector('#pinLayer .mpin[data-key="m13"] .glyph')
      || document.querySelector("#pinLayer .mpin .glyph");
    const num = document.querySelector('#pinLayer .mpin[data-key="m13"] .pin-num')
      || document.querySelector("#pinLayer .mpin .pin-num");
    const shown = (el) => !!(el && getComputedStyle(el).visibility !== "hidden" && Number(getComputedStyle(el).opacity) > 0.05);
    return {
      zoom: mapZoom(),
      scale: Number(svg.dataset.pinScale),
      pinW: box ? box.width : 0,
      glyphVisible: shown(glyph),
      numVisible: shown(num),
      clusters: Array.from(document.querySelectorAll("#pinLayer .pin-cluster-mark")).map((el) => el.dataset.count),
      pinKeys: Array.from(document.querySelectorAll("#pinLayer .mpin")).map((el) => el.dataset.key),
    };
  });
}

test.describe("HDT Pin Map v2026.12.28.10 pin scaling, clustering, and admin zoom readout", () => {
  test("Leaflet pins scale continuously and hide glyphs until the Austin-to-Waco zoom", async ({ page }) => {
    const errors = await boot(page);
    await setLeafletZoom(page, 4);
    let state = await leafletState(page);
    expect(state.scale).toBeGreaterThan(0.68);
    expect(state.scale).toBeLessThan(0.76);
    expect(state.glyphVisible).toBe(false);
    expect(state.numVisible).toBe(false);
    expect(state.pinW).toBeGreaterThan(34);
    expect(state.pinW).toBeLessThan(52);
    const countryW = state.pinW;
    const clusterBox = await page.locator("#mainLeaflet .pin-cluster").first().boundingBox();
    expect(clusterBox && clusterBox.width).toBeGreaterThan(64);
    const clusterFont = await page.locator("#mainLeaflet .pin-cluster").first().evaluate((el) => {
      const scale = Number(getComputedStyle(document.getElementById("mainLeaflet")).getPropertyValue("--cluster-visual-scale")) || 1;
      return parseFloat(getComputedStyle(el).fontSize) * scale;
    });
    expect(clusterFont).toBeGreaterThan(20);

    await setLeafletZoom(page, 6);
    state = await leafletState(page);
    expect(state.scale).toBeGreaterThan(0.64);
    expect(state.scale).toBeLessThan(0.72);
    expect(state.glyphVisible).toBe(false);
    expect(state.numVisible).toBe(false);
    expect(state.pinW).toBeLessThan(countryW);

    await setLeafletZoom(page, 8);
    state = await leafletState(page);
    expect(state.scale).toBeGreaterThan(0.56);
    expect(state.scale).toBeLessThan(0.64);
    expect(state.glyphVisible).toBe(true);
    expect(state.numVisible).toBe(false);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m13"] .pin-num')).toHaveCount(0);

    await setLeafletZoom(page, 11);
    state = await leafletState(page);
    expect(state.scale).toBeGreaterThan(0.42);
    expect(state.scale).toBeLessThan(0.50);
    expect(state.pinW).toBeLessThan(countryW);
    expect(state.pinW).toBeLessThan(36);
    expect(state.glyphVisible).toBe(true);
    expect(state.numVisible).toBe(false);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Outline pins follow the same zoom scale curve and detail threshold", async ({ page }) => {
    const errors = await boot(page);
    await useOutlineMap(page);
    await setOutlineZoom(page, 1);
    let state = await outlineState(page);
    expect(state.scale).toBeGreaterThan(0.68);
    expect(state.scale).toBeLessThan(0.76);
    expect(state.glyphVisible).toBe(false);
    expect(state.numVisible).toBe(false);
    expect(state.pinW).toBeGreaterThan(12);
    const outlineCountryW = state.pinW;

    await setOutlineZoom(page, 4);
    state = await outlineState(page);
    expect(state.scale).toBeGreaterThan(0.64);
    expect(state.scale).toBeLessThan(0.72);
    expect(state.glyphVisible).toBe(false);
    expect(state.pinW).toBeLessThan(outlineCountryW);

    await setOutlineZoom(page, 16);
    state = await outlineState(page);
    expect(state.scale).toBeGreaterThan(0.56);
    expect(state.scale).toBeLessThan(0.64);
    expect(state.glyphVisible).toBe(true);
    expect(state.numVisible).toBe(false);

    await setOutlineZoom(page, 64);
    state = await outlineState(page);
    expect(state.scale).toBeLessThan(0.53);
    expect(state.scale).toBeGreaterThan(0.48);
    expect(state.glyphVisible).toBe(true);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("nearby pins cluster below the cutoff, stay unnumbered above it, and honor filters", async ({ page }) => {
    const errors = await boot(page);
    await setLeafletZoom(page, 4);
    let state = await leafletState(page);
    expect(state.clusters).toContain("2");
    expect(state.pinKeys).toContain("m13");
    expect(state.pinKeys).not.toContain("m11");
    expect(state.pinKeys).not.toContain("m12");

    await openMapFilters(page);
    await page.locator('#mapLegend .map-filter-opt[data-legend="commercial_rv_park"] input').uncheck();
    state = await leafletState(page);
    expect(state.clusters.join(",")).not.toContain("2");
    expect(state.pinKeys).toContain("m13");

    await openMapFilters(page);
    await page.locator('#mapLegend .map-filter-opt[data-legend="commercial_rv_park"] input').check();
    await setLeafletZoom(page, 4);
    await page.locator("#mainLeaflet .pin-cluster").click();
    await page.waitForTimeout(180);
    state = await leafletState(page);
    expect(state.zoom).toBeGreaterThanOrEqual(7);
    expect(state.clusters).toEqual([]);
    expect(state.pinKeys).toEqual(expect.arrayContaining(["m11", "m12", "m13"]));
    await setLeafletZoom(page, 8);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m11"] .pin-num')).toHaveCount(0);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m12"] .pin-num')).toHaveCount(0);
    await expect(page.locator('#mainLeaflet .mpin[data-key="m11"]')).toBeVisible();
    await expect(page.locator('#mainLeaflet .mpin[data-key="m12"]')).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Outline clustering uses screen-pixel radius and breaks apart after a cluster click", async ({ page }) => {
    const errors = await boot(page);
    await useOutlineMap(page);
    await setOutlineZoom(page, 1);
    let state = await outlineState(page);
    expect(state.clusters).toContain("2");
    expect(state.pinKeys).toContain("m13");

    await page.locator("#pinLayer .pin-cluster-mark").click();
    state = await outlineState(page);
    expect(state.zoom).toBeGreaterThan(5);
    expect(state.clusters).toEqual([]);
    expect(state.pinKeys).toEqual(expect.arrayContaining(["m11", "m12"]));
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("admin live zoom readout is visible only for Admin and updates while zooming", async ({ page }) => {
    const errors = await boot(page, { role: "admin" });
    const pill = page.locator("#adminZoomReadout");
    await expect(pill).toBeVisible();
    await expect(pill).toHaveText(/Zoom 4\.0/);
    await setLeafletZoom(page, 6);
    await expect(pill).toHaveText(/Zoom 6\.0/);
    await useOutlineMap(page);
    await expect(pill).toBeVisible();
    await expect(pill).toHaveText(/Zoom .+x/);
    await setOutlineZoom(page, 1.5);
    await expect(pill).toHaveText("Zoom 1.5x");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("zoom readout stays hidden for testers and guests", async ({ page }) => {
    const errors = await boot(page, { role: "viewer" });
    await expect(page.locator("#adminZoomReadout")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("guest sessions never show the admin zoom readout", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page, DATA, null, { role: "guest" });
    await unlock(page, { pin: "0000", keepDrawerClosed: true });
    await expect(page.locator("#adminZoomReadout")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Status is the only fit filter and Sort by sits above the pin list", async ({ page }) => {
    const errors = await boot(page);
    await page.locator("#pinsDrawerToggle").click();
    await expect(page.locator("#pinsDrawer")).toHaveAttribute("data-open", "true");
    await expect(page.locator("#fitSel")).toHaveCount(0);
    await expect(page.locator("#hdtFilterTitle")).toHaveCount(0);
    await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: Confirmed Fit");
    await page.locator("#statusTrigger").click();
    await expect(page.locator("#statusOptions .catdd-name")).toHaveText([
      "Confirmed Fit",
      "Needs Review",
      "No Fit / Too Small",
      "New (last 7 days)",
      "Stay Away",
    ]);
    const wraps = await page.locator("#statusOptions .catdd-name").evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().height));
    for (const h of wraps) expect(h).toBeLessThan(28);
    await page.locator("#q").click();
    await expect(page.locator("#filtersPanel #btbtSort")).toHaveCount(0);
    await expect(page.locator("#btbtSort")).toBeVisible();
    await expect(page.locator("#btbtSort option")).toHaveText(["State", "Name A-Z", "Newest video"]);
    await expect(page.locator("#btbtSort")).toHaveValue("newest");
    const order = await page.evaluate(() => {
      const sort = document.getElementById("btbtSort");
      const list = document.getElementById("list");
      return sort.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING;
    });
    expect(order).toBeTruthy();
    await page.locator("#btbtSort").selectOption("place");
    const names = await page.locator("#list details.pin .htitle").allTextContents();
    const sorted = names.slice().sort((a, b) => a.localeCompare(b));
    expect(names).toEqual(sorted);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Show Pins drawer keeps Stay Away collapsed and hides list action buttons", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await mockApi(page, {
      pins: {
        updated_at: "2026-12-25T12:00:00Z",
        legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
        pins: [{
          number: 1,
          place: "Phone Park",
          region: "TX",
          color: "Blue",
          status: "confirmed",
          fit_verified: true,
          lat: 31.0,
          lon: -99.0,
          is_rv_park: true,
          phone: "(435) 680-3101",
        }],
        stay_away: [{
          id: "SA1",
          name: "Steep Lot",
          location: "Amarillo, TX",
          lat: 35.2,
          lon: -101.8,
          warning_reason: "Too sloped to level",
          phone: "(806) 555-0142",
        }],
      },
      watched: {},
    });
    await unlock(page);
    await useOutlineMap(page);
    await expect(page.locator("#statusTriggerLabel")).toHaveText("Status: Confirmed Fit");
    await expect(page.locator("#list")).toContainText("Phone Park");
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await expect(page.locator("#list .sa-banner")).toHaveCount(0);
    await expect(page.locator('#list details.pin[data-stayaway="s0"]')).toHaveCount(0);
    await page.locator('#list details.pin[data-pin="1"] summary').click();
    await expect(page.locator("#list a.dirlink, #list a.satlink, #list a.coe-call")).toHaveCount(0);

    await page.locator("#statusTrigger").click();
    await page.locator('#statusOptions input[type=checkbox][value="stay_away"]').check();
    await expect(page.locator('#list details.pin[data-stayaway="s0"]')).toHaveCount(0);
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await page.evaluate(() => {
      if (typeof setView === "function" && typeof project === "function" && typeof PROJ !== "undefined") {
        const w = PROJ.W / 16;
        const h = w * PROJ.H / PROJ.W;
        const [x, y] = project(35.2, -101.8);
        setView({ x: x - w / 2, y: y - h / 2, w });
      }
    });
    await page.locator('.mpin[data-key="s0"]').dispatchEvent("click");
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    await expect(panel.locator(".pin-details-primary-actions a.dirlink").first()).toContainText("Directions");
    await expect(panel.locator(".pin-details-primary-actions a.satlink")).toContainText("Satellite");
    await expect(panel.locator(".pin-details-primary-actions a.coe-call")).toHaveAttribute("href", "tel:8065550142");
    await expect(panel.locator(".sa-banner")).toContainText("STAY AWAY — Do not bring a 70+ ft rig");
    const stayOrder = await panel.evaluate((node) => {
      const title = node.querySelector(".pin-details-title-row");
      const actions = node.querySelector(".pin-details-primary-actions");
      const alert = node.querySelector(".pin-details-stay-alert");
      return !!(title && actions && alert
        && (title.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING)
        && (actions.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    expect(stayOrder).toBeTruthy();
    await page.locator("#pinDetailsClose").click();
    await page.locator('.mpin[data-key="m1"]').dispatchEvent("click");
    await expect(panel.locator(".pin-details-primary-actions a.dirlink").first()).toContainText("Directions");
    await expect(panel.locator(".pin-details-primary-actions a.satlink")).toContainText("Satellite");
    await expect(panel.locator(".pin-details-primary-actions a.coe-call")).toHaveAttribute("href", "tel:4356803101");
    const parkOrder = await panel.evaluate((node) => {
      const title = node.querySelector(".pin-details-title-row");
      const actions = node.querySelector(".pin-details-primary-actions");
      const loc = node.querySelector(".pin-details-loc");
      return !!(title && actions && (title.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING)
        && (!loc || (actions.compareDocumentPosition(loc) & Node.DOCUMENT_POSITION_FOLLOWING)));
    });
    expect(parkOrder).toBeTruthy();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
