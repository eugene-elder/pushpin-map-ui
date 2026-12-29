const { test, expect } = require("@playwright/test");
const { mockApi, unlock, openAppMenu, openSettings } = require("./helpers");

async function boot(page, role) {
  await mockApi(page, null, null, { role });
  await unlock(page, { keepDrawerClosed: true, pin: role === "guest" ? "0000" : undefined });
  await page.waitForTimeout(900);
}

test.describe("Held for review", () => {
  test.use({ viewport: { width: 1180, height: 900 } });

  test("admin menu order, badge, and Settings without an Admin section", async ({ page }) => {
    await boot(page, "admin");
    await openAppMenu(page);
    const labels = await page.locator("#appMenuPanel").evaluate((panel) =>
      [...panel.children].filter((n) => !n.hidden && getComputedStyle(n).display !== "none").map((n) => n.id || n.tagName)
    );
    expect(labels.slice(0, 7)).toEqual(["menuHelpAbout", "menuAddPersonalPin", "menuVisitedMap", "menuMyBadges", "menuSettings", "reload", "lock"]);
    expect(labels).toContain("menuAdminDivider");
    const block = await page.locator("#menuAdminBlock").evaluate((n) => [...n.children].map((c) => c.id || c.className));
    expect(block.slice(0, 5)).toEqual(["menuAdminInvites", "menuHeldReview", "setEditModeGroup", "setCabPreviewGroup", "set-row"]);
    await expect(page.locator("#menuHeldReviewBadge")).toHaveText("200");
    await expect(page.locator("#setCabPreviewGroup")).toBeVisible();
    await expect(page.locator("#setPreviewTablet")).toBeVisible();
    await page.keyboard.press("Escape");
    await openSettings(page);
    await expect(page.locator("#settingsDrawer")).not.toContainText("Edit Mode");
    await expect(page.locator("#settingsDrawer")).not.toContainText("Screen Preview");
    await expect(page.locator("#setAdminGroup")).toHaveCount(0);
  });

  test("driver sees no admin menu items and no divider", async ({ page }) => {
    await boot(page, "viewer");
    await openAppMenu(page);
    await expect(page.locator("#menuAdminDivider")).toBeHidden();
    await expect(page.locator("#menuHeldReview")).toBeHidden();
    await expect(page.locator("#menuAdminInvites")).toBeHidden();
    const shown = await page.locator("#appMenuPanel").innerText();
    expect(shown).not.toContain("Held for review");
    expect(shown).not.toContain("Admin");
  });

  test("list, pin 7 reason, Keep stays local and does not publish or verify", async ({ page }) => {
    const writes = [];
    page.on("request", (req) => {
      if (req.method() !== "GET" && req.method() !== "HEAD") writes.push(req.method() + " " + req.url());
    });
    await boot(page, "admin");
    await openAppMenu(page);
    await page.locator("#menuHeldReview").click();
    await expect(page.locator("#heldReviewScreen")).toBeVisible();
    await expect(page.locator("#heldReviewScreen")).toContainText("200 items");
    await page.locator('.held-row[data-id="misplaced-7"]').click();
    await expect(page.locator("#adminReviewOverlay.held-detail")).toContainText("COS flag withdrawn, needs Eugene's Keep");
    await expect(page.locator("#heldImmediate")).not.toBeChecked();
    const before = writes.length;
    await page.locator('[data-held-action="keep"]').click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapHeldReviewDecisions") || "{}"));
    expect(saved["misplaced-7"].decision).toBe("keep");
    expect(saved["misplaced-7"].manual).toBe(true);
    expect(saved["misplaced-7"].published).toBe(false);
    expect(saved["misplaced-7"].who).toBeTruthy();
    expect(saved["misplaced-7"].when).toBeTruthy();
    expect(saved["misplaced-7"]).not.toHaveProperty("fit_verified");
    expect(saved["misplaced-7"]).not.toHaveProperty("verified_by");
    const later = writes.slice(before).filter((w) => /pinmap-service|\/pin\b|verif/i.test(w));
    expect(later).toEqual([]);
  });
});
