const { test, expect } = require("@playwright/test");
const { mockApi, dismissLaunchSplash, acceptDisclaimerIfOpen } = require("./helpers");

const TEST_DATA = {
  pins: {
    updated_at: "2027-01-01T19:15:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Green", hex: "#16a34a", meaning: "Campground" },
    ],
    pins: [
      {
        number: 830,
        place: "Lake Jackson RV Park at Florala, Florala, AL",
        region: "AL",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        verified_by: "park_listing",
        verified_at: "2026-12-28T16:09:25Z",
        last_verified_at: "2026-12-28T16:09:25Z",
        verified_reason: "The park's own published specs list pull-through sites long enough for big rigs.",
        fit_basis: "Published 80 ft pull-through sites; v2.2 approaches & bridges clear",
        website: "https://www.alapark.com/parks/lake-jackson-rv-park-at-florala",
        lat: 31.001,
        lon: -86.322,
        is_rv_park: true,
        primary: { max_ft: "80 ft pull-through sites", date_added: "2026-12-27" },
        hdt_videos: [
          { title: "Lake Jackson Walkthrough", url: "https://www.youtube.com/watch?v=vid830a", video_id: "vid830a", channel: "Big Truck Big Travels" },
          { title: "Florala Approach", url: "https://www.youtube.com/watch?v=vid830b", video_id: "vid830b", channel: "Big Truck Big Travels" },
        ],
        access_geometry: {
          status: "tight",
          entrance_lat: 31.0012,
          entrance_lon: -86.3222,
          route_segments: [
            {
              kind: "approach",
              severity: "amber",
              direction: "southwestbound",
              highway: "US-331",
              distance_mi: 0.52,
              label: "From US-331 Southwestbound",
              coords: [[31.005, -86.318], [31.002, -86.321], [31.0012, -86.3222]],
              note: "Turn right into the park entrance.",
            },
          ],
          swept_path: {
            tight_turns: [
              {
                lat: 31.002,
                lon: -86.321,
                radius_ft: 38,
                severity: "tight",
                approach_index: 0,
                approach_label: "From US-331 Southwestbound",
                reason: "Tight entrance corner",
              },
            ],
          },
        },
      },
      {
        number: 831,
        place: "Nearby Sister Resort, Florala, AL",
        region: "AL",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        verified_by: "human",
        verified_at: "2026-12-30T12:00:00Z",
        verified_reason: "Eugene confirmed 90 ft pull-throughs and wide approach.",
        fit_basis: "Published 90 ft pull-through sites",
        lat: 31.03,
        lon: -86.31,
        is_rv_park: true,
        primary: { max_ft: "90 ft pull-through sites" },
      },
      {
        number: 832,
        place: "AI Checked Campground, AL",
        region: "AL",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        verified_by: "ai",
        verified_at: "2026-12-29T14:36:42Z",
        verified_reason: "Wide paved entrance and 85 ft pull-throughs confirmed on satellite.",
        lat: 31.06,
        lon: -86.30,
        is_rv_park: true,
        primary: { max_ft: "85 ft" },
      },
      {
        number: 833,
        place: "Unverified Spot With False Flag, AL",
        region: "AL",
        color: "Blue",
        meaning: "Locations",
        status: "unverified",
        fit_verified: false,
        lat: 31.09,
        lon: -86.29,
        is_rv_park: true,
      },
      {
        number: 834,
        place: "Real Too Small Park, AL",
        region: "AL",
        color: "Blue",
        meaning: "Locations",
        status: "no verified fit",
        fit_verified: false,
        lat: 31.12,
        lon: -86.28,
        is_rv_park: true,
        primary: { max_ft: "45 ft" },
      },
    ],
  },
  watched: { vid830a: { watched: true } },
};

async function setupRoutes(page) {
  await mockApi(page, TEST_DATA, null, { role: "admin" });
  await page.route("**/auth/login", async (route) => {
    const reqBody = route.request().postDataJSON() || {};
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        token: "test-token",
        expires_at: Date.now() + 12 * 60 * 60 * 1000,
        role: "admin",
        user: { id: "admin-1", first_name: "Admin", last_name: "User", email: reqBody.email || "admin@example.com", role: "admin" },
      }),
    });
  });
  await page.route("**/admin/held-review**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], total: 0, undecided_count: 0 }) });
  });
  await page.route("**/admin/pins/confirm", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, verified_by: "human", verified_at: "2027-01-01T20:00:00Z", verified_reason: "Admin confirmed." }),
    });
  });
  await page.route("**/watched**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
}

const VIEWPORTS = [
  { name: "desktop", viewport: { width: 1366, height: 900 } },
  { name: "tablet", viewport: { width: 1024, height: 768 } },
  { name: "iphone", viewport: { width: 390, height: 844 } },
];

