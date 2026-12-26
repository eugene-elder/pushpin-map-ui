const { test, expect } = require("@playwright/test");
const { mockApi, unlock, attachConsoleGuard, useOutlineMap, revealMapPin } = require("./helpers");

const DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: [
      { color: "Blue", hex: "#1565c0", meaning: "Locations" },
      { color: "Green", hex: "#2e7d32", meaning: "Family" },
    ],
    pins: [
      {
        number: 1,
        place: "Phone Park",
        region: "UT",
        color: "Blue",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        phone: "(435) 680-3101",
      },
      {
        number: 2,
        place: "No Phone Park",
        region: "TX",
        color: "Green",
        status: "confirmed",
        fit_verified: true,
        lat: 32.2,
        lon: -98.2,
        is_rv_park: true,
        phone: "",
      },
    ],
    btbt_pins: [
      {
        number: 90,
        place: "BTBT Phone Pullout",
        color: "Purple",
        status: "confirmed",
        fit_verified: true,
        lat: 36.6,
        lon: -94.6,
        phone: "(918) 555-0190",
      },
    ],
    stay_away: [
      {
        id: "SA1",
        name: "Steep Lot",
        location: "Amarillo, TX",
        lat: 35.2,
        lon: -101.8,
        warning_reason: "Too sloped to level",
        phone: "(806) 555-0142",
      },
    ],
    draft_pins: [
      {
        draft_id: "D1",
        name: "Draft Stop",
        location: "Oklahoma City, OK",
        lat: 35.5,
        lon: -97.5,
        phone: "(405) 555-0177",
      },
      {
        draft_id: "D2",
        name: "Silent Draft",
        location: "Kansas",
        lat: 38.0,
        lon: -98.0,
      },
    ],
  },
  watched: {},
};

const COE = {
  parks: [
    {
      id: "COE-1",
      facility_id: "1",
      name: "Call COE Park",
      state: "TX",
      lake_or_project: "Test Lake",
      lat: 31.4,
      lon: -97.1,
      phone: "(512) 555-0140",
      status: "open",
      status_label: "Open",
      sites_45_plus: 4,
      sites_70_plus: 1,
    },
    {
      id: "COE-2",
      facility_id: "2",
      name: "Quiet COE Park",
      state: "OK",
      lake_or_project: "Quiet Lake",
      lat: 42.0,
      lon: -93.0,
      phone: null,
      status: "open",
      status_label: "Open",
      sites_45_plus: 2,
    },
  ],
};

const PROJ = { k: 1347.4002408914419, tx: 510.41629749243685, ty: 381.5511605784516, n: 0.6028370046288244, C: 1.351221325417899, rho0: 1.3032624269880215, lon0: -96 };

function project(lat, lon) {
  const r = Math.PI / 180, rho = Math.sqrt(Math.max(0, PROJ.C - 2 * PROJ.n * Math.sin(lat * r))) / PROJ.n, th = PROJ.n * (lon - PROJ.lon0) * r;
  return [PROJ.k * rho * Math.sin(th) + PROJ.tx, -PROJ.k * (PROJ.rho0 - rho * Math.cos(th)) + PROJ.ty];
}

async function boot(page) {
  const errors = attachConsoleGuard(page);
  await mockApi(page, DATA, COE);
  await unlock(page);
  await useOutlineMap(page);
  return errors;
}

async function showFullList(page) {
  await page.locator("#pinDetailsClose").click();
  await expect(page.locator("#pinDetailsPanel")).toBeHidden();
  await expect(page.locator("#mapTip")).toBeHidden();
}

async function openCard(page, selector) {
  const card = page.locator(selector);
  if (!(await card.evaluate((el) => el.open))) {
    await card.locator("summary.pinhead").evaluate((el) => {
      el.scrollIntoView({ block: "center" });
      el.click();
    });
  }
  await expect(card).toHaveJSProperty("open", true);
  return card;
}

async function expectCall(locator, phone, href) {
  const link = locator.locator("a.coe-call");
  await expect(link).toHaveCount(1);
  await expect(link).toHaveText("Call " + phone);
  await expect(link).toHaveAttribute("href", href);
}

