/* Preview only: panel opening feedback, offscreen card rendering, and phone orientation. */
(function () {
  const $ = (id) => document.getElementById(id);
  const toggle = $("pinsDrawerToggle");
  const drawer = $("pinsDrawer");
  if (!toggle || !drawer) return;

  const style = document.createElement("style");
  style.textContent = [
    "#pinsDrawer #list{contain:layout style;}",
    "@supports (content-visibility:auto){#pinsDrawer #list > details.pin{content-visibility:auto;contain-intrinsic-size:auto 110px;}}",
    "#previewPanelBusy{position:fixed;inset:0;width:100%;height:100%;z-index:10001;background:#061a42;color:#fff;text-align:center;touch-action:none;}",
    "#previewPanelBusy[hidden],#previewRotatePhone[hidden]{display:none!important;}",
    "#previewPanelBusy .preview-busy-box{position:absolute;top:50%;left:50%;width:90%;max-width:560px;transform:translate(-50%,-50%);}",
    "#previewPanelBusy .preview-busy-spinner{width:84px;height:84px;margin:0 auto 26px;border-radius:50%;border:10px solid rgba(255,255,255,.28);border-top-color:#ffb000;animation:mapLoadSpin .9s linear infinite;-webkit-animation:mapLoadSpin .9s linear infinite;will-change:transform;}",
    "#previewPanelBusy p{font-size:2rem;line-height:1.25;font-weight:900;color:#fff;margin:0 0 22px;}",
    "@media(max-width:480px){#previewPanelBusy p{font-size:1.6rem;}}",
    "#previewRotatePhone{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;box-sizing:border-box;padding:20px max(24px,env(safe-area-inset-right)) 20px max(24px,env(safe-area-inset-left));background:var(--bg,#fff);color:var(--ink,#0a0f1c);text-align:center;touch-action:none;overscroll-behavior:contain;}",
    "#previewRotatePhone svg{width:72px;height:72px;color:var(--link,#0b3d91);}",
    "#previewRotatePhone p{margin:0;max-width:540px;font-size:1.5rem;line-height:1.3;font-weight:800;}",
    "@media(orientation:landscape) and (max-height:499px) and (pointer:coarse){#previewRotatePhone:not([data-exempt]){display:flex;}}",
    "@media(orientation:portrait){#previewRotatePhone{display:none!important;}}"
  ].join("\n");
  document.head.append(style);

  const busyOverlay = document.createElement("div");
  busyOverlay.id = "previewPanelBusy";
  busyOverlay.hidden = true;
  busyOverlay.setAttribute("role", "status");
  busyOverlay.setAttribute("aria-live", "polite");
  busyOverlay.innerHTML = '<div class="preview-busy-box"><div class="preview-busy-spinner" aria-hidden="true"></div><p>Please wait…</p></div>';
  document.body.append(busyOverlay);

  let busy = false;
  let generation = 0;
  let timer = 0;
  let completedAt = 0;
  let lastOpenWasSlow = false;
  let startedAt = 0;

  function showBusy() {
    if (!busy) return;
    busyOverlay.hidden = false;
  }
  function finish() {
    busy = false;
    clearTimeout(timer);
    timer = 0;
    busyOverlay.hidden = true;
    toggle.removeAttribute("aria-busy");
    drawer.removeAttribute("aria-busy");
    completedAt = performance.now();
    lastOpenWasSlow = completedAt - startedAt > 150;
  }
  function afterPaint(fn) {
    let done = false;
    const run = () => { if (done) return; done = true; fn(); };
    requestAnimationFrame(() => setTimeout(run, 0));
    // Background tabs may suspend animation frames.
    setTimeout(run, 1200);
  }

  const originalSetPinsDrawer = setPinsDrawer;
  setPinsDrawer = function (open) {
    if (!open && busy) {
      generation++;
      finish();
    }
    return originalSetPinsDrawer.apply(this, arguments);
  };

  function beginOpening(after) {
    busy = true;
    startedAt = performance.now();
    const gen = ++generation;
    toggle.setAttribute("aria-busy", "true");
    drawer.setAttribute("aria-busy", "true");
    timer = setTimeout(showBusy, 150);

    const expensive = !!pinListDirty && !!DATA && allPins().length > 40;

    function openNow() {
      if (!busy || gen !== generation) return;
      try {
        originalSetPinsDrawer(true);
      } catch (e) {
        finish();
        throw e;
      }
      afterPaint(() => {
        if (gen === generation && busy) finish();
      });
    }

    if (expensive && lastOpenWasSlow) {
      // If opening is expected to take longer, paint the feedback before working.
      showBusy();
      afterPaint(openNow);
    } else {
      openNow();
    }
  }

  window.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    const isToggle = !!target.closest("#pinsDrawerToggle");

    if (busy) {
      if (isToggle || busyOverlay.contains(target) || target.closest("#dockFilters,#dockList")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
    }
    if (!isToggle) return;

    // A second tap queued during rendering can arrive just after the panel opens.
    if (completedAt && performance.now() - completedAt < 300 && pinsDrawerOpen) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (!pinsDrawerOpen) {
      e.preventDefault();
      e.stopImmediatePropagation();
      beginOpening();
    }
  }, true);


  // Account menu and Settings use the same loading screen.
  const menuBtn = $("appMenuBtn"), menuPanel = $("appMenuPanel");
  if (menuBtn && menuPanel) {
    let pending = null;

    function end(job) {
      if (!job || pending !== job) return;
      clearTimeout(job.timer);
      clearTimeout(job.fallback);
      pending = null;
      menuBtn.removeAttribute("aria-busy");
      if (!busy) busyOverlay.hidden = true;
    }

    function wrap(name, original) {
      return function () {
        if (pending) end(pending);
        const job = { name, timer: 0, fallback: 0, start: performance.now() };
        pending = job;
        menuBtn.setAttribute("aria-busy", "true");
        job.timer = setTimeout(() => {
          if (pending === job) busyOverlay.hidden = false;
        }, 150);
        job.fallback = setTimeout(() => end(job), 3000);
        try {
          const result = original.apply(this, arguments);
          const check = () => {
            if (pending !== job) return;
            if (name === "menu" && previewMenuControlsPending && !menuPanel.hidden) {
              setTimeout(check, 16);
            } else {
              afterPaint(() => end(job));
            }
          };
          afterPaint(check);
          return result;
        } catch (e) {
          end(job);
          throw e;
        }
      };
    }

    openAppMenu = wrap("menu", openAppMenu);
    openSettings = wrap("settings", openSettings);
    const originalCloseMenu = closeAppMenu;
    closeAppMenu = function () {
      if (pending && pending.name === "menu") end(pending);
      return originalCloseMenu.apply(this, arguments);
    };

    const originalCloseSettings = closeSettings;
    closeSettings = function () {
      if (pending && pending.name === "settings") end(pending);
      return originalCloseSettings.apply(this, arguments);
    };

    // Clear unfinished feedback when the app is hidden or restored.
    const release = () => {
      if (pending) end(pending);
    };
    document.addEventListener("visibilitychange", release);
    window.addEventListener("pageshow", release);

    window.addEventListener("click", (e) => {
      if (!pending) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      if (target.closest("#appMenuBtn") || (pending.name === "settings" && target.closest("#menuSettings")) || busyOverlay.contains(target)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
  }

  // Orientation: phones only. Use the physical screen as well as the viewport so
  // a landscape phone with an open keyboard remains detected consistently.
  const rotate = document.createElement("div");
  rotate.id = "previewRotatePhone";
  rotate.hidden = true;
  rotate.setAttribute("role", "alertdialog");
  rotate.setAttribute("aria-modal", "true");
  rotate.setAttribute("aria-label", "Turn your phone upright to use HDT Pin Map");
  rotate.tabIndex = -1;
  rotate.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4.5 10a7.5 7.5 0 0 1 12.8-4.5L20 8"/><path d="M20 3v5h-5"/><rect x="8" y="9" width="9" height="13" rx="2"/><path d="M12 19h1"/></svg><p>Turn your phone upright to use HDT Pin Map</p>';
  document.body.append(rotate);

  const coarse = window.matchMedia("(pointer: coarse)");
  let blocked = false;
  let previousFocus = null;
  const inertSaved = new Map();

  function isPhone() {
    if (!coarse.matches) return false;
    const sw = window.screen ? window.screen.width : window.innerWidth;
    const sh = window.screen ? window.screen.height : window.innerHeight;
    const screenShort = Math.min(sw || window.innerWidth, sh || window.innerHeight);
    return Math.min(window.innerWidth, window.innerHeight) < 500 && screenShort < 500
      || (Math.min(window.innerWidth, window.innerHeight) < 500 && /Android.+Mobile|iPhone|iPod/i.test(navigator.userAgent));
  }

  function updateOrientation() {
    const next = isPhone() && window.innerWidth > window.innerHeight;
    if (next) rotate.removeAttribute("data-exempt");
    else rotate.setAttribute("data-exempt", "");
    if (next === blocked) return;
    blocked = next;
    rotate.hidden = !next;
    if (next) {
      previousFocus = document.activeElement;
      Array.from(document.body.children).forEach((node) => {
        if (node === rotate || node.tagName === "SCRIPT" || node.tagName === "STYLE") return;
        inertSaved.set(node, node.inert);
        node.inert = true;
      });
      try { rotate.focus({ preventScroll: true }); } catch (_) {}
    } else {
      inertSaved.forEach((value, node) => { node.inert = value; });
      inertSaved.clear();
      if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === "function") {
        try { previousFocus.focus({ preventScroll: true }); } catch (_) {}
      }
      previousFocus = null;
    }
  }

  let locking = false;
  function lockPortrait() {
    if (locking) return;
    try {
      if (!isPhone()) return;
      const orientation = window.screen && window.screen.orientation;
      if (!orientation || typeof orientation.lock !== "function") return;
      locking = true;
      const result = orientation.lock("portrait");
      if (result && typeof result.then === "function") {
        result.then(() => { locking = false; }, () => { locking = false; });
      } else locking = false;
    } catch (_) { locking = false; }
  }

  updateOrientation();
  lockPortrait();
  window.addEventListener("resize", updateOrientation);
  window.addEventListener("orientationchange", updateOrientation);
  window.addEventListener("pageshow", () => { updateOrientation(); lockPortrait(); });
  if (window.screen && window.screen.orientation && window.screen.orientation.addEventListener) {
    window.screen.orientation.addEventListener("change", updateOrientation);
  }
  if (coarse.addEventListener) coarse.addEventListener("change", updateOrientation);
  else if (coarse.addListener) coarse.addListener(updateOrientation);
  document.addEventListener("fullscreenchange", () => { updateOrientation(); lockPortrait(); });
  document.addEventListener("pointerup", lockPortrait, { passive: true });
  window.addEventListener("keydown", (e) => {
    if (!blocked) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
})();
