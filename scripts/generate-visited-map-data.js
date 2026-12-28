#!/usr/bin/env node
"use strict";

/**
 * Build compact public-domain sticker-map shapes from Natural Earth 1:50m
 * admin-1 boundaries with large lakes punched out (naturalearthdata.com,
 * public domain). The lakes-cut land polygons keep the Great Lakes as water
 * and leave Michigan's Upper and Lower Peninsulas separated.
 *
 * Usage:
 *   node scripts/generate-visited-map-data.js /path/to/ne_50m_admin_1_states_provinces_lakes.geojson
 */

const fs = require("fs");
const path = require("path");

const SRC = process.argv[2] || "/tmp/visited-map-src/ne_50m_admin1_lakes.geojson";
const OUT = path.join(__dirname, "..", "assets", "visited-map-data.js");

const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD",
  "MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC",
  "SD","TN","TX","UT","VT","VA","WA","WV","WI","WY",
];
const CA_PROVINCES = ["AB","BC","MB","NB","NL","NS","NT","NU","ON","PE","QC","SK","YT"];
const KEEP = new Set(US_STATES.concat(["DC"], CA_PROVINCES));

const NAMES = {
  AL:"Alabama", AK:"Alaska", AZ:"Arizona", AR:"Arkansas", CA:"California", CO:"Colorado", CT:"Connecticut",
  DE:"Delaware", DC:"District of Columbia", FL:"Florida", GA:"Georgia", HI:"Hawaii", ID:"Idaho", IL:"Illinois",
  IN:"Indiana", IA:"Iowa", KS:"Kansas", KY:"Kentucky", LA:"Louisiana", ME:"Maine", MD:"Maryland",
  MA:"Massachusetts", MI:"Michigan", MN:"Minnesota", MS:"Mississippi", MO:"Missouri", MT:"Montana",
  NE:"Nebraska", NV:"Nevada", NH:"New Hampshire", NJ:"New Jersey", NM:"New Mexico", NY:"New York",
  NC:"North Carolina", ND:"North Dakota", OH:"Ohio", OK:"Oklahoma", OR:"Oregon", PA:"Pennsylvania",
  RI:"Rhode Island", SC:"South Carolina", SD:"South Dakota", TN:"Tennessee", TX:"Texas", UT:"Utah",
  VT:"Vermont", VA:"Virginia", WA:"Washington", WV:"West Virginia", WI:"Wisconsin", WY:"Wyoming",
  AB:"Alberta", BC:"British Columbia", MB:"Manitoba", NB:"New Brunswick", NL:"Newfoundland and Labrador",
  NS:"Nova Scotia", NT:"Northwest Territories", NU:"Nunavut", ON:"Ontario", PE:"Prince Edward Island",
  QC:"Quebec", SK:"Saskatchewan", YT:"Yukon",
};

function albersRaw(lon, lat, lon0, lat0, lat1, lat2) {
  const phi = lat * Math.PI / 180;
  const lam = lon * Math.PI / 180;
  const phi0 = lat0 * Math.PI / 180;
  const phi1 = lat1 * Math.PI / 180;
  const phi2 = lat2 * Math.PI / 180;
  const lam0 = lon0 * Math.PI / 180;
  const n = 0.5 * (Math.sin(phi1) + Math.sin(phi2));
  const C = Math.cos(phi1) * Math.cos(phi1) + 2 * n * Math.sin(phi1);
  const rho0 = Math.sqrt(Math.max(0, C - 2 * n * Math.sin(phi0))) / n;
  const rho = Math.sqrt(Math.max(0, C - 2 * n * Math.sin(phi))) / n;
  const theta = n * (lam - lam0);
  return [rho * Math.sin(theta), rho0 - rho * Math.cos(theta)];
}

function ringsOf(geom) {
  if (!geom) return [];
  if (geom.type === "Polygon") return [geom.coordinates];
  if (geom.type === "MultiPolygon") return geom.coordinates;
  return [];
}

function polyCentroidLonLat(poly) {
  const ring = poly && poly[0];
  if (!ring || !ring.length) return [0, 0];
  let x = 0, y = 0;
  ring.forEach((c) => { x += c[0]; y += c[1]; });
  return [x / ring.length, y / ring.length];
}

function clipHawaiiMainIslands(feat) {
  const polys = ringsOf(feat.geometry).filter((poly) => {
    const c = polyCentroidLonLat(poly);
    return c[0] > -161.2 && c[1] < 23.2;
  });
  return {
    type: "Feature",
    properties: feat.properties,
    geometry: polys.length === 1 ? { type: "Polygon", coordinates: polys[0] } : { type: "MultiPolygon", coordinates: polys },
  };
}

