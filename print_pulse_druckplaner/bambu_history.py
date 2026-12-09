"""Bambu Cloud history and durable, user-confirmed inventory color mappings."""
import datetime as dt
import json
import math
import re
import sqlite3
import logging
import time
import urllib.request
import urllib.error
import urllib.parse
import threading
from collections import defaultdict
from zoneinfo import ZoneInfo

LOCK = threading.Lock()
AUTH_LOCK = threading.Lock()
AUTH_LAST = {'request':0.,'verify':0.}
TZ = ZoneInfo("Europe/Berlin")
URL = "https://api.bambulab.com/v1/user-service/my/tasks"
DAY = 86400

def schema(db):
    db.executescript("""
      CREATE TABLE IF NOT EXISTS pp_bambu_jobs(
        id TEXT PRIMARY KEY, title TEXT NOT NULL, printer TEXT NOT NULL,
        ended INTEGER NOT NULL, status INTEGER NOT NULL, grams REAL,
        duration INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS pp_bambu_usage(
        job_id TEXT NOT NULL REFERENCES pp_bambu_jobs(id) ON DELETE CASCADE,
        color TEXT NOT NULL, material TEXT NOT NULL, grams REAL NOT NULL,
        PRIMARY KEY(job_id,color,material));
      CREATE INDEX IF NOT EXISTS pp_bambu_ended ON pp_bambu_jobs(ended);
      CREATE TABLE IF NOT EXISTS pp_bambu_color_map(
        color TEXT NOT NULL, material_key TEXT NOT NULL,
        filament_id INTEGER NOT NULL REFERENCES filament_spools(id) ON DELETE CASCADE,
        updated INTEGER NOT NULL, PRIMARY KEY(color,material_key));
      CREATE TABLE IF NOT EXISTS pp_bambu_color_ambiguous(
        color TEXT NOT NULL, material_key TEXT NOT NULL, PRIMARY KEY(color,material_key));
      CREATE TABLE IF NOT EXISTS pp_bambu_color_ignored(
        color TEXT NOT NULL, material_key TEXT NOT NULL, PRIMARY KEY(color,material_key));
      CREATE TABLE IF NOT EXISTS pp_bambu_job_color_map(
        job_id TEXT NOT NULL REFERENCES pp_bambu_jobs(id) ON DELETE CASCADE,
        color TEXT NOT NULL, material_key TEXT NOT NULL,
        filament_id INTEGER NOT NULL REFERENCES filament_spools(id) ON DELETE CASCADE,
        updated INTEGER NOT NULL, PRIMARY KEY(job_id,color,material_key));
      CREATE TABLE IF NOT EXISTS pp_model_notes(
        id INTEGER PRIMARY KEY AUTOINCREMENT, listing_id TEXT NOT NULL,
        category TEXT NOT NULL, printer TEXT NOT NULL, text TEXT NOT NULL,
        created INTEGER NOT NULL, updated INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS pp_model_notes_listing ON pp_model_notes(listing_id);
      CREATE TABLE IF NOT EXISTS pp_model_equivalences(
        left_key TEXT PRIMARY KEY, right_key TEXT NOT NULL UNIQUE,
        left_color TEXT NOT NULL, right_color TEXT NOT NULL, label TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS pp_production_learning(
        title TEXT NOT NULL, cloud_printer TEXT NOT NULL, signature TEXT NOT NULL,
        group_key TEXT NOT NULL, printer TEXT NOT NULL, units INTEGER NOT NULL,
        kind TEXT NOT NULL, PRIMARY KEY(title,cloud_printer,signature));
      CREATE TABLE IF NOT EXISTS pp_production_queue(
        id INTEGER PRIMARY KEY AUTOINCREMENT, group_key TEXT NOT NULL,
        printer TEXT NOT NULL, label TEXT NOT NULL, qty INTEGER NOT NULL,
        allocations TEXT NOT NULL, state TEXT NOT NULL, started INTEGER NOT NULL,
        ended INTEGER, cloud_job TEXT UNIQUE, observed_qty INTEGER);
      CREATE TABLE IF NOT EXISTS pp_bambu_state(
        id INTEGER PRIMARY KEY CHECK(id=1), checked INTEGER NOT NULL,
        error TEXT NOT NULL, limited INTEGER NOT NULL);
    """)
    if "observed_qty" not in {r[1] for r in db.execute("PRAGMA table_info(pp_production_queue)")}:
        db.execute("ALTER TABLE pp_production_queue ADD COLUMN observed_qty INTEGER")

def number(v):
    try:
        n = float(v)
        return n if math.isfinite(n) and 0 < n <= 100000 else None
    except (ValueError,TypeError):
        return None

def stamp(v):
    try:
        d=dt.datetime.fromisoformat(str(v).replace("Z","+00:00"))
        if d.tzinfo is None: return 0
        return int(d.timestamp())
    except (ValueError,TypeError,OverflowError,OSError):
        return 0

def color(v):
    s=str(v or "").strip().lstrip("#").upper()
    return "#"+s[:6] if re.fullmatch(r"[0-9A-F]{6}(?:[0-9A-F]{2})?",s) else ""

def norm(v):
    return re.sub(r"[^a-z0-9+]","",str(v or "").lower())

def family(v):
    s=norm(v).removeprefix("generic")
    for x in ("petg","pla","abs","asa","tpu","pa","pc","hips","pva"):
        if s.startswith(x) or s.endswith(x): return x
    return s

def ingest(db, hits, now=None):
    """Update by cloud job ID; ignore unfinished tasks. No inventory mutations."""
    now=int(time.time()) if now is None else now
    count=0
    for task in hits:
        if not isinstance(task,dict):continue
        jid=str(task.get("id") or "")
        if not jid or len(jid)>100:continue
        status=task.get("status")
        if type(status) is not int or status not in (2,3):continue
        end,start=stamp(task.get("endTime")),stamp(task.get("startTime"))
        if not 0<end<=now+300 or not 0<start<=end:continue
        grams=number(task.get("weight")) if status==2 else None
        grouped=defaultdict(float)
        mappings=task.get("amsDetailMapping")
        if status==2 and isinstance(mappings,list):
            for m in mappings:
                if not isinstance(m,dict):continue
                g=number(m.get("weight"))
                if g is None:continue
                c=color(m.get("targetColor") or m.get("sourceColor"))
                material=str(m.get("targetFilamentType") or m.get("filamentType") or "").strip()[:80]
                grouped[c,material]+=g
        # Reject a conflicting split, not silently scale it or invent colors.
        mapped=sum(grouped.values())
        if grams and mapped>grams+max(2,grams*.05):
            grouped.clear()
            mapped=0
        if grams and grams-mapped>.01:
            grouped["",""]+=grams-mapped
        if not grams and mapped:grams=mapped
        db.execute("""INSERT INTO pp_bambu_jobs VALUES(?,?,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET title=excluded.title,printer=excluded.printer,
          ended=excluded.ended,status=excluded.status,grams=excluded.grams,duration=excluded.duration""",
          (jid,str(task.get("title") or "Druck")[:200],
           str(task.get("deviceName") or task.get("deviceModel") or "Bambu")[:100],
           end,status,grams,end-start))
        db.execute("DELETE FROM pp_bambu_usage WHERE job_id=?",(jid,))
        for (c,m),g in grouped.items():
            db.execute("INSERT INTO pp_bambu_usage VALUES(?,?,?,?)",(jid,c,m,g))
        count+=1
    return count

