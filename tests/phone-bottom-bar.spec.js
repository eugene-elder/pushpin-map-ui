
const { test, expect } = require("@playwright/test");
const h = require("./helpers");
const fixtures = require("./fixtures-no-check-reason.json");

for (const [name, width, height, inset] of [
  ["phone", 390, 664, 34],
  ["small phone", 375, 667, 0],
  ["landscape tablet", 1138, 712, 0],
  ["desktop", 1366, 1024, 0],
]) {
  test("bottom map controls on " + name, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await h.mockApi(page, null, null, { role: "admin" });
    await page.route(/\/app\.html(?:\?.*)?$/, async route => {
      const response = await route.fetch();
      const body = (await response.text()).split("env(safe-area-inset-bottom)").join(inset + "px");
      await route.fulfill({ response, body });
    });
    await page.goto("/app.html");
    await h.dismissLaunchSplash(page);
    await h.enterPin(page, "1234");
    await h.acceptDisclaimerIfOpen(page);
    await h.dismissRigWizardIfOpen(page);
    await page.locator("#app").waitFor({ state: "visible" });

    const sizes = width < 768 ? ["normal", "large", "xlarge"] : ["normal"];
    for (const theme of ["day", "night"]) {
      for (const size of sizes) {
        await page.evaluate(({ theme, size }) => {
          settings.theme = theme;
          settings.textSize = size;
          applySetting("theme");
          applySetting("textSize");
          document.documentElement.dataset.theme = theme;
          document.documentElement.dataset.text = size;
        }, { theme, size });

        const m = await page.evaluate(() => {
          const rect = e => {
            const r = e.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
          };
          const visible = e => {
            const r = e.getBoundingClientRect(), c = getComputedStyle(e);
            return r.width > 0 && r.height > 0 && c.display !== "none" && c.visibility !== "hidden";
          };
          const dock = document.querySelector(".dock");
          const selectors = ["nav.dock", ".map-quick", ".layer-switcher", ".mapctl", ".map-rotate", ".admin-zoom-pill"];
          const boxes = {};
          for (const s of selectors) {
            const e = document.querySelector(s);
            if (e && visible(e)) boxes[s] = rect(e);
          }
          const bad = [...document.querySelectorAll(".dock button,.map-quick button,.layer-switcher button,.mapctl button,.map-rotate button")]
            .filter(visible).filter(e => {
              const r = e.getBoundingClientRect();
              const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
              return r.width < 44 || r.height < 44 || !hit || !e.contains(hit);
            }).map(e => e.id || e.textContent.trim());
          return { boxes, bad, padding: getComputedStyle(dock).paddingBottom, height: innerHeight };
        });

        for (let i = 0; i < Object.keys(m.boxes).length; i++) {
          const keys = Object.keys(m.boxes);
          for (let j = i + 1; j < keys.length; j++) {
            const a = m.boxes[keys[i]], b = m.boxes[keys[j]];
            const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
            expect(overlap, theme + " " + size + " " + keys[i] + " overlaps " + keys[j]).toBe(false);
          }
        }
        expect(m.bad, theme + " " + size).toEqual([]);

        if (width < 768) {
          const dock = m.boxes["nav.dock"], quick = m.boxes[".map-quick"], layers = m.boxes[".layer-switcher"];
          expect(m.padding).toBe(inset + "px");
          expect(m.height - dock.bottom).toBeCloseTo(0, 0);
          expect(dock.top - quick.bottom).toBeCloseTo(8, 0);
          expect(quick.top - layers.bottom).toBeGreaterThanOrEqual(7);
          expect(dock.top).toBeCloseTo(m.height - dock.height, 0);
        } else if (width >= 1000) {
          await expect(page.locator("nav.dock")).toBeHidden();
          expect(m.boxes[".map-quick"].top).toBeLessThan(200);
        }
      }
    }

    await page.evaluate(pin => openPinDetails(JSON.parse(JSON.stringify(pin))), fixtures.clean);
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await page.waitForTimeout(400);
    const detail = await page.evaluate(() => {
      const p = document.getElementById("pinDetailsPanel");
      const r = p.getBoundingClientRect();
      const dock = document.querySelector(".dock"), d = dock.getBoundingClientRect();
      const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const covered = [...document.querySelectorAll(".map-quick,.layer-switcher,.mapctl,.map-rotate")].filter(e => {
        const q = e.getBoundingClientRect();
        if (!q.width || !q.height || !overlap(r, q)) return false;
        const x = (Math.max(r.left, q.left) + Math.min(r.right, q.right)) / 2;
        const y = (Math.max(r.top, q.top) + Math.min(r.bottom, q.bottom)) / 2;
        const hit = document.elementFromPoint(x, y);
        return hit && e.contains(hit);
      }).map(e => e.className);
      return { dock: d.height > 0 && overlap(r, d), covered };
    });
    expect(detail).toEqual({ dock: false, covered: [] });
    await page.locator("#pinDetailsClose").click();
    await expect(page.locator("#pinDetailsPanel")).toBeHidden();

    if (width < 1000) {
      await page.locator("#dockSettings").click();
      await expect(page.locator("#settingsDrawer")).toHaveClass(/open/);
      await page.locator("#setClose").click();
    }
  });
}