function dist2(a, b) {
  const dx = a[0] - b[0], dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

function douglasPeucker(points, tol) {
  if (points.length <= 2) return points.slice();
  const sqTol = tol * tol;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let maxD = 0, idx = -1;
    const a = points[start], b = points[end];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy || 1;
    for (let i = start + 1; i < end; i++) {
      const p = points[i];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
      const proj = [a[0] + t * dx, a[1] + t * dy];
      const d = dist2(p, proj);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > sqTol && idx !== -1) {
      keep[idx] = 1;
      stack.push([start, idx], [idx, end]);
    }
  }
  const out = [];
  for (let i = 0; i < points.length; i++) if (keep[i]) out.push(points[i]);
  return out;
}

function ringArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return a / 2;
}

function centroidOf(ring) {
  let x = 0, y = 0, a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    x += (ring[j][0] + ring[i][0]) * f;
    y += (ring[j][1] + ring[i][1]) * f;
    a += f;
  }
  if (Math.abs(a) < 1e-9) {
    const mid = ring[Math.floor(ring.length / 2)] || [0, 0];
    return mid;
  }
  return [x / (3 * a), y / (3 * a)];
}

function round1(n) { return Math.round(n * 10) / 10; }
function round3(n) { return Math.round(n * 1000) / 1000; }

function pathFromRings(rings) {
  return rings.map((ring) => {
    if (!ring.length) return "";
    let d = "M" + round1(ring[0][0]) + " " + round1(ring[0][1]);
    for (let i = 1; i < ring.length; i++) d += "L" + round1(ring[i][0]) + " " + round1(ring[i][1]);
    return d + "Z";
  }).join("");
}

function simplifyLonLatRing(ring, tol) {
  const pts = ring.map((p) => [p[0], p[1]]);
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  const simple = douglasPeucker(pts, tol);
  if (simple.length < 3) return null;
  simple.push(simple[0].slice());
  return simple.map((p) => [round3(p[0]), round3(p[1])]);
}

function collectFeatures(geo) {
  const byCode = {};
  for (const feat of geo.features || []) {
    const props = feat.properties || {};
    const postal = String(props.postal || "").toUpperCase();
    const admin = String(props.admin || "");
    const iso = String(props.iso_3166_2 || "");
    if (!KEEP.has(postal)) continue;
    if (admin !== "United States of America" && admin !== "Canada") continue;
    if (!(iso.startsWith("US-") || iso.startsWith("CA-"))) continue;
    byCode[postal] = feat;
  }
  return byCode;
}

function projectFeature(feat, projector, simplifyTol, minArea) {
  const projected = [];
  for (const poly of ringsOf(feat.geometry)) {
    const rings = [];
    poly.forEach((ring, idx) => {
      const pts = ring.map((c) => projector(c[0], c[1]));
      if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
      const simple = douglasPeucker(pts, simplifyTol);
      if (simple.length < 3) return;
      if (idx === 0 && Math.abs(ringArea(simple)) < minArea) return;
      simple.push(simple[0].slice());
      rings.push(simple);
    });
    if (rings.length) projected.push(rings);
  }
  return projected;
}

function flattenRings(polys) {
  const rings = [];
  polys.forEach((poly) => poly.forEach((ring) => rings.push(ring)));
  return rings;
}

function bboxOf(rings) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  rings.forEach((ring) => ring.forEach((p) => {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  }));
  return { minX, minY, maxX, maxY };
}

function transformRings(rings, fn) {
  return rings.map((ring) => ring.map(fn));
}

function fitProjector(features, codes, lon0, lat0, lat1, lat2, box, pad) {
  const raw = [];
  codes.forEach((code) => {
    const feat = features[code];
    if (!feat) return;
    ringsOf(feat.geometry).forEach((poly) => {
      poly.forEach((ring) => ring.forEach((c) => raw.push(albersRaw(c[0], c[1], lon0, lat0, lat1, lat2))));
    });
  });
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  raw.forEach((p) => {
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
  });
  const w = Math.max(1e-9, maxX - minX);
  const h = Math.max(1e-9, maxY - minY);
  const innerW = box.w - pad * 2;
  const innerH = box.h - pad * 2;
  const scale = Math.min(innerW / w, innerH / h);
  const ox = box.x + pad + (innerW - w * scale) / 2;
  const oy = box.y + pad + (innerH - h * scale) / 2;
  return (lon, lat) => {
    const p = albersRaw(lon, lat, lon0, lat0, lat1, lat2);
    return [ox + (p[0] - minX) * scale, oy + (maxY - p[1]) * scale];
  };
}

