const { test, expect } = require("@playwright/test");
const { mockApi, unlock, closePinsDrawer, openAppMenu } = require("./helpers");

const ids = ["stay_away_scout","bridge_canopy_spotter","clearance_guardian","trailblazer","pin_polisher","boondock_pioneer","shop_finder","heavy_hauler","state_collector","coast_to_coast","alaska_alcan_hauler","rally_regular","good_neighbor","video_scout","founding_driver","trusted_contributor","road_captain"];
const tiers = ["bronze", "silver", "gold", "none"];

async function openBadges(page) {
  await unlock(page, { keepDrawerClosed: true });
  await closePinsDrawer(page);
  await openAppMenu(page);
  await page.locator("#menuMyBadges").click();
  await expect(page.locator("#badgesModal")).toBeVisible();
}

for (const [name, width, height] of [["tablet", 820, 1180], ["phone", 390, 844]]) {
  test("badge artwork works with the service response on " + name, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApi(page, null, null, { role: "viewer" });
    const badges = ids.map((id, i) => {
      const tier = tiers[i % 4];
      return {
        id, tier, description: "Badge description.",
        progress: tier === "none" ? 0 : tier === "bronze" ? 1 : tier === "silver" ? 5 : 15,
        next_target: tier === "none" ? 1 : tier === "bronze" ? 5 : tier === "silver" ? 15 : null,
        tiers: { bronze: 1, silver: 5, gold: 15 },
        image: "https://example.invalid/missing-badge.png",
      };
    });
    const imageRequests = [];
    await page.route("https://example.invalid/**", route => { imageRequests.push(route.request().url()); return route.abort(); });
    await page.route("**/badges/me", route => route.fulfill({
      status: 200, contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ ok: true, badges }),
    }));
    await openBadges(page);
    const list = page.locator("#badgesList");
    await expect(list.locator(".badge-card")).toHaveCount(17);
    await expect(list.locator(".driver-badge-art svg")).toHaveCount(17);
    await expect(list.locator("img")).toHaveCount(0);
    await expect(list).not.toContainText("[object Object]");
    for (let i = 0; i < ids.length; i++) {
      const card = list.locator('[data-badge="' + ids[i] + '"]');
      const tier = tiers[i % 4];
      await expect(card.locator(".driver-badge-art")).toHaveAttribute("data-art-tier", tier === "none" ? "locked" : tier);
      await expect(card.locator(".badge-tier")).toHaveText(tier === "none" ? "Not earned yet" : tier[0].toUpperCase() + tier.slice(1));
    }
    await expect(list.locator('[data-badge="stay_away_scout"]')).toContainText("Progress: 1 of 5");
    await expect(list.locator('[data-badge="clearance_guardian"]')).toContainText("Progress: 15 of 15");
    const distinct = await list.locator(".driver-badge-art svg > g").evaluateAll(nodes => new Set(nodes.map(n => n.innerHTML)).size);
    expect(distinct).toBe(17);
    const overflow = await page.locator("#badgesModal").evaluate(n => {
      const body = n.querySelector(".hdt-modal-body");
      return body.scrollWidth - body.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(1);
    expect(imageRequests).toEqual([]);
  });
}

test("badge artwork falls back to text and cached badges still render", async ({ page }) => {
  await mockApi(page, null, null, { role: "viewer" });
  await page.route("**/badges/me", route => route.fulfill({ status: 503, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" }));
  await openBadges(page);
  await expect(page.locator("#badgesList .driver-badge-art svg")).toHaveCount(17);
  await page.evaluate(() => {
    const original = window.DOMParser;
    window.DOMParser = function () { throw new Error("Unavailable"); };
    try {
      renderBadges({ badges: [{ id: "trailblazer", tier: "silver", tiers: { bronze: 1, silver: 5, gold: 20 }, progress: 5, next_target: 20 }] });
    } finally {
      window.DOMParser = original;
    }
  });
  await expect(page.locator("#badgesList .driver-badge-fallback")).toHaveCount(17);
  await expect(page.locator('[data-badge="trailblazer"] .driver-badge-fallback')).toHaveText("T");
  await expect(page.locator("#badgesList img")).toHaveCount(0);

  await page.evaluate(async () => {
    localStorage.setItem("pinmap_badges_me", JSON.stringify({ badges: [{ id: "trailblazer", tier: "gold", tiers: { bronze: 1, silver: 5, gold: 20 }, progress: 20, next_target: null }] }));
    await openBadgesPanel();
  });
  await expect(page.locator('[data-badge="trailblazer"] .driver-badge-art')).toHaveAttribute("data-art-tier", "gold");
  await expect(page.locator('[data-badge="trailblazer"]')).toContainText("Progress: 20 of 20");

  await page.evaluate(() => {
    renderBadges({ badges: [{ id: "unknown" }] });
    document.getElementById("badgesList").append(hdtBadgeArt({ id: "unknown_badge", name: "Unknown Badge" }, "bronze"));
  });
  await expect(page.locator("#badgesList > .driver-badge-fallback")).toHaveText("UB");
});
