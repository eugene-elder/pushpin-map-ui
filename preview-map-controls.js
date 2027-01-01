/* Preview only: round map controls and bottom layer switcher. */
(function () {
  const wrap = document.getElementById("mapWrap");
  const quick = wrap && wrap.querySelector(".map-quick");
  const layers = wrap && wrap.querySelector(".layer-switcher");
  const zoom = wrap && wrap.querySelector(".mapctl");
  const rotate = wrap && wrap.querySelector(".map-rotate");
  const readout = document.getElementById("adminZoomReadout");
  if (!wrap || !quick || !layers || !zoom || !rotate) return;

  const icons = {
    fitUsBtn: '<path d="M19.8 8.2A8.8 8.8 0 1 0 20.7 14"/><path d="M20 3.5v5h-5"/><rect x="7.5" y="8.5" width="9" height="7" rx="1"/><path d="M12 8.5v7"/>',
    locateBtn: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'
  };
  const labels = { fitUsBtn: "Reset Map", locateBtn: "Locate" };
  const fine = matchMedia("(hover: hover) and (pointer: fine)");

  for (const id of Object.keys(icons)) {
    const button = document.getElementById(id);
    if (!button) continue;
    const info = Array.from(button.querySelectorAll(".info-i"));
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + icons[id] + "</svg>";
    info.forEach(e => button.insertAdjacentElement("afterend", e));
    button.setAttribute("aria-label", labels[id]);
    const update = (touch) => {
      if (touch) button.removeAttribute("title");
      else button.setAttribute("title", labels[id]);
    };
    update(!fine.matches);
    button.addEventListener("pointerenter", e => update(e.pointerType === "touch" || e.pointerType === "pen" || !fine.matches));
    button.addEventListener("pointerdown", e => update(e.pointerType === "touch" || e.pointerType === "pen" || !fine.matches));
    button.addEventListener("touchstart", () => update(true), { passive: true });
    const changed = () => update(!fine.matches);
    if (fine.addEventListener) fine.addEventListener("change", changed);
    else if (fine.addListener) fine.addListener(changed);
  }

  const overlayIcons = {
    mapBridgeBtn: ["Bridges", '<path d="M2 17h20M3 12h18M5 12v8M12 12v8M19 12v8M3 12c3-7 15-7 18 0"/>'],
    mainTurningToggle: ["Approach", '<path d="M4 20c5 0 4-8 9-8h7"/><path d="m16 8 4 4-4 4"/>'],
    mapRoutesBtn: ["Routes", '<circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M5 17V12a3 3 0 0 1 3-3h8a3 3 0 0 0 3-2"/>']
  };
  for (const [id, [caption, path]] of Object.entries(overlayIcons)) {
    const button = document.getElementById(id);
    if (!button) continue;
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
    const text = document.createElement("span");
    text.className = "map-overlay-caption";
    text.setAttribute("aria-hidden", "true");
    text.textContent = caption;
    button.append(text);
  }

  wrap.classList.add("preview-map-controls");
  const style = document.createElement("style");
  style.textContent = `
    #mapWrap.preview-map-controls .map-quick {
      left: auto; right: calc(12px + env(safe-area-inset-right)); top: auto;
      display: flex; flex-direction: column; flex-wrap: nowrap; align-items: center;
      gap: 8px; width: 44px; max-width: 44px; margin: 0;
    }
    #mapWrap.preview-map-controls .map-quick #fitUsBtn,
    #mapWrap.preview-map-controls .map-quick #locateBtn {
      box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center;
      flex: 0 0 44px; width: 44px; min-width: 44px; max-width: 44px;
      height: 44px; min-height: 44px; max-height: 44px; padding: 0; margin: 0;
      border-radius: 50%; background: var(--card); color: var(--ink);
      border: 1.5px solid var(--line); box-shadow: var(--shadow);
      -webkit-tap-highlight-color: transparent;
    }
    #mapWrap.preview-map-controls .map-quick button svg {
      display: block; width: 24px; height: 24px; pointer-events: none;
    }
    #mapWrap.preview-map-controls .layer-switcher {
      top: auto; box-sizing: border-box; max-width: calc(100% - 20px);
    }
    @media (min-width: 768px) {
      #mapWrap.preview-map-controls .layer-switcher {
        left: 50%; right: auto; transform: translateX(-50%);
      }
      #mapWrap.preview-map-controls .map-float-search { left: 106px; right: 10px; }
    }
  `;
  document.head.append(style);

  const visible = e => {
    if (!e) return false;
    const c = getComputedStyle(e);
    return c.display !== "none" && c.visibility !== "hidden" && e.getClientRects().length > 0;
  };
  const set = (e, value) => {
    if (!e) return;
    const v = Math.round(value * 10) / 10 + "px";
    if (e.style.getPropertyValue("bottom") !== v) e.style.setProperty("bottom", v, "important");
  };

  let frame = 0;
  function layout() {
    frame = 0;
    const w = wrap.getBoundingClientRect();
    if (!w.width || !w.height) return;
    const dock = document.querySelector("nav.dock");
    const hasDock = visible(dock);
    let floor = Math.min(w.bottom, innerHeight);
    if (hasDock) floor = Math.min(floor, dock.getBoundingClientRect().top);

    set(layers, w.bottom - floor + 7);
    const phone = matchMedia("(max-width: 767px)").matches;
    if (!phone) {
      layers.style.removeProperty("left");
      layers.style.removeProperty("transform");
      let left = w.left;
      const drawer = document.getElementById("pinsDrawer");
      if (drawer && drawer.dataset.open === "true") {
        const d = drawer.getBoundingClientRect();
        if (d.left < innerWidth / 2) left = Math.max(left, d.right);
      }
      let center = (left + w.right) / 2;
      const width = layers.getBoundingClientRect().width;
      const attribution = wrap.querySelector(".leaflet-control-attribution");
      if (!hasDock && visible(attribution)) {
        const a = attribution.getBoundingClientRect();
        if (center + width / 2 > a.left - 6) center = a.left - 6 - width / 2;
      }
      const finalLeft = Math.max(left + 10, center - width / 2);
      layers.style.setProperty("left", Math.round(finalLeft - w.left) + "px", "important");
      layers.style.setProperty("transform", "none", "important");
    }

    let base = w.bottom - layers.getBoundingClientRect().top + 8;
    // On wide maps, the right-hand stack can sit beside the layer switcher.
    if (!phone && layers.getBoundingClientRect().right + 138 <= w.right - 58) {
      base = w.bottom - floor + (hasDock ? 8 : 30);
    }

    set(zoom, base);
    let top = base + zoom.getBoundingClientRect().height + 8;
    if (readout) set(readout, base);
    if (visible(rotate)) {
      set(rotate, top);
      top += rotate.getBoundingClientRect().height + 8;
    }
    set(quick, top);

    if (typeof placeMapLayerNote === "function") placeMapLayerNote();
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(layout);
  }
  layout();
  window.addEventListener("resize", schedule);
  window.addEventListener("orientationchange", schedule);
  new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-text", "data-theme"] });
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(schedule);
    [wrap, layers, zoom, rotate, document.querySelector("nav.dock")].filter(Boolean).forEach(e => ro.observe(e));
  }
})();
