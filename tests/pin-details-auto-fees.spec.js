const { test, expect } = require("@playwright/test");
const { mockApi, unlock } = require("./helpers");

test.use({ timezoneId: "Asia/Tokyo" });

async function setup(page, mode = "updated") {
  // 8 PM Dec 29 in Chicago; already Dec 30 in Tokyo and UTC.
  await page.clock.setFixedTime(new Date("2026-12-30T02:00:00Z"));
  await mockApi(page, null, null, { role: "viewer" });
  await unlock(page, { keepDrawerClosed: true });
  const state = { posts: [], mode, release: null, hold: false };
  await page.route("https://pinmap-service.eugene-elder.workers.dev/api/pins/refresh-fees", async (route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status:204, headers:{
        "Access-Control-Allow-Origin":"*",
        "Access-Control-Allow-Headers":"authorization,content-type",
        "Access-Control-Allow-Methods":"POST,OPTIONS",
      }});
    }
    state.posts.push(route.request().postDataJSON());
    if (state.hold) await new Promise((resolve) => { state.release = resolve; });
    const headers = { "Access-Control-Allow-Origin":"*" };
    if (state.mode === "network") return route.abort("failed");
    const old = {
      source_url:"https://park.example.com/rates", checked_at:"2026-12-28", history:[],
      items:[{ name:"RV site", amount:"$75", frequency:"per night", applicability:"mandatory" }],
    };
    let status = 200, body;
    if (state.mode === "cooldown") body = { ok:true, status:"cooldown", fees:{ ...old, checked_at:"2026-12-29T10:00:00-06:00" } };
    else if (state.mode === "failed") body = { ok:false, status:"fetch_failed", message:"Couldn't reach the park website." };
    else if (state.mode === "parse") body = { ok:false, status:"parse_failed" };
    else if (state.mode === "limited") { status=429; body={ error:"rate_limited", message:"Refresh limit reached." }; }
    else if (state.mode === "unchanged") body = { ok:true, status:"unchanged", fees:{ ...old, checked_at:"2026-12-29T20:00:00-06:00" } };
    else body = { ok:true, status:"updated", fees:{ ...old, checked_at:"2026-12-29T20:00:00-06:00", items:[{ ...old.items[0], amount:"$80" }] } };
    await route.fulfill({ status, contentType:"application/json", headers, body:JSON.stringify(body) });
  });
  return state;
}

async function open(page, checked = "2026-12-28", number = 901) {
  await page.evaluate(({checked, number}) => {
    const p = {
      ...JSON.parse(JSON.stringify(DATA.pins[0])),
      number, layer:undefined, is_personal:false, place:"Fee test park", website:"https://park.example.com",
      fees:{ source_url:"https://park.example.com/rates", checked_at:checked, history:[],
        items:[{ name:"RV site", amount:"$75", frequency:"per night", applicability:"mandatory" }] },
    };
    if (checked === null) delete p.fees.checked_at;
    window.__autoFeePin = p;
    openPinDetails(p);
  }, {checked, number});
  const section = page.locator('#pinDetailsPanel .pin-sec[data-section="fees"]');
  await section.locator(".pin-sec-h").dispatchEvent("click");
  return page.locator('#pinDetailsPanel .pin-sec[data-section="fees"]');
}

async function reopen(page, checked = "2026-12-28", number = 901) {
  await page.evaluate(() => closePinDetails());
  await page.evaluate(({checked}) => {
    const p = window.__autoFeePin;
    openPinDetails(p);
  }, {checked});
  return page.locator('#pinDetailsPanel .pin-sec[data-section="fees"]');
}

test("stale fees trigger one automatic check and show updated fees and date", async ({page}) => {
  const state = await setup(page);
  state.hold = true;
  const section = await open(page);
  await expect(section.locator(".pin-fees-refresh-status")).toHaveText("Checking fees...");
  await expect(section.locator(".pin-fees-updated")).toHaveText("Fees as of Dec 28, 2026");
  await expect.poll(() => state.posts.length).toBe(1);
  expect(state.posts[0]).toEqual({ collection:"pins", pin_key:"m901", auto:true });

  await reopen(page);
  await expect(section.locator(".pin-fees-refresh-status")).toHaveText("Checking fees...");
  state.release();
  await expect(section).toContainText("$80");
  await expect(section.locator(".pin-fees-updated")).toHaveText("Fees as of Dec 29, 2026");
  await expect(section.locator(".pin-fees-refresh-status")).toHaveCount(0);
  await reopen(page);
  await page.waitForTimeout(200);
  expect(state.posts).toHaveLength(1);
  await expect(section.locator("button.pin-fees-update")).toHaveCount(0);
  await expect(section.getByRole("button", { name:"Update", exact:true })).toHaveCount(0);
});

test("fees already checked on the server's current day do not trigger a check", async ({page}) => {
  const state = await setup(page);
  for (const [i, checked] of ["2026-12-29", "2026-12-30T01:30:00Z"].entries()) {
    const section = await open(page, checked, 910+i);
    await expect(section.locator(".pin-fees-updated")).toHaveText("Fees as of Dec 29, 2026");
    await expect(section.locator(".pin-fees-refresh-status")).toHaveCount(0);
  }
  await page.waitForTimeout(200);
  expect(state.posts).toHaveLength(0);
});

test("unchanged fees quietly update the date, and missing dates trigger a first check", async ({page}) => {
  const state = await setup(page, "unchanged");
  let section = await open(page);
  await expect(section.locator(".pin-fees-updated")).toHaveText("Fees as of Dec 29, 2026");
  await expect(section).toContainText("$75");
  await expect(section.locator(".pin-fees-refresh-status")).toHaveCount(0);
  section = await open(page, null, 902);
  await expect(section.locator(".pin-fees-updated")).toHaveText("Fees as of Dec 29, 2026");
  expect(state.posts).toHaveLength(2);
});

for (const mode of ["cooldown", "failed", "parse", "limited", "network"]) {
  test(mode + " keeps previous fees and date silently and does not repeat on reopen", async ({page}) => {
    const state = await setup(page, mode);
    state.hold = true;
    const section = await open(page);
    await expect.poll(() => state.posts.length).toBe(1);
    state.release();
    await expect(section.locator(".pin-fees-refresh-status")).toHaveCount(0);
    const before = await page.evaluate(() => JSON.parse(JSON.stringify(window.__autoFeePin.fees)));
    expect(before.checked_at).toBe("2026-12-28");
    await expect(section).toContainText("$75");
    await expect(section.locator(".pin-fees-updated")).toHaveText("Fees as of Dec 28, 2026");
    await expect(section).not.toContainText(/Couldn't|Refresh limit|Already checked|Checking fees/);
    await reopen(page);
    await page.waitForTimeout(200);
    expect(state.posts).toHaveLength(1);
  });
}

test("a completed check does not replace another pin's details", async ({page}) => {
  const state = await setup(page);
  state.hold = true;
  await open(page);
  await expect.poll(() => state.posts.length).toBe(1);
  const section = await open(page, "2026-12-29", 903);
  state.release();
  await expect.poll(() => page.evaluate(() => DATA.pins.length)).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  await expect(section).toContainText("$75");
  await expect(section).not.toContainText("$80");
  await expect(section.locator(".pin-fees-updated")).toHaveText("Fees as of Dec 29, 2026");
});
