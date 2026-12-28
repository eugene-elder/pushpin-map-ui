const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  openMapFilters,
  openMapLayers,
  openAppMenu,
  revealMapPin,
  openPinsDrawer,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-27T12:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Green", hex: "#2e7d32", meaning: "Family" },
    ],
    pins: [
      {
        number: 1,
        place: "Austin RV Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        location_type: "commercial_rv_park",
        status: "confirmed",
        fit_verified: true,
        lat: 30.27,
        lon: -97.74,
        is_rv_park: true,
        videos: [{ id: "vid-austin", title: "Austin walkthrough", published: "2026-12-01" }],
      },
      {
        number: 2,
        place: "Fort Hood Family Camp",
        region: "TX",
        color: "Green",
        meaning: "Family",
        location_type: "military_famcamp",
        status: "confirmed",
        fit_verified: true,
        lat: 31.13,
        lon: -97.78,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

const VIEWPORTS = [
  { name: "iPhone", width: 390, height: 844 },
  { name: "Tablet", width: 1024, height: 768 },
  { name: "Desktop", width: 1440, height: 900 },
];

async function boot(page, viewport) {
  if (viewport) await page.setViewportSize(viewport);
  const errors = attachConsoleGuard(page);
  await mockApi(page, DATA, null, { role: "admin" });
  await unlock(page, { keepDrawerClosed: true });
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.27.6");
  return errors;
}

async function openVisited(page, width) {
  if (width <= 720) {
    await openAppMenu(page);
    await page.locator("#menuVisitedMap").click();
  } else {
    await page.locator("#visitedMapBtn").click();
  }
  await expect(page.locator("#visitedMapView")).toBeVisible();
}

test.describe("HDT Pin Map v2026.12.27.6 three-layout UI", () => {
  for (const viewport of VIEWPORTS) {
    test(`${viewport.name} keeps a clean toolbar, checkbox Filters/Layers, and no right-edge overflow`, async ({ page }) => {
      const errors = await boot(page, viewport);
      await expect(page.locator(".brand-name")).toContainText("HDT Pin Map");
      if (viewport.width <= 767) {
        const headerFit = await page.evaluate(() => {
          const brand = document.querySelector(".brand-name").getBoundingClientRect();
          const pill = document.getElementById("editModePill").getBoundingClientRect();
          const pins = document.getElementById("pinsDrawerToggle").getBoundingClientRect();
          return {
            brandRight: brand.right,
            pillLeft: pill.left,
            pinsRight: pins.right,
            brandLeft: brand.left,
            title: document.querySelector(".brand-name").textContent.replace(/\s+/g, " ").trim(),
          };
        });
        expect(headerFit.title.startsWith("HDT Pin Map")).toBe(true);
        expect(headerFit.brandLeft).toBeGreaterThanOrEqual(headerFit.pinsRight - 1);
        expect(headerFit.brandRight).toBeLessThanOrEqual(headerFit.pillLeft + 1);
      }
      await expect(page.locator("#editModePill")).toBeVisible();
      await expect(page.locator("#editModePill")).toHaveText("Edit Mode OFF");
      await expect(page.locator("#fitUsBtn")).toBeVisible();
      await expect(page.locator("#locateBtn")).toBeVisible();
      await expect(page.locator("#mapBridgeBtn")).toBeHidden();
      await expect(page.locator("#mainTurningToggle")).toBeHidden();
      await expect(page.locator("#visitedStatesToggle")).toBeHidden();

      if (viewport.width <= 767) {
        await expect(page.locator("#filtersLayersBtn")).toBeVisible();
        await expect(page.locator("#mapFiltersBtn")).toBeHidden();
        await expect(page.locator("#mapLayersBtn")).toBeHidden();
        await expect(page.locator("#mapLegend")).toBeHidden();
      } else {
        await expect(page.locator("#mapFiltersBtn")).toBeVisible();
        await expect(page.locator("#mapLayersBtn")).toBeVisible();
        await expect(page.locator("#filtersLayersBtn")).toBeHidden();
        const filtersBox = await page.locator("#mapFiltersBtn").boundingBox();
        const layersBox = await page.locator("#mapLayersBtn").boundingBox();
        const resetBox = await page.locator("#fitUsBtn").boundingBox();
        const locateBox = await page.locator("#locateBtn").boundingBox();
        const searchBox = await page.locator("#mapSearch").boundingBox();
        expect(filtersBox.x + filtersBox.width).toBeLessThanOrEqual(viewport.width);
        expect(layersBox.x + layersBox.width).toBeLessThanOrEqual(viewport.width);
        expect(resetBox.x + resetBox.width).toBeLessThanOrEqual(viewport.width);
        expect(locateBox.x + locateBox.width).toBeLessThanOrEqual(viewport.width);
        expect(searchBox.x + searchBox.width).toBeLessThanOrEqual(viewport.width);
        expect(resetBox.x).toBeGreaterThan(layersBox.x);
        expect(searchBox.x).toBeGreaterThan(resetBox.x + resetBox.width - 8);
      }

      await assertNoHorizontalOverflow(page);

      await openMapFilters(page);
      await expect(page.locator("#mapFiltersPanel")).toBeVisible();
      await expect(page.locator("#mapFiltersPanel")).toContainText("Pin Filters");
      await expect(page.locator("#mapStatusTitleInfo")).toBeVisible();
      await page.locator("#mapStatusTitleInfo").click();
      await expect(page.locator("#filterInfoPop")).toContainText("Confirmed: verified to fit 70+ ft HDT rigs via satellite, approaches, bridges, and/or firsthand stay.");
      await expect(page.locator("#filterInfoPop")).toContainText("Best Guess: unverified — awaiting automated pipeline & satellite check.");
      await expect(page.locator("#filterInfoPop")).toContainText("No Verified Fit: could not be confirmed for 70+ ft HDT rigs.");
      await page.locator("#mapStatusTitleInfo").click();
      await expect(page.locator("#legendAllBtn")).toBeVisible();
      await expect(page.locator("#legendNoneBtn")).toBeVisible();
      const commercial = page.locator('#mapLegend .map-filter-opt[data-legend="commercial_rv_park"]');
      await expect(commercial.locator('input[type="checkbox"]')).toBeVisible();
      await expect(commercial.locator(".lg-label")).toHaveText("Commercial RV Park/Resort");
      await expect(commercial.locator(".lg-count")).toHaveText("(1)");
      await expect(commercial.locator(".lg-glyph, svg")).toHaveCount(1);
      const fam = page.locator('#mapLegend .map-filter-opt[data-legend="military_famcamp"]');
      await expect(fam.locator(".lg-label")).toHaveText("Military Family Camp");
      await expect(page.locator("#mapStatusFilters input[type=checkbox]").first()).toBeVisible();
      if (viewport.width <= 767) {
        await expect(page.locator(".phone-layers-block")).toBeVisible();
        await expect(page.locator("#mapLayersListPhone input[type=checkbox]")).toHaveCount(5);
        await expect(page.locator("#mapLayersListPhone")).toContainText("Bridge Hazards");
        await expect(page.locator("#mapLayersListPhone")).toContainText("Approaches");
        await expect(page.locator("#mapLayersListPhone")).toContainText("Routes");
        await expect(page.locator("#mapLayersListPhone")).toContainText("Corps of Engineers parks");
      } else {
        await openMapLayers(page);
        await expect(page.locator("#mapLayersPanel")).toBeVisible();
        await expect(page.locator("#mapLayersList input[type=checkbox]")).toHaveCount(5);
        await expect(page.locator("#mapLayersList")).toContainText("Bridge Hazards");
        await expect(page.locator("#mapLayersList")).toContainText("Approaches");
        await expect(page.locator("#mapLayersList")).toContainText("Routes");
        await expect(page.locator("#mapLayersList")).toContainText("Corps of Engineers parks");
        await expect(page.locator("#layerCoeCheck")).toBeVisible();
      }

      await page.keyboard.press("Escape");
      await page.evaluate(() => { if (typeof closeMapToolsPanels === "function") closeMapToolsPanels(); });

      await page.locator("#editModePill").click();
      await expect(page.locator("#editModePill")).toHaveText("Edit Mode ON");
      await expect(page.locator("#editModePill")).toHaveAttribute("aria-pressed", "true");
      await revealMapPin(page, "m1");
      await page.locator('#mainLeaflet .mpin[data-key="m1"]').click();
      const tip = page.locator("#mapTip");
      const details = page.locator("#pinDetailsPanel");
      if (await details.isVisible()) {
        const edit = details.locator(".pin-edit-actions .edit-pin-btn");
        const move = details.locator(".pin-edit-actions .move-pin-btn");
        await expect(edit).toBeVisible();
        await expect(move).toBeVisible();
        const editBox = await edit.boundingBox();
        const titleBox = await details.locator(".pin-details-title").boundingBox();
        expect(editBox.y).toBeLessThan(titleBox.y + 4);
        await expect(details.getByRole("button", { name: /mark as visited/i })).toBeVisible();
      } else {
        await expect(tip).toBeVisible();
        const edit = tip.locator(".pin-edit-actions .edit-pin-btn");
        const move = tip.locator(".pin-edit-actions .move-pin-btn");
        await expect(edit).toBeVisible();
        await expect(move).toBeVisible();
        const editBox = await edit.boundingBox();
        const titleBox = await tip.locator(".tt").first().boundingBox();
        expect(editBox.y).toBeLessThan(titleBox.y + 4);
        await expect(tip.getByRole("button", { name: /mark as visited/i })).toBeVisible();
      }

      await openPinsDrawer(page);
      const card = page.locator('#list details.pin[data-pin="1"]');
      if (!(await card.evaluate((el) => el.open))) await card.locator("summary.pinhead").click();
      await expect(card.locator(".pin-edit-actions .edit-pin-btn")).toBeVisible();
      await expect(card.locator(".pin-edit-actions .move-pin-btn")).toBeVisible();
      await expect(card.getByRole("button", { name: /mark as visited/i })).toBeVisible();

      await page.evaluate(() => {
        if (window.mainLeaflet) mainLeaflet.setView([30.27, -97.74], 13, { animate: false });
      });
      await page.waitForTimeout(180);
      const zoomed = await page.evaluate(() => {
        const pin = document.querySelector('#mainLeaflet .mpin[data-key="m1"] svg.pushpin');
        const box = pin ? pin.getBoundingClientRect() : null;
        return {
          scale: Number(document.getElementById("mainLeaflet").dataset.pinScale),
          height: box ? box.height : 0,
        };
      });
      expect(zoomed.scale).toBeLessThan(0.5);
      expect(zoomed.height).toBeGreaterThan(20);
      expect(zoomed.height).toBeLessThan(40);

      await openVisited(page, viewport.width);
      await expect(page.locator("#visitedMapTitle")).toHaveText("My Visited Map");
      await expect(page.locator("#visitedMapSvg")).toBeVisible();
      await expect(page.locator("#appMenuPanel")).toBeHidden();
      const visited = await page.evaluate(() => {
        const view = document.getElementById("visitedMapView").getBoundingClientRect();
        const svg = document.getElementById("visitedMapSvg").getBoundingClientRect();
        return {
          viewH: view.height,
          svgH: svg.height,
          svgW: svg.width,
          shapes: document.querySelectorAll("#visitedMapSvg .vm-shape").length,
        };
      });
      expect(visited.viewH).toBeGreaterThan(viewport.height * 0.9);
      expect(visited.svgH).toBeGreaterThan(viewport.width <= 767 ? 220 : 280);
      expect(visited.svgW).toBeGreaterThan(viewport.width <= 767 ? 280 : 420);
      expect(visited.shapes).toBeGreaterThan(50);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }
});
