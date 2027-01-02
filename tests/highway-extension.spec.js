const { test, expect } = require("@playwright/test");
const { mockApi, attachConsoleGuard, dismissLaunchSplash, acceptDisclaimerIfOpen, dismissRigWizardIfOpen, closePinsDrawer, revealMapPin, assertNoHorizontalOverflow } = require("./helpers");
const PIN = require("./fixtures-ssb270-c504.json");
const TINY_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function boot(page, viewport) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize(viewport);
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, (route) => route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG }));
  await mockApi(page, { pins: { updated_at: "2027-01-01T12:00:00Z", legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }], pins: [PIN] }, watched: {} });
  await page.goto("/app.html");
  await dismissLaunchSplash(page);
  await acceptDisclaimerIfOpen(page);
  await page.locator("#signInEmail").fill("pat.driver@example.com");
  await page.locator("#signInPin").fill("1234");
  await page.locator("#signInSubmit").click();
  await page.locator("#app").waitFor({ state: "visible" });
  await dismissRigWizardIfOpen(page);
  await closePinsDrawer(page);
  return errors;
}

for (const vp of [{ name: "desktop", width: 1366, height: 1024 }, { name: "tablet", width: 820, height: 1180 }, { name: "phone", width: 390, height: 844 }]) {
  test(`highway extensions draw lighter than the approach on ${vp.name}`, async ({ page }) => {
    const errors = await boot(page, vp);
    if (vp.name === "phone") {
      await page.evaluate(() => { const p = allPins().find((x) => x.number === 504); openPinDetails(p); });
    } else {
      await revealMapPin(page, "m504");
      await page.locator('.mpin[data-key="m504"]').click({ force: true });
    }
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    const ext = page.locator("path.highway-extension");
    await expect.poll(() => ext.count()).toBeGreaterThanOrEqual(2);
    const styles = await ext.evaluateAll((els) => els.map((e) => ({ opacity: Number(e.getAttribute("stroke-opacity")), weight: Number(e.getAttribute("stroke-width")) })));
    for (const s of styles) { expect(s.opacity).toBeLessThan(0.9); expect(s.weight).toBeLessThan(7); }
    const main = page.locator("#parkLeaflet path.approach-route");
    await expect(main.first()).toBeVisible();
    const section = page.locator(".pin-highway-extensions");
    await expect(section).toHaveCount(1);
    await expect(section).toContainText("On WV 37 toward WV 152");
    await expect(section).toContainText("On WV 37 toward WV 10");
    await expect(section.locator(".info-i")).toHaveCount(1);
    const text = await section.innerText();
    expect(text).not.toMatch(/-?\d+\.\d{3,}|\/workspace|\.js\b|SSB/);
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: `/workspace/build-ssb270/out/ui-${vp.name}.png` });
    const pm = page.locator("#parkLeaflet");
    if (await pm.isVisible().catch(() => false)) await pm.screenshot({ path: `/workspace/build-ssb270/out/ui-${vp.name}-parkmap.png` });
    const w = page.locator("#pinDetailsPanel").getByRole("button", { name: "Weight Limit", exact: true });
    if (await w.count()) { await w.first().click().catch(() => {}); }
    await section.scrollIntoViewIfNeeded().catch(() => {});
    await section.screenshot({ path: `/workspace/build-ssb270/out/ui-${vp.name}-section.png` }).catch(() => {});
    console.log("SECTION", vp.name, JSON.stringify(await section.innerText().catch(() => "")));
    expect(errors.filter((e) => !/404/.test(e)), errors.join("\n")).toEqual([]);
  });
}