def match(c,m,spools,mappings=None):
    """Use a confirmed mapping first, otherwise exact RGB + unique material family."""
    c=color(c)
    if not c or not m:return None
    key=(c,norm(m))
    if mappings is not None and key in mappings:
        return next((f for f in spools if f["id"]==mappings[key]
                     and family(f["material"])==family(m)),None)
    candidates=[f for f in spools if color(f["color_hex"])==c and family(f["material"])==family(m)]
    return candidates[0] if len(candidates)==1 else None

def ignored_colors(db):
    return {(r["color"],r["material_key"]) for r in db.execute(
        "SELECT color,material_key FROM pp_bambu_color_ignored")}

def saved_mappings(db):
    mappings={(r["color"],r["material_key"]):r["filament_id"]
            for r in db.execute("SELECT color,material_key,filament_id FROM pp_bambu_color_map")}
    mappings.update({(r["color"],r["material_key"]):None for r in db.execute("SELECT color,material_key FROM pp_bambu_color_ambiguous")})
    mappings.update({key:None for key in ignored_colors(db)})
    return mappings

def job_mappings(db):
    return {(r["job_id"],r["color"],r["material_key"]):r["filament_id"]
            for r in db.execute("SELECT job_id,color,material_key,filament_id FROM pp_bambu_job_color_map")}

def resolve(jid,c,m,spools,mappings,overrides):
    key=(jid,c,norm(m))
    if key in overrides:
        f=next((x for x in spools if x["id"]==overrides[key] and family(x["material"])==family(m)),None)
        if f:return f,True
        # A stale explicit correction must not silently revert to a guess.
        return None,True
    return match(c,m,spools,mappings),False

def inventory(db):
    return [dict(r) for r in db.execute("SELECT * FROM filament_spools ORDER BY brand,material,color,id")]

def save_mapping(db,data):
    c=color(data.get("color_hex"))
    m=data.get("material")
    if not c or not isinstance(m,str) or not norm(m) or len(m)>80:
        raise ValueError("Für diese Drucke fehlt ein verwendbarer Farb- oder Materialcode.")
    key=norm(m)
    known=any(norm(r["material"])==key for r in db.execute(
        "SELECT DISTINCT material FROM pp_bambu_usage WHERE color=?",(c,)))
    if not known:raise ValueError("Diese Cloud-Farbe ist nicht in der Druckhistorie vorhanden.")
    action=data.get("action")
    if action=="ignore":
        db.execute("INSERT OR IGNORE INTO pp_bambu_color_ignored VALUES(?,?)",(c,key))
        return {"ok":True,"message":"Farbe ignoriert. Druckhistorie bleibt erhalten."}
    if action=="restore":
        db.execute("DELETE FROM pp_bambu_color_ignored WHERE color=? AND material_key=?",(c,key))
        return {"ok":True,"message":"Farbe wieder aktiviert."}
    if action in ("unmap","ambiguous"):
        db.execute("DELETE FROM pp_bambu_color_ignored WHERE color=? AND material_key=?",(c,key))
        db.execute("DELETE FROM pp_bambu_color_map WHERE color=? AND material_key=?",(c,key))
        db.execute("DELETE FROM pp_bambu_color_ambiguous WHERE color=? AND material_key=?",(c,key))
        if action=="ambiguous":
            db.execute("INSERT INTO pp_bambu_color_ambiguous VALUES(?,?)",(c,key))
            return {"ok":True,"message":"Wechselnde Farbe gespeichert. Einzelne Drucke bitte separat zuordnen."}
        return {"ok":True,"message":"Manuelle Zuordnung entfernt; Automatik wird erneut geprüft."}
    fid=data.get("filament_id")
    if type(fid) is not int:raise ValueError("Bitte eine Filamentfarbe aus deinem Lager auswählen.")
    row=db.execute("SELECT id,material FROM filament_spools WHERE id=?",(fid,)).fetchone()
    if not row or family(row["material"])!=family(m):
        raise ValueError("Die Filamentfarbe fehlt im Lager oder der Materialtyp passt nicht.")
    db.execute("DELETE FROM pp_bambu_color_ignored WHERE color=? AND material_key=?",(c,key))
    db.execute("DELETE FROM pp_bambu_color_ambiguous WHERE color=? AND material_key=?",(c,key))
    db.execute("""INSERT INTO pp_bambu_color_map VALUES(?,?,?,?)
        ON CONFLICT(color,material_key) DO UPDATE SET filament_id=excluded.filament_id,updated=excluded.updated""",
        (c,key,fid,int(time.time())))
    return {"ok":True,"message":"Farbe gespeichert. Auch die bisherige Historie wird neu zugeordnet."}

def usage_rows(db,since,until,with_job=False,job_id=None):
    """One reconciled set of grams per successful job, including unknown residuals."""
    def emit(rows):
        if not rows:return []
        first=rows[0]
        job_g=number(first["job_grams"])
        parts=[(color(r["color"]),str(r["material"] or ""),g)
               for r in rows if (g:=number(r["usage_grams"])) is not None]
        mapped=sum(x[2] for x in parts)
        if job_g and mapped>job_g+max(2,job_g*.05):
            parts=[];mapped=0
        # A small rounding discrepancy uses the more detailed split. A missing
        # split never removes a known total or invents a source color.
        if job_g and job_g-mapped>.00001:parts.append(("","",job_g-mapped))
        return [(first["id"],first["ended"],c,m,g) if with_job else (first["ended"],c,m,g) for c,m,g in parts]
    rows=[]
    for r in db.execute("""SELECT j.id,j.ended,j.grams AS job_grams,u.color,u.material,u.grams AS usage_grams
         FROM pp_bambu_jobs j LEFT JOIN pp_bambu_usage u ON u.job_id=j.id
         WHERE j.status=2 AND j.ended BETWEEN ? AND ? AND (? IS NULL OR j.id=?) ORDER BY j.id""",(since,until,job_id,job_id)):
        if rows and rows[0]["id"]!=r["id"]:
            yield from emit(rows)
            rows=[]
        rows.append(r)
    yield from emit(rows)

def assigned(db,since,until=None,spools=None,mappings=None,use_overrides=True):
    until=int(time.time()) if until is None else until
    spools=inventory(db) if spools is None else spools
    mappings=saved_mappings(db) if mappings is None else mappings
    overrides=job_mappings(db) if use_overrides else {}
    ignored=ignored_colors(db)
    groups=defaultdict(float)
    names={}
    for jid,_,c,m,g in usage_rows(db,since,until,with_job=True):
        f,corrected=resolve(jid,c,m,spools,mappings,overrides)
        key=(c,norm(m),f["id"] if f else None)
        groups[key]+=g
        names.setdefault(key,(m,f))
    result=[]
    for key,g in groups.items():
        c,k,fid=key
        m,f=names[key]
        result.append(dict(color_hex=c,material=m or "Unbekannt",grams=round(g,2),
             filament_id=fid,manual=(c,k) in mappings and mappings[c,k] is not None,
             ignored=fid is None and (c,k) in ignored,
             blocked=(c,k) in mappings and mappings[c,k] is None and (c,k) not in ignored,
             name=" · ".join((f["brand"],f["material"],f["color"])) if f else "Nicht eindeutig zugeordnet",
             display_hex=color(f["color_hex"]) if f else c,
             stock_qty=f["stock_qty"] if f else None,open_qty=f["open_qty"] if f else None,
             spool_g=f["spool_g"] if f else None,cart_qty=f["cart_qty"] if f else None,
             price_cents=f.get("price_cents") if f else None))
    return sorted(result,key=lambda r:-r["grams"])

