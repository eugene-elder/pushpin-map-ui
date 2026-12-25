const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const {
  mockApi,
  unlock,
  openAppMenu,
  attachConsoleGuard,
  dismissLaunchSplash,
} = require("./helpers");

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 1024, height: 768 },
  { name: "iPhone", width: 390, height: 844 },
];

const DATA = {
  pins: {
    updated_at: "2026-12-25T12:00:00Z",
    legend: [
      { color: "Green", hex: "#2e7d32", meaning: "Family" },
      { color: "Orange", hex: "#ef6c00", meaning: "Friends" },
      { color: "Pink", hex: "#e8559a", meaning: "National Park" },
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
    ],
    pins: [
      {
        number: 1,
        place: "About Test Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        bridges: {
          items: [
            { nbi_structure_id: "TX-1", lat: 31.01, lon: -99.01, clearance_in: 150, reason: "Low clearance" },
            { nbi_structure_id: "TX-2", lat: 31.02, lon: -99.02, clearance_in: 162, reason: "Weight-posted" },
          ],
        },
        access_geometry: {
          status: "clean",
          route_segments: [
            { kind: "approach", label: "From I-10 Westbound", direction: "westbound", coords: [[31.0, -99.02], [31.0, -99.0]] },
            { kind: "approach", label: "From I-10 Eastbound", direction: "eastbound", coords: [[31.0, -98.98], [31.0, -99.0]] },
          ],
        },
      },
    ],
  },
  watched: {},
};

const SHOT_DIR = "/opt/cursor/artifacts";

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await mockApi(page, DATA);
  await unlock(page, { keepDrawerClosed: true });
  return errors;
}

async function openAbout(page) {
  await openAppMenu(page);
  await page.locator("#menuHelpAbout").click();
  await expect(page.locator("#aboutModal")).toBeVisible();
}

async function assertMaximized(page, viewport) {
  const box = await page.locator("#aboutModal").boundingBox();
  expect(box).toBeTruthy();
  expect(box.width).toBeGreaterThanOrEqual(viewport.width - 24);
  expect(box.height).toBeGreaterThanOrEqual(viewport.height - 24);
}

async function assertAboutOverflow(page) {
  const overflow = await page.evaluate(() => {
    const modal = document.getElementById("aboutModal");
    const body = modal.querySelector(".about-body");
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      modal: modal.scrollWidth - modal.clientWidth,
      body: body.scrollWidth - body.clientWidth,
    };
  });
  expect(overflow.page, JSON.stringify(overflow)).toBeLessThanOrEqual(1);
  expect(overflow.modal, JSON.stringify(overflow)).toBeLessThanOrEqual(1);
  expect(overflow.body, JSON.stringify(overflow)).toBeLessThanOrEqual(1);
}

test("splash manifest lists the three bundled HDT photos", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "splash", "splash-manifest.json"), "utf8"));
  expect(raw.images).toHaveLength(3);
  for (const img of raw.images) {
    expect(img.id).toBeTruthy();
    expect(img.title).toBeTruthy();
    expect(img.src).toMatch(/^splash\/.+\.jpg$/);
    expect(img.alt).toBeTruthy();
    expect(fs.existsSync(path.join(__dirname, "..", img.src))).toBeTruthy();
  }
});

