
const { test, expect } = require("@playwright/test");
const h = require("./helpers");
const fixtures = require("./fixtures-no-check-reason.json");

test("sections explain why a green check is withheld", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await h.mockApi(page, null, null, { role: "admin" });
  await page.goto("/app.html?no-check=" + Date.now());
  await h.dismissLaunchSplash(page);
  await h.enterPin(page, "1234");
  await h.acceptDisclaimerIfOpen(page);
  await h.dismissRigWizardIfOpen(page);
  await page.locator("#app").waitFor({ state: "visible" });

  async function show(raw) {
    return page.evaluate((raw) => {
      settings.rigLengthFt = 72;
      const pin = JSON.parse(JSON.stringify(raw));
      const before = JSON.stringify(pin);
      openPinDetails(pin);
      ["weight", "fit", "approach"].forEach(k => { detailsSectionOpen[k] = true; });
      fillPinDetails(pin);
      const out = {};
      for (const key of ["weight", "fit", "approach"]) {
        const sec = document.querySelector('#pinDetailsBody .pin-sec[data-section="' + key + '"]');
        const body = sec && sec.querySelector(".pin-sec-body");
        const lines = body ? [...body.querySelectorAll(":scope > .pin-sec-check-reason")] : [];
        out[key] = {
          check: !!(sec && sec.querySelector(".pin-sec-ok")),
          lines: lines.map(l => ({ text: l.textContent, cls: l.className, first: body.firstElementChild === l })),
          result: detailsSectionNoIssues(pin, key, true),
        };
      }
      out.unchanged = before === JSON.stringify(pin);
      return out;
    }, raw);
  }

  const expected = "2 turns on the westbound route from Exit 166 are flagged as tight (about 48 ft radius) and haven't been checked by satellite or a driver yet.";
  let out = await show(fixtures.flagged);
  expect(out.approach.check).toBe(false);
  expect(out.approach.lines).toHaveLength(1);
  expect(out.approach.lines[0]).toMatchObject({ text: expected, first: true });
  expect(out.approach.lines[0].cls).toContain("pin-sec-check-reason-yellow");
  expect(out.unchanged).toBe(true);

  out = await show(fixtures.clean);
  for (const key of ["weight", "fit", "approach"]) {
    expect(out[key].check, key).toBe(true);
    expect(out[key].lines, key).toEqual([]);
  }

  const missing = JSON.parse(JSON.stringify(fixtures.clean));
  missing.bridges = { ...missing.bridges, status: "unknown", scope: "unknown" };
  missing.fit_verified = false;
  missing.verified_by = null;
  delete missing.access_geometry.swept_path;
  out = await show(missing);
  for (const key of ["weight", "fit", "approach"]) {
    expect(out[key].check, key).toBe(false);
    expect(out[key].lines, key).toHaveLength(1);
    expect(out[key].lines[0].text, key).toBe("Not checked yet");
    expect(out[key].lines[0].cls, key).toContain("pin-sec-check-reason-gray");
  }

  const issues = JSON.parse(JSON.stringify(fixtures.clean));
  issues.max_length_ft = 40;
  issues.bridges.status = "flagged";
  issues.bridges.items = [{
    severity: "caution", reason: "weight-posted (10t operating)", operating_tons: 10,
    route_labels: [issues.access_geometry.route_segments[0].label],
  }];
  issues.access_geometry.route_segments[1].status = "rebuilding";
  out = await show(issues);
  expect(out.weight.lines[0].text).toMatch(/^A weight-posted bridge rated for 10 tons on the /);
  expect(out.fit.lines[0].text).toBe("The listed max length is shorter than your rig.");
  expect(out.approach.lines[0].text).toMatch(/is still being rebuilt\.$/);
  for (const key of ["weight", "fit", "approach"]) expect(out[key].lines[0].cls).toContain("pin-sec-check-reason-yellow");

  // Combine a real warning and a missing check to measure both colors in each theme.
  const mixed = JSON.parse(JSON.stringify(fixtures.flagged));
  delete mixed.bridges;
  await show(mixed);
  for (const theme of ["light", "night", "auto"]) {
    if (theme === "auto") await page.emulateMedia({ colorScheme: "dark" });
    const ratios = await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
      const parse = s => (s.match(/[\d.]+/g) || []).map(Number);
      const lum = rgb => {
        const c = rgb.slice(0, 3).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
        return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
      };
      return [...document.querySelectorAll("#pinDetailsBody .pin-sec-check-reason")].map(line => {
        const color = parse(getComputedStyle(line).color);
        let node = line, bg = [255, 255, 255, 1];
        while (node) {
          const c = parse(getComputedStyle(node).backgroundColor);
          if (c.length >= 3 && (c.length < 4 || c[3] > 0)) { bg = c; break; }
          node = node.parentElement;
        }
        const a = lum(color), b = lum(bg);
        return { cls: line.className, ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) };
      });
    }, theme);
    expect(ratios.length).toBe(2);
    for (const r of ratios) expect(r.ratio, theme + " " + r.cls).toBeGreaterThanOrEqual(4.5);
  }
});