for (const theme of ["day", "night"]) {
  for (const vp of VIEWPORTS) {
    test(`SSB-247 full bundle [${vp.name} / ${theme}]`, async ({ page }) => {
      await page.setViewportSize(vp.viewport);
      await setupRoutes(page);
      await page.goto("/app.html");
      await dismissLaunchSplash(page);
      await acceptDisclaimerIfOpen(page);
      await page.locator("#signInPin").waitFor({ state: "visible" });
      if (await page.locator("#signInEmail").isVisible().catch(() => false)) {
        await page.locator("#signInEmail").fill("admin@example.com");
      }
      await page.locator("#signInPin").fill("1234");
      await acceptDisclaimerIfOpen(page);
      await page.locator("#signInSubmit").click();
      await page.locator("#app").waitFor({ state: "visible" });
      const wizSkip = page.locator("#wizSkip");
      if (await wizSkip.isVisible().catch(() => false)) await wizSkip.click();

      // Apply theme
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
      }, theme);

      // 1. Upper-left button always reads "Filters (N)"
      const toggle = page.locator("#pinsDrawerToggle");
      await expect(toggle).toContainText(/Filters\s*\(\d+\)/);
      await toggle.click();
      await expect(toggle).toContainText(/Filters\s*\(\d+\)/);

      // 2. Public Status filter has ONE "Verified" switch (no Admin confirmed / AI checked / Park listing)
      const statusTexts = await page.locator("#mapStatusFilters .lg-label").allTextContents();
      expect(statusTexts.some((t) => t.trim() === "Verified")).toBeTruthy();
      expect(statusTexts.some((t) => /Admin confirmed|AI checked|Park listing|Park specs/i.test(t))).toBeFalsy();

      // 3. No Fit / Too Small count is 1 (only Real Too Small Park, NOT Unverified Spot With False Flag)
      const noFitRow = page.locator('#mapStatusFilters .map-filter-opt:has(input[value="no verified fit"])');
      await expect(noFitRow).toContainText("(1)");

      // 4. All & Clear buttons on Location Type and YouTube channels
      await expect(page.locator("#legendAllBtn")).toHaveText("All");
      await expect(page.locator("#legendNoneBtn")).toHaveText("Clear");
      await expect(page.locator("#srcAll")).toHaveText("All");
      await expect(page.locator("#srcClear")).toHaveText("Clear");

      // 5. Startup Status setting includes Verified (value="confirmed")
      const startStatusOpts = await page.locator("#setStartStatus option").evaluateAll((els) =>
        els.map((e) => ({ value: e.value, text: e.textContent.trim() }))
      );
      expect(startStatusOpts.some((o) => o.value === "confirmed" && o.text === "Verified")).toBeTruthy();
      expect(startStatusOpts.some((o) => ["human", "ai", "park_listing"].includes(o.value))).toBeFalsy();

      // 6. Info (i) buttons check: no orphaned or overlapping visible info buttons
      const infoIssues = await page.evaluate(() => {
        const btns = [...document.querySelectorAll("button.info-i")].filter((b) => {
          const r = b.getBoundingClientRect();
          const cs = getComputedStyle(b);
          return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
        });
        const issues = [];
        for (let i = 0; i < btns.length; i++) {
          const r1 = btns[i].getBoundingClientRect();
          if (!btns[i].getAttribute("aria-label")) issues.push("missing aria-label on " + btns[i].id);
          for (let j = i + 1; j < btns.length; j++) {
            const r2 = btns[j].getBoundingClientRect();
            const overlap = !(r1.right <= r2.left || r2.right <= r1.left || r1.bottom <= r2.top || r2.bottom <= r1.top);
            if (overlap) issues.push("overlap: " + btns[i].id + " & " + btns[j].id);
          }
        }
        return issues;
      });
      expect(infoIssues).toEqual([]);

      // Close drawer before opening Pin 830
      await toggle.click();

      // 7. Open Pin 830 directly and verify Pin Detail items
      await page.evaluate(() => {
        const p = allPins().find((x) => Number(x.number) === 830);
        openPinDetails(p);
      });
      const panel = page.locator("#pinDetailsPanel");
      await expect(panel).toBeVisible();

      // 7a. Park Website button at VERY TOP, linked once only
      const topWebBtn = panel.locator(".pin-top-website-btn");
      await expect(topWebBtn).toBeVisible();
      await expect(topWebBtn).toHaveText("Park Website");
      await expect(topWebBtn).toHaveAttribute("href", "https://www.alapark.com/parks/lake-jackson-rv-park-at-florala");
      await expect(topWebBtn).toHaveAttribute("target", "_blank");
      const allSiteLinks = await panel.locator('a[href="https://www.alapark.com/parks/lake-jackson-rv-park-at-florala"]').count();
      expect(allSiteLinks).toBe(1);

      // 7b. Pin 830 Park specs date + short spec
      const verifLine = panel.locator(".pin-verified-line");
      await expect(verifLine).toContainText("Park specs");
      await expect(verifLine).toContainText("Dec 28, 2026");
      await expect(verifLine).toContainText("Published 80 ft pull-through sites");
      await expect(verifLine).not.toContainText("Eugene");

      // 7c. YouTube Videos parent checkbox updates live
      const parentCb = panel.locator("#pinVideosParentCb");
      await expect(parentCb).toBeVisible();
      await expect(parentCb).not.toBeChecked(); // only 1 of 2 watched
      const vidSec = panel.locator('.pin-sec[data-section="videos"]');
      const vidBtn = vidSec.locator(".pin-sec-h");
      if ((await vidBtn.getAttribute("aria-expanded")) !== "true") await vidBtn.click();
      if (!(await panel.locator("#w_vid830a").isChecked())) await panel.locator("#w_vid830a").click();
      await panel.locator("#w_vid830b").click();
      await expect(parentCb).toBeChecked(); // now all 2 watched!
      await panel.locator("#w_vid830a").click();
      await expect(parentCb).not.toBeChecked(); // unwatched -> unchecked!

      // 7d. View Route button inside Rig Fit section -> opens Satellite View Approach tab (NOT pinNavShowPanel) + Tight turn pill visible
      const fitSec = panel.locator('.pin-sec[data-section="fit"]');
      const fitBtn = fitSec.locator(".pin-sec-h");
      if ((await fitBtn.getAttribute("aria-expanded")) !== "true") await fitBtn.click();
      const viewRouteBtn = fitSec.locator(".pin-fit-view-route-btn");
      await expect(viewRouteBtn).toBeVisible();
      await expect(viewRouteBtn).toHaveText("View Route");
      await viewRouteBtn.click();
      await expect(panel.locator("#satTabSnapshot")).toHaveAttribute("aria-selected", "true");
      await expect(page.locator("#pinNavPanel")).toBeHidden();
      const tightMarker = page.locator("#parkLeaflet .tight-turn-marker");
      await expect(tightMarker.first()).toBeVisible();
      await expect(tightMarker.first()).toContainText("Tight turn");

      // 7e. Single click on bottom-of-detail satellite map opens fullscreen & shows Last updated ... (#830)
      await page.locator("#parkLeaflet").scrollIntoViewIfNeeded();
      await page.locator("#parkLeaflet").click({ position: { x: 160, y: 120 } });
      await expect(page.locator("#parkMapPanel")).toHaveClass(/park-map-fullscreen/);
      await expect(page.locator("#parkMapFsUpdated")).toBeVisible();
      await expect(page.locator("#parkMapFsUpdated")).toContainText(/Last updated .*\(#830\)/);
      await page.locator("#parkMapExitFullscreen").click();
      await expect(page.locator("#parkMapPanel")).not.toHaveClass(/park-map-fullscreen/);

      // 7f. Nearby locations: space before # + record number, pill centered with mileage on next line, single-click opens nearby pin
      const nbRow = panel.locator(".pin-details-nearby .nb-row").first();
      await expect(nbRow).toBeVisible();
      await expect(nbRow.locator(".nb-rec-num")).toHaveText(/ #\d+/);
      await expect(nbRow.locator(".nb-meta-line .badge")).toBeVisible();
      await expect(nbRow.locator(".nb-meta-line .nb-dist")).toBeVisible();
      // Single click opens Nearby Sister Resort (#831)
      await nbRow.click();
      await expect(panel).toContainText("Nearby Sister Resort");
      // Verify #831 hides "Eugene" and shows "Admin confirmed" + "Park specs"
      await expect(panel.locator(".pin-verified-line")).toContainText("Admin confirmed");
      await expect(panel.locator(".pin-verified-line")).not.toContainText("Eugene");
      // Verify #831 has no website -> Park Website button hidden
      await expect(panel.locator(".pin-top-website-btn")).toHaveCount(0);

      // 8. Profile combined rig length overrides Verified / No Fit dynamically (set to 85 ft -> Pin 830 with 80 ft max becomes No Fit!)
      await page.evaluate(() => {
        updateSetting("rigLengthFt", 85);
      });
      const fitCheck85 = await page.evaluate(() => {
        const p830 = allPins().find((x) => Number(x.number) === 830);
        const p831 = allPins().find((x) => Number(x.number) === 831);
        return {
          p830Verified: statusMatches(p830, "confirmed"),
          p830NoFit: pinIsNoFit(p830),
          p831Verified: statusMatches(p831, "confirmed"),
        };
      });
      expect(fitCheck85).toEqual({ p830Verified: false, p830NoFit: true, p831Verified: true });

      // 9. Admin-only "Admin confirmed" queue inside Held for Review
      await page.evaluate(() => {
        if (typeof openHeldReviewList === "function") openHeldReviewList();
        else if ($("menuHeldReview")) $("menuHeldReview").click();
      });
      await expect(page.locator("#heldReviewScreen")).toBeVisible();
      await page.locator("#heldViewTabAdminConfirm").click();
      const queueList = page.locator("#adminConfirmQueueList");
      await expect(queueList).toBeVisible();
      await expect(queueList).toContainText("AI Checked Campground");
      // Confirming drops it off the queue
      await queueList.locator(".admin-confirm-btn").first().click();
      await expect(queueList).not.toContainText("AI Checked Campground");
    });
  }
}
