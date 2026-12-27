const { test, expect } = require("@playwright/test");
const {
  mockApi,
  unlock,
  attachConsoleGuard,
  assertNoHorizontalOverflow,
  closePinsDrawer,
  revealMapPin,
} = require("./helpers");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const DATA = {
  pins: {
    updated_at: "2026-12-23T12:00:00Z",
    legend: [{ color: "Blue", hex: "#1565c0", meaning: "Locations" }],
    pins: [
      {
        number: 1,
        place: "Resize Panel Park",
        region: "TX",
        color: "Blue",
        meaning: "Locations",
        status: "confirmed",
        fit_verified: true,
        lat: 31.0,
        lon: -99.0,
        is_rv_park: true,
        snapshot_url: "/tests/fixtures/turning-snapshot.png",
        access_geometry: {
          status: "pass",
          summary: "Pad and turn-in fit a 72 ft rig.",
          snapshot_url: "/tests/fixtures/turning-snapshot.png",
          entrance_lat: 31.0,
          entrance_lon: -99.0,
        },
      },
    ],
  },
  watched: {},
};

const MARGIN = 8;

async function boot(page, viewport = { width: 1366, height: 1024 }) {
  const errors = attachConsoleGuard(page);
  await page.setViewportSize(viewport);
  await page.route(/tile\.openstreetmap\.org|server\.arcgisonline\.com/, async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
  });
  await mockApi(page, DATA);
  await unlock(page);
  await revealMapPin(page, "m1");
  await page.locator('.mpin[data-key="m1"]').click();
  const panel = page.locator("#pinDetailsPanel");
  await expect(panel).toBeVisible();
  return { errors, panel };
}

async function floatPanel(page, panel) {
  await panel.getByRole("button", { name: "Float", exact: true }).click();
  await expect(panel).toHaveAttribute("data-dock", "float");
}

function expectInsideViewport(box, viewport, margin = MARGIN) {
  expect(box).toBeTruthy();
  expect(box.x).toBeGreaterThanOrEqual(margin - 0.5);
  expect(box.y).toBeGreaterThanOrEqual(margin - 0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - margin + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - margin + 0.5);
}

async function dragBy(page, locator, dx, dy) {
  const grip = await locator.boundingBox();
  if (!grip) throw new Error("Missing drag target");
  const startX = grip.x + Math.min(12, Math.max(6, grip.width / 2));
  const startY = grip.y + grip.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + dx, startY + dy, { steps: 12 });
  await page.mouse.up();
}

