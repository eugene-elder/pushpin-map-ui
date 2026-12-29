/* Admin Held for review. Decisions stay on this device and never publish. */
(function () {
  const STORE = "pinmapHeldReviewDecisions";
  const TYPES = ["new park", "misplaced pin", "field edit", "Corps move", "route", "video"];
  let heldData = null;
  let heldFilter = "";
  let heldIndex = 0;
  let heldLayer = null;
  let heldFix = null;
  let immediate = false;

  function admin() { return typeof isAdmin === "function" && isAdmin(); }
  function decisions() {
    try { return JSON.parse(localStorage.getItem(STORE) || "{}") || {}; } catch (_) { return {}; }
  }
  function saveDecisions(map) { localStorage.setItem(STORE, JSON.stringify(map)); }
  function who() {
    const s = typeof getSession === "function" ? getSession() : null;
    const user = s && s.user;
    return String((user && (user.first_name || user.email)) || (s && s.email) || "Admin").trim() || "Admin";
  }
  function waitingItems() {
    const done = decisions();
    return ((heldData && heldData.items) || []).filter((item) => {
      const d = done[item.id];
      return !d || d.decision === "later";
    });
  }
  function visibleItems() {
    return waitingItems().filter((item) => !heldFilter || item.type === heldFilter);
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
    const held = document.createElement("button");
    held.type = "button";
    held.className = "app-menu-item";
    held.id = "menuHeldReview";
    held.setAttribute("role", "menuitem");
    held.innerHTML = 'Held for review<span id="menuHeldReviewBadge" class="menu-count-badge hidden" hidden></span>';
    held.addEventListener("click", () => { closeAppMenu(); openHeldReviewList(); });
    block.append(held);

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
    syncAdminMenu();
  }

  function syncAdminMenu() {
    const on = admin();
    const block = $("menuAdminBlock");
    const divider = $("menuAdminDivider");
    if (block) block.hidden = !on;
    if (divider) divider.hidden = !on;
    const preview = $("setCabPreviewGroup");
    if (preview && on && preview.parentElement && preview.parentElement.id === "menuAdminBlock") preview.classList.remove("hidden");
    const held = $("menuHeldReview");
    if (held) held.hidden = !on;
    updateHeldBadge();
  }

  function updateHeldBadge() {
    const n = waitingItems().length;
    const badge = $("menuHeldReviewBadge");
    if (badge && typeof setMenuBadge === "function") setMenuBadge(badge, n);
    else if (badge) {
      badge.textContent = n ? String(n) : "";
      badge.hidden = !n;
      badge.classList.toggle("hidden", !n);
    }
    const tabBadge = $("adminTabHeldBadge");
    if (tabBadge && typeof setMenuBadge === "function") setMenuBadge(tabBadge, n);
  }

  function ensureAdminTab() {
    const tabs = document.querySelector(".admin-tabs");
    if (!tabs || $("adminTabHeld")) return;
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = "adminTabHeld";
    tab.setAttribute("role", "tab");
    tab.innerHTML = 'Held for review<span id="adminTabHeldBadge" class="menu-count-badge hidden" hidden></span>';
    tab.addEventListener("click", () => {
      if (typeof closeAdminInvites === "function") closeAdminInvites();
      openHeldReviewList();
    });
    tabs.append(tab);
  }

  function ensureScreen() {
    if ($("heldReviewScreen")) return;
    const screen = document.createElement("section");
    screen.id = "heldReviewScreen";
    screen.hidden = true;
    screen.setAttribute("role", "dialog");
    screen.setAttribute("aria-labelledby", "heldReviewTitle");
    screen.innerHTML = '<div class="held-head"><h1 id="heldReviewTitle">Held for review</h1><button type="button" id="heldReviewClose">Close</button></div>'
      + '<div class="held-tools"><label for="heldReviewFilter">Type</label><select id="heldReviewFilter"><option value="">All types</option>'
      + TYPES.map((t) => '<option value="' + t + '">' + t + '</option>').join("")
      + '</select><span class="held-count" id="heldReviewCount"></span></div>'
      + '<div id="heldReviewList"></div>';
    document.body.append(screen);
    $("heldReviewClose").addEventListener("click", closeHeldReviewList);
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

  async function loadHeldData() {
    if (heldData) return heldData;
    const res = await fetch("held-review.json", { cache: "no-store" });
    heldData = await res.json();
    return heldData;
  }

  async function openHeldReviewList() {
    if (!admin()) return;
    ensureScreen();
    await loadHeldData();
    $("heldReviewScreen").hidden = false;
    renderHeldList();
    updateHeldBadge();
  }
  function closeHeldReviewList() {
    if ($("heldReviewScreen")) $("heldReviewScreen").hidden = true;
    closeHeldDetail();
  }

  function renderHeldList() {
    const list = $("heldReviewList");
    const items = visibleItems();
    $("heldReviewCount").textContent = items.length + (items.length === 1 ? " item" : " items");
    list.textContent = "";
    items.forEach((item) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "held-row";
      row.dataset.id = item.id;
      row.innerHTML = '<span class="held-code"></span><span class="held-name"></span><span class="held-state"></span><span class="held-type"></span><span class="held-reason"></span>';
      row.querySelector(".held-code").textContent = item.code;
      row.querySelector(".held-name").textContent = item.name;
      row.querySelector(".held-state").textContent = item.state;
      row.querySelector(".held-type").textContent = item.type;
      row.querySelector(".held-reason").textContent = item.reason;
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
    box.append(el("p", { class: "held-reason-line", text: item.reason }));
    const meta = el("p", { class: "small", text: item.state + " · " + item.type });
    box.append(meta);
    if (!(item.pads && item.pads.length)) box.append(el("p", { class: "small", text: "No site pads are saved for this park." }));
    if (!(item.routes && item.routes.length)) box.append(el("p", { class: "small", text: "No approach routes are saved for this park." }));
    if (item.live || item.proposed) {
      const cmp = el("div", { class: "held-compare" });
      if (item.live) cmp.append(el("div", null, el("b", { text: (item.live.label || "Live now") + ": " }), compareText(item.live) || "Not listed"));
      if (item.proposed) cmp.append(el("div", null, el("b", { text: (item.proposed.label || "Proposed change") + ": " }), compareText(item.proposed) || "Not listed"));
      box.append(cmp);
    }
    const imm = el("label", { class: "held-immediate" });
    imm.append(el("span", { text: "Do it immediately" }));
    const toggle = el("input", { type: "checkbox", id: "heldImmediate" });
    toggle.checked = immediate;
    toggle.addEventListener("change", () => { immediate = toggle.checked; });
    imm.append(toggle);
    box.append(imm);
    const notes = el("textarea", { id: "heldReviewNotes", placeholder: "Optional note" });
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
    [["remove_map", "Take off the map"], ["remove_stay_away", "Make it a Stay Away pin"]].forEach(([id, label]) => {
      const btn = el("button", { type: "button", text: label });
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
    box.append(el("p", { class: "small", id: "heldDecisionStatus", text: "Decisions are saved on this device for review. Nothing is published." }));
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
    if (action === "remove") {
      const choices = $("heldRemoveChoices");
      if (choices) choices.hidden = !choices.hidden;
      return;
    }
    if (action === "fix") { startHeldFix(item); return; }
    recordHeldDecision(item, action);
  }

  function recordHeldDecision(item, decision, extra) {
    const map = decisions();
    const note = $("heldReviewNotes") ? $("heldReviewNotes").value.trim() : "";
    map[item.id] = Object.assign({
      decision,
      note,
      who: who(),
      when: new Date().toISOString(),
      immediate: !!immediate,
      manual: true,
      published: false,
      queue: immediate ? "immediate-held" : (decision === "fix" ? "satellite-review" : "normal-queue"),
    }, extra || {});
    saveDecisions(map);
    const status = $("heldDecisionStatus");
    if (status) {
      status.textContent = immediate
        ? "Saved as your manual decision. Immediate publishing is off in this review build, so nothing was published."
        : "Saved as your manual decision and left in the review queue. Nothing was published.";
    }
    updateHeldBadge();
    if (decision !== "later") {
      const items = visibleItems();
      if (!items.length) { closeHeldDetail(); openHeldReviewList(); return; }
      heldIndex = Math.min(heldIndex, items.length - 1);
      showHeldDetail(items[heldIndex]);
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
    recordHeldDecision(item, "fix", { moved_lat: lat, moved_lon: lon, routes_queued: true, bridge_check_queued: true });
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
    loadHeldData().then(updateHeldBadge).catch(() => {});
    document.addEventListener("click", () => setTimeout(syncAdminMenu, 0), true);
    setInterval(syncAdminMenu, 800);
    syncAdminMenu();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
