const { test, expect } = require("@playwright/test");
const crypto = require("node:crypto");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  detailsRoot,
  openPinsDrawer,
  revealMapPin,
} = require("./helpers");

const HORN_SHA = "7e84ef24d7f55b14b405cbaa4828a1a7e912dbac4cc4ab83e58f8f0c0f61e66e";

const DATA = {
  pins: {
    updated_at: "2026-12-24T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 32,
        place: "Trackside Stop",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        train_noise: true,
        train_noise_note: "Horns at the Oak Street crossing, noted by Big Truck Big Travels on YouTube. PR #64.",
        recommended_approach: [
          [30.990, -99.040],
          [30.992, -99.034],
          [30.994, -99.028],
          [30.996, -99.022],
          [30.997, -99.016],
          [30.998, -99.010],
          [30.999, -99.005],
          [31.000, -99.000],
        ],
        bridges: {
          status: "flagged",
          items: [{
            lat: 31.012,
            lon: -99.018,
            severity: "caution",
            direction: "East",
            distance_mi: 1.1,
            road_name: "TRACKSIDE RD",
            reason: "weight-posted (30t operating)",
            clearance_in: 180,
            operating_tons: 30,
            nbi_structure_id: "TX:TRACKSIDE001",
          }],
        },
      },
      {
        number: 33,
        place: "Second Trackside Stop",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.08,
        lon: -98.92,
        is_rv_park: true,
        train_noise: true,
        train_noise_note: "",
      },
      {
        number: 2,
        place: "Quiet Dock Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.2,
        lon: -98.8,
        is_rv_park: true,
        bridges: {
          status: "flagged",
          items: [{
            lat: 31.048,
            lon: -99.042,
            severity: "warning",
            direction: "South",
            distance_mi: 1.4,
            road_name: "US-190 FRONTAGE",
            reason: "low clearance 12'6\"; weight-posted (26t operating)",
            clearance_in: 150,
            operating_tons: 26,
            nbi_structure_id: "TX:LOWCLR1605001",
          }],
        },
        min_clearance_in: 150,
      },
    ],
  },
  watched: {},
};

async function boot(page, opts) {
  const errors = attachConsoleGuard(page);
  await page.addInitScript(() => {
    window.__trainHornSrcs = [];
    window.__trainHornPlays = 0;
    const Orig = window.Audio;
    window.Audio = function (src) {
      window.__trainHornSrcs.push(String(src || ""));
      const audio = new Orig(src);
      const play = audio.play.bind(audio);
      audio.play = function () {
        window.__trainHornPlays += 1;
        return play();
      };
      return audio;
    };
    window.Audio.prototype = Orig.prototype;
  });
  await mockApi(page, DATA, null, opts);
  await unlock(page, opts);
  return errors;
}

async function dismissExplainer(page) {
  const modal = page.locator("#trainHornExplainer");
  if (await modal.isVisible()) await page.locator("#trainHornExplainerOk").click();
  await expect(modal).toBeHidden();
}

