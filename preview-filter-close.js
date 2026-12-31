/* Preview only: fixed controls and swipe-to-close for the filters drawer. */
(function () {
  const drawer = document.getElementById("pinsDrawer");
  if (!drawer) return;
  const header = drawer.querySelector(".pins-drawer-head");
  if (!header) return;

  drawer.classList.add("preview-filter-close");
  const footer = document.createElement("div");
  footer.id = "previewFilterFooter";
  const showMap = document.createElement("button");
  showMap.type = "button";
  showMap.id = "previewFilterShowMap";
  showMap.textContent = "Show Map";
  footer.append(showMap);
  drawer.append(footer);
  let lastShowMapTouch = 0;
  function fitFilteredMap() {
    if (!DATA) return;
    const pins = [];
    allPins().forEach((p) => { if (pinMatches(p)) pins.push(p); });
    if (coeOn) visibleCoeParks().forEach((p) => pins.push(p));
    stayAwayPins().forEach((p) => { if (stayAwayMatches(p) && stayAwayShownOnMap(p)) pins.push(p); });
    draftPins().forEach((p) => { if (draftMatches(p)) pins.push(p); });
    const located = pins.filter((p) => p && hasLatLon(p));
    if (!located.length) return;

    if (typeof hideParkMap === "function") hideParkMap();
    if (mainLeaflet && mainMapIsLeaflet()) {
      mainLeaflet.stop();
      mainLeaflet.invalidateSize({ pan: false, animate: false });
      const bounds = L.latLngBounds(located.map((p) => [p.lat, p.lon]));
      const previous = mainLeaflet.options.zoomSnap;
      try {
        mainLeaflet.options.zoomSnap = 0;
        mainLeaflet.fitBounds(bounds, {
          paddingTopLeft: [40, 120],
          paddingBottomRight: [64, 64],
          maxZoom: 13,
          animate: false
        });
      } finally {
        mainLeaflet.options.zoomSnap = previous;
      }
      renderMap();
    } else {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      located.forEach((p) => {
        const [x, y] = project(p.lat, p.lon);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      });
      const w = Math.max(PROJ.W / MAP_MAX_ZOOM, (maxX - minX) * 1.5, (maxY - minY) * 1.5 * PROJ.W / PROJ.H, 24);
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      setView({ x: cx - w / 2, y: cy - (w * PROJ.H / PROJ.W) / 2, w });
      renderMap();
    }
  }

  function closeAndShowMap(e) {
    e.preventDefault();
    e.stopPropagation();
    suppressClickUntil = 0;
    const active = document.activeElement;
    if (active && drawer.contains(active) && typeof active.blur === "function") active.blur();
    setPinsDrawer(false);
    // Ensure the visible state agrees even if an auxiliary drawer update was interrupted.
    pinsDrawerOpen = false;
    drawer.dataset.open = "false";
    document.documentElement.classList.remove("pins-drawer-open");
    const backdrop = document.getElementById("pinsDrawerBackdrop");
    if (backdrop) backdrop.hidden = true;
    const toggle = document.getElementById("pinsDrawerToggle");
    if (toggle) toggle.setAttribute("aria-expanded", "false");
    fitFilteredMap();
  }

  showMap.addEventListener("click", (e) => {
    if (lastShowMapTouch && Date.now() - lastShowMapTouch < 700 && e.detail !== 0) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    closeAndShowMap(e);
  });

  // Touch browsers can suppress the synthesized click after a scroll or a small
  // finger movement. Accept a completed touch directly, keeping real swipes as swipes.
  let showMapTouch = null;
  showMap.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) { showMapTouch = null; return; }
    const t = e.touches[0];
    showMapTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
  }, { passive: true });
  showMap.addEventListener("touchcancel", () => { showMapTouch = null; }, { passive: true });
  showMap.addEventListener("touchend", (e) => {
    const s0 = showMapTouch;
    showMapTouch = null;
    if (!s0 || !pinsDrawerOpen) return;
    const t = Array.from(e.changedTouches).find((touch) => touch.identifier === s0.id);
    if (!t) return;
    const dx = t.clientX - s0.x, dy = t.clientY - s0.y;
    if (Math.abs(dx) > 24 || Math.abs(dy) > 24) return;
    lastShowMapTouch = Date.now();
    e.stopPropagation();
    closeAndShowMap(e);
  }, { passive: false });


  const style = document.createElement("style");
  style.textContent = `
    #pinsDrawer.preview-filter-close > .pins-drawer-head {
      position: sticky; top: -10px; z-index: 30;
      margin: -10px -12px 8px; padding: 10px 12px 6px;
      background: var(--bg); border-bottom: 1px solid var(--line);
      box-sizing: content-box;
    }
    #pinsDrawer.preview-filter-close { padding-bottom: 0; }
    #pinsDrawer #previewFilterFooter {
      position: sticky; bottom: 0; z-index: 35;
      pointer-events: auto;
      margin: 8px -12px 0; padding: 10px 12px calc(10px + env(safe-area-inset-bottom));
      background: var(--bg); border-top: 1px solid var(--line);
    }
    #pinsDrawer #previewFilterShowMap {
      display: block; width: 100%; min-height: 46px; margin: 0;
      border: 0; border-radius: 12px; padding: 8px 16px;
      background: var(--act, #0b3d91); color: var(--act-ink, #fff);
      font: inherit; font-weight: 800; cursor: pointer;
    }
    #pinsDrawer.preview-filter-close { scroll-padding-top: 72px; scroll-padding-bottom: 72px; }
  `;
  document.head.append(style);

  let start = null;
  let suppressClickUntil = 0;

  function excluded(target) {
    if (!(target instanceof Element) || !drawer.contains(target)) return true;
    if (target.closest('input, select, textarea, [contenteditable="true"], [role="slider"], [role="scrollbar"], [data-no-swipe], .leaflet-container')) return true;
    for (let node = target; node && node !== drawer; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowX;
      if ((overflow === "auto" || overflow === "scroll") && node.scrollWidth > node.clientWidth + 1) return true;
    }
    return false;
  }

  drawer.addEventListener("touchstart", (e) => {
    start = null;
    if (!pinsDrawerOpen || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX <= 24 || excluded(e.target)) return;
    start = { id: t.identifier, x: t.clientX, y: t.clientY, cancelled: false };
  }, { passive: true });

  drawer.addEventListener("touchmove", (e) => {
    if (!start) return;
    if (e.touches.length !== 1) { start = null; return; }
    const t = e.touches[0];
    if (t.identifier !== start.id) { start = null; return; }
    const dx = t.clientX - start.x, dy = t.clientY - start.y;
    if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) start.cancelled = true;
  }, { passive: true });

  drawer.addEventListener("touchend", (e) => {
    const s = start;
    start = null;
    if (!s || s.cancelled || !pinsDrawerOpen) return;
    const t = Array.from(e.changedTouches).find((touch) => touch.identifier === s.id);
    if (!t) return;
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (dx <= -60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      suppressClickUntil = Date.now() + 450;
      setPinsDrawer(false);
    }
  }, { passive: true });

  drawer.addEventListener("touchcancel", () => { start = null; }, { passive: true });
  drawer.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil) {
      suppressClickUntil = 0;
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
})();
