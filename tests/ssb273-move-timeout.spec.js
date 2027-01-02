const { test, expect } = require("@playwright/test");
const h = require("./helpers");

const layouts = [
  ["iPhone", { width: 390, height: 844 }],
  ["tablet", { width: 820, height: 1180 }],
  ["desktop", { width: 1366, height: 1024 }],
];
const API = "https://pinmap-service.eugene-elder.workers.dev";

for (const [name, viewport] of layouts) {
  for (const theme of ["day", "night"]) {
    test(name + " " + theme + ": timed-out move steps explain background work and update", async ({ page }) => {
      await page.setViewportSize(viewport);
      const errors = h.attachConsoleGuard(page);
      const missingResources = [];
      page.on('response', r => { if (r.status() >= 400) missingResources.push(r.status() + ' ' + new URL(r.url()).pathname); });
      await h.mockApi(page, null, null, { role: "admin" });
      await page.route(API + "/auth/login", route => {
        const b = route.request().postDataJSON() || {};
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
          token: "test-token", expires_at: Date.now() + 43200000, role: "admin",
          user: { id: "admin-1", first_name: "Admin", last_name: "User", email: b.email || null, role: "admin" }
        }) });
      });
      await page.addInitScript(() => {
        setInterval(() => { const e = document.getElementById("signInEmail"); if (e && !e.value) e.value = "admin@example.com"; }, 100);
      });

      let phase = "pending";
      let polls = 0;
      await page.route(API + "/admin/pins/data-status**", async route => {
        polls++;
        const done = s => ({ step: s, state: "done", from_previous_spot: false, missing: null });
        const waiting = s => ({ step: s, state: "retrying", from_previous_spot: true, missing: "not finished" });
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
          ok: true, collection: "pins", pin_key: "251", lat: 31.523029, lon: -94.695749,
          last_move: { job_id: phase === "newer" ? "another-job" : "job-251", lat: 31.523029, lon: -94.695749 },
          steps: [
            phase === "pending" ? waiting("routes") : done("routes"),
            phase === "all" || phase === "newer" ? done("bridges") : waiting("bridges")
          ]
        }) });
      });

      await page.clock.install();
      await h.unlock(page, { keepDrawerClosed: true });
      const beforeInfo = await page.evaluate(t => {
        document.documentElement.dataset.theme = t;
        return Array.from(document.querySelectorAll(".info-i")).map(e => e.dataset.infoTitle || e.getAttribute("aria-label") || "");
      }, theme);

      await page.evaluate(t => {
        document.documentElement.dataset.theme = t;
        const state = { collection: "pins", number: 251, lat: 31.523029, lon: -94.695749, moved: true };
        movePinRecalc = { state, dismissed: false, completed: false, failed: false };
        openMovePinRecalcModal();
        handleMovePinRecalcEvent(state, { event: "step", data: { step: "satellite", status: "done", summary: "Satellite image refreshed for the confirmed location.", panel: "done" } });
        for (const [step, label] of [["routes", "Highway approaches and swept path"], ["bridges", "Bridge clearances and weight limits"]]) {
          const summary = label + " timed out; left for background review.";
          handleMovePinRecalcEvent(state, { event: "step", data: {
            step, status: "skipped", summary, panel: "background",
            user_text: step === "routes" ? "Highway approaches: finishing in the background, check back shortly" : "...",
            admin_detail: { result: "timed out", message: summary, reason: "The check ran out of time before the data service answered.", error: { message: "Timed out" } }
          } });
        }
      }, theme);

      const row = step => page.locator('#movePinRecalcList .move-recalc-row[data-step="' + step + '"]');
      for (const step of ["routes", "bridges"]) {
        await expect(row(step).locator(".move-recalc-summary")).toHaveText("Taking longer — finishing in the background");
        await expect(row(step)).toHaveAttribute("data-status", "background");
        const icon = await row(step).locator(".move-recalc-icon").textContent();
        expect(icon).not.toMatch(/\.\.\.|…|✓/);
      }
      await expect(row("satellite").locator(".move-recalc-icon")).toHaveText("✓");

      await page.evaluate(() => {
        const state = movePinRecalc.state;
        // Keep this targeted test focused on the panel and its polling.
        finishMovePinRecalcComplete = async () => { movePinRecalc.completed = true; };
        reloadPinsAfterMoveRecalc = async () => {};
        refreshMovedPinGeometry = async () => { window.__refreshed = (window.__refreshed || 0) + 1; };
        handleMovePinRecalcEvent(state, { event: "complete", data: {
          committed: true, job_id: "job-251", pin: { number: 251, lat: 31.523029, lon: -94.695749 }
        } });
      });

      await page.clock.runFor(10100);
      await expect.poll(() => polls).toBe(1);
      await expect(row("routes")).toHaveAttribute("data-status", "background");

      phase = "routes";
      await page.clock.runFor(10100);
      await expect(row("routes")).toHaveAttribute("data-status", "done");
      await expect(row("routes").locator(".move-recalc-icon")).toHaveText("✓");
      await expect(row("routes").locator(".move-recalc-summary")).toHaveText("Highway approaches and turn checks are finished.");
      await expect(row("routes").locator(".move-recalc-admin")).toHaveCount(0);
      await expect(row("bridges")).toHaveAttribute("data-status", "background");

      const check = await page.evaluate(() => {
        const modal = document.getElementById("movePinRecalcModal");
        const m = modal.getBoundingClientRect();
        const rows = Array.from(modal.querySelectorAll(".move-recalc-row")).map(r => {
          const a = r.getBoundingClientRect();
          const icon = r.querySelector(".move-recalc-icon").getBoundingClientRect();
          const label = r.querySelector(".move-recalc-label").getBoundingClientRect();
          return { left: a.left, right: a.right, overflow: r.scrollWidth - r.clientWidth, overlap: icon.right - label.left,
            color: getComputedStyle(r.querySelector(".move-recalc-summary")).color,
            background: getComputedStyle(r).backgroundColor };
        });
        return {
          modal: { left: m.left, right: m.right }, rows,
          info: Array.from(document.querySelectorAll(".info-i")).map(e => e.dataset.infoTitle || e.getAttribute("aria-label") || ""),
          orphaned: typeof cleanupInfoButtons === "function" ? cleanupInfoButtons() : []
        };
      });
      expect(check.modal.left).toBeGreaterThanOrEqual(0);
      expect(check.modal.right).toBeLessThanOrEqual(viewport.width + 1);
      for (const r of check.rows) {
        expect(r.left).toBeGreaterThanOrEqual(check.modal.left);
        expect(r.right).toBeLessThanOrEqual(check.modal.right + 1);
        expect(r.overflow).toBeLessThanOrEqual(1);
        expect(r.overlap).toBeLessThanOrEqual(1);
        expect(r.color).not.toBe(r.background);
      }
      expect(check.info).toEqual(beforeInfo);
      expect(check.orphaned).toEqual([]);

      phase = "all";
      await page.clock.runFor(10100);
      await expect(row("bridges")).toHaveAttribute("data-status", "done");
      await expect(row("bridges").locator(".move-recalc-summary")).toHaveText("Bridge clearance and weight check is finished.");
      const finishedPolls = polls;
      await page.clock.runFor(20100);
      expect(polls).toBe(finishedPolls);

      await page.evaluate(() => {
        openMovePinRecalcModal();
        const state = movePinRecalc.state;
        updateMovePinRecalcStep("routes", "skipped", "Highway approaches could not be completed.", { panel: "background", user_text: "..." });
        startMoveBackgroundPoll(state, { committed: true, job_id: "job-251", pin: { lat: 31.523029, lon: -94.695749 } });
      });
      await expect(row("routes").locator(".move-recalc-summary")).toHaveText("Finishing in the background — check back shortly");
      phase = "newer";
      const p0 = polls;
      await page.clock.runFor(10100);
      await expect.poll(() => polls).toBe(p0 + 1);
      await expect(row("routes")).toHaveAttribute("data-status", "background");

      await page.evaluate(() => closeMovePinRecalcModal());
      const closedPolls = polls;
      await page.clock.runFor(30100);
      expect(polls).toBe(closedPolls);
      expect(errors.filter(e => !e.includes("Failed to load resource: the server responded with a status of 404"))).toEqual([]);
      expect(missingResources.filter(r => /data-status|recalc|app\.html|index\.html/.test(r))).toEqual([]);
    });
  }
}
