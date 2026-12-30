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
  showMap.addEventListener("click", () => setPinsDrawer(false));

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
      position: sticky; bottom: 0; z-index: 29;
      margin: 8px -12px 0; padding: 10px 12px;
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
