const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "app.html"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");

test("app.html and index.html ship v2026.12.25.12", () => {
  assert.equal(html, indexHtml);
  assert.match(html, /const UI_VERSION = "v2026\.12\.25\.12"/);
  assert.match(html, /id="uiVer">v2026\.12\.25\.12/);
  assert.match(html, /const DISCLAIMER_VERSION = "2026-12-25\.2"/);
  assert.doesNotMatch(html, /v2026\.12\.24\.2/);
  assert.doesNotMatch(html, /v2026\.12\.24\.1/);
  assert.doesNotMatch(html, /v2026\.12\.23\.11/);
});

test("main Leaflet Bridge Hazards use one canvas layer instead of per-marker SVG divIcons", () => {
  assert.match(html, /const BridgeHazardCanvasLayer = L\.Layer\.extend\(/);
  assert.match(html, /canvas\.bridge-hazard-canvas|bridge-hazard-canvas/);
  assert.match(html, /function renderMainLeafletBridges\(\)/);
  const renderFn = html.slice(html.indexOf("function renderMainLeafletBridges()"), html.indexOf("function selectedMainPin()"));
  assert.match(renderFn, /canvasLayer\.setRecords\(recs\)/);
  assert.doesNotMatch(renderFn, /L\.marker/);
  assert.doesNotMatch(renderFn, /L\.divIcon/);
  assert.doesNotMatch(renderFn, /bridgeHazardIcon/);
  assert.match(html, /BRIDGE_CANVAS_PAD_PX/);
  assert.match(html, /leafletBridgeZoomReady/);
  assert.match(html, /Zoom in for bridges/);
});

test("canvas Bridge Hazards path does not allocate per-marker drop-shadow filters", () => {
  assert.match(html, /\.bridge-hazard-canvas \{ pointer-events: none; \}/);
  const canvasCss = html.slice(html.indexOf(".bridge-hazard-canvas"), html.indexOf(".bridge-hazard-canvas") + 80);
  assert.doesNotMatch(canvasCss, /drop-shadow/);
  assert.doesNotMatch(html, /\.bridge-hazard-canvas[^{]*\{[^}]*filter:\s*drop-shadow/);
});

test("zoom-10 gate hides Leaflet bridges and blocks turning the layer on while zoomed out", () => {
  assert.match(html, /const LEAFLET_BRIDGE_MIN_ZOOM = 10/);
  assert.match(html, /function bridgeHazardsZoomGated\(\)/);
  assert.match(html, /if \(turningOn && bridgeHazardsZoomGated\(\)\)/);
  assert.match(html, /if \(leafletFar\) return \[\]/);
  assert.match(html, /if \(!DATA \|\| bridgeHazardsZoomGated\(\)\)/);
});
