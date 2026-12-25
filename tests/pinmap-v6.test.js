const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "app.html"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const manifest = fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8");

test("app.html and index.html ship Pin Map v2026.12.25.6 veteran FamCamp gate and glyph set", () => {
  assert.equal(html, indexHtml);
  assert.match(html, /const UI_VERSION = "v2026\.12\.25\.6"/);
  assert.match(html, /<title>Pin Map · v2026\.12\.25\.6<\/title>/);
  assert.match(html, /manifest\.webmanifest\?v=v2026\.12\.25\.6/);
  assert.match(manifest, /app\.html\?v=2026\.12\.25\.6/);
  assert.match(html, /id="inviteVeteranCheck"/);
  assert.match(html, /I am a veteran, active duty, or have authorized military base access \(DoD\/MWR\)/);
  assert.match(html, /Check this box if you are a veteran, active-duty\/retired military member, or authorized DoD cardholder with military base access\. It unlocks the Military FamCamps locations on your map and is never shared publicly\./);
  assert.match(html, /Why we ask: Checking this unlocks Military FamCamps and MWR RV parks on your map for eligible users \(veterans, active duty, retirees, and authorized DoD cardholders\)\. We never ask for military IDs or paperwork, and this setting is never shared publicly\./);
  assert.match(html, /id="setVeteranCheck"/);
  assert.match(html, /id="aboutFamcamp"/);
  assert.match(html, /Military FamCamps \(Veterans &amp; Authorized DoD Access\)/);
  assert.match(html, /\/auth\/me/);
  assert.match(html, /canSeeFamCamps/);
  assert.match(html, /#334155/);
  assert.match(html, /#fbbf24/);
  assert.match(html, /M10 2\.5 12\.2 7\.2 17\.3 7\.8 13\.5 11\.3 14\.5 16\.4 10 13\.9 5\.5 16\.4 6\.5 11\.3 2\.7 7\.8 7\.8 7\.2 10 2\.5Z/);
  assert.match(html, /stroke-dasharray="4\.5 3"/);
});
