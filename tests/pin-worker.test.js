const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const ORIGIN = "https://eugene-elder.github.io";

function request(path, opts = {}) {
  const headers = Object.assign({ Origin: ORIGIN }, opts.headers || {});
  return new Request("https://pinmap-service.eugene-elder.workers.dev" + path, {
    method: opts.method || "GET",
    headers,
    body: opts.body,
  });
}

async function loadWorker() {
  return import("../worker/src/index.js");
}

function samplePins() {
  return {
    updated_at: "2026-12-21T12:00:00Z",
    pins: [
      {
        number: 1,
        place: "Test Park",
        region: "TX",
        color: "Blue",
        lat: 31.0,
        lon: -99.0,
        needs_reverification: false,
      },
    ],
    btbt_pins: [
      {
        number: 90,
        place: "BTBT Pullout",
        color: "Purple",
        lat: 36.6,
        lon: -94.6,
      },
    ],
  };
}

function decodePutBody(init) {
  const payload = JSON.parse(init.body);
  const json = Buffer.from(payload.content, "base64").toString("utf8");
  return JSON.parse(json);
}

describe("pinmap-service POST /pin lat/lon", () => {
  let worker;
  let originalFetch;
  const env = { PIN: "2468", SESSION_SECRET: "test-secret", GITHUB_TOKEN: "gh-test-token" };

  beforeEach(async () => {
    worker = await loadWorker();
    worker.resetWorkerMemory();
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  async function unlockToken() {
    const res = await worker.default.fetch(
      request("/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: "2468" }),
      }),
      env
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.token);
    return body.token;
  }

  function mockPinsStore(pins, captured) {
    globalThis.fetch = async (url, init = {}) => {
      const href = String(url);
      const method = (init.method || "GET").toUpperCase();
      if (href.includes("/contents/pins.json") && method === "GET") {
        const accept = String((init.headers && init.headers.Accept) || "");
        if (accept.includes("raw")) {
          return new Response(JSON.stringify(pins), { status: 200, headers: { "content-type": "application/json" } });
        }
        return new Response(JSON.stringify({ sha: "pins-sha" }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (href.includes("/contents/pins.json") && method === "PUT") {
        captured.puts.push(decodePutBody(init));
        return new Response(JSON.stringify({ content: { sha: "pins-sha-2" } }), { status: 200 });
      }
      throw new Error("unexpected fetch " + method + " " + href);
    };
  }

  async function postPin(token, body) {
    return worker.default.fetch(
      request("/pin", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      env
    );
  }

  it("saves valid lat/lon and automatically sets needs_reverification true", async () => {
    const token = await unlockToken();
    const pins = samplePins();
    const captured = { puts: [] };
    mockPinsStore(pins, captured);

    const res = await postPin(token, {
      collection: "pins",
      number: 1,
      updates: { lat: 32.123456, lon: -97.654321 },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.pin.lat, 32.123456);
    assert.equal(body.pin.lon, -97.654321);
    assert.equal(body.pin.needs_reverification, true);
    assert.equal(captured.puts.length, 1);
    assert.equal(captured.puts[0].pins[0].lat, 32.123456);
    assert.equal(captured.puts[0].pins[0].lon, -97.654321);
    assert.equal(captured.puts[0].pins[0].needs_reverification, true);
  });

  it("sets needs_reverification even when the client sends false", async () => {
    const token = await unlockToken();
    const captured = { puts: [] };
    mockPinsStore(samplePins(), captured);
    const res = await postPin(token, {
      collection: "pins",
      number: 1,
      updates: { lat: 31.5, lon: -99.0, needs_reverification: false },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.pin.needs_reverification, true);
    assert.equal(captured.puts[0].pins[0].needs_reverification, true);
  });

  it("does not force needs_reverification when lat/lon are unchanged", async () => {
    const token = await unlockToken();
    const captured = { puts: [] };
    mockPinsStore(samplePins(), captured);
    const res = await postPin(token, {
      collection: "pins",
      number: 1,
      updates: { lat: 31.0, lon: -99.0, notes: "same spot" },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.pin.lat, 31.0);
    assert.equal(body.pin.lon, -99.0);
    assert.equal(body.pin.needs_reverification, false);
    assert.equal(body.pin.notes, "same spot");
  });

  it("rejects out-of-bounds lat or lon with 400 and does not write", async () => {
    const token = await unlockToken();
    const captured = { puts: [] };
    mockPinsStore(samplePins(), captured);
    for (const updates of [
      { lat: 90.0001, lon: -99 },
      { lat: -90.0001, lon: -99 },
      { lat: 31, lon: 180.0001 },
      { lat: 31, lon: -180.0001 },
    ]) {
      const res = await postPin(token, { collection: "pins", number: 1, updates });
      assert.equal(res.status, 400, JSON.stringify(updates));
      const body = await res.json();
      assert.equal(body.error, "bad_coordinates");
      assert.equal(body.field, "lat" in updates && (updates.lat > 90 || updates.lat < -90) ? "lat" : "lon");
      assert.equal(typeof body.message, "string");
      assert.ok(body.message.length > 0);
    }
    assert.equal(captured.puts.length, 0);
  });

  it("rejects non-numeric lat or lon with 400 and does not write", async () => {
    const token = await unlockToken();
    const captured = { puts: [] };
    mockPinsStore(samplePins(), captured);
    for (const updates of [
      { lat: "31.0", lon: -99 },
      { lat: 31, lon: "-99.0" },
      { lat: null, lon: -99 },
      { lat: 31, lon: null },
      { lat: true, lon: -99 },
      { lat: "nope", lon: "west" },
    ]) {
      const res = await postPin(token, { collection: "pins", number: 1, updates });
      assert.equal(res.status, 400, JSON.stringify(updates));
      const body = await res.json();
      assert.equal(body.error, "bad_coordinates");
      assert.equal(body.field, typeof updates.lat !== "number" || updates.lat === null ? "lat" : "lon");
      assert.equal(typeof body.message, "string");
    }
    assert.equal(captured.puts.length, 0);
  });

  it("keeps Dispersed/Public Land pins public even if the client sends private", async () => {
    const token = await unlockToken();
    const pins = samplePins();
    pins.pins[0].location_type = "dispersed_public_land";
    pins.pins[0].visibility = "public";
    const captured = { puts: [] };
    mockPinsStore(pins, captured);
    const res = await postPin(token, {
      collection: "pins",
      number: 1,
      updates: { location_type: "dispersed_public_land", visibility: "private" },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.pin.visibility, "public");
    assert.equal(captured.puts[0].pins[0].visibility, "public");
  });
});