for (const viewport of VIEWPORTS) {
  test.describe(`HDT Pin Map v2026.12.25.10 ${viewport.name}`, () => {
    test("hamburger houses Help / About, Settings, Reload, and Log out", async ({ page }) => {
      const errors = await boot(page, viewport);
      await expect(page.locator("#appMenuBtn")).toBeVisible();
      await expect(page.locator("#reload")).toHaveCount(1);
      await expect(page.locator("#lock")).toHaveCount(1);
      await expect(page.locator("#reload")).toBeHidden();
      await openAppMenu(page);
      await expect(page.locator("#menuHelpAbout")).toBeVisible();
      await expect(page.locator("#menuSettings")).toBeVisible();
      await expect(page.locator("#reload")).toBeVisible();
      await expect(page.locator("#lock")).toBeVisible();
      await expect(page.locator("#lock")).toHaveText("Log out");
      await page.keyboard.press("Escape");
      await expect(page.locator("#appMenuPanel")).toBeHidden();
      await openAppMenu(page);
      await page.locator("#app").click({ position: { x: 20, y: 80 } });
      await expect(page.locator("#appMenuPanel")).toBeHidden();
      await openAppMenu(page);
      await page.locator("#menuSettings").click();
      await expect(page.locator("#settingsDrawer.open")).toBeVisible();
      await page.locator("#setClose").click();
      await openAppMenu(page);
      await page.locator("#menuHelpAbout").click();
      await expect(page.locator("#aboutModal")).toBeVisible();
      await page.locator("#aboutClose").click();
      await expect(page.locator("#aboutModal")).toBeHidden();
      expect(errors, errors.join("\n")).toEqual([]);
    });

    test("Option C About matches live data, tabs, watermark, and dismiss paths", async ({ page }) => {
      const errors = await boot(page, viewport);
      await openAbout(page);
      await assertMaximized(page, viewport);
      const heroSrc = await page.locator("#aboutHeroImg").getAttribute("src");
      expect(heroSrc).toMatch(/splash\/hdt-(southwest-sunset|rocky-mountain-highway|lakeside-campground-dawn)\.jpg/);
      await expect(page.locator("#aboutVersion")).toHaveText("v2026.12.25.10");
      await expect(page.locator("#aboutPinCount")).toHaveText("1");
      await expect(page.locator("#aboutBridgeCount")).toHaveText("2");
      await expect(page.locator("#aboutRouteCount")).toHaveText("2");
      await expect(page.locator("#aboutHero")).toContainText("Built for 70+ ft Big-Rig RVs");
      await expect(page.locator("#aboutSourceRows .hrow")).toHaveCount(6);
      await expect(page.locator("#aboutSourceRows")).toContainText("Esri / ArcGIS");
      await expect(page.locator("#aboutSourceRows")).toContainText("YouTube HDT Creators");
      await page.locator("#aboutTabTech").click();
      await expect(page.locator("#aboutTechRows .hrow")).toHaveCount(6);
      await expect(page.locator("#aboutTechRows")).toContainText("Leaflet");
      await expect(page.locator("#aboutTechRows")).toContainText("Python Swept-Path");
      await expect(page.locator("#aboutModal")).not.toContainText("Grok Bot");
      await page.locator("#aboutTabHelp").click();
      await expect(page.locator("#aboutHelpLegendList .about-lgitem")).toHaveCount(11);
      await expect(page.locator("#aboutHelpLegendList")).toContainText("Bridge Hazards");
      await expect(page.locator("#aboutHelpLegendList")).toContainText("Military Family Camp");
      await expect(page.locator(".about-rail")).toHaveCount(0);
      await expect(page.locator(".about-wm-rail")).toBeHidden();
      await expect(page.locator(".about-wm-main")).toBeVisible();
      const opacities = await page.evaluate(() => ({
        main: Number(getComputedStyle(document.querySelector(".about-wm-main")).opacity),
      }));
      if (viewport.width > 720) {
        expect(opacities.main).toBeGreaterThanOrEqual(0.18);
        expect(opacities.main).toBeLessThanOrEqual(0.22);
      }
      await expect(page.locator("#aboutTitle")).toBeVisible();
      await expect(page.locator(".about-hero-copy h2")).toBeVisible();
      await assertAboutOverflow(page);

      fs.mkdirSync(SHOT_DIR, { recursive: true });
      await page.locator("#aboutTabSources").click();
      await page.locator(".about-body").evaluate((el) => { el.scrollTop = 0; });
      await page.locator(".about-main").evaluate((el) => { el.scrollTop = 0; });
      await page.screenshot({ path: path.join(SHOT_DIR, `about-${viewport.name}.png`), fullPage: false });
      const scrollAboutSection = async (selector) => {
        await page.locator(selector).evaluate((el) => {
          const phone = window.matchMedia("(max-width: 720px)").matches;
          const scroller = phone
            ? document.querySelector("#aboutModal .about-body")
            : document.querySelector("#aboutModal .about-main");
          if (!scroller) {
            el.scrollIntoView({ block: "start" });
            return;
          }
          const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8;
          scroller.scrollTop = Math.max(0, top);
        });
      };
      await scrollAboutSection("#aboutPrivacy");
      await expect(page.locator("#aboutPrivacyTitle")).toBeVisible();
      await expect(page.locator("#aboutPrivacyTitle")).toBeInViewport();
      await expect(page.locator("#aboutPrivacyTitle")).toHaveText("Privacy, PIN Security & Your Personal Pins");
      await expect(page.locator("#aboutPrivacy")).toContainText("Your PIN is one-way hashed on the server — neither the administrator nor the server can ever read or recover your PIN.");
      await expect(page.locator("#aboutPrivacy")).toContainText("Your first name, last name, and email are stored only for invite access and account management (no ads, no tracking, never shared or sold).");
      await expect(page.locator("#aboutPrivacy")).toContainText("Personal — Only visible to you");
      await expect(page.locator("#aboutPrivacy")).toContainText("never visible to other drivers");
      await expect(page.locator("#aboutPrivacy")).toContainText("cannot be submitted to the shared community map");
      if (viewport.name === "desktop" || viewport.name === "iPhone") {
        await page.screenshot({ path: path.join(SHOT_DIR, `about-privacy-${viewport.name}.png`), fullPage: false });
      }
      await scrollAboutSection("#aboutDisclaimer");
      await expect(page.locator("#aboutDisclaimerTitle")).toBeVisible();
      await expect(page.locator("#aboutDisclaimerTitle")).toBeInViewport();
      await expect(page.locator("#aboutDisclaimerTitle")).toHaveText("Safety, Navigation & Liability Disclaimer (Use at Your Own Risk)");
      await expect(page.locator("#aboutDisclaimer")).toContainText('HDT Pin Map is a free, HDT RV community-maintained informational planning aid provided "as is" with no warranties of any kind, express or implied.');
      await expect(page.locator("#aboutDisclaimer")).toContainText("Whenever possible, please have a passenger or navigator operate HDT Pin Map while the rig is moving.");
      await assertDisclaimerCopy(page, "#aboutDisclaimer");
      await assertDisclaimerLinks(page, "#aboutDisclaimer");
      await expect(page.locator("#aboutDisclaimer")).toContainText("are not liable for any personal injury, death, property damage, vehicle or rig damage, towing costs, fines, or other losses");
      if (viewport.name === "desktop" || viewport.name === "iPhone") {
        await page.screenshot({ path: path.join(SHOT_DIR, `about-disclaimer-${viewport.name}.png`), fullPage: false });
      }

      if (viewport.width > 720) {
        const before = await page.locator("#aboutModal").evaluate((el) => el.getBoundingClientRect().height);
        await page.locator("#aboutModal").evaluate((el) => { el.style.height = "640px"; });
        const after = await page.locator("#aboutModal").evaluate((el) => el.getBoundingClientRect().height);
        expect(after).toBeLessThan(before - 20);
        const resize = await page.locator("#aboutModal").evaluate((el) => getComputedStyle(el).resize);
        expect(resize).toBe("vertical");
      } else {
        const stacked = await page.evaluate(() => getComputedStyle(document.querySelector(".about-body")).flexDirection);
        expect(stacked).toBe("column");
      }

      await page.locator("#aboutClose").click();
      await expect(page.locator("#aboutModal")).toBeHidden();

      await openAbout(page);
      await page.keyboard.press("Escape");
      await expect(page.locator("#aboutModal")).toBeHidden();

      await openAbout(page);
      await page.locator("#aboutBackdrop").click({ position: { x: 4, y: 4 }, force: true });
      await expect(page.locator("#aboutModal")).toBeHidden();
      expect(errors, errors.join("\n")).toEqual([]);
    });

    test("opening About twice picks a different splash image", async ({ page }) => {
      const errors = await boot(page, viewport);
      await openAbout(page);
      const first = await page.locator("#aboutModal").getAttribute("data-splash-id");
      await page.locator("#aboutClose").click();
      await openAbout(page);
      const second = await page.locator("#aboutModal").getAttribute("data-splash-id");
      expect(first).toBeTruthy();
      expect(second).toBeTruthy();
      expect(second).not.toBe(first);
      const stored = await page.evaluate(() => localStorage.getItem("pinmapLastSplashId"));
      expect(stored).toBe(second);
      expect(errors, errors.join("\n")).toEqual([]);
    });
  });
}

