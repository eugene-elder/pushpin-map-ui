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

  it("moves a pin without wiping person and syncs a matching entrance", async () => {
    const token = await unlockToken();
    const pins = samplePins();
    pins.pins[0].person = "Sister";
    pins.pins[0].access_geometry = { entrance_lat: 31.0, entrance_lon: -99.0, summary: "Gate" };
    const captured = { puts: [] };
    mockPinsStore(pins, captured);
    const res = await postPin(token, {
      collection: "pins",
      number: 1,
      updates: { lat: 32.5, lon: -97.25 },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.pin.lat, 32.5);
    assert.equal(body.pin.lon, -97.25);
    assert.equal(body.pin.person, "Sister");
    assert.equal(body.pin.needs_reverification, true);
    assert.equal(body.pin.access_geometry.entrance_lat, 32.5);
    assert.equal(body.pin.access_geometry.entrance_lon, -97.25);
    assert.equal(body.pin.access_geometry.summary, "Gate");
    assert.equal(captured.puts[0].pins[0].person, "Sister");
  });

  it("saves stay-away, draft, BTBT label, and COE park moves", async () => {
    const token = await unlockToken();
    const pins = samplePins();
    pins.stay_away = [{ id: "SA1", name: "Steep Lot", lat: 35.2, lon: -101.8 }];
    pins.draft_pins = [{ draft_id: "D1", name: "Draft Stop", lat: 35.5, lon: -97.5 }];
    pins.btbt_pins.push({ label: "BT-9", place: "Label Only BTBT", lat: 34.1, lon: -95.2 });
    const captured = { puts: [], coePuts: [] };
    mockPinsStore(pins, captured);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      const href = String(url);
      const method = (init.method || "GET").toUpperCase();
      if (href.includes("/contents/coe_parks.json") && method === "GET") {
        const accept = String((init.headers && init.headers.Accept) || "");
        if (accept.includes("raw")) {
          return new Response(JSON.stringify({ parks: [{ id: "COE-1", name: "Test COE Park", lat: 31.4, lon: -97.1 }] }), { status: 200 });
        }
        return new Response(JSON.stringify({ sha: "coe-sha" }), { status: 200 });
      }
      if (href.includes("/contents/coe_parks.json") && method === "PUT") {
        captured.coePuts.push(decodePutBody(init));
        return new Response(JSON.stringify({ content: { sha: "coe-sha-2" } }), { status: 200 });
      }
      return originalFetch(url, init);
    };

    const stay = await postPin(token, { collection: "stay_away", number: "SA1", updates: { lat: 35.3, lon: -101.7 } });
    assert.equal(stay.status, 200);
    assert.equal((await stay.json()).pin.lat, 35.3);

    const draft = await postPin(token, { collection: "draft_pins", number: "D1", updates: { lat: 35.6, lon: -97.4 } });
    assert.equal(draft.status, 200);
    assert.equal((await draft.json()).pin.lon, -97.4);

    const btbt = await postPin(token, { collection: "btbt_pins", number: "BT-9", updates: { lat: 34.2, lon: -95.1 } });
    assert.equal(btbt.status, 200);
    assert.equal((await btbt.json()).pin.label, "BT-9");

    const coe = await postPin(token, { collection: "coe", number: "COE-1", updates: { lat: 31.5, lon: -97.0 } });
    assert.equal(coe.status, 200);
    assert.equal((await coe.json()).pin.lat, 31.5);
    assert.equal(captured.coePuts.length, 1);
    assert.equal(captured.coePuts[0].parks[0].lon, -97.0);
  });
});

describe("pinmap-service POST /client-error", () => {
  let worker;
  const env = { PIN: "2468", SESSION_SECRET: "test-secret", GITHUB_TOKEN: "gh-test-token" };

  beforeEach(async () => {
    worker = await loadWorker();
    worker.resetWorkerMemory();
  });

  it("accepts an authenticated compact client error payload", async () => {
    const unlock = await worker.default.fetch(
      request("/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: "2468" }),
      }),
      env
    );
    const token = (await unlock.json()).token;
    const res = await worker.default.fetch(
      request("/client-error", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({
          path: "/pin",
          method: "POST",
          status: 502,
          code: "upstream",
          message: "save failed",
          detail: "",
          app_version: "v2026.12.29.10",
        }),
      }),
      env
    );
    assert.equal(res.status, 200);
    assert.equal((await res.json()).ok, true);
  });

  it("rejects unauthenticated client error reports", async () => {
    const res = await worker.default.fetch(
      request("/client-error", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: "/pin", method: "POST", status: 500 }),
      }),
      env
    );
    assert.equal(res.status, 401);
  });
});
