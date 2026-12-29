const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  openSettings,
  attachConsoleGuard,
  useOutlineMap,
  closePinsDrawer,
  openPinsDrawer,
  revealMapPin,
  ensureCoeLayerOn,
} = require("./helpers");

function yt(id, title, channel, published) {
  return {
    id,
    title,
    url: "https://www.youtube.com/watch?v=" + id,
    channel,
    published,
  };
}

const B70_VIDEOS = [
  yt("b70vid00001", "Port Aransas ferry approach", "Big Rig Texan", "2026-10-01T12:00:00Z"),
  yt("b70vid00002", "Port Aransas pad walkthrough", "Big Rig Texan", "2026-10-08T12:00:00Z"),
  yt("b70vid00003", "Port Aransas night arrival", "Big Rig Texan", "2026-10-15T12:00:00Z"),
  yt("b70vid00004", "Port Aransas exit squeeze", "Big Rig Texan", "2026-10-22T12:00:00Z"),
];

const FIVE_VIDEOS = [
  yt("fivevid0001", "Gulf stop video one", "HDT Miles", "2026-09-01T12:00:00Z"),
  yt("fivevid0002", "Gulf stop video two", "HDT Miles", "2026-09-02T12:00:00Z"),
  yt("fivevid0003", "Gulf stop video three", "HDT Miles", "2026-09-03T12:00:00Z"),
  yt("fivevid0004", "Gulf stop video four", "HDT Miles", "2026-09-04T12:00:00Z"),
  yt("fivevid0005", "Gulf stop video five", "HDT Miles", "2026-09-05T12:00:00Z"),
];

const DATA = {
  pins: {
    updated_at: "2026-12-25T12:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Purple", hex: "#6d28d9", meaning: "BTBT" },
    ],
    pins: [
      {
        number: 12,
        place: "Five Video Gulf Stop",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        hookups: { electric: "50A", water: true, sewer: "at_site" },
        hdt_videos: FIVE_VIDEOS,
      },
      {
        number: 13,
        place: "Quiet Empty Stop",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.35,
        lon: -98.7,
        is_rv_park: true,
        hookups: { electric: "30A", water: true, sewer: "none" },
      },
    ],
    btbt_pins: [
      {
        number: 70,
        place: "B70 Port Aransas",
        region: "TX",
        color: "Purple",
        meaning: "BTBT",
        status: "confirmed",
        fit_verified: true,
        lat: 27.83,
        lon: -97.06,
        hdt_videos: B70_VIDEOS,
      },
    ],
  },
  watched: {},
  personal_pins: [],
};

const COE = {
  parks: [
    {
      id: "COE-VID1",
      facility_id: "VID1",
      name: "Video COE Park",
      state: "TX",
      lake_or_project: "Test Lake",
      lat: 31.4,
      lon: -97.1,
      phone: "(512) 555-0140",
      status: "open",
      status_label: "Open",
      sites_45_plus: 4,
      sites_70_plus: 1,
      hookups: { electric: "50A", water: true, sewer: "at_site" },
      hdt_videos: [
        yt("coevid00001", "COE lake loop tour", "Corps Camping", "2026-08-12T12:00:00Z"),
        yt("coevid00002", "COE gatehouse clearance", "Corps Camping", "2026-08-19T12:00:00Z"),
      ],
    },
  ],
};

async function boot(page, opts = {}) {
  const errors = attachConsoleGuard(page);
  const writes = [];
  page.on("request", (req) => {
    if (req.method() === "PATCH" && req.url().includes("/preferences")) {
      writes.push(req.postDataJSON() || {});
    }
  });
  if (opts.viewport) await page.setViewportSize(opts.viewport);
  await mockApi(page, DATA, COE, { role: "viewer" });
  await unlock(page, { keepDrawerClosed: true });
  await useOutlineMap(page);
  await closePinsDrawer(page);
  if (opts.theme) {
    await openSettings(page);
    await page.locator("#setTheme").selectOption(opts.theme);
    await page.locator("#setClose").click();
    await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
  }
  await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.10");
  return { errors, writes };
}