const DISCLAIMER_TITLE = "Safety, Navigation & Liability Disclaimer (Use at Your Own Risk)";
const DISCLAIMER_P1 = 'HDT Pin Map is a free, HDT RV community-maintained informational planning aid provided "as is" with no warranties of any kind, express or implied. Road conditions, bridge clearances, weight postings, construction, weather, park layouts, tree overhang, and property rules change without notice, and third-party public datasets (including FHWA, FRA, Esri, OpenStreetMap, USACE, and user/video reports) may be incomplete, delayed, or inaccurate. Links to third-party sources are provided for identification only and do not imply endorsement or guarantee accuracy.';
const DISCLAIMER_P2 = "You are solely responsible for the safe operation of your vehicle and trailer at all times. Never rely on HDT Pin Map as a substitute for official highway signage, dedicated RV or big-rig GPS routing, local laws, physical inspection of entrances and clearances, or your own judgment as the driver. Whenever possible, please have a passenger or navigator operate HDT Pin Map while the rig is moving. While the tablet layout is designed for quick glances and simple one-tap controls in line with voluntary NHTSA driver-distraction guidelines, always follow applicable state hands-free laws and pull safely off the road before searching, typing, or reading detailed park notes.";
const DISCLAIMER_P3 = "By using HDT Pin Map, you assume all risks of travel, routing, parking, and maneuvering, and agree that the creator, contributors, and maintainers are not liable for any personal injury, death, property damage, vehicle or rig damage, towing costs, fines, or other losses arising from your use of or reliance on this application or its data.";
const DISCLAIMER_LINKS = [
  { name: "FHWA", href: "https://highways.dot.gov/about/about-fhwa" },
  { name: "FRA", href: "https://railroads.dot.gov/about-fra/about-fra" },
  { name: "Esri", href: "https://www.esri.com/en-us/about/about-esri/overview" },
  { name: "OpenStreetMap", href: "https://osmfoundation.org/" },
  { name: "USACE", href: "https://www.usace.army.mil/About/" },
];

