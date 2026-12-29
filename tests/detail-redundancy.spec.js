const { test, expect } = require("@playwright/test");
const fs = require("fs");
const h = require("./helpers");
const live = JSON.parse(fs.readFileSync("/tmp/ds-live-data.json", "utf8"));

function sharedPin(collection, key) {
  const r = live.shared.find((x) => x.collection === collection && String(x.pin_key) === String(key));
  const p = JSON.parse(r.lite_json);
  if (r.geometry_json) {
    const g = JSON.parse(r.geometry_json);
    for (const k of ["access_geometry", "bridges", "recommended_approach"]) if (k in g) p[k] = g[k];
  }
  if (r.collection === "btbt_pins") p.layer = "btbt";
  return p;
}

async function openExpanded(page, raw, kind) {
  await page.evaluate(({ raw, kind }) => {
    settings.rigLengthFt = 72;
    const pin = kind === "corps" ? normCoePark(raw, 0) : raw;
    openPinDetails(pin);
    ["videos", "weight", "fit", "approach", "park", "fees"].forEach((k) => { detailsSectionOpen[k] = true; });
    detailsWarnSectionOpen = true;
    fillPinDetails(pin);
  }, { raw, kind });
  await expect(page.locator("#pinDetailsPanel")).toBeVisible();
}

test("pin detail redundancy cleanup", async ({ page }) => {
  await h.mockApi(page, null, null, { role: "admin" });
  await page.goto("/app.html? redundancy=" + Date.now());
  await h.dismissLaunchSplash(page);
  await h.enterPin(page, "1234");
  await h.acceptDisclaimerIfOpen(page);
  await h.dismissRigWizardIfOpen(page);
  await page.locator("#app").waitFor({ state: "visible" });

  await openExpanded(page, sharedPin("pins", "238"), "regular");
  let body = page.locator("#pinDetailsBody");
  let text = await body.innerText();
  expect(await page.locator("#pinDetailsPanel .pin-details-title a").count()).toBe(0);
  expect(text).toContain("Park specs · Dec 24, 2026");
  expect(text).toContain("Big-rig fit");
  expect(text).toContain("Max length: 75 ft");
  expect(text).not.toContain("Last verified");
  expect(text).not.toContain("Status: Verified");
  expect(text).not.toContain("Verified Approaches");
  expect(text).not.toContain("No posted bridges on this route");
  expect(text).toContain("No posted bridges on the approach.");
  expect(text).toContain("6 of 102 bridges within 5 miles");
  expect(text).toContain("2100 Safari Camp Rd, Lebanon, TN 37087");
  expect(text).toContain("Entrance on Safari Camp Road.");
  expect(await body.locator(".approach-route-note").allInnerTexts()).toEqual(Array(2).fill("Take the Lebanon exit and follow the frontage road to Safari Camp Road, then south to the KOA entrance."));
  expect(text).not.toContain("Bridge check:");
  expect(text).not.toContain("1 park");
  expect(text).not.toContain("Site type:");
  expect((text.match(/2100 Safari Camp Rd/g) || []).length).toBe(1);
  expect(await body.locator("a.pin-details-website").count()).toBe(1);
  expect(await body.locator("a.pin-fees-source-link").count()).toBe(0);
  expect(text).not.toContain("RV sites start at $75");
  const nearbyHeads = await body.locator(".pin-details-nearby h3, .pin-details-nearby .nb-head .tsec").allTextContents();
  expect(nearbyHeads.filter((t) => /nearby locations/i.test(t)).length).toBe(1);
  expect(text).not.toMatch(/Eugene/);

  await openExpanded(page, sharedPin("btbt_pins", "1018"), "btbt");
  text = await body.innerText();
  expect(text).toContain("AI checked · Dec 29, 2026");
  expect(text).not.toContain("Status: Manual");
  expect(text).not.toContain("Bridges & Access Clear");
  expect(text).not.toContain("Marked big-rig fit");
  expect(text).not.toContain("Heard about through");
  expect(text).toContain("Formerly Oasis RV Resort.");
  expect(text).toContain("2715 Arnot Rd");
  expect(text).toContain("The map marker is at the Arnot Road entrance.");
  expect((text.match(/The entrance turn is tight for an HDT and fifth wheel, so swing wide\./g) || []).length).toBe(1);
  expect(text).not.toContain("hand-requested pin");
  expect(text).toContain("stay or visit (high)");
  expect(text).not.toMatch(/Eugene/);
  expect(await body.locator("a.pin-fees-source-link").count()).toBe(0);

  const coe = JSON.parse(live.coe[0].park_json);
  await openExpanded(page, coe, "corps");
  text = await body.innerText();
  expect(await page.locator("#pinDetailsPanel .pin-details-title").innerText()).toBe("Amity, West Point Lake, AL");
  expect(text).not.toContain("Seasonal Closure");
  expect(text).toContain("Seasonal closure");
  expect(await body.locator(".pin-warn-count").count()).toBe(0);
  expect(text).not.toContain("Dam road");
  expect(text).toContain("Dam Road");
  expect((text.match(/Stop at the park entrance and follow the park's directions inside\./g) || []).length).toBe(1);
  expect(text).toContain("The RV entrance is where County Road 393");
  expect(text).not.toContain("Standard Electric 30 Amp: $36");
  expect(await body.locator(".pin-details-weight").innerText()).not.toContain("Seasonal closure");
  expect(await body.locator("a.pin-details-website").count()).toBe(1);
  expect(await body.locator("a.pin-fees-source-link").count()).toBe(0);

  const sat = await page.locator("#pinDetailsPanel a, #pinDetailsPanel button").evaluateAll((nodes) =>
    nodes.filter((n) => /satellite/i.test(n.textContent || "")).map((n) => ({ tag: n.tagName, href: n.getAttribute("href"), text: n.textContent.trim() }))
  );
  expect(sat.length).toBeGreaterThan(0);
});
