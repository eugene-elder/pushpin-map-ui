const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "app.html"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const manifest = fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8");
const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));

function lockBoxMarkup(source) {
  const start = source.indexOf('<div id="lockBox">');
  const end = source.indexOf('<div id="inviteBox"');
  assert.ok(start >= 0 && end > start, "lockBox markup should be present");
  return source.slice(start, end);
}

test("app.html and index.html ship HDT Pin Map v2026.12.27.3 unified sign-in", () => {
  assert.equal(html, indexHtml);
  assert.equal(version.name, "HDT Pin Map");
  assert.equal(version.version, "v2026.12.27.3");
  assert.match(html, /const UI_VERSION = "v2026\.12\.27\.3"/);
  assert.match(html, /<title>HDT Pin Map · v2026\.12\.27\.3<\/title>/);
  assert.match(html, /manifest\.webmanifest\?v=v2026\.12\.27\.3/);
  assert.match(manifest, /app\.html\?v=2026\.12\.27\.3/);
  const lock = lockBoxMarkup(html);
  assert.match(lock, /class="lock-title">HDT Pin Map/);
  assert.match(lock, /id="signInEmail"/);
  assert.match(lock, /id="signInPin"/);
  assert.match(lock, /id="signInSubmit"/);
  assert.doesNotMatch(lock, /Forgot PIN or email\?/);
  assert.doesNotMatch(lock, /text or email Eugene/);
  assert.doesNotMatch(html, /text or email Eugene/);
  assert.match(html, /preserveAspectRatio="xMidYMid meet"/);
  assert.doesNotMatch(html, /preserveAspectRatio="none"/);
  assert.match(html, /html\.main-layer-outline #usmap \{ display: block; width: min\(100cqw, calc\(100cqh \* 1000 \/ 678\)\); height: min\(100cqh, calc\(100cqw \* 678 \/ 1000\)\);/);
  assert.match(html, /#visitedMapSvg \{ display: block; width: min\(100cqw, calc\(100cqh \* 1000 \/ 780\)\); height: min\(100cqh, calc\(100cqw \* 780 \/ 1000\)\);/);
  assert.match(html, /id="visitedMapCaption"/);
  assert.match(html, /Your digital RV sticker map — track every state and province your rig has rolled through\. Zoom in and tap any state to place or peel off its sticker\./);
  assert.doesNotMatch(html, /Just like the sticker map on the outside of your RV/);
  assert.match(html, /id="visitedZoomIn"/);
  assert.match(html, /id="visitedZoomOut"/);
  assert.match(html, /id="visitedZoomReset"/);
  assert.doesNotMatch(html, /id="visitedStateCard"/);
  assert.doesNotMatch(html, /id="visitedCatchUpBtn"/);
  assert.doesNotMatch(html, /id="visitedModeHeat"/);
  assert.match(html, /\.visited-map-body \{ position: relative; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; \}/);
  assert.match(html, /id="pinsDrawerToggle"/);
  assert.match(html, /aria-label="Show Pins"/);
  assert.match(html, /Show Pins/);
  assert.match(html, /Hide Pins/);
  assert.match(html, /id="rotateLeftBtn"/);
  assert.match(html, /id="rotateRightBtn"/);
  assert.match(html, /id="resetNorthBtn"/);
  assert.match(html, /id="parkRotateLeft"/);
  assert.match(html, /vendor\/leaflet-rotate\.js/);
  assert.doesNotMatch(lock, /Admin PIN/);
  assert.doesNotMatch(lock, /Tester Login/);
  assert.doesNotMatch(lock, /loginTabAdmin/);
  assert.doesNotMatch(lock, /loginTabTester/);
  assert.match(html, /pinmap_remembered_user_v1/);
  assert.match(html, /\/auth\/login/);
  assert.match(html, /This invite has already been activated — sign in below\./);
  assert.match(html, /Please enter your email address and PIN\./);
});
