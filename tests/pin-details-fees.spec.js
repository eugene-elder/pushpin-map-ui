const { test, expect } = require("@playwright/test");
const { mockApi, unlock } = require("./helpers");

test("fee pills omit base rates and only distinguish mixed mandatory and conditional fees", async ({ page }) => {
  await mockApi(page, null, null, { role: "admin" });
  await unlock(page, { keepDrawerClosed: true });

  const base = { name: "RV site", amount: "From $75", frequency: "per night", applicability: "mandatory", timeframe: "Weekdays" };
  const reservation = { name: "Reservation fee", amount: "$5", frequency: "per reservation", applicability: "mandatory" };
  const pet = { name: "Pet fee", amount: "$10", frequency: "per night", applicability: "conditional" };

  async function show(items) {
    await page.evaluate((items) => {
      const p = Object.assign({}, DATA.pins[0], { fees: { items, history: [] } });
      window.__feeBefore = JSON.stringify(p.fees);
      openPinDetails(p);
      window.__feeTestPin = p;
    }, items);
    const section = page.locator('#pinDetailsPanel .pin-sec[data-section="fees"]');
    if (!(await section.getAttribute("class")).split(/\s+/).includes("open")) await section.locator(".pin-sec-h").click();
    const fees = page.locator('#pinDetailsPanel .pin-sec[data-section="fees"]');
    await expect(fees.locator(".pin-fee-item")).toHaveCount(items.length);
    expect(await page.evaluate(() => JSON.stringify(window.__feeTestPin.fees) === window.__feeBefore)).toBe(true);
    return fees;
  }
  const row = (fees, name) => fees.locator(".pin-fee-item").filter({ has: page.locator(".pin-fee-label", { hasText: new RegExp("^" + name + "$") }) });

  // (a) Base RV site and nightly rates never show Mandatory, even when fees are mixed.
  let fees = await show([base, { ...base, name: "Nightly rate" }, pet]);
  await expect(row(fees, "RV site").locator(".pin-fee-kind")).toHaveCount(0);
  await expect(row(fees, "Nightly rate").locator(".pin-fee-kind")).toHaveCount(0);
  await expect(row(fees, "RV site")).toContainText("From $75");

  // (b) Every listed fee is mandatory.
  fees = await show([base]);
  await expect(fees.locator(".pin-fee-kind")).toHaveCount(0);
  fees = await show([base, reservation]);
  await expect(fees.locator(".pin-fee-kind")).toHaveCount(0);

  // (c) Mixed fees retain the other Mandatory and Conditional pills.
  fees = await show([base, reservation, pet]);
  await expect(row(fees, "Reservation fee").locator(".pin-fee-kind")).toHaveText("Mandatory");
  await expect(row(fees, "Pet fee").locator(".pin-fee-kind")).toHaveText("Conditional");
  await expect(row(fees, "RV site").locator(".pin-fee-kind")).toHaveCount(0);
});