async function assertDisclaimerCopy(page, root) {
  await expect(page.locator(root)).toContainText(DISCLAIMER_TITLE);
  await expect(page.locator(root)).toContainText(DISCLAIMER_P1);
  await expect(page.locator(root)).toContainText(DISCLAIMER_P2);
  await expect(page.locator(root)).toContainText(DISCLAIMER_P3);
}

async function assertDisclaimerLinks(page, root) {
  for (const link of DISCLAIMER_LINKS) {
    const loc = page.locator(`${root} a`, { hasText: new RegExp("^" + link.name + "$") });
    await expect(loc).toHaveCount(1);
    await expect(loc).toBeVisible();
    await expect(loc).toHaveAttribute("href", link.href);
    await expect(loc).toHaveAttribute("target", "_blank");
    await expect(loc).toHaveAttribute("rel", "noopener noreferrer");
  }
}

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "iPhone", width: 390, height: 844 },
]) {
  test(`first-run disclaimer gate is required on ${viewport.name}`, async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockApi(page, DATA);
    await page.goto("/app.html");
    await expect(page.locator("#disclaimerGate")).toBeVisible();
    await assertDisclaimerCopy(page, "#disclaimerGate");
    await assertDisclaimerLinks(page, "#disclaimerGate");
    const hero = await page.locator("#disclaimerHeroImg").getAttribute("src");
    expect(hero).toMatch(/splash\/hdt-/);
    await expect(page.locator("#disclaimerAgree")).toBeDisabled();
    await page.locator("#disclaimerGate").click({ position: { x: 4, y: 4 }, force: true });
    await page.keyboard.press("Escape");
    await expect(page.locator("#disclaimerGate")).toBeVisible();
    await expect(page.locator("#lockBox")).toBeVisible();
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOT_DIR, `disclaimer-gate-${viewport.name}.png`), fullPage: false });
    await page.locator("#disclaimerCheck").check();
    await expect(page.locator("#disclaimerAgree")).toBeEnabled();
    await page.locator("#disclaimerAgree").click();
    await expect(page.locator("#disclaimerGate")).toBeHidden();
    const stored = await page.evaluate(() => localStorage.getItem("pinmapDisclaimerVersion"));
    expect(stored).toBe("2026-12-25.2");
    await page.reload();
    await expect(page.locator("#disclaimerGate")).toBeHidden();
    await page.evaluate(() => localStorage.removeItem("pinmapDisclaimerVersion"));
    await page.reload();
    await expect(page.locator("#disclaimerGate")).toBeVisible();
    await page.locator("#disclaimerCheck").check();
    await page.locator("#disclaimerAgree").click();
    await page.evaluate(() => localStorage.setItem("pinmapDisclaimerVersion", "2026-01-01"));
    await page.reload();
    await expect(page.locator("#disclaimerGate")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
}

test("launch splash uses a manifest photo and dismisses on tap", async ({ page }) => {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page, DATA);
  await page.goto("/app.html");
  await dismissLaunchSplash(page);
  await page.reload();
  await expect(page.locator("#launchSplash")).toBeVisible();
  const bg = await page.locator("#launchSplash").evaluate((el) => el.style.backgroundImage);
  expect(bg).toMatch(/splash\/hdt-/);
  await dismissLaunchSplash(page);
  await expect(page.locator("#launchSplash")).toBeHidden();
  await expect(page.locator("#lockBox")).toHaveClass(/has-splash/);
  expect(errors, errors.join("\n")).toEqual([]);
});
