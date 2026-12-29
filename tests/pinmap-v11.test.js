const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "app.html"), "utf8");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const manifest = fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8");
const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8"));

test("app.html and index.html ship HDT Pin Map v2026.12.28.13 zoom scaling, clustering, and admin zoom readout", () => {
  assert.equal(html, indexHtml);
  assert.equal(version.name, "HDT Pin Map");
  assert.equal(version.version, "v2026.12.28.13");
  assert.match(html, /const UI_VERSION = "v2026\.12\.28\.13"/);
  assert.match(html, /<title>HDT Pin Map · v2026\.12\.28\.13<\/title>/);
  assert.match(html, /manifest\.webmanifest\?v=v2026\.12\.28\.13/);
  assert.match(manifest, /app\.html\?v=2026\.12\.28\.13/);
  assert.match(html, /function pinVisualScale/);
  assert.match(html, /function pinClusteringOn/);
  assert.match(html, /function clusterScreenItems/);
  assert.match(html, /function zoomIntoPinCluster/);
  assert.match(html, /function updateAdminZoomReadout/);
  assert.match(html, /id="adminZoomReadout"/);
  assert.match(html, /PIN_CLUSTER_RADIUS_PX = 58/);
  assert.match(html, /PIN_DETAIL_ZOOM = 8/);
  assert.match(html, /PIN_CLUSTER_ZOOM = 6\.5/);
  assert.match(html, /transform-origin: 50% 100%/);
  const svgMarkup = html.slice(html.indexOf("function pushpinSvgMarkup"), html.indexOf("function legendGlyphIcon"));
  assert.doesNotMatch(svgMarkup, /pin-num/);
  assert.doesNotMatch(svgMarkup, /pushpinNumberMarkup/);
  assert.match(html, /function pushpinNumberMarkup/);
  assert.match(html, /--pin-visual-scale/);
  assert.match(html, /function sourceDisplayName/);
  assert.match(html, /Nearby Park Sweep/);
  assert.match(html, /function sourceChildren/);
  assert.match(html, /function sourceRevealsUnverified/);
  assert.match(html, /Needs RV Entrance/);
  assert.match(html, /Sightseeing \/ Day Stops/);
  assert.match(html, /Needs Verification/);
  assert.match(html, /nearby_25mi_sweep/);
  assert.doesNotMatch(html, /SOURCE_WALL = "Wall Map \/ Manual"/);
  assert.doesNotMatch(html, /id="fitSel"/);
  assert.doesNotMatch(html, /id="hdtFilterTitle"/);
  assert.doesNotMatch(html, /id="setStartFit"/);
  assert.doesNotMatch(html, /filters\.fit/);
  assert.match(html, /\["human", "Verified by you or a driver"\]/);
  assert.match(html, /\["ai", "AI checked"\]/);
  assert.match(html, /\["park_listing", "Park listing"\]/);
  assert.match(html, /\["unverified", "Unverified"\]/);
  assert.match(html, /function pinVerifiedBy/);
  assert.doesNotMatch(html, /\["best guess", "Needs Review"\]/);
  assert.match(html, /\["no verified fit", "No Fit \/ Too Small"\]/);
  assert.match(html, /function newStatusLabel\(\) \{ return "New \(last "/);
  assert.match(html, /id="btbtSort"/);
  assert.match(html, /<option value="state">State<\/option>/);
  assert.match(html, /<option value="place">Name A-Z<\/option>/);
  assert.match(html, /<option value="newest" selected>Newest video<\/option>/);
  assert.doesNotMatch(html, /Place A-Z/);
  assert.doesNotMatch(html, /value="confidence"/);
  const sortAt = html.indexOf('id="btbtSort"');
  const listAt = html.indexOf('id="list"');
  const statusAt = html.indexOf('id="statusTitle"');
  assert.ok(statusAt > 0 && sortAt > statusAt && listAt > sortAt);
  assert.match(html, /class="list-sort"/);
  assert.match(html, /pin-details-stay-actions/);
  assert.match(html, /pin-details-stay-alert/);
  assert.match(html, /pin-details-stay-actions/);
  assert.match(html, /stayAwayBanner\(p\)/);
  assert.doesNotMatch(html, /col\.append\(stayAwayBanner\(p\)/);
  assert.match(html, /\["stay_away", "Stay Away"\]/);
  assert.match(html, /let stayAwayOpen = false;/);
  assert.match(html, /function stayAwayBaseMatches/);
  assert.doesNotMatch(html, /let stayAwayOpen = true;/);
  assert.doesNotMatch(html, /frag\.append\(stayAwayCard\(p\)\)/);
  assert.match(html, /pin-details-primary-actions/);
  assert.match(html, /function pinPhone/);
  assert.match(html, /function pinMapLatLon/);
  assert.match(html, /p\.primary\.phone/);
  assert.match(html, /access\.entrance_lat/);
});

test("Combined Length 65 updates rig-fit tooltips and help text", () => {
  const vm = require("node:vm");
  const start = html.indexOf("function savedRigLengthFt");
  const end = html.indexOf("function statusFitLabels");
  assert.ok(start >= 0 && end > start, "rig-fit label helpers should be present");
  const context = { settings: { rigLengthFt: 65 } };
  vm.runInNewContext(html.slice(start, end), context);
  assert.equal(context.rigFitFt(), 65);
  const texts = [
    context.statusInfoText(),
    context.verifiedPinsStandardTip(),
    context.satZoomHintText(),
    context.satZoomInfoText(),
    context.stayAwayRigText(),
    context.hdtBadgeLabel(),
    context.combinedLengthHelpText(),
    context.liveSettingInfo("Satellite View zoom", "").text,
    context.liveSettingInfo("Combined Length", "").text,
    context.liveSettingInfo("Drafts (Draft-Pin Mode)", "").text,
  ];
  for (const text of texts) {
    assert.match(text, /65/);
    assert.doesNotMatch(text, /70\+ ft/);
  }
  assert.match(context.statusInfoText(), /Verified by you or a driver/);
  assert.match(context.statusInfoText(), /AI checked/);
  assert.match(context.statusInfoText(), /Park listing/);
  assert.match(context.statusInfoText(), /Unverified/);
  assert.equal(context.stayAwayRigText(), "STAY AWAY — Do not bring a 65 ft rig");
  context.settings.rigLengthFt = null;
  assert.equal(context.rigFitFt(), 72);
  assert.match(context.combinedLengthHelpText(), /fall back to 72 ft labels/);
  assert.match(html, /Built for 70\+ ft Big-Rig RVs/);
  assert.match(html, /id="coePad70"/);
  assert.match(html, /70\+ ft sites/);
});

test("pinRecordCode returns the stored code for each record type", () => {
  const vm = require("node:vm");
  const start = html.indexOf("function pinRecordCode");
  const end = html.indexOf("function pinSearchIdTokens");
  assert.ok(start >= 0 && end > start, "pinRecordCode should be present");
  const context = {
    isPersonalPin: (p) => !!(p && p.is_personal),
    isCoePark: (p) => !!(p && p.layer === "coe"),
    isDraft: (p) => !!(p && p.layer === "draft"),
    isStayAwayPin: (p) => !!(p && p.layer === "stay"),
    pinIsBtbt: (p) => !!(p && p.layer === "btbt"),
  };
  vm.runInNewContext(html.slice(start, end), context);
  assert.equal(context.pinRecordCode({ number: 91 }), "91");
  assert.equal(context.pinRecordCode({ layer: "btbt", label: "B70", number: 70 }), "B70");
  assert.equal(context.pinRecordCode({ layer: "coe", code: "C1", id: "COE-1" }), "C1");
  assert.equal(context.pinRecordCode({ is_personal: true, code: "P3", label: "P" }), "P3");
  assert.equal(context.pinRecordCode({ is_personal: true, label: "P" }), "");
  assert.equal(context.pinRecordCode({ layer: "coe", id: "COE-1" }), "");
  assert.equal(context.pinRecordCode({ layer: "stay", id: "SA1" }), "SA1");
  assert.equal(context.pinRecordCode({ layer: "draft", draft_id: "D4" }), "D4");
  assert.match(html, /function pinRecordCode\(p\)/);
});
