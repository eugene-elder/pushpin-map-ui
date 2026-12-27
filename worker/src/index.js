const ALLOWED_ORIGIN = "https://eugene-elder.github.io";
const DATA_OWNER = "eugene-elder";
const DATA_REPO = "pushpin-map-data";
const DATA_REF = "main";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_PIN_TRIES = 5;
const LOCK_SECONDS = 900;
const SATELLITE_NAME = /^[a-zA-Z0-9._-]+\.(webp|png|jpg|jpeg)$/;
const GH_API = "https://api.github.com";

const rateMemory = { fails: 0, lockUntil: 0 };

const CONTENT_TYPES = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

function json(body, status, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({ "content-type": "application/json; charset=utf-8" }, extra || {}),
  });
}

function corsHeaders(origin) {
  const headers = {
    "cache-control": "no-store",
    vary: "Origin",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  };
  if (origin === ALLOWED_ORIGIN) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-headers"] = "Authorization, Content-Type";
    headers["access-control-allow-methods"] = "GET, POST, OPTIONS";
    headers["access-control-expose-headers"] = "Retry-After";
    headers["access-control-max-age"] = "600";
  }
  return headers;
}

function withCors(response, origin, extra) {
  const headers = new Headers(response.headers);
  const cors = Object.assign(corsHeaders(origin), extra || {});
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(response.body, { status: response.status, headers });
}

function originOf(request) {
  return request.headers.get("Origin") || "";
}

function originAllowed(request) {
  return originOf(request) === ALLOWED_ORIGIN;
}

function textEncoder() {
  return new TextEncoder();
}