test.describe("HDT Pin Map v2027.01.01.14", () => {
  test("train-horn.mp3 loads with the chosen SHA-256 and old WAV synth is gone", async ({ page, request }) => {
    const errors = await boot(page);
    await expect(page.locator("#uiVer")).toHaveText("v2027.01.01.14");
    const res = await request.get("/assets/train-horn.mp3");
    expect(res.status()).toBe(200);
    const body = await res.body();
    expect(body.length).toBe(18851);
    expect(crypto.createHash("sha256").update(body).digest("hex")).toBe(HORN_SHA);
    const html = await page.content();
    expect(html).toContain("assets/train-horn.mp3");
    expect(html).not.toContain("trainHornWavUri");
    expect(html).not.toContain("data:audio/wav");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pin-open alert and Train Noise pill both play train-horn.mp3", async ({ page }) => {
    const errors = await boot(page);
    await revealMapPin(page, "m32");
    await page.locator('#mainLeaflet .mpin[data-key="m32"]').dispatchEvent("click");
    await expect(page.locator("#trainHornExplainer")).toBeVisible();
    const afterOpen = await page.evaluate(() => ({ srcs: window.__trainHornSrcs, plays: window.__trainHornPlays }));
    expect(afterOpen.srcs.some((src) => src.includes("assets/train-horn.mp3"))).toBe(true);
    expect(afterOpen.plays).toBeGreaterThan(0);
    await dismissExplainer(page);

    const panel = detailsRoot(page);
    await expect(panel.locator(".badge.b-train")).toHaveText("Train Noise");
    const playsBefore = await page.evaluate(() => window.__trainHornPlays);
    await panel.locator(".badge.b-train").click();
    const afterPill = await page.evaluate(() => ({ srcs: window.__trainHornSrcs, plays: window.__trainHornPlays }));
    expect(afterPill.plays).toBeGreaterThan(playsBefore);
    expect(afterPill.srcs.every((src) => src.includes("assets/train-horn.mp3"))).toBe(true);

    await openPinsDrawer(page);
    await page.locator('#list details.pin[data-pin="32"] summary .badge.b-train').dispatchEvent("click");
    const afterList = await page.evaluate(() => window.__trainHornPlays);
    expect(afterList).toBeGreaterThan(afterPill.plays);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("train-horn explainer is factual, can mute alerts, and can be reset from Settings", async ({ page }) => {
    const errors = await boot(page);
    await revealMapPin(page, "m32");
    await page.locator('#mainLeaflet .mpin[data-key="m32"]').dispatchEvent("click");
    const modal = page.locator("#trainHornExplainer");
    await expect(modal).toBeVisible();
    await expect(modal.locator("#trainHornExplainerTitle")).toHaveText("Why did you hear a train horn?");
    await expect(modal).toContainText("nearby railroad tracks");
    await expect(modal).toContainText("Horns at the Oak Street crossing");
    await expect(modal).toContainText("Settings");
    await expect(modal).not.toContainText("YouTube");
    await expect(modal).not.toContainText("Big Truck Big Travels");
    await expect(modal).not.toContainText("PR #64");
    await expect(page.locator("#trainHornPlayAlert")).toBeChecked();
    await expect(page.locator("#trainHornHideExplainer")).not.toBeChecked();

    await page.locator("#trainHornPlayAlert").uncheck();
    const storedMute = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapSettings") || "{}"));
    expect(storedMute.trainHornAlert).toBe(false);
    await page.locator("#trainHornExplainerOk").click();
    await expect(modal).toBeHidden();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();

    const playsMuted = await page.evaluate(() => window.__trainHornPlays);
    await revealMapPin(page, "m33");
    await page.locator('#mainLeaflet .mpin[data-key="m33"]').dispatchEvent("click");
    await expect(page.locator("#trainHornExplainer")).toBeHidden();
    expect(await page.evaluate(() => window.__trainHornPlays)).toBe(playsMuted);

    await openSettings(page);
    await expect(page.locator("#setTrainHornAlert")).not.toBeChecked();
    await page.locator("#setTrainHornAlert").check();
    await page.locator("#setClose").click();
    await page.locator("#pinDetailsClose").click();
    await revealMapPin(page, "m33");
    await page.locator('#mainLeaflet .mpin[data-key="m33"]').dispatchEvent("click");
    await expect(page.locator("#trainHornExplainer")).toBeVisible();
    await expect(page.locator("#trainHornExplainer")).toContainText("Active railroad tracks run nearby; drivers report frequent train noise.");
    await page.locator("#trainHornHideExplainer").check();
    await page.keyboard.press("Escape");
    await expect(page.locator("#trainHornExplainer")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();

    await page.locator("#pinDetailsClose").click();
    await revealMapPin(page, "m32");
    await page.locator('#mainLeaflet .mpin[data-key="m32"]').dispatchEvent("click");
    await expect(page.locator("#trainHornExplainer")).toBeHidden();
    await expect(page.locator("#mainLeaflet")).toBeVisible();

    await openSettings(page);
    await page.locator("#setTrainHornExplainerReset").click();
    await page.locator("#setClose").click();
    await page.locator("#pinDetailsClose").click();
    await revealMapPin(page, "m32");
    await page.locator('#mainLeaflet .mpin[data-key="m32"]').dispatchEvent("click");
    await expect(page.locator("#trainHornExplainer")).toBeVisible();
    // The backdrop lets clicks through to the map (v2027.01.01.14+); an outside click still closes the explainer.
    await page.mouse.click(8, 8);
    await expect(page.locator("#trainHornExplainer")).toBeHidden();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Warnings (N) expands every warning card on a single click", async ({ page }) => {
    const errors = await boot(page);
    await openSettings(page);
    await page.locator("#setRigGcw").fill("75000");
    await page.locator("#setRigGcw").blur();
    await page.locator("#setClose").click();
    await revealMapPin(page, "m2");
    await page.locator('#mainLeaflet .mpin[data-key="m2"]').dispatchEvent("click");
    const panel = page.locator("#pinDetailsPanel");
    await expect(panel).toBeVisible();
    const toggle = panel.locator(".pin-warn-toggle");
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(panel.locator(".pin-warn-chevron")).toHaveText("▸");
    await expect(toggle).toContainText(/Warnings \(\d+\)/);
    await expect(panel.locator(".pin-warn-expand")).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(panel.locator(".pin-warn-chevron")).toHaveText("▾");
    const count = Number(await panel.locator(".pin-warn-count").textContent());
    expect(count).toBeGreaterThan(0);
    await expect(panel.locator(".pin-warn-expand")).toHaveCount(count);
    await expect(panel.locator(".pin-warn-expand").first()).toBeVisible();
    await expect(panel.locator(".pin-warn-expands")).toContainText("Weight Limit");
    await expect(panel.locator(".pin-warn-expands .warn-detail").first()).toBeVisible();
    await expect(panel.locator(".pin-warn-expands .rig-cat-pill").first()).toBeVisible();
    await expect(panel.locator(".pin-warn-expand .warn-head").first()).toBeVisible();
    await expect(panel.locator(".pin-warn-expand .warn-ok").first()).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("approach arrows hide below zoom 13, stay spaced, and point along travel", async ({ page }) => {
    const errors = await boot(page);
    await page.addInitScript(() => {});
    await revealMapPin(page, "m32");
    await page.locator('#mainLeaflet .mpin[data-key="m32"]').dispatchEvent("click");
    await dismissExplainer(page);
    await expect(page.locator("#mainLeaflet .approach-line")).toHaveCount(1);

    await page.evaluate(() => mainLeaflet.setView([31.0, -99.0], 12));
    await expect(page.locator("#mainLeaflet .approach-arrow")).toHaveCount(0);

    await page.evaluate(() => mainLeaflet.setView([31.0, -99.0], 14));
    await expect.poll(() => page.locator("#mainLeaflet .approach-arrow").count()).toBeGreaterThanOrEqual(2);
    const zoomed = await page.evaluate(() => {
      const arrows = [...document.querySelectorAll("#mainLeaflet .approach-arrow span")];
      return {
        zoom: mainLeaflet.getZoom(),
        count: arrows.length,
        angles: arrows.map((n) => {
          const m = /rotate\(([-\d.]+)deg\)/.exec(n.getAttribute("style") || "");
          return m ? Number(m[1]) : null;
        }),
      };
    });
    expect(zoomed.zoom).toBeGreaterThanOrEqual(13);
    expect(zoomed.count).toBeGreaterThanOrEqual(2);
    expect(zoomed.count).toBeLessThanOrEqual(3);
    for (const ang of zoomed.angles) {
      expect(ang).not.toBeNull();
      expect(Math.abs(ang)).toBeLessThan(35);
    }

    await page.evaluate(() => mainLeaflet.setView([31.0, -99.0], 8));
    await expect(page.locator("#mainLeaflet .approach-arrow")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("bridge hazard triangles stay hidden on the far US overview until zoom 10", async ({ page }) => {
    const errors = await boot(page);
    await expect(page.locator("#mainLeaflet")).toHaveAttribute("data-zoom", "4");
    await expect.poll(async () => page.evaluate(() => mainBridgeHazardState().drawnCount)).toBe(0);
    await revealMapPin(page, "m32");
    await page.locator('#mainLeaflet .mpin[data-key="m32"]').dispatchEvent("click");
    await dismissExplainer(page);
    await expect.poll(async () => page.evaluate(() => mainBridgeHazardState().drawnCount)).toBe(0);

    await page.evaluate(() => mainLeaflet.setView([31.0, -99.0], 10));
    await expect.poll(async () => page.evaluate(() => mainBridgeHazardState().nbis.includes("TX:TRACKSIDE001"))).toBe(true);
    expect(await page.evaluate(() => mainBridgeHazardState().drawnCount)).toBeGreaterThan(0);
    await expect(page.locator("#mainLeaflet .bridge-hazard-icon")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
