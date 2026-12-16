# pushpin-map-ui
Public Pages shell. It contains no pin data and no secrets: it shows a key box, then loads data from a private repository using an access key the user pastes in their own browser.

US map (svg-us-map branch): base map from Natural Earth 1:50m vectors (public domain, naturalearthdata.com), Albers equal-area projection, inlined in index.html so the CSP needs no outside files. Pins are placed from each pin's lat/lon in the private data; the page itself holds no coordinates.
