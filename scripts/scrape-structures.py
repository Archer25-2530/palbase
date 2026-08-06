import re, json, time, urllib.request
JOBS={"Kindling","Watering","Planting","Generating Electricity","Handiwork","Gathering",
      "Lumbering","Mining","Medicine Production","Cooling","Transporting","Farming"}
ROW=re.compile(r'<div class="d-flex justify-content-between p-2 align-items-center[^"]*">\s*<div>(.*?)</div>\s*<div>(.*?)</div>\s*</div>',re.S)
def strip(s): return re.sub(r'\s+',' ',re.sub(r'<[^>]+>','',s)).strip()
NAMES=["Campfire","Cooking Pot","Electric Kitchen","Large-Scale Stone Oven","Stone Pit",
 "Ore Mining Site","Ore Mining Site II","Logging Site","Primitive Furnace","Improved Furnace",
 "Electric Furnace","Gigantic Furnace","Ancient Furnace","Mill","Crusher","Primitive Workbench",
 "Production Assembly Line","Production Assembly Line II","Ancient Material Synthesizer",
 "Ancient Workbench","Power Generator","Large Power Generator","Ancient Power Generator",
 "Cooler Box","Refrigerator","Medieval Medicine Workbench","Electric Medicine Workbench",
 "Berry Plantation","Wheat Plantation","Ranch","Pal Labor Research Lab","Monitoring Stand"]
out={}
for n in NAMES:
    try:
        req=urllib.request.Request("https://paldb.cc/en/"+n.replace(" ","_"),headers={"User-Agent":"Mozilla/5.0"})
        h=urllib.request.urlopen(req,timeout=25).read().decode("utf8","replace")
    except Exception as e:
        out[n]={"error":str(e)[:30]}; continue
    d={"jobs":[],"workerMax":None,"typeUI":None,"speedRate":None,"onlyOne":False,"techLevel":None}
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
    out[n]=d
    print(f"{n:30} | {str(d['jobs'])[:70]:70} | wMax={d['workerMax']} one={d['onlyOne']} spd={d['speedRate']} UI={d['typeUI']}")
    time.sleep(0.4)
json.dump(out,open("authoritative.json","w"),indent=1)

# Usage: python scripts/scrape-structures.py
#
# Writes authoritative.json next to itself. Reconcile by hand into
# data/structures.json — this deliberately does NOT overwrite the curated
# table, because ids, categories, and workload values are editorial.
#
# The distinction this script exists to preserve: a structure's "Workload"
# row is the Handiwork cost to BUILD it and is the same for everything. The
# operating requirement is a separate row naming the work suitability, or —
# for the Ancient structures, which have no such row — the game's own
# TypeUIDisplay field (Deforest_Mining, Refine, Product_Repair).