def save_job_mapping(db,data):
    jid=data.get("job_id")
    c=color(data.get("color_hex"))
    m=data.get("material")
    if not isinstance(jid,str) or not jid or len(jid)>100 or not c or not isinstance(m,str) or not norm(m) or len(m)>80:
        raise ValueError("Druck oder Farb-/Materialcode ungültig.")
    key=norm(m)
    valid=any(rc==c and norm(rm)==key for _,rc,rm,_ in usage_rows(db,0,int(time.time()),job_id=jid))
    if not valid:raise ValueError("Diese Farbe gehört nicht zu diesem gespeicherten Druck.")
    if data.get("action")=="job-unmap":
        db.execute("DELETE FROM pp_bambu_job_color_map WHERE job_id=? AND color=? AND material_key=?",(jid,c,key))
        return {"ok":True,"message":"Einzelkorrektur entfernt."}
    fid=data.get("filament_id")
    row=db.execute("SELECT id,material FROM filament_spools WHERE id=?",(fid,)).fetchone() if type(fid) is int else None
    if not row or family(row["material"])!=family(m):
        raise ValueError("Bitte eine passende Lagerfarbe auswählen.")
    db.execute("""INSERT INTO pp_bambu_job_color_map VALUES(?,?,?,?,?)
        ON CONFLICT(job_id,color,material_key) DO UPDATE SET filament_id=excluded.filament_id,updated=excluded.updated""",
        (jid,c,key,fid,int(time.time())))
    return {"ok":True,"message":"Nur dieser Druck wurde korrigiert. Statistik und Einkauf sind aktualisiert."}

def jobs_page(db,offset=0,query=""):
    now=int(time.time())
    spools=inventory(db);mappings=saved_mappings(db);overrides=job_mappings(db)
    # Filter by title/printer, never embed user text in SQL syntax.
    pattern="%"+query.replace("\\","\\\\").replace("%","\\%").replace("_","\\_")+"%"
    rows=[dict(r) for r in db.execute("""SELECT * FROM pp_bambu_jobs
        WHERE ended<=? AND (title LIKE ? ESCAPE '\\' OR printer LIKE ? ESCAPE '\\')
        ORDER BY ended DESC,id DESC LIMIT 21 OFFSET ?""",(now,pattern,pattern,offset))]
    more=len(rows)>20;rows=rows[:20]
    for j in rows:
        parts={};j["colors"]=[]
        for _,c,m,g in usage_rows(db,0,now,job_id=j["id"]):
            key=(c,norm(m))
            if key not in parts:parts[key]=[c,m,0.]
            parts[key][2]+=g
        for c,m,g in parts.values():
            f,corrected=resolve(j["id"],c,m,spools,mappings,overrides)
            j["colors"].append(dict(color_hex=c,material=m,grams=round(g,2),
                filament_id=f["id"] if f else None,corrected=corrected,
                name=" · ".join((f["brand"],f["material"],f["color"])) if f else "Nicht zugeordnet",
                compatible_ids=[x["id"] for x in spools if c and m and family(x["material"])==family(m)]))
    choices=[dict(id=f["id"],name=" · ".join((f["brand"],f["material"],f["color"])),
                  internal_code=f.get("internal_code","")) for f in spools]
    return {"jobs":rows,"choices":choices,"offset":offset,"more":more}

def distance(a,b):
    if not a or not b:return 10**9
    return sum((int(a[i:i+2],16)-int(b[i:i+2],16))**2 for i in (1,3,5))

def mapping_overview(db,now=None):
    now=int(time.time()) if now is None else now
    spools=inventory(db)
    mappings=saved_mappings(db)
    rows=assigned(db,0,now,spools,mappings,use_overrides=False)
    actual=assigned(db,0,now,spools,mappings)
    actual_open=defaultdict(float)
    for r in actual:
        if r["filament_id"] is None:actual_open[r["color_hex"],norm(r["material"])]+=r["grams"]
    choices=[dict(id=f["id"],name=" · ".join((f["brand"],f["material"],f["color"])),
              material=f["material"],family=family(f["material"]),color_hex=color(f["color_hex"]),
              internal_code=f.get("internal_code","")) for f in spools]
    editable=[];unknown=0.
    for r in rows:
        c,m=r["color_hex"],r["material"]
        if not c or m=="Unbekannt":
            unknown+=r["grams"]
            continue
        compatible=[f for f in choices if f["family"]==family(m)]
        compatible.sort(key=lambda f:(distance(c,f["color_hex"]),f["name"].casefold()))
        editable.append(dict(color_hex=c,material=m,grams=r["grams"],filament_id=r["filament_id"],
                             name=r["name"],manual=r["manual"],blocked=r["blocked"],ignored=r["ignored"],
                             open_grams=round(actual_open[c,norm(m)],2),
                             candidate_ids=[f["id"] for f in compatible[:5]],
                             compatible_ids=[f["id"] for f in compatible]))
    return {"rows":editable,"choices":choices,"unknown_grams":round(unknown,2),
            "open_count":sum(r["open_grams"]>0 for r in editable if not r["ignored"]),
            "open_grams":round(sum(r["open_grams"] for r in editable if not r["ignored"]),2),
            "ignored_count":sum(r["ignored"] for r in editable)}