test.describe("Desktop floated pin details resize and clamp", () => {
  test("resize handle changes floated width and height and stays hidden when docked", async ({ page }) => {
    const { errors, panel } = await boot(page);
    await expect(panel.locator("#pinDetailsResize")).toBeHidden();
    await panel.getByRole("button", { name: "Left", exact: true }).click();
    await expect(panel.locator("#pinDetailsResize")).toBeHidden();
    await panel.getByRole("button", { name: "Right", exact: true }).click();
    await expect(panel.locator("#pinDetailsResize")).toBeHidden();
    await floatPanel(page, panel);

    const handle = panel.getByRole("button", { name: "Resize details panel" });
    await expect(handle).toBeVisible();
    await expect(handle).toHaveAttribute("aria-label", "Resize details panel");
    const cursor = await handle.evaluate((el) => getComputedStyle(el).cursor);
    expect(cursor).toBe("nwse-resize");

    const before = await panel.boundingBox();
    await dragBy(page, handle, 90, 70);
    const after = await panel.boundingBox();
    expect(after.width).toBeGreaterThan(before.width + 40);
    expect(after.height).toBeGreaterThan(before.height + 30);
    expect(after.width).toBeGreaterThanOrEqual(300);
    expect(after.height).toBeGreaterThanOrEqual(200);
    await panel.getByRole("tab", { name: "Park Map" }).click();
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    await assertNoHorizontalOverflow(page);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("floated position and size persist across reload and dock-mode switches", async ({ page }) => {
    const { errors, panel } = await boot(page);
    await floatPanel(page, panel);
    await dragBy(page, panel.locator("#pinDetailsHead"), 70, 36);
    await dragBy(page, panel.locator("#pinDetailsResize"), 80, 50);
    const placed = await panel.boundingBox();

    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pinmapDetailsFloat") || "null"));
    expect(saved).toBeTruthy();
    expect(saved.left).toBeGreaterThan(0);
    expect(saved.top).toBeGreaterThan(0);
    expect(saved.width).toBeGreaterThan(300);
    expect(saved.height).toBeGreaterThan(200);

    await page.reload();
    await page.locator("#app").waitFor({ state: "visible" });
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    const restoredPanel = page.locator("#pinDetailsPanel");
    await expect(restoredPanel).toHaveAttribute("data-dock", "float");
    const restored = await restoredPanel.boundingBox();
    expect(Math.abs(restored.x - placed.x)).toBeLessThan(12);
    expect(Math.abs(restored.y - placed.y)).toBeLessThan(12);
    expect(Math.abs(restored.width - placed.width)).toBeLessThan(12);
    expect(Math.abs(restored.height - placed.height)).toBeLessThan(12);

    await restoredPanel.getByRole("button", { name: "Bottom", exact: true }).click();
    await expect(restoredPanel).toHaveAttribute("data-dock", "bottom");
    const dockedInline = await restoredPanel.evaluate((el) => ({
      left: el.style.left,
      top: el.style.top,
      width: el.style.width,
      height: el.style.height,
    }));
    expect(dockedInline).toEqual({ left: "", top: "", width: "", height: "" });
    await expect(restoredPanel.locator("#pinDetailsResize")).toBeHidden();

    await restoredPanel.getByRole("button", { name: "Float", exact: true }).click();
    await expect(restoredPanel).toHaveAttribute("data-dock", "float");
    const again = await restoredPanel.boundingBox();
    expect(Math.abs(again.x - placed.x)).toBeLessThan(12);
    expect(Math.abs(again.y - placed.y)).toBeLessThan(12);
    expect(Math.abs(again.width - placed.width)).toBeLessThan(12);
    expect(Math.abs(again.height - placed.height)).toBeLessThan(12);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("dragging far past every edge keeps all four corners inside the viewport", async ({ page }) => {
    const viewport = { width: 1366, height: 1024 };
    const { errors, panel } = await boot(page, viewport);
    await floatPanel(page, panel);
    const handle = panel.locator("#pinDetailsHead");

    await dragBy(page, handle, -2400, 0);
    expectInsideViewport(await panel.boundingBox(), viewport);

    await dragBy(page, handle, 2800, 0);
    expectInsideViewport(await panel.boundingBox(), viewport);

    await dragBy(page, handle, 0, -2400);
    expectInsideViewport(await panel.boundingBox(), viewport);

    await dragBy(page, handle, 0, 2800);
    expectInsideViewport(await panel.boundingBox(), viewport);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("resizing far past the right and bottom edges keeps all four corners inside the viewport", async ({ page }) => {
    const viewport = { width: 1366, height: 1024 };
    const { errors, panel } = await boot(page, viewport);
    await floatPanel(page, panel);
    await dragBy(page, panel.locator("#pinDetailsHead"), -180, -120);
    await dragBy(page, panel.locator("#pinDetailsResize"), 2400, 2400);
    const box = await panel.boundingBox();
    expectInsideViewport(box, viewport);
    expect(box.width).toBeLessThanOrEqual(viewport.width - MARGIN * 2 + 0.5);
    expect(box.height).toBeLessThanOrEqual(viewport.height - MARGIN * 2 + 0.5);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("shrinking the viewport clamps a large right-positioned floated panel back inside", async ({ page }) => {
    const start = { width: 1366, height: 1024 };
    const { errors, panel } = await boot(page, start);
    await floatPanel(page, panel);
    await dragBy(page, panel.locator("#pinDetailsResize"), 220, 140);
    await dragBy(page, panel.locator("#pinDetailsHead"), 420, 180);
    const before = await panel.boundingBox();
    expect(before.x + before.width).toBeGreaterThan(980);
    expectInsideViewport(before, start);

    const shrunk = { width: 980, height: 720 };
    await page.setViewportSize(shrunk);
    await expect.poll(async () => {
      const box = await panel.boundingBox();
      return box && box.x >= MARGIN - 0.5 && box.y >= MARGIN - 0.5
        && box.x + box.width <= shrunk.width - MARGIN + 0.5
        && box.y + box.height <= shrunk.height - MARGIN + 0.5;
    }).toBeTruthy();
    const after = await panel.boundingBox();
    expectInsideViewport(after, shrunk);
    expect(after.width).toBeLessThanOrEqual(shrunk.width - MARGIN * 2 + 0.5);
    expect(after.height).toBeLessThanOrEqual(shrunk.height - MARGIN * 2 + 0.5);
    await panel.getByRole("tab", { name: "Park Map" }).click();
    await expect(page.locator("#parkLeaflet")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("phone layout shows the bottom sheet and hides the float corner resize handle", async ({ page }) => {
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page, DATA);
    await unlock(page);
    await closePinsDrawer(page);
    await revealMapPin(page, "m1");
    await page.locator('.mpin[data-key="m1"]').click();
    await expect(page.locator("#pinDetailsPanel")).toBeVisible();
    await expect(page.locator("#pinDetailsPanel")).toHaveAttribute("data-dock", "bottom");
    await expect(page.locator("#pinDetailsSheetHandle")).toBeVisible();
    await expect(page.locator("#pinDetailsResize")).toBeHidden();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
