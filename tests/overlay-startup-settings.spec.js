const { test, expect } = require("@playwright/test");
const h = require("./helpers");

const pin = {
  number: 1, place: "Overlay Test Park", region: "TX", color: "Blue", meaning: "Locations",
  status: "confirmed", fit_verified: true, lat: 31.0, lon: -99.0, is_rv_park: true,
  access_geometry: {
    status: "tight", entrance_lat: 31.0, entrance_lon: -99.0,
    route_segments: [
      { kind: "approach", label: "From I-10 Westbound", coords: [[30.99, -99.04], [30.995, -99.02], [31.0, -99.0]] },
      { kind: "approach", label: "From I-10 Eastbound", coords: [[31.01, -98.96], [31.0, -99.0]] }
    ],
    swept_path: { status: "tight", tight_turns: [
      { lat: 30.995, lon: -99.02, severity: "tight", reason: "Exit ramp turn", approach_label: "From I-10 Westbound" }
    ] }
  }
};
const data = {
  pins: { updated_at: "2027-01-01T12:00:00Z", legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }], pins: [pin] },
  watched: {}
};
const controls = [
  ["#setStartBridgeHazards", "startBridgeHazards", "#mapBridgeBtn"],
  ["#setStartApproachRoutes", "startApproachRoutes", "#mainTurningToggle"],
  ["#setStartRoutes", "startRoutes", "#mapRoutesBtn"]
];

async function zoom(page, z) {
  await page.evaluate((z) => { mainLeaflet.setView([31.0, -99.0], z, { animate: false }); renderMainLeaflet(); }, z);
}

test("overlay startup settings save, load, and work with the map toolbar", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await h.mockApi(page, data);
  await page.goto("/app.html");
  await dismissOrUnlock(page);
  await zoom(page, 5);
  await expect(page.locator("#mapBridgeBtn")).toHaveAttribute("aria-pressed", "false");
  await zoom(page, 14);

  for (const [, , button] of controls) {
    await expect(page.locator(button)).toBeVisible();
    await expect(page.locator(button)).toHaveAttribute("aria-pressed", "true");
  }

  await h.openMapLayers(page);
  await expect(page.locator("#showBridges")).toHaveCount(0);
  await expect(page.locator('#mapLayersPanel [data-legend="bridges"], #mapLayersPanel [data-legend="approaches"], #mapLayersPanel [data-legend="routes"]')).toHaveCount(0);
  await expect(page.locator("#mapLayersPanel")).toContainText("Bridges and routes are on the map toolbar; set startup defaults in Settings.");
  await page.locator("#mapLayersBtn").click();

  await h.openSettings(page);
  for (const [setting] of controls) {
    await expect(page.locator(setting)).toBeChecked();
    await page.locator(setting).uncheck();
  }
  await expect(page.locator("#setStartupOverlays .info-i")).toHaveCount(3);
  await page.locator("#setStartupOverlays .info-i").first().click();
  await expect(page.locator("#infoPop")).toContainText("Auto-shown only when zoomed in to a local area around parks.");
  await page.locator("#setStartupOverlays .info-i").first().click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem(SETTINGS_KEY)));
  for (const [, key] of controls) expect(saved[key]).toBe(false);

  // Quick buttons change only the current view, not the saved settings.
  await page.locator("#setClose").click();
  for (const [, , button] of controls) {
    await expect(page.locator(button)).toHaveAttribute("aria-pressed", "true");
    await page.locator(button).click();
    await expect(page.locator(button)).toHaveAttribute("aria-pressed", "false");
    await page.locator(button).click();
    await expect(page.locator(button)).toHaveAttribute("aria-pressed", "true");
  }
  const unchanged = await page.evaluate(() => JSON.parse(localStorage.getItem(SETTINGS_KEY)));
  for (const [, key] of controls) expect(unchanged[key]).toBe(false);

  await page.reload();
  await dismissOrUnlock(page);
  await zoom(page, 14);
  for (const [, , button] of controls) await expect(page.locator(button)).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => [bridgesLayerPref, mainApproachesOn, mainRoutesOn])).toEqual(["off", false, false]);

  await h.openSettings(page);
  for (const [setting] of controls) await expect(page.locator(setting)).not.toBeChecked();
  await page.locator("#setClose").click();

  await page.evaluate(() => openPinDetails(allPins()[0]));
  await expect(h.detailsRoot(page)).toBeVisible();
  const note = page.locator(".routes-hidden-note").first();
  await expect(note).toBeAttached();
  await expect(note).toHaveClass('routes-hidden-note small');
  await expect(note).toHaveText("Routes hidden — turn on Approach Routes to see tight-turn tags.");
  await page.evaluate(() => {
    const section = document.querySelector('.pin-sec[data-section="approach"]');
    if (section && section.classList.contains("collapsed")) section.querySelector(".pin-sec-h").click();
  });
  await expect(note).toBeVisible();
  await note.click();
  await expect(note).toBeHidden();
  expect(await page.evaluate(() => [mainApproachesOn, mainRoutesOn])).toEqual([true, true]);
  await expect(page.locator("#mainTurningToggle")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#mapRoutesBtn")).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

async function dismissOrUnlock(page) {
  await h.dismissLaunchSplash(page);
  if (await page.locator("#signInPin").isVisible()) {
    if (await page.locator("#signInEmail").isVisible()) await page.locator("#signInEmail").fill("pat.driver@example.com");
    await h.enterPin(page, "1234");
  }
  await page.locator("#app").waitFor({ state: "visible" });
  await h.acceptDisclaimerIfOpen(page);
  await h.dismissRigWizardIfOpen(page);
  await h.closePinsDrawer(page);
}