async function hmacHex(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    textEncoder().encode(String(secret || "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, textEncoder().encode(value));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a, b) {
  const aa = String(a || "");
  const bb = String(b || "");
  const len = Math.max(aa.length, bb.length);
  let out = aa.length === bb.length ? 0 : 1;
  for (let i = 0; i < len; i++) out |= (aa.charCodeAt(i) || 0) ^ (bb.charCodeAt(i) || 0);
  return out === 0;
}

function sessionSecret(env) {
  return env.SESSION_SECRET || env.PIN || "";
}

async function mintSession(env) {
  const expires_at = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomUUID();
  const payload = expires_at + "." + nonce;
  const sig = await hmacHex(sessionSecret(env), payload);
  return { token: payload + "." + sig, expires_at };
}

async function sessionValid(env, token) {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const expires_at = Number(parts[0]);
  if (!Number.isFinite(expires_at) || expires_at <= Date.now()) return false;
  const payload = parts[0] + "." + parts[1];
  const expected = await hmacHex(sessionSecret(env), payload);
  return timingSafeEqual(parts[2], expected);
}

function bearerToken(request) {
  const header = request.headers.get("Authorization") || "";
  const m = /^Bearer\s+(\S+)$/i.exec(header);
  return m ? m[1] : "";
}

async function requireSession(request, env) {
  const token = bearerToken(request);
  if (!token || !(await sessionValid(env, token))) return json({ error: "no_session" }, 401);
  return null;
}

function githubHeaders(env, accept) {
  return {
    Authorization: "Bearer " + (env.GITHUB_TOKEN || ""),
    Accept: accept || "application/vnd.github+json",
    "User-Agent": "pinmap-service",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

function contentsUrl(path) {
  return GH_API + "/repos/" + DATA_OWNER + "/" + DATA_REPO + "/contents/" + path + "?ref=" + DATA_REF;
}

async function githubRaw(env, path) {
  return fetch(contentsUrl(path), { headers: githubHeaders(env, "application/vnd.github.raw") });
}

async function githubJsonFile(env, path) {
  const raw = await githubRaw(env, path);
  if (!raw.ok) {
    const err = new Error("github_" + raw.status);
    err.status = raw.status;
    throw err;
  }
  return raw.json();
}

async function githubFileMeta(env, path) {
  const r = await fetch(contentsUrl(path), { headers: githubHeaders(env, "application/vnd.github+json") });
  if (!r.ok) {
    const err = new Error("github_" + r.status);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

async function githubPutJson(env, path, data, message) {
  const meta = await githubFileMeta(env, path);
  const body = {
    message,
    content: btoa(unescape(encodeURIComponent(JSON.stringify(data, null, 2) + "\n"))),
    sha: meta.sha,
    branch: DATA_REF,
  };
  const r = await fetch(GH_API + "/repos/" + DATA_OWNER + "/" + DATA_REPO + "/contents/" + path, {
    method: "PUT",
    headers: Object.assign({ "content-type": "application/json" }, githubHeaders(env)),
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const err = new Error("github_write_" + r.status);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

function satelliteContentType(filename) {
  const ext = String(filename).split(".").pop().toLowerCase();
  return CONTENT_TYPES[ext] || "application/octet-stream";
}

function decodeFilename(raw) {
  try {
    return decodeURIComponent(raw);
  } catch (_) {
    return null;
  }
}

async function handleUnlock(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!env.PIN) return json({ error: "not_set_up" }, 409);
  const now = Date.now();
  if (rateMemory.lockUntil > now) {
    const retry_after = Math.ceil((rateMemory.lockUntil - now) / 1000);
    return json({ error: "rate_limited", retry_after }, 429, { "retry-after": String(retry_after) });
  }
  let body = null;
  try { body = await request.json(); } catch (_) { body = null; }
  const pin = body && typeof body.pin === "string" ? body.pin : "";
  if (!/^[0-9]{4}$/.test(pin)) return json({ error: "bad_pin_format" }, 400);
  if (!timingSafeEqual(pin, String(env.PIN))) {
    rateMemory.fails += 1;
    const remaining = Math.max(0, MAX_PIN_TRIES - rateMemory.fails);
    if (remaining <= 0) {
      rateMemory.lockUntil = now + LOCK_SECONDS * 1000;
      rateMemory.fails = 0;
      return json({ error: "rate_limited", retry_after: LOCK_SECONDS }, 429, { "retry-after": String(LOCK_SECONDS) });
    }
    return json({ error: "bad_pin", remaining }, 401);
  }
  rateMemory.fails = 0;
  rateMemory.lockUntil = 0;
  return json(await mintSession(env), 200);
}

async function handleData(request, env) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  try {
    const pins = await githubJsonFile(env, "pins.json");
    let watched = {};
    try { watched = await githubJsonFile(env, "watched.json"); } catch (_) { watched = {}; }
    return json({ pins, watched }, 200);
  } catch (_) {
    return json({ error: "upstream" }, 502);
  }
}

async function handleWatched(request, env) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method === "GET") {
    try {
      const watched = await githubJsonFile(env, "watched.json");
      return json({ watched }, 200);
    } catch (_) {
      return json({ error: "upstream" }, 502);
    }
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let body = null;
  try { body = await request.json(); } catch (_) { body = null; }
  const id = body && typeof body.id === "string" ? body.id : "";
  if (!id) return json({ error: "bad_request" }, 400);
  try {
    const watched = await githubJsonFile(env, "watched.json");
    watched[id] = !!body.watched;
    await githubPutJson(env, "watched.json", watched, "Update watched " + id);
    return json({ watched }, 200);
  } catch (_) {
    return json({ error: "upstream" }, 502);
  }
}

async function handleCoeParks(request, env) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  try {
    const coe = await githubJsonFile(env, "coe_parks.json");
    return json(coe, 200);
  } catch (e) {
    if (e && e.status === 404) return json({ error: "not_found" }, 404);
    return json({ error: "upstream" }, 502);
  }
}

function applySiteTypeFlags(pin, siteType) {
  const flags = { rv_park: "is_rv_park", boondock: "is_boondock", other: "is_other", unknown: "is_unknown" };
  for (const key of Object.values(flags)) pin[key] = false;
  if (siteType && flags[siteType]) pin[flags[siteType]] = true;
}

function coordInRange(value, min, max) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function pinCoordChanged(previous, next) {
  const a = Number(previous), b = Number(next);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return a !== b;
  return a !== b;
}

function pinCollectionName(value) {
  if (value === "btbt_pins" || value === "stay_away" || value === "draft_pins" || value === "coe") return value;
  return "pins";
}

function recordMoveId(collection, rec) {
  if (!rec) return null;
  if (collection === "stay_away") return rec.id;
  if (collection === "draft_pins") return rec.draft_id;
  if (collection === "coe") return rec.id || rec.facility_id;
  if (collection === "btbt_pins") return rec.number != null && rec.number !== "" ? rec.number : rec.label;
  return rec.number;
}

function sameRecordId(a, b) {
  return a != null && a !== "" && b != null && b !== "" && String(a) === String(b);
}

function entranceTracksPin(rec, lat, lon) {
  const access = rec && rec.access_geometry && typeof rec.access_geometry === "object" && !Array.isArray(rec.access_geometry) ? rec.access_geometry : null;
  if (!access) return false;
  const eLat = Number(access.entrance_lat), eLon = Number(access.entrance_lon);
  if (!Number.isFinite(eLat) || !Number.isFinite(eLon)) return false;
  return Math.abs(eLat - Number(lat)) < 0.00005 && Math.abs(eLon - Number(lon)) < 0.00005;
}

async function handlePin(request, env) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let body = null;
  try { body = await request.json(); } catch (_) { body = null; }
  const collection = pinCollectionName(body && body.collection);
  const number = body && body.number;
  const updates = body && body.updates && typeof body.updates === "object" ? body.updates : null;
  if (number == null || number === "" || !updates) return json({ error: "bad_request" }, 400);
  if (collection === "pins" && !Number.isFinite(Number(number))) return json({ error: "bad_request" }, 400);
  const hasLat = Object.prototype.hasOwnProperty.call(updates, "lat");
  const hasLon = Object.prototype.hasOwnProperty.call(updates, "lon");
  if (hasLat && !coordInRange(updates.lat, -90, 90)) {
    return json({ error: "bad_coordinates", field: "lat", message: "lat must be a finite JSON number between -90 and 90" }, 400);
  }
  if (hasLon && !coordInRange(updates.lon, -180, 180)) {
    return json({ error: "bad_coordinates", field: "lon", message: "lon must be a finite JSON number between -180 and 180" }, 400);
  }
  try {
    const file = collection === "coe" ? "coe_parks.json" : "pins.json";
    const store = await githubJsonFile(env, file);
    const list = collection === "coe"
      ? (Array.isArray(store.parks) ? store.parks : [])
      : (Array.isArray(store[collection]) ? store[collection] : []);
    const i = list.findIndex((p) => sameRecordId(recordMoveId(collection, p), number) || (collection === "pins" || collection === "btbt_pins" ? Number(p && p.number) === Number(number) && Number.isFinite(Number(number)) : false));
    if (i < 0) return json({ error: "not_found" }, 404);
    const prevLat = list[i].lat, prevLon = list[i].lon;
    const next = Object.assign({}, list[i], updates);
    if (collection === "pins" || collection === "btbt_pins") next.number = list[i].number;
    if (Object.prototype.hasOwnProperty.call(updates, "site_type")) applySiteTypeFlags(next, updates.site_type);
    if ((collection === "pins" || collection === "btbt_pins") && Object.prototype.hasOwnProperty.call(updates, "person") && updates.person == null) next.person = null;
    if (String(next.location_type || "") === "dispersed_public_land") next.visibility = "public";
    const moved = (hasLat && pinCoordChanged(prevLat, next.lat)) || (hasLon && pinCoordChanged(prevLon, next.lon));
    if (moved) next.needs_reverification = true;
    if (moved && entranceTracksPin(list[i], prevLat, prevLon)) {
      next.access_geometry = Object.assign({}, list[i].access_geometry, { entrance_lat: next.lat, entrance_lon: next.lon });
    }
    list[i] = next;
    if (collection === "coe") store.parks = list;
    else store[collection] = list;
    store.updated_at = new Date().toISOString();
    await githubPutJson(env, file, store, "Edit " + collection + " #" + number);
    return json({ ok: true, pin: next, updated_at: store.updated_at }, 200);
  } catch (_) {
    return json({ error: "upstream" }, 502);
  }
}

async function handleSatellite(request, env, rawName) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const filename = decodeFilename(rawName);
  if (!filename || filename.includes("..") || filename.includes("/") || filename.includes("\\") || !SATELLITE_NAME.test(filename)) {
    return json({ error: "bad_filename" }, 400);
  }
  let upstream;
  try {
    upstream = await githubRaw(env, "satellite/" + filename);
  } catch (_) {
    return json({ error: "upstream" }, 502);
  }
  if (upstream.status === 404) return json({ error: "not_found" }, 404);
  if (!upstream.ok) return json({ error: "upstream" }, 502);
  const headers = {
    "content-type": satelliteContentType(filename),
    "cache-control": "private, max-age=3600",
  };
  return new Response(upstream.body, { status: 200, headers });
}

async function handleClientError(request, env) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let body = {};
  try { body = await request.json(); } catch (_) { body = {}; }
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  return json({ ok: true });
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (path === "/" && request.method === "GET") {
    return new Response("pinmap-service ok", { status: 200, headers: { "content-type": "text/plain" } });
  }
  if (path === "/unlock") return handleUnlock(request, env);
  if (path === "/data") return handleData(request, env);
  if (path === "/watched") return handleWatched(request, env);
  if (path === "/coe_parks" || path === "/coe") return handleCoeParks(request, env);
  if (path === "/pin") return handlePin(request, env);
  if (path === "/client-error") return handleClientError(request, env);
  if (path === "/reports/stay-away") return handleStayAwayReport(request, env);
  if (path === "/reports/post-stay") return handlePostStayReport(request, env);
  if (path === "/admin/reports") return handleAdminReports(request, env);
  const decide = /^\/admin\/reports\/([^/]+)\/decide$/.exec(path);
  if (decide) return handleAdminReportDecide(request, env, decodeURIComponent(decide[1]));
  if (path === "/badges/me") return handleBadgesMe(request, env);
  if (path === "/admin/call-queue") return handleAdminCallQueue(request, env);
  const sat = /^\/satellite\/([^/]+)$/.exec(url.pathname);
  if (sat) return handleSatellite(request, env, sat[1]);
  if (url.pathname.startsWith("/satellite/")) return json({ error: "bad_filename" }, 400);
  return json({ error: "not_found" }, 404);
}

const reportMemory = { reports: [], callQueue: [], badges: [] };

function resetReportMemory() {
  reportMemory.reports = [];
  reportMemory.callQueue = [];
  reportMemory.badges = [];
}

async function readJsonBody(request) {
  try { return await request.json(); } catch (_) { return null; }
}

async function handleStayAwayReport(request, env) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const body = await readJsonBody(request);
  if (!body || typeof body !== "object") return json({ error: "bad_request" }, 400);
  const reasons = Array.isArray(body.reasons) ? body.reasons : [];
  if (!reasons.length) return json({ error: "bad_request" }, 400);
  if (reasons.includes("other") && !(body.notes && String(body.notes.other || "").trim())) {
    return json({ error: "note_required" }, 400);
  }
  const report = {
    id: "sar-" + crypto.randomUUID(),
    type: "stay_away",
    status: "pending",
    pin_collection: body.pin_collection || "pins",
    pin_id: body.pin_id,
    pin_name: body.pin_name || "",
    lat: body.lat,
    lon: body.lon,
    reasons,
    notes: body.notes || {},
    rig: body.rig || {},
    created_at: new Date().toISOString(),
  };
  reportMemory.reports.push(report);
  return json({ ok: true, report }, 200);
}

async function handlePostStayReport(request, env) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const body = await readJsonBody(request);
  if (!body || typeof body !== "object" || !body.fit) return json({ error: "bad_request" }, 400);
  const report = {
    id: "psr-" + crypto.randomUUID(),
    type: "post_stay",
    status: "pending",
    pin_collection: body.pin_collection || "pins",
    pin_id: body.pin_id,
    pin_name: body.pin_name || "",
    lat: body.lat,
    lon: body.lon,
    fit: body.fit,
    notes: body.notes || "",
    rig: body.rig || {},
    created_at: new Date().toISOString(),
  };
  reportMemory.reports.push(report);
  return json({ ok: true, report, badge_credit: true }, 200);
}