def dashboard(db,period,connected,stats,now=None):
    """One statistic: cloud usage when available, local receipts/empty-roll journal.
    Local manual print counters are preserved but never added to cloud jobs."""
    now=now or dt.datetime.now(TZ)
    if now.tzinfo is None:now=now.replace(tzinfo=TZ)
    end=int(now.timestamp())
    first=stats._period_start(period,now)
    since=int(first.timestamp()) if first else 0
    local=stats.summary(db,period,now)
    state=db.execute("SELECT * FROM pp_bambu_state WHERE id=1").fetchone()
    oldest=db.execute("SELECT MIN(ended) FROM pp_bambu_jobs").fetchone()[0]
    cloud_mode=bool(connected or oldest is not None)
    cloud=dict(connected=connected,checked=state["checked"] if state else 0,
               error=state["error"] if state else "",limited=bool(state["limited"]) if state else False,
               oldest=oldest,mode=cloud_mode)
    local["cloud"]=cloud
    local["manual_recorded_prints"]=local["recorded_prints"]
    if not cloud_mode:
        local["color_rows"]=[]
        local["failed_prints"]=0
        return local
    rows=assigned(db,since,end)
    total=sum(r["grams"] for r in rows)
    known_meter=known_cost=missing_meter=missing_price=priced_grams=0.
    by_material=defaultdict(lambda:{"grams":0.,"cost_eur":0.,"unpriced":False})
    colors={}
    for r in rows:
        g=r["grams"]
        material=r["material"]
        density=stats._density(material)
        if density:known_meter+=g/(math.pi*(stats.SPOOL_DIAMETER_MM/20)**2*100*density)
        else:missing_meter+=g
        m=by_material[material];m["grams"]+=g
        price,weight=r["price_cents"],r["spool_g"]
        if price is not None and weight and weight>0:
            cost=g*price/(100*weight);known_cost+=cost;priced_grams+=g;m["cost_eur"]+=cost
        else:missing_price+=g;m["unpriced"]=True
        key=("id",r["filament_id"]) if r["filament_id"] is not None else (r["color_hex"],norm(material))
        if key not in colors:
            label=r["name"] if r["filament_id"] is not None else (
                material+" "+r["color_hex"] if r["color_hex"] else "Ohne Farbcode")
            colors[key]={"name":label,"grams":0.,"color_hex":r["display_hex"],
                "filament_id":r["filament_id"],"stock_qty":r["stock_qty"],"open_qty":r["open_qty"]}
        colors[key]["grams"]+=g
    color_rows=sorted(colors.values(),key=lambda r:-r["grams"])
    for r in color_rows:r["grams"]=round(r["grams"],1)
    group=stats.chart_group(period)
    chart=defaultdict(float)
    for ended,_,_,grams in usage_rows(db,since,end):
        chart[stats._bucket(stats._date(ended),group)[0]]+=grams
    jobs=db.execute("""SELECT COUNT(*) AS n,
        COALESCE(SUM(CASE WHEN grams IS NULL THEN 1 ELSE 0 END),0) AS incomplete
        FROM pp_bambu_jobs WHERE status=2 AND ended BETWEEN ? AND ?""",(since,end)).fetchone()
    failed=db.execute("SELECT COUNT(*) FROM pp_bambu_jobs WHERE status=3 AND ended BETWEEN ? AND ?",(since,end)).fetchone()[0]
    local.update(printed_grams=round(total,2),roll_equivalents=round(total/1000,2),
        roll_reference_g=1000,meters_estimate=round(known_meter,1) if total-missing_meter>.00001 else None,
        meters_coverage_grams=round(total-missing_meter,2),missing_meter_grams=round(missing_meter,2),
        material_cost_eur=round(known_cost,2) if total and missing_price<.00001 else None,
        known_material_cost_eur=round(known_cost,2),priced_grams=round(priced_grams,2),
        unpriced_grams=round(missing_price,2),recorded_prints=jobs["n"],incomplete_prints=jobs["incomplete"],
        failed_prints=failed,unassigned_grams=round(sum(r["grams"] for r in rows if r["filament_id"] is None),2),
        by_material=[{"name":name,"grams":round(s["grams"],1),
            "cost_eur":None if s["unpriced"] else round(s["cost_eur"],2)}
            for name,s in sorted(by_material.items(),key=lambda kv:-kv[1]["grams"])],
        top_colors=[{"name":r["name"],"grams":r["grams"]} for r in color_rows[:5]],
        color_rows=color_rows,chart=stats.chart_buckets(period,now,chart,oldest),
        note="Bambu-Slicer-Schätzungen erfolgreicher Drucke; Kosten zum heutigen GLD. Keine doppelte manuelle Druckzählung.")
    return local

def calendar_since(days,now):
    day=dt.datetime.fromtimestamp(now,TZ).replace(hour=0,minute=0,second=0,microsecond=0)
    return int((day-dt.timedelta(days=days-1)).timestamp())

def summary(db,days,connected,now=None):
    now=int(time.time()) if now is None else now
    since=calendar_since(days,now)
    state=db.execute("SELECT * FROM pp_bambu_state WHERE id=1").fetchone()
    rows=[dict(r) for r in db.execute("SELECT * FROM pp_bambu_jobs WHERE ended BETWEEN ? AND ? ORDER BY ended DESC",(since,now))]
    colors=assigned(db,since,now)
    # Combine multiple cloud type labels matched to the same inventory color.
    combined=defaultdict(float)
    for r in colors:
        if r["filament_id"] is not None:combined[r["filament_id"]]+=r["grams"]
    oldest=db.execute("SELECT MIN(ended) FROM pp_bambu_jobs").fetchone()[0]
    for r in colors:
        r["reach_days"]=None
        if days>=7 and oldest and oldest<=since and r["filament_id"] is not None and r["spool_g"]:
            g=combined[r["filament_id"]]
            r["reach_days"]=round((r["stock_qty"]+.5*r["open_qty"])*r["spool_g"]*days/g,1) if g else None
    return dict(connected=connected,checked=state["checked"] if state else 0,
        error=state["error"] if state else "",limited=bool(state["limited"]) if state else False,
        oldest=oldest,days=days,finished=sum(r["status"]==2 for r in rows),
        failed=sum(r["status"]==3 for r in rows),grams=round(sum(r["grams"] for r in colors),2),
        unknown_weight=sum(r["status"]==2 and r["grams"] is None for r in rows),
        unassigned_grams=round(sum(r["grams"] for r in colors if r["filament_id"] is None),2),
        colors=colors,jobs=[{k:v for k,v in r.items() if k!="id"} for r in rows[:20]],
        mapping=mapping_overview(db,now))

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None

def auth_post(path,payload):
    opener=urllib.request.build_opener(NoRedirect())
    req=urllib.request.Request("https://api.bambulab.com/v1/user-service/user/"+path,
        data=json.dumps(payload).encode("utf-8"),headers={"Content-Type":"application/json",
        "Accept":"application/json","User-Agent":"Print-Pulse/0.14.36"},method="POST")
    try:
        with opener.open(req,timeout=10) as res:
            raw=res.read(65537)
        if len(raw)>65536:raise ValueError("Cloud-Antwort zu groß.")
        result=json.loads(raw)
    except urllib.error.HTTPError as e:
        if e.code==429:raise ValueError("Bambu begrenzt Anmeldeversuche. Bitte später erneut versuchen.") from None
        if e.code==400:raise ValueError("Bambu hat die Anmeldung abgelehnt. E-Mail bzw. Code prüfen.") from None
        raise ValueError("Bambu-Anmeldung derzeit nicht möglich.") from None
    except (OSError,ValueError):
        raise ValueError("Bambu-Anmeldung derzeit nicht erreichbar.") from None
    if not isinstance(result,dict):raise ValueError("Unbekannte Bambu-Anmeldeantwort.")
    return result

def clean_email(email):
    if not isinstance(email,str) or len(email)>254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+",email.strip()):
        raise ValueError("Bitte die E-Mail-Adresse des Bambu-Kontos eingeben.")
    return email.strip()

def auth_throttle(key,seconds):
    now=time.monotonic()
    if AUTH_LAST[key] and now-AUTH_LAST[key]<seconds:
        raise ValueError("Bitte kurz warten, bevor du es erneut versuchst.")
    AUTH_LAST[key]=now

def request_code(email):
    email=clean_email(email)
    with AUTH_LOCK:
        auth_throttle("request",60)
        result=auth_post("sendemail/code",{"email":email,"type":"codeLogin"})
    if result.get("success") is False or result.get("error"):
        raise ValueError("Bambu konnte keinen Code versenden.")

def verify_code(email,code):
    email=clean_email(email)
    if not isinstance(code,str) or not re.fullmatch(r"\d{6}",code):
        raise ValueError("Bitte den sechsstelligen E-Mail-Code eingeben.")
    with AUTH_LOCK:
        auth_throttle("verify",5)
        result=auth_post("login",{"account":email,"code":code})
    credential=result.get("accessToken")
    if not isinstance(credential,str) or not credential:
        raise ValueError("Code ungültig oder abgelaufen. Bitte erneut anfordern.")
    return credential

