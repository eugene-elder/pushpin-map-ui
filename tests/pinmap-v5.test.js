const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "app.html"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const manifest = fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8");

test("app.html and index.html ship HDT Pin Map v2026.12.28.10 account preference sync", () => {
  assert.equal(html, indexHtml);
  assert.match(html, /const UI_VERSION = "v2026\.12\.28\.10"/);
  assert.match(html, /<title>HDT Pin Map · v2026\.12\.28\.10<\/title>/);
  assert.match(html, /manifest\.webmanifest\?v=v2026\.12\.28\.10/);
  assert.match(manifest, /app\.html\?v=2026\.12\.28\.10/);
  assert.match(html, /\/preferences/);
  assert.match(html, /user_preferences/);
  assert.match(html, /watched_videos/);
  assert.match(html, /disclaimer_version/);
  assert.match(html, /train_horn_heard_pins/);
  assert.match(html, /train_horn_explainer_seen/);
  assert.match(html, /train_horn_enabled/);
  assert.match(html, /Device vs\. Shared Data/);
  assert.match(html, /Synced across your phone, tablet, and desktop under your account/);
  assert.match(html, /Saved on this device only/);
  assert.match(html, /Shared community map/);
  assert.match(html, /Personal pins, My Rig, watched videos, disclaimer acceptance, and train-horn alerts sync across your devices under your account/);
  assert.match(html, /Sign-in and display choices stay on this device/);
  assert.match(html, /Public parks and Corps campgrounds are shared/);
  assert.doesNotMatch(html, /Your My Rig settings stay private on your device/);
});