test.describe("Clickable tel Call buttons", () => {
  test("renders tel Call on pins, btbt, drafts, stay-away, and COE, and omits it when phone is empty", async ({ page }) => {
    const errors = await boot(page);

    const pin = await openCard(page, '#list details.pin[data-pin="1"]');
    await expect(pin.locator("a.coe-call, a.dirlink, a.satlink")).toHaveCount(0);
    const quiet = await openCard(page, '#list details.pin[data-pin="2"]');
    await expect(quiet.locator("a.coe-call, a.dirlink, a.satlink")).toHaveCount(0);
    await expect(page.locator("#list a.coe-call, #list a.dirlink, #list a.satlink")).toHaveCount(0);

    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expectCall(page.locator("#pinDetailsPanel"), "(435) 680-3101", "tel:4356803101");
    await revealMapPin(page, "m2");
    await page.locator('.mpin[data-key="m2"]').dispatchEvent("click");
    await expect(page.locator("#pinDetailsPanel")).toContainText("No Phone Park");
    await expect(page.locator("#pinDetailsPanel a.coe-call")).toHaveCount(0);
    await showFullList(page);

    const btbt = await openCard(page, '#list details.pin[data-pin="90"]');
    await expect(btbt.locator("a.coe-call, a.dirlink, a.satlink")).toHaveCount(0);
    await revealMapPin(page, "b90");
    await page.locator('.mpin[data-key="b90"]').dispatchEvent("click");
    await expectCall(page.locator("#pinDetailsPanel"), "(918) 555-0190", "tel:9185550190");
    await showFullList(page);

    const draft = await openCard(page, '#list details.pin[data-draft="d0"]');
    await expect(draft.locator("a.coe-call, a.dirlink, a.satlink")).toHaveCount(0);
    const silentDraft = await openCard(page, '#list details.pin[data-draft="d1"]');
    await expect(silentDraft.locator("a.coe-call")).toHaveCount(0);
    await revealMapPin(page, "d0");
    await page.locator('.mpin[data-key="d0"]').dispatchEvent("click");
    await expectCall(page.locator("#pinDetailsPanel"), "(405) 555-0177", "tel:4055550177");
    await showFullList(page);

    await page.locator("#statusTrigger").click();
    await page.locator('#statusOptions input[type=checkbox][value="stay_away"]').check();
    await page.locator("#q").fill("Steep Lot");
    await expect(page.locator('#list details.pin[data-stayaway="s0"]')).toHaveCount(0);
    await expect(page.locator("#list")).not.toContainText("Steep Lot");
    await page.locator('.mpin.mstay').dispatchEvent("click");
    await expectCall(page.locator("#pinDetailsPanel .pin-details-primary-actions"), "(806) 555-0142", "tel:8065550142");
    await expect(page.locator("#pinDetailsPanel .pin-details-primary-actions a.dirlink").first()).toContainText("Directions");
    await expect(page.locator("#pinDetailsPanel .pin-details-primary-actions a.satlink")).toContainText("Satellite View");
    await expect(page.locator("#pinDetailsPanel .sa-banner a.coe-call")).toHaveCount(0);
    await expect(page.locator("#pinDetailsPanel .pin-details-actions a.coe-call")).toHaveCount(0);
    await showFullList(page);
    await page.locator("#q").evaluate((el) => {
      el.value = "";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await page.locator("#showCoe").evaluate((el) => el.click());
    await expect(page.locator("#coeLayer")).toBeVisible();
    async function tapPark(lat, lon) {
      await page.locator("#usmap").scrollIntoViewIfNeeded();
      await page.evaluate(([lat, lon]) => {
        const svg = document.getElementById("usmap");
        const r = svg.getBoundingClientRect();
        const [x, y] = project(lat, lon);
        const view = svg.getAttribute("viewBox").split(" ").map(Number);
        const px = r.left + ((x - view[0]) / view[2]) * r.width;
        const py = r.top + ((y - view[1]) / view[3]) * r.height;
        const target = document.elementFromPoint(px, py) || svg;
        target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: px, clientY: py, view: window }));
      }, [lat, lon]);
    }
    await tapPark(31.4, -97.1);
    await expectCall(page.locator("#pinDetailsPanel"), "(512) 555-0140", "tel:5125550140");
    await showFullList(page);
    await tapPark(42.0, -93.0);
    await expect(page.locator("#pinDetailsPanel")).toContainText("Quiet COE Park");
    await expect(page.locator("#pinDetailsPanel a.coe-call")).toHaveCount(0);

    expect(errors, errors.join("\n")).toEqual([]);
  });
});
