import re, json, time, urllib.request
JOBS={"Kindling","Watering","Planting","Generating Electricity","Handiwork","Gathering",
      "Lumbering","Mining","Medicine Production","Cooling","Transporting","Farming"}
ROW=re.compile(r'<div class="d-flex justify-content-between p-2 align-items-center[^"]*">\s*<div>(.*?)</div>\s*<div>(.*?)</div>\s*</div>',re.S)
# The operating requirement and its level floor live in their own block, NOT
# in the work-suitability rows above. Missing this block is what made the
# three Ancient stations look like they had no requirement at all, and it is
# the only place the second suitability on a dual-requirement station appears.
# The block nests divs, so it is delimited by scanning forward to the recipe
# list rather than by a non-greedy close tag, which stops at the first inner
# </div> and silently yields nothing.
SUIT_MARK='class="RequiredSuitability'
SUIT_PAIR=re.compile(r'<a href="([^"]+)"><img[^>]*/></a>\s*<div class="bottom-right-text">(\d+)</div>',re.S)
# Some requirements are stated only in prose, with no icon in the block —
# the Ancient Power Generator's "and any level of Watering suitability".
PROSE=re.compile(r'(It r|R)equires Pals[^.]*\.')
def strip(s): return re.sub(r'\s+',' ',re.sub(r'<[^>]+>','',s)).strip()
NAMES=["Campfire","Cooking Pot","Electric Kitchen","Large-Scale Stone Oven","Stone Pit",
 "Ore Mining Site","Ore Mining Site II","Logging Site","Primitive Furnace","Improved Furnace",
 "Electric Furnace","Gigantic Furnace","Ancient Furnace","Mill","Crusher","Primitive Workbench",
 "Production Assembly Line","Production Assembly Line II","Ancient Material Synthesizer",
 "Ancient Workbench","Power Generator","Large Power Generator","Ancient Power Generator",
 "Cooler Box","Refrigerator","Medieval Medicine Workbench","Electric Medicine Workbench",
 "Berry Plantation","Wheat Plantation","Tomato Plantation","Lettuce Plantation",
 "Potato Plantation","Carrot Plantation","Onion Plantation",
 "Ranch","Pal Labor Research Lab","Monitoring Stand"]
out={}
for n in NAMES:
    try:
        req=urllib.request.Request("https://paldb.cc/en/"+n.replace(" ","_"),headers={"User-Agent":"Mozilla/5.0"})
        h=urllib.request.urlopen(req,timeout=25).read().decode("utf8","replace")
    except Exception as e:
        out[n]={"error":str(e)[:30]}; continue
    d={"jobs":[],"requiredSuitability":[],"prose":None,
       "workerMax":None,"typeUI":None,"speedRate":None,"onlyOne":False,"techLevel":None}
    si=h.find(SUIT_MARK)
    if si>=0:
        end=h.find('<div class="recipes"',si)
        block=h[si:end if end>0 else si+2500]
        d["requiredSuitability"]=[{"job":j.replace("_"," "),"level":int(v)}
                                  for j,v in SUIT_PAIR.findall(block)]
    for a,b in ROW.findall(h):
        la=strip(a); braw=b
        if la in JOBS:
            hasx = bool(re.search(r'x\s*<span', braw)) or strip(b).startswith('x')
            num = re.findall(r'(\d+)\s*$', strip(braw).replace('"',''))
            val = int(num[-1]) if num else None
            d["jobs"].append({"job":la, ("workAmount" if hasx else "requiredLevel"):val})
        elif la=="Worker Max": d["workerMax"]=int(strip(b)) if strip(b).isdigit() else None
        elif la=="TypeUIDisplay": d["typeUI"]=strip(b)
        elif la=="Speed Rate":
            try: d["speedRate"]=float(strip(b))
            except: pass
    t=re.sub(r'\s+',' ',re.sub(r'<[^>]+>',' ',h))
    d["onlyOne"]="only one Pal can be assigned" in t
    m=re.search(r'Technology\s*(\d+)',t)
    if m: d["techLevel"]=int(m.group(1))
    pm=PROSE.search(t)
    if pm: d["prose"]=pm.group(0).strip()
    out[n]=d
    req=", ".join(f"{r['job']}>={r['level']}" for r in d["requiredSuitability"]) or "-"
    print(f"{n:30} | {req:44} | wMax={d['workerMax']} one={d['onlyOne']} spd={d['speedRate']} UI={d['typeUI']}")
    if d["prose"]: print(f"{'':30} | prose: {d['prose']}")
    time.sleep(0.4)
json.dump(out,open("authoritative.json","w"),indent=1)

# Usage: python scripts/scrape-structures.py
#
# Writes authoritative.json to the working directory. Reconcile by hand into
# data/structures.json — this deliberately does NOT overwrite the curated
# table, because ids, categories, and workload values are editorial. Keep the
# snapshot: rename it into data/raw/structures_paldb_<date>.json alongside the
# other raw upstream files, so a later disagreement can be settled against
# what the source actually said on the day.
#
# The distinction this script exists to preserve: a structure's "Workload"
# row is the Handiwork cost to BUILD it and is the same for everything. The
# operating requirement is a separate row naming the work suitability, or —
# for the Ancient structures, which have no such row — the game's own
# TypeUIDisplay field (Deforest_Mining, Refine, Product_Repair).
#
# Three fields here are easy to skim past and each one has already been got
# wrong once. When reconciling, read them deliberately:
#
#   onlyOne  — the page text "only one Pal can be assigned". This is a real
#              worker cap even where Worker Max is absent, so `slots: 1` for
#              the Ancient Material Synthesizer IS sourced. Don't mark it
#              slotsSourced: false just because wMax came back None.
#   typeUI   — Deforest_Mining means the station accepts Lumbering OR Mining
#              for one seat. It is not two requirements. That distinction is
#              `jobRequirementMode` in data/structures.json; a station whose
#              jobs are alternatives must be "any", and only plantations
#              (three genuinely concurrent tasks) are "all".
#   requiredLevel — the number on a work-suitability row, as opposed to
#              workAmount which is the published work total (plantations
#              only). Everything publishes 1 except the Ancient Power
#              Generator at 6. It maps to `minimumSuitability` and the engine
#              enforces it as a hard gate, including against fixed
#              assignments — it is not a display hint.