def fetch(token,limit_pages=3):
    """Bounded read-only requests, no redirects and no token in URLs/logs."""
    opener=urllib.request.build_opener(NoRedirect())
    hits=[]
    seen=set()
    cursor=None
    limited=False
    for page in range(limit_pages):
        params={"limit":50}
        if cursor:params["after"]=cursor
        req=urllib.request.Request(URL+"?"+urllib.parse.urlencode(params),headers={
            "Authorization":"Bearer "+token,"Accept":"application/json","User-Agent":"Print-Pulse/0.14.36"})
        try:
            with opener.open(req,timeout=10) as res:
                raw=res.read(4*1024*1024+1)
            if len(raw)>4*1024*1024:raise ValueError("Cloud-Antwort zu groß.")
            payload=json.loads(raw)
        except urllib.error.HTTPError as e:
            if e.code in (401,403):raise ValueError("Bambu-Anmeldung abgelaufen oder nicht berechtigt.") from None
            if e.code==429:raise ValueError("Bambu begrenzt Abrufe. Bitte später erneut versuchen.") from None
            raise ValueError("Bambu Cloud derzeit nicht erreichbar.") from None
        except (OSError,ValueError):
            raise ValueError("Bambu Cloud konnte nicht gelesen werden.") from None
        batch=payload.get("hits") if isinstance(payload,dict) else None
        if not isinstance(batch,list):raise ValueError("Unbekanntes Bambu-Antwortformat.")
        if not batch:break
        new=[r for r in batch if isinstance(r,dict) and str(r.get("id")) not in seen]
        if not new:
            limited=True
            break
        hits.extend(new)
        seen.update(str(r.get("id")) for r in new)
        cursor=str(new[-1].get("id") or "")
        total=payload.get("total")
        if len(batch)<50 or (type(total) is int and len(hits)>=total):break
        if not cursor or page+1>=limit_pages:
            limited=True
            break
        time.sleep(1)
    return hits,limited


# Production manager: independent order demand, shared reservations and explicit
# learning from real cloud jobs. This ledger never edits Etsy or stock quantities.
PRODUCTION_PRINTERS = ('H2D No1','H2D No2','P1S New','P1S Old','X2D','Snapmaker U1','A1','A1 mini')

def production_key(value):
    if not isinstance(value,str) or len(value)>500:
        raise ValueError('Ungültige Produktzuordnung.')
    try:
        parts=json.loads(value)
        if not isinstance(parts,list) or len(parts)!=3 or not all(isinstance(x,str) for x in parts) or not parts[0]:
            raise ValueError()
    except (ValueError,TypeError):
        raise ValueError('Ungültige Produktzuordnung.') from None
    return value

def production_int(value,limit=100000):
    if type(value) is not int or not 1<=value<=limit:
        raise ValueError('Ungültige Stückzahl.')
    return value

def production_signature(db,job_id):
    return json.dumps([[r['color'],r['material']] for r in db.execute(
        'SELECT color,material FROM pp_bambu_usage WHERE job_id=? ORDER BY color,material',(job_id,))
        if r['color'] and r['material']],ensure_ascii=False,separators=(',',':'))

def production_coverage(queue,raw):
    # A decrease in actual outstanding quantity absorbs prior planner coverage
    # instead of subtracting the same pieces again.
    total=sum(a['qty'] for a in queue)
    baseline=max((a['baseline'] for a in queue),default=raw)
    return max(0,total-max(0,baseline-raw))

def production_queue(db):
    result=[]
    for row in db.execute("SELECT * FROM pp_production_queue WHERE state IN ('active','finished','have') ORDER BY id"):
        item=dict(row)
        item['allocations']=json.loads(item['allocations'])
        result.append(item)
    return result

def production_history(db,connected=False):
    mappings={(r['title'],r['cloud_printer'],r['signature']):dict(r)
              for r in db.execute('SELECT * FROM pp_production_learning')}
    groups={}
    # Read local history only. Group by exact title, source printer and color/material
    # set. A changed color or ambiguous filename never silently inherits a mapping.
    for r in db.execute("""SELECT j.*,
        (SELECT json_group_array(json_array(c.color,c.material))
         FROM (SELECT color,material FROM pp_bambu_usage WHERE job_id=j.id
               AND color<>'' AND material<>'' ORDER BY color,material) c) AS signature
        FROM pp_bambu_jobs AS j ORDER BY ended DESC,id DESC LIMIT 5000"""):
        j=dict(r)
        sig=json.dumps(json.loads(j.pop('signature') or '[]'),ensure_ascii=False,separators=(',',':'))
        k=(j['title'],j['printer'],sig)
        if k not in groups:
            groups[k]={'id':j['id'],'title':j['title'],'cloud_printer':j['printer'],'signature':sig,
                       'ended':j['ended'],'success':0,'failed':0,'seconds':0,'grams':0.,'mapping':mappings.get(k)}
        g=groups[k]
        if j['status']==2:
            g['success']+=1
            g['seconds']+=j['duration']
            g['grams']+=j['grams'] or 0
            # Prefer a successful representative when assigning a model.
            if g['success']==1:g['id']=j['id']
        else:g['failed']+=1
    stats={}
    for g in groups.values():
        m=g['mapping']
        if not m or m['kind']!='business' or not g['success']:continue
        row=stats.setdefault(m['group_key'],{}).setdefault(m['printer'],{'success':0,'units':0,'seconds':0,'grams':0.})
        row['success']+=g['success'];row['units']+=g['success']*m['units']
        row['seconds']+=g['seconds'];row['grams']+=g['grams']
    state=db.execute('SELECT checked,error,limited FROM pp_bambu_state WHERE id=1').fetchone()
    return {'connected':connected,'sync':dict(state) if state else {},
            'learned':stats,
            'history':list(groups.values())[:300],
            'unmapped':sum(1 for g in groups.values() if not g['mapping'] and g['success']),
            'history_limited':len(groups)>300}

def model_equivalences(db):
    return [dict(r) for r in db.execute("SELECT * FROM pp_model_equivalences ORDER BY left_key")]


def mutate_equivalence(db,data):
    action=data.get("action")
    left=production_key(data.get("left_key"))
    if action=="unlink-model":
        db.execute("DELETE FROM pp_model_equivalences WHERE left_key=? OR right_key=?",(left,left))
        return
    right=production_key(data.get("right_key"))
    if json.loads(left)==json.loads(right) or data.get("confirmed") is not True:
        raise ValueError("Gleiche Ausführung, Größe, Farbe und Material ausdrücklich bestätigen.")
    # Exact scopes only. A scope cannot participate in two pairs or chains.
    for key in (left,right):
        lid,part,variant=json.loads(key)
        if variant=="*":raise ValueError("Bitte eine konkrete Ausführung wählen.")
        if not db.execute("SELECT 1 FROM stock_listings WHERE id=?",(lid,)).fetchone():
            raise ValueError("Modell nicht mehr vorhanden.")
        if part:
            valid=db.execute("SELECT 1 FROM pp_components WHERE id=? AND listing_id=?",(part,lid)).fetchone()
        else:
            valid=db.execute("SELECT 1 FROM stock_items WHERE id=? AND listing_id=?",(variant,lid)).fetchone()
        if not valid:raise ValueError("Ausführung nicht mehr vorhanden.")
        if db.execute("SELECT 1 FROM pp_model_equivalences WHERE left_key=? OR right_key=?",(key,key)).fetchone():
            raise ValueError("Ausführung ist bereits verknüpft. Zuerst bisherige Verknüpfung lösen.")
    colors=[data.get(k) for k in ("left_color","right_color")]
    if any(not isinstance(c,str) or len(c)>120 for c in colors):
        raise ValueError("Ungültige Farbe.")
    if all(colors) and colors[0]!=colors[1]:
        raise ValueError("Unterschiedliche Farben bleiben getrennt.")
    label=data.get("label")
    if not isinstance(label,str) or not label.strip() or len(label)>160:
        raise ValueError("Gemeinsamen Modellnamen eingeben.")
    db.execute("INSERT INTO pp_model_equivalences VALUES(?,?,?,?,?)",(left,right,*colors,label.strip()))


