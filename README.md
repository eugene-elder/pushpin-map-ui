# pushpin-map-ui
Public Pages shell. It contains no pin data and no secrets: it shows a key box, then loads data from a private repository using an access key the user pastes in their own browser.

US map (svg-us-map branch): base map from Natural Earth 1:50m vectors (public domain, naturalearthdata.com), Albers equal-area projection, inlined in index.html so the CSP needs no outside files. Pins are placed from each pin's lat/lon in the private data; the page itself holds no coordinates.

Satellite fit-view images live in the private `eugene-elder/pushpin-map-data` repo. The page fetches `satellite/<filename>` through the PIN-authenticated Worker route `GET /satellite/<filename>` and shows the bytes as blob URLs.

## Deploy
- UI: merging to `main` publishes GitHub Pages (`app.html` / `index.html`). There is no checked-in Actions workflow beyond the automatic Pages build.
- Worker: `worker/` is the pinmap-service source. Merging to `main` does **not** deploy the Worker. After merge, run `npx wrangler deploy` from `worker/` with the existing `PIN`, `SESSION_SECRET`, and `GITHUB_TOKEN` secrets.
