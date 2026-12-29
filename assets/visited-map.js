/* My Visited Map — RV slide-out sticker map. Uses bundled Natural Earth shapes. */
(function (root) {
  "use strict";

  const DATA = root.VISITED_MAP_DATA || { shapes: {}, usStates: [], provinces: [], geojson: { type: "FeatureCollection", features: [] }, insets: {} };
  const US_STATES = DATA.usStates || [];
  const PROVINCES = DATA.provinces || [];
  const ALL_CODES = US_STATES.concat(["DC"], PROVINCES);
  const STATE_NAMES = {};
  Object.keys(DATA.shapes || {}).forEach((code) => { STATE_NAMES[code] = DATA.shapes[code].name; });

  const REGIONS = {
    West: ["WA", "OR", "CA", "NV", "ID", "MT", "WY", "UT", "CO", "AZ", "NM", "AK", "HI"],
    Midwest: ["ND", "SD", "NE", "KS", "MN", "IA", "MO", "WI", "IL", "MI", "IN", "OH"],
    South: ["TX", "OK", "AR", "LA", "MS", "AL", "TN", "KY", "WV", "VA", "NC", "SC", "GA", "FL", "MD", "DE"],
    Northeast: ["PA", "NY", "NJ", "CT", "RI", "MA", "VT", "NH", "ME"],
    Canada: PROVINCES.slice(),
  };

  const customStatePhotoMap = Object.create(null);
  const STICKER_ART_CODES = US_STATES.concat(["DC"]);

  function getStateStickerArtwork(stateCode) {
    const code = String(stateCode || "").trim().toUpperCase();
    if (!code) return null;
    if (customStatePhotoMap[code]) return String(customStatePhotoMap[code]);
    if (code === "DC") return "assets/state-stickers/DC.svg";
    if (US_STATES.indexOf(code) !== -1) return "assets/state-stickers/" + code + ".webp";
    return null;
  }

  const STICKER = {
    WA: "#0f766e", OR: "#c2410c", CA: "#1d4ed8", NV: "#b45309", ID: "#047857", MT: "#be123c", WY: "#0369a1",
    UT: "#a16207", CO: "#0e7490", AZ: "#c2410c", NM: "#7c3aed", AK: "#0f766e", HI: "#be123c",
    ND: "#0f766e", SD: "#c2410c", NE: "#1d4ed8", KS: "#b45309", MN: "#047857", IA: "#be123c", MO: "#0369a1",
    WI: "#a16207", IL: "#0e7490", MI: "#7c3aed", IN: "#c2410c", OH: "#0f766e",
    TX: "#c2410c", OK: "#0f766e", AR: "#1d4ed8", LA: "#b45309", MS: "#047857", AL: "#be123c", TN: "#0369a1",
    KY: "#a16207", WV: "#7c3aed", VA: "#0e7490", NC: "#c2410c", SC: "#0f766e", GA: "#1d4ed8", FL: "#b45309",
    MD: "#be123c", DE: "#047857", DC: "#0369a1",
    PA: "#0f766e", NY: "#c2410c", NJ: "#1d4ed8", CT: "#b45309", RI: "#be123c", MA: "#047857", VT: "#0369a1",
    NH: "#a16207", ME: "#7c3aed",
    BC: "#0f766e", AB: "#c2410c", SK: "#1d4ed8", MB: "#b45309", ON: "#047857", QC: "#be123c", NB: "#0369a1",
    NS: "#a16207", PE: "#7c3aed", NL: "#0e7490", YT: "#c2410c", NT: "#1d4ed8", NU: "#0f766e",
  };

  const CALLOUTS = {
    VT: { x: 708, y: 392 }, NH: { x: 722, y: 408 }, MA: { x: 736, y: 424 }, RI: { x: 748, y: 440 },
    CT: { x: 736, y: 456 }, NJ: { x: 722, y: 472 }, DE: { x: 708, y: 488 }, MD: { x: 694, y: 504 },
    DC: { x: 680, y: 520 }, PE: { x: 760, y: 348 },
  };
  const SMALL = Object.keys(CALLOUTS);

  const NAME_TO_CODE = {};
  Object.keys(STATE_NAMES).forEach((code) => {
    NAME_TO_CODE[STATE_NAMES[code].toLowerCase()] = code;
    NAME_TO_CODE[code.toLowerCase()] = code;
  });
  NAME_TO_CODE.quebec = "QC";
  NAME_TO_CODE["québec"] = "QC";
  NAME_TO_CODE["district of columbia"] = "DC";
  NAME_TO_CODE["washington dc"] = "DC";
  NAME_TO_CODE["washington, d.c."] = "DC";

  let visitedStates = [];
  let overlayOn = false;
  let overlayLayer = null;
  let built = false;
  const VISITED_BASE = { x: 0, y: 0, w: 1000, h: 780 };
  const VISITED_MAX_ZOOM = 8;
  let visitedView = { x: 0, y: 0, w: 1000, h: 780 };
  let visitedPointers = new Map();
  let visitedDrag = null;
  let visitedPinch = null;
  let visitedSuppressTap = false;
  let visitedZoomBound = false;
  let visitedPopCode = null;

  function $(id) { return document.getElementById(id); }
  function guest() { return typeof isGuest === "function" && isGuest(); }
  function signedInWriter() { return !guest() && typeof canManagePersonalPins === "function" && canManagePersonalPins(); }
  function canSaveVisited() { return !guest() && typeof canSyncAccountPreferences === "function" && canSyncAccountPreferences(); }

  function normCode(raw) {
    const t = String(raw || "").trim();
    if (!t) return null;
    const up = t.toUpperCase();
    if (ALL_CODES.includes(up) || up === "DC") return up;
    return NAME_TO_CODE[t.toLowerCase()] || null;
  }

  function currentMonth() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }

  function pinIsVisited(p) {
    if (!p) return false;
    const tags = typeof personalPinTags === "function" ? personalPinTags(p) : (p.tags || []);
    if (Array.isArray(tags) && tags.map((t) => String(t).toLowerCase()).includes("visited")) return true;
    return String(p.color || "") === "Visited" || String(p.category || "") === "Visited";
  }

  function pinStateCode(p) {
    return normCode(p && (p.state_code || p.state || p.region));
  }

  function visitedPersonalPins() {
    const list = typeof personalPins === "function" ? personalPins() : [];
    return list.filter((p) => pinIsVisited(p));
  }

  function visitedUnion() {
    const set = new Set();
    (visitedStates || []).forEach((c) => { const n = normCode(c); if (n) set.add(n); });
    visitedPersonalPins().forEach((p) => { const n = pinStateCode(p); if (n) set.add(n); });
    return set;
  }

  function isVisited(code) { return visitedUnion().has(code); }

  function counts() {
    const set = visitedUnion();
    const us = US_STATES.filter((c) => set.has(c)).length;
    const ca = PROVINCES.filter((c) => set.has(c)).length;
    const regions = {};
    Object.keys(REGIONS).forEach((name) => {
      const list = REGIONS[name];
      regions[name] = { n: list.filter((c) => set.has(c)).length, of: list.length };
    });
    return { us, ca, regions, set };
  }

  function fillFor(code, visited) {
    if (!visited) return "#d5dbe3";
    if (getStateStickerArtwork(code)) return "url(#vm-sticker-" + code + ")";
    return STICKER[code] || "#0f766e";
  }

  function stickerPatternId(code) {
    return "vm-sticker-" + code;
  }

  function refreshStickerArtwork(svg) {
    if (!svg) return;
    STICKER_ART_CODES.forEach((code) => {
      const img = svg.querySelector("#" + stickerPatternId(code) + " image");
      const href = getStateStickerArtwork(code);
      if (!img || !href) return;
      img.setAttribute("href", href);
      img.setAttributeNS("http://www.w3.org/1999/xlink", "href", href);
    });
  }

  function buildStickerDefs(svg) {
    const defs = svgEl("defs");
    STICKER_ART_CODES.forEach((code) => {
      const shape = DATA.shapes[code];
      const href = getStateStickerArtwork(code);
      if (!shape || !shape.bbox || !href) return;
      const x0 = Number(shape.bbox[0]);
      const y0 = Number(shape.bbox[1]);
      const w = Math.max(1, Number(shape.bbox[2]) - x0);
      const h = Math.max(1, Number(shape.bbox[3]) - y0);
      const pattern = svgEl("pattern", {
        id: stickerPatternId(code),
        patternUnits: "userSpaceOnUse",
        patternContentUnits: "userSpaceOnUse",
        x: String(x0),
        y: String(y0),
        width: String(w),
        height: String(h),
      });
      const img = svgEl("image", {
        href: href,
        x: "0",
        y: "0",
        width: String(w),
        height: String(h),
        preserveAspectRatio: "xMidYMid slice",
      });
      img.setAttributeNS("http://www.w3.org/1999/xlink", "href", href);
      pattern.append(img);
      defs.append(pattern);
    });
    svg.append(defs);
  }

  function svgEl(name, attrs) {
    const n = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.keys(attrs || {}).forEach((k) => n.setAttribute(k, attrs[k]));
    return n;
  }

  function applyVisitedStatesFromPrefs(prefs) {
    const raw = prefs && Array.isArray(prefs.visited_states) ? prefs.visited_states : [];
    const next = [];
    raw.forEach((c) => {
      const n = normCode(c);
      if (n && !next.includes(n)) next.push(n);
    });
    visitedStates = next;
  }

  function persistVisitedStates() {
    if (!canSaveVisited()) return Promise.resolve(null);
    visitedStates = visitedStates.filter((c, i, arr) => ALL_CODES.includes(c) && arr.indexOf(c) === i);
    if (typeof USER_PREFERENCES === "object" && USER_PREFERENCES) USER_PREFERENCES.visited_states = visitedStates.slice();
    if (typeof patchUserPreferences === "function") {
      return patchUserPreferences({ visited_states: visitedStates.slice() });
    }
    return Promise.resolve(null);
  }

  function fillStateSelect() {
    const sel = $("personalPinStateCode");
    if (!sel || sel.dataset.ready === "1") return;
    US_STATES.concat(["DC"], PROVINCES).forEach((code) => {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = (STATE_NAMES[code] || code) + " (" + code + ")";
      sel.append(opt);
    });
    sel.dataset.ready = "1";
  }

  function syncPersonalVisitedFields() {
    fillStateSelect();
    const wrap = $("personalPinVisitedFields");
    if (!wrap) return;
    const on = $("personalPinTagVisited") && $("personalPinTagVisited").checked;
    wrap.classList.toggle("hidden", !on);
    wrap.hidden = !on;
    if (on && $("personalPinVisitedDate") && !$("personalPinVisitedDate").value) $("personalPinVisitedDate").value = currentMonth();
    if (on && $("personalPinStateCode") && !$("personalPinStateCode").value && $("personalPinRegion")) {
      const code = normCode($("personalPinRegion").value);
      if (code) $("personalPinStateCode").value = code;
    }
  }

  function fillPersonalVisitedFields(pin) {
    fillStateSelect();
    if ($("personalPinStateCode")) $("personalPinStateCode").value = pin && pin.state_code ? String(pin.state_code).toUpperCase() : (normCode(pin && pin.region) || "");
    if ($("personalPinVisitedDate")) $("personalPinVisitedDate").value = pin && pin.visited_date ? pin.visited_date : "";
    syncPersonalVisitedFields();
  }

  function fillPersonalStateFromName(name) {
    fillStateSelect();
    const code = normCode(name);
    if (code && $("personalPinStateCode") && !$("personalPinStateCode").value) $("personalPinStateCode").value = code;
    if (code && $("personalPinRegion") && !($("personalPinRegion").value || "").trim()) $("personalPinRegion").value = STATE_NAMES[code] || code;
  }

  function sharedParkSourceKey(p) {
    if (!p) return null;
    if (typeof isCoePark === "function" && isCoePark(p)) {
      const id = p.facility_id || String(p.id || "").replace(/^COE-/i, "");
      return id ? ("coe-" + id) : null;
    }
    if (p.layer === "btbt") return p.number != null ? ("btbt-" + p.number) : null;
    if (p.number != null && !(typeof isPersonalPin === "function" && isPersonalPin(p))) return "pin-" + p.number;
    return null;
  }

  function sharedParkState(p) {
    return normCode(p && (p.state_code || p.state || p.region));
  }

  function findVisitedBySource(key) {
    if (!key) return [];
    const want = String(key).toLowerCase();
    return visitedPersonalPins().filter((p) => String(p.source_pin_key || "").toLowerCase() === want);
  }

  function canMarkSharedPark(p) {
    if (!signedInWriter() || !p) return false;
    if (typeof isPersonalPin === "function" && isPersonalPin(p)) return false;
    if (typeof isDraft === "function" && isDraft(p)) return false;
    if (typeof isStayAwayPin === "function" && isStayAwayPin(p)) return false;
    return !!sharedParkSourceKey(p);
  }

  async function toggleSharedParkVisited(p) {
    if (!canMarkSharedPark(p)) return;
    const key = sharedParkSourceKey(p);
    const existing = findVisitedBySource(key);
    try {
      if (existing.length) {
        for (const pin of existing) {
          await api("/personal-pins/" + encodeURIComponent(pin.id), { method: "DELETE" });
          PERSONAL_PINS = PERSONAL_PINS.filter((x) => String(x.id) !== String(pin.id));
        }
        if (typeof setMsg === "function") setMsg("Removed from your visited stops.", "ok");
      } else {
        const state = sharedParkState(p);
        const body = {
          label: p.place || p.name || "Visited stop",
          place: p.place || p.name || "Visited stop",
          person: "",
          region: state || p.region || p.state || "",
          notes: "",
          lat: p.lat,
          lon: p.lon,
          tags: ["visited"],
          color: "Visited",
          category: "Visited",
          location_type: "friend",
          state_code: state,
          visited_date: currentMonth(),
          source_pin_key: key,
        };
        const j = await api("/personal-pins", { method: "POST", body });
        const saved = typeof normalizePersonalPin === "function" ? normalizePersonalPin(j.pin) : j.pin;
        if (saved) PERSONAL_PINS = PERSONAL_PINS.concat([saved]);
        if (typeof setMsg === "function") setMsg("Saved as a private visited stop.", "ok");
      }
      if (typeof render === "function") render();
      if (typeof refreshOpenPinDetails === "function") refreshOpenPinDetails();
      syncVisitedMapFromAccount();
    } catch (e) {
      if (typeof authFailed === "function" && authFailed(e) && typeof lockNow === "function") {
        lockNow(typeof sessionRevokedMessage === "function" ? sessionRevokedMessage(e) : "Please enter the PIN again.");
        return;
      }
      if (typeof setMsg === "function") setMsg("Could not update this visited stop.", "err");
    }
  }

  function markVisitedButton(p) {
    if (!canMarkSharedPark(p)) return null;
    const on = findVisitedBySource(sharedParkSourceKey(p)).length > 0;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "mark-visited-btn";
    b.setAttribute("aria-pressed", String(on));
    b.textContent = on ? "Visited ✓" : "Mark as Visited";
    const tip = on
      ? "Marked as visited — click to remove this park from your visited list."
      : "Record that you've visited this park and add its state to your My Visited Map.";
    b.title = tip;
    b.setAttribute("aria-label", b.textContent + ". " + tip);
    let touchToggled = false;
    b.addEventListener("pointerup", (e) => {
      if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
      touchToggled = true;
      e.preventDefault();
      e.stopPropagation();
      if (typeof hidePinDetailsActionTip === "function") hidePinDetailsActionTip();
      toggleSharedParkVisited(p);
    });
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (touchToggled) { touchToggled = false; return; }
      toggleSharedParkVisited(p);
    });
    return b;
  }

  function renderSummary() {
    const c = counts();
    const counter = $("visitedMapCounter");
    if (counter) counter.textContent = c.us + " of 50 States · " + c.ca + " of 13 Provinces Visited";
    const usBar = $("visitedUsBar");
    const caBar = $("visitedCaBar");
    if (usBar) {
      usBar.setAttribute("aria-valuenow", String(c.us));
      const span = usBar.querySelector("span");
      if (span) span.style.width = Math.round((c.us / 50) * 100) + "%";
    }
    if (caBar) {
      caBar.setAttribute("aria-valuenow", String(c.ca));
      const span = caBar.querySelector("span");
      if (span) span.style.width = Math.round((c.ca / 13) * 100) + "%";
    }
    const pills = $("visitedRegionPills");
    if (pills) {
      pills.textContent = "";
      ["West", "Midwest", "South", "Northeast", "Canada"].forEach((name) => {
        const item = c.regions[name];
        const pill = document.createElement("span");
        pill.className = "visited-pill";
        pill.dataset.region = name;
        pill.textContent = name + " " + item.n + "/" + item.of;
        pills.append(pill);
      });
    }
  }

  function paintShapes() {
    const svg = $("visitedMapSvg");
    if (!svg) return;
    refreshStickerArtwork(svg);
    const now = visitedUnion();
    svg.querySelectorAll(".vm-shape").forEach((path) => {
      const code = path.getAttribute("data-code");
      const visited = now.has(code);
      const art = !!getStateStickerArtwork(code);
      path.classList.toggle("visited", visited);
      path.classList.toggle("unvisited", !visited);
      path.classList.toggle("vm-art", visited && art);
      path.classList.toggle("vm-sticker-pop", visited && code === visitedPopCode);
      path.setAttribute("fill", fillFor(code, visited));
    });
    svg.querySelectorAll(".vm-label, .vm-callout[data-code]").forEach((lab) => {
      lab.classList.toggle("visited", now.has(lab.getAttribute("data-code")));
    });
    svg.querySelectorAll(".vm-label-pill").forEach((pill) => {
      const on = now.has(pill.getAttribute("data-code"));
      pill.classList.toggle("visited", on);
      pill.setAttribute("visibility", on ? "visible" : "hidden");
    });
    if (visitedPopCode) {
      const popped = visitedPopCode;
      visitedPopCode = null;
      setTimeout(() => {
        const path = svg.querySelector('.vm-shape[data-code="' + popped + '"]');
        if (path) path.classList.remove("vm-sticker-pop");
      }, 520);
    }
  }

  function buildSvg() {
    const svg = $("visitedMapSvg");
    if (!svg || built) return;
    svg.setAttribute("viewBox", DATA.viewBox || "0 0 1000 780");
    svg.textContent = "";
    buildStickerDefs(svg);
    svg.append(svgEl("rect", { class: "vm-sea", x: "0", y: "0", width: "1000", height: "780" }));
    const insets = DATA.insets || {};
    ["ak", "hi"].forEach((key) => {
      const box = insets[key];
      if (!box) return;
      svg.append(svgEl("rect", { class: "vm-inset", x: box.x, y: box.y, width: box.w, height: box.h, rx: "8" }));
      const lab = svgEl("text", { class: "vm-callout", x: box.x + 8, y: box.y + 14 });
      lab.textContent = box.label || key.toUpperCase();
      svg.append(lab);
    });
    const order = Object.keys(DATA.shapes || {});
    order.forEach((code) => {
      const shape = DATA.shapes[code];
      const path = svgEl("path", {
        class: "vm-shape unvisited",
        d: shape.d,
        "data-code": code,
        tabindex: "0",
        role: "button",
        "aria-label": shape.name,
      });
      path.addEventListener("click", () => onShapeTap(code));
      path.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onShapeTap(code); } });
      svg.append(path);
      if (SMALL.includes(code)) {
        const hit = svgEl("circle", { class: "vm-hit", cx: shape.cx, cy: shape.cy, r: "11", "data-code": code });
        hit.addEventListener("click", (e) => { e.stopPropagation(); onShapeTap(code); });
        svg.append(hit);
      }
    });
    order.forEach((code) => {
      const shape = DATA.shapes[code];
      if (SMALL.includes(code)) {
        const spot = CALLOUTS[code];
        svg.append(svgEl("path", { class: "vm-leader", d: "M" + shape.cx + " " + shape.cy + "L" + spot.x + " " + spot.y }));
        const lab = svgEl("text", { class: "vm-callout", x: spot.x + 4, y: spot.y + 3, "data-code": code });
        lab.textContent = code;
        svg.append(lab);
      } else {
        const pill = svgEl("rect", {
          class: "vm-label-pill",
          x: String(shape.cx - 12),
          y: String(shape.cy - 8),
          width: "24",
          height: "15",
          rx: "4",
          "data-code": code,
          visibility: "hidden",
        });
        svg.append(pill);
        const lab = svgEl("text", { class: "vm-label", x: shape.cx, y: shape.cy + 3, "data-code": code });
        lab.textContent = code;
        svg.append(lab);
      }
    });
    built = true;
  }

  function renderVisitedMap() {
    buildSvg();
    renderSummary();
    paintShapes();
    const guestNote = $("visitedGuestNote");
    if (guestNote) {
      guestNote.classList.toggle("hidden", !guest());
      guestNote.hidden = !guest();
    }
  }

  async function toggleVisitedState(code) {
    if (!canSaveVisited()) return;
    const turningOn = !visitedStates.includes(code);
    if (visitedStates.includes(code)) visitedStates = visitedStates.filter((c) => c !== code);
    else visitedStates = visitedStates.concat([code]);
    visitedPopCode = turningOn ? code : null;
    renderVisitedMap();
    await persistVisitedStates();
  }

  function visitedZoomLevel() { return VISITED_BASE.w / visitedView.w; }

  function syncVisitedZoomButtons() {
    const z = visitedZoomLevel();
    if ($("visitedZoomIn")) $("visitedZoomIn").disabled = z >= VISITED_MAX_ZOOM - 0.001;
    if ($("visitedZoomOut")) $("visitedZoomOut").disabled = z <= 1.001;
  }

  function setVisitedView(next) {
    const svg = $("visitedMapSvg");
    const w = Math.min(VISITED_BASE.w, Math.max(VISITED_BASE.w / VISITED_MAX_ZOOM, next.w));
    const h = w * VISITED_BASE.h / VISITED_BASE.w;
    const x = Math.min(VISITED_BASE.w - w, Math.max(0, next.x));
    const y = Math.min(VISITED_BASE.h - h, Math.max(0, next.y));
    visitedView = { x, y, w, h };
    if (svg) svg.setAttribute("viewBox", x + " " + y + " " + w + " " + h);
    syncVisitedZoomButtons();
  }

  function resetVisitedView() {
    setVisitedView(VISITED_BASE);
  }

  function clientToVisited(svg, clientX, clientY) {
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return [visitedView.x + visitedView.w / 2, visitedView.y + visitedView.h / 2];
    return [
      visitedView.x + (clientX - r.left) / r.width * visitedView.w,
      visitedView.y + (clientY - r.top) / r.height * visitedView.h,
    ];
  }

  function zoomVisitedBy(factor, cx, cy) {
    const w = visitedView.w / factor;
    const h = w * VISITED_BASE.h / VISITED_BASE.w;
    if (cx === undefined) { cx = visitedView.x + visitedView.w / 2; cy = visitedView.y + visitedView.h / 2; }
    setVisitedView({
      x: cx - (cx - visitedView.x) * (w / visitedView.w),
      y: cy - (cy - visitedView.y) * (h / visitedView.h),
      w,
    });
  }

  function bindVisitedZoom() {
    const svg = $("visitedMapSvg");
    const stage = document.querySelector(".visited-map-stage");
    if (!svg || !stage || visitedZoomBound) return;
    visitedZoomBound = true;
    const TAP_PX = 6;
    if ($("visitedZoomIn")) $("visitedZoomIn").addEventListener("click", () => zoomVisitedBy(1.35));
    if ($("visitedZoomOut")) $("visitedZoomOut").addEventListener("click", () => zoomVisitedBy(1 / 1.35));
    if ($("visitedZoomReset")) $("visitedZoomReset").addEventListener("click", resetVisitedView);
    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      const pt = clientToVisited(svg, e.clientX, e.clientY);
      zoomVisitedBy(e.deltaY < 0 ? 1.18 : 1 / 1.18, pt[0], pt[1]);
    }, { passive: false });
    stage.addEventListener("pointerdown", (e) => {
      if (e.target.closest && e.target.closest(".visited-map-zoom")) return;
      visitedPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (visitedPointers.size >= 2) {
        const pts = Array.from(visitedPointers.values());
        const midX = (pts[0].x + pts[1].x) / 2, midY = (pts[0].y + pts[1].y) / 2;
        visitedPinch = {
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
          view: { ...visitedView },
          mid: clientToVisited(svg, midX, midY),
        };
        visitedDrag = null;
        visitedSuppressTap = true;
        return;
      }
      visitedDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, view: { ...visitedView }, moved: false };
    });
    stage.addEventListener("pointermove", (e) => {
      if (!visitedPointers.has(e.pointerId)) return;
      visitedPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (visitedPointers.size >= 2) {
        const pts = Array.from(visitedPointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const midX = (pts[0].x + pts[1].x) / 2, midY = (pts[0].y + pts[1].y) / 2;
        if (!visitedPinch) {
          visitedPinch = { dist, view: { ...visitedView }, mid: clientToVisited(svg, midX, midY) };
        }
        if (visitedPinch.dist > 0) {
          const factor = dist / visitedPinch.dist;
          const w = visitedPinch.view.w / factor;
          const h = w * VISITED_BASE.h / VISITED_BASE.w;
          const r = svg.getBoundingClientRect();
          const nx = r.width ? (midX - r.left) / r.width : 0.5;
          const ny = r.height ? (midY - r.top) / r.height : 0.5;
          setVisitedView({
            x: visitedPinch.mid[0] - nx * w,
            y: visitedPinch.mid[1] - ny * h,
            w,
          });
        }
        visitedDrag = null;
        visitedSuppressTap = true;
        return;
      }
      if (!visitedDrag || visitedDrag.id !== e.pointerId) return;
      const dx = e.clientX - visitedDrag.x, dy = e.clientY - visitedDrag.y;
      if (!visitedDrag.moved && Math.hypot(dx, dy) > TAP_PX) {
        visitedDrag.moved = true;
        try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      }
      if (!visitedDrag.moved || visitedZoomLevel() <= 1.001) return;
      svg.classList.add("visited-panning");
      const r = svg.getBoundingClientRect();
      setVisitedView({
        x: visitedDrag.view.x - dx / r.width * visitedDrag.view.w,
        y: visitedDrag.view.y - dy / r.height * visitedDrag.view.h,
        w: visitedDrag.view.w,
      });
    });
    const endPointer = (e) => {
      visitedPointers.delete(e.pointerId);
      if ((visitedDrag && visitedDrag.moved) || visitedPinch) {
        visitedSuppressTap = true;
        setTimeout(() => { visitedSuppressTap = false; }, 40);
      }
      visitedDrag = null;
      if (visitedPointers.size < 2) visitedPinch = null;
      if (!visitedPointers.size) svg.classList.remove("visited-panning");
    };
    stage.addEventListener("pointerup", endPointer);
    stage.addEventListener("pointercancel", endPointer);
    syncVisitedZoomButtons();
  }

  function onShapeTap(code) {
    if (visitedSuppressTap) { visitedSuppressTap = false; return; }
    toggleVisitedState(code);
  }

  function openVisitedMap() {
    const view = $("visitedMapView");
    if (!view) return;
    if (typeof closeAppMenu === "function") closeAppMenu();
    if (typeof setPinsDrawer === "function") setPinsDrawer(false);
    if (typeof closeMapToolsPanels === "function") closeMapToolsPanels();
    document.documentElement.classList.add("visited-map-open");
    view.classList.remove("hidden");
    view.hidden = false;
    view.removeAttribute("hidden");
    view.setAttribute("aria-hidden", "false");
    renderVisitedMap();
    bindVisitedZoom();
    resetVisitedView();
    requestAnimationFrame(() => {
      renderVisitedMap();
      resetVisitedView();
      const svg = $("visitedMapSvg");
      if (svg) {
        svg.style.width = "";
        svg.style.height = "";
      }
      if (typeof mainLeaflet !== "undefined" && mainLeaflet && typeof mainLeaflet.invalidateSize === "function") {
        try { mainLeaflet.invalidateSize(); } catch (_) {}
      }
    });
  }

  function closeVisitedMap() {
    const view = $("visitedMapView");
    if (!view) return;
    document.documentElement.classList.remove("visited-map-open");
    view.classList.add("hidden");
    view.hidden = true;
    view.setAttribute("aria-hidden", "true");
    if (typeof mainLeaflet !== "undefined" && mainLeaflet && typeof mainLeaflet.invalidateSize === "function") {
      requestAnimationFrame(() => { try { mainLeaflet.invalidateSize(); } catch (_) {} });
    }
  }

  function renderVisitedStatesOverlay() {
    if (typeof L === "undefined" || typeof mainLeaflet === "undefined" || !mainLeaflet) return;
    if (overlayLayer) {
      try { mainLeaflet.removeLayer(overlayLayer); } catch (_) {}
      overlayLayer = null;
    }
    if (!overlayOn || guest()) return;
    const set = visitedUnion();
    overlayLayer = L.geoJSON(DATA.geojson, {
      pane: "visitedStatesPane",
      interactive: false,
      style: (feat) => {
        const code = feat && feat.properties && feat.properties.code;
        const on = set.has(code);
        return {
          pane: "visitedStatesPane",
          interactive: false,
          color: on ? "#0f766e" : "#94a3b8",
          weight: on ? 1.2 : 0.4,
          fillColor: on ? "#14b8a6" : "#cbd5e1",
          fillOpacity: on ? 0.28 : 0.04,
          opacity: on ? 0.7 : 0.25,
        };
      },
    }).addTo(mainLeaflet);
  }

  function syncVisitedMapUi() {
    const show = !!getSessionSafe();
    if ($("visitedMapBtn")) $("visitedMapBtn").classList.toggle("hidden", !show);
    if ($("menuVisitedMap")) $("menuVisitedMap").classList.toggle("hidden", !show);
    if ($("visitedStatesToggle")) {
      $("visitedStatesToggle").classList.toggle("hidden", guest() || !show);
      $("visitedStatesToggle").setAttribute("aria-pressed", String(overlayOn && !guest()));
    }
    if (guest()) overlayOn = false;
  }

  function getSessionSafe() {
    try { return typeof getSession === "function" ? getSession() : null; } catch (_) { return null; }
  }

  function syncVisitedMapFromAccount() {
    if (typeof USER_PREFERENCES === "object" && USER_PREFERENCES) applyVisitedStatesFromPrefs(USER_PREFERENCES);
    renderVisitedMap();
    renderVisitedStatesOverlay();
    syncVisitedMapUi();
  }

  function initVisitedMap() {
    fillStateSelect();
    if ($("visitedMapClose")) $("visitedMapClose").addEventListener("click", closeVisitedMap);
    if ($("visitedStatesToggle")) $("visitedStatesToggle").addEventListener("click", () => {
      if (guest()) return;
      overlayOn = !overlayOn;
      $("visitedStatesToggle").setAttribute("aria-pressed", String(overlayOn));
      if (typeof ensureMainLeaflet === "function") ensureMainLeaflet();
      renderVisitedStatesOverlay();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && $("visitedMapView") && !$("visitedMapView").classList.contains("hidden")) closeVisitedMap();
    });
    bindVisitedZoom();
    syncVisitedMapUi();
  }

  root.applyVisitedStatesFromPrefs = applyVisitedStatesFromPrefs;
  root.syncVisitedMapFromAccount = syncVisitedMapFromAccount;
  root.syncVisitedMapUi = syncVisitedMapUi;
  root.initVisitedMap = initVisitedMap;
  root.openVisitedMap = openVisitedMap;
  root.closeVisitedMap = closeVisitedMap;
  root.markVisitedButton = markVisitedButton;
  root.renderVisitedStatesOverlay = renderVisitedStatesOverlay;
  root.syncPersonalVisitedFields = syncPersonalVisitedFields;
  root.fillPersonalVisitedFields = fillPersonalVisitedFields;
  root.fillPersonalStateFromName = fillPersonalStateFromName;
  root.visitedUnionCodes = function () { return Array.from(visitedUnion()); };
  root.getStateStickerArtwork = getStateStickerArtwork;
  root.customStatePhotoMap = customStatePhotoMap;
})(typeof window !== "undefined" ? window : globalThis);
