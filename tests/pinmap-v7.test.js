const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "app.html"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const manifest = fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8");
const data = require(path.join(root, "assets", "visited-map-data.js"));
const visitedJs = fs.readFileSync(path.join(root, "assets", "visited-map.js"), "utf8");

test("app.html and index.html ship HDT Pin Map v2026.12.25.12 My Visited Map", () => {
  assert.equal(html, indexHtml);
  assert.match(html, /const UI_VERSION = "v2026\.12\.25\.12"/);
  assert.match(html, /<title>HDT Pin Map · v2026\.12\.25\.12<\/title>/);
  assert.match(html, /manifest\.webmanifest\?v=v2026\.12\.25\.12/);
  assert.match(manifest, /app\.html\?v=2026\.12\.25\.12/);
  assert.match(html, /id="visitedMapBtn"/);
  assert.match(html, /My Visited Map/);
  assert.match(html, /Private to your account/);
  assert.match(html, /id="visitedMapCounter"/);
  assert.doesNotMatch(html, /Quick Catch-Up Mode/);
  assert.doesNotMatch(html, /Sticker Colors/);
  assert.doesNotMatch(html, /Heat Map/);
  assert.doesNotMatch(html, /id="visitedStateCard"/);
  assert.doesNotMatch(html, /Mark State Visited/);
  assert.match(html, /id="visitedZoomIn"/);
  assert.match(html, /id="visitedStatesToggle"/);
  assert.match(html, /id="personalPinStateCode"/);
  assert.match(html, /id="personalPinVisitedDate"/);
  assert.match(html, /assets\/visited-map-data\.js/);
  assert.match(html, /assets\/visited-map\.js/);
  assert.match(visitedJs, /visited_states/);
  assert.match(visitedJs, /source_pin_key/);
  assert.match(visitedJs, /Mark as Visited/);
  assert.match(data.source, /Natural Earth/);
  assert.equal(data.usStates.length, 50);
  assert.equal(data.provinces.length, 13);
  ["AK", "HI", "TX", "CA", "ME"].forEach((code) => assert.ok(data.shapes[code] && data.shapes[code].d, code));
  ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"].forEach((code) => {
    assert.ok(data.shapes[code] && data.shapes[code].d, code);
  });
  assert.ok(data.shapes.AK.inset === "ak");
  assert.ok(data.shapes.HI.inset === "hi");
  assert.equal(data.geojson.features.length, 64);
});
