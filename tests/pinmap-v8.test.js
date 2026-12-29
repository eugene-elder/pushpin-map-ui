const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "app.html"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const manifest = fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8");
const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));

test("app.html and index.html ship HDT Pin Map v2026.12.28.12", () => {
  assert.equal(html, indexHtml);
  assert.equal(version.name, "HDT Pin Map");
  assert.equal(version.version, "v2026.12.28.12");
  assert.match(html, /const UI_VERSION = "v2026\.12\.28\.12"/);
  assert.match(html, /<title>HDT Pin Map · v2026\.12\.28\.12<\/title>/);
  assert.match(html, /manifest\.webmanifest\?v=v2026\.12\.28\.12/);
  assert.match(manifest, /"name": "HDT Pin Map"/);
  assert.match(manifest, /"short_name": "HDT Pin Map"/);
  assert.match(manifest, /app\.html\?v=2026\.12\.28\.12/);
  assert.match(html, /class="brand-name">HDT Pin Map/);
  assert.match(html, /class="lock-title">HDT Pin Map/);
  assert.match(html, /id="inviteBox"[\s\S]*<h1>HDT Pin Map<\/h1>/);
  assert.match(html, /About HDT Pin Map/);
  assert.match(html, /Never rely on HDT Pin Map/);
  assert.doesNotMatch(html, /<title>Pin Map/);
  assert.doesNotMatch(html, /class="brand-name">Pin Map/);
  assert.match(html, /pushpin-map-ui/);
  assert.match(html, /pinmap-service\.eugene-elder\.workers\.dev/);
});

test("v8 pin details, about layout, stay-away, nearby default, famcamp glyph, and admin delete", () => {
  assert.match(html, /nearbyMi: 25/);
  assert.match(html, /wrapPinSection\("weight", "Weight Limit"/);
  assert.match(html, /wrapPinSection\("fit", "Rig Fit"/);
  assert.match(html, /wrapPinSection\("approach", "Approach Routes"/);
  assert.match(html, /wrapPinSection\("park", "Park Info"/);
  assert.match(html, /Nearby Locations/);
  assert.match(html, /Satellite View/);
  assert.doesNotMatch(html, /<aside class="about-rail">/);
  assert.match(html, /id="aboutStatsBar"/);
  assert.match(html, /Device vs\. Shared Data/);
  assert.match(html, /id="aboutHelpLegendList"/);
  assert.doesNotMatch(html, /data-legend="StayAway"/);
  assert.match(html, /\["stay_away", "Stay Away"\]/);
  assert.match(html, /function stayAwayRigText/);
  assert.match(html, /STAY AWAY — Do not bring a " \+ rigFitFt\(\) \+ " ft rig/);
  assert.match(html, /M10 2\.6 11\.1 5\.1 13\.8 5\.4 11\.8 7\.2 12\.3 9\.8 10 8\.5 7\.7 9\.8 8\.2 7\.2 6\.2 5\.4 8\.9 5\.1 10 2\.6Z/);
  assert.match(html, /DELETE/);
  assert.match(html, /Permanently delete /);
  assert.match(html, /No pending submissions — all caught up!/);
  assert.match(html, /moved: !!moved/);
  assert.match(html, /You're invited to test HDT Pin Map/);
  assert.match(html, /I'm inviting you to try HDT Pin Map/);
});
