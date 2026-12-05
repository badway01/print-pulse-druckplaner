"""Read-only Bambu Cloud history, kept apart from manually counted prints."""
import datetime as dt
import json
import math
import re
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
      CREATE TABLE IF NOT EXISTS pp_bambu_state(
        id INTEGER PRIMARY KEY CHECK(id=1), checked INTEGER NOT NULL,
        error TEXT NOT NULL, limited INTEGER NOT NULL);
    """)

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
    s=norm(v)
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

def match(c,m,spools):
    """An exact RGB and unambiguous material match only; no current AMS slot guesses."""
    if not c or not m:return None
    candidates=[f for f in spools if color(f["color_hex"])==c and family(f["material"])==family(m)]
    # A generic cloud type cannot distinguish different PLA formulations.
    return candidates[0] if len(candidates)==1 else None

def assigned(db,since,until=None):
    until=int(time.time()) if until is None else until
    spools=[dict(r) for r in db.execute("SELECT id,brand,material,color,color_hex,stock_qty,open_qty,spool_g,cart_qty FROM filament_spools")]
    groups=defaultdict(float)
    for r in db.execute("""SELECT u.color,u.material,SUM(u.grams) grams FROM pp_bambu_usage u
         JOIN pp_bambu_jobs j ON j.id=u.job_id WHERE j.status=2 AND j.ended BETWEEN ? AND ?
         GROUP BY u.color,u.material""",(since,until)):
        groups[r["color"],r["material"]]+=r["grams"]
    result=[]
    for (c,m),g in groups.items():
        f=match(c,m,spools)
        result.append(dict(color_hex=c,material=m or "Unbekannt",grams=round(g,2),
             filament_id=f["id"] if f else None,
             name=" · ".join((f["brand"],f["material"],f["color"])) if f else "Nicht eindeutig zugeordnet",
             stock_qty=f["stock_qty"] if f else None,open_qty=f["open_qty"] if f else None,
             spool_g=f["spool_g"] if f else None,cart_qty=f["cart_qty"] if f else None))
    return sorted(result,key=lambda r:-r["grams"])

def summary(db,days,connected,now=None):
    now=int(time.time()) if now is None else now
    since=int(dt.datetime.fromtimestamp(now,TZ).replace(hour=0,minute=0,second=0,microsecond=0).timestamp()) if days==1 else now-days*DAY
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
        failed=sum(r["status"]==3 for r in rows),grams=round(sum(r["grams"] or 0 for r in rows),2),
        unknown_weight=sum(r["status"]==2 and r["grams"] is None for r in rows),
        unassigned_grams=round(sum(r["grams"] for r in colors if r["filament_id"] is None),2),
        colors=colors,jobs=[{k:v for k,v in r.items() if k!="id"} for r in rows[:20]])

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
