const { test, expect } = require("@playwright/test");
const { mockApi, unlock, attachConsoleGuard, openPinsDrawer } = require("./helpers");

const TEXT = "Important: check the pin! Addresses often land on the house or office, not where your rig parks. Double-check the pin and drag it to the actual RV entrance or parking spot before you continue.";
const ADDRESS = { lat: "38.5801", lon: "-119.1201", display_name: "123 Orchard Road, Bridgeport, California, United States", address: { state: "California", country_code: "us" } };

async function start(page, width, height) {
  await page.setViewportSize({ width, height });
  const errors = attachConsoleGuard(page);
  await mockApi(page, null, null, { role: "viewer" });
  await page.route("https://nominatim.openstreetmap.org/**", route => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify([ADDRESS])
  }));
  await unlock(page);
  await openPinsDrawer(page);
  return errors;
}

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

test.describe("New stop placement callout", () => {
  for (const [name, width, height] of [
    ["phone", 390, 844],
    ["small phone", 320, 568],
    ["tablet", 820, 1180],
    ["desktop", 1366, 1024],
    ["landscape phone", 740, 360]
  ]) {
    test("shows a clear, unobstructing callout and carries the moved pin to the form on " + name, async ({ page }) => {
      const errors = await start(page, width, height);
      await page.locator("#q").fill("123 Orchard Road");
      await expect(page.locator("#searchPlaces .search-place-add")).toBeVisible();
      await page.locator("#searchPlaces .search-place-add").click();

      const dialog = page.locator("#newStopPlacement");
      const callout = page.locator("#newStopCallout");
      const marker = page.locator(".new-stop-marker");
      await expect(dialog).toBeVisible();
      await expect(page.locator("#personalPinModal")).toBeHidden();
      await expect(page.locator("#newStopCalloutText")).toHaveText(TEXT);
      await expect(callout).toBeVisible();
      await expect(callout.locator("svg")).toBeVisible();
      await expect(callout).toHaveCSS("background-color", "rgb(255, 212, 59)");
      await expect(callout).toHaveCSS("color", "rgb(28, 19, 0)");
      await expect(marker).toBeVisible();

      const initial = await page.evaluate(() => {
        const p = newStopPlacementState.marker.getLatLng();
        return { lat: p.lat, lon: p.lng };
      });
      expect(initial.lat).toBeCloseTo(38.5801, 5);
      expect(initial.lon).toBeCloseTo(-119.1201, 5);

      await expect.poll(async () => {
        const b = await callout.boundingBox();
        const m = await marker.boundingBox();
        return !!(b && m && !overlaps(b, m));
      }).toBe(true);
      const banner = await callout.boundingBox();
      const pin = await marker.boundingBox();
      const map = await page.locator("#newStopPlacementMap").boundingBox();
      expect(banner.x).toBeGreaterThanOrEqual(0);
      expect(banner.y).toBeGreaterThanOrEqual(0);
      expect(banner.x + banner.width).toBeLessThanOrEqual(width);
      expect(banner.y + banner.height).toBeLessThanOrEqual(height);
      expect(overlaps(banner, map)).toBe(false);
      expect(map.height).toBeGreaterThan(100);
      const fits = await callout.evaluate(n => n.scrollWidth <= n.clientWidth && n.scrollHeight <= n.clientHeight + 1);
      expect(fits).toBe(true);
      const fontSize = await page.locator("#newStopCalloutText").evaluate(n => parseFloat(getComputedStyle(n).fontSize));
      expect(fontSize).toBeGreaterThanOrEqual(16);

      const x = pin.x + pin.width / 2, y = pin.y + pin.height * 0.35;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 45, y + 30, { steps: 10 });
      await page.mouse.up();
      await expect.poll(() => page.evaluate(() => newStopPlacementState.marker.getLatLng().lng)).not.toBeCloseTo(initial.lon, 6);
      const chosen = await page.evaluate(() => {
        const p = newStopPlacementState.marker.getLatLng().wrap();
        return { lat: Math.round(p.lat * 1e6) / 1e6, lon: Math.round(p.lng * 1e6) / 1e6 };
      });

      await expect(page.locator("#newStopContinue")).toBeInViewport();
      await page.locator("#newStopContinue").click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator("#personalPinModal")).toBeVisible();
      expect(Number(await page.locator("#personalPinLat").inputValue())).toBeCloseTo(chosen.lat, 6);
      expect(Number(await page.locator("#personalPinLon").inputValue())).toBeCloseTo(chosen.lon, 6);
      await expect(page.locator("#personalPinRegion")).toHaveValue("CA");
      expect(errors, errors.join("\n")).toEqual([]);
    });
  }

  test("cancel returns to search, and a matching search keeps the existing creation flow", async ({ page }) => {
    const errors = await start(page, 1366, 1024);
    await page.locator("#q").fill("123 Orchard Road");
    await page.locator("#searchPlaces .search-place-add").click();
    await expect(page.locator("#newStopPlacement")).toBeVisible();
    await page.locator("#newStopCancel").click();
    await expect(page.locator("#newStopPlacement")).toHaveCount(0);
    await expect(page.locator("#personalPinModal")).toBeHidden();

    await page.locator("#searchPlaces .search-place-add").click();
    await page.keyboard.press("Escape");
    await expect(page.locator("#newStopPlacement")).toHaveCount(0);

    await page.locator("#q").fill("Test Park");
    await expect(page.locator("#list")).toContainText("Test Park");
    await page.waitForTimeout(1500);
    await page.locator("#searchPlaces .search-place-add").click();
    await expect(page.locator("#newStopPlacement")).toHaveCount(0);
    await expect(page.locator("#personalPinModal")).toBeVisible();
    await expect(page.locator("#personalPinLat")).toHaveValue("38.5801");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
