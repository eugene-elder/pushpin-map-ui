const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const ORIGIN = "https://eugene-elder.github.io";
const TINY_WEBP = Buffer.from("UklGRiQAAABXRUJQVlA4WAoAAAAQAAAAAAAAAAAAAAA=", "base64");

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

describe("pinmap-service /satellite/<filename>", () => {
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

  it("rejects satellite fetches without a session", async () => {
    const res = await worker.default.fetch(request("/satellite/pin-13.webp"), env);
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: "no_session" });
    assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN);
  });

  it("rejects path traversal, slashes, and unexpected extensions", async () => {
    const token = await unlockToken();
    const auth = { Authorization: "Bearer " + token };
    for (const path of [
      "/satellite/%2e%2e%2fpins.json",
      "/satellite/%2e%2e.webp",
      "/satellite/foo/bar.webp",
      "/satellite/pin-13.gif",
      "/satellite/pin 13.webp",
      "/satellite/pin-13.webp.exe",
    ]) {
      const res = await worker.default.fetch(request(path, { headers: auth }), env);
      assert.equal(res.status, 400, path);
      const body = await res.json();
      assert.equal(body.error, "bad_filename", path);
    }
  });

  it("returns the private GitHub WebP with image Content-Type and cache headers", async () => {
    const token = await unlockToken();
    globalThis.fetch = async (url, init) => {
      assert.match(String(url), /\/repos\/eugene-elder\/pushpin-map-data\/contents\/satellite\/btbt-1027\.webp\?ref=main$/);
      assert.equal(init.headers.Accept, "application/vnd.github.raw");
      assert.equal(init.headers.Authorization, "Bearer gh-test-token");
      return new Response(TINY_WEBP, { status: 200, headers: { "content-type": "application/octet-stream" } });
    };
    const res = await worker.default.fetch(
      request("/satellite/btbt-1027.webp", { headers: { Authorization: "Bearer " + token } }),
      env
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/webp");
    assert.equal(res.headers.get("cache-control"), "private, max-age=3600");
    assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.equal(buf.length, TINY_WEBP.length);
  });

  it("maps png and jpeg extensions to the matching Content-Type", async () => {
    const token = await unlockToken();
    globalThis.fetch = async () => new Response(TINY_WEBP, { status: 200 });
    const png = await worker.default.fetch(
      request("/satellite/pin-1.png", { headers: { Authorization: "Bearer " + token } }),
      env
    );
    assert.equal(png.status, 200);
    assert.equal(png.headers.get("content-type"), "image/png");
    const jpg = await worker.default.fetch(
      request("/satellite/pin-1.jpg", { headers: { Authorization: "Bearer " + token } }),
      env
    );
    assert.equal(jpg.headers.get("content-type"), "image/jpeg");
    const jpeg = await worker.default.fetch(
      request("/satellite/pin-1.jpeg", { headers: { Authorization: "Bearer " + token } }),
      env
    );
    assert.equal(jpeg.headers.get("content-type"), "image/jpeg");
  });

  it("passes GitHub 404 through as 404", async () => {
    const token = await unlockToken();
    globalThis.fetch = async () => new Response("missing", { status: 404 });
    const res = await worker.default.fetch(
      request("/satellite/missing.webp", { headers: { Authorization: "Bearer " + token } }),
      env
    );
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: "not_found" });
  });
});
