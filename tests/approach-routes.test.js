const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "app.html"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");

test("app.html and index.html ship Approach Routes UI at v2026.12.28.13", () => {
  assert.equal(html, indexHtml);
  assert.match(html, /const UI_VERSION = "v2026\.12\.28\.13"/);
  assert.match(html, /const DISCLAIMER_VERSION = "2026-12-25\.2"/);
  assert.match(html, /id="turningOverlayToggle"[^>]*>Approach</);
  assert.match(html, /id="mainTurningToggle"[^>]*>Approach Routes</);
  assert.match(html, /id="parkOpenGoogleMaps"[^>]*aria-label="Open in Google Maps"/);
  assert.match(html, /id="parkOpenGoogleMaps"[^>]*target="_blank"/);
  assert.match(html, /id="parkOpenGoogleMaps"[^>]*rel="noopener noreferrer"/);
  assert.match(html, /id="parkMapFullscreenBtn"[^>]*>Full Screen</);
  assert.match(html, /id="parkMapExitFullscreen"[^>]*>Exit Full Screen</);
  assert.doesNotMatch(html, />Turning Overlays</);
});

test("route overlay drawing keeps only kind approach segments and skips legacy interior loops", () => {
  assert.match(html, /function isApproachSegment\(seg\)/);
  assert.match(html, /String\(seg\.kind \|\| ""\)\.toLowerCase\(\) === "approach"/);
  assert.match(html, /function accessApproachSegments\(access\)/);
  assert.match(html, /function accessRouteSegments\(access\) \{\s*return accessApproachSegments\(access\);/);
  const drawPark = html.slice(html.indexOf("function drawParkOverlays(p)"), html.indexOf("function parkMapShouldShow(p)"));
  assert.match(drawPark, /accessRouteSegments\(access\)/);
  assert.doesNotMatch(drawPark, /turn-seg/);
  const drawMain = html.slice(html.indexOf("function renderMainLeafletOverlays()"), html.indexOf("const APPROACH_LABEL"));
  assert.match(drawMain, /accessRouteSegments\(access\)/);
  assert.doesNotMatch(drawMain, /turn-seg/);
});

test("approach-route labels stay off the map until hover or tap", () => {
  const draw = html.slice(html.indexOf("function drawApproachSegmentOnGroup(group, map, seg, index, pane)"), html.indexOf("function drawParkPads(access)"));
  assert.match(html, /function bindApproachRouteLabelInteraction\(map, line, hit, label, className\)/);
  assert.match(html, /permanent: false, sticky: true/);
  assert.match(html, /className: "approach-route-hit"/);
  assert.match(html, /APPROACH_ROUTE_HIT_WEIGHT = 28/);
  assert.match(draw, /bindApproachRouteLabelInteraction/);
  assert.match(draw, /addApproachHitLine/);
  assert.doesNotMatch(draw, /L\.marker\(mid, labelOpts\)/);
  assert.doesNotMatch(draw, /L\.divIcon\(\{ className: "approach-route-label/);
  const fallback = html.slice(html.indexOf("function drawRecommendedApproach(p)"), html.indexOf("function renderMainLeafletCoe()"));
  assert.match(fallback, /bindApproachRouteLabelInteraction/);
  assert.doesNotMatch(fallback, /L\.marker\(labelAt/);
});

test("recommended_approach is a fallback only when no kind approach segments exist", () => {
  const draw = html.slice(html.indexOf("function drawRecommendedApproach(p)"), html.indexOf("function renderMainLeafletCoe()"));
  assert.match(draw, /if \(pinHasApproachRoutes\(p\)\) return;/);
  assert.match(html, /function pinApproachFallbackCoords\(p\) \{\s*if \(pinHasApproachRoutes\(p\)\) return \[\];/);
});

test("embedded park map Full Screen uses a CSS overlay instead of the native Fullscreen API", () => {
  assert.match(html, /#parkMapPanel\.park-map-fullscreen,/);
  assert.match(html, /position: fixed !important; inset: 0 !important; z-index: 1900 !important;/);
  assert.match(html, /env\(safe-area-inset-top\)/);
  assert.match(html, /env\(safe-area-inset-bottom\)/);
  assert.match(html, /html\.park-map-fs, html\.park-map-fs body \{ overflow: hidden !important;/);
  assert.match(html, /function enterParkMapFullscreen\(\)/);
  assert.match(html, /function exitParkMapFullscreen\(\)/);
  assert.match(html, /invalidateParkLeafletSize\(\)/);
  const enter = html.slice(html.indexOf("function enterParkMapFullscreen()"), html.indexOf("function exitParkMapFullscreen()"));
  const exit = html.slice(html.indexOf("function exitParkMapFullscreen()"), html.indexOf("function placeParkMapForViewport()"));
  assert.match(enter, /invalidateParkLeafletSize\(\)/);
  assert.match(exit, /invalidateParkLeafletSize\(\)/);
  assert.doesNotMatch(enter, /requestFullscreen|webkitRequestFullscreen/);
  assert.doesNotMatch(exit, /requestFullscreen|webkitRequestFullscreen/);
  assert.doesNotMatch(html, /parkLeaflet\.getContainer\(\)\.requestFullscreen|parkMapPanel\.requestFullscreen/);
});

test("Satellite Fit View shows zoomed-out approach routes and splits single-click from double-click", () => {
  assert.match(html, /function snapshotCaption\(\) \{\s*return "Click to expand · Double-click for interactive map";/);
  assert.match(html, /function buildApproachSatPreview\(p, width, height\)/);
  assert.match(html, /function approachPreviewLayout\(p, width, height\)/);
  assert.match(html, /World_Imagery\/MapServer\/tile\//);
  assert.match(html, /if \(pinHasApproachRoutes\(p\)\)/);
  assert.match(html, /clickTimer = setTimeout\(open, 240\)/);
  assert.match(html, /btn\.addEventListener\("dblclick"/);
  assert.match(html, /function openApproachParkMapFullscreen\(p\)/);
  assert.match(html, /turningOverlaysOn = true;/);
  assert.match(html, /enterParkMapFullscreen\(\);/);
  assert.match(html, /function pinHasStaticSatPreview\(p\) \{ return pinHasApproachRoutes\(p\) \|\| !!pinSatelliteRef\(p\); \}/);
  assert.doesNotMatch(html, /Satellite Fit View — Tap to expand/);
});

test("Approach Routes details list each approach with recommendation, Combined Length, and Rig Fit observed size", () => {
  assert.match(html, /function approachRouteRow\(p, seg, index, recommended\)/);
  assert.match(html, /function recommendedApproachIndex\(p\)/);
  assert.match(html, /function approachTurnsLine\(access, seg, index\)/);
  assert.match(html, /function bridgesOnApproachRoute\(p, seg\)/);
  assert.match(html, /No posted bridges on this route\./);
  assert.match(html, /No approach route listed yet\./);
  assert.match(html, /function combinedRigLengthFt\(\)/);
  assert.match(html, /savedRigLengthFt\(\) \|\| 72/);
  assert.match(html, /Largest observed rig: /);
  assert.match(html, /class: "largest-observed-rig"/);
  const card = html.slice(html.indexOf("function accessGeometryCard(p)"), html.indexOf("function openSatLightbox"));
  assert.match(card, /approachRigProfileLine\(\)/);
  assert.match(card, /approachSummaryLine\(access\)/);
  assert.match(card, /approachRouteRow/);
  assert.doesNotMatch(card, /Largest observed rig/);
  const fit = html.slice(html.indexOf("function hdtBlock(p)"), html.indexOf("function pinHasStoredLocationType"));
  assert.match(fit, /largestObservedRigFt\(p\)/);
  assert.match(html, /function setApproachRouteHighlight\(index\)/);
});
