# pushpin-map-ui
Public Pages shell. It contains no pin data and no secrets: it shows a key box, then loads data from a private repository using an access key the user pastes in their own browser.

US map (svg-us-map branch): base map from Natural Earth 1:50m vectors (public domain, naturalearthdata.com), Albers equal-area projection, inlined in index.html so the CSP needs no outside files. Pins are placed from each pin's lat/lon in the private data; the page itself holds no coordinates.

Satellite fit-view images live in the private `eugene-elder/pushpin-map-data` repo. The page fetches `satellite/<filename>` through the PIN-authenticated Worker route `GET /satellite/<filename>` and shows the bytes as blob URLs.

## Driver reports, badges, and admin review
- Red Stay Away pins stay off the zoomed-out overview map. They appear after you zoom in to the close-up park view. Filtering Status to Stay Away only, searching for a Stay Away spot, or opening one from Admin review still shows that pin.
- **Report Stay Away** is in Pin Details and in Settings. Drivers confirm first, then check the 11-item HDT Stay Away list. Reports go to admin review before other drivers see them.
- If location is allowed, HDT Pin Map can quietly note a stop near an unverified park. It never asks on arrival, pin view, or Directions. After 12 hours and after the driver has left, it may ask for a quick Easy Fit / Tight / Stay Away report.
- **My Badges** shows the 17 HDT Driver Badges and progress.
- Admins get **Pending Driver Reports** with one-click Satellite review, plus a **Phone Verification Queue** with the 5-part park call script. The queue does not place calls.
- On desktop, Pin Details resize handles sit on the outer panel edge so they do not cover the vertical scrollbar.
- Numbered map cluster bubbles include Corps of Engineers parks by default. Hover or focus a numbered cluster to see Confirmed Fit, Unverified, Stay Away, and type/source counts. Lone pushpins do not show that breakdown. Uncheck COE Parks to leave Corps parks out.

## Deploy
- UI: merging to `main` publishes GitHub Pages (`app.html` / `index.html`). There is no checked-in Actions workflow beyond the automatic Pages build.
- Worker: `worker/` is the pinmap-service source. Merging to `main` does **not** deploy the Worker. After merge, run `npx wrangler deploy` from `worker/` with the existing `PIN`, `SESSION_SECRET`, and `GITHUB_TOKEN` secrets.
