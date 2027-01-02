const { test, expect } = require("@playwright/test");
const { mockApi, closePinsDrawer, dismissLaunchSplash, acceptDisclaimerIfOpen, dismissRigWizardIfOpen } = require("./helpers");

const data = {
  pins: {
    updated_at: "2026-12-24T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [1, 2].map((n) => ({
      number: n, place: "Test Park " + n, region: "TX", color: "Blue", meaning: "Locations",
      status: "confirmed", fit_verified: true, lat: 31.0 + (n - 1) * 0.004, lon: -99.0,
      is_rv_park: true, site_type: "rv_park",
    })),
    btbt_pins: [{ number: 90, place: "BTBT Pullout", color: "Purple", meaning: "BTBT", status: "confirmed", lat: 31.0, lon: -98.995 }],
  },
  watched: {},
};
const coe = { parks: [{ id: "COE-9001", facility_id: "9001", name: "Test Corps Park", state: "TX", lat: 30.996, lon: -99.0, warnings: [] }] };

const layouts = [
  { name: "iPhone", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  { name: "tablet", viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true },
  { name: "desktop", viewport: { width: 1366, height: 900 }, hasTouch: false, isMobile: false },
];

for (const layout of layouts) {
  test.describe(layout.name, () => {
    test.use({ viewport: layout.viewport, hasTouch: layout.hasTouch, isMobile: layout.isMobile });
    for (const kind of ["pin", "btbt", "coe"]) {
      test("first drag keeps map view: " + kind, async ({ page }) => {
        await mockApi(page, data, coe, { role: "admin" });
        await page.route("https://pinmap-service.eugene-elder.workers.dev/auth/login", async (route) => {
          await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ token: "test-token", expires_at: Date.now() + 43200000, role: "admin", user: { id: "user-1", first_name: "Pat", last_name: "Tester", email: "admin@example.com", role: "admin" } }) });
        });
        let writes = 0;
        page.on("request", (req) => {
          if (req.method() !== "GET" && /recalc-moved|\/pin(?:\?|$)/.test(req.url())) writes++;
        });
        await page.goto("/app.html");
        await dismissLaunchSplash(page);
        await acceptDisclaimerIfOpen(page);
        await page.locator("#signInEmail").fill("admin@example.com");
        await page.locator("#signInPin").fill("1234");
        await page.locator("#signInSubmit").click();
        await page.locator("#app").waitFor({ state: "visible" });
        await dismissRigWizardIfOpen(page);
        await expect(page.locator("#mainLeaflet")).toBeVisible();
        await closePinsDrawer(page);
        await page.evaluate(async (kind) => {
          setEditMode(true);
          coeOn = true;
          if (!COE) await loadCoeParks(true);
          const target = kind === "coe" ? COE.parks[0] : kind === "btbt"
            ? allPins().find((p) => p.layer === "btbt") : DATA.pins[0];
          window.__target = target;
          // Put a neighboring pin directly over the target.
          const targetLat = kind === "coe" ? 30.996 : 31.0;
          const targetLon = kind === "btbt" ? -98.995 : -99.0;
          DATA.pins[1].lat = targetLat - 0.0001;
          DATA.pins[1].lon = targetLon;
          mainLeaflet.setView([31.001, -99.001], 12, { animate: false });
          renderMap();
        }, kind);
        await page.waitForTimeout(250);
        const before = await page.evaluate(() => {
          const c = mainLeaflet.getCenter();
          const view = { lat: c.lat, lon: c.lng, zoom: mainLeaflet.getZoom() };
          startMovePin(window.__target);
          return view;
        });
        const view = () => page.evaluate(() => {
          const c = mainLeaflet.getCenter();
          return { lat: c.lat, lon: c.lng, zoom: mainLeaflet.getZoom() };
        });
        const checkView = async () => {
          const v = await view();
          expect(v.lat).toBeCloseTo(before.lat, 7);
          expect(v.lon).toBeCloseTo(before.lon, 7);
          expect(v.zoom).toBe(before.zoom);
        };
        const pin = page.locator("#mainLeaflet .mpin.moving").first();
        await expect(pin).toBeVisible();
        await checkView();
        const box = await pin.boundingBox();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        if (layout.hasTouch) {
          const client = await page.context().newCDPSession(page);
          await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
          for (let i = 1; i <= 8; i++) await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + i * 6, y: y + i * 4 }] });
          await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        } else {
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + 48, y + 32, { steps: 8 });
          await page.mouse.up();
        }
        const delta = await page.evaluate(() => {
          const a = mainLeaflet.latLngToContainerPoint([movePinState.origLat, movePinState.origLon]);
          const b = mainLeaflet.latLngToContainerPoint([movePinState.lat, movePinState.lon]);
          return { x: b.x - a.x, y: b.y - a.y };
        });
        expect(Math.abs(delta.x - 48)).toBeLessThan(3);
        expect(Math.abs(delta.y - 32)).toBeLessThan(3);
        await checkView();
        if (kind === "coe") {
          const offscreen = await page.evaluate(() => {
            cancelMovePin();
            mainLeaflet.setView([35, -100], 10, { animate: false });
            const c = mainLeaflet.getCenter();
            startMovePin(window.__target);
            const n = mainLeaflet.getCenter();
            return { before: [c.lat, c.lng, mainLeaflet.getZoom()], after: [n.lat, n.lng, mainLeaflet.getZoom()], hint: document.getElementById("editToast").textContent };
          });
          expect(offscreen.after[0]).toBeCloseTo(offscreen.before[0], 7);
          expect(offscreen.after[1]).toBeCloseTo(offscreen.before[1], 7);
          expect(offscreen.after[2]).toBe(offscreen.before[2]);
          expect(offscreen.hint).toBe("Drag the pin, or tap the map to place it");
        }
        expect(writes).toBe(0);
      });
    }
  });
}
