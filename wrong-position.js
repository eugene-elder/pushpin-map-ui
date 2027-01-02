/* SSB-265: Unified expandable Admin menu + Wrong Position screen */
(function () {
  let wpData = null;
  let wpLoading = null;
  let wpLoadTried = false;
  let wpKindFilter = "";
  let wpSettingsOpen = false;
  let wpExpanded = false;
  let adminExtraCounts = { invites: 0, callqueue: 0, incomplete: 0 };

  function admin() { return typeof isAdmin === "function" && isAdmin(); }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function formatDistance(meters) {
    if (meters == null || !Number.isFinite(Number(meters))) return "Suggested entrance spot";
    const m = Number(meters);
    const ft = Math.round(m * 3.28084);
    if (ft < 1000) return "About " + ft + " ft from current pin";
    const mi = (m / 1609.344).toFixed(1);
    return "About " + mi + " mi from current pin";
  }

  function kindLabel(kind) {
    if (kind === "failed_recheck") return "Failed recheck";
    if (kind === "driver_report") return "Driver report";
    return "Disagreement";
  }

  function kindPillClass(kind) {
    if (kind === "failed_recheck") return "wp-pill wp-pill-fail";
    if (kind === "driver_report") return "wp-pill wp-pill-report";
    return "wp-pill";
  }

  function sourcesSummary(sources) {
    if (!sources || typeof sources !== "object") return "";
    const labels = [];
    if (sources.outline) labels.push("Park outline");
    if (sources.satellite_ai) labels.push("Satellite check");
    if (sources.places_lookup) labels.push("Place name lookup");
    if (sources.driver_report) labels.push("Driver report");
    if (sources.wider_ai) labels.push("Wider satellite view");
    return labels.length ? "Sources: " + labels.join(", ") : "";
  }

  function wpBadgeCount() {
    if (!admin() || !wpData) return 0;
    if (Number.isFinite(Number(wpData.badge_count))) return Number(wpData.badge_count);
    return Number(wpData.open_count || 0);
  }

  function setBadgeEl(node, count) {
    if (!node) return;
    const n = Math.max(0, Number(count) || 0);
    if (typeof setMenuBadge === "function") {
      setMenuBadge(node, n);
      return;
    }
    node.textContent = n ? String(n) : "";
    node.hidden = n <= 0;
    node.classList.toggle("hidden", n <= 0);
  }

  function buildAdminSubmenu() {
    const block = $("menuAdminBlock");
    const adminBtn = $("menuAdminInvites");
    if (!block || !adminBtn || block.dataset.adminMenuRedesigned) return;
    block.dataset.adminMenuRedesigned = "1";

    // Remove legacy duplicate Held for Review menu item if present
    const legacyHeld = $("menuHeldReview");
    if (legacyHeld) legacyHeld.remove();
    const legacyHeldTab = $("adminTabHeld");
    if (legacyHeldTab) legacyHeldTab.remove();

    // Repurpose menuAdminInvites as the single expandable Admin menu item
    const freshBtn = adminBtn.cloneNode(false);
    freshBtn.className = "app-menu-item admin-expand-btn";
    freshBtn.setAttribute("aria-expanded", "false");
    freshBtn.setAttribute("aria-controls", "menuAdminSubmenu");
    freshBtn.innerHTML =
      '<span class="admin-expand-left"><span class="admin-expand-caret" aria-hidden="true">▸</span><span>Admin</span></span>' +
      '<span id="menuAdminPendingBadge" class="menu-count-badge hidden" hidden></span>';
    adminBtn.replaceWith(freshBtn);

    const sub = document.createElement("div");
    sub.id = "menuAdminSubmenu";
    sub.className = "admin-submenu";
    sub.setAttribute("role", "group");
    sub.setAttribute("aria-label", "Admin screens");
    sub.hidden = true;

    const entries = [
      { id: "menuAdminItemInvites", badgeId: "menuAdminCountInvites", label: "Invites", action: () => openAdminScreen("invites", "Invites") },
      { id: "menuAdminItemSubmissions", badgeId: "menuAdminCountSubmissions", label: "Pending Submissions", action: () => openAdminScreen("submissions", "Pending Submissions") },
      { id: "menuAdminItemReports", badgeId: "menuAdminCountReports", label: "Driver Reports", action: () => openAdminScreen("reports", "Driver Reports") },
      { id: "menuAdminItemCallQueue", badgeId: "menuAdminCountCallQueue", label: "Phone Verification", action: () => openAdminScreen("callqueue", "Phone Verification") },
      { id: "menuAdminItemIncomplete", badgeId: "menuAdminCountIncomplete", label: "Incomplete Pins", action: () => openAdminScreen("incomplete", "Incomplete Pins") },
      { id: "menuAdminItemHeld", badgeId: "menuAdminCountHeld", label: "Held for Review", action: () => { if (typeof closeAppMenu === "function") closeAppMenu(); if (typeof window.openHeldReviewList === "function") window.openHeldReviewList(); } },
      { id: "menuAdminItemWrongPosition", badgeId: "menuAdminCountWrongPosition", label: "Wrong Position", action: () => { if (typeof closeAppMenu === "function") closeAppMenu(); openWrongPositionList(); } },
    ];

    entries.forEach((entry) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "admin-submenu-item";
      btn.id = entry.id;
      btn.setAttribute("role", "menuitem");
      btn.innerHTML = '<span>' + entry.label + '</span><span id="' + entry.badgeId + '" class="menu-count-badge hidden" hidden></span>';
      btn.addEventListener("click", entry.action);
      sub.append(btn);
    });

    freshBtn.after(sub);

    freshBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      wpExpanded = !wpExpanded;
      sub.hidden = !wpExpanded;
      freshBtn.setAttribute("aria-expanded", String(wpExpanded));
      if (wpExpanded) refreshAllAdminSubCounts();
    });
  }

  async function openAdminScreen(which, title) {
    const modal = $("adminInvitesModal");
    if (modal) modal.classList.add("admin-no-tabs");
    const titleEl = $("adminInvitesTitle");
    if (titleEl) titleEl.textContent = title || "Admin";
    if (typeof openAdminInvites === "function") {
      await openAdminInvites(which);
      if (titleEl) titleEl.textContent = title || "Admin";
      if (which === "incomplete" && typeof setAdminTab === "function") {
        setAdminTab("incomplete");
        if (typeof loadAdminIncomplete === "function") {
          try { await loadAdminIncomplete(); } catch (_) {}
        }
      } else if (which === "submissions" && typeof loadAdminSubmissions === "function") {
        try { await loadAdminSubmissions(); } catch (_) {}
      } else if (which === "callqueue" && typeof loadAdminCallQueue === "function") {
        try { await loadAdminCallQueue(); } catch (_) {}
      }
    }
  }

  function updateAllAdminBadges() {
    if (!admin()) {
      setBadgeEl($("menuAdminCountWrongPosition"), 0);
      return;
    }
    const submissions = typeof adminPendingCount !== "undefined" ? (Number(adminPendingCount) || 0) : 0;
    const reports = typeof adminPendingReportCount !== "undefined" ? (Number(adminPendingReportCount) || 0) : 0;
    const held = typeof window.getHeldReviewUndecidedCount === "function" ? (Number(window.getHeldReviewUndecidedCount()) || 0) : 0;
    const wp = wpBadgeCount();
    const invites = Number(adminExtraCounts.invites) || 0;
    const callqueue = Number(adminExtraCounts.callqueue) || 0;
    const incomplete = Number(adminExtraCounts.incomplete) || 0;

    setBadgeEl($("menuAdminCountInvites"), invites);
    setBadgeEl($("menuAdminCountSubmissions"), submissions);
    setBadgeEl($("menuAdminCountReports"), reports);
    setBadgeEl($("menuAdminCountCallQueue"), callqueue);
    setBadgeEl($("menuAdminCountIncomplete"), incomplete);
    setBadgeEl($("menuAdminCountHeld"), held);
    setBadgeEl($("menuAdminCountWrongPosition"), wp);

    const total = submissions + reports + held + wp + callqueue + incomplete;
    setBadgeEl($("menuAdminPendingBadge"), total);
    setBadgeEl($("appMenuPendingBadge"), total);
    const menuBtn = $("appMenuBtn");
    if (menuBtn) menuBtn.setAttribute("aria-label", total > 0 ? "Menu, " + total + " pending items" : "Menu");
  }

  async function refreshAllAdminSubCounts() {
    if (!admin()) return;
    await Promise.allSettled([
      loadWrongPositionData(false),
      api("/admin/pins/incomplete").then((j) => {
        if (j && Number.isFinite(Number(j.count))) adminExtraCounts.incomplete = Number(j.count);
      }).catch(() => {}),
      api("/admin/call-queue").then((j) => {
        const list = (j && (j.items || j.queue || j.flags)) || [];
        adminExtraCounts.callqueue = Number(j && j.open_count != null ? j.open_count : (Array.isArray(list) ? list.length : 0)) || 0;
      }).catch(() => {}),
      api("/admin/users").then((j) => {
        const users = (j && j.users) || [];
        adminExtraCounts.invites = users.filter((u) => u && u.status === "invited").length;
      }).catch(() => {}),
    ]);
    updateAllAdminBadges();
  }

  async function loadWrongPositionData(force) {
    if (!admin()) return null;
    if (wpData && !force) return wpData;
    if (wpLoading && !force) return wpLoading;
    wpLoading = (async () => {
      const q = wpKindFilter ? ("?kind=" + encodeURIComponent(wpKindFilter)) : "";
      const data = await api("/admin/wrong-position" + q);
      wpData = data && typeof data === "object" ? data : { items: [], open_count: 0, badge_count: 0, settings: {} };
      return wpData;
    })();
    try {
      return await wpLoading;
    } finally {
      wpLoading = null;
    }
  }

  function ensureWrongPositionScreen() {
    if ($("wrongPositionScreen")) return;
    const screen = document.createElement("section");
    screen.id = "wrongPositionScreen";
    screen.hidden = true;
    screen.setAttribute("role", "dialog");
    screen.setAttribute("aria-modal", "true");
    screen.setAttribute("aria-labelledby", "wrongPositionTitle");
    screen.innerHTML =
      '<div class="wp-wrap">' +
        '<div class="wp-head">' +
          '<h1 id="wrongPositionTitle">Wrong Position</h1>' +
          '<button type="button" class="wp-btn" id="wrongPositionClose">Close</button>' +
        '</div>' +
        '<div id="wpBrakeAlert" class="wp-alert" role="alert" hidden></div>' +
        '<div id="wpRampPanel" class="wp-ramp-panel" hidden></div>' +
        '<div class="wp-card">' +
          '<div class="wp-tools">' +
            '<div class="wp-tools-left">' +
              '<label for="wpKindFilter">Show</label>' +
              '<select id="wpKindFilter">' +
                '<option value="">All items</option>' +
                '<option value="disagreement">Disagreements</option>' +
                '<option value="failed_recheck">Failed rechecks</option>' +
                '<option value="driver_report">Driver reports</option>' +
              '</select>' +
              '<span id="wpOpenCount" class="wp-meta"></span>' +
            '</div>' +
            '<button type="button" class="wp-btn" id="wpSettingsToggle" aria-expanded="false">Automation settings</button>' +
          '</div>' +
          '<div id="wpSettingsPanel" class="wp-settings-grid" hidden></div>' +
        '</div>' +
        '<div id="wpStatusMsg" class="wp-meta" role="status"></div>' +
        '<div id="wpList" class="wp-list"></div>' +
        '<div id="wpUndoSection" class="wp-card" hidden></div>' +
      '</div>';
    document.body.append(screen);

    $("wrongPositionClose").addEventListener("click", closeWrongPositionList);
    $("wpKindFilter").addEventListener("change", async () => {
      wpKindFilter = $("wpKindFilter").value;
      await loadWrongPositionData(true);
      renderWrongPosition();
    });
    $("wpSettingsToggle").addEventListener("click", () => {
      wpSettingsOpen = !wpSettingsOpen;
      $("wpSettingsPanel").hidden = !wpSettingsOpen;
      $("wpSettingsToggle").setAttribute("aria-expanded", String(wpSettingsOpen));
    });
  }

  function renderBrakeAlert(data) {
    const el = $("wpBrakeAlert");
    if (!el) return;
    if (!data || !data.brake_active) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    el.innerHTML =
      '<div><strong>Automatic moves paused:</strong> ' + esc(data.brake_reason || "Safety brake triggered.") + '</div>' +
      '<div class="wp-actions">' +
        (data.brake_run_id ? '<button type="button" class="wp-btn wp-btn-danger" id="wpUndoBrakeRunBtn">Undo whole run</button>' : '') +
        '<button type="button" class="wp-btn" id="wpClearBrakeBtn">Clear alert</button>' +
      '</div>';
    if ($("wpClearBrakeBtn")) {
      $("wpClearBrakeBtn").addEventListener("click", async () => {
        await api("/admin/wrong-position/settings", { method: "POST", body: { clear_brake: true } });
        await loadWrongPositionData(true);
        renderWrongPosition();
      });
    }
    if ($("wpUndoBrakeRunBtn") && data.brake_run_id) {
      $("wpUndoBrakeRunBtn").addEventListener("click", async () => {
        await undoWholeRun(data.brake_run_id);
      });
    }
  }

  function renderRampPanel(data) {
    const el = $("wpRampPanel");
    if (!el) return;
    const ramp = data && data.active_ramp;
    const settings = (data && data.settings) || {};
    if (!ramp || !Array.isArray(ramp.items) || !ramp.items.length) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    const answered = ramp.items.filter((it) => it.answer).length;
    el.innerHTML =
      '<div class="wp-row-top">' +
        '<div><strong>Review Round ' + esc(ramp.round_number) + '</strong> — ' + answered + ' of ' + ramp.items.length + ' answered</div>' +
        '<div class="wp-meta">Clean rounds in a row: ' + esc(settings.consecutive_clean_rounds || 0) + ' / 2 (needs 9/10+)</div>' +
      '</div>' +
      '<p class="wp-meta">Check each suggested move and answer Yes or No. Automatic mode turns on after 2 rounds in a row at 9/10 or better.</p>' +
      '<div id="wpRampItems"></div>';

    const container = $("wpRampItems");
    ramp.items.forEach((it) => {
      const row = document.createElement("div");
      row.className = "wp-ramp-row";
      row.dataset.rampItemId = it.id;
      const ansText = it.answer ? ('Answered: ' + (it.answer === "yes" ? "Yes" : "No")) : "Needs answer";
      row.innerHTML =
        '<div>' +
          '<div class="wp-row-title">' + esc(it.name) + (it.state ? ', ' + esc(it.state) : '') + ' <span class="wp-meta">(' + esc(it.record_code || it.pin_key) + ')</span></div>' +
          '<div class="wp-reason">' + esc(it.reason) + '</div>' +
          '<div class="wp-meta">' + esc(ansText) + '</div>' +
        '</div>' +
        '<div class="wp-actions">' +
          '<button type="button" class="wp-btn wp-btn-good wp-ramp-yes">Yes</button>' +
          '<button type="button" class="wp-btn wp-btn-danger wp-ramp-no">No</button>' +
        '</div>';
      row.querySelector(".wp-ramp-yes").addEventListener("click", () => answerRamp(it.id, "yes"));
      row.querySelector(".wp-ramp-no").addEventListener("click", () => answerRamp(it.id, "no"));
      container.append(row);
    });
  }

  function renderSettingsPanel(data) {
    const panel = $("wpSettingsPanel");
    if (!panel) return;
    const s = (data && data.settings) || {};
    const modeText = s.mode === "auto" ? "Automatic" : s.mode === "paused" ? "Paused" : "Review-first";
    panel.innerHTML =
      '<label class="wp-setting-item"><span>Automation enabled</span><input type="checkbox" id="wpSetAutoEnabled"' + (s.automation_enabled ? ' checked' : '') + '/></label>' +
      '<label class="wp-setting-item"><span>Auto-move when all checks agree</span><input type="checkbox" id="wpSetUnanimous"' + (s.auto_move_on_unanimous !== false ? ' checked' : '') + '/></label>' +
      '<label class="wp-setting-item"><span>Nightly move cap</span><input type="number" id="wpSetNightlyCap" min="1" max="200" value="' + esc(s.nightly_cap || 25) + '"/></label>' +
      '<div class="wp-setting-item"><span>Current mode</span><strong>' + esc(modeText) + '</strong></div>' +
      '<div><button type="button" class="wp-btn wp-btn-primary" id="wpSaveSettingsBtn">Save settings</button></div>';

    $("wpSaveSettingsBtn").addEventListener("click", async () => {
      $("wpStatusMsg").textContent = "Saving settings...";
      try {
        await api("/admin/wrong-position/settings", {
          method: "POST",
          body: {
            automation_enabled: $("wpSetAutoEnabled").checked,
            auto_move_on_unanimous: $("wpSetUnanimous").checked,
            nightly_cap: Number($("wpSetNightlyCap").value) || 25,
          },
        });
        await loadWrongPositionData(true);
        renderWrongPosition();
        $("wpStatusMsg").textContent = "Settings saved.";
      } catch (e) {
        $("wpStatusMsg").textContent = "Could not save settings.";
      }
    });
  }

  function renderUndoSection(data) {
    const el = $("wpUndoSection");
    if (!el) return;
    const moves = (data && data.recent_moves) || [];
    const runs = (data && data.recent_runs) || [];
    if (!moves.length && !runs.length) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    el.innerHTML = '<h2 style="margin:0 0 8px 0;font-size:15px;">Recent Moves &amp; Undo</h2><div id="wpUndoRuns"></div><div id="wpUndoMoves"></div>';

    const runsEl = $("wpUndoRuns");
    runs.filter((r) => r.status !== "undone" && r.moved_count > 0).slice(0, 5).forEach((r) => {
      const row = document.createElement("div");
      row.className = "wp-ramp-row";
      row.innerHTML =
        '<div><strong>' + (r.run_type === "full_pass" ? "Full pass batch" : "Nightly run") + ' #' + esc(r.batch_number || 1) + '</strong> · ' +
        esc(r.moved_count) + ' moved' + (r.failed_count ? (', ' + esc(r.failed_count) + ' failed') : '') + '</div>' +
        '<button type="button" class="wp-btn wp-btn-danger">Undo whole run</button>';
      row.querySelector("button").addEventListener("click", () => undoWholeRun(r.id));
      runsEl.append(row);
    });

    const movesEl = $("wpUndoMoves");
    moves.slice(0, 15).forEach((mv) => {
      const row = document.createElement("div");
      row.className = "wp-ramp-row";
      row.innerHTML =
        '<div>' + esc(mv.name) + (mv.state ? ', ' + esc(mv.state) : '') +
        ' <span class="wp-meta">(' + esc(mv.record_code || mv.pin_key) + (mv.undone ? ' · Undone' : '') + ')</span></div>' +
        (mv.undone ? '<span class="wp-meta">Restored</span>' : '<button type="button" class="wp-btn">Undo</button>');
      const btn = row.querySelector("button");
      if (btn) btn.addEventListener("click", () => undoSingleMove(mv.id));
      movesEl.append(row);
    });
  }

  function renderWrongPosition() {
    const data = wpData || { items: [], open_count: 0, settings: {} };
    renderBrakeAlert(data);
    renderRampPanel(data);
    renderSettingsPanel(data);
    renderUndoSection(data);

    const items = Array.isArray(data.items) ? data.items : [];
    const countEl = $("wpOpenCount");
    if (countEl) countEl.textContent = items.length === 1 ? "1 pin needs review" : (items.length + " pins need review");

    const list = $("wpList");
    if (!list) return;
    list.innerHTML = "";

    if (!items.length) {
      list.innerHTML = '<div class="wp-empty">No pins need position review right now.</div>';
      updateAllAdminBadges();
      return;
    }

    items.forEach((item) => {
      const row = document.createElement("article");
      row.className = "wp-row";
      row.dataset.wpId = item.id;
      const srcLine = sourcesSummary(item.sources);
      row.innerHTML =
        '<div class="wp-row-top">' +
          '<div class="wp-row-title">' + esc(item.name) + (item.state ? ', ' + esc(item.state) : '') +
          ' <span class="wp-meta">(' + esc(item.record_code || item.pin_key) + ')</span></div>' +
          '<span class="' + kindPillClass(item.flag_kind) + '">' + esc(kindLabel(item.flag_kind)) + '</span>' +
        '</div>' +
        '<div class="wp-reason">' + esc(item.reason) + '</div>' +
        '<div class="wp-meta">Suggested spot: ' + esc(formatDistance(item.distance_m)) + (srcLine ? ' · ' + esc(srcLine) : '') + '</div>' +
        '<div class="wp-actions">' +
          (item.suggested_lat != null && item.suggested_lon != null
            ? '<button type="button" class="wp-btn wp-btn-primary wp-move-btn">Move here</button>'
            : '') +
          '<button type="button" class="wp-btn wp-correct-btn">It\u2019s correct</button>' +
        '</div>';

      const moveBtn = row.querySelector(".wp-move-btn");
      if (moveBtn) moveBtn.addEventListener("click", () => moveItemHere(item));
      row.querySelector(".wp-correct-btn").addEventListener("click", () => confirmItemCorrect(item));
      list.append(row);
    });
    updateAllAdminBadges();
  }

  async function moveItemHere(item) {
    $("wpStatusMsg").textContent = "Moving " + item.name + " and running recheck...";
    try {
      const res = await api("/admin/wrong-position/" + encodeURIComponent(item.id) + "/move", {
        method: "POST",
        body: { lat: item.suggested_lat, lon: item.suggested_lon },
      });
      $("wpStatusMsg").textContent = (res && res.recheck_summary) || "Moved pin.";
      await loadWrongPositionData(true);
      renderWrongPosition();
    } catch (e) {
      $("wpStatusMsg").textContent = "Could not move that pin.";
    }
  }

  async function confirmItemCorrect(item) {
    $("wpStatusMsg").textContent = "Marking " + item.name + " as correct...";
    try {
      await api("/admin/wrong-position/" + encodeURIComponent(item.id) + "/correct", {
        method: "POST",
        body: {},
      });
      $("wpStatusMsg").textContent = item.name + " marked correct and suppressed from future flags.";
      await loadWrongPositionData(true);
      renderWrongPosition();
    } catch (e) {
      $("wpStatusMsg").textContent = "Could not save that confirmation.";
    }
  }

  async function answerRamp(itemId, answer) {
    $("wpStatusMsg").textContent = "Saving answer...";
    try {
      const res = await api("/admin/wrong-position/ramp/" + encodeURIComponent(itemId) + "/answer", {
        method: "POST",
        body: { answer },
      });
      if (res && res.switched_to_auto) {
        $("wpStatusMsg").textContent = "Two clean rounds reached. Mode switched to Automatic.";
      } else {
        $("wpStatusMsg").textContent = "Answer saved.";
      }
      await loadWrongPositionData(true);
      renderWrongPosition();
    } catch (e) {
      $("wpStatusMsg").textContent = "Could not save that answer.";
    }
  }

  async function undoSingleMove(moveId) {
    $("wpStatusMsg").textContent = "Undoing move...";
    try {
      await api("/admin/wrong-position/moves/" + encodeURIComponent(moveId) + "/undo", { method: "POST", body: {} });
      $("wpStatusMsg").textContent = "Move undone and previous spot restored.";
      await loadWrongPositionData(true);
      renderWrongPosition();
    } catch (e) {
      $("wpStatusMsg").textContent = "Could not undo that move.";
    }
  }

  async function undoWholeRun(runId) {
    $("wpStatusMsg").textContent = "Undoing entire run...";
    try {
      const res = await api("/admin/wrong-position/runs/" + encodeURIComponent(runId) + "/undo", { method: "POST", body: {} });
      $("wpStatusMsg").textContent = "Undid run (" + Number(res && res.reverted_count || 0) + " pins restored).";
      await loadWrongPositionData(true);
      renderWrongPosition();
    } catch (e) {
      $("wpStatusMsg").textContent = "Could not undo that run.";
    }
  }

  async function openWrongPositionList() {
    if (!admin()) return;
    ensureWrongPositionScreen();
    $("wrongPositionScreen").hidden = false;
    $("wpStatusMsg").textContent = "";
    $("wpList").innerHTML = '<div class="wp-empty">Loading Wrong Position items...</div>';
    try {
      await loadWrongPositionData(true);
      renderWrongPosition();
    } catch (e) {
      $("wpList").innerHTML = '<div class="wp-empty">Could not load Wrong Position items.</div>';
    }
  }

  function closeWrongPositionList() {
    if ($("wrongPositionScreen")) $("wrongPositionScreen").hidden = true;
  }

  function syncWrongPositionMenu() {
    buildAdminSubmenu();
    const on = admin();
    if (on && !wpData && !wpLoading && !wpLoadTried) {
      wpLoadTried = true;
      refreshAllAdminSubCounts().catch(() => {});
    }
    if (!on) {
      wpData = null;
      wpLoadTried = false;
      wpExpanded = false;
      const sub = $("menuAdminSubmenu");
      if (sub) sub.hidden = true;
      const btn = $("menuAdminInvites");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
    updateAllAdminBadges();
  }

  window.openWrongPositionList = openWrongPositionList;
  window.closeWrongPositionList = closeWrongPositionList;
  window.syncWrongPositionAdminBadges = updateAllAdminBadges;

  // Hook into existing auth/menu lifecycle cleanly
  if (typeof syncAdminPendingBadges === "function") {
    const origSync = syncAdminPendingBadges;
    window.syncAdminPendingBadges = function () {
      origSync.apply(this, arguments);
      updateAllAdminBadges();
    };
  }
  if (typeof openAppMenu === "function") {
    const origOpen = openAppMenu;
    window.openAppMenu = function () {
      syncWrongPositionMenu();
      return origOpen.apply(this, arguments);
    };
  }
  if (typeof setRole === "function") {
    const origSetRole = setRole;
    window.setRole = function () {
      const r = origSetRole.apply(this, arguments);
      syncWrongPositionMenu();
      return r;
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(syncWrongPositionMenu, 0);
  });
  if (document.readyState !== "loading") {
    setTimeout(syncWrongPositionMenu, 0);
  }
})();