async function handleAdminReports(request, env) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const url = new URL(request.url);
  const status = url.searchParams.get("status") || "pending";
  const reports = reportMemory.reports.filter((r) => !status || r.status === status);
  return json({ reports, pending_count: reportMemory.reports.filter((r) => r.status === "pending").length }, 200);
}

async function handleAdminReportDecide(request, env, id) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const body = await readJsonBody(request);
  const decision = body && body.decision;
  const allowed = { confirmed_fit: true, no_confirmed_fit: true, stay_away: true, keep_unverified: true };
  if (!allowed[decision]) return json({ error: "bad_request" }, 400);
  const report = reportMemory.reports.find((r) => String(r.id) === String(id));
  if (!report) return json({ error: "not_found" }, 404);
  report.status = "decided";
  report.decision = decision;
  report.decided_at = new Date().toISOString();
  return json({ ok: true, report }, 200);
}

async function handleBadgesMe(request, env) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  return json({ badges: reportMemory.badges }, 200);
}

async function handleAdminCallQueue(request, env) {
  const denied = await requireSession(request, env);
  if (denied) return denied;
  if (request.method === "GET") return json({ parks: reportMemory.callQueue }, 200);
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const body = await readJsonBody(request);
  if (!body || typeof body !== "object") return json({ error: "bad_request" }, 400);
  const pin_id = body.pin_id != null ? String(body.pin_id) : "";
  const i = reportMemory.callQueue.findIndex((p) => pin_id && String(p.pin_id) === pin_id);
  const row = {
    pin_id,
    pin_name: body.pin_name || "",
    phone: body.phone || "",
    notes: body.notes || "",
    updated_at: new Date().toISOString(),
  };
  if (i >= 0) reportMemory.callQueue[i] = Object.assign({}, reportMemory.callQueue[i], row);
  else reportMemory.callQueue.push(row);
  return json({ ok: true, parks: reportMemory.callQueue }, 200);
}

export function resetWorkerMemory() {
  rateMemory.fails = 0;
  rateMemory.lockUntil = 0;
  resetReportMemory();
}

export default {
  async fetch(request, env) {
    env = env || {};
    const origin = originOf(request);
    if (!originAllowed(request) && new URL(request.url).pathname !== "/") {
      return withCors(json({ error: "bad_origin" }, 403), origin);
    }
    try {
      const response = await route(request, env);
      const extra = {};
      if (response.headers.get("cache-control")) extra["cache-control"] = response.headers.get("cache-control");
      if (response.headers.get("retry-after")) extra["retry-after"] = response.headers.get("retry-after");
      return withCors(response, origin, extra);
    } catch (_) {
      return withCors(json({ error: "server_error" }, 500), origin);
    }
  },
};
