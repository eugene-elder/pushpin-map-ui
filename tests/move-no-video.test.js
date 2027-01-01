const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

for (const file of ["app.html", "index.html"]) {
  test(file + ": move progress panel excludes YouTube lookup", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    const start = html.indexOf("const MOVE_RECALC_STEPS = [");
    const list = html.slice(start, html.indexOf("];", start));
    const steps = Array.from(list.matchAll(/\["([^"]+)",/g), m => m[1]);
    assert.deepEqual(steps, ["satellite", "routes", "bridges", "railroads", "nearby"]);
    const panelStart = html.indexOf('id="movePinRecalcList"');
    assert.ok(panelStart >= 0);
    const panel = html.slice(panelStart, html.indexOf("</ol>", panelStart));
    const rows = Array.from(panel.matchAll(/data-step="([^"]+)"/g), m => m[1]);
    assert.deepEqual(rows, steps);
  });
}
