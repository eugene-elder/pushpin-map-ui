#!/usr/bin/env python3
"""Regenerate held-review.json from the current held-item notes. Does not publish."""
import json, re
from pathlib import Path

ROOT = Path("/workspace/secondary-resweep")
OUT = Path("/workspace/pinmap-cluster/pushpin-map-ui/held-review.json")
REMOVED_BTBT_MARKERS = {
    "1024", "1002", "1003", "1004", "1005", "1006", "1010", "1011", "1012",
    "1013", "1014", "1015", "1016", "1020", "1021", "1022", "1025", "1028",
    "1029", "1030", "1031", "1033", "1034", "1036", "1037",
}

repo = json.loads((ROOT / "repo/pins.json").read_text())
coe = json.loads((ROOT / "repo/coe_parks.json").read_text())
manifest = json.loads((ROOT / "review-handoff/new-parks-manifest.json").read_text())
handoffs = json.loads((ROOT / "nightly-2026-12-29/pre-handoffs.json").read_text())["handoffs"]
fields = json.loads((ROOT / "staged-field-extraction/field-extraction-patch.json").read_text())["changes"]
corps_moves = json.loads((ROOT / "position-review/corps-moves.json").read_text())

pins_by_num = {str(p.get("number")): p for p in repo.get("pins") or []}
btbt_by_num = {str(p.get("number")): p for p in repo.get("btbt_pins") or []}
coe_by_id = {}
coe_by_code = {}
for p in coe.get("parks") or []:
    coe_by_id[str(p.get("id"))] = p
    if p.get("code"):
        coe_by_code[str(p.get("code"))] = p
manifest_by_key = {p.get("manifest_key"): p for p in manifest.get("pins") or []}
moves_by_code = {m.get("code"): m for m in corps_moves}

STATE_ABBR = {
    "Alabama":"AL","Alaska":"AK","Arizona":"AZ","Arkansas":"AR","California":"CA","Colorado":"CO",
    "Connecticut":"CT","Delaware":"DE","Florida":"FL","Georgia":"GA","Hawaii":"HI","Idaho":"ID",
    "Illinois":"IL","Indiana":"IN","Iowa":"IA","Kansas":"KS","Kentucky":"KY","Louisiana":"LA",
    "Maine":"ME","Maryland":"MD","Massachusetts":"MA","Michigan":"MI","Minnesota":"MN","Mississippi":"MS",
    "Missouri":"MO","Montana":"MT","Nebraska":"NE","Nevada":"NV","New Hampshire":"NH","New Jersey":"NJ",
    "New Mexico":"NM","New York":"NY","North Carolina":"NC","North Dakota":"ND","Ohio":"OH","Oklahoma":"OK",
    "Oregon":"OR","Pennsylvania":"PA","Rhode Island":"RI","South Carolina":"SC","South Dakota":"SD",
    "Tennessee":"TN","Texas":"TX","Utah":"UT","Vermont":"VT","Virginia":"VA","Washington":"WA",
    "West Virginia":"WV","Wisconsin":"WI","Wyoming":"WY",
}

def state_of(region, name=""):
    region = (region or "").strip()
    if region in STATE_ABBR:
        return STATE_ABBR[region]
    if len(region) == 2:
        return region.upper()
    m = re.search(r",\s*([A-Z]{2})\b", name or "")
    return m.group(1) if m else region

