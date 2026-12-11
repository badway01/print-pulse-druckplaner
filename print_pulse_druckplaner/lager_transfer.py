"""Local read-only inventory exchange. No credentials, original PDFs or 3MF files."""
import json, os, re, sqlite3, tempfile, time, urllib.parse, zipfile, shutil
from pathlib import Path

INITIAL=("filament_spools","pp_internal_filament_sequence","pp_filament_barcodes",
 "pp_filament_orders","pp_filament_order_lines","pp_filament_receipts","pp_filament_catalog_audit",
 "pp_filament_cost_history","pp_filament_price_baselines","pp_filament_quick_receipts",
 "pp_mail_purchase_lines","pp_mail_purchase_receipts","pp_invoice_aliases","pp_quick_price_corrections",
 "pp_filament_print_events","pp_filament_used","pp_filament_empty_events")
FORECAST=("stock_listings","stock_items","pp_components","pp_cost_profiles","pp_master_filament_profiles",
 "pp_filament_sales","pp_filament_history_state","pp_bambu_jobs","pp_bambu_usage","pp_bambu_color_map",
 "pp_bambu_color_ambiguous","pp_bambu_color_ignored","pp_bambu_job_color_map","pp_bambu_state",
 "pp_production_learning","pp_production_queue")
CONFIG_KEYS=("stock_last_sync","stock_receipt_cursor","production_cloud_links","production_cloud_profiles")
FORMAT=1

def names(db,schema="main"):
    return {r[0] for r in db.execute(f"SELECT name FROM {schema}.sqlite_master WHERE type='table'")}

def clean_options(value,properties):
    if not isinstance(value,str):return ""
    result=[]
    for chunk in re.split(r"\s+[·|]\s+",value):
        k,sep,v=chunk.partition(": ")
        if not sep or not k.strip() or len(v)>100:continue
        n=re.sub(r"[^a-z0-9]","",k.casefold().replace("ö","oe").replace("ü","ue").replace("ä","ae"))
        if n in properties or any(x in n for x in ("farbe","color","colour","filament")) or n in ("set","setgroesse","setgrosse","setanzahl","stueckzahl","stuckzahl","anzahl","packung","menge","quantity","setsize"):
            result.append(k+": "+v)
    return " · ".join(result)

def export_snapshot(connect,target,initial=False):
    """Use a consistent read transaction; publish atomically. No live SQLite copy."""
    target=Path(target);target.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="pp-lager-export-",dir=target.parent) as tmp:
        raw=Path(tmp)/"production.sqlite3"
        with connect() as db, sqlite3.connect(raw) as out:
            db.execute("BEGIN")
            existing=names(db)
            props=set()
            if "pp_components" in existing:
                for r in db.execute("SELECT property_name,quantity_property FROM pp_components"):
                    for v in r:
                        if v:props.add(re.sub(r"[^a-z0-9]","",v.casefold().replace("ö","oe").replace("ü","ue").replace("ä","ae")))
            tables=tuple(dict.fromkeys((INITIAL if initial else ("filament_spools",))+FORECAST))
            for t in tables:
                if t not in existing:continue
                columns=[r[1] for r in db.execute(f'PRAGMA table_info("{t}")')]
                if t=="filament_spools" and not initial:columns=[c for c in columns if c in ("id","brand","material","color")]
                if any(not re.fullmatch(r"[a-zA-Z_0-9]+",c) for c in columns):raise ValueError("Unbekannte Spalte.")
                cols=",".join('"'+c+'"' for c in columns)
                out.execute(f'CREATE TABLE "{t}" ({cols})')
                query=f'SELECT {cols} FROM "{t}"'
                if t=="pp_production_queue":query+=" WHERE state='finished' AND cloud_job IS NOT NULL"
                if t=="pp_filament_sales":query+=" WHERE status IN ('open','shipped')"
                for row in db.execute(query):
                    d=dict(zip(columns,row))
                    if t=="stock_listings":d["image"]=""
                    if t=="stock_items":d["label"]=clean_options(d.get("label",""),props)
                    if t=="pp_filament_sales":
                        d["variant_text"]=clean_options(d.get("variant_text",""),props)
                        # Order IDs are not needed for forecast joins; hash them consistently.
                        import hashlib
                        for k in ("receipt_id","transaction_id"):
                            d[k]=hashlib.sha256(str(d[k]).encode()).hexdigest()
                    if t=="pp_cost_profiles":
                        d["notes"]=""
                        try:
                            fields=json.loads(d["fields_json"])
                            d["fields_json"]=json.dumps({"batch_units":fields.get("batch_units",1)})
                            d["materials_json"]=json.dumps([{"filament_id":x["filament_id"],"grams":x["grams"]} for x in json.loads(d["materials_json"])])
                        except (ValueError,TypeError,KeyError,AttributeError):d["fields_json"]="{}";d["materials_json"]="[]"
                    if t=="pp_production_queue":d["label"]="";d["allocations"]="[]"
                    if t=="pp_bambu_state":d["error"]="Abgleichfehler in HA" if d["error"] else ""
                    out.execute(f'INSERT INTO "{t}" VALUES ({",".join("?" for _ in columns)})',[d[c] for c in columns])
            out.execute("CREATE TABLE config(k TEXT PRIMARY KEY,value TEXT NOT NULL)")
            if "config" in existing:
                for k,v in db.execute("SELECT k,value FROM config WHERE k IN (?,?,?,?)",CONFIG_KEYS):
                    if k=="production_cloud_links":
                        try:
                            # Keep only model filenames, never the real share token.
                            v=json.dumps({key:"https://www.icloud.com/iclouddrive/local#"+urllib.parse.quote(urllib.parse.unquote(urllib.parse.urlsplit(url).fragment),safe="") for key,url in json.loads(v).items() if isinstance(url,str) and urllib.parse.urlsplit(url).fragment})
                        except (ValueError,TypeError,AttributeError):v="{}"
                    if k=="production_cloud_profiles":
                        try:v=json.dumps({key:{"units":p.get("units")} for key,p in json.loads(v).items() if isinstance(p,dict)})
                        except (ValueError,TypeError,AttributeError):v="{}"
                    out.execute("INSERT INTO config VALUES (?,?)",(k,v))
            out.execute("CREATE TABLE pp_lager_export(version INTEGER,created INTEGER,initial INTEGER)")
            out.execute("INSERT INTO pp_lager_export VALUES (?,?,?)",(FORMAT,int(time.time()),int(initial)))
        os.chmod(raw,0o600)
        if target.suffix==".zip":
            archive=Path(tmp)/"export.zip"
            with zipfile.ZipFile(archive,"w",compression=zipfile.ZIP_DEFLATED) as z:z.write(raw,"production.sqlite3")
            os.chmod(archive,0o600);os.replace(archive,target)
        else:os.replace(raw,target)

