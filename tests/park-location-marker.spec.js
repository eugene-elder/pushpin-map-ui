const { test, expect } = require("@playwright/test");
const h = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2027-01-02T00:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 952, place: "Fort Pickens Campground, Gulf Breeze, FL", region: "Florida",
        color: "yellow", meaning: "Unverified / Awaiting Review", status: "unverified",
        location_type: "public_campground", visibility: "public", lat: 30.32145, lon: -87.275667,
        is_rv_park: true,
        access_geometry: {
          status: "clear", entrance_lat: 30.32145, entrance_lon: -87.275667,
          route_segments: [{ kind: "approach", severity: "green", label: "From the highway", coords: [[30.318, -87.270], [30.320, -87.273], [30.32145, -87.275667]] }],
        },
      },
      {
        number: 36, place: "Pensacola Park", region: "Florida", color: "Blue", meaning: "Locations",
        status: "confirmed", fit_verified: true, location_type: "commercial_rv_park", visibility: "public",
        lat: 30.519894, lon: -87.325736, is_rv_park: true,
        access_geometry: {
          status: "clear", entrance_lat: 30.521, entrance_lon: -87.325736,
          route_segments: [{ kind: "approach", severity: "green", label: "From the highway", coords: [[30.522, -87.326], [30.521, -87.325736], [30.519894, -87.325736]] }],
        },
      },
      {
        number: 973, place: "Park without routes", region: "Florida", color: "green", meaning: "Locations",
        status: "unverified", location_type: "public_campground", visibility: "public",
        lat: 30.624328, lon: -87.605929, is_rv_park: true,
        access_geometry: { status: "clear", entrance_lat: 30.624328, entrance_lon: -87.605929 },
      },
    ],
  },
  watched: {},
};

for (const layout of [
  { name: "iPhone", width: 390, height: 844 },
  { name: "tablet", width: 820, height: 1180 },
  { name: "desktop", width: 1366, height: 1024 },
]) {
  for (const theme of ["day", "night"]) {
    test(layout.name + " " + theme + ": park maps show the saved pin", async ({ page }) => {
      await page.setViewportSize({ width: layout.width, height: layout.height });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await h.mockApi(page, DATA);
      await page.goto("/app.html");
      await h.dismissLaunchSplash(page);
      await h.acceptDisclaimerIfOpen(page);
      await page.locator("#signInEmail").fill("pat.driver@example.com");
      await page.locator("#signInPin").fill("1234");
      await h.acceptDisclaimerIfOpen(page);
      await page.locator("#signInSubmit").click();
      await page.locator("#app").waitFor({ state: "visible" });
      await h.dismissRigWizardIfOpen(page);
      await page.evaluate(t => { settings.theme = t; document.documentElement.dataset.theme = t; }, theme);

      for (const n of [952, 36, 973]) {
        await page.evaluate(async n => {
          if (parkMapFullscreen) exitParkMapFullscreen();
          const p = allPins().find(p => Number(p.number) === n);
          openPinDetails(p);
          showParkMap(p);
        }, n);
        await page.waitForTimeout(350);
        await expect(page.locator('#parkLeaflet .park-location-pin')).toHaveCount(1);
        await expect(page.locator('#parkLeaflet .park-location-pin')).toHaveAttribute("data-park-pin", "m" + n);

        await page.evaluate(() => enterParkMapFullscreen());
        await page.waitForTimeout(350);
        for (const layer of ["satellite", "street"]) {
          for (const zoom of [17, 18, 19, 20, 21]) {
            const result = await page.evaluate(({ n, layer, zoom }) => {
              const p = allPins().find(p => Number(p.number) === n);
              setParkBasemap(layer);
              parkLeaflet.setView([p.lat, p.lon], zoom, { animate: false });
              const nodes = [...document.querySelectorAll("#parkLeaflet .park-location-pin")];
              const node = nodes[0];
              const svg = node && node.querySelector("svg");
              const r = svg && svg.getBoundingClientRect();
              const box = document.getElementById("parkLeaflet").getBoundingClientRect();
              const point = parkLeaflet.latLngToContainerPoint([p.lat, p.lon]);
              return {
                count: nodes.length, key: node && node.dataset.parkPin,
                visible: !!(svg && r.width > 10 && r.height > 10 && getComputedStyle(svg).visibility !== "hidden" && getComputedStyle(svg).opacity !== "0"),
                dx: r ? Math.abs(r.left + r.width / 2 - (box.left + point.x + parseFloat(getComputedStyle(document.getElementById("parkLeaflet")).borderLeftWidth || 0))) : 999,
                dy: r ? Math.abs(r.bottom - (box.top + point.y + parseFloat(getComputedStyle(document.getElementById("parkLeaflet")).borderTopWidth || 0))) : 999,
              };
            }, { n, layer, zoom });
            expect(result.count).toBe(1);
            expect(result.key).toBe("m" + n);
            expect(result.visible).toBe(true);
            expect(result.dx).toBeLessThan(3);
            expect(result.dy).toBeLessThan(3);
          }
        }
      }

      await page.evaluate(() => {
        turningOverlaysOn = false;
        drawParkOverlays(allPins().find(p => Number(p.number) === 952));
      });
      await expect(page.locator("#parkLeaflet .park-location-pin")).toHaveCount(1);
      await page.evaluate(() => {
        turningOverlaysOn = true;
        exitParkMapFullscreen();
        closePinDetails();
      });
      const info = await page.evaluate(() => {
        const buttons = [...document.querySelectorAll(".info-i")].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden");
        const overlaps = [];
        for (let i = 0; i < buttons.length; i++) {
          for (let j = i + 1; j < buttons.length; j++) {
            const a = buttons[i].getBoundingClientRect(), b = buttons[j].getBoundingClientRect();
            if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push([buttons[i].id, buttons[j].id]);
          }
        }
        return { total: document.querySelectorAll(".info-i").length, overlaps };
      });
      expect(info.total).toBeGreaterThan(0);
      expect(info.overlaps).toEqual([]);
      await page.evaluate(() => hideParkMap());
      await expect(page.locator("#parkLeaflet .park-location-pin")).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }
}
