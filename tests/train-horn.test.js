const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const HORN = path.join(ROOT, "assets", "train-horn.mp3");
const EXPECTED_SHA = "7e84ef24d7f55b14b405cbaa4828a1a7e912dbac4cc4ab83e58f8f0c0f61e66e";

describe("train-horn.mp3 asset", () => {
  it("matches Eugene's CC0 S-3L double-toot clip", () => {
    const buf = fs.readFileSync(HORN);
    assert.equal(buf.length, 18851);
    assert.equal(crypto.createHash("sha256").update(buf).digest("hex"), EXPECTED_SHA);
  });

  it("is wired in app.html and the synthesized WAV horn is gone", () => {
    const html = fs.readFileSync(path.join(ROOT, "app.html"), "utf8");
    assert.match(html, /assets\/train-horn\.mp3/);
    assert.match(html, /new Audio\(TRAIN_HORN_SRC\)/);
    assert.match(html, /<rect x="6" y="3" width="12" height="14" rx="3"\/>/);
    assert.match(html, /border: 1.5px solid #d97706; background: #fffbeb; color: #b45309;/);
    assert.match(html, /\.train-tracks-btn\[aria-pressed="false"\], \.train-tracks-ind\.heard \{ background: #f8fafc; color: #64748b; border-color: #cbd5e1; \}/);
    assert.equal(html.includes('M8 3v18M16 3v18M5 7h14M5 12h14M5 17h14'), false);
    assert.match(html, /if \(kind === "train"\) icon\.innerHTML = TRAIN_TRACKS_SVG;/);
    assert.equal(html.includes("trainHornWavUri"), false);
    assert.equal(html.includes("data:audio/wav"), false);
    assert.equal(html.includes("RIFF"), false);
    assert.equal(fs.existsSync(path.join(ROOT, "assets", "train-horn.wav")), false);
  });
});
