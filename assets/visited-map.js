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
  let displayMode = "sticker";
  let catchUpOn = false;
  let selectedCode = null;
  let overlayOn = false;
  let overlayLayer = null;
  let built = false;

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

  function formatMonth(ym) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
    if (!m) return "";
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const idx = Number(m[2]) - 1;
    return (months[idx] || m[2]) + " " + m[1];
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

  function stopsInState(code) {
    return visitedPersonalPins().filter((p) => pinStateCode(p) === code);
  }

  function stopCount(code) { return stopsInState(code).length; }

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

  function heatColor(n) {
    if (n <= 0) return "#f3d2a2";
    if (n === 1) return "#f0b27a";
    if (n === 2) return "#e08a4f";
    if (n <= 4) return "#c2410c";
    return "#7f1d1d";
  }

  function fillFor(code, visited) {
    if (!visited) return "#d5dbe3";
    if (displayMode === "heat") return heatColor(stopCount(code));
    return STICKER[code] || "#0f766e";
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
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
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
    svg.querySelectorAll(".vm-shape").forEach((path) => {
      const code = path.getAttribute("data-code");
      const visited = isVisited(code);
      path.classList.toggle("visited", visited);
      path.classList.toggle("unvisited", !visited);
      path.classList.toggle("selected", selectedCode === code);
      path.setAttribute("fill", fillFor(code, visited));
    });
    svg.querySelectorAll(".vm-label").forEach((lab) => {
      lab.classList.toggle("visited", isVisited(lab.getAttribute("data-code")));
    });
    svg.querySelectorAll(".vm-selected-ring").forEach((n) => n.remove());
    if (selectedCode && DATA.shapes[selectedCode]) {
      const ring = svgEl("path", { d: DATA.shapes[selectedCode].d, class: "vm-shape selected-ring vm-selected-ring" });
      svg.append(ring);
    }
  }

  function buildSvg() {
    const svg = $("visitedMapSvg");
    if (!svg || built) return;
    svg.setAttribute("viewBox", DATA.viewBox || "0 0 1000 780");
    svg.textContent = "";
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
        const lab = svgEl("text", { class: "vm-label", x: shape.cx, y: shape.cy + 3, "data-code": code });
        lab.textContent = code;
        svg.append(lab);
      }
    });
    built = true;
  }

  function renderStateCard() {
    const card = $("visitedStateCard");
    if (!card) return;
    if (!selectedCode) {
      card.classList.add("hidden");
      card.hidden = true;
      return;
    }
    const shape = DATA.shapes[selectedCode] || { name: selectedCode };
    const stops = stopsInState(selectedCode);
    const visited = isVisited(selectedCode);
    $("visitedStateName").textContent = shape.name || selectedCode;
    if (!visited) $("visitedStateMeta").textContent = "Not marked visited yet.";
    else if (!stops.length) $("visitedStateMeta").textContent = "Marked visited (no stops logged yet)";
    else $("visitedStateMeta").textContent = stops.length + (stops.length === 1 ? " visited stop" : " visited stops");
    const toggle = $("visitedStateToggleBtn");
    if (toggle) {
      const inCatchUp = visitedStates.includes(selectedCode);
      toggle.textContent = inCatchUp ? "Remove State Sticker" : "Mark State Visited";
      toggle.disabled = guest();
      toggle.classList.toggle("hidden", guest());
    }
    const host = $("visitedStateStops");
    host.textContent = "";
    stops.forEach((pin) => {
      const row = document.createElement("div");
      row.className = "visited-stop";
      const title = document.createElement("b");
      title.textContent = pin.place || pin.name || "Visited stop";
      row.append(title);
      const when = formatMonth(pin.visited_date);
      if (when) {
        const d = document.createElement("div");
        d.textContent = when;
        row.append(d);
      }
      const tags = typeof personalPinTags === "function" ? personalPinTags(pin) : (pin.tags || []);
      if (tags && tags.length) {
        const t = document.createElement("div");
        t.textContent = tags.map((x) => String(x).charAt(0).toUpperCase() + String(x).slice(1)).join(" · ");
        row.append(t);
      }
      const soon = document.createElement("span");
      soon.className = "visited-photo-soon";
      soon.textContent = "Trip photos (coming soon)";
      row.append(soon);
      const open = document.createElement("button");
      open.type = "button";
      open.className = "visited-open-map";
      open.textContent = "Open on Map";
      open.addEventListener("click", () => openVisitedStopOnMap(pin));
      row.append(open);
      host.append(row);
    });
    card.classList.remove("hidden");
    card.hidden = false;
  }

  function renderVisitedMap() {
    buildSvg();
    renderSummary();
    paintShapes();
    renderStateCard();
    const guestNote = $("visitedGuestNote");
    if (guestNote) {
      guestNote.classList.toggle("hidden", !guest());
      guestNote.hidden = !guest();
    }
    const catchBtn = $("visitedCatchUpBtn");
    if (catchBtn) {
      catchBtn.setAttribute("aria-pressed", String(catchUpOn));
      catchBtn.textContent = catchUpOn ? "Tap States to Toggle" : "Quick Catch-Up Mode";
      catchBtn.disabled = guest();
    }
    if ($("visitedModeSticker")) $("visitedModeSticker").setAttribute("aria-pressed", String(displayMode === "sticker"));
    if ($("visitedModeHeat")) $("visitedModeHeat").setAttribute("aria-pressed", String(displayMode === "heat"));
  }

  async function toggleCatchUpState(code) {
    if (!canSaveVisited()) return;
    if (visitedStates.includes(code)) visitedStates = visitedStates.filter((c) => c !== code);
    else visitedStates = visitedStates.concat([code]);
    renderVisitedMap();
    await persistVisitedStates();
  }

  function onShapeTap(code) {
    selectedCode = code;
    if (catchUpOn && canSaveVisited()) toggleCatchUpState(code);
    else renderVisitedMap();
  }

  function openVisitedMap() {
    const view = $("visitedMapView");
    if (!view) return;
    if (typeof closeAppMenu === "function") closeAppMenu();
    view.classList.remove("hidden");
    view.hidden = false;
    view.setAttribute("aria-hidden", "false");
    renderVisitedMap();
  }

  function closeVisitedMap() {
    const view = $("visitedMapView");
    if (!view) return;
    view.classList.add("hidden");
    view.hidden = true;
    view.setAttribute("aria-hidden", "true");
  }

  function openVisitedStopOnMap(pin) {
    closeVisitedMap();
    if (!pin) return;
    if (typeof flyToMainPin === "function") flyToMainPin(pin, 12);
    if (typeof isDesktopDetails === "function" && isDesktopDetails() && typeof openPinDetails === "function") openPinDetails(pin);
    else if (typeof showTip === "function") {
      const g = document.querySelector('#mainLeaflet .mpin[data-key="' + (typeof pinKey === "function" ? pinKey(pin) : "") + '"]');
      showTip(g, pin);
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
    if ($("visitedModeSticker")) $("visitedModeSticker").addEventListener("click", () => { displayMode = "sticker"; renderVisitedMap(); });
    if ($("visitedModeHeat")) $("visitedModeHeat").addEventListener("click", () => { displayMode = "heat"; renderVisitedMap(); });
    if ($("visitedCatchUpBtn")) $("visitedCatchUpBtn").addEventListener("click", () => {
      if (guest()) return;
      catchUpOn = !catchUpOn;
      renderVisitedMap();
    });
    if ($("visitedStateToggleBtn")) $("visitedStateToggleBtn").addEventListener("click", () => {
      if (!selectedCode || guest()) return;
      toggleCatchUpState(selectedCode);
    });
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
})(typeof window !== "undefined" ? window : globalThis);
