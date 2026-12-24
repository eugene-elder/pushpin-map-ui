const MOCK_DATA = {
  pins: {
    updated_at: "2026-12-21T12:00:00Z",
    legend: [
      { color: "Green", hex: "#2e7d32" },
      { color: "Orange", hex: "#ef6c00" },
      { color: "Blue", hex: "#1565c0" },
    ],
    pins: [
      {
        number: 1,
        place: "Test Park",
        region: "TX",
        color: "Blue",
        status: "confirmed",
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
      },
    ],
  },
  watched: {},
};

async function mockApi(page, data, coe, opts) {
  const payload = data || MOCK_DATA;
  const role = opts && opts.role;
  await page.route("https://eugene-elder.github.io/pushpin-map-ui/**", async (route) => {
    const url = route.request().url();
    if (url.includes("pin-map-icon")) {
      return route.fulfill({ status: 200, contentType: "image/png", path: "pin-map-icon-v2.png" });
    }
    if (url.includes("manifest.webmanifest")) {
      return route.fulfill({ status: 200, contentType: "application/manifest+json", path: "manifest.webmanifest" });
    }
    return route.continue();
  });
  await page.route("https://pinmap-service.eugene-elder.workers.dev/**", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/unlock")) {
      const body = { token: "test-token", expires_at: Date.now() + 12 * 60 * 60 * 1000 };
      if (role) body.role = role;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    }
    if (url.endsWith("/data")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    }
    if (url.endsWith("/coe_parks") || url.endsWith("/coe")) {
      if (!coe) {
        return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found" }) });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(coe),
      });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not_found" }) });
  });
}

async function enterPin(page, digits) {
  for (const d of String(digits || "1234")) {
    await page.locator("#pad button", { hasText: new RegExp("^" + d + "$") }).click();
  }
}

async function dismissRigWizardIfOpen(page) {
  const wiz = page.locator("#rigWizard");
  if (await wiz.isVisible()) {
    await page.locator("#wizSkip").click();
    await wiz.waitFor({ state: "hidden" });
  }
}

async function unlock(page, opts) {
  opts = opts || {};
  await page.goto("/app.html");
  await enterPin(page, opts.pin || "1234");
  await page.locator("#app").waitFor({ state: "visible" });
  if (!opts.keepWizard) await dismissRigWizardIfOpen(page);
}

async function openSettings(page) {
  const tabletBtn = page.locator("#settingsBtn");
  if (await tabletBtn.isVisible()) await tabletBtn.click();
  else await page.locator("#dockSettings").click();
  await page.locator("#settingsDrawer.open").waitFor({ state: "visible" });
}

function attachConsoleGuard(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    // Local test origin is not GitHub Pages, so the absolute apple-touch-icon URLs trip CSP.
    if (/pin-map-icon-v2\.png/.test(text) && /Content Security Policy/.test(text)) return;
    errors.push(text);
  });
  return errors;
}

async function assertNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const drawer = document.getElementById("settingsDrawer");
    const body = drawer && drawer.querySelector(".drawer-body");
    const alert = document.getElementById("rigAlert");
    const alertBody = alert && alert.querySelector(".rig-alert-body");
    const edit = document.getElementById("editPinModal");
    const editBody = edit && edit.querySelector(".edit-pin-body");
    return {
      page: doc.scrollWidth - doc.clientWidth,
      drawer: drawer ? drawer.scrollWidth - drawer.clientWidth : 0,
      body: body ? body.scrollWidth - body.clientWidth : 0,
      alert: alert && !alert.classList.contains("hidden") ? alert.scrollWidth - alert.clientWidth : 0,
      alertBody: alertBody ? alertBody.scrollWidth - alertBody.clientWidth : 0,
      edit: edit && !edit.classList.contains("hidden") ? edit.scrollWidth - edit.clientWidth : 0,
      editBody: editBody && edit && !edit.classList.contains("hidden") ? editBody.scrollWidth - editBody.clientWidth : 0,
    };
  });
  if (overflow.page > 1 || overflow.drawer > 1 || overflow.body > 1 || overflow.alert > 1 || overflow.alertBody > 1 || overflow.edit > 1 || overflow.editBody > 1) {
    throw new Error("Horizontal overflow: " + JSON.stringify(overflow));
  }
}

function isDesktopViewport(page) {
  const vp = page.viewportSize();
  return !vp || vp.width >= 768;
}

function detailsRoot(page) {
  return isDesktopViewport(page) ? page.locator("#pinDetailsPanel") : page.locator("#mapTip");
}

async function expandFirstWarning(page) {
  if (!isDesktopViewport(page)) return page.locator("#rigAlert");
  const chip = page.locator("#pinDetailsPanel .pin-warn-chip").first();
  await chip.waitFor({ state: "visible" });
  if ((await chip.getAttribute("aria-pressed")) !== "true") await chip.click();
  return page.locator("#pinDetailsPanel .pin-warn-expand");
}

async function assertTouchTargets(page, selectors) {
  for (const sel of selectors) {
    const box = await page.locator(sel).boundingBox();
    if (!box) throw new Error("Missing touch target " + sel);
    if (box.height < 44 || box.width < 44) {
      throw new Error(sel + " touch target " + Math.round(box.width) + "x" + Math.round(box.height) + " is under 44px");
    }
  }
}

module.exports = {
  mockApi,
  unlock,
  enterPin,
  dismissRigWizardIfOpen,
  openSettings,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  assertTouchTargets,
  isDesktopViewport,
  detailsRoot,
  expandFirstWarning,
};
