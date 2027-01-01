/* Preview only: incremental cluster expansion. */
(function () {
  const originalZoom = zoomIntoPinCluster;
  const SMALL = 8;
  let expanded = new Set();
  let expandedZoom = 0;
  let expandedData = null;
  let spider = null;

  const wrap = document.getElementById("mapWrap");
  const style = document.createElement("style");
  style.textContent =
    "#previewSpider{position:absolute;inset:0;z-index:46;pointer-events:none;overflow:hidden;}" +
    "#previewSpider svg{position:absolute;inset:0;width:100%;height:100%;}" +
    "#previewSpider .preview-spider-pin{position:absolute;width:44px;height:44px;min-width:44px;min-height:44px;padding:2px;margin:0;border-radius:50%;border:3px solid var(--spider-color,#0b3d91);background:var(--card,#fff);color:var(--ink,#0a0f1c);box-shadow:var(--shadow);font:inherit;font-size:11px;font-weight:800;pointer-events:auto;cursor:pointer;transform:translate(-50%,-50%);overflow:hidden;}" +
    "#previewSpider .preview-spider-pin:focus-visible{outline:3px solid var(--focus,#ffc233);outline-offset:2px;}" +
    "#previewSpider .preview-spider-page{position:absolute;min-height:36px;padding:4px 10px;border-radius:18px;border:1px solid var(--line);background:var(--card);color:var(--ink);pointer-events:auto;transform:translate(-50%,-50%);font:inherit;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;}";
  document.head.append(style);

  function leaflet() {
    return typeof mainMapIsLeaflet === "function" && mainMapIsLeaflet() && mainLeaflet;
  }
  function position(p) {
    if (typeof isMovingThisPin === "function" && isMovingThisPin(p)) return [movePinState.lat, movePinState.lon];
    return [p.lat, p.lon];
  }
  function projected(p, z) {
    const pos = position(p);
    if (leaflet()) {
      const pt = mainLeaflet.project(pos, z);
      return { pin: p, x: pt.x, y: pt.y };
    }
    const pt = outlineScreenPoint(pos[0], pos[1]);
    const scale = Math.pow(2, z - leafletEquivalentZoom());
    return { pin: p, x: pt.x * scale, y: pt.y * scale };
  }

  window.previewClusterExpanded = function (p) {
    if (!expanded.size) return false;
    if (!DATA || DATA !== expandedData || leafletEquivalentZoom() < expandedZoom - 0.01) {
      expanded.clear();
      return false;
    }
    return expanded.has(pinKey(p));
  };

  function clearSpider() {
    if (!spider) return;
    spider.element.remove();
    if (spider.map) {
      spider.map.off("movestart zoomstart", spider.clear);
    }
    spider = null;
  }

  function centerOn(center, z) {
    if (leaflet()) {
      const previous = mainLeaflet.options.zoomSnap;
      try {
        mainLeaflet.options.zoomSnap = 0;
        mainLeaflet.setView(center, z, { animate: false });
      } finally {
        mainLeaflet.options.zoomSnap = previous;
      }
      renderMainLeafletPins();
    } else {
      const [x, y] = center;
      const w = PROJ.W / Math.pow(2, z - 4);
      setView({ x: x - w / 2, y: y - (w * PROJ.H / PROJ.W) / 2, w });
      renderMap();
    }
  }

  function centerPoint(center) {
    const box = wrap.getBoundingClientRect();
    if (leaflet()) {
      const p = mainLeaflet.latLngToContainerPoint(center);
      const m = mainLeaflet.getContainer().getBoundingClientRect();
      return { x: m.left - box.left + p.x, y: m.top - box.top + p.y };
    }
    const svg = document.getElementById("usmap");
    const r = typeof outlineMapRect === "function" ? outlineMapRect() : svg.getBoundingClientRect();
    return {
      x: r.left - box.left + (center[0] - mapView.x) / mapView.w * r.width,
      y: r.top - box.top + (center[1] - mapView.y) / mapView.h * r.height
    };
  }

  function showSpider(pins, center, page) {
    clearSpider();
    hidePinClusterTip();
    page = page || 0;
    const element = document.createElement("div");
    element.id = "previewSpider";
    element.setAttribute("role", "group");
    element.setAttribute("aria-label", "Individual pins");
    const box = wrap.getBoundingClientRect();
    let c = centerPoint(center);

    const pageSize = 12;
    const visible = pins.slice(page * pageSize, (page + 1) * pageSize);
    const n = visible.length;
    const radius = Math.min(
      Math.max(66, n * 50 / (2 * Math.PI)),
      150,
      Math.max(45, box.width / 2 - 28),
      Math.max(45, box.height / 2 - 65)
    );
    // Keep every individual pin within the map.
    c = {
      x: Math.max(radius + 26, Math.min(box.width - radius - 26, c.x)),
      y: Math.max(radius + 26, Math.min(box.height - radius - 66, c.y))
    };
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("aria-hidden", "true");
    element.append(svg);
    visible.forEach((p, i) => {
      const angle = -Math.PI / 2 + i * 2 * Math.PI / n;
      const x = c.x + Math.cos(angle) * radius;
      const y = c.y + Math.sin(angle) * radius;
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", c.x); line.setAttribute("y1", c.y);
      line.setAttribute("x2", x); line.setAttribute("y2", y);
      line.setAttribute("stroke", "currentColor");
      line.setAttribute("stroke-width", "2");
      line.style.color = "var(--ink)";
      svg.append(line);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "preview-spider-pin";
      b.dataset.key = String(pinKey(p));
      const name = p.place || p.name || p.personal_label || "Pin";
      b.setAttribute("aria-label", name);
      b.title = name;
      b.textContent = p.number != null ? String(p.number) : String(page * pageSize + i + 1);
      b.style.left = x + "px";
      b.style.top = y + "px";
      b.style.setProperty("--spider-color", pinDotColor(p) || "#0b3d91");
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        clearSpider();
        pinClick(b, p);
      });
      element.append(b);
    });
    if (pins.length > pageSize) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "preview-spider-page";
      more.textContent = "Next pins (" + (page + 1) + "/" + Math.ceil(pins.length / pageSize) + ")";
      more.style.left = c.x + "px";
      more.style.top = Math.min(box.height - 45, c.y + radius + 45) + "px";
      more.addEventListener("click", (e) => {
        e.stopPropagation();
        showSpider(pins, center, (page + 1) % Math.ceil(pins.length / pageSize));
      });
      element.append(more);
    }
    wrap.append(element);
    spider = { element, map: leaflet() ? mainLeaflet : null, clear: clearSpider };
    if (spider.map) spider.map.on("movestart zoomstart", clearSpider);
    const first = element.querySelector("button");
    if (first && document.activeElement && document.activeElement !== document.body && clusterTipPointerType === "keyboard") {
      first.focus({ preventScroll: true });
    }
  }

  document.addEventListener("pointerdown", (e) => {
    if (spider && !spider.element.contains(e.target)) clearSpider();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") clearSpider();
  });
  window.addEventListener("resize", clearSpider);
  const originalSetView = setView;
  setView = function () {
    clearSpider();
    return originalSetView.apply(this, arguments);
  };

  function groupsAt(pins, z) {
    if (z >= PIN_CLUSTER_ZOOM) return pins.map((p) => ({ items: [{ pin: p }] }));
    return clusterScreenItems(pins.map((p) => projected(p, z)), pinClusterRadiusPx());
  }

  function allClusterable() {
    const shown = allPins().filter((p) => pinMatches(p) || pinKey(p) === mapForce).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
    const drafts = draftPins().filter((p) => draftMatches(p) || p.key === mapForce).filter(hasLatLon);
    const stays = stayAwayPins().filter((p) => (stayAwayMatches(p) || p.key === mapForce) && stayAwayShownOnMap(p) && hasLatLon(p));
    return shown.concat(drafts, stays, clusterCoeParks());
  }

  function visuallyOverlaps(pins, z) {
    const pts = pins.map((p) => projected(p, z));
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        // A pin is taller than it is wide; use conservative spacing.
        if (Math.abs(pts[i].x - pts[j].x) < 28 && Math.abs(pts[i].y - pts[j].y) < 40) return true;
      }
    }
    return false;
  }

  function individualZoom(pins, current, max) {
    const limit = Math.min(max, current + 3);
    for (let z = Math.min(max, current + 0.25); z <= limit + 0.001; z += 0.25) {
      z = Math.min(max, z);
      if (!visuallyOverlaps(pins, z)) return z;
    }
    return null;
  }

  function expandIndividually(pins, center, z, spiderfy) {
    const current = leafletEquivalentZoom();
    if (DATA !== expandedData) expanded.clear();
    expandedData = DATA;
    const target = spiderfy ? current : z;
    if (expanded.size && target < expandedZoom) {
      // Keep the new expansion valid at the current level.
      expandedZoom = target;
    }
    if (!expanded.size) expandedZoom = target;
    else expandedZoom = Math.min(expandedZoom, target);
    pins.forEach((p) => expanded.add(pinKey(p)));
    centerOn(center, target);
    if (spiderfy) showSpider(pins, center, 0);
  }

  zoomIntoPinCluster = function (members) {
    const pins = (members || []).map((m) => m.pin || m).filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon));
    if (pins.length < 2) return originalZoom.apply(this, arguments);
    clearSpider();

    const current = leafletEquivalentZoom();
    const max = leaflet() ? mainLeaflet.getMaxZoom() : 4 + Math.log2(MAP_MAX_ZOOM);
    let center;
    if (leaflet()) {
      center = [
        pins.reduce((s, p) => s + p.lat, 0) / pins.length,
        pins.reduce((s, p) => s + p.lon, 0) / pins.length
      ];
    } else {
      center = pins.reduce((s, p) => {
        const pt = project(p.lat, p.lon);
        return [s[0] + pt[0] / pins.length, s[1] + pt[1] / pins.length];
      }, [0, 0]);
    }

    const nextWhole = Math.floor(current + 0.001) + 1;
    const lastLevel = current >= PIN_CLUSTER_ZOOM || nextWhole >= PIN_CLUSTER_ZOOM;
    if (pins.length <= SMALL) {
      const z = individualZoom(pins, current, max);
      if (z !== null) return expandIndividually(pins, center, z, false);

      // Separate much of a small group where possible, but never zoom excessively far.
      // Spiderfy at the next modest level so even identical locations are selectable.
      const modest = Math.min(max, Math.max(current, Math.min(nextWhole, PIN_CLUSTER_ZOOM)));
      return expandIndividually(pins, center, modest, true);
    }

    if (current >= max - 0.001) return expandIndividually(pins, center, current, true);

    const universe = allClusterable();
    const wanted = new Set(pins.map(pinKey));
    for (let z = nextWhole; z <= Math.min(max, Math.ceil(PIN_CLUSTER_ZOOM)); z++) {
      if (z >= PIN_CLUSTER_ZOOM) {
        if (visuallyOverlaps(pins, z)) {
          // Large groups can uncluster across the map; only show a spider when useful.
          // If the whole remaining group overlaps, make its individual pins selectable.
          const pts = pins.map((p) => projected(p, z));
          const same = pts.every((p) => Math.abs(p.x - pts[0].x) < 28 && Math.abs(p.y - pts[0].y) < 40);
          expanded.clear();
          centerOn(center, z);
          if (same) showSpider(pins, center, 0);
          return;
        }
        expanded.clear();
        centerOn(center, z);
        return;
      }
      const local = groupsAt(pins, z);
      if (local.length < 2) continue;

      // Neighboring pins can reconnect a group at the same zoom. Confirm that the
      // rendered map will not still show all tapped members as one single bubble.
      const candidates = universe.filter((p) => !pinShouldStayUnclustered(p) &&
        !(expandedData === DATA && z >= expandedZoom && expanded.has(pinKey(p))));
      let largest = 0;
      clusterScreenItems(candidates.map((p) => projected(p, z)), pinClusterRadiusPx()).forEach((g) => {
        let count = 0;
        g.items.forEach((it) => { if (wanted.has(pinKey(it.pin))) count++; });
        largest = Math.max(largest, count);
      });
      if (largest >= pins.length) continue;
      centerOn(center, z);
      return;
    }

    // Fallback when already beyond the normal clustering range.
    const z = individualZoom(pins, current, max);
    if (z !== null && pins.length <= SMALL) return expandIndividually(pins, center, z, false);
    return expandIndividually(pins, center, current, true);
  };
})();