def copy_tables(db,tables):
    source=names(db,"source");target=names(db)
    for t in tables:
        if t not in source or t not in target:continue
        cols_src={r[1] for r in db.execute(f'PRAGMA source.table_info("{t}")')}
        cols=[r[1] for r in db.execute(f'PRAGMA main.table_info("{t}")') if r[1] in cols_src]
        if not cols or any(not re.fullmatch(r"[a-zA-Z_0-9]+",c) for c in cols):raise ValueError("Unbekanntes Importschema.")
        col=",".join('"'+c+'"' for c in cols)
        db.execute(f'DELETE FROM main."{t}"')
        db.execute(f'INSERT INTO main."{t}" ({col}) SELECT {col} FROM source."{t}"')

def copy_config(db):
    if "config" not in names(db,"source"):return
    for k in CONFIG_KEYS:
        row=db.execute("SELECT value FROM source.config WHERE k=?",(k,)).fetchone()
        if row:db.execute("INSERT INTO main.config(k,value) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET value=excluded.value",(k,row[0]))

def sync_forecast(db_path,path):
    """Only import forecast inputs, never the Mac inventory or purchase ledger."""
    path=Path(path)
    if path.stat().st_size>256*1024*1024:raise ValueError("Synchronisationsdatei zu groß.")
    with tempfile.TemporaryDirectory() as tmp:
        snapshot=Path(tmp)/"sync.sqlite3"
        shutil.copyfile(path,snapshot)
        with sqlite3.connect(snapshot) as s:
            if s.execute("PRAGMA quick_check").fetchone()[0]!="ok":raise ValueError("Synchronisationsdatei beschädigt.")
            if "pp_lager_export" not in names(s):raise ValueError("Keine Lager-Synchronisationsdatei.")
            meta=s.execute("SELECT version,created,initial FROM pp_lager_export").fetchone()
            if not meta or meta[0]!=FORMAT or meta[2]:raise ValueError("Falsches Synchronisationsformat.")
        with sqlite3.connect(db_path,timeout=30) as db:
            db.execute("ATTACH DATABASE ? AS source",(str(snapshot),))
            previous=db.execute("SELECT value FROM config WHERE k='lager_sync_at'").fetchone()
            if previous and int(previous[0])>=meta[1]:return False
            db.execute("BEGIN IMMEDIATE")
            # IDs are shared only after migration; reject mismatches rather than assigning
            # consumption to a different color. New Mac colors remain untouched.
            bad=db.execute("""SELECT s.id FROM source.filament_spools s LEFT JOIN main.filament_spools m ON s.id=m.id
                WHERE m.id IS NULL OR s.brand<>m.brand OR s.material<>m.material OR s.color<>m.color LIMIT 1""").fetchone()
            if bad:raise ValueError("Farbzuordnung zwischen HA und Mac weicht ab. Erst abgleichen; bisherige Prognose bleibt erhalten.")
            if not set(FORECAST).issubset(names(db,"source")):raise ValueError("Synchronisationsdatei unvollständig.")
            copy_tables(db,FORECAST);copy_config(db)
            if db.execute("PRAGMA main.foreign_key_check").fetchone():raise ValueError("Synchronisation nicht konsistent.")
            db.execute("INSERT INTO config(k,value) VALUES ('lager_sync_at',?) ON CONFLICT(k) DO UPDATE SET value=excluded.value",(str(meta[1]),))
            db.commit()
            return True