def production_overview(db,connected=False):
    queue=production_queue(db)
    try:
        history=production_history(db,connected)
    except (sqlite3.Error,ValueError,TypeError,KeyError):
        logging.getLogger(__name__).exception("Optionale Produktionshistorie konnte nicht gelesen werden")
        history={'connected':connected,'sync':{},'learned':{},'history':[],
                 'unmapped':None,'history_error':'Druckhistorie momentan nicht verfügbar.'}
    return {'queue':queue,'equivalences':model_equivalences(db),**history}

def production_mutate(db,data):
    action=data.get('action')
    if action in ('link-model','unlink-model'):
        return mutate_equivalence(db,data)
    if action=='map':
        job=db.execute('SELECT * FROM pp_bambu_jobs WHERE id=?',(str(data.get('job_id','')),)).fetchone()
        if not job or job['status']!=2:raise ValueError('Erfolgreichen Cloud-Druck auswählen.')
        kind=data.get('kind')
        if kind not in ('business','private','test'):raise ValueError('Druckart auswählen.')
        key=production_key(data.get('key')) if kind=='business' else ''
        printer=data.get('printer','')
        if kind=='business' and printer not in PRODUCTION_PRINTERS:raise ValueError('Drucker auswählen.')
        units=production_int(data.get('units'),1000) if kind=='business' else 0
        signature=production_signature(db,job['id'])
        db.execute("""INSERT INTO pp_production_learning VALUES(?,?,?,?,?,?,?)
            ON CONFLICT(title,cloud_printer,signature) DO UPDATE SET
            group_key=excluded.group_key,printer=excluded.printer,units=excluded.units,kind=excluded.kind""",
            (job['title'],job['printer'],signature,key,printer if kind=='business' else '',units,kind))
        return
    if action in ('finish','cancel'):
        ident=production_int(data.get('id'),2**31-1)
        state='finished' if action=='finish' else 'cancelled'
        allowed=('active',) if action=='finish' else ('active','finished','have')
        row=db.execute('SELECT state FROM pp_production_queue WHERE id=?',(ident,)).fetchone()
        if not row or row['state'] not in allowed:raise ValueError('Eintrag wurde bereits geändert.')
        db.execute('UPDATE pp_production_queue SET state=?,ended=? WHERE id=?',(state,int(time.time()),ident))
        return
    if action not in ('reserve','have'):raise ValueError('Unbekannte Produktionsaktion.')
    key=production_key(data.get('key'))
    qty=production_int(data.get('qty'),1000)
    printer=data.get('printer','') if action=='reserve' else ''
    if action=='reserve' and printer not in PRODUCTION_PRINTERS:raise ValueError('Drucker auswählen.')
    label=str(data.get('label',''))[:240]
    if not label:raise ValueError('Modell fehlt.')
    allocations=data.get('allocations')
    if not isinstance(allocations,list) or len(allocations)>200:raise ValueError('Ungültiger Bestellbedarf.')
    queue=production_queue(db)
    if action=='reserve' and any(r['state']=='active' and r['printer']==printer for r in queue):
        raise ValueError('Für diesen Drucker läuft bereits ein bestätigter Produktionsauftrag.')
    if not allocations and data.get('forecast') is not True:
        raise ValueError('Bestellpositionen fehlen.')
    if action=='reserve' and not allocations and any(r['group_key']==key and r['state']=='active' for r in queue):
        raise ValueError('Diese Nachproduktion ist bereits eingeplant.')
    checked=[]
    for a in allocations:
        if not isinstance(a,dict):raise ValueError('Ungültige Bestellposition.')
        rid=a.get('id')
        if not isinstance(rid,str) or not rid or len(rid)>500 or any(x['id']==rid for x in checked):
            raise ValueError('Ungültige Bestellposition.')
        n=production_int(a.get('qty'));raw=production_int(a.get('baseline'))
        prior=[x for q in queue for x in q['allocations'] if x['id']==rid]
        if n>raw-production_coverage(prior,raw):
            raise ValueError('Bedarf wurde inzwischen geändert. Bitte aktualisieren.')
        checked.append({'id':rid,'qty':n,'baseline':raw})
    if checked and sum(a['qty'] for a in checked)!=qty:raise ValueError('Stückzahlen stimmen nicht überein.')
    observed=data.get('observed_qty')
    if observed is not None:
        if action!='have' or production_int(observed,100000)<qty:
            raise ValueError('Die vorhandene Stückzahl passt nicht zur Bestätigung.')
    now=int(time.time())
    db.execute("""INSERT INTO pp_production_queue(group_key,printer,label,qty,allocations,state,started,ended,observed_qty)
        VALUES(?,?,?,?,?,?,?,?,?)""",(key,printer,label,qty,json.dumps(checked,ensure_ascii=False),
        'active' if action=='reserve' else 'have',now,None if action=='reserve' else now,observed))

def production_reconcile(db):
    # A cloud job must have an explicit learned mapping, exact confirmed plate
    # count, source printer and unique time window. Unknown jobs stay manual.
    active=[r for r in production_queue(db) if r['state']=='active']
    candidates={}
    for row in active:
        matches=[]
        for j in db.execute("""SELECT j.* FROM pp_bambu_jobs j
            WHERE j.status=2 AND j.ended>=? AND j.ended-j.duration>=?
            AND NOT EXISTS(SELECT 1 FROM pp_production_queue q WHERE q.cloud_job=j.id)""",
            (row['started'],row['started']-900)):
            signature=production_signature(db,j['id'])
            # Cloud metadata without color is not sufficient for auto-completion.
            if signature=='[]':continue
            m=db.execute("""SELECT * FROM pp_production_learning WHERE title=? AND cloud_printer=?
                AND signature=? AND kind='business'""",(j['title'],j['printer'],signature)).fetchone()
            if m and m['group_key']==row['group_key'] and m['printer']==row['printer'] and m['units']==row['qty']:
                matches.append(j)
        if len(matches)==1:candidates[row['id']]=matches[0]
    for ident,j in candidates.items():
        if sum(x['id']==j['id'] for x in candidates.values())!=1:continue
        db.execute("UPDATE pp_production_queue SET state='finished',ended=?,cloud_job=? WHERE id=? AND state='active'",
                   (j['ended'],j['id'],ident))


# Library uses confirmed mappings from durable history, not order demand,
# current availability, or an assumed printer assignment.
NOTE_CATEGORIES = ('proven','problem','improvement','general')

