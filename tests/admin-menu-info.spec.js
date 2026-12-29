
const { test, expect } = require("@playwright/test");
const h = require("./helpers");

for (const [name, viewport] of [
  ["phone", { width: 390, height: 844 }],
  ["tablet", { width: 1138, height: 712 }],
  ["desktop", { width: 1366, height: 1024 }],
]) {
  test("admin and settings information stays with its label on " + name, async ({ page }) => {
    await page.setViewportSize(viewport);
    await h.mockApi(page, null, null, { role: "admin" });
    await page.goto("/app.html");
    await h.dismissLaunchSplash(page);
    await h.enterPin(page, "1234");
    await h.acceptDisclaimerIfOpen(page);
    await h.dismissRigWizardIfOpen(page);
    await page.locator("#app").waitFor({ state: "visible" });
    expect(await page.evaluate(() => cleanupInfoButtons())).toEqual([]);

    for (const theme of ["night", "day"]) {
      for (const view of ["admin", "settings"]) {
        await page.evaluate(async ({ theme, view }) => {
          closeInfo();
          closeAppMenu();
          if (view === "admin") {
            closeSettings();
            await new Promise(r => setTimeout(r, 300));
            openAppMenu();
          } else if (!document.getElementById("settingsDrawer").classList.contains("open")) {
            openSettings();
          }
          const root = document.getElementById(view === "admin" ? "menuAdminBlock" : "settingsDrawer");
          root.querySelectorAll(".set-group.collapsed").forEach(g => setSettingsSectionOpen(g, true));
          settings.theme = theme;
          applySetting("theme");
          document.documentElement.dataset.theme = theme;
        }, { theme, view });
        await page.waitForTimeout(300);
        const container = view === "admin" ? "#menuAdminBlock" : "#settingsDrawer";
        const buttons = page.locator(container + ' .info-i[data-info-title]');
        const count = await buttons.count();
        expect(count).toBe(view === "admin" ? 11 : 15);
        for (let i = 0; i < count; i++) {
          const b = buttons.nth(i);
          await b.scrollIntoViewIfNeeded();
          await b.evaluate(el => el.scrollIntoView({ block: "center", inline: "nearest" }));
          const layout = await b.evaluate(el => {
            const label = infoButtonLabel(el);
            const a = label.getBoundingClientRect(), c = el.getBoundingClientRect();
            const entry = SETTING_INFO.find(row => row[1] === el.dataset.infoTitle);
            const live = liveSettingInfo(entry[1], entry[2]);
            return {
              label: label.textContent.trim(), color: getComputedStyle(label).color,
              expectedColor: getComputedStyle(document.documentElement).getPropertyValue("--ink").trim(),
              ink: (() => {
                const probe = document.createElement("span");
                probe.style.color = "var(--ink)";
                el.parentElement.append(probe);
                const color = getComputedStyle(probe).color;
                probe.remove();
                return color;
              })(),
              isLabel: label.matches("label, h3, .set-sub-title"),
              after: label.tagName === "DT" ? el.parentElement === label : label.nextElementSibling === el,
              left: a.left, buttonLeft: c.left,
              overlap: label.tagName !== "DT" && Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 &&
                Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1,
              text: live.text,
            };
          });
          expect(layout.label.length).toBeGreaterThan(0);
          expect(layout.after).toBe(true);
          expect(layout.overlap, layout.label).toBe(false);
          if (view === "admin" && layout.isLabel) expect(layout.color).toBe(layout.ink);

          await b.click();
          await expect(page.locator("#infoPop")).toBeVisible();
          await expect(page.locator("#infoPop p")).toHaveText(layout.text);
          await expect(b).toHaveAttribute("aria-expanded", "true");
          await b.click();
          await expect(page.locator("#infoPop")).toBeHidden();
          await expect(b).toHaveAttribute("aria-expanded", "false");

          await b.click();
          await expect(page.locator("#infoPop")).toBeVisible();
          await page.locator(view === "admin" ? "#appMenuPanel" : "#settingsDrawer").dispatchEvent("click");
          await expect(page.locator("#infoPop")).toBeHidden();
          await expect(b).toHaveAttribute("aria-expanded", "false");
        }
        if (view === "admin") {
          for (const id of ["setEditMode", "setShowDrafts"]) {
            const input = page.locator("#" + id);
            const before = await input.isChecked();
            await page.locator('label[for="' + id + '"]').click();
            await expect(input).toBeChecked({ checked: !before });
            await expect(page.locator('[data-toggle-for="' + id + '"]')).toHaveText(!before ? "On" : "Off");
            await input.click();
            await expect(input).toBeChecked({ checked: before });
          }
        }
      }
    }
  });
}
