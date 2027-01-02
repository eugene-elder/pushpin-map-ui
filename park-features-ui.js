/* SSB-276: park features (dog park, pool, laundry, ...).
   Stored per pin as "features": only features that are true, each with source_label, source_url, checked_at.
   Drivers see only the features that are true, plus "Public dog park nearby" when one is within about 3 miles.
   Adds: chips in pin detail / pin card / map tip, a Features filter, and one checkbox group with one info
   button on the Edit Pin form and the Add/Edit Personal Pin form. */
(function () {
  "use strict";
  var FEATURES = [
    ["dog_park", "Dog park"], ["pool", "Pool"], ["hot_tub", "Hot tub"], ["laundry", "Laundry"],
    ["showers", "Showers"], ["restrooms", "Restrooms"], ["wifi", "Wi-Fi"], ["camp_store", "Camp store"],
    ["propane", "Propane"], ["dump_station", "Dump station"], ["clubhouse", "Clubhouse"], ["playground", "Playground"],
    ["fitness_room", "Fitness room"], ["pickleball_tennis", "Pickleball or tennis"], ["fishing", "Fishing"],
    ["boat_ramp", "Boat ramp"], ["ev_charging", "EV charging"]
  ];
  var KEYS = FEATURES.map(function (f) { return f[0]; });
  var LABEL = {};
  FEATURES.forEach(function (f) { LABEL[f[0]] = f[1]; });
  var INFO = "Park features are the amenities a park has, such as a dog park, pool, laundry or showers. " +
    "Only features the park is known to have are shown. Check the ones this park has. " +
    "Leave a box unchecked if you are not sure. A feature you check is saved as a driver report.";
  var FILTER_INFO = "Check one or more park features to show only parks known to have all of them, such as a dog park or laundry. " +
    "Parks whose features have not been checked yet are hidden while a feature is checked.";
  var selectedFilter = [];

  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = String(text);
    return e;
  }
  function isObj(v) { return !!v && typeof v === "object" && !Array.isArray(v); }

  // True features on a pin, in display order.
  function trueFeatures(p) {
    var f = p && p.features, out = [];
    if (Array.isArray(f)) {
      KEYS.forEach(function (k) { if (f.indexOf(k) >= 0) out.push(k); });
    } else if (isObj(f)) {
      KEYS.forEach(function (k) {
        if (!(k in f)) return;
        var v = f[k];
        if (v === true || (isObj(v) && v.value !== false && v.present !== false)) out.push(k);
      });
    }
    return out;
  }
  function nearbyDogPark(p) {
    var n = p && p.nearby_dog_park;
    if (!n) return false;
    if (n === true) return true;
    if (isObj(n)) return n.value === "yes" || n.value === true || n.present === true;
    return n === "yes";
  }
  function sourceText(entry) {
    if (!isObj(entry)) return "";
    var s = String(entry.source_label || "").trim();
    if (!s) return "";
    if (/^driver$/i.test(s)) return "Driver report";
    if (/^admin$/i.test(s)) return "Admin";
    return s;
  }

  function featuresBlock(p) {
    var keys = trueFeatures(p);
    var near = nearbyDogPark(p) && keys.indexOf("dog_park") < 0;
    if (!keys.length && !near) return null;
    var box = mk("div", "park-features");
    if (keys.length) {
      var head = mk("div", "park-features-head");
      head.append(mk("span", "park-features-title", "Features"));
      head.append(infoButton("About park features", INFO));
      box.append(head);
      var list = mk("ul", "park-features-chips");
      list.setAttribute("aria-label", "Park features");
      keys.forEach(function (k) {
        var li = mk("li", "park-feature-chip", LABEL[k]);
        var src = sourceText(p.features && p.features[k]);
        if (src) li.title = "Source: " + src;
        li.setAttribute("data-feature", k);
        list.append(li);
      });
      box.append(list);
    }
    if (near) box.append(mk("div", "park-feature-nearby", "Public dog park nearby"));
    return box;
  }

  var popSeq = 0;
  function infoButton(label, text) {
    var wrap = mk("span", "park-features-info-wrap");
    var b = mk("button", "info-i park-features-info");
    b.type = "button";
    b.append(mk("span", null, "i"));
    b.setAttribute("aria-label", label);
    b.setAttribute("aria-expanded", "false");
    b.title = text;
    var pop = mk("p", "park-features-pop hidden", text);
    pop.id = "parkFeaturesPop" + (++popSeq);
    pop.setAttribute("role", "tooltip");
    b.setAttribute("aria-controls", pop.id);
    b.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      var open = pop.classList.contains("hidden");
      document.querySelectorAll(".park-features-pop").forEach(function (x) { x.classList.add("hidden"); });
      document.querySelectorAll(".park-features-info").forEach(function (x) { x.setAttribute("aria-expanded", "false"); });
      pop.classList.toggle("hidden", !open);
      b.setAttribute("aria-expanded", String(open));
    });
    wrap.append(b, pop);
    return wrap;
  }

  /* ---------- display ---------- */
  function appendFeatures(host, p) {
    if (!host || !p) return;
    try {
      var b = featuresBlock(p);
      if (b) host.append(b);
    } catch (_) {}
  }
  if (typeof appendPinFacts === "function") {
    var origFacts = appendPinFacts;
    appendPinFacts = function (host, p, opts) {
      var r = origFacts.apply(this, arguments);
      appendFeatures(host, p);
      return r;
    };
  }
  // Corps parks and the Park Info column do not go through appendPinFacts in every layout.
  function fillExtraSlots() {
    document.querySelectorAll("[data-park-features-slot]").forEach(function (slot) {
      var p = slot.__pin;
      slot.textContent = "";
      var b = featuresBlock(p);
      if (b) slot.append(b);
    });
  }
  function extraSlot(p) {
    var slot = mk("div", "park-features-slot");
    slot.setAttribute("data-park-features-slot", "1");
    slot.__pin = p;
    var b = featuresBlock(p);
    if (b) slot.append(b);
    return slot;
  }
  function detailsAlreadyHas(body) { return !!(body && body.querySelector && body.querySelector(".park-features, .park-feature-nearby")); }
  if (typeof fillPinDetailsInner === "function") {
    var origDetails = fillPinDetailsInner;
    fillPinDetailsInner = function (p) {
      var r = origDetails.apply(this, arguments);
      try {
        var panel = document.getElementById("pinDetailsPanel");
        if (panel && p && !detailsAlreadyHas(panel)) {
          var b = featuresBlock(p);
          if (b) {
            var host = panel.querySelector(".pin-details-main") || panel.querySelector(".pinbody") || panel;
            host.append(b);
          }
        }
      } catch (_) {}
      return r;
    };
  }
  if (typeof detailsParkInfo === "function") {
    var origParkInfo = detailsParkInfo;
    detailsParkInfo = function (p) {
      var col = origParkInfo.apply(this, arguments);
      try { if (col && p && !detailsAlreadyHas(col)) { var b = featuresBlock(p); if (b) col.append(b); } } catch (_) {}
      return col;
    };
  }

  /* ---------- filter ---------- */
  function featuresMatch(p) {
    if (!selectedFilter.length) return true;
    var have = trueFeatures(p);
    return selectedFilter.every(function (k) { return have.indexOf(k) >= 0; });
  }
  if (typeof pinMatches === "function") {
    var origMatch = pinMatches;
    pinMatches = function (p) { return origMatch.apply(this, arguments) && featuresMatch(p); };
  }
  if (typeof coeMatches === "function") {
    var origCoe = coeMatches;
    coeMatches = function (p) { return origCoe.apply(this, arguments) && featuresMatch(p); };
  }

  function buildFilter() {
    if (document.getElementById("featuresFilterSection")) return;
    var hook = document.querySelector('.pin-sec[data-filter-section="hookups"]');
    if (!hook || !hook.parentNode) return;
    var sec = mk("div", "pin-sec");
    sec.setAttribute("data-filter-section", "features");
    sec.id = "featuresFilterSection";
    var h = mk("button", "pin-sec-h");
    h.type = "button";
    h.setAttribute("aria-expanded", "true");
    h.setAttribute("aria-label", "Features");
    h.append(mk("span", "pin-sec-chevron", "\u25be"));
    h.querySelector(".pin-sec-chevron").setAttribute("aria-hidden", "true");
    h.append(mk("span", "pin-sec-label", "Features"));
    var body = mk("div", "pin-sec-body");
    var row = mk("div", "pin-sec-head park-features-filter-head");
    row.append(mk("span", "flabel", "Park features"));
    row.querySelector(".flabel").id = "featuresFilterTitle";
    row.append(infoButton("About the Features filter", FILTER_INFO));
    var opts = mk("div", "sitetypes park-features-filter");
    opts.id = "featuresFilterBox";
    opts.setAttribute("role", "group");
    opts.setAttribute("aria-labelledby", "featuresFilterTitle");
    FEATURES.forEach(function (f) {
      var lab = mk("label", "st-opt");
      var cb = mk("input");
      cb.type = "checkbox";
      cb.value = f[0];
      cb.autocomplete = "off";
      cb.setAttribute("data-feature-filter", f[0]);
      cb.addEventListener("change", function () {
        selectedFilter = Array.prototype.map.call(opts.querySelectorAll("input:checked"), function (x) { return x.value; });
        rerender();
      });
      lab.append(cb, mk("span", "st-label", f[1]));
      opts.append(lab);
    });
    body.append(row, opts);
    sec.append(h, body);
    hook.parentNode.insertBefore(sec, hook.nextSibling);
    try { if (typeof bindUnifiedFilterPanel === "function") bindUnifiedFilterPanel(); } catch (_) {}
  }
  function rerender() {
    try { if (typeof render === "function") render(); } catch (_) {}
  }
  function hookReset() {
    var btn = document.getElementById("filterResetBtn");
    if (btn) btn.addEventListener("click", function () {
      selectedFilter = [];
      document.querySelectorAll("#featuresFilterBox input").forEach(function (x) { x.checked = false; });
      setTimeout(rerender, 0);
    });
    ["legendAllBtn"].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener("click", function () {
        selectedFilter = [];
        document.querySelectorAll("#featuresFilterBox input").forEach(function (x) { x.checked = false; });
        setTimeout(rerender, 0);
      });
    });
  }

  /* ---------- forms ---------- */
  function buildGroup(idPrefix) {
    var box = mk("div", "edit-field park-features-form");
    box.id = idPrefix + "FeaturesGroup";
    var row = mk("div", "edit-label-row park-features-form-head");
    var lab = mk("span", "flabel", "Park features");
    lab.id = idPrefix + "FeaturesLabel";
    row.append(lab, infoButton("About park features", INFO));
    var grid = mk("div", "park-features-checks");
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-labelledby", lab.id);
    FEATURES.forEach(function (f) {
      var l = mk("label", "park-feature-check");
      var cb = mk("input");
      cb.type = "checkbox";
      cb.value = f[0];
      cb.autocomplete = "off";
      cb.id = idPrefix + "Feature_" + f[0];
      l.append(cb, mk("span", null, f[1]));
      grid.append(l);
    });
    box.append(row, grid);
    return box;
  }
  function setGroup(box, p) {
    if (!box) return;
    var have = trueFeatures(p);
    box.querySelectorAll("input[type=checkbox]").forEach(function (cb) { cb.checked = have.indexOf(cb.value) >= 0; });
  }
  function readGroup(box) {
    if (!box) return [];
    return Array.prototype.map.call(box.querySelectorAll("input:checked"), function (x) { return x.value; });
  }
  function buildForms() {
    var editBody = document.querySelector("#editPinModal .edit-pin-body");
    if (editBody && !document.getElementById("editFeaturesGroup")) {
      var g = buildGroup("edit");
      var notes = document.getElementById("editNotes");
      var anchor = notes ? notes.closest(".edit-field") : null;
      if (anchor) editBody.insertBefore(g, anchor); else editBody.append(g);
    }
    var pForm = document.getElementById("personalPinForm");
    if (pForm && !document.getElementById("personalFeaturesGroup")) {
      var g2 = buildGroup("personal");
      var sub = document.getElementById("personalPinSubmitBox");
      if (sub) pForm.insertBefore(g2, sub); else pForm.append(g2);
    }
  }
  if (typeof openEditPin === "function") {
    var origOpen = openEditPin;
    openEditPin = function (p) {
      var r = origOpen.apply(this, arguments);
      buildForms();
      setGroup(document.getElementById("editFeaturesGroup"), p);
      return r;
    };
  }
  if (typeof readEditUpdates === "function") {
    var origRead = readEditUpdates;
    readEditUpdates = function () {
      var u = origRead.apply(this, arguments);
      var box = document.getElementById("editFeaturesGroup");
      if (u && box) u.features = readGroup(box);
      return u;
    };
  }
  if (typeof openPersonalPinModal === "function") {
    var origPOpen = openPersonalPinModal;
    openPersonalPinModal = function (pin) {
      var r = origPOpen.apply(this, arguments);
      buildForms();
      setGroup(document.getElementById("personalFeaturesGroup"), pin);
      return r;
    };
  }
  if (typeof personalPinFormBody === "function") {
    var origBody = personalPinFormBody;
    personalPinFormBody = function () {
      var b = origBody.apply(this, arguments);
      var box = document.getElementById("personalFeaturesGroup");
      if (b && box) b.features = readGroup(box);
      return b;
    };
  }

  var css =
    ".park-features{margin:6px 0}" +
    ".park-features-head,.park-features-form-head,.park-features-filter-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}" +
    ".park-features-title{font-weight:800;font-size:.95rem}" +
    ".park-features-chips{list-style:none;display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 0;padding:0}" +
    ".park-feature-chip{padding:3px 10px;border-radius:999px;border:1.5px solid var(--line);background:var(--card2);color:var(--ink);font-size:.88rem;font-weight:700;line-height:1.35}" +
    ".park-feature-nearby{margin-top:4px;font-weight:700;font-size:.92rem}" +
    ".park-features-info-wrap{position:relative;display:inline-flex;align-items:center}" +
    ".park-features-pop{position:absolute;z-index:90;top:calc(100% + 6px);left:0;width:min(300px,78vw);margin:0;padding:10px 12px;border-radius:12px;background:var(--ink);color:var(--card);font-size:.9rem;line-height:1.4;font-weight:600;box-shadow:var(--shadow-lg)}" +
    ".park-features-pop.hidden{display:none!important}" +
    ".park-features-checks{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:4px 10px;margin-top:6px}" +
    ".park-feature-check{display:flex;align-items:center;gap:8px;min-height:40px;font-weight:600;cursor:pointer}" +
    ".park-feature-check input{width:20px;height:20px;flex:none}" +
    ".park-features-form{margin:10px 0}" +
    ".park-features-filter{margin-top:4px}";
  var st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);

  function init() {
    buildFilter();
    buildForms();
    hookReset();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  window.ParkFeatures = { trueFeatures: trueFeatures, featuresBlock: featuresBlock, selected: function () { return selectedFilter.slice(); } };
})();
