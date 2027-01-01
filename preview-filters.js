/* Preview-only filter redesign. Loaded only by app-preview.html. */
(function () {
  window.__pinMapPreview = true;

  // Only the preview page is read-only. The live app (app.html / index.html) keeps normal pin writes.
  const previewReadOnly = /(?:^|\/)app-preview\.html$/.test(location.pathname);
  const nativeFetch = window.fetch.bind(window);
  const AUTH_WRITE = /\/(unlock|auth\/login|auth\/accept-invite|auth\/forgot-pin|auth\/reset-pin)(\?|$)/;
  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : (input && input.url) || "";
    const method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
    if (previewReadOnly && method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && String(url).includes("pinmap-service") && !AUTH_WRITE.test(url)) {
      return Promise.resolve(new Response(JSON.stringify({ error: "preview_read_only", message: "This preview does not save changes." }), { status: 403, headers: { "Content-Type": "application/json" } }));
    }
    return nativeFetch(input, init);
  };

  function renameStatusText(s) {
    return String(s || "")
      .replaceAll("Verified by you or a driver", "Admin confirmed")
      .replaceAll("Park listing", "Park specs");
  }
  function renameStatusLabels() {
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const next = renameStatusText(node.nodeValue);
        if (next !== node.nodeValue) node.nodeValue = next;
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.matches && node.matches("script, style")) return;
      node.childNodes.forEach(walk);
    };
    walk(document.body);
    document.querySelectorAll("[title],[aria-label]").forEach((n) => {
      ["title", "aria-label"].forEach((attr) => {
        const cur = n.getAttribute(attr);
        if (!cur) return;
        const next = renameStatusText(cur);
        if (next !== cur) n.setAttribute(attr, next);
      });
    });
  }

  const origStatusInfo = statusInfoText;
  statusInfoText = function () { return renameStatusText(origStatusInfo()); };
  statusFilterLabel = function (key) {
    if (key === "new") return newStatusLabel();
    if (key === "confirmed") return statusFitLabels().confirmed;
    if (key === "no verified fit") return statusFitLabels().nofit;
    if (key === "human") return "Admin confirmed";
    if (key === "park_listing") return "Park specs";
    if (key === "ai") return "AI checked";
    const hit = STATUS_FILTERS.find(([v]) => v === key);
    return hit ? (hit[1] || key) : key;
  };
  pinVerifiedByFilterLabel = function (kind) {
    if (kind === "human") return "Admin confirmed";
    if (kind === "ai") return "AI checked";
    if (kind === "park_listing") return "Park specs";
    return "Unverified";
  };
  const origPinVerifiedByLabel = pinVerifiedByLabel;
  pinVerifiedByLabel = function (p) {
    const kind = pinVerifiedBy(p);
    if (kind === "human") return "Admin confirmed";
    if (kind === "park_listing") return "Park specs";
    return origPinVerifiedByLabel(p);
  };

  function coeHookups(p) {
    const h = p && p.hookups;
    if (h && typeof h === "object" && !Array.isArray(h)) return h;
    const s = String(h || "");
    const out = {};
    const has50 = /50\s*-?\s*amp/i.test(s) || /30\/50/i.test(s);
    const has30 = /30\s*-?\s*amp/i.test(s) || /30\/50/i.test(s);
    if (has50) out.electric = "50A";
    else if (has30) out.electric = "30A";
    else if (/15|20\s*-?\s*amp/i.test(s)) out.electric = "15-20A";
    else if (/no hookups listed/i.test(s)) out.electric = "none";
    if (/\bwater\b/i.test(s)) out.water = true;
    else if (/no hookups listed/i.test(s)) out.water = false;
    if (/dump/i.test(s)) out.sewer = "dump_station";
    else if (/sewer/i.test(s)) out.sewer = "at_site";
    else if (/no hookups listed/i.test(s)) out.sewer = "none";
    return out;
  }
  function hookObj(p) { return isCoePark(p) ? coeHookups(p) : hookupsOf(p); }
  const CORPS_KEY = "corps_of_engineers";
  const CORPS_LABEL = "Corps of Engineers park";
  const corpsWasAll = categoryIsAll();
  const origVisibleLocationTypes = visibleLocationTypes;
  visibleLocationTypes = function () {
    const list = origVisibleLocationTypes().slice();
    const after = list.findIndex(([key]) => key === "public_campground");
    list.splice(after < 0 ? list.length : after + 1, 0, [CORPS_KEY, CORPS_LABEL]);
    return list;
  };
  if (corpsWasAll || !DATA) {
    if (!filters.colors.includes(CORPS_KEY)) filters.colors.push(CORPS_KEY);
  }
  CATEGORY_FILTERS.push({ color: CORPS_KEY, label: CORPS_LABEL });

  const origSyncFamCamp = syncFamCampFilterAccess;
  syncFamCampFilterAccess = function () {
    const wasAll = categoryIsAll();
    const result = origSyncFamCamp.apply(this, arguments);
    if (wasAll) {
      filters.colors = visibleCategoryKeys().slice();
      syncCategoryUi();
    }
    return result;
  };

  let previewCorpsLoading = null;
  function ensurePreviewCorps() {
    if (typeof saveCoeLayerChoice === "function" && typeof runCoeRefresh === "function") {
      saveCoeLayerChoice(true);
      coeOn = true;
      syncCoeUi();
      if (typeof coeFreshLoaded !== "undefined" && COE && coeFreshLoaded) return Promise.resolve(COE);
      return runCoeRefresh().then(() => COE);
    }
    if (COE) {
      if (!coeOn) { coeOn = true; syncCoeUi(); }
      return Promise.resolve(COE);
    }
    if (previewCorpsLoading) return previewCorpsLoading;
    previewCorpsLoading = (async () => {
      try {
        await loadCoeParks();
        coeOn = true;
        syncCoeUi();
        if (DATA) render();
      } catch (e) {
        if (authFailed(e)) {
          lockNow(typeof sessionRevokedMessage === "function" ? sessionRevokedMessage(e) : "Please enter the PIN again.");
        } else {
          setMsg(e.status === 0 ? "Can't reach the service." : "Could not load COE parks (" + (e.status || "error") + ").", "err");
        }
      } finally {
        previewCorpsLoading = null;
      }
      return COE;
    })();
    return previewCorpsLoading;
  }
  // The separate layer toggle is removed in preview; Corps parks now follow Location Type.
  toggleCoeLayer = function () { return ensurePreviewCorps(); };

  function removeSeparateCorpsToggles() {
    document.querySelectorAll('#mapLayersList [data-legend="coe"], #mapLayersListPhone [data-legend="coe"]').forEach((row) => row.remove());
    const old = $("showCoe");
    if (old) {
      old.hidden = true;
      old.classList.add("hidden");
      old.disabled = true;
      old.setAttribute("aria-hidden", "true");
    }
  }
  const origFillMapLayersList = fillMapLayersList;
  fillMapLayersList = function () {
    const result = origFillMapLayersList.apply(this, arguments);
    removeSeparateCorpsToggles();
    return result;
  };

  function ensureCorpsLegendRow() {
    const ml = $("mapLegend");
    if (!ml) return;
    let row = ml.querySelector('[data-legend="' + CORPS_KEY + '"]');
    if (!row) {
      row = mapFilterCheckRow({
        key: CORPS_KEY,
        value: CORPS_KEY,
        label: CORPS_LABEL,
        count: coeOn ? coeParks().length : 0,
        on: locationSelected(CORPS_KEY),
        icon: legendGlyphIcon("coe", "#0f766e"),
        onChange: (on) => {
          toggleCategory(CORPS_KEY, on);
          if (on && (!COE || !coeOn)) ensurePreviewCorps();
        }
      });
      const publicRow = ml.querySelector('[data-legend="public_campground"]');
      const commercial = ml.querySelector('[data-legend="commercial_rv_park"]');
      if (publicRow) publicRow.after(row);
      else if (commercial) commercial.after(row);
      else ml.prepend(row);
    }
    const oldIcon = row.querySelector(".lg-glyph-wrap");
    if (!oldIcon || !oldIcon.querySelector('[data-glyph="coe"]')) {
      const icon = legendGlyphIcon("coe", "#0f766e");
      if (oldIcon) oldIcon.replaceWith(icon);
      else row.querySelector(".lg-label").before(icon);
    }
    row.title = "USACE / COE campgrounds, marked with teal castle pins. These parks follow the same filters as every other pin.";
  }

  const origFillLegend = fillLegend;
  fillLegend = function () {
    const result = origFillLegend.apply(this, arguments);
    ensureCorpsLegendRow();
    removeSeparateCorpsToggles();
    return result;
  };

  function locationOf(p) {
    if (isCoePark(p)) return CORPS_KEY;
    return pinLocationType(p);
  }
  function locationOk(p) {
    if (categoryIsNone()) return false;
    if (categoryIsAll()) return true;
    return filters.colors.includes(locationOf(p));
  }
  function siteTypesOf(p) {
    if (isCoePark(p)) return ["rv_park"];
    return pinSiteTypes(p);
  }
  function siteOk(p) {
    if (!filters.siteTypes.length) return true;
    return siteTypesOf(p).some((k) => filters.siteTypes.includes(k));
  }
  function statusOk(p) {
    if (isStayAwayPin(p)) return statusIsOn("stay_away");
    if (statusIsNone()) return false;
    if (statusIsAll()) return true;
    if (isCoePark(p)) {
      return filters.statuses.some((st) => st === "unverified" || (st === "new" && pinHasNew(p)));
    }
    return filters.statuses.some((st) => st !== "stay_away" && statusMatches(p, st));
  }
  function sourceOk(p) {
    if (sourceIsNone()) return true;
    if (sourceIsAll()) return true;
    return pinSourceLeafKeys(p).some((key) => filters.sources.includes(key));
  }
  function searchOk(p) {
    if (!filters.q) return true;
    if (isCoePark(p)) return coeSearchMatch(p);
    if (isStayAwayPin(p)) return stayAwaySearchMatch(p);
    if (typeof isPersonalPin === "function" && isPersonalPin(p)) {
      if (pinExactSearchMatch(p, filters.q)) return true;
      if (pinSearchExactIdOnly(filters.q)) return false;
      const hay = [typeof pinRecordCode === "function" ? pinRecordCode(p) : "", p.code, p.id, p.place, p.name, p.person, p.region, p.notes, p.personal_label, "personal"].join(" ").toLowerCase();
      return searchHayIncludes(hay, filters.q);
    }
    return pinQueryMatches(p, filters.q);
  }

  let skip = null;
  function skipped(group) { return !!(skip && skip.has(group)); }

  function matchesShared(p) {
    if (!p) return false;
    if (!skipped("location") && !locationOk(p)) return false;
    if (!skipped("source") && !sourceOk(p)) return false;
    const h = hookObj(p);
    if (!skipped("electric") && filters.hookElectric.length) {
      if (!filters.hookElectric.includes(hookElectricValue(h))) return false;
    }
    if (!skipped("water") && filters.hookWater.length) {
      if (!filters.hookWater.includes(hookWaterValue(h))) return false;
    }
    if (!skipped("sewer") && filters.hookSewer.length) {
      if (!filters.hookSewer.includes(hookSewerValue(h))) return false;
    }
    if (!skipped("bestGuess") && filters.bestGuess === false && p.map_placement === "best guess") return false;
    if (!skipped("site") && !siteOk(p)) return false;
    if (!skipped("status") && !statusOk(p)) return false;
    const vids = pinVideos(p);
    if (!skipped("videos") && filters.videos && !vids.length) return false;
    if (!skipped("unwatched") && filters.unwatched && !vids.some((v) => !isWatched(v))) return false;
    if (filters.openCallFlags && typeof callFlagsAdmin === "function" && callFlagsAdmin() && !pinHasOpenCallFlags(p)) return false;
    if (!searchOk(p)) return false;
    return true;
  }

  pinMatches = function (p) {
    if (!pinVisibleToViewer(p)) return false;
    return matchesShared(p);
  };

  function coeExtra(p) {
    if (coeFilters.openOnly && p.status !== "open") return false;
    if (coeFilters.pullThrough && !(p.pull_through_count > 0)) return false;
    if (coeFilters.padFt) {
      const n = coePadCount(p, coeFilters.padFt);
      if (!(n > 0) && !(p.max_site_length_ft != null && p.max_site_length_ft >= coeFilters.padFt)) return false;
    }
    return true;
  }
  coeMatches = function (p) {
    if (!coeOn || !p || !hasLatLon(p)) return false;
    if (!coeExtra(p)) return false;
    return matchesShared(p);
  };
  stayAwayBaseMatches = function (p) { return !!p && matchesShared(p); };
  stayAwayMatches = function (p) {
    if (!stayAwayBaseMatches(p)) return false;
    if (filters.q) return true;
    return statusIsOn("stay_away");
  };

  function universe() {
    const pins = allPins().slice();
    if (coeOn && typeof coeParks === "function") coeParks().forEach((p) => pins.push(p));
    stayAwayPins().forEach((p) => pins.push(p));
    return pins;
  }
  function passesExcept(p, group) {
    const prev = skip;
    skip = new Set([group]);
    try {
      if (isCoePark(p)) return !!(coeOn && hasLatLon(p) && coeExtra(p) && matchesShared(p));
      if (isStayAwayPin(p)) return matchesShared(p);
      if (!pinVisibleToViewer(p)) return false;
      return matchesShared(p);
    } finally { skip = prev; }
  }
  function matchingShown() {
    const pins = allPins().filter(pinMatches);
    const coe = coeOn ? visibleCoeParks() : [];
    const stays = stayAwayPins().filter((p) => stayAwayMatches(p) && stayAwayShownOnMap(p));
    const drafts = draftPins().filter(draftMatches);
    return { total: pins.length + coe.length + stays.length + drafts.length };
  }

  function locationSelected(key) { return !categoryIsAll() && filters.colors.includes(key); }
  function statusSelected(key) { return !statusIsAll() && filters.statuses.includes(key); }

  toggleCategory = function (color, on) {
    if (categoryIsAll()) {
      if (on) setCategoryColors([color]);
      else syncCategoryUi();
      return;
    }
    const next = filters.colors.filter((c) => c !== color);
    if (on && !next.includes(color)) next.push(color);
    const visible = next.filter((c) => visibleCategoryKeys().includes(c) || c === "military_famcamp");
    setCategoryColors(visible.length ? next : visibleCategoryKeys());
  };
  toggleStatus = function (key, on) {
    if (statusIsAll()) {
      if (on) setStatuses([key]);
      else syncStatusUi();
      return;
    }
    const next = filters.statuses.filter((c) => c !== key);
    if (on && !next.includes(key)) next.push(key);
    setStatuses(next.length ? next : STATUS_KEYS);
  };
  toggleSource = function (name, on) {
    const targets = String(name).includes("::") ? [name] : sourceChildren(name).map((child) => child.key);
    if (sourceIsAll()) {
      if (on && targets.length) setSources(targets);
      else syncSourceUi();
      return;
    }
    const current = (filters.sources || []).slice();
    const drop = new Set(targets);
    let next = current.filter((key) => !drop.has(key));
    if (on) targets.forEach((key) => { if (!next.includes(key)) next.push(key); });
    setSources(next.length ? next : null);
  };

  scheduleFilterCheckboxRender = function () { render(); };

  const origSetCategoryColorsForCorps = setCategoryColors;
  setCategoryColors = function () {
    const result = origSetCategoryColorsForCorps.apply(this, arguments);
    if (typeof saveCoeLayerChoice === "function" && categoryIsAll() && !savedCoeLayerOn()) {
      ensurePreviewCorps();
    }
    return result;
  };

  function setCheckedVisual() {
    document.querySelectorAll("#mapLegend .map-filter-opt").forEach((row) => {
      const key = row.dataset.legend;
      const cb = row.querySelector("input");
      if (!cb || !key || key === "draft" || key === "bestGuess") return;
      cb.value = key;
      cb.checked = locationSelected(key);
    });
    document.querySelectorAll("#catOptions input[type=checkbox]").forEach((cb) => {
      if (cb.value) cb.checked = locationSelected(cb.value);
    });
    document.querySelectorAll("#mapStatusFilters input[type=checkbox], #statusOptions input[type=checkbox]").forEach((cb) => {
      cb.checked = statusSelected(cb.value);
    });
    document.querySelectorAll("#srcOptions .src-tree").forEach((tree) => {
      const parent = tree.dataset.source;
      const cb = tree.querySelector(".src-parent input[type=checkbox]");
      const state = sourceIsAll() ? "unchecked" : sourceParentState(parent);
      if (cb) {
        cb.checked = state === "checked";
        cb.indeterminate = state === "mixed";
      }
      tree.querySelectorAll(".src-child input[type=checkbox]").forEach((child) => {
        child.checked = !sourceIsAll() && sourceLeafSelected(child.value);
      });
    });
  }

  function paintCounts() {
    const loc = new Map(), site = new Map(), status = new Map(), source = new Map();
    const elec = new Map(), water = new Map(), sewer = new Map();
    const bump = (map, key) => { if (key == null || key === "") return; map.set(key, (map.get(key) || 0) + 1); };
    universe().forEach((p) => {
      if (passesExcept(p, "location")) bump(loc, locationOf(p));
      if (passesExcept(p, "site")) siteTypesOf(p).forEach((k) => bump(site, k));
      if (passesExcept(p, "status")) {
        if (isStayAwayPin(p)) bump(status, "stay_away");
        else STATUS_KEYS.forEach((st) => {
          if (st === "stay_away") return;
          if (isCoePark(p)) {
            if (st === "unverified" || (st === "new" && pinHasNew(p))) bump(status, st);
          } else if (st === "unverified" ? pinIsUnverified(p) : statusMatches(p, st)) bump(status, st);
        });
      }
      if (passesExcept(p, "source")) {
        pinSourceNames(p).forEach((name) => {
          bump(source, name);
          bump(source, sourceLeafKey(name, pinSourceSubtype(p, name)));
        });
      }
      const h = hookObj(p);
      if (passesExcept(p, "electric")) bump(elec, hookElectricValue(h));
      if (passesExcept(p, "water")) bump(water, hookWaterValue(h));
      if (passesExcept(p, "sewer")) bump(sewer, hookSewerValue(h));
    });

    document.querySelectorAll("#mapLegend .map-filter-opt").forEach((row) => {
      const key = row.dataset.legend;
      const c = row.querySelector(".lg-count");
      if (c && key && key !== "draft") c.textContent = "(" + (loc.get(key) || 0) + ")";
    });
    document.querySelectorAll("#mapStatusFilters .map-filter-opt, #statusOptions .catdd-opt").forEach((row) => {
      const cb = row.querySelector("input");
      const c = row.querySelector(".lg-count, .catdd-count");
      if (cb && c) {
        const n = status.get(cb.value) || 0;
        c.textContent = "(" + n + ")";
        row.hidden = n === 0;
      }
    });
    const statusBox = $("mapStatusFilters");
    if (statusBox) {
      let empty = $("previewStatusEmpty");
      if (!empty) {
        empty = el("p", { id: "previewStatusEmpty", class: "small muted", text: "No statuses match the current filters." });
        statusBox.after(empty);
      }
      empty.hidden = [...statusBox.querySelectorAll(".map-filter-opt")].some((row) => !row.hidden);
    }
    document.querySelectorAll("#srcOptions .src-tree").forEach((tree) => {
      const parent = tree.dataset.source || "";
      const pc = tree.querySelector(".src-parent .catdd-count");
      if (pc) pc.textContent = "(" + (source.get(parent) || 0) + ")";
      tree.querySelectorAll(".src-child").forEach((row) => {
        const cb = row.querySelector("input");
        const c = row.querySelector(".catdd-count");
        if (cb && c) c.textContent = "(" + (source.get(cb.value) || 0) + ")";
      });
    });
    applySourceChannelFilter();
    if ($("siteTypeAll")) $("siteTypeAll").textContent = "All";
    siteTypeBoxes().forEach((cb) => {
      const label = cb.nextElementSibling;
      if (label) label.textContent = siteTypeLabel(cb.value) + " (" + (site.get(cb.value) || 0) + ")";
    });
    const paintHook = (boxId, map) => {
      hookBoxes(boxId).forEach((cb) => {
        const label = cb.nextElementSibling;
        if (!label) return;
        const base = label.textContent.replace(/\s*\(\d+\)\s*$/, "");
        label.textContent = base + " (" + (map.get(cb.value) || 0) + ")";
      });
    };
    paintHook("hookElectricBox", elec);
    paintHook("hookWaterBox", water);
    paintHook("hookSewerBox", sewer);

    const resultAfter = (patch) => {
      const prev = { videos: filters.videos, unwatched: filters.unwatched, bestGuess: filters.bestGuess };
      Object.assign(filters, patch);
      const n = matchingShown().total;
      Object.assign(filters, prev);
      return n;
    };
    const videosBtn = $("onlyVideos");
    const unwatchedBtn = $("onlyUnwatched");
    if (videosBtn) {
      let c = videosBtn.querySelector(".more-count");
      if (!c) { c = el("span", { class: "more-count" }); videosBtn.append(c); }
      c.textContent = "(" + resultAfter({ videos: !filters.videos }) + ")";
    }
    if (unwatchedBtn) {
      let c = unwatchedBtn.querySelector(".more-count");
      if (!c) { c = el("span", { class: "more-count" }); unwatchedBtn.append(c); }
      c.textContent = "(" + resultAfter({ unwatched: !filters.unwatched }) + ")";
    }
    if ($("approxLocationsCount")) $("approxLocationsCount").textContent = "(" + resultAfter({ bestGuess: filters.bestGuess === false }) + ")";
  }

  function mark(btn, on) { if (btn) btn.setAttribute("aria-pressed", String(!!on)); }
  function groupAllState() {
    mark($("locAllBtn"), categoryIsAll());
    mark($("statusAllBtn"), statusIsAll());
    mark($("srcAll"), sourceIsAll());
    mark($("siteTypeAll"), !filters.siteTypes.length || filters.siteTypes.length === SITE_TYPE_KEYS.length);
    mark($("hookElectricAll"), !filters.hookElectric.length);
    mark($("hookWaterAll"), !filters.hookWater.length);
    mark($("hookSewerAll"), !filters.hookSewer.length);
    mark($("moreAllBtn"), !filters.videos && !filters.unwatched && filters.bestGuess !== false);
  }

  function ensureUi() {
    if (!$("filtersPanel") || $("filtersPanel").dataset.previewReady === "1") return;
    $("filtersPanel").dataset.previewReady = "1";
    if (previewReadOnly) document.body.append(el("div", { id: "previewBanner", text: "Preview — filter redesign. Not the live app." }));

    const locTitle = $("catTitle");
    if (locTitle && !$("locAllBtn")) {
      const b = el("button", { type: "button", class: "group-all-btn", id: "locAllBtn", text: "All" });
      b.addEventListener("click", (e) => { e.preventDefault(); setCategoryColors(visibleCategoryKeys()); render(); });
      locTitle.after(b);
    }
    if (!$("statusAllBtn")) {
      const b = el("button", { type: "button", class: "group-all-btn", id: "statusAllBtn", text: "All" });
      b.addEventListener("click", (e) => { e.preventDefault(); setStatuses(STATUS_KEYS); render(); });
      const body = document.querySelector('[data-filter-section="status"] .pin-sec-body');
      if (body) body.prepend(b);
    }
    if ($("legendAllBtn")) $("legendAllBtn").hidden = true;
    if ($("legendNoneBtn")) $("legendNoneBtn").hidden = true;
    if ($("srcClear")) $("srcClear").hidden = true;
    const corpsFilters = $("coeFilters");
    if (corpsFilters && $("mapLegend")) {
      const group = el("div", { id: "previewCorpsFilters" });
      group.append(el("div", { class: "preview-corps-filter-title", text: "Corps of Engineers park options" }), corpsFilters);
      $("mapLegend").after(group);
    }

    const more = el("div", { class: "pin-sec", id: "moreFiltersSection" });
    more.dataset.filterSection = "more";
    const head = el("button", { type: "button", class: "pin-sec-h", id: "moreFiltersTitle" });
    head.setAttribute("aria-expanded", "true");
    head.append(el("span", { class: "pin-sec-chevron", text: "▾" }), el("span", { class: "pin-sec-label", text: "More filters" }));
    const body = el("div", { class: "pin-sec-body", id: "moreFiltersBody" });
    const all = el("button", { type: "button", class: "group-all-btn", id: "moreAllBtn", text: "All" });
    all.addEventListener("click", () => {
      filters.videos = false;
      filters.unwatched = false;
      filters.bestGuess = true;
      syncToggle("onlyVideos", "videos");
      syncToggle("onlyUnwatched", "unwatched");
      syncApproxToggle();
      render();
    });
    body.append(all);
    more.append(head, body);
    const channels = document.querySelector('[data-filter-section="channels"]');
    if (channels) channels.before(more);

    const approx = document.querySelector('[data-filter-section="approx"]');
    if (approx) {
      const label = approx.querySelector(".pin-sec-label");
      if (label) label.textContent = "Best-guess placements";
      const sw = approx.querySelector(".approx-switch");
      if (sw) sw.childNodes.forEach((n) => {
        if (n.nodeType === 3 && /approximate/i.test(n.textContent)) n.textContent = " Best-guess placements ";
      });
      body.append(approx);
    }
    [["onlyVideos", "Has videos"], ["onlyUnwatched", "Unwatched only"]].forEach(([id, name]) => {
      const b = $(id);
      if (!b) return;
      const row = el("div", { class: "more-switch-row" });
      const state = el("span", { class: "more-switch-state" });
      state.dataset.for = id;
      row.append(el("span", { class: "more-switch-name", text: name }), b, state);
      body.append(row);
    });
    head.addEventListener("click", () => {
      const open = head.getAttribute("aria-expanded") === "true";
      head.setAttribute("aria-expanded", String(!open));
      more.classList.toggle("collapsed", open);
    });

    const chip = el("div", { id: "filterSummaryChip", hidden: true });
    chip.setAttribute("role", "status");
    chip.append(el("button", { type: "button", id: "filterSummaryText" }), el("button", { type: "button", id: "filterSummaryClear", text: "Clear" }));
    document.body.append(chip);
    $("filterSummaryText").addEventListener("click", () => {
      setPinsDrawer(true);
      $("filtersPanel").scrollIntoView({ block: "start" });
    });
    $("filterSummaryClear").addEventListener("click", (e) => { e.stopPropagation(); resetUnifiedFilters(); });
  }

  function syncSwitchStates() {
    document.querySelectorAll(".more-switch-state").forEach((s) => {
      const on = s.dataset.for === "onlyVideos" ? !!filters.videos : !!filters.unwatched;
      s.textContent = on ? "On" : "Off";
    });
    const approx = $("approxLocationsToggle");
    if (approx && approx.parentElement) {
      let s = approx.parentElement.querySelector(".more-switch-state");
      if (!s) { s = el("span", { class: "more-switch-state" }); approx.parentElement.append(s); }
      s.textContent = filters.bestGuess === false ? "Off" : "On";
    }
  }

  function startupStillApplied() {
    const startStatus = settings.startStatus || "";
    const wantStatuses = startStatus === "confirmed" ? ["human", "ai", "park_listing"] : (startStatus ? [startStatus] : STATUS_KEYS.slice());
    const sameStatuses = wantStatuses.length === filters.statuses.length && wantStatuses.every((k) => filters.statuses.includes(k));
    const wantSites = settings.startSiteTypes || [];
    const sameSites = wantSites.length === filters.siteTypes.length && wantSites.every((k) => filters.siteTypes.includes(k));
    const configured = !!(startStatus || wantSites.length || settings.startVideos || settings.startUnwatched);
    return configured && sameStatuses && sameSites && !!filters.videos === !!settings.startVideos && !!filters.unwatched === !!settings.startUnwatched;
  }

  function activeParts() {
    const parts = [];
    if (!categoryIsAll()) filters.colors.filter((k) => visibleCategoryKeys().includes(k)).forEach((k) => parts.push(categoryLabel(k)));
    if (filters.siteTypes.length && filters.siteTypes.length < SITE_TYPE_KEYS.length) filters.siteTypes.forEach((k) => parts.push(siteTypeLabel(k)));
    if (filters.hookElectric.length) filters.hookElectric.forEach((k) => parts.push("Electric " + (k === "none" ? "None" : k)));
    if (filters.hookWater.length) filters.hookWater.forEach((k) => parts.push(k === "yes" ? "Water" : "No water"));
    if (filters.hookSewer.length) filters.hookSewer.forEach((k) => parts.push(k === "at_site" ? "Sewer at site" : k === "dump_station" ? "Dump station" : "No sewer"));
    if (!statusIsAll()) filters.statuses.forEach((k) => parts.push(statusFilterLabel(k)));
    if (!sourceIsAll() && Array.isArray(filters.sources) && filters.sources.length) {
      const parents = [];
      filters.sources.forEach((key) => {
        const parent = parseSourceLeaf(key).parent;
        if (parent && !parents.includes(parent)) parents.push(parent);
      });
      parents.forEach((parent) => {
        if (sourceParentState(parent) === "checked") parts.push(parent);
        else filters.sources.filter((key) => parseSourceLeaf(key).parent === parent).forEach((key) => parts.push(sourceLeafLabel(key)));
      });
    }
    if (filters.videos) parts.push("Has videos");
    if (filters.unwatched) parts.push("Unwatched only");
    if (filters.bestGuess === false) parts.push("Best-guess placements off");
    if (filters.q) parts.push("Search: " + filters.q);
    return parts;
  }

  function placeChip() {
    const chip = $("filterSummaryChip");
    const search = document.querySelector(".map-float-search");
    const dropdown = $("mapSearchPlaces");
    if (search) {
      search.classList.remove("preview-search-with-filter");
      search.style.removeProperty("width");
      search.style.removeProperty("left");
      search.style.removeProperty("right");
      search.style.removeProperty("transform");
    }
    if (dropdown) {
      ["left", "right", "width"].forEach((k) => dropdown.style.removeProperty(k));
    }
    if (!chip || chip.hidden || !search) return;

    const sr = search.getBoundingClientRect();
    const map = $("mapWrap");
    const text = $("filterSummaryText");
    chip.classList.add("preview-search-filter");
    chip.style.right = "auto";
    chip.style.maxWidth = "none";

    if (!sr.width || !map) return;
    const natural = chip.getBoundingClientRect().width;
    const gap = 6;
    // Keep enough room to type in search while retaining the full existing controls.
    const minimumSearch = innerWidth < 768 ? Math.min(96, sr.width * 0.3) : Math.max(160, sr.width * 0.4);
    const available = Math.max(0, sr.width - gap - minimumSearch);
    const chipWidth = Math.min(natural, available);
    const searchWidth = Math.max(0, sr.width - chipWidth - gap);

    chip.style.maxWidth = chipWidth + "px";
    search.classList.add("preview-search-with-filter");
    const mapRect = map.getBoundingClientRect();
    search.style.setProperty("left", (sr.left - mapRect.left - map.clientLeft) + "px", "important");
    search.style.setProperty("right", "auto", "important");
    search.style.setProperty("transform", "none", "important");
    search.style.setProperty("width", searchWidth + "px", "important");

    chip.style.left = (sr.right - chip.getBoundingClientRect().width) + "px";
    chip.style.top = Math.round(sr.top + (sr.height - chip.getBoundingClientRect().height) / 2) + "px";

    // The results list retains the original full search-row width.
    if (dropdown) {
      dropdown.style.left = "0px";
      dropdown.style.right = "auto";
      dropdown.style.width = sr.width + "px";
    }
    if (text) text.title = text.textContent;
  }

  function updateChip() {
    const chip = $("filterSummaryChip");
    if (!chip || !DATA) return;
    const parts = activeParts();
    if (!parts.length) { chip.hidden = true; placeChip(); return; }
    chip.hidden = false;
    const total = matchingShown().total;
    const shown = parts.slice(0, innerWidth < 768 ? 2 : 4);
    const extra = parts.length - shown.length;
    const prefix = startupStillApplied() ? "Startup filters: " : "";
    const label = el("span", { class: "preview-filter-label", text: prefix + shown.join(" · ") + (extra > 0 ? " · +" + extra + " more" : "") });
    const count = el("span", { class: "preview-filter-count", text: " · " + total + (total === 1 ? " pin" : " pins") });
    $("filterSummaryText").replaceChildren(label, count);
    placeChip();
  }

  window.refreshCorpsFilterUi = function () {
    if (!DATA) return;
    try { ensureUi(); removeSeparateCorpsToggles(); ensureCorpsLegendRow(); setCheckedVisual(); paintCounts(); groupAllState(); updateChip(); } catch (_) {}
  };

  visiblePinCount = function () {
    if (!DATA) return 0;
    return matchingShown().total;
  };
  const origRender = render;
  render = function () {
    origRender.apply(this, arguments);
    if (!DATA) return;
    ensureUi();
    renameStatusLabels();
    const refreshPreview = () => {
      removeSeparateCorpsToggles();
      ensureCorpsLegendRow();
      const corpsGroup = $("previewCorpsFilters");
      if (corpsGroup) corpsGroup.hidden = !(locationSelected(CORPS_KEY) || coeFilters.openOnly || coeFilters.pullThrough || coeFilters.padFt);
      setCheckedVisual();
      paintCounts();
      groupAllState();
      syncSwitchStates();
      updateChip();
    };
    refreshPreview();
    requestAnimationFrame(refreshPreview);
    setTimeout(refreshPreview, 0);
    const n = matchingShown().total;
    if ($("pinsDrawerTitle")) $("pinsDrawerTitle").textContent = "Pins (" + n + ")";
  };

  if ($("coeFilters")) {
    $("coeFilters").addEventListener("click", (e) => {
      if (e.target.closest("button") && DATA) setTimeout(() => render(), 0);
    });
  }
  const origResetPreviewFilters = resetUnifiedFilters;
  resetUnifiedFilters = function () {
    coeFilters.openOnly = false;
    coeFilters.pullThrough = false;
    coeFilters.padFt = 0;
    syncCoeUi();
    const result = origResetPreviewFilters.apply(this, arguments);
    if (DATA && (!COE || !coeOn) && (!coeLoading || typeof runCoeRefresh === "function")) ensurePreviewCorps();
    return result;
  };
  removeSeparateCorpsToggles();

  const style = document.createElement("style");
  style.textContent = "#previewBanner{position:fixed;z-index:70;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top) + 4px);background:#7c2d12;color:#fff;font:700 12px/1.2 system-ui,sans-serif;padding:4px 10px;border-radius:999px;pointer-events:none}"
    + "#filterSummaryChip{position:fixed;z-index:46;display:flex;align-items:center;gap:8px;padding:6px 8px 6px 12px;border-radius:999px;background:var(--card,#fff);color:var(--ink,#10203a);border:1px solid var(--line,#c5d0de);box-shadow:0 2px 10px rgba(0,0,0,.18);font-weight:800}"
    + "#filterSummaryChip[hidden]{display:none}"
    + "#filterSummaryText{border:0;background:transparent;color:inherit;font:inherit;text-align:left;min-height:36px}"
    + "#filterSummaryClear{border:0;border-radius:999px;background:var(--act,#0b3d91);color:var(--act-ink,#fff);font:inherit;min-height:36px;padding:0 12px}"
    + ".group-all-btn{min-height:36px;margin:4px 0 6px;padding:0 12px;border-radius:999px;border:1px solid var(--line,#c5d0de);background:var(--card2,#eef2f7);color:var(--ink,#10203a);font-weight:800}"
    + ".group-all-btn[aria-pressed=true]{background:var(--act,#0b3d91);color:var(--act-ink,#fff)}"
    + ".more-switch-row{display:flex;align-items:center;gap:8px;min-height:44px}"
    + ".more-switch-name,.more-switch-state{font-weight:800}"
    + "#moreFiltersBody .pin-sec{margin-top:6px}";
  style.textContent += "#showCoe,#mapLayersList [data-legend='coe'],#mapLayersListPhone [data-legend='coe'],#mapStatusFilters [hidden],#statusOptions [hidden],#previewCorpsFilters[hidden],#previewStatusEmpty[hidden]{display:none!important}"
    + "#previewCorpsFilters{margin:8px 0 12px}#previewCorpsFilters .preview-corps-filter-title{font-weight:800;font-size:.9rem;color:var(--ink)}"
    + "#previewCorpsFilters #coeFilters{margin-top:4px}#previewStatusEmpty{margin:6px 0}";
  style.textContent += "#moreFiltersBody #onlyVideos span:not(.more-count),#moreFiltersBody #onlyUnwatched span:not(.more-count){position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}";
  style.textContent +=
    "#filterSummaryChip.preview-search-filter{box-sizing:border-box;flex-wrap:nowrap;white-space:nowrap;min-width:0;z-index:48;}" +
    "#filterSummaryChip.preview-search-filter #filterSummaryText{display:flex;align-items:center;flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-align:left;}" +
    "#filterSummaryChip .preview-filter-label{display:block;flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}" +
    "#filterSummaryChip .preview-filter-count{flex:0 0 auto;white-space:pre;}" +
    "#filterSummaryChip.preview-search-filter #filterSummaryClear{flex:0 0 auto;white-space:nowrap;}" +
    "@media(max-width:767px){.map-float-search.preview-search-with-filter input{padding-left:32px;padding-right:8px;}.map-float-search.preview-search-with-filter svg{left:9px;width:18px;}#filterSummaryChip.preview-search-filter{gap:4px;padding-left:8px;padding-right:4px;}#filterSummaryChip.preview-search-filter #filterSummaryText{padding-left:0;padding-right:0;}#filterSummaryChip.preview-search-filter #filterSummaryClear{padding-left:8px;padding-right:8px;}}" ;
  document.head.append(style);
  window.addEventListener("resize", placeChip);
  window.addEventListener("orientationchange", placeChip);
  document.addEventListener("transitionend", (e) => {
    if (e.target === $("pinsDrawer")) placeChip();
  });
  const chipDrawer = $("pinsDrawer");
  if (chipDrawer) new MutationObserver(() => requestAnimationFrame(placeChip)).observe(chipDrawer, { attributes: true, attributeFilter: ["data-open"] });
  const chipLayers = $("mapLayersPanel");
  if (chipLayers) new MutationObserver(() => requestAnimationFrame(placeChip)).observe(chipLayers, { attributes: true, attributeFilter: ["class", "hidden"] });
})();