function largestRing(polys) {
  let best = null, bestA = -1;
  polys.forEach((poly) => {
    const ring = poly[0];
    if (!ring) return;
    const a = Math.abs(ringArea(ring));
    if (a > bestA) { bestA = a; best = ring; }
  });
  return best;
}

function simplifyGeoFeature(feat, tol) {
  const geom = feat.geometry;
  const polys = ringsOf(geom).map((poly) => poly.map((ring, idx) => simplifyLonLatRing(ring, idx === 0 ? tol : tol * 1.2)).filter(Boolean)).filter((poly) => poly.length);
  if (!polys.length) return null;
  if (polys.length === 1) return { type: "Polygon", coordinates: polys[0] };
  return { type: "MultiPolygon", coordinates: polys };
}

function main() {
  const geo = JSON.parse(fs.readFileSync(SRC, "utf8"));
  const features = collectFeatures(geo);
  const missing = Array.from(KEEP).filter((c) => !features[c]);
  if (missing.length) throw new Error("Missing Natural Earth features: " + missing.join(", "));

  const VIEW = { w: 1000, h: 780 };
  const mainlandCodes = US_STATES.filter((c) => c !== "AK" && c !== "HI").concat(["DC"], CA_PROVINCES);
  const mainlandProj = fitProjector(features, mainlandCodes, -96, 54, 20, 60, { x: 18, y: 18, w: 964, h: 620 }, 8);
  const akProj = fitProjector(features, ["AK"], -154, 62, 55, 65, { x: 18, y: 560, w: 250, h: 200 }, 10);
  const hiProj = fitProjector(features, ["HI"], -157, 20.5, 8, 18, { x: 278, y: 640, w: 170, h: 120 }, 10);

  const shapes = {};
  const geoOut = { type: "FeatureCollection", features: [] };

  function addShape(code, projector, simplifyTol, minArea, inset) {
    const feat = features[code];
    const polys = projectFeature(feat, projector, simplifyTol, minArea);
    const rings = flattenRings(polys);
    if (!rings.length) throw new Error("No rings for " + code);
    const big = largestRing(polys);
    const c = centroidOf(big);
    const bb = bboxOf(rings);
    shapes[code] = {
      code,
      name: NAMES[code],
      kind: CA_PROVINCES.includes(code) ? "province" : "state",
      inset: inset || null,
      d: pathFromRings(rings),
      cx: round1(c[0]),
      cy: round1(c[1]),
      bbox: [round1(bb.minX), round1(bb.minY), round1(bb.maxX), round1(bb.maxY)],
    };
    const simple = simplifyGeoFeature(feat, code === "AK" || code === "NU" || code === "NT" ? 0.18 : 0.08);
    if (simple) {
      geoOut.features.push({
        type: "Feature",
        properties: { code, name: NAMES[code] },
        geometry: simple,
      });
    }
  }

  mainlandCodes.forEach((code) => addShape(code, mainlandProj, code === "DC" || code === "PE" || code === "RI" ? 0.35 : 0.7, 0.8, null));
  addShape("AK", akProj, 0.8, 1.2, "ak");
  features.HI = clipHawaiiMainIslands(features.HI);
  const hiMainProj = fitProjector(features, ["HI"], -157, 20.5, 8, 18, { x: 278, y: 640, w: 170, h: 120 }, 12);
  addShape("HI", hiMainProj, 0.35, 0.4, "hi");

  const payload = {
    source: "Natural Earth 1:50m Admin 1 – States, Provinces, land-only without large lakes (public domain, naturalearthdata.com)",
    viewBox: "0 0 " + VIEW.w + " " + VIEW.h,
    width: VIEW.w,
    height: VIEW.h,
    insets: {
      ak: { x: 18, y: 560, w: 250, h: 200, label: "Alaska" },
      hi: { x: 278, y: 640, w: 170, h: 120, label: "Hawaii" },
    },
    usStates: US_STATES,
    provinces: CA_PROVINCES,
    extra: ["DC"],
    shapes,
    geojson: geoOut,
  };

  const js = "/* Generated from Natural Earth 1:50m Admin 1 land-only without large lakes (public domain). Do not edit by hand. */\n"
    + "(function (root) {\n"
    + "  var data = " + JSON.stringify(payload) + ";\n"
    + "  if (typeof module === 'object' && module.exports) module.exports = data;\n"
    + "  root.VISITED_MAP_DATA = data;\n"
    + "})(typeof globalThis !== 'undefined' ? globalThis : this);\n";
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, js);
  const kb = Math.round(fs.statSync(OUT).size / 1024);
  console.log("Wrote", OUT, kb + " KB", Object.keys(shapes).length, "shapes", geoOut.features.length, "geo features");
}

main();
