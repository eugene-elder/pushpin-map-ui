/* Admin Held for review. Reads held items and saves decisions through the worker API. */
(function () {
  const TYPES = ["new park", "misplaced pin", "field edit", "Corps move", "route", "video", "re-verification"];
  let heldData = null;
  let heldLoading = null;
  let heldLoadTried = false;
  let heldFilter = "";
  let heldActiveView = "held"; // "held" | "admin_confirmed"
  let heldIndex = 0;
  let heldLayer = null;
  let heldFix = null;
  let immediate = false;
  let savingDecision = false;

  function admin() { return typeof isAdmin === "function" && isAdmin(); }
  function hasProposal(item) {
    if (!item || !item.proposed) return false;
    if (typeof item.proposed === "string") return !!item.proposed.trim();
    return !!(item.proposed.text || (item.proposed.lat != null && item.proposed.lon != null));
  }
  function allItems() {
    return ((heldData && heldData.items) || []).filter((item) => hasProposal(item) || !!(item && item.type === "re-verification" && item.reverification));
  }
  function isUndecided(item) {
    const d = item && item.decision_record;
    return !d || d.decision === "later" || d.status === "pending";
  }
  function undecidedCount() {
    if (heldData && Number.isFinite(Number(heldData.undecided_count))) return Number(heldData.undecided_count);
    return allItems().filter(isUndecided).length;
  }
  function visibleItems() {
    return allItems().filter((item) => !heldFilter || item.type === heldFilter);
  }

  function statusLabel(dec) {
    if (!dec) return "";
    if (dec.status === "applied") return "Published";
    if (dec.status === "queued_review") return "Queued for review";
    if (dec.status === "failed") return "Failed";
    if (dec.status === "pending") return "Held for later";
    return dec.status || "";
  }

  function arrangeMenu() {
    const panel = $("appMenuPanel");
    if (!panel || panel.dataset.heldArranged) return;
    panel.dataset.heldArranged = "1";
    const order = ["menuHelpAbout", "menuAddPersonalPin", "menuVisitedMap", "menuMyBadges", "menuSettings", "reload", "lock"];
    order.forEach((id) => { const n = $(id); if (n) panel.append(n); });
    const divider = document.createElement("hr");
    divider.id = "menuAdminDivider";
    divider.hidden = true;
    panel.append(divider);
    const block = document.createElement("div");
    block.id = "menuAdminBlock";
    block.className = "menu-admin-block";
    block.hidden = true;
    panel.append(block);
    const adminItem = $("menuAdminInvites");
    if (adminItem) block.append(adminItem);
    // Held for Review is now a single entry inside the expandable Admin menu (SSB-265).

    const adminGroup = $("setAdminGroup");
    const edit = $("setEditModeGroup");
    const preview = $("setCabPreviewGroup");
    const drafts = document.querySelector('label[for="setShowDrafts"]');
    const draftsRow = drafts && drafts.closest(".set-row");
    const warn = $("setWarnGroup");
    const startup = document.querySelector("#setStartStatus") && document.querySelector("#setStartStatus").closest(".set-group");
    if (edit) block.append(edit);
    if (preview) block.append(preview);
    if (draftsRow) block.append(draftsRow);
    if (warn) block.append(warn);
    if (startup) block.append(startup);
    if (adminGroup) adminGroup.remove();

    // Screen Preview's information explains the whole group, so place it after that heading.
    const previewInfo = preview && preview.querySelector(".info-i");
    const previewHead = preview && preview.querySelector(":scope > h3");
    if (previewInfo && previewHead) {
      const old = previewInfo.parentElement;
      const head = document.createElement("div");
      head.className = "set-name menu-info-heading";
      previewHead.replaceWith(head);
      head.append(previewHead, previewInfo);
      if (old && !old.children.length) old.remove();
    }

    ["setEditMode", "setShowDrafts"].forEach(id => {
      const input = $(id);
      const label = document.querySelector('label[for="' + id + '"]');
      if (!input || !label) return;
      input.setAttribute("aria-label", label.textContent.trim() + " (on/off)");
      const state = document.createElement("span");
      state.className = "menu-toggle-state";
      state.setAttribute("aria-hidden", "true");
      state.dataset.toggleFor = id;
      const controls = document.createElement("span");
      controls.className = "menu-toggle-controls";
      input.before(controls);
      controls.append(state, input);
      state.addEventListener("click", () => input.click());
      input.addEventListener("change", syncToggleStates);
    });

    syncAdminMenu();
  }
  function syncToggleStates() { syncAdminMenuToggleStates(); }

  function syncAdminMenu() {
    syncAdminMenuToggleStates();
    const on = admin();
    const block = $("menuAdminBlock");
    const divider = $("menuAdminDivider");
    if (block) block.hidden = !on;
    if (divider) divider.hidden = !on;
    const preview = $("setCabPreviewGroup");
    if (preview && on && preview.parentElement && preview.parentElement.id === "menuAdminBlock") preview.classList.remove("hidden");
    const held = $("menuHeldReview");
    if (held) held.hidden = !on;
    if (on && !heldData && !heldLoading && !heldLoadTried) {
      heldLoadTried = true;
      loadHeldData().then(updateHeldBadge).catch(() => {});
    }
    if (!on) { heldData = null; heldLoadTried = false; }
    updateHeldBadge();
  }

  function updateHeldBadge() {
    const n = admin() ? undecidedCount() : 0;
    const badge = $("menuHeldReviewBadge");
    if (badge && typeof setMenuBadge === "function") setMenuBadge(badge, n);
    else if (badge) {
      badge.textContent = n ? String(n) : "";
      badge.hidden = !n;
      badge.classList.toggle("hidden", !n);
    }
    const subBadge = $("menuAdminCountHeld");
    if (subBadge && typeof setMenuBadge === "function") setMenuBadge(subBadge, n);
    if (typeof window.syncWrongPositionAdminBadges === "function") window.syncWrongPositionAdminBadges();
  }

  function ensureAdminTab() {
    // Removed duplicate Held for Review tab (SSB-265).
    const old = $("adminTabHeld");
    if (old) old.remove();
  }

  function ensureScreen() {
    if ($("heldReviewScreen")) return;
    const screen = document.createElement("section");
    screen.id = "heldReviewScreen";
    screen.hidden = true;
    screen.setAttribute("role", "dialog");
    screen.setAttribute("aria-labelledby", "heldReviewTitle");
    screen.innerHTML = '<div class="held-head"><h1 id="heldReviewTitle">Held for review</h1><button type="button" id="heldReviewClose">Close</button></div>'
      + '<div class="held-view-tabs" role="tablist" aria-label="Review queues">'
      + '<button type="button" id="heldViewTabHeld" class="held-view-tab" role="tab" aria-selected="true">Held for review <span class="held-tab-count" id="heldViewTabHeldCount">(0)</span></button>'
      + '<button type="button" id="heldViewTabAdminConfirm" class="held-view-tab" role="tab" aria-selected="false">Admin confirmed <span class="held-tab-count" id="heldViewTabAdminConfirmCount">(0)</span></button>'
      + '</div>'
      + '<div class="held-tools" id="heldReviewTools"><label for="heldReviewFilter">Type</label><select id="heldReviewFilter"><option value="">All types</option>'
      + TYPES.map((t) => '<option value="' + t + '">' + t + '</option>').join("")
      + '</select><span class="held-count" id="heldReviewCount"></span></div>'
      + '<div id="heldReviewList"></div>'
      + '<div id="adminConfirmQueueList" hidden></div>';
    document.body.append(screen);
    $("heldReviewClose").addEventListener("click", closeHeldReviewList);
    $("heldViewTabHeld").addEventListener("click", () => switchHeldView("held"));
    $("heldViewTabAdminConfirm").addEventListener("click", () => switchHeldView("admin_confirmed"));
    $("heldReviewFilter").addEventListener("change", () => {
      heldFilter = $("heldReviewFilter").value;
      renderHeldList();
    });
    const bar = document.createElement("div");
    bar.id = "movePinBar";
    bar.hidden = true;
    bar.innerHTML = '<p>Drag the pin to the real RV entrance, then save.</p><button type="button" id="movePinBarCancel">Cancel</button><button type="button" id="movePinBarSave">Save / Confirm</button>';
    document.body.append(bar);
    $("movePinBarCancel").addEventListener("click", cancelHeldFix);
    $("movePinBarSave").addEventListener("click", saveHeldFix);
  }

  async function loadHeldData(force) {
    if (!admin()) return null;
    if (heldData && !force) return heldData;
    if (heldLoading && !force) return heldLoading;
    heldLoading = (async () => {
      const data = await api("/admin/held-review");
      heldData = data && typeof data === "object" ? data : { items: [], total: 0, undecided_count: 0 };
      return heldData;
    })();
    try {
      return await heldLoading;
    } finally {
      heldLoading = null;
    }
  }

  async function openHeldReviewList() {
    if (!admin()) return;
    ensureScreen();
    $("heldReviewScreen").hidden = false;
    $("heldReviewList").textContent = "Loading held items...";
    try {
      await loadHeldData(true);
      renderHeldList();
      renderAdminConfirmQueue();
      syncHeldViewTabs();
      updateHeldBadge();
    } catch (err) {
      $("heldReviewList").textContent = "Could not load held items right now.";
    }
  }
  function closeHeldReviewList() {
    if ($("heldReviewScreen")) $("heldReviewScreen").hidden = true;
    closeHeldDetail();
  }

  function adminConfirmQueuePins() {
    if (typeof allPins !== "function") return [];
    return allPins().filter((p) => {
      if (!p || (typeof isDraft === "function" && isDraft(p)) || (typeof isStayAwayPin === "function" && isStayAwayPin(p))) return false;
      if (typeof pinVerifiedBy !== "function") return false;
      return pinVerifiedBy(p) === "ai";
    });
  }

  function pinCollectionForConfirm(p) {
    if (!p) return "pins";
    if (typeof isCoePark === "function" && isCoePark(p)) return "coe_parks";
    if (p.layer === "btbt" || (typeof DATA !== "undefined" && DATA && Array.isArray(DATA.btbt_pins) && DATA.btbt_pins.includes(p))) return "btbt_pins";
    return "pins";
  }

  function syncHeldViewTabs() {
    const isHeld = heldActiveView !== "admin_confirmed";
    const tHeld = $("heldViewTabHeld");
    const tAdmin = $("heldViewTabAdminConfirm");
    const tools = $("heldReviewTools");
    const listHeld = $("heldReviewList");
    const listAdmin = $("adminConfirmQueueList");
    if (tHeld) tHeld.setAttribute("aria-selected", String(isHeld));
    if (tAdmin) tAdmin.setAttribute("aria-selected", String(!isHeld));
    if (tools) tools.hidden = !isHeld;
    if (listHeld) listHeld.hidden = !isHeld;
    if (listAdmin) listAdmin.hidden = isHeld;
    const heldCnt = $("heldViewTabHeldCount");
    if (heldCnt) heldCnt.textContent = "(" + undecidedCount() + ")";
    const adminCnt = $("heldViewTabAdminConfirmCount");
    if (adminCnt) adminCnt.textContent = "(" + adminConfirmQueuePins().length + ")";
  }

  function switchHeldView(view) {
    heldActiveView = view === "admin_confirmed" ? "admin_confirmed" : "held";
    if (heldActiveView === "admin_confirmed") renderAdminConfirmQueue();
    else renderHeldList();
    syncHeldViewTabs();
  }

  function renderAdminConfirmQueue() {
    const host = $("adminConfirmQueueList");
    if (!host) return;
    host.textContent = "";
    const pins = adminConfirmQueuePins();
    const adminCnt = $("heldViewTabAdminConfirmCount");
    if (adminCnt) adminCnt.textContent = "(" + pins.length + ")";
    const intro = document.createElement("p");
    intro.className = "held-queue-intro";
    intro.textContent = pins.length
      ? pins.length + (pins.length === 1 ? " AI-checked pin awaiting admin confirmation." : " AI-checked pins awaiting admin confirmation.")
      : "No AI-checked pins are waiting for admin confirmation.";
    host.append(intro);
    pins.forEach((p) => {
      const card = document.createElement("div");
      card.className = "admin-confirm-row";
      const code = (typeof pinRecordCode === "function" && pinRecordCode(p)) || p.label || p.number || "";
      const head = document.createElement("div");
      head.className = "admin-confirm-head";
      const codeEl = document.createElement("span");
      codeEl.className = "held-code";
      codeEl.textContent = code ? "#" + String(code).replace(/^#/, "") : "";
      const nameEl = document.createElement("span");
      nameEl.className = "held-name";
      nameEl.textContent = p.place || "Unnamed pin";
      const dateEl = document.createElement("span");
      dateEl.className = "admin-confirm-date";
      const d = p.verified_at || p.last_verified_at || "";
      dateEl.textContent = d && typeof rcDateLabel === "function" ? "AI checked · " + rcDateLabel(d) : "AI checked";
      head.append(codeEl, nameEl, dateEl);

      const reasonEl = document.createElement("div");
      reasonEl.className = "admin-confirm-reason";
      reasonEl.textContent = (typeof pinVerifiedReason === "function" && pinVerifiedReason(p)) || "AI satellite check passed; ready for admin confirmation.";

      const actions = document.createElement("div");
      actions.className = "admin-confirm-actions";
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "admin-confirm-open";
      openBtn.textContent = "Open pin";
      openBtn.addEventListener("click", () => {
        closeHeldReviewList();
        if (typeof selectPin === "function") selectPin(p);
        else if (typeof openPinDetails === "function") openPinDetails(p);
      });

      const confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = "admin-confirm-btn";
      confirmBtn.textContent = "Confirm (Admin confirmed)";
      confirmBtn.addEventListener("click", async () => {
        confirmBtn.disabled = true;
        confirmBtn.textContent = "Confirming…";
        try {
          const collection = pinCollectionForConfirm(p);
          const pin_key = String(p.number != null ? p.number : (p.id != null ? p.id : ""));
          const res = await api("/admin/pins/confirm", {
            method: "POST",
            body: JSON.stringify({ collection, pin_key }),
          });
          p.verified_by = "human";
          p.fit_verified = true;
          p.verified_at = (res && res.verified_at) || new Date().toISOString();
          p.last_verified_at = p.verified_at;
          if (res && res.verified_reason) p.verified_reason = res.verified_reason;
          else p.verified_reason = "Admin confirmed.";
          renderAdminConfirmQueue();
          syncHeldViewTabs();
          if (typeof render === "function") render();
          if (typeof refreshOpenPinDetails === "function") refreshOpenPinDetails();
        } catch (err) {
          confirmBtn.disabled = false;
          confirmBtn.textContent = "Confirm (Admin confirmed)";
          const errNote = document.createElement("div");
          errNote.className = "admin-confirm-err";
          errNote.textContent = "Could not confirm right now. Please try again.";
          actions.append(errNote);
        }
      });
      actions.append(openBtn, confirmBtn);
      card.append(head, reasonEl, actions);
      host.append(card);
    });
  }

  function renderHeldList() {
    const list = $("heldReviewList");
    const items = visibleItems();
    const waitN = items.filter(isUndecided).length;
    $("heldReviewCount").textContent = items.length + (items.length === 1 ? " item" : " items")
      + (waitN !== items.length ? " (" + waitN + " waiting)" : "");
    list.textContent = "";
    items.forEach((item) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "held-row";
      row.dataset.id = item.id;
      row.innerHTML = '<span class="held-code"></span><span class="held-name"></span><span class="held-state"></span><span class="held-type"></span><span class="held-row-status"></span><span class="held-reason"></span>';
      row.querySelector(".held-code").textContent = item.code;
      row.querySelector(".held-name").textContent = item.name;
      row.querySelector(".held-state").textContent = item.state;
      row.querySelector(".held-type").textContent = item.type;
      const st = row.querySelector(".held-row-status");
      if (item.decision_record) {
        st.textContent = statusLabel(item.decision_record);
        st.className = "held-row-status held-status-pill held-status-" + item.decision_record.status;
      }
      row.querySelector(".held-name").title = item.name;
      row.querySelector(".held-reason").textContent = item.reason;
      if (item.reverification) {
        const detail = row.querySelector(".held-reason");
        detail.textContent = "";
        detail.append(el("div", { text: item.reverification.reason }));
        const checks = el("ul", { class: "held-reverification-checks" });
        for (const issue of item.reverification.issues || []) checks.append(el("li", { text: issue.message }));
        detail.append(checks);
      }
      row.addEventListener("click", () => openHeldDetail(item.id));
      list.append(row);
    });
  }

  function clearHeldLayer() {
    if (heldLayer && typeof mainLeaflet !== "undefined" && mainLeaflet) {
      try { mainLeaflet.removeLayer(heldLayer); } catch (_) {}
    }
    heldLayer = null;
  }

  function drawHeldItem(item) {
    clearHeldLayer();
    if (typeof mainLeaflet === "undefined" || !mainLeaflet || !window.L) return;
    heldLayer = L.layerGroup().addTo(mainLeaflet);
    const lat = Number(item.lat), lon = Number(item.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      L.circleMarker([lat, lon], { radius: 9, color: "#fff", weight: 3, fillColor: "#e11d48", fillOpacity: 1 }).addTo(heldLayer);
    }
    (item.routes || []).forEach((route, i) => {
      const coords = (route.coords || []).map((c) => [c[0], c[1]]);
      if (coords.length < 2) return;
      L.polyline(coords, { color: i === 0 ? "#22c55e" : "#38bdf8", weight: 5, opacity: 0.9 }).addTo(heldLayer);
    });
    (item.pads || []).forEach((pad) => {
      const coords = (pad.coords || []).map((c) => [c[0], c[1]]);
      if (coords.length >= 3) L.polygon(coords, { color: "#f8fafc", weight: 2, fillColor: "#38bdf8", fillOpacity: 0.28 }).addTo(heldLayer);
    });
    if (item.proposed && Number.isFinite(Number(item.proposed.lat))) {
      L.circleMarker([Number(item.proposed.lat), Number(item.proposed.lon)], { radius: 8, color: "#111", weight: 2, fillColor: "#facc15", fillOpacity: 1 }).addTo(heldLayer);
    }
  }

  function compareText(side) {
    if (!side) return "";
    if (side.text) return side.text;
    if (side.lat != null && side.lon != null) return Number(side.lat).toFixed(5) + ", " + Number(side.lon).toFixed(5);
    return "";
  }

  function renderStatusBanner(banner, dec) {
    banner.textContent = "";
    if (!dec) {
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    banner.className = "held-status-banner held-status-" + dec.status;
    banner.append(el("span", { class: "held-status-pill held-status-" + dec.status, text: statusLabel(dec) }));
    if (dec.result) banner.append(el("span", { class: "held-status-msg", text: dec.result }));
  }

  function openHeldDetail(id) {
    if (!admin()) return;
    const items = visibleItems();
    const idx = items.findIndex((item) => item.id === id);
    if (idx < 0) return;
    heldIndex = idx;
    if ($("heldReviewScreen")) $("heldReviewScreen").hidden = true;
    showHeldDetail(items[idx]);
  }

  function showHeldDetail(item) {
    const box = $("adminReviewOverlay");
    if (!box) return;
    if (typeof setMainLayer === "function") setMainLayer("satellite");
    const lat = Number(item.lat), lon = Number(item.lon);
    if (mainLeaflet && Number.isFinite(lat) && Number.isFinite(lon)) mainLeaflet.setView([lat, lon], 17, { animate: false });
    drawHeldItem(item);
    box.classList.add("held-detail");
    box.textContent = "";
    const head = el("div", { class: "admin-review-head" });
    head.append(el("h2", { id: "adminReviewTitle", text: item.code + " · " + item.name }));
    const closeBtn = el("button", { type: "button", id: "adminReviewClose", text: "×" });
    closeBtn.setAttribute("aria-label", "Close review");
    closeBtn.addEventListener("click", () => { closeHeldDetail(); openHeldReviewList(); });
    head.append(closeBtn);
    box.append(head);

    const banner = el("div", { id: "heldStatusBanner", class: "held-status-banner" });
    renderStatusBanner(banner, item.decision_record);
    box.append(banner);

    box.append(el("p", { class: "held-reason-line", text: item.reason }));
    box.append(el("p", { class: "small", text: item.state + " · " + item.type }));
    if (!item.reverification && !(item.pads && item.pads.length)) box.append(el("p", { class: "small", text: "No site pads are saved for this park." }));
    if (!item.reverification && !(item.routes && item.routes.length)) box.append(el("p", { class: "small", text: "No approach routes are saved for this park." }));
    if (item.live || item.proposed) {
      const cmp = el("div", { class: "held-compare" });
      if (item.live) cmp.append(el("div", null, el("b", { text: (item.live.label || "Live now") + ": " }), compareText(item.live) || "Not listed"));
      if (item.proposed) cmp.append(el("div", null, el("b", { text: (item.proposed.label || "Proposed change") + ": " }), compareText(item.proposed) || "Not listed"));
      box.append(cmp);
    }
    if (item.reverification) {
      const checks = el("ul", { class: "held-reverification-checks", id: "heldReverificationChecks" });
      for (const issue of item.reverification.issues || []) checks.append(el("li", { text: issue.message }));
      // The reason line above already contains the full list; show the reason and steps separately here.
      const reasonLine = box.querySelector(".held-reason-line");
      if (reasonLine) reasonLine.textContent = item.reverification.reason;
      box.append(checks);
      box.append(el("p", { class: "small", text: "After a move, this pin leaves the list automatically when every check and the AI check pass. An Admin can confirm it now." }));
      const status = el("p", { class: "small", id: "heldDecisionStatus" });
      const actions = el("div", { class: "held-actions" });
      const confirm = el("button", { type: "button", text: "Admin confirm" });
      confirm.dataset.heldAction = "keep";
      confirm.addEventListener("click", async () => {
        if (savingDecision || !admin()) return;
        savingDecision = true;
        confirm.disabled = true;
        status.textContent = "Saving...";
        try {
          await api("/admin/held-review/" + encodeURIComponent(item.id) + "/decide", {
            method: "POST",
            body: { decision: "keep", immediate: true },
          });
          await loadHeldData(true);
          updateHeldBadge();
          closeHeldDetail();
          await openHeldReviewList();
        } catch (err) {
          status.textContent = (err && err.message) ? String(err.message) : "Could not save the confirmation right now.";
          confirm.disabled = false;
        } finally {
          savingDecision = false;
        }
      });
      actions.append(confirm);
      box.append(actions, status);
      const nav = el("div", { class: "held-nav" });
      const prev = el("button", { type: "button", text: "Previous" });
      const next = el("button", { type: "button", text: "Next" });
      prev.addEventListener("click", () => stepHeld(-1));
      next.addEventListener("click", () => stepHeld(1));
      nav.append(prev, next);
      box.append(nav);
      box.classList.remove("hidden");
      box.hidden = false;
      return;
    }

    const imm = el("label", { class: "held-immediate" });
    imm.append(el("span", { text: "Do it immediately" }));
    const toggle = el("input", { type: "checkbox", id: "heldImmediate" });
    toggle.checked = immediate;
    toggle.addEventListener("change", () => { immediate = toggle.checked; });
    imm.append(toggle);
    box.append(imm);
    const notes = el("textarea", { id: "heldReviewNotes", placeholder: "Optional note" });
    if (item.decision_record && item.decision_record.note) notes.value = item.decision_record.note;
    box.append(notes);
    const actions = el("div", { class: "held-actions" });
    [["keep", "Keep"], ["remove", "Remove"], ["fix", "Fix"], ["later", "Later"]].forEach(([id, label]) => {
      const btn = el("button", { type: "button", text: label });
      btn.dataset.heldAction = id;
      btn.addEventListener("click", () => onHeldAction(id, item));
      actions.append(btn);
    });
    box.append(actions);
    const choices = el("div", { class: "held-remove-choices", id: "heldRemoveChoices" });
    choices.hidden = true;
    [["remove", "Take off the map"], ["remove_stay_away", "Make it a Stay Away pin"]].forEach(([id, label]) => {
      const btn = el("button", { type: "button", text: label });
      btn.dataset.heldRemove = id;
      btn.addEventListener("click", () => recordHeldDecision(item, id));
      choices.append(btn);
    });
    box.append(choices);
    const nav = el("div", { class: "held-nav" });
    const prev = el("button", { type: "button", id: "heldPrev", text: "Previous" });
    const next = el("button", { type: "button", id: "heldNext", text: "Next" });
    prev.addEventListener("click", () => stepHeld(-1));
    next.addEventListener("click", () => stepHeld(1));
    nav.append(prev, next);
    box.append(nav);
    box.append(el("p", {
      class: "small",
      id: "heldDecisionStatus",
      text: immediate
        ? "Do it immediately is ON: decisions publish right away and rebuild routes on moves."
        : "Do it immediately is OFF: decisions queue for review before going live.",
    }));
    box.classList.remove("hidden");
    box.hidden = false;
  }

  function stepHeld(delta) {
    const items = visibleItems();
    if (!items.length) return;
    heldIndex = (heldIndex + delta + items.length) % items.length;
    showHeldDetail(items[heldIndex]);
  }

  function onHeldAction(action, item) {
    if (savingDecision) return;
    if (action === "remove") {
      const choices = $("heldRemoveChoices");
      if (choices) choices.hidden = !choices.hidden;
      return;
    }
    if (action === "fix") { startHeldFix(item); return; }
    recordHeldDecision(item, action);
  }

  async function recordHeldDecision(item, decision, extra) {
    if (savingDecision) return;
    savingDecision = true;
    const status = $("heldDecisionStatus");
    const banner = $("heldStatusBanner");
    if (status) status.textContent = "Saving decision...";
    const note = $("heldReviewNotes") ? $("heldReviewNotes").value.trim() : "";
    const payload = {
      decision,
      note,
      immediate: !!immediate,
    };
    if (extra && extra.moved_lat != null && extra.moved_lon != null) {
      payload.lat = Number(extra.moved_lat);
      payload.lon = Number(extra.moved_lon);
    }
    try {
      const res = await api("/admin/held-review/" + encodeURIComponent(item.id) + "/decide", {
        method: "POST",
        body: payload,
      });
      if (res && res.decision) {
        item.decision_record = res.decision;
      }
      if (res && Number.isFinite(Number(res.undecided_count)) && heldData) {
        heldData.undecided_count = Number(res.undecided_count);
      }
      updateHeldBadge();
      if (banner && item.decision_record) renderStatusBanner(banner, item.decision_record);
      if (status && item.decision_record) {
        status.textContent = statusLabel(item.decision_record) + (item.decision_record.result ? ": " + item.decision_record.result : "");
      }
      const choices = $("heldRemoveChoices");
      if (choices) choices.hidden = true;
      if (decision === "later") {
        stepHeld(1);
      }
    } catch (err) {
      const msg = (err && err.message) ? String(err.message) : "Could not save the decision right now.";
      const failed = { status: "failed", decision, result: msg };
      item.decision_record = failed;
      if (banner) renderStatusBanner(banner, failed);
      if (status) status.textContent = "Failed: " + msg;
    } finally {
      savingDecision = false;
    }
  }

  function findLivePin(item) {
    const code = String(item.code || "");
    const btbt = code.indexOf("BTBT") === 0;
    const num = code.replace(/^BTBT\s+/, "");
    const pools = [];
    if (typeof allPins === "function") pools.push.apply(pools, allPins());
    if (DATA && Array.isArray(DATA.btbt_pins)) pools.push.apply(pools, DATA.btbt_pins);
    if (DATA && Array.isArray(DATA.pins)) pools.push.apply(pools, DATA.pins);
    return pools.find((p) => String(p.number) === String(num) && (!btbt || p.layer === "btbt" || (DATA.btbt_pins || []).includes(p))) || null;
  }

  function startHeldFix(item) {
    heldFix = { item, lat: Number(item.lat), lon: Number(item.lon) };
    let pin = findLivePin(item);
    if (!pin && DATA && Array.isArray(DATA.pins) && Number.isFinite(Number(item.lat))) {
      pin = { number: item.code, place: item.name, lat: Number(item.lat), lon: Number(item.lon), layer: "pins" };
    }
    if (pin && typeof setEditMode === "function" && typeof startMovePin === "function") {
      setEditMode(true);
      startMovePin(pin);
    }
    if ($("movePinBar")) $("movePinBar").hidden = false;
  }

  function cancelHeldFix() {
    if (typeof cancelMovePin === "function") cancelMovePin();
    heldFix = null;
    if ($("movePinBar")) $("movePinBar").hidden = true;
  }

  function saveHeldFix() {
    if (!heldFix) return;
    const state = typeof movePinState !== "undefined" ? movePinState : null;
    const lat = state ? Number(state.lat) : heldFix.lat;
    const lon = state ? Number(state.lon) : heldFix.lon;
    const item = heldFix.item;
    if (typeof cancelMovePin === "function") cancelMovePin();
    heldFix = null;
    if ($("movePinBar")) $("movePinBar").hidden = true;
    recordHeldDecision(item, "fix", { moved_lat: lat, moved_lon: lon });
  }

  function closeHeldDetail() {
    cancelHeldFix();
    clearHeldLayer();
    const box = $("adminReviewOverlay");
    if (!box || !box.classList.contains("held-detail")) return;
    box.classList.remove("held-detail");
    box.classList.add("hidden");
    box.hidden = true;
    box.textContent = "";
  }

  function guardMoveSave(e) {
    if (!heldFix) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    saveHeldFix();
  }

  function boot() {
    arrangeMenu();
    ensureAdminTab();
    ensureScreen();
    const save = $("movePinSave");
    if (save) {
      save.addEventListener("click", guardMoveSave, true);
      save.addEventListener("pointerup", guardMoveSave, true);
    }
    document.addEventListener("click", () => setTimeout(syncAdminMenu, 0), true);
    setInterval(syncAdminMenu, 800);
    syncAdminMenu();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  window.openHeldReviewList = openHeldReviewList;
  window.getHeldReviewUndecidedCount = undecidedCount;
})();

function syncAdminMenuToggleStates() {
  document.querySelectorAll("#menuAdminBlock .menu-toggle-state").forEach(state => {
    const input = document.getElementById(state.dataset.toggleFor);
    if (input) state.textContent = input.checked ? "On" : "Off";
  });
}