def model_filename(value):
    """Match complete names, ignoring only extension and separator differences."""
    value=str(value or '').strip()
    value=re.sub(r'\.(?:gcode\.3mf|3mf|gcode)$','',value,flags=re.I)
    return re.sub(r'[\s_-]+','_',value.casefold()).strip('_')

def model_printer_family(value):
    name=str(value or '').casefold()
    if 'a1 mini' in name or 'a1mini' in name:return 'a1 mini'
    for family in ('p1s','h2d','x2d','u1','a1'):
        if re.search(r'(?<![a-z0-9])'+family+r'(?![a-z0-9])',name):return family
    return ''

def model_link_index(db):
    """Read only explicitly saved links. Never download or modify the cloud file."""
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='config'").fetchone():return {}
    row=db.execute("SELECT value FROM config WHERE k='production_cloud_links'").fetchone()
    if not row:return {}
    try:links=json.loads(row[0])
    except (ValueError,TypeError):return {}
    if not isinstance(links,dict):return {}
    index=defaultdict(list)
    for key,url in links.items():
        try:
            group,printer=json.loads(key)
            lid,part,variant=json.loads(group)
            if not all(isinstance(v,str) for v in (lid,part,variant,printer,url)) or not lid:continue
            u=urllib.parse.urlsplit(url)
            if u.scheme!='https' or u.hostname not in ('icloud.com','www.icloud.com') or not u.path.startswith('/iclouddrive/'):continue
            name=model_filename(urllib.parse.unquote(u.fragment))
            family=model_printer_family(printer)
            if not name or not family:continue
            index[name].append((lid,family))
        except (ValueError,TypeError,AttributeError):continue
    return index

def model_name_tokens(value):
    """Normalize a product/file name without fuzzy spelling guesses."""
    import unicodedata
    value=unicodedata.normalize("NFKD",str(value or "").casefold())
    value="".join(c for c in value if not unicodedata.combining(c)).replace("ß","ss")
    return tuple(re.findall(r"[a-z0-9]+",value))


