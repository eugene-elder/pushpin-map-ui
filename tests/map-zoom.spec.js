const { test, expect } = require("@playwright/test");
const { mockApi, unlock, attachConsoleGuard, useOutlineMap, revealMapPin } = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-24T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Local Zoom Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        bridges: {
          status: "flagged",
          items: [{
            lat: 31.048,
            lon: -99.042,
            severity: "caution",
            direction: "South",
            distance_mi: 1.42,
            road_name: "AXTELL ANCENY RD",
            reason: "weight-posted (26t operating)",
            clearance_in: 1188.2,
            operating_tons: 26.0,
            nbi_structure_id: "MT:L16494000+05001",
          }],
        },
      },
    ],
  },
  watched: {},
};

async function boot(page) {
  const errors = attachConsoleGuard(page);
  await mockApi(page, DATA);
  await unlock(page);
  await useOutlineMap(page);
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.25.11");
  return errors;
}

async function mapState(page) {
  return page.evaluate(() => {
    const pin = document.querySelector('.mpin[data-key="m1"] path.head');
    const hazard = document.querySelector("#bridgeLayer .bridge-hazard polygon.head");
    const state = document.querySelector("#usmap .m-state");
    const pinBox = pin ? pin.getBoundingClientRect() : null;
    const hazardBox = hazard ? hazard.getBoundingClientRect() : null;
    return {
      zoom: mapZoom(),
      viewW: mapView.w,
      zoomInDisabled: document.getElementById("zoomIn").disabled,
      pinPx: pinBox ? pinBox.width : 0,
      hazardPx: hazardBox ? hazardBox.width : 0,
      strokeEffect: state ? getComputedStyle(state).vectorEffect : "",
      labelPx: (() => {
        const lab = document.querySelector("#usmap .m-slab");
        return lab ? lab.getBoundingClientRect().height : 0;
      })(),
    };
  });
}

async function zoomToPark(page, zoom) {
  await page.evaluate((zoom) => {
    const w = PROJ.W / zoom;
    const h = w * PROJ.H / PROJ.W;
    const [x, y] = project(31.0, -99.0);
    setView({ x: x - w / 2, y: y - h / 2, w });
  }, zoom);
}

test.describe("Main US map zoom ceiling", () => {
  test("zoomIn, wheel, double-click, and pinch all reach 64x and stop there", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#zoomOut")).toBeDisabled();
    await expect(page.locator("#zoomIn")).toBeEnabled();

    await zoomToPark(page, 8);
    let state = await mapState(page);
    expect(state.zoom).toBeGreaterThan(7.9);
    expect(state.zoomInDisabled).toBe(false);

    for (let i = 0; i < 12; i++) {
      if (await page.locator("#zoomIn").isDisabled()) break;
      await page.locator("#zoomIn").click();
    }
    state = await mapState(page);
    expect(state.zoom).toBeGreaterThan(63.5);
    expect(state.zoom).toBeLessThanOrEqual(64.01);
    expect(state.viewW).toBeCloseTo(1000 / 64, 5);
    await expect(page.locator("#zoomIn")).toBeDisabled();

    await page.locator("#zoomReset").click();
    await expect(page.locator("#zoomIn")).toBeEnabled();

    const map = page.locator("#usmap");
    await map.hover();
    for (let i = 0; i < 40; i++) {
      await page.mouse.wheel(0, -240);
    }
    state = await mapState(page);
    expect(state.zoom).toBeGreaterThan(63.5);
    await expect(page.locator("#zoomIn")).toBeDisabled();

    await page.locator("#zoomReset").click();
    const box = await map.boundingBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    for (let i = 0; i < 12; i++) {
      await page.mouse.dblclick(cx, cy);
    }
    state = await mapState(page);
    expect(state.zoom).toBeGreaterThan(63.5);
    await expect(page.locator("#zoomIn")).toBeDisabled();

    await page.locator("#zoomReset").click();
    for (let i = 0; i < 8; i++) {
      await page.evaluate(({ cx, cy, step }) => {
        const svg = document.getElementById("usmap");
        const fire = (type, id, x, y) => {
          svg.dispatchEvent(new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: id,
            pointerType: "touch",
            isPrimary: id === 1,
            clientX: x,
            clientY: y,
            buttons: type === "pointerup" ? 0 : 1,
          }));
        };
        fire("pointerdown", 1, cx - 24, cy);
        fire("pointerdown", 2, cx + 24, cy);
        fire("pointermove", 1, cx - 96, cy);
        fire("pointermove", 2, cx + 96, cy);
        fire("pointerup", 1, cx - 96, cy);
        fire("pointerup", 2, cx + 96, cy);
      }, { cx, cy, step: i });
    }
    state = await mapState(page);
    expect(state.zoom).toBeGreaterThan(63.5);
    await expect(page.locator("#zoomIn")).toBeDisabled();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pins and hazard markers stay clickable at 64x and state strokes stay thin", async ({ page }) => {
    const errors = await boot(page);
    await zoomToPark(page, 8);
    const at8 = await mapState(page);
    expect(at8.pinPx).toBeGreaterThan(8);
    expect(at8.pinPx).toBeLessThan(22);

    await page.locator("#showBridges").click();
    await zoomToPark(page, 64);
    const at64 = await mapState(page);
    expect(at64.zoom).toBeGreaterThan(63.5);
    expect(at64.pinPx).toBeGreaterThan(16);
    expect(at64.pinPx).toBeLessThan(28);
    expect(at64.pinPx).toBeGreaterThan(at8.pinPx);
    expect(at64.hazardPx).toBeGreaterThan(14);
    expect(at64.hazardPx).toBeLessThan(36);
    expect(at64.strokeEffect).toBe("non-scaling-stroke");
    expect(at64.labelPx).toBeGreaterThan(8);
    expect(at64.labelPx).toBeLessThan(24);

    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.evaluate(() => {
      const w = PROJ.W / 64;
      const h = w * PROJ.H / PROJ.W;
      const [x, y] = project(31.048, -99.042);
      setView({ x: x - w / 2, y: y - h / 2, w });
    });
    await page.locator('#bridgeLayer .bridge-hazard[data-nbi="MT:L16494000+05001"]').click();
    await expect(page.locator("#bridgeHazardPop")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