async function openPin(page, key) {
  await revealMapPin(page, key);
  await page.locator(`.mpin[data-key="${key}"]`).click();
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  return panel;
}

async function openCoe(page) {
  await openPinsDrawer(page);
  await ensureCoeLayerOn(page);
  await closePinsDrawer(page);
  await page.evaluate(() => {
    const park = (typeof coeParks === "function" ? coeParks() : [])[0];
    if (!park) throw new Error("COE park missing");
    openPinDetails(park);
  });
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  return panel;
}

test.describe("HDT Pin Map v2026.12.28.10 Pin Details Videos section", () => {
  test("Videos sits under hookup badges, opens by default, and lists every video with YouTube links", async ({ page }) => {
    const { errors } = await boot(page, { viewport: { width: 1366, height: 1024 } });
    const panel = await openPin(page, "m12");
    const videos = panel.locator('.pin-sec[data-section="videos"]');
    const weight = panel.locator('.pin-sec[data-section="weight"]');
    const fit = panel.locator('.pin-sec[data-section="fit"]');
    const approach = panel.locator('.pin-sec[data-section="approach"]');
    const park = panel.locator('.pin-sec[data-section="park"]');
    await expect(videos.locator(".pin-sec-h")).toContainText("Videos (5)");
    await expect(videos).toHaveClass(/open/);
    await expect(videos.locator(".pin-sec-h")).toHaveAttribute("aria-expanded", "true");

    const order = await panel.evaluate(() => {
      const hooks = document.querySelector("#pinDetailsPanel .hookups-block");
      const secs = [...document.querySelectorAll("#pinDetailsPanel .pin-details-left .pin-sec")].map((el) => el.dataset.section);
      return {
        secs,
        hooksBottom: hooks ? hooks.getBoundingClientRect().bottom : 0,
        videosTop: document.querySelector('#pinDetailsPanel .pin-sec[data-section="videos"]').getBoundingClientRect().top,
        weightTop: document.querySelector('#pinDetailsPanel .pin-sec[data-section="weight"]').getBoundingClientRect().top,
      };
    });
    expect(order.secs).toEqual(["videos", "weight", "fit", "approach", "park", "fees"]);
    expect(order.hooksBottom).toBeGreaterThan(0);
    expect(order.videosTop).toBeGreaterThan(order.hooksBottom - 1);
    expect(order.weightTop).toBeGreaterThan(order.videosTop);

    await expect(videos.locator(".vid")).toHaveCount(5);
    for (const video of FIVE_VIDEOS) {
      const row = videos.locator(".vid").filter({ hasText: video.title });
      await expect(row).toHaveCount(1);
      const link = row.locator(".t a");
      await expect(link).toHaveAttribute("href", video.url);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(row.locator(".small").first()).toContainText(video.channel);
      await expect(row.locator(".vid-channel")).toHaveText(video.channel);
      await expect(row.locator('input[type="checkbox"]')).toBeVisible();
      await expect(row.locator("label")).toContainText("Watched");
    }
    const dateText = await videos.locator(".vid .small").first().textContent();
    expect(dateText).toMatch(/HDT Miles/);
    expect(dateText).toMatch(/2026|Sep|Sept/);

    await park.locator(".pin-sec-h").click();
    await expect(park).toHaveClass(/open/);
    for (const video of FIVE_VIDEOS) {
      await expect(park).not.toContainText(video.title);
    }
    await expect(park.locator("ul li")).toHaveCount(0);
    await expect(weight).toBeVisible();
    await expect(fit).toBeVisible();
    await expect(approach).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("B70 Port Aransas shows all 4 BTBT videos and watched checkbox syncs to the account", async ({ page }) => {
    const { errors, writes } = await boot(page);
    const panel = await openPin(page, "b70");
    const videos = panel.locator('.pin-sec[data-section="videos"]');
    await expect(panel).toContainText("B70 Port Aransas");
    await expect(videos).toHaveClass(/open/);
    await expect(videos.locator(".vid")).toHaveCount(4);
    for (const video of B70_VIDEOS) {
      const row = videos.locator(".vid").filter({ hasText: video.title });
      await expect(row.locator(".t a")).toHaveAttribute("href", video.url);
      await expect(row).toContainText("Big Rig Texan");
    }
    const park = panel.locator('.pin-sec[data-section="park"]');
    await park.locator(".pin-sec-h").click();
    for (const video of B70_VIDEOS) {
      await expect(park).not.toContainText(video.title);
    }

    const first = videos.locator(".vid").filter({ hasText: B70_VIDEOS[0].title });
    await first.locator('input[type="checkbox"]').check();
    await expect(first).toHaveClass(/done/);
    await expect.poll(() => writes.some((body) => {
      const prefs = body.preferences && typeof body.preferences === "object" ? body.preferences : body;
      return Array.isArray(prefs.watched_videos) && prefs.watched_videos.includes(B70_VIDEOS[0].id);
    })).toBeTruthy();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("COE Pin Details keep videos in the Videos section and out of Park Info", async ({ page }) => {
    const { errors } = await boot(page);
    const panel = await openCoe(page);
    await expect(panel).toContainText("Video COE Park");
    const videos = panel.locator('.pin-sec[data-section="videos"]');
    const park = panel.locator('.pin-sec[data-section="park"]');
    await expect(videos.locator(".pin-sec-h")).toContainText("Videos (2)");
    await expect(videos).toHaveClass(/open/);
    await expect(videos.locator(".vid")).toHaveCount(2);
    await expect(videos.locator(".t a").first()).toHaveAttribute("href", "https://www.youtube.com/watch?v=coevid00001");
    await expect(videos).toContainText("Corps Camping");
    await expect(videos.locator('input[type="checkbox"]')).toHaveCount(2);
    await expect(park).toHaveClass(/open/);
    await expect(park).not.toContainText("COE lake loop tour");
    await expect(park).not.toContainText("COE gatehouse clearance");
    await expect(park).not.toContainText("HDT videos");
    const secs = await panel.locator(".pin-details-left .pin-sec").evaluateAll((nodes) => nodes.map((n) => n.dataset.section));
    expect(secs[0]).toBe("videos");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("pins with no videos keep the Videos section collapsed and show No videos yet", async ({ page }) => {
    const { errors } = await boot(page);
    const panel = await openPin(page, "m13");
    const videos = panel.locator('.pin-sec[data-section="videos"]');
    await expect(videos.locator(".pin-sec-h")).toContainText("Videos (0)");
    await expect(videos).toHaveClass(/collapsed/);
    await expect(videos.locator(".pin-sec-h")).toHaveAttribute("aria-expanded", "false");
    await expect(videos.locator(".pin-details-videos-empty")).toBeHidden();
    await videos.locator(".pin-sec-h").click();
    await expect(videos).toHaveClass(/open/);
    await expect(videos.locator(".pin-details-videos-empty")).toHaveText("No videos yet");
    await expect(videos.locator(".vid")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Day and Night themes keep Videos card boundaries readable", async ({ page }) => {
    const { errors } = await boot(page);
    for (const theme of ["day", "night"]) {
      await openSettings(page);
      await page.locator("#setTheme").selectOption(theme);
      await page.locator("#setClose").click();
      await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const panel = await openPin(page, "m12");
      const videos = panel.locator('.pin-sec[data-section="videos"]');
      await expect(videos).toHaveClass(/open/);
      const style = await videos.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { border: cs.borderTopWidth, radius: cs.borderRadius, bg: cs.backgroundColor };
      });
      expect(parseFloat(style.border)).toBeGreaterThanOrEqual(2);
      expect(style.radius).not.toBe("0px");
      expect(style.bg).not.toBe("rgba(0, 0, 0, 0)");
      await expect(videos.locator(".vid")).toHaveCount(5);
    }
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("watched label stays on one line and video cards show a clean YouTube channel name", async ({ page }) => {
    const mixed = {
      pins: {
        updated_at: "2026-12-28T12:00:00Z",
        legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
        pins: [
          {
            number: 12,
            place: "Five Video Gulf Stop",
            region: "TX",
            color: "Blue",
            meaning: "Locations",
            status: "confirmed",
            fit_verified: true,
            lat: 31.0,
            lon: -99.0,
            is_rv_park: true,
            hdt_videos: [
              yt("fivevid0001", "Named channel card", "HDT Miles", "2026-09-01T12:00:00Z"),
              {
                id: "fivevid0002",
                title: "Handle URL card",
                url: "https://www.youtube.com/watch?v=fivevid0002",
                channel: "https://www.youtube.com/@HDTMiles",
                published: "2026-09-02T12:00:00Z",
              },
              {
                id: "fivevid0003",
                title: "Channel name field card",
                url: "https://www.youtube.com/watch?v=fivevid0003",
                channelName: "Keep Your Daydream",
                channel_url: "https://www.youtube.com/@KeepYourDaydream",
                published: "2026-09-03T12:00:00Z",
              },
              {
                id: "fivevid0004",
                title: "Snake case channel card",
                url: "https://www.youtube.com/watch?v=fivevid0004",
                channel_name: "Endless RVing",
                published: "2026-09-04T12:00:00Z",
              },
            ],
          },
        ],
      },
      watched: {},
      personal_pins: [],
    };
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1366, height: 1024 });
    await mockApi(page, mixed, { parks: [] }, { role: "viewer" });
    await unlock(page, { keepDrawerClosed: true });
    await useOutlineMap(page);
    await closePinsDrawer(page);
    await expect(page.locator("#uiVer")).toHaveText("v2026.12.28.10");
    const panel = await openPin(page, "m12");
    const leftDock = panel.locator('.pin-details-docks button[aria-label="Left"]');
    if (await leftDock.count()) await leftDock.click();
    await expect(panel).toHaveAttribute("data-dock", "left");
    const videos = panel.locator('.pin-sec[data-section="videos"]');
    await expect(videos.locator(".vid")).toHaveCount(4);

    const expected = [
      { title: "Named channel card", channel: "HDT Miles" },
      { title: "Handle URL card", channel: "@HDTMiles" },
      { title: "Channel name field card", channel: "Keep Your Daydream" },
      { title: "Snake case channel card", channel: "Endless RVing" },
    ];
    for (const item of expected) {
      const row = videos.locator(".vid").filter({ hasText: item.title });
      await expect(row.locator(".vid-channel")).toHaveText(item.channel);
      await expect(row.locator(".vid-channel")).toBeVisible();
      await expect(row).not.toContainText("https://");
      await expect(row).not.toContainText("undefined");
      const metrics = await row.evaluate((el) => {
        const span = el.querySelector("label span");
        const cb = el.querySelector('input[type="checkbox"]');
        const range = document.createRange();
        range.selectNodeContents(span);
        const rects = [...range.getClientRects()];
        const cs = getComputedStyle(span);
        const cbCs = getComputedStyle(cb);
        return {
          lines: rects.length,
          whiteSpace: cs.whiteSpace,
          fontSize: cs.fontSize,
          cbW: cbCs.width,
          cbH: cbCs.height,
          spanWidth: span.getBoundingClientRect().width,
          labelWidth: span.closest("label").getBoundingClientRect().width,
        };
      });
      expect(metrics.lines, item.title + " watched label lines").toBe(1);
      expect(metrics.whiteSpace).toBe("nowrap");
      expect(metrics.cbW).toBe("30px");
      expect(metrics.cbH).toBe("30px");
      expect(metrics.spanWidth).toBeLessThanOrEqual(metrics.labelWidth + 0.5);
    }

    for (const size of ["large", "xlarge"]) {
      await openSettings(page);
      await page.locator("#setTextSize").selectOption(size);
      await page.locator("#setClose").click();
      await page.locator("#settingsDrawer").waitFor({ state: "hidden" });
      const sized = await videos.locator(".vid label span").first().evaluate((span) => {
        const range = document.createRange();
        range.selectNodeContents(span);
        return {
          lines: range.getClientRects().length,
          spanWidth: span.getBoundingClientRect().width,
          labelWidth: span.closest("label").getBoundingClientRect().width,
        };
      });
      expect(sized.lines, size + " watched label lines").toBe(1);
      expect(sized.spanWidth).toBeLessThanOrEqual(sized.labelWidth + 0.5);
    }
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