def model_name_index(db):
    """Catalog names and explicitly stored master files, for statistics only."""
    tables={r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    titles={}
    exact=defaultdict(set)
    if "stock_listings" in tables:
        for r in db.execute("SELECT id,title FROM stock_listings"):
            title=str(r["title"] or "")
            short=re.split(r"\s+[·–—|]\s+|,",title,maxsplit=1)[0]
            key=model_name_tokens(short)
            if key:titles[str(r["id"])]=key
    if "master_files" in tables:
        for r in db.execute("SELECT listing_id,filename,printer FROM master_files"):
            name=model_filename(r["filename"])
            family=model_printer_family(r["printer"])
            if name and family:exact[name,family].add(str(r["listing_id"]))
    # Generic component names (e.g. "Buch") do not prove a specific listing.
    parts=defaultdict(set)
    if "pp_components" in tables:
        for r in db.execute("SELECT listing_id,name FROM pp_components"):
            key=model_name_tokens(r["name"])
            if len(key)>=2:parts[key].add(str(r["listing_id"]))
    return titles,exact,parts


def model_name_match(job,names):
    if job["status"]!=2:return None
    titles,exact,parts=names
    filename=model_filename(job["title"])
    family=model_printer_family(job["printer"])
    master=exact.get((filename,family),set())
    if master:return next(iter(master)) if len(master)==1 else None
    # A known master on a different printer family is not a name fallback.
    if any(n==filename for n,p in exact):return None
    # Strip only common explicit filename markers and trailing printer family.
    tokens=list(model_name_tokens(filename))
    if tokens and tokens[0] in ("m","master"):tokens.pop(0)
    if tokens[-2:]==["a1","mini"]:tokens=tokens[:-2]
    elif tokens and tokens[-1] in ("p1s","h2d","x2d","u1","a1"):tokens.pop()
    if not tokens:return None
    tokens=tuple(tokens)
    # Exact or multiword leading name matches, no substring/fuzzy matching.
    matches={lid for lid,key in titles.items() if tokens==key or
             (len(key)>=2 and len("".join(key))>=8 and tokens[:len(key)]==key)}
    matches.update(lid for key,lids in parts.items()
                   if tokens==key or tokens[:len(key)]==key for lid in lids)
    if matches:return next(iter(matches)) if len(matches)==1 else None
    # Marco's files often use a distinctive short model name plus dimensions.
    # Require the leading word to occur in only one catalog title and reject
    # generic words. This remains a labelled inference, never a recipe.
    first=tokens[0]
    if len(first)<5 or first in {"modell","figur","dekor","deko","halter","master","standard","druck","plate","platte","test","schale","laterne","buch","box","dose","katze","geist","hase","baum"}:return None
    candidates={lid for lid,key in titles.items() if first in key}
    if len(candidates)==1:
        lid=next(iter(candidates))
        if titles[lid][0]==first:return lid
    return None


def model_auto_match(job,index):
    # No guesses from partial titles, private overrides, failures or ambiguous models.
    if job['status']!=2:return None
    family=model_printer_family(job['printer'])
    if not family:return None
    candidates={lid for lid,p in index.get(model_filename(job['title']),[]) if p==family}
    if len(candidates)!=1:return None
    return {'kind':'business','group_key':json.dumps([next(iter(candidates)),'','*']),
            'printer':job['printer'],'units':0}

def material_profiles(db,now=None):
    """Read-only estimates from complete, identified successful plates."""
    now=int(time.time()) if now is None else now
    mappings={(r["title"],r["cloud_printer"],r["signature"]):dict(r)
              for r in db.execute("SELECT * FROM pp_production_learning")}
    links=defaultdict(set)
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='config'").fetchone():
        try:
            values={r["k"]:json.loads(r["value"]) for r in db.execute(
                "SELECT k,value FROM config WHERE k IN ('production_cloud_links','production_cloud_profiles')")}
            for key,url in values.get("production_cloud_links",{}).items():
                try:
                    group,printer=json.loads(key)
                    lid,part,variant=json.loads(group)
                    if not lid or not all(isinstance(v,str) for v in (lid,part,variant,printer)):continue
                    u=urllib.parse.urlsplit(url)
                    if u.scheme!="https" or u.hostname not in ("icloud.com","www.icloud.com") or not u.path.startswith("/iclouddrive/"):continue
                    name=model_filename(urllib.parse.unquote(u.fragment))
                    fam=model_printer_family(printer)
                    units=values.get("production_cloud_profiles",{}).get(key,{}).get("units")
                    units=units if type(units) is int and 1<=units<=1000 else 0
                    if name and fam:links[name,fam].add((lid,part,variant,units))
                except (ValueError,TypeError,AttributeError):continue
        except (ValueError,TypeError,AttributeError):pass
    spools=inventory(db)
    colors=saved_mappings(db)
    overrides=job_mappings(db)
    jobs={r["id"]:dict(r) for r in db.execute(
        "SELECT * FROM pp_bambu_jobs WHERE status=2 AND ended<=? ORDER BY ended DESC LIMIT 5000",(now,))}
    usage=defaultdict(list)
    for jid,_,c,m,g in usage_rows(db,0,now,with_job=True):
        if jid in jobs:usage[jid].append((c,m,g))
    signatures=defaultdict(list)
    for r in db.execute("SELECT job_id,color,material FROM pp_bambu_usage WHERE color<>'' AND material<>'' ORDER BY color,material"):
        if r["job_id"] in jobs:signatures[r["job_id"]].append([r["color"],r["material"]])
    linked={r["cloud_job"]:dict(r) for r in db.execute(
        "SELECT cloud_job,group_key,printer,qty FROM pp_production_queue WHERE state='finished' AND cloud_job IS NOT NULL")}
    grouped={}
    for jid,j in jobs.items():
        sig=json.dumps(signatures[jid],ensure_ascii=False,separators=(",",":"))
        m=mappings.get((j["title"],j["printer"],sig))
        if m and m["kind"]!="business":continue
        confirmed=linked.get(jid)
        if confirmed:
            key,printer,units=confirmed["group_key"],confirmed["printer"],confirmed["qty"]
        elif m:
            key,printer,units=m["group_key"],m["printer"],m["units"]
        else:
            candidates=links.get((model_filename(j["title"]),model_printer_family(j["printer"])),set())
            if len(candidates)!=1:continue
            lid,part,variant,units=next(iter(candidates))
            key=json.dumps([lid,part,variant])
            printer=j["printer"]
        if type(units) is not int or not 1<=units<=1000:continue
        try:lid,part,variant=json.loads(key)
        except (ValueError,TypeError):continue
        if not lid or not usage[jid]:continue
        mats=defaultdict(float)
        for c,material,grams in usage[jid]:
            f,_=resolve(jid,c,material,spools,colors,overrides)
            if not f:break
            mats[f["id"]]+=grams
        else:
            if not mats or (part and len(mats)!=1):continue
            group=(lid,part,variant,printer,tuple(sorted(mats)))
            row=grouped.setdefault(group,{"listing_id":lid,"part_id":part,"variant":variant,
                "printer":printer,"prints":0,"units":0,"grams":defaultdict(float)})
            row["prints"]+=1
            row["units"]+=units
            for fid,g in mats.items():row["grams"][fid]+=g
    result=defaultdict(list)
    by_id={f["id"]:f for f in spools}
    for row in grouped.values():
        grams=[{"filament_id":fid,"color":by_id[fid]["color"],"material":by_id[fid]["material"],
                "grams":round(g/row["units"],5)} for fid,g in sorted(row["grams"].items())]
        result[row["listing_id"]].append({**row,"grams":grams,
            "grams_per_unit":round(sum(x["grams"] for x in grams),3)})
    return dict(result)


def model_library(db,now=None):
    now=int(time.time()) if now is None else now
    mappings={(r['title'],r['cloud_printer'],r['signature']):dict(r)
              for r in db.execute('SELECT * FROM pp_production_learning')}
    stats={}
    unmapped=0
    failed_unknown=0
    auto_matched=0
    link_index=model_link_index(db)
    name_index=model_name_index(db)
    name_matched=0
    # Failed cloud tasks often lack material data. Never invent a match from a
    # filename alone; report these separately from confirmed model statistics.
    for r in db.execute("""SELECT j.*,
        (SELECT json_group_array(json_array(c.color,c.material))
         FROM (SELECT color,material FROM pp_bambu_usage WHERE job_id=j.id
               AND color<>'' AND material<>'' ORDER BY color,material) c) AS signature
        FROM pp_bambu_jobs AS j WHERE ended<=? ORDER BY ended DESC""",(now,)):
        j=dict(r)
        sig=json.dumps(json.loads(j.pop('signature') or '[]'),ensure_ascii=False,separators=(',',':'))
        m=mappings.get((j['title'],j['printer'],sig))
        inferred=False
        if not m:
            m=model_auto_match(j,link_index)
            if m:auto_matched+=1
            elif model_filename(j["title"]) not in link_index:
                lid=model_name_match(j,name_index)
                if lid:
                    m={"kind":"business","group_key":json.dumps([lid,"","*"]),
                       "printer":j["printer"],"units":0}
                    name_matched+=1
                    inferred=True
        if not m:
            if j['status']==2:unmapped+=1
            else:failed_unknown+=1
            continue
        if m['kind']!='business':continue
        lid=json.loads(m['group_key'])[0]
        record=stats.setdefault(lid,{'periods':{},'last':0})
        if j['status']==2:record['last']=max(record['last'],j['ended'])
        for period in ('all','30','7'):
            if period!='all' and j['ended']<calendar_since(int(period),now):continue
            summary=record['periods'].setdefault(period,{'success':0,'failed':0,'units':0,
                'seconds':0,'grams':0.,'weighed':0,'printers':{},'last':0,'name_matched':0})
            printer=summary['printers'].setdefault(m['printer'],{'success':0,'failed':0})
            if j['status']==2:
                summary['success']+=1
                summary['last']=max(summary['last'],j['ended'])
                summary['name_matched']+=int(inferred)
                printer['success']+=1
                summary['units']+=m['units']
                summary['seconds']+=j['duration']
                if j['grams'] is not None:
                    summary['grams']+=j['grams']
                    summary['weighed']+=1
            else:
                summary['failed']+=1
                printer['failed']+=1
    notes={}
    for r in db.execute('SELECT * FROM pp_model_notes ORDER BY updated DESC,id DESC'):
        notes.setdefault(r['listing_id'],[]).append(dict(r))
    state=db.execute('SELECT checked,error,limited FROM pp_bambu_state WHERE id=1').fetchone()
    return {'models':stats,'notes':notes,'material_profiles':material_profiles(db,now),'unmapped':unmapped,'failed_unknown':failed_unknown,'auto_matched':auto_matched,'name_matched':name_matched,
            'sync':dict(state) if state else {}}

def model_note_mutate(db,data):
    action=data.get('action')
    listing=data.get('listing_id')
    if not isinstance(listing,str) or not listing.strip() or len(listing)>200:
        raise ValueError('Ungültiges Modell.')
    if action not in ('add','edit','delete'):raise ValueError('Unbekannte Notizaktion.')
    ident=None
    if action!='add':
        ident=production_int(data.get('id'),2**31-1)
        if not db.execute('SELECT 1 FROM pp_model_notes WHERE id=? AND listing_id=?',(ident,listing)).fetchone():
            raise ValueError('Notiz nicht gefunden oder bereits geändert.')
    if action=='delete':
        db.execute('DELETE FROM pp_model_notes WHERE id=? AND listing_id=?',(ident,listing))
        return
    category=data.get('category')
    printer=data.get('printer','')
    body=data.get('text')
    if category not in NOTE_CATEGORIES:raise ValueError('Kategorie auswählen.')
    if not isinstance(printer,str) or printer not in ('',*PRODUCTION_PRINTERS):
        raise ValueError('Ungültiger Drucker.')
    if not isinstance(body,str) or not body.strip() or len(body)>4000:
        raise ValueError('Bitte eine Notiz mit maximal 4000 Zeichen eingeben.')
    now=int(time.time())
    if action=='add':
        db.execute('INSERT INTO pp_model_notes(listing_id,category,printer,text,created,updated) VALUES(?,?,?,?,?,?)',
                   (listing,category,printer,body.strip(),now,now))
    else:
        db.execute('UPDATE pp_model_notes SET category=?,printer=?,text=?,updated=? WHERE id=? AND listing_id=?',
                   (category,printer,body.strip(),now,ident,listing))
