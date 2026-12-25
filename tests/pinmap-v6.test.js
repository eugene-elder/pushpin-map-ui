const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "app.html"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const manifest = fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8");

test("app.html and index.html ship HDT Pin Map v2026.12.25.10 veteran FamCamp gate and glyph set", () => {
  assert.equal(html, indexHtml);
  assert.match(html, /const UI_VERSION = "v2026\.12\.25\.10"/);
  assert.match(html, /<title>HDT Pin Map · v2026\.12\.25\.10<\/title>/);
  assert.match(html, /manifest\.webmanifest\?v=v2026\.12\.25\.10/);
  assert.match(manifest, /app\.html\?v=2026\.12\.25\.10/);
  assert.match(html, /id="inviteVeteranCheck"/);
  assert.match(html, /I am a veteran, active duty, or have authorized military base access \(DoD\/MWR\)/);
  assert.match(html, /Check this box if you are a veteran, active-duty\/retired military member, or authorized DoD cardholder with military base access\. It unlocks the Military Family Camps locations on your map and is never shared publicly\./);
  assert.match(html, /Why we ask: Checking this unlocks Military Family Camps and MWR RV parks on your map for eligible users \(veterans, active duty, retirees, and authorized DoD cardholders\)\. We never ask for military IDs or paperwork, and this setting is never shared publicly\./);
  assert.match(html, /id="setVeteranCheck"/);
  assert.match(html, /id="aboutFamcamp"/);
  assert.match(html, /Military Family Camps \(Veterans &amp; Authorized DoD Access\)/);
  assert.match(html, /\/auth\/me/);
  assert.match(html, /canSeeFamCamps/);
  assert.match(html, /#334155/);
  assert.match(html, /#fbbf24/);
  assert.match(html, /M10 2\.6 11\.1 5\.1 13\.8 5\.4 11\.8 7\.2 12\.3 9\.8 10 8\.5 7\.7 9\.8 8\.2 7\.2 6\.2 5\.4 8\.9 5\.1 10 2\.6Z/);
  assert.match(html, /M4\.5 12\.6 10 9\.6l5\.5 3v2\.3L10 11\.9l-5\.5 3v-2\.3Z/);
  assert.match(html, /stroke-dasharray="4\.5 3"/);
});
