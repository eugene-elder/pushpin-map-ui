const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "app.html"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const manifest = fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8");
const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));

function sliceFn(source, name, nextName) {
  const start = source.indexOf("function " + name);
  const end = source.indexOf("function " + nextName);
  assert.ok(start >= 0 && end > start, name + " should be present before " + nextName);
  return source.slice(start, end);
}

test("app.html and index.html ship HDT Pin Map v2026.12.27.6 Pin Details Videos section", () => {
  assert.equal(html, indexHtml);
  assert.equal(version.name, "HDT Pin Map");
  assert.equal(version.version, "v2026.12.27.6");
  assert.match(html, /const UI_VERSION = "v2026\.12\.27\.6"/);
  assert.match(html, /<title>HDT Pin Map · v2026\.12\.27\.6<\/title>/);
  assert.match(html, /manifest\.webmanifest\?v=v2026\.12\.27\.6/);
  assert.match(manifest, /app\.html\?v=2026\.12\.27\.6/);
  assert.match(html, /function detailsVideosCol/);
  assert.match(html, /function detailsVideoSource/);
  assert.match(html, /wrapPinSection\("videos", "Videos \(" \+ pinVideos\(p\)\.length \+ "\)", detailsVideosCol\(p\), "pin-details-videos"\)/);
  assert.match(html, /GMAPS_PIN_ICON/);
  assert.match(html, /sat\.append\("Satellite"\)/);
  assert.match(html, /id="pinDetailsHead"/);
  assert.doesNotMatch(html, /id="pinDetailsDrag"/);
  assert.doesNotMatch(html, />⋮⋮</);
  assert.match(html, /overflow-wrap: anywhere/);
  assert.match(html, /pinmapDetailsDockSize/);
  assert.match(html, /if \(key === "videos"\) return pinVideos\(detailsPin\)\.length > 0;/);
  assert.match(html, /videosBlock\(detailsVideoSource\(p\), col\)/);
  assert.match(html, /No videos yet/);
  const fill = sliceFn(html, "fillPinDetails", "highlightDetailsPin");
  const videosAt = fill.indexOf('wrapPinSection("videos"');
  const weightAt = fill.indexOf('wrapPinSection("weight"');
  const fitAt = fill.indexOf('wrapPinSection("fit"');
  const approachAt = fill.indexOf('wrapPinSection("approach"');
  const parkAt = fill.indexOf('wrapPinSection("park"');
  assert.ok(videosAt > 0 && videosAt < weightAt && weightAt < fitAt && fitAt < approachAt && approachAt < parkAt);
  const park = sliceFn(html, "detailsParkInfo", "detailsVideoSource");
  assert.doesNotMatch(park, /pinVideos\(/);
  assert.doesNotMatch(park, /slice\(0, 4\)/);
  assert.doesNotMatch(park, /HDT videos/);
  assert.doesNotMatch(park, /videoRow\(/);
  assert.match(html, /\.pin-details-videos \.vid:first-of-type/);
  assert.match(html, /html\[data-theme=night\] \.pin-details-videos \.vid label/);
});