def routes_of(pin):
    ag = (pin or {}).get("access_geometry") or {}
    out = []
    for seg in ag.get("route_segments") or []:
        if str(seg.get("kind") or "").lower() != "approach":
            continue
        coords = seg.get("coords") or []
        if len(coords) < 2:
            continue
        step = max(1, len(coords) // 80)
        slim = coords[::step]
        if slim[-1] != coords[-1]:
            slim.append(coords[-1])
        out.append({
            "label": seg.get("label") or "Approach",
            "severity": seg.get("severity") or "",
            "coords": slim,
        })
    pads = []
    for pad in ag.get("pads") or []:
        coords = pad.get("coords") or []
        if len(coords) >= 3:
            pads.append({"label": pad.get("label") or "Site pad", "coords": coords})
    return out[:2], pads

def staged_new_park(manifest_key):
    meta = manifest_by_key.get(manifest_key)
    if not meta:
        return None, None
    folder = ROOT / (meta.get("source_folder") or "")
    anchor = meta.get("anchor")
    index = meta.get("index")
    path = folder / ("anchor-%s.json" % anchor)
    pin = None
    if path.exists():
        data = json.loads(path.read_text())
        ready = data.get("ready_pins") or []
        name = (meta.get("name") or "").strip().lower()
        pin = next((x for x in ready if (x.get("place") or "").lower().startswith(name[:16])), None)
        if pin is None and isinstance(index, int) and 0 <= index < len(ready):
            pin = ready[index]
    return meta, pin

def plain(text):
    text = text or ""
    text = re.sub(r"\((?:worker2|slip-audit)/[^)]+\)", "", text)
    text = re.sub(r"/workspace/\S+", "", text)
    text = re.sub(r"\bPR #\d+\b", "", text)
    text = re.sub(r"\bD1\b", "saved", text)
    text = re.sub(r"\s+", " ", text).strip(" ;")
    return text

items = []

def add(item):
    items.append(item)

held = (ROOT / "cos-approved/held-for-eugene.md").read_text().splitlines()
section = ""
for line in held:
    if line.startswith("## "):
        section = line
        continue
    if section.startswith("## Section C") and line.startswith("- HOLD "):
        body = line[len("- HOLD "):]
        btbt = body.startswith("BTBT ")
        m = re.match(r"(?:BTBT )?(\d+)\s+(.+?\)):\s+(.*)$", body) or re.match(r"(?:BTBT )?(\d+)\s+(.*?):\s+(.*)$", body)
        if not m:
            print("UNPARSED MISPLACED", line[:160])
            continue
        num, name, reason = m.group(1), m.group(2).strip(), m.group(3).strip()
        pin = (btbt_by_num if btbt else pins_by_num).get(num)
        routes, pads = routes_of(pin)
        code = ("BTBT " + num) if btbt else num
        add({
            "id": "misplaced-" + ("btbt-" if btbt else "") + num,
            "code": code,
            "name": name,
            "state": state_of((pin or {}).get("region"), name),
            "type": "misplaced pin",
            "reason": plain(reason),
            "lat": (pin or {}).get("lat"),
            "lon": (pin or {}).get("lon"),
            "routes": routes,
            "pads": pads,
            "live": {"label": "Live now", "lat": (pin or {}).get("lat"), "lon": (pin or {}).get("lon")},
            "proposed": None,
        })
    elif section.startswith("## Section A") and line.startswith("- HOLD "):
        body = line[len("- HOLD "):]
        m = re.match(r"(A\d+)\s+(.*?)\s+\(([^)]+)\),\s+(.*?):\s+(.*)$", body)
        if not m:
            print("UNPARSED NEW", line[:180])
            continue
        code, name, key, place, reason = m.groups()
        name = name.replace("*", "").strip()
        meta, pin = staged_new_park(key)
        routes, pads = routes_of(pin)
        st = (meta or {}).get("state") or state_of("", place)
        lat = (pin or meta or {}).get("lat")
        lon = (pin or meta or {}).get("lon")
        add({
            "id": "new-" + code,
            "code": code,
            "name": name,
            "state": st,
            "type": "new park",
            "reason": plain(reason),
            "lat": lat,
            "lon": lon,
            "routes": routes,
            "pads": pads,
            "collection": "pins",
            "pin_key": str((pin or {}).get("number") or code),
            "apply_payload": {"kind": "new_park", "collection": "pins", "pin": pin or {"place": name, "region": st, "lat": lat, "lon": lon, "status": "confirmed"}},
            "live": None,
            "proposed": {"label": "Proposed new park", "lat": lat, "lon": lon},
        })
    elif section.startswith("## Section B") and (line.startswith("- HOLD ") or line.startswith("- RESTORE ") or line.startswith("- NOTE ")):
        kind = "HOLD" if line.startswith("- HOLD ") else ("RESTORE" if line.startswith("- RESTORE ") else "NOTE")
        body = line.split(" ", 2)[2]
        m = re.match(r"(\d+)\s+(.*?)(?:\s+\[([^\]]+)\])?:\s+(.*)$", body)
        if not m:
            print("UNPARSED FIELD", line[:180])
            continue
        num, name, field, reason = m.groups()
        pin = pins_by_num.get(num) or btbt_by_num.get(num)
        routes, pads = routes_of(pin)
        proposed = None
        live = None
        change = next((c for c in fields if str(c.get("pin_key")) == num), None)
        if field and change and isinstance(change.get("fields"), dict):
            spec = change["fields"].get(field)
            if spec is None and "." in field:
                spec = change["fields"].get(field.split(".")[0])
            if isinstance(spec, dict):
                before = spec.get("before")
                after = spec.get("after")
                live = {"label": "Live now", "text": before if isinstance(before, str) else json.dumps(before, ensure_ascii=False)}
                proposed = {"label": "Proposed change", "text": after if isinstance(after, str) else json.dumps(after, ensure_ascii=False)}
        if kind == "RESTORE":
            reason = "The saved notes have doubled letters inside words. The clean copy of the notes can be restored."
            live = {"label": "Live now", "text": "Notes with doubled letters"}
            proposed = {"label": "Proposed change", "text": "Restore the clean notes"}
        elif kind == "NOTE":
            reason = "The saved notes have the same doubled letters, and the clean copy reads correctly. Consider restoring the notes."
        add({
            "id": "field-" + num + "-" + (field or kind.lower()),
            "code": num,
            "name": name.strip(),
            "state": state_of((pin or {}).get("region"), name),
            "type": "field edit",
            "reason": plain(reason),
            "field": field or "notes",
            "collection": "pins" if num in pins_by_num else "btbt_pins",
            "pin_key": str(num),
            "apply_payload": {"kind": "field_edit", "collection": "pins" if num in pins_by_num else "btbt_pins", "pin_key": str(num), "field": field or "notes", "value": (proposed or {}).get("text")},
            "lat": (pin or {}).get("lat"),
            "lon": (pin or {}).get("lon"),
            "routes": routes,
            "pads": pads,
            "live": live,
            "proposed": proposed,
        })
    elif section.startswith("## Section D") and line.startswith("- HOLD "):
        body = line[len("- HOLD "):]
        m = re.match(r"(C\d+)\s+(.*?)\s+\((staged|already live)\):\s+(.*)$", body)
        if not m:
            print("UNPARSED CORPS", line[:180])
            continue
        code, name, status, reason = m.groups()
        park = coe_by_code.get(code) or {}
        move = moves_by_code.get(code) or {}
        routes, pads = routes_of(park)
        add({
            "id": "corps-move-" + code,
            "code": code,
            "name": name.strip(),
            "state": park.get("state") or "",
            "type": "Corps move",
            "reason": plain(reason),
            "lat": move.get("new_lat") or park.get("lat"),
            "lon": move.get("new_lon") or park.get("lon"),
            "routes": routes,
            "pads": pads,
            "collection": "coe_parks",
            "pin_key": str(park.get("id") or code),
            "apply_payload": {"kind": "move_coe", "collection": "coe_parks", "park_id": str(park.get("id") or code), "code": code, "lat": move.get("new_lat"), "lon": move.get("new_lon")} if status == "staged" else None,
            "live": {"label": "Live now", "lat": move.get("old_lat"), "lon": move.get("old_lon")},
            "proposed": {"label": "Proposed move", "lat": move.get("new_lat"), "lon": move.get("new_lon")} if status == "staged" else None,
        })

def pin_lookup(num, btbt=False):
    return (btbt_by_num if btbt else pins_by_num).get(str(num))

p414 = pin_lookup(414)
routes, pads = routes_of(p414)
add({
    "id": "route-414",
    "code": "414",
    "collection": "pins",
    "pin_key": "414",
    "apply_payload": {"kind": "route", "collection": "pins", "pin_key": "414"},
    "name": "Starlite Camping Resort, Stevens, PA",
    "state": "PA",
    "type": "route",
    "reason": "Both proposed approaches use narrow rural roads with sharp turns, so they need a decision before they are used as big-rig routes.",
    "lat": (p414 or {}).get("lat"),
    "lon": (p414 or {}).get("lon"),
    "routes": routes,
    "pads": pads,
    "live": {"label": "Live now", "text": "Current approach routes"},
    "proposed": {"label": "Proposed change", "text": "Replacement approaches on narrow rural roads"},
})

p7 = pin_lookup(7)
routes, pads = routes_of(p7)
add({
    "id": "misplaced-7",
    "code": "7",
    "name": "Sand Hollow State Park",
    "state": "UT",
    "type": "misplaced pin",
    "reason": "COS flag withdrawn, needs Eugene's Keep",
    "lat": (p7 or {}).get("lat"),
    "lon": (p7 or {}).get("lon"),
    "routes": routes,
    "pads": pads,
    "live": {"label": "Live now", "lat": (p7 or {}).get("lat"), "lon": (p7 or {}).get("lon")},
    "proposed": None,
})

p35 = pin_lookup(35)
routes, pads = routes_of(p35)
add({
    "id": "misplaced-35",
    "code": "35",
    "name": (p35 or {}).get("place") or "Cypress Landing RV Park",
    "state": state_of((p35 or {}).get("region"), (p35 or {}).get("place") or ""),
    "type": "misplaced pin",
    "reason": "Both routes leave the entrance road and cross open ground toward a pin inside the park. The pin or the routes need a correction.",
    "lat": (p35 or {}).get("lat"),
    "lon": (p35 or {}).get("lon"),
    "routes": routes,
    "pads": pads,
    "live": {"label": "Live now", "lat": (p35 or {}).get("lat"), "lon": (p35 or {}).get("lon")},
    "proposed": None,
})

videos = [
    ("1003", "Circle RV Resort in El Cajon", "The video title names Circle RV Resort in El Cajon, but the description is empty, so it is not clear that the video shows this stop."),
    ("1012", "Cathedral Valley Campground", "The video shows Cathedral Valley Campground, reached by a long fire road, but it does not say whether an RV was used."),
    ("1013", "Grand Staircase-Escalante National Monument", "The video shows dispersed camping, but it does not identify an RV or HDT stop."),
]
for num, title, reason in videos:
    pin = pin_lookup(num, True)
    routes, pads = routes_of(pin)
    add({
        "id": "video-" + num,
        "code": "BTBT " + num,
        "name": (pin or {}).get("place") or title,
        "state": state_of((pin or {}).get("region"), (pin or {}).get("place") or ""),
        "type": "video",
        "reason": reason,
        "lat": (pin or {}).get("lat"),
        "lon": (pin or {}).get("lon"),
        "routes": routes,
        "pads": pads,
        "live": {"label": "Live now", "text": "Video is not yet added"},
        "proposed": {"label": "Proposed change", "text": title},
    })

for num in ["99", "114", "216", "220", "274", "278", "282"]:
    pin = pin_lookup(num)
    routes, pads = routes_of(pin)
    add({
        "id": "inside-" + num,
        "code": num,
        "name": (pin or {}).get("place") or ("Pin " + num),
        "state": state_of((pin or {}).get("region"), (pin or {}).get("place") or ""),
        "type": "misplaced pin",
        "reason": "The pin sits more than 80 feet inside the park, away from the RV entrance.",
        "lat": (pin or {}).get("lat"),
        "lon": (pin or {}).get("lon"),
        "routes": routes,
        "pads": pads,
        "live": {"label": "Live now", "lat": (pin or {}).get("lat"), "lon": (pin or {}).get("lon")},
        "proposed": None,
    })

add({
    "id": "new-B86",
    "code": "BTBT B86",
    "collection": "btbt_pins",
    "pin_key": "B86",
    "apply_payload": {"kind": "new_park", "collection": "btbt_pins", "pin": {"number": "B86", "place": "Universal Studios Florida", "region": "FL", "lat": 28.4743, "lon": -81.4678, "layer": "btbt"}},
    "name": "Universal Studios Florida",
    "state": "FL",
    "type": "new park",
    "reason": "The proposed pin is at the main visitor parking entrance between garages. Dedicated RV or bus parking could not be identified, and a nearby closed bridge is flagged.",
    "lat": 28.4743,
    "lon": -81.4678,
    "routes": [],
    "pads": [],
    "live": None,
    "proposed": {"label": "Proposed new park", "text": "Main visitor parking entrance"},
})

for label, num, btbt in [("BTBT 1001", "1001", True), ("BTBT 1018", "1018", True), ("96", "96", False)]:
    pin = pin_lookup(num, btbt)
    routes, pads = routes_of(pin)
    add({
        "id": "label-" + ("btbt-" if btbt else "") + num,
        "code": label,
        "collection": "btbt_pins" if btbt else "pins",
        "pin_key": str(num),
        "apply_payload": {"kind": "field_edit", "collection": "btbt_pins" if btbt else "pins", "pin_key": str(num), "field": "verification_label", "value": "Proposed verification label"},
        "name": (pin or {}).get("place") or label,
        "state": state_of((pin or {}).get("region"), (pin or {}).get("place") or ""),
        "type": "field edit",
        "reason": "A verification label was proposed. This is separate from confirming that a 70-foot or longer rig fits.",
        "lat": (pin or {}).get("lat"),
        "lon": (pin or {}).get("lon"),
        "routes": routes,
        "pads": pads,
        "live": {"label": "Live now", "text": "Current verification label"},
        "proposed": {"label": "Proposed change", "text": "Proposed verification label"},
    })

for h in handoffs:
    detail = h.get("detail") or {}
    code = detail.get("code") or h.get("pin_key")
    park = coe_by_id.get(str(h.get("pin_key"))) or coe_by_code.get(str(code)) or {}
    routes, pads = routes_of(park)
    question = plain(h.get("question") or detail.get("placement_reason") or "")
    name = park.get("name") or ""
    add({
        "id": "corps-decision-" + str(code),
        "code": code,
        "name": name.title() if name.isupper() else name,
        "state": park.get("state") or "",
        "type": "Corps move",
        "reason": question,
        "lat": h.get("lat") or park.get("lat"),
        "lon": h.get("lon") or park.get("lon"),
        "routes": routes,
        "pads": pads,
        "collection": "coe_parks",
        "pin_key": str(park.get("id") or h.get("pin_key") or code),
        "apply_payload": {"kind": "move_coe", "collection": "coe_parks", "park_id": str(park.get("id") or h.get("pin_key") or code), "code": code, "lat": detail.get("proposed_entrance_lat"), "lon": detail.get("proposed_entrance_lon")} if detail.get("proposed_entrance_lat") is not None else None,
        "live": {"label": "Live now", "lat": h.get("lat"), "lon": h.get("lon")},
        "proposed": {"label": "Proposed entrance", "lat": detail.get("proposed_entrance_lat"), "lon": detail.get("proposed_entrance_lon")} if detail.get("proposed_entrance_lat") is not None else None,
    })

def is_removed_btbt(it):
    code = str(it.get("code") or "")
    if code.startswith("BTBT "):
        num = code.split(" ", 1)[1].strip()
        return num in REMOVED_BTBT_MARKERS
    return False

def has_proposed_change(it):
    prop = it.get("proposed")
    if not prop:
        return False
    if isinstance(prop, dict):
        return bool(prop.get("text") or (prop.get("lat") is not None and prop.get("lon") is not None))
    return bool(str(prop).strip())

seen = set()
unique = []
for it in items:
    if it["id"] in seen:
        continue
    if is_removed_btbt(it):
        continue
    if not has_proposed_change(it):
        continue
    seen.add(it["id"])
    unique.append(it)

bad = []
for it in unique:
    blob = " ".join(str(it.get(k) or "") for k in ("reason", "name"))
    if re.search(r"/workspace|worker2|slip-audit|PR #|\.json|\.md|Site Builder|Chief of Staff", blob):
        bad.append((it["id"], it["reason"][:160]))

counts = {}
for it in unique:
    counts[it["type"]] = counts.get(it["type"], 0) + 1

payload = {
    "generated_from": "Current held review notes for December 29, 2026",
    "note": "Review list only. Opening or deciding an item here does not publish it.",
    "counts": counts,
    "total": len(unique),
    "items": unique,
}
OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
print("total", len(unique))
print(json.dumps(counts, indent=2))
print("missing coords", sum(1 for it in unique if it.get("lat") is None))
print("missing state", sum(1 for it in unique if not it.get("state")))
print("bad reasons", len(bad))
for b in bad[:15]:
    print(b)
print("routes present", sum(1 for it in unique if it.get("routes")))
