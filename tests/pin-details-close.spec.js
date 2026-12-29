const { test, expect } = require("@playwright/test");
const { mockApi, unlock } = require("./helpers");

test("pin detail close button and number are visible on phone and tablet", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await mockApi(page, null, null, { role: "admin" });
  await unlock(page, { keepDrawerClosed: true });
  await page.evaluate(() => {
    const p = Object.assign({}, DATA.pins[0], {
      place: "A very long campground and RV resort name beside the national forest",
    });
    openPinDetails(p);
  });
  const panel = page.locator("#pinDetailsPanel");
  const close = page.locator("#pinDetailsClose");
  await expect(panel).toBeVisible();

  for (const size of [{ width: 320, height: 740 }, { width: 390, height: 844 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(size);
    for (const theme of ["light", "night", "auto"]) {
      await page.emulateMedia({ colorScheme: theme === "auto" ? "dark" : "light" });
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
        const rec = document.getElementById("pinDetailsRecord");
        rec.textContent = "#COE-232513";
        rec.hidden = false;
        rec.classList.remove("hidden");
      }, theme);
      await expect(close).toBeVisible();
      const m = await page.evaluate(() => {
        const c = document.getElementById("pinDetailsClose");
        const svg = c.querySelector("svg");
        const rec = document.getElementById("pinDetailsRecord");
        const title = document.querySelector("#pinDetailsPanel .pin-details-title");
        const head = document.getElementById("pinDetailsHead");
        const rect = n => { const r = n.getBoundingClientRect(); return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, width:r.width, height:r.height }; };
        const cs = getComputedStyle(c), rs = getComputedStyle(rec);
        const path = svg && svg.querySelector("path");
        return {
          close: rect(c), record: rect(rec), title: rect(title), head: rect(head),
          bg: cs.backgroundColor, color: cs.color, radius: cs.borderRadius,
          opacity: Number(cs.opacity), visibility: cs.visibility,
          glyph: path ? path.getBoundingClientRect().toJSON() : null,
          recordSize: parseFloat(rs.fontSize), rootSize: parseFloat(getComputedStyle(document.documentElement).fontSize),
          recordTextHeight: rs.lineHeight, recordWhiteSpace: rs.whiteSpace,
        };
      });
      expect(m.close.width).toBeGreaterThanOrEqual(48);
      expect(m.close.height).toBeGreaterThanOrEqual(48);
      expect(m.opacity).toBe(1);
      expect(m.visibility).toBe("visible");
      expect(m.radius).toBe("50%");
      expect(m.bg).toBe(theme === "light" ? "rgb(10, 15, 28)" : "rgb(255, 255, 255)");
      expect(m.color).toBe(theme === "light" ? "rgb(255, 255, 255)" : "rgb(10, 15, 28)");
      expect(m.glyph).not.toBeNull();
      // The path bounding box excludes half of its 4-unit stroke on each side.
      expect(m.glyph.width + 4).toBeGreaterThanOrEqual(24);
      expect(m.recordSize / (m.rootSize * .72)).toBeGreaterThanOrEqual(1.15);
      expect(m.recordSize / (m.rootSize * .72)).toBeLessThanOrEqual(1.20);
      expect(m.recordWhiteSpace).toBe("nowrap");
      expect(m.record.height).toBeLessThan(m.recordSize * 1.8);
      expect(m.record.right).toBeLessThanOrEqual(m.close.left);
      expect(Math.abs((m.record.top + m.record.bottom) / 2 - (m.close.top + m.close.bottom) / 2)).toBeLessThanOrEqual(2);
      expect(m.close.right).toBeLessThanOrEqual(size.width);
      expect(m.record.left).toBeGreaterThanOrEqual(m.head.left);
      const overlap = Math.min(m.close.right, m.title.right) > Math.max(m.close.left, m.title.left) &&
        Math.min(m.close.bottom, m.title.bottom) > Math.max(m.close.top, m.title.top);
      expect(overlap).toBe(false);
    }
  }
  await close.click();
  await expect(panel).toBeHidden();
});

test("Report Stay Away is a small secondary action at the bottom of pin details", async ({ page }) => {
  await mockApi(page, null, null, { role: "admin" });
  await unlock(page, { keepDrawerClosed: true });
  for (const size of [{ width: 390, height: 844 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(size);
    for (const theme of ["light", "night"]) {
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
        openPinDetails(DATA.pins[0]);
      }, theme);
      const btn = page.locator("#pinDetailsPanel .report-stay-away-btn");
      await expect(btn).toHaveCount(1);
      await expect(btn).toHaveText("Report Stay Away");
      await btn.scrollIntoViewIfNeeded();
      await expect(btn).toBeVisible();
      const m = await btn.evaluate(b => {
        const body = document.getElementById("pinDetailsBody");
        const cs = getComputedStyle(b);
        const r = b.getBoundingClientRect();
        return {
          last: body.lastElementChild?.classList.contains("pin-details-report-footer") && body.lastElementChild.contains(b),
          bg: cs.backgroundColor, color: cs.color, muted: getComputedStyle(document.documentElement).getPropertyValue("--muted").trim(),
          border: cs.borderTopWidth, width:r.width, height:r.height, font:parseFloat(cs.fontSize),
        };
      });
      expect(m.last).toBe(true);
      expect(m.bg).toBe("rgba(0, 0, 0, 0)");
      expect(m.border).toBe("0px");
      expect(m.color).toBe(theme === "light" ? "rgb(79, 90, 108)" : "rgb(154, 166, 186)");
      expect(m.width).toBeGreaterThanOrEqual(44);
      expect(m.height).toBeGreaterThanOrEqual(44);
      expect(m.font).toBeLessThan(16);
    }
  }
  await page.locator("#pinDetailsPanel .report-stay-away-btn").click();
  await expect(page.locator("#stayAwayConfirmModal")).toBeVisible();
  await page.locator("#stayAwayConfirmCancel").click();
  await expect(page.locator("#stayAwayConfirmModal")).toBeHidden();
});
