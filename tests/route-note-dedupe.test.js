const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function fn(html,name){
 const re=new RegExp("(^|\\n)function "+name+"\\(");
 const m=re.exec(html); if(!m) throw new Error("missing "+name);
 const s=m.index+(m[1]?1:0);
 const lineEnd=html.indexOf("\n",s);
 const first=html.slice(s,lineEnd);
 if(/\}\s*$/.test(first)) return first;
 const e=html.indexOf("\n}",s);
 return html.slice(s,e+2);
}
function load(html){
 const ctx={};
 vm.createContext(ctx);
 const names=["rcText","rcSentences","rcNorm","rcEscape","splitSentences","noteAbbrevAt","pinAccess","accessApproachSegments","neutralizeTurningRigPhrase","accessRouteSegments","isApproachSegment","cleanCoords","latLonPair","coord","collapseDuplicateRoadNames","routeTitleContains","routeTrimRepeatedTitle","routeSentenceIsInstruction","routeSentenceIsRoadList","approachRouteNotes","sharedApproachAdvice","approachRouteNoteForDisplay"];
 const ai=html.indexOf("const NOTE_ABBR"), ae=html.indexOf("function noteAbbrevAt",ai);
 let code=html.slice(ai,ae);
 for(const n of names){code+="\n"+fn(html,n);}
 vm.runInContext(code,ctx);
 return ctx;
}

const app = fs.readFileSync(path.join(__dirname, "..", "app.html"), "utf8");
const ctx = load(app);

function seg(note, extra = {}) {
  return {
    kind: "approach",
    label: "From I-40 Westbound (east side) via Safari Camp Road",
    highway: "I-40",
    direction: "westbound",
    coords: [[36.183965, -86.35803], [36.184417, -86.374994]],
    note,
    ...extra,
  };
}
function pin(type, notes) {
  const p = { access_geometry: { route_segments: notes.map((n) => typeof n === "string" ? seg(n) : n) } };
  if (type === "btbt") p.layer = "btbt";
  if (type === "corps") p.id = "COE-test";
  if (type === "draft") p.status = "draft";
  return p;
}
function display(p) {
  return ctx.accessRouteSegments(ctx.pinAccess(p)).map((s, i) => ctx.approachRouteNoteForDisplay(p, s, i));
}

test("pin 238 keeps the Lebanon exit and removes only the repeated highway opening", () => {
  for (const dir of ["westbound", "eastbound"]) {
    const s = seg("From I-40 " + dir + ", take the Lebanon exit and follow the frontage road to Safari Camp Road, then south to the KOA entrance.", {
      label: "From I-40 " + (dir === "westbound" ? "Westbound (east side)" : "Eastbound (west side)") + " via Safari Camp Road",
      direction: dir,
    });
    const p = pin("regular", [s, { ...s }]);
    const before = JSON.stringify(p);
    assert.deepEqual(Array.from(display(p)), Array(2).fill("Take the Lebanon exit and follow the frontage road to Safari Camp Road, then south to the KOA entrance."));
    assert.equal(JSON.stringify(p), before, "displaying a route must not change stored data");
  }
});

test("a route note is never empty when its source text has content", () => {
  const notes = [
    "From I-40 westbound.",
    "From I-40 Westbound (east side) via Safari Camp Road",
    "From I-40 Westbound (east side) via Safari Camp Road, ",
    "From I-40 westbound, take the Lebanon exit and follow the frontage road to the park.",
    "From the south: I-40 westbound.",
    "Watch for posted clearance and weight signs.",
    "Stop at the park entrance and follow the park's directions inside. Watch for posted clearance and weight signs.",
    "Turn left onto Camp Road.",
    "Exit 245.",
    "Camp Road.",
    "From US-29 to the southeast of the park, travel westbound.",
    "  Entrance on the right.  ",
    "...",
    "?",
  ];
  for (const type of ["regular", "corps", "btbt", "draft"]) {
    for (const note of notes) {
      for (const count of [1, 2, 3]) {
        const p = pin(type, Array.from({ length: count }, () => note));
        const shown = display(p);
        assert.equal(shown.length, count);
        shown.forEach((text) => assert.ok(text.trim().length > 0, type + ": emptied note " + JSON.stringify(note)));
      }
    }
    assert.deepEqual(Array.from(display(pin(type, ["", "   "]))), ["", ""]);
  }
});

test("shared turns, exits, and road lists stay on every route", () => {
  const routes = [
    seg("From the south: I-35 northbound, Exit 245 Bellingham Drive, Aus Tex Acres Lane. Turn left onto Camp Road. Watch for posted clearance and weight signs.", {
      label: "From the south: I-35 northbound, Exit 245", highway: "I-35", direction: "northbound",
    }),
    seg("From the southwest: I-35 northeastbound, Exit 244 Bellingham Drive, Aus Tex Acres Lane. Turn left onto Camp Road. Watch for posted clearance and weight signs.", {
      label: "From the southwest: I-35 northeastbound, Exit 244", highway: "I-35", direction: "northeastbound",
    }),
  ];
  for (const type of ["regular", "corps", "btbt", "draft"]) {
    const p = pin(type, routes);
    assert.deepEqual(Array.from(display(p)), [
      "Exit 245 Bellingham Drive, Aus Tex Acres Lane. Turn left onto Camp Road.",
      "Exit 244 Bellingham Drive, Aus Tex Acres Lane. Turn left onto Camp Road.",
    ]);
    assert.deepEqual(Array.from(ctx.sharedApproachAdvice(p)), ["Watch for posted clearance and weight signs."]);
  }
});

test("only identical duplicate road names are collapsed", () => {
  assert.equal(ctx.collapseDuplicateRoadNames("North 4950 East, East 100 North"), "North 4950 East, East 100 North");
  assert.equal(ctx.collapseDuplicateRoadNames("West White Oak Road, White Oak Road"), "West White Oak Road, White Oak Road");
  assert.equal(ctx.collapseDuplicateRoadNames("Via Camp Road, Camp Road, Main Street."), "Via Camp Road, Main Street.");
});

test("app.html and index.html use the same route note display", () => {
  assert.equal(fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8"), app);
});
