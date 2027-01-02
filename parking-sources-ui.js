/* SSB-271: Sources section in pin detail. Shows exact quotes found online about overnight
   parking, lot location, height barriers and rig length. Separate from Notes: it never changes
   the Notes text, including notes that carry their own "Sources:" list. */
(function () {
  "use strict";
  var data = null, pending = null, lastTry = 0;

  function safeLink(u) {
    if (typeof u !== "string") return null;
    try {
      var x = new URL(u, location.href);
      return (x.protocol === "https:" || x.protocol === "http:") ? x.href : null;
    } catch (_) { return null; }
  }
  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = String(text);  // text only, never HTML
    return e;
  }
  function pinRef(p) {
    if (!p) return null;
    try {
      var c = typeof pinGeometryCollection === "function" ? pinGeometryCollection(p) : (p.layer === "btbt" ? "btbt_pins" : "pins");
      var id = typeof pinGeometryNumber === "function" ? pinGeometryNumber(p, c) : (p.number != null ? p.number : p.id);
      if (id == null || id === "") return null;
      return c + ":" + String(id);
    } catch (_) { return null; }
  }
  function load() {
    if (data || pending) return pending;
    if (Date.now() - lastTry < 60000 && lastTry) return null;
    var s = null;
    try { s = typeof getSession === "function" ? getSession() : null; } catch (_) {}
    if (!s || s.role === "guest" || typeof api !== "function") return null;
    lastTry = Date.now();
    pending = api("/parking-sources").then(function (j) {
      data = (j && j.pins) || {};
      refreshAll();
      return data;
    }).catch(function () { return null; }).finally(function () { pending = null; });
    return pending;
  }
  var SUMMARY = {
    appears_allowed: "Overnight parking appears to be allowed, based on the sources below.",
    appears_not_allowed: "Overnight parking appears not to be allowed, based on the sources below.",
    conflict: "Sources disagree about overnight parking here. Call ahead to confirm.",
    single_source: "Only one source mentions overnight parking here. Call ahead to confirm.",
    unknown: "The sources below mention parking here but do not say whether overnight parking is allowed. Call ahead to confirm.",
    none: "Nothing online mentions overnight parking here. Call ahead before planning to stop."
  };
  function fmtDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  }
  function build(rec) {
    var box = mk("details", "parking-sources");
    box.setAttribute("data-parking-sources", "1");
    var sum = mk("summary", null, "Sources");
    box.append(sum);
    var line = SUMMARY[rec.verdict] || "";
    if (line) box.append(mk("div", "notes parking-sources-summary", line));
    var ol = mk("ol", "parking-sources-list");
    var n = 0;
    (rec.sources || []).forEach(function (s) {
      var href = safeLink(s.url);
      var quotes = (s.quotes || []).filter(function (q) { return q && q.quote; });
      var empty = !quotes.length && (s.show_empty === true || (rec.verdict === "none" && href));
      if (!quotes.length && !empty) return;
      n++;
      var li = mk("li", "parking-sources-item");
      if (href) {
        var a = mk("a", "parking-sources-link", s.source_name || "Source");
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        li.append(a);
      } else {
        li.append(mk("span", "parking-sources-name", s.source_name || "Source"));
      }
      li.append(document.createTextNode(": "));
      if (empty) li.append(mk("span", "parking-sources-empty", "no parking information found"));
      quotes.forEach(function (q, i) {
        if (i) li.append(document.createTextNode(" "));
        var span = mk("span", "parking-sources-quote" + (q.status === "no_longer_found" ? " parking-sources-gone" : ""), "\u201c" + String(q.quote) + "\u201d");
        li.append(span);
        var tags = [];
        if (q.older) tags.push("older source" + (q.source_date ? ", " + fmtDate(q.source_date) : ""));
        if (q.status === "no_longer_found") tags.push("no longer found on this page");
        if (tags.length) li.append(mk("span", "parking-sources-tag", " (" + tags.join("; ") + ")"));
      });
      ol.append(li);
    });
    box.append(ol);
    var checked = rec.checked_at && !isNaN(new Date(rec.checked_at)) ? new Date(rec.checked_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
    if (checked) box.append(mk("div", "small parking-sources-checked", "Sources checked " + checked + "."));
    return n ? box : null;
  }
  function fill(slot) {
    var p = slot.__pin;
    var key = pinRef(p);
    if (!data) { load(); return; }
    var rec = key && data[key];
    var sig = rec ? key + "|" + (rec.checked_at || "") : "";
    if (slot.__sig === sig) return;
    slot.__sig = sig;
    slot.textContent = "";
    if (!rec) return;
    var box = build(rec);
    if (box) slot.append(box);
  }
  function refreshAll() {
    document.querySelectorAll("[data-parking-sources-slot]").forEach(function (slot) { slot.__sig = null; fill(slot); });
  }
  window.parkingSourcesSlot = function (p) {
    var slot = mk("div", "parking-sources-slot");
    slot.setAttribute("data-parking-sources-slot", "1");
    slot.__pin = p;
    try { fill(slot); } catch (_) {}
    return slot;
  };

  var css = ".parking-sources-slot:empty{display:none}" +
    ".parking-sources{margin:6px 0}" +
    ".parking-sources>summary{cursor:pointer;font-weight:600}" +
    ".parking-sources-list{margin:4px 0 4px 1.3em;padding:0}" +
    ".parking-sources-item{margin:3px 0;overflow-wrap:anywhere}" +
    ".parking-sources-link{text-decoration:underline}" +
    ".parking-sources-tag{opacity:.75;font-size:.85em}" +
    ".parking-sources-gone{text-decoration:line-through;opacity:.7}";
  var st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);
})();
