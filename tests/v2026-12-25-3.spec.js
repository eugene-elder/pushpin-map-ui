const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const {
  mockApi,
  unlock,
  openAppMenu,
  attachConsoleGuard,
} = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-25T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Disclaimer Test Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

const DISCLAIMER_P1 =
  'Pin Map is a free, HDT RV community-maintained informational planning aid provided "as is" with no warranties of any kind, express or implied. Road conditions, bridge clearances, weight postings, construction, weather, park layouts, tree overhang, and property rules change without notice, and third-party public datasets (including FHWA, FRA, Esri, OpenStreetMap, USACE, and user/video reports) may be incomplete, delayed, or inaccurate. Links to third-party sources are provided for identification only and do not imply endorsement or guarantee accuracy.';
const DISCLAIMER_P2 =
  "You are solely responsible for the safe operation of your vehicle and trailer at all times. Never rely on Pin Map as a substitute for official highway signage, dedicated RV or big-rig GPS routing, local laws, physical inspection of entrances and clearances, or your own judgment as the driver. Whenever possible, please have a passenger or navigator operate Pin Map while the rig is moving. While the tablet layout is designed for quick glances and simple one-tap controls in line with voluntary NHTSA driver-distraction guidelines, always follow applicable state hands-free laws and pull safely off the road before searching, typing, or reading detailed park notes.";
const DISCLAIMER_P3 =
  "By using Pin Map, you assume all risks of travel, routing, parking, and maneuvering, and agree that the creator, contributors, and maintainers are not liable for any personal injury, death, property damage, vehicle or rig damage, towing costs, fines, or other losses arising from your use of or reliance on this application or its data.";
const DISCLAIMER_LINKS = [
  { name: "FHWA", href: "https://www.fhwa.dot.gov/about/" },
  { name: "FRA", href: "https://railroads.dot.gov/about-fra/about-fra" },
  { name: "Esri", href: "https://www.esri.com/en-us/about/about-esri/overview" },
  { name: "OpenStreetMap", href: "https://www.openstreetmap.org/about" },
  { name: "USACE", href: "https://www.usace.army.mil/About/" },
];

async function assertDisclaimerSurface(page, root) {
  await expect(page.locator(root)).toContainText(DISCLAIMER_P1);
  await expect(page.locator(root)).toContainText(DISCLAIMER_P2);
  await expect(page.locator(root)).toContainText(DISCLAIMER_P3);
  await expect(page.locator(root)).not.toContainText("commercial truck routing");
  await expect(page.locator(root)).not.toContainText("Do not interact with this app while driving.");
  for (const link of DISCLAIMER_LINKS) {
    const loc = page.locator(`${root} a`, { hasText: new RegExp("^" + link.name + "$") });
    await expect(loc).toHaveCount(1);
    await expect(loc).toBeVisible();
    await expect(loc).toHaveAttribute("href", link.href);
    await expect(loc).toHaveAttribute("target", "_blank");
    await expect(loc).toHaveAttribute("rel", "noopener noreferrer");
    const color = await loc.evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe("rgb(11, 61, 145)");
  }
}

test("HTML shells keep disclaimer copy, official links, and versions in sync", async () => {
  const app = fs.readFileSync(path.join(__dirname, "..", "app.html"), "utf8");
  const index = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  expect(app).toBe(index);
  expect(app).toContain('const UI_VERSION = "v2026.12.25.3"');
  expect(app).toContain('const DISCLAIMER_VERSION = "2026-12-25.2"');
  expect(app.split("HDT RV community-maintained informational planning aid").length - 1).toBe(2);
  expect(app.split("dedicated RV or big-rig GPS routing").length - 1).toBe(2);
  expect(app.split("Whenever possible, please have a passenger or navigator operate Pin Map while the rig is moving.").length - 1).toBe(2);
  expect(app.split("Links to third-party sources are provided for identification only and do not imply endorsement or guarantee accuracy.").length - 1).toBe(2);
  for (const link of DISCLAIMER_LINKS) {
    const snippet = `href="${link.href}" target="_blank" rel="noopener noreferrer">${link.name}</a>`;
    expect(app.split(snippet).length - 1).toBe(2);
  }
});

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "iPhone", width: 390, height: 844 },
]) {
  test(`disclaimer edits appear on the first-run gate and Help / About on ${viewport.name}`, async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockApi(page, DATA);
    await page.goto("/app.html");
    await expect(page.locator("#disclaimerGate")).toBeVisible();
    await assertDisclaimerSurface(page, "#disclaimerGate");

    await page.locator("#disclaimerCheck").check();
    await page.locator("#disclaimerAgree").click();
    await expect(page.locator("#disclaimerGate")).toBeHidden();
    const stored = await page.evaluate(() => localStorage.getItem("pinmapDisclaimerVersion"));
    expect(stored).toBe("2026-12-25.2");

    await unlock(page, { keepDrawerClosed: true });
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.25.3");
    await openAppMenu(page);
    await page.locator("#menuHelpAbout").click();
    await expect(page.locator("#aboutModal")).toBeVisible();
    await page.locator("#aboutDisclaimer").scrollIntoViewIfNeeded();
    await assertDisclaimerSurface(page, "#aboutDisclaimer");
    await expect(page.locator("#aboutVersion")).toHaveText("v2026.12.25.3");
    expect(errors, errors.join("\n")).toEqual([]);
  });
}
