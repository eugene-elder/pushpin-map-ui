/* Preview only: one dismissible notice at a time. */
(function () {
  const $ = (id) => document.getElementById(id);
  const ids = ["mapLayerNote", "editToast", "hdtToast", "msg", "movePinRecalcNotice"];
  let active = null;
  let timer = 0;
  let offline = null;
  let frame = 0;

  const style = document.createElement("style");
  style.textContent =
    ".preview-notice{cursor:pointer;pointer-events:auto!important;box-sizing:border-box;}" +
    ".preview-notice.preview-floating{position:fixed!important;right:auto!important;bottom:auto!important;transform:none!important;margin:0!important;z-index:2200!important;width:max-content;display:flex;align-items:center;gap:8px;padding:6px 6px 6px 12px;border-radius:10px;line-height:1.3;overflow-wrap:anywhere;text-align:left;}" +
    ".preview-notice.hidden,.preview-notice[hidden],.preview-notice.preview-empty{display:none!important;}" +
    "#msg.preview-floating{background:var(--card);color:var(--ink);border:1px solid var(--line);box-shadow:var(--shadow);font-weight:600;}" +
    "#msg.preview-floating.err{border-color:var(--stop);}" +
    ".preview-notice-close{flex:0 0 30px;width:30px;min-width:30px;height:30px;min-height:30px;padding:0;margin:0;border:0;border-radius:50%;background:transparent;color:inherit;font:inherit;font-size:20px;line-height:30px;cursor:pointer;}" +
    ".preview-notice-close:before{content:'×';}" +
    ".preview-notice-close:focus-visible{outline:2px solid var(--focus,#ffc233);outline-offset:1px;}" +
    ".preview-inline-close{float:right;margin-left:8px!important;}" +
    "#editToast.preview-floating:not(.is-error){background:var(--go);}" +
    "html[data-theme=night] #editToast.preview-floating.is-error{color:#fff;}" +
    "@media(prefers-color-scheme:dark){html[data-theme=auto] #editToast.preview-floating.is-error{color:#fff;}}";
  document.head.append(style);

  function visible(e) {
    if (!e || e.hidden || e.classList.contains("hidden")) return false;
    const r = e.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return false;
    const c = getComputedStyle(e);
    return c.display !== "none" && c.visibility !== "hidden" && Number(c.opacity) !== 0;
  }
  function hide(id) {
    const n = $(id);
    if (!n) return;
    n.textContent = "";
    if (id === "mapLayerNote") {
      n.classList.add("preview-empty");
    } else {
      n.classList.add("hidden");
      n.hidden = true;
    }
    if (id === "editToast") n.classList.remove("is-error");
  }
  function dismiss(restore) {
    clearTimeout(timer);
    timer = 0;
    if (active) {
      if (active.offline) offline = null;
      hide(active.id);
    }
    active = null;
    if (restore && offline) {
      if (typeof mainFellBack !== "undefined" && mainFellBack) {
        const o = offline;
        offline = null;
        show(o.id, o.text, { offline: true });
      } else offline = null;
    }
  }

  function place() {
    frame = 0;
    if (!active || active.id === "movePinRecalcNotice") return;
    const n = $(active.id);
    if (!n) return;

    const obstacles = [];
    const selector = [
      "button", "a[href]", "input", "select", "textarea", "summary", "[role=button]", "[role=tab]",
      ".info-i", ".map-float-search", ".map-tools-bar", ".map-quick > *", ".layer-switcher",
      ".mapctl", ".map-rotate", ".admin-zoom-pill", "#mapToolsPanel", "#mapLayersPanel",
      ".maplegend", "#filterSummaryChip", "#previewBanner", "nav.dock", "#movePinBar",
      ".leaflet-control-attribution", ".leaflet-control-zoom", "#pinsDrawer .pins-drawer-head",
      "#previewFilterFooter", "#pinDetailsPanel", "#appMenuPanel", "#mapSearchPlaces"
    ].join(",");
    const seen = new Set();
    document.querySelectorAll(selector).forEach((e) => {
      if (e === n || n.contains(e) || seen.has(e)) return;
      seen.add(e);
      if (e.closest("#list") && !e.matches("#list")) {
        // Only visible list controls can overlap; skip offscreen cards cheaply below.
      }
      if (!visible(e)) return;
      const r = e.getBoundingClientRect();
      obstacles.push({ left: r.left - 5, right: r.right + 5, top: r.top - 5, bottom: r.bottom + 5 });
    });

    const header = document.querySelector(".topbar");
    const minTop = header && visible(header) ? Math.max(8, header.getBoundingClientRect().bottom + 8) : 8;
    const dock = document.querySelector("nav.dock");
    const maxBottom = dock && visible(dock) ? Math.min(innerHeight, dock.getBoundingClientRect().top) - 8 : innerHeight - 8;
    const maxWidth = Math.min(480, innerWidth - 20);

    let best = null;
    const widths = [...new Set([maxWidth, Math.min(maxWidth, 320), Math.min(maxWidth, 240), Math.min(maxWidth, 180)])];
    for (const widthLimit of widths) {
      n.style.setProperty("visibility", "visible", "important");
      n.style.setProperty("max-width", widthLimit + "px", "important");
      const r = n.getBoundingClientRect();
      const w = r.width, h = r.height;
      const left = 10, right = innerWidth - 10 - w;
      const xs = new Set([(innerWidth - w) / 2, left, right]);
      const ys = new Set([minTop, maxBottom - h]);
      obstacles.forEach((o) => {
        xs.add(o.right);
        xs.add(o.left - w);
        ys.add(o.bottom);
        ys.add(o.top - h);
      });
      for (let y = minTop; y <= maxBottom - h; y += 24) ys.add(y);
      const xList = [...xs].filter((x) => x >= left - .5 && x <= right + .5);
      const yList = [...ys].filter((y) => y >= minTop - .5 && y + h <= maxBottom + .5).sort((a, b) => a - b);
      for (const y of yList) {
        const row = xList.slice().sort((a, b) => Math.abs(a + w / 2 - innerWidth / 2) - Math.abs(b + w / 2 - innerWidth / 2));
        for (const x of row) {
          let overlap = 0;
          for (const o of obstacles) {
            const dx = Math.min(x + w, o.right) - Math.max(x, o.left);
            const dy = Math.min(y + h, o.bottom) - Math.max(y, o.top);
            if (dx > 0 && dy > 0) overlap += dx * dy;
            if (overlap && best && overlap >= best.overlap) break;
          }
          if (overlap === 0) {
            n.style.setProperty("left", Math.round(x) + "px", "important");
            n.style.setProperty("top", Math.round(y) + "px", "important");
            return;
          }
          if (!best || overlap < best.overlap) best = { x, y, overlap, widthLimit };
        }
      }
    }
    if (best) {
      n.style.setProperty("max-width", best.widthLimit + "px", "important");
      n.style.setProperty("left", Math.round(best.x) + "px", "important");
      n.style.setProperty("top", Math.round(best.y) + "px", "important");
    }
  }
  function schedule() {
    if (!frame && active) frame = requestAnimationFrame(place);
  }

  function isError(text) {
    return /\b(could not|couldn't|can't|cannot|unable|failed|failure|error|not available|unavailable|no signal)\b/i.test(String(text));
  }

  function show(id, text, options) {
    options = options || {};
    const n = $(id);
    if (!n) return;
    if (!text) {
      if (id === "mapLayerNote" && options.clearOffline) offline = null;
      if (active && active.id === id) dismiss(true);
      return;
    }

    // Remember an ongoing offline condition while a newer message replaces it.
    if (active && active.offline) offline = { id: active.id, text: active.text };
    clearTimeout(timer);
    timer = 0;
    ids.forEach((other) => {
      const e = $(other);
      if (e && (e.textContent || other === id)) hide(other);
    });

    const error = options.error || isError(text);
    const persistent = !!(options.offline || options.ongoing);
    active = { id, text: String(text), offline: !!options.offline, persistent };
    if (options.offline) offline = null;

    const content = document.createElement("span");
    content.textContent = String(text);
    // Close button has no text node, preserving the notice's original textContent.
    const close = document.createElement("button");
    close.type = "button";
    close.className = "preview-notice-close" + (id === "movePinRecalcNotice" ? " preview-inline-close" : "");
    close.setAttribute("aria-label", "Dismiss message");
    close.title = "Dismiss message";
    n.append(content, close);
    n.classList.add("preview-notice");
    n.classList.remove("hidden", "preview-empty");
    n.hidden = false;
    if (id === "msg") {
      n.classList.add("small");
      if (options.cls) options.cls.split(/\s+/).filter(Boolean).forEach((c) => n.classList.add(c));
    }
    if (id === "editToast") n.classList.toggle("is-error", error);
    if (id !== "movePinRecalcNotice") {
      if (n.parentElement !== document.body) document.body.append(n);
      n.classList.add("preview-floating");
    }
    if (!persistent) {
      const current = active;
      timer = setTimeout(() => {
        if (active === current) dismiss(true);
      }, error ? 6000 : 4000);
    }
    place();
    schedule();
  }

  ids.forEach((id) => {
    const n = $(id);
    if (!n) return;
    n.addEventListener("click", (e) => {
      if (!active || active.id !== id) return;
      e.preventDefault();
      e.stopPropagation();
      dismiss(true);
    });
  });

  const originalNote = noteMainLayer;
  noteMainLayer = function (text) {
    if (!text) {
      offline = null;
      if (active && active.id === "mapLayerNote") dismiss(false);
      return;
    }
    const isOffline = /offline us map/i.test(String(text));
    show("mapLayerNote", text, { offline: isOffline });
  };
  placeMapLayerNote = function () { schedule(); };

  showEditToast = function (text, ms, kind) {
    clearTimeout(editToastTimer);
    show("editToast", text, { error: kind === "error" || kind === "err" });
  };
  hdtToast = function (text) { show("hdtToast", text); };
  setMsg = function (text, cls) {
    const ongoing = /^(Loading(?: COE parks)?…|Loading\.\.\.|Saving…|Saving\.\.\.)$/i.test(String(text || ""));
    show("msg", text, { cls: cls || "", error: cls === "err" || cls === "error", ongoing });
  };
  const originalMoveNotice = showMovePinRecalcNotice;
  showMovePinRecalcNotice = function (text) {
    show("movePinRecalcNotice", text);
  };

  // End persistent notices as soon as their underlying state ends.
  function checkStates() {
    const stillOffline = typeof mainFellBack !== "undefined" && mainFellBack;
    if (!stillOffline) {
      offline = null;
      if (active && active.offline) dismiss(false);
    }
  }
  window.addEventListener("online", () => setTimeout(checkStates, 0));
  const originalSetLayer = setMainLayer;
  setMainLayer = function () {
    const result = originalSetLayer.apply(this, arguments);
    checkStates();
    return result;
  };

  // Capture notices already present before this deferred script ran.
  const existing = ids.map((id) => {
    const n = $(id);
    return n && n.textContent && !n.hidden && !n.classList.contains("hidden")
      ? { id, text: n.textContent, cls: n.className } : null;
  }).filter(Boolean);
  if (existing.length) {
    const last = existing[existing.length - 1];
    show(last.id, last.text, {
      offline: last.id === "mapLayerNote" && /offline us map/i.test(last.text),
      error: /\b(err|is-error)\b/.test(last.cls)
    });
  }

  window.addEventListener("resize", schedule);
  document.addEventListener("transitionend", schedule);
  new MutationObserver(schedule).observe(document.documentElement, {
    attributes: true, attributeFilter: ["class", "data-text", "data-theme"]
  });
  const drawer = $("pinsDrawer");
  if (drawer) drawer.addEventListener("scroll", () => {}, { passive: true });

  // Bridge hints describe the current zoom state and stop when that state ends.
  const originalBridgeHint = showBridgeZoomHint;
  let bridgeDismissed = false;
  let bridgeWasShown = false;
  showBridgeZoomHint = function () {
    const result = originalBridgeHint.apply(this, arguments);
    const hints = [$("bridgeZoomHint"), $("bridgeZoomHintLegend")].filter(Boolean);
    const showing = hints.some((n) => !n.classList.contains("hidden"));
    if (!showing) bridgeDismissed = false;
    if (showing && bridgeDismissed) {
      hints.forEach((n) => { n.classList.add("hidden"); n.hidden = true; });
    }
    bridgeWasShown = showing;
    hints.forEach((n) => {
      if (n.dataset.previewDismissible) return;
      n.dataset.previewDismissible = "1";
      n.addEventListener("click", (e) => {
        e.stopPropagation();
        bridgeDismissed = true;
        hints.forEach((h) => { h.classList.add("hidden"); h.hidden = true; });
      });
    });
    return result;
  };
  showBridgeZoomHint();

  window.previewNotice = show;
})();
