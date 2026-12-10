#!/usr/bin/env python3
"""Print & Pulse Lager v0.1. Local inventory, read-only Etsy integration."""
import base64
import functools
import datetime as dt
import hashlib
import hmac
import html
import json
import logging
import math
import os
import re
import secrets
import shutil
import sqlite3
import stat
import threading
import time
import tempfile
import zipfile
import urllib.error
import urllib.parse
import urllib.request
import unicodedata
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from zoneinfo import ZoneInfo
try:
    from . import components, safety, local_orders, local_order_pdf, economics, filament_planner, filament_purchases, master_insights, farm_stats, filament_stats, power_monitor, tablet_monitor, tablet_history, tablet_printer_detail
except ImportError:
    # The add-on also starts app.py directly, and the regression tests load it
    # by file path rather than as an installed Python package.
    import importlib.util
    _parts_spec=importlib.util.spec_from_file_location('pp_components',Path(__file__).with_name('components.py'))
    components=importlib.util.module_from_spec(_parts_spec)
    _parts_spec.loader.exec_module(components)
    _safety_spec=importlib.util.spec_from_file_location('pp_safety',Path(__file__).with_name('safety.py'))
    safety=importlib.util.module_from_spec(_safety_spec)
    _safety_spec.loader.exec_module(safety)
    _local_spec=importlib.util.spec_from_file_location('pp_local_orders',Path(__file__).with_name('local_orders.py'))
    local_orders=importlib.util.module_from_spec(_local_spec)
    _local_spec.loader.exec_module(local_orders)
    _pdf_spec=importlib.util.spec_from_file_location('pp_local_order_pdf',Path(__file__).with_name('local_order_pdf.py'))
    local_order_pdf=importlib.util.module_from_spec(_pdf_spec)
    _pdf_spec.loader.exec_module(local_order_pdf)
    _economics_spec=importlib.util.spec_from_file_location('pp_economics',Path(__file__).with_name('economics.py'))
    economics=importlib.util.module_from_spec(_economics_spec)
    _economics_spec.loader.exec_module(economics)
    _planner_spec=importlib.util.spec_from_file_location('pp_filament_planner',Path(__file__).with_name('filament_planner.py'))
    filament_planner=importlib.util.module_from_spec(_planner_spec)
    _planner_spec.loader.exec_module(filament_planner)
    _purchase_spec=importlib.util.spec_from_file_location('pp_filament_purchases',Path(__file__).with_name('filament_purchases.py'))
    filament_purchases=importlib.util.module_from_spec(_purchase_spec)
    _purchase_spec.loader.exec_module(filament_purchases)
    _master_insights_spec=importlib.util.spec_from_file_location('pp_master_insights',Path(__file__).with_name('master_insights.py'))
    master_insights=importlib.util.module_from_spec(_master_insights_spec)
    _master_insights_spec.loader.exec_module(master_insights)
    _farm_spec=importlib.util.spec_from_file_location('pp_farm_stats',Path(__file__).with_name('farm_stats.py'))
    farm_stats=importlib.util.module_from_spec(_farm_spec)
    _farm_spec.loader.exec_module(farm_stats)
    _filament_stats_spec=importlib.util.spec_from_file_location('pp_filament_stats',Path(__file__).with_name('filament_stats.py'))
    filament_stats=importlib.util.module_from_spec(_filament_stats_spec)
    _filament_stats_spec.loader.exec_module(filament_stats)
    _power_spec=importlib.util.spec_from_file_location('pp_power_monitor',Path(__file__).with_name('power_monitor.py'))
    power_monitor=importlib.util.module_from_spec(_power_spec)
    _power_spec.loader.exec_module(power_monitor)
    _tablet_spec=importlib.util.spec_from_file_location('pp_tablet_monitor',Path(__file__).with_name('tablet_monitor.py'))
    tablet_monitor=importlib.util.module_from_spec(_tablet_spec)
    _tablet_spec.loader.exec_module(tablet_monitor)
    _history_spec=importlib.util.spec_from_file_location('pp_tablet_history',Path(__file__).with_name('tablet_history.py'))
    tablet_history=importlib.util.module_from_spec(_history_spec)
    _history_spec.loader.exec_module(tablet_history)
    _printer_detail_spec=importlib.util.spec_from_file_location(
        'pp_tablet_printer_detail',Path(__file__).with_name('tablet_printer_detail.py'))
    tablet_printer_detail=importlib.util.module_from_spec(_printer_detail_spec)
    _printer_detail_spec.loader.exec_module(tablet_printer_detail)

import importlib.util
_bambu_spec=importlib.util.spec_from_file_location('pp_bambu_history',Path(__file__).with_name('bambu_history.py'))
bambu_history=importlib.util.module_from_spec(_bambu_spec)
_bambu_spec.loader.exec_module(bambu_history)

tablet_monitor.power_monitor = power_monitor

ROOT = Path(__file__).resolve().parent
APP_VERSION = os.environ.get('PP_VERSION') or '0.14.62'
DATA = Path(os.environ.get("PP_DATA_DIR", "/data"))
DATA.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA / "production.sqlite3"
MASTER_ROOT = Path(os.environ.get("PP_MASTER_DIR", "/share/print-pulse/masterdateien"))
MASTER_IMPORT_ROOT = Path(os.environ.get("PP_MASTER_IMPORT_DIR", "/share/print-pulse/3mf-eingang"))
MAX_MASTER_SIZE = 100 * 1024 * 1024
MASTER_CHUNK_SIZE = 2 * 1024 * 1024  # Streaming ingress: fewer requests, adaptive fallback in client.
MASTER_UPLOAD_LOCK = threading.RLock()
PRINTERS = ("H2D No1","H2D No2","P1S Old","P1S New","Snapmaker U1","X2D","A1","A1 mini","Prusa MK4")
MONITOR_PRINTERS = ("H2D No1","H2D No2","P1S Old","P1S New","Snapmaker U1","X2D","A1")
MONITOR_FIELDS = ("status","progress","remaining","filename","nozzle","nozzle_left","nozzle_right",
                  "bed","chamber","layer","total_layers","stage","active_tray",
                  "head0","head1","head2","head3","ams1","ams2","ams3","ams4")
HA_CACHE_LOCK = threading.Lock()
HA_CACHE = {"at": 0, "data": None, "error": None}
HA_CACHE_SECONDS = 12
API_BASE = "https://api.etsy.com/v3"
OAUTH_AUTH = "https://www.etsy.com/oauth/connect"
OAUTH_TOKEN = "https://api.etsy.com/v3/public/oauth/token"
SYNC_LOCK = threading.Lock()
IMPORT_LOCK = threading.Lock()
STATUS_LOCK = threading.Lock()
STATUS = {"running": False, "error": None, "message": ""}
HISTORY_LOCK = threading.Lock()
HISTORY_STATUS = {'running': False, 'message':'', 'error': None}
CATALOG_INTERVAL = 24 * 3600
RECEIPT_INTERVAL = 3 * 60
OPEN_RECEIPT_INTERVAL = 15 * 60
RECEIPT_RECONCILE_INTERVAL = 24 * 3600
AVAILABILITY_INTERVAL = 30 * 60
VARIANT_INTERVAL = 60 * 60
SHOP_COUNTER_INTERVAL = 60 * 60
RECEIPT_OVERLAP = 120

class EtsyRateLimited(RuntimeError):
    """An Etsy quota response or local cooldown, never silently ignored."""

def cooldown_notice(until):
    when=dt.datetime.fromtimestamp(until,ZoneInfo('Europe/Berlin')).strftime('%d.%m. um %H:%M')
    return f'Etsy-Anfragelimit erreicht. Abgleich pausiert bis {when} Uhr. Bestände bleiben erhalten.'

def rate_limit_until():
    with connect() as db:
        return int(cfg(db,'etsy_rate_limit_until','0'))

def check_cooldown():
    until=rate_limit_until()
    if until>time.time():
        raise EtsyRateLimited(cooldown_notice(until))

def record_rate_limit(headers):
    try:
        seconds=int(float(headers.get('retry-after','900')))
    except (ValueError,TypeError):
        seconds=900
    seconds=max(1,min(86400,seconds))
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        failures=min(6,int(cfg(db,'etsy_rate_limit_failures','0'))+1)
        delay=max(seconds,min(6*3600,15*60*2**(failures-1)))
        until=max(int(time.time())+delay,int(cfg(db,'etsy_rate_limit_until','0')))
        put_cfg(db,'etsy_rate_limit_failures',failures)
        put_cfg(db,'etsy_rate_limit_until',until)
    return until

INGRESS_PEER = "172.30.32.2"
log = logging.getLogger("print-pulse-lager")
logging.basicConfig(level=logging.INFO)

@contextmanager
def connect():
    db = sqlite3.connect(DB_PATH, timeout=30)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA busy_timeout=30000")
    db.execute("PRAGMA foreign_keys=ON")
    try:
        yield db
        db.commit()
    except BaseException:
        db.rollback()
        raise
    finally:
        db.close()

def sqlite_busy(exc):
    if not isinstance(exc,sqlite3.OperationalError):
        return False
    code=getattr(exc,'sqlite_errorcode',None)
    if code is not None:
        return (code & 255) in (sqlite3.SQLITE_BUSY,sqlite3.SQLITE_LOCKED)
    message=str(exc).lower()
    return 'database is locked' in message or 'database table is locked' in message


def retry_db(operation, attempts=3):
    """Retry only a complete, rolled-back DB operation, never user HTTP mutations."""
    for attempt in range(attempts):
        try:
            return operation()
        except sqlite3.OperationalError as exc:
            if not sqlite_busy(exc) or attempt+1>=attempts:
                raise
            log.warning('SQLite-Schreibsperre: Datenbankoperation wird erneut versucht (%s/%s).',attempt+2,attempts)
            time.sleep(.25*(attempt+1))


def retry_db_only(function):
    @functools.wraps(function)
    def wrapped(*args,**kwargs):
        return retry_db(lambda:function(*args,**kwargs))
    return wrapped


def cfg(db, key, default=""):
    row = db.execute("SELECT value FROM config WHERE k=?", (key,)).fetchone()
    return row["value"] if row else default

def put_cfg(db, key, value):
    db.execute("INSERT INTO config(k,value) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET value=excluded.value", (key, str(value)))


def production_cloud_links(db):
    try:
        links=json.loads(cfg(db,'production_cloud_links','{}'))
        return links if isinstance(links,dict) else {}
    except (ValueError,TypeError):
        return {}

def production_cloud_profiles(db):
    try:
        profiles=json.loads(cfg(db,'production_cloud_profiles','{}'))
        return profiles if isinstance(profiles,dict) else {}
    except (ValueError,TypeError):
        return {}

def save_production_cloud_link(data):
    """Persist only an explicitly chosen iCloud Drive link, never fetch it."""
    key=data.get('key')
    keys=data.get('keys',[key])
    url=data.get('url')
    if not isinstance(keys,list) or not 1<=len(keys)<=7 or not isinstance(url,str) or len(url)>2048:
        raise ValueError('Ungültiger Dateilink.')
    for candidate in keys:
        if not isinstance(candidate,str) or not 1<=len(candidate)<=500:
            raise ValueError('Ungültige Modellzuordnung.')
        try:
            group,printer=json.loads(candidate)
            listing,part,variant=json.loads(group)
            if not all(isinstance(v,str) for v in (listing,part,variant,printer)) or not listing or not printer:
                raise ValueError()
        except (ValueError,TypeError):
            raise ValueError('Ungültige Modellzuordnung.')
    keys=list(dict.fromkeys(keys))
    key=keys[0]
    profile=data.get('profile')
    if profile is not None:
        if not isinstance(profile,dict):
            raise ValueError('Ungültiges Druckprofil.')
        slicer=profile.get('slicer','')
        units=profile.get('units')
        minutes=profile.get('minutes')
        if slicer not in ('','bambu','orca','snapmaker'):
            raise ValueError('Unbekannter Slicer.')
        for value,limit in ((units,1000),(minutes,10080)):
            if value is not None and (type(value) is not int or not 1<=value<=limit):
                raise ValueError('Ungültige Plattengröße oder Druckzeit.')
        profile={'slicer':slicer,'units':units,'minutes':minutes}
    url=url.strip()
    if url and not re.fullmatch(r'https://(?:www\.)?icloud\.com/iclouddrive/[A-Za-z0-9_-]+(?:[?#][^\s<>"\\]*)?',url,re.IGNORECASE):
        raise ValueError('Bitte einen iCloud-Drive-Freigabelink verwenden.')
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        links=production_cloud_links(db)
        profiles=production_cloud_profiles(db)
        if url and len(set(links)|set(keys))>2000:
            raise ValueError('Zu viele Dateilinks.')
        for candidate in keys:
            if url:
                if profile is None and candidate in profiles and links.get(candidate)!=url:
                    profiles.pop(candidate,None)
                links[candidate]=url
                if profile is not None: profiles[candidate]=profile
            else:
                links.pop(candidate,None)
                profiles.pop(candidate,None)
        put_cfg(db,'production_cloud_links',json.dumps(links,ensure_ascii=False))
        put_cfg(db,'production_cloud_profiles',json.dumps(profiles,ensure_ascii=False))
    return {'key':key,'url':url,'links':links,'profiles':profiles}

def safe_etsy_image_url(value):
    """Accept only HTTPS images from the official Etsy image CDN."""
    try:
        url = urllib.parse.urlsplit(str(value or ""))
        host = (url.hostname or "").casefold()
        if (url.scheme != "https" or not host.endswith(".etsystatic.com")
                or host == ".etsystatic.com" or url.username or url.password
                or url.port is not None or not url.path.startswith("/")):
            return ""
        return urllib.parse.urlunsplit((url.scheme, url.netloc, url.path, url.query, ""))
    except (ValueError, TypeError):
        return ""

def etsy_api_day():
    return dt.datetime.now(ZoneInfo('Europe/Berlin')).date().isoformat()


def count_etsy_request():
    """Count actual outgoing read attempts from this add-on, not other clients."""
    def persist():
        day=etsy_api_day()
        with connect() as db:
            db.execute('BEGIN IMMEDIATE')
            count=int(cfg(db,'etsy_api_count','0')) if cfg(db,'etsy_api_count_day')==day else 0
            put_cfg(db,'etsy_api_count_day',day)
            put_cfg(db,'etsy_api_count',count+1)
    try:
        retry_db(persist)
    except Exception as exc:
        log.warning('Etsy-Anfragenzähler nicht verfügbar: %s',type(exc).__name__)


def api_request(endpoint, params=None, method="GET", body=None, retry=True):
    if method != "GET" or body is not None:
        raise ValueError("Etsy wird nur gelesen.")
    with connect() as db:
        key = cfg(db, "keystring")
        secret = cfg(db, "shared_secret")
        token = cfg(db, "access_token")
        expires = int(cfg(db, "expires_at", "0"))
        cooldown = int(cfg(db, "etsy_rate_limit_until", "0"))
    if not key or not secret or not token:
        raise RuntimeError("Etsy ist noch nicht vollständig verbunden.")
    if cooldown > time.time():
        raise EtsyRateLimited(cooldown_notice(cooldown))
    if expires < time.time() + 120:
        refresh_token()
        with connect() as db:
            token = cfg(db, "access_token")
    url = API_BASE + endpoint
    if params:
        url += "?" + urllib.parse.urlencode(params)
    headers = {"x-api-key": f"{key}:{secret}", "Authorization": f"Bearer {token}", "Accept": "application/json", "User-Agent": "PrintPulseLager/0.1"}
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    # Receipt endpoints may have stricter limits than the generic API.
    time.sleep(1.05 if '/receipts' in endpoint else .26)
    count_etsy_request()
    try:
        with urllib.request.urlopen(req, timeout=35) as res:
            data=json.load(res)
            # Reset exponential backoff only after a successful API read.
            with connect() as db:
                if cfg(db,'etsy_rate_limit_failures','0')!='0':
                    put_cfg(db,'etsy_rate_limit_failures',0)
                    put_cfg(db,'etsy_rate_limit_until',0)
            return data
    except urllib.error.HTTPError as e:
        if e.code == 429:
            raise EtsyRateLimited(cooldown_notice(record_rate_limit(e.headers))) from None
        if e.code == 401 and retry:
            refresh_token()
            return api_request(endpoint, params=params, method=method, body=body, retry=False)
        raise RuntimeError(f"Etsy API meldet HTTP {e.code} bei {endpoint.split('?')[0]}. Berechtigungen und Verbindung prüfen.") from None
    except urllib.error.URLError as e:
        raise RuntimeError(f"Etsy ist nicht erreichbar: {e.reason}") from None

def token_post(params):
    body = urllib.parse.urlencode(params).encode("utf-8")
    req = urllib.request.Request(OAUTH_TOKEN, data=body, headers={"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return json.load(res)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Etsy OAuth meldet HTTP {e.code}; Code, Callback-Adresse und App-Zugang prüfen.") from None

def save_tokens(payload):
    if "access_token" not in payload or "refresh_token" not in payload:
        raise RuntimeError("Etsy hat keine vollständigen OAuth-Tokens geliefert.")
    with connect() as db:
        put_cfg(db, "access_token", payload["access_token"])
        put_cfg(db, "refresh_token", payload["refresh_token"])
        put_cfg(db, "expires_at", int(time.time()) + int(payload.get("expires_in", 3600)))

def refresh_token():
    with SYNC_LOCK:
        with connect() as db:
            key = cfg(db, "keystring")
            token = cfg(db, "refresh_token")
        if not key or not token:
            raise RuntimeError("OAuth fehlt. Bitte Etsy erneut verbinden.")
        response = token_post({"grant_type": "refresh_token", "client_id": key, "refresh_token": token})
        save_tokens(response)

def init_db():
    """Add isolated v0.1 tables; retain old tables and credentials for rollback."""
    with connect() as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript("""
        CREATE TABLE IF NOT EXISTS config(k TEXT PRIMARY KEY,value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS stock_listings(
          id TEXT PRIMARY KEY,title TEXT NOT NULL,image TEXT NOT NULL DEFAULT '',
          etsy_qty INTEGER,state TEXT NOT NULL,inventory_error TEXT NOT NULL DEFAULT '',
          made_to_order INTEGER NOT NULL DEFAULT 0,updated INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS stock_import_candidates(
          id TEXT PRIMARY KEY,title TEXT NOT NULL,discovered INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS stock_items(
          id TEXT PRIMARY KEY,listing_id TEXT NOT NULL REFERENCES stock_listings(id),
          product_id TEXT NOT NULL,label TEXT NOT NULL,signature TEXT NOT NULL,
          etsy_qty INTEGER,enabled INTEGER NOT NULL DEFAULT 1,
          on_hand INTEGER CHECK(on_hand>=0),in_print INTEGER NOT NULL DEFAULT 0 CHECK(in_print>=0),
          minimum INTEGER NOT NULL DEFAULT 2 CHECK(minimum>=0),
          revision INTEGER NOT NULL DEFAULT 0,notice TEXT NOT NULL DEFAULT '');
        CREATE TABLE IF NOT EXISTS etsy_stock_reference(
          listing_id TEXT NOT NULL,variant_id TEXT NOT NULL DEFAULT '',
          peak_qty INTEGER NOT NULL CHECK(peak_qty>=0),updated INTEGER NOT NULL,
          PRIMARY KEY(listing_id,variant_id));
        CREATE TABLE IF NOT EXISTS stock_transactions(
          id TEXT PRIMARY KEY,receipt_id TEXT NOT NULL,listing_id TEXT NOT NULL,item_id TEXT,
          qty INTEGER NOT NULL,created INTEGER NOT NULL,status TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS stock_tx_listing ON stock_transactions(listing_id);
        CREATE TABLE IF NOT EXISTS stock_receipts(
          id TEXT PRIMARY KEY,created INTEGER NOT NULL,
          ship_by INTEGER NOT NULL DEFAULT 0,customer TEXT NOT NULL DEFAULT '',
          lines_json TEXT NOT NULL DEFAULT '[]');
        CREATE TABLE IF NOT EXISTS stock_actions(
          id TEXT PRIMARY KEY,item_id TEXT NOT NULL,before_json TEXT NOT NULL,
          after_revision INTEGER NOT NULL,created INTEGER NOT NULL,undone INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS stock_order_prints(
          transaction_id TEXT PRIMARY KEY,receipt_id TEXT NOT NULL,
          item_id TEXT NOT NULL REFERENCES stock_items(id),
          printing INTEGER NOT NULL DEFAULT 0 CHECK(printing>=0),
          finished INTEGER NOT NULL DEFAULT 0 CHECK(finished>=0),
          allocated INTEGER NOT NULL DEFAULT 0 CHECK(allocated>=0),
          updated INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS stock_order_prints_item ON stock_order_prints(item_id);
        CREATE TABLE IF NOT EXISTS filament_spools(
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          brand TEXT NOT NULL, color TEXT NOT NULL, material TEXT NOT NULL,
          color_hex TEXT NOT NULL DEFAULT '#c1c9c1',
          price_cents INTEGER CHECK(price_cents>=0), purchase_url TEXT NOT NULL DEFAULT '',
          stock_qty INTEGER NOT NULL DEFAULT 0 CHECK(stock_qty>=0),
          open_qty INTEGER NOT NULL DEFAULT 0 CHECK(open_qty>=0),
          cart_qty INTEGER NOT NULL DEFAULT 0 CHECK(cart_qty>=0),
          created INTEGER NOT NULL, updated INTEGER NOT NULL);
        -- Dedicated table: older planner databases may already contain an
        -- unrelated print_profiles table with an incompatible column layout.
        CREATE TABLE IF NOT EXISTS pp_master_filament_profiles(
          listing_id TEXT NOT NULL,variant_id TEXT NOT NULL DEFAULT '',
          printer TEXT NOT NULL,sources_json TEXT NOT NULL DEFAULT '[]',
          updated INTEGER NOT NULL,PRIMARY KEY(listing_id,variant_id,printer));
        CREATE TABLE IF NOT EXISTS master_files(
          id TEXT PRIMARY KEY,listing_id TEXT NOT NULL,variant_id TEXT NOT NULL DEFAULT '',
          printer TEXT NOT NULL,filename TEXT NOT NULL,relative_path TEXT NOT NULL UNIQUE,
          bytes INTEGER NOT NULL,created INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS master_files_listing ON master_files(listing_id);
        CREATE TABLE IF NOT EXISTS pp_master_clone_assignments(
          source_file_id TEXT NOT NULL,printer TEXT NOT NULL,file_id TEXT NOT NULL,
          PRIMARY KEY(source_file_id,printer));
        -- Product-level default 3MF for existing and future orders without parts.
        CREATE TABLE IF NOT EXISTS pp_order_master_defaults(
          listing_id TEXT NOT NULL,variant_id TEXT NOT NULL DEFAULT '',
          file_id TEXT NOT NULL,updated INTEGER NOT NULL,
          PRIMARY KEY(listing_id,variant_id));
        -- Dismissed suggestions are only a display preference. Nothing is
        -- removed from Etsy orders, product stock or print reservations.
        CREATE TABLE IF NOT EXISTS priority_dismissals(
          key TEXT PRIMARY KEY, dismissed_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS pp_order_bulk_completion(
          receipt_id TEXT PRIMARY KEY, lines_json TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS pp_sales_amounts(
          receipt_id TEXT PRIMARY KEY, amount_eur REAL, updated INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS pp_sales_line_amounts(
          transaction_id TEXT PRIMARY KEY, amount_eur REAL);
        """)
        components.schema(db)
        local_orders.schema(db)
        economics.schema(db)
        filament_planner.schema(db)
        filament_purchases.schema(db)
        master_insights.schema(db)
        filament_stats.schema(db)
        bambu_history.schema(db)
        farm_stats.schema(db)
        filament_planner.backfill_existing(db)
        # Old HA installations receive revision fields without touching master data.
        master_columns={col['name'] for col in db.execute("PRAGMA table_info(master_files)")}
        for name,definition in (
            ('revision_no','INTEGER NOT NULL DEFAULT 1'),
            ('is_history','INTEGER NOT NULL DEFAULT 0'),
            ('mtime_ns','INTEGER NOT NULL DEFAULT 0'),
            ('modified','INTEGER NOT NULL DEFAULT 0'),
            ('verified','INTEGER NOT NULL DEFAULT 1'),
            ('origin_id',"TEXT NOT NULL DEFAULT ''"),
        ):
            if name not in master_columns:
                db.execute('ALTER TABLE master_files ADD COLUMN '+name+' '+definition)
        db.execute('UPDATE master_files SET modified=created WHERE modified=0')
        # Previously stored order-print records must survive all add-on updates.
        print_columns={col['name'] for col in db.execute("PRAGMA table_info(stock_order_prints)")}
        if 'allocated' not in print_columns:
            db.execute("ALTER TABLE stock_order_prints ADD COLUMN allocated INTEGER NOT NULL DEFAULT 0 CHECK(allocated>=0)")
        columns={col['name'] for col in db.execute("PRAGMA table_info(filament_spools)")}
        if 'internal_code' not in columns:
            db.execute("ALTER TABLE filament_spools ADD COLUMN internal_code TEXT NOT NULL DEFAULT ''")
        if 'manufacturer_code' not in columns:
            db.execute("ALTER TABLE filament_spools ADD COLUMN manufacturer_code TEXT NOT NULL DEFAULT ''")
        if 'notes' not in columns:
            db.execute("ALTER TABLE filament_spools ADD COLUMN notes TEXT NOT NULL DEFAULT ''")
        if 'open_qty' not in columns:
            db.execute("ALTER TABLE filament_spools ADD COLUMN open_qty INTEGER NOT NULL DEFAULT 0 CHECK(open_qty>=0)")
        if 'spool_g' not in columns:
            db.execute("ALTER TABLE filament_spools ADD COLUMN spool_g REAL NOT NULL DEFAULT 1000 CHECK(spool_g>0)")
        if 'minimum_g' not in columns:
            db.execute("ALTER TABLE filament_spools ADD COLUMN minimum_g INTEGER NOT NULL DEFAULT 0 CHECK(minimum_g>=0)")
        if 'alternative_ids' not in columns:
            db.execute("ALTER TABLE filament_spools ADD COLUMN alternative_ids TEXT NOT NULL DEFAULT '[]'")
        db.execute('CREATE TABLE IF NOT EXISTS pp_internal_filament_sequence (id INTEGER PRIMARY KEY CHECK(id=1), last_number INTEGER NOT NULL)')
        db.execute('CREATE TABLE IF NOT EXISTS pp_filament_barcodes (code TEXT PRIMARY KEY, filament_id INTEGER NOT NULL REFERENCES filament_spools(id) ON DELETE CASCADE)')
        # Preserve legacy data: migrate compatible master assignments once.
        # Incompatible print_profiles tables remain entirely untouched.
        # Idempotent first-run bootstrap: only Etsy catalog quantities, never local stock.
        db.execute("""INSERT OR IGNORE INTO etsy_stock_reference(listing_id,variant_id,peak_qty,updated)
            SELECT id,'',etsy_qty,updated FROM stock_listings
            WHERE typeof(etsy_qty)='integer' AND etsy_qty>=0""")
        db.execute("""INSERT OR IGNORE INTO etsy_stock_reference(listing_id,variant_id,peak_qty,updated)
            SELECT i.listing_id,i.id,i.etsy_qty,l.updated FROM stock_items i
            JOIN stock_listings l ON l.id=i.listing_id
            WHERE typeof(i.etsy_qty)='integer' AND i.etsy_qty>=0""")
        old_columns={col['name'] for col in db.execute("PRAGMA table_info(print_profiles)")}
        expected={'listing_id','variant_id','printer','sources_json','updated'}
        if expected.issubset(old_columns):
            db.execute("""INSERT OR IGNORE INTO pp_master_filament_profiles
                (listing_id,variant_id,printer,sources_json,updated)
                SELECT listing_id,variant_id,CASE WHEN printer='H2D' AND EXISTS(SELECT 1 FROM config WHERE k='h2d_no1_name_01425' AND value='1') THEN 'H2D No1' ELSE printer END,sources_json,updated
                FROM print_profiles""")
        elif old_columns:
            log.info('Alte print_profiles-Tabelle hat anderes Schema; bleibt unverändert erhalten.')
        safety.schema(db)
        # Complete power schema migrations before the HTTP server and sampler start.
        tablet_monitor.ensure_24h_current_column(db)
        tablet_monitor.ensure_peak_table(db)
        tablet_monitor.ensure_total_peak_table(db)
        tablet_monitor.ensure_total_amps_peak_table(db)
        tablet_monitor.ensure_peak_reset_log(db)
        tablet_monitor.ensure_connection_events(db)
        tablet_monitor.ensure_shelly_health(db)
        tablet_history.ensure(db)
        tablet_printer_detail.ensure(db)
        farm_stats.ensure_jobs(db)
        os.chmod(DB_PATH, 0o600)


def integer(value, low=0, high=100000):
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"Bitte eine ganze Zahl zwischen {low} und {high} eingeben.")
    return value


def signature(properties, transaction=False):
    values=[]
    for prop in properties or []:
        pid=str(prop.get('property_id') or '')
        if not pid:
            continue
        if transaction:
            val=prop.get('value_id')
            value=str(val) if val else str(prop.get('formatted_value') or prop.get('value') or '').strip().casefold()
        else:
            ids=prop.get('value_ids') or []
            value=','.join(map(str,ids)) if ids and all(ids) else ','.join(map(str,prop.get('values') or [])).strip().casefold()
        values.append((pid,value))
    return json.dumps(sorted(values),ensure_ascii=False,separators=(',',':'))


def pages(endpoint, params=None):
    result=[]
    for offset in range(0,10000,100):
        response=api_request(endpoint,{**(params or {}),'limit':100,'offset':offset})
        batch=response.get('results')
        if not isinstance(batch,list):
            raise ValueError('Unvollständige Etsy-Antwort. Bisherige Daten bleiben erhalten.')
        result.extend(batch)
        if len(batch)<100:
            return result
        time.sleep(.3)
    raise ValueError('Etsy-Abruf überschreitet 10.000 Einträge. Keine Teildaten übernommen.')


def receipt_status(receipt):
    status=str(receipt.get('status') or '').lower().replace('_',' ').replace('-',' ')
    if status in ('canceled','cancelled','fully refunded') or receipt.get('was_canceled'):
        return 'excluded'
    if receipt.get('refunds') or status=='partially refunded':
        return 'review'
    if receipt.get('is_paid') is False or status not in ('paid','completed'):
        return 'review'
    return 'shipped' if receipt.get('is_shipped') or receipt.get('was_shipped') or status=='completed' else 'open'


def fetch_listing_details(listings, include_images=True):
    """Load images and variants only for listings already approved for production."""
    result=[]
    inventory_forbidden=False
    for index, listing in enumerate(listings):
        lid=str(listing.get('listing_id') or '')
        if not lid.isdigit():
            raise ValueError('Ungültige Etsy-Produkt-ID.')
        with STATUS_LOCK:
            STATUS['message']=f'Produkte laden: {index+1} / {len(listings)}'
        image=''
        error=''
        products=None
        if include_images:
            try:
                imgs=api_request(f'/application/listings/{lid}/images').get('results',[])
                if imgs:
                    image=safe_etsy_image_url(imgs[0].get('url_570xN') or imgs[0].get('url_fullxfull') or '')
            except EtsyRateLimited:
                raise
            except RuntimeError:
                pass
        if not inventory_forbidden:
            try:
                inv=api_request(f'/application/listings/{lid}/inventory')
                products=inv.get('products')
                if not isinstance(products,list) or not products:
                    error='Keine Varianten von Etsy geliefert. Bestand bleibt erhalten.'
                    products=None
            except EtsyRateLimited:
                raise
            except RuntimeError as exc:
                inventory_forbidden='HTTP 403' in str(exc)
                error='Varianten nicht abrufbar. '+('Bitte Etsy erneut verbinden.' if inventory_forbidden else str(exc))
        else:
            error='Bitte Etsy erneut verbinden, um Varianten lesen zu dürfen.'
        rows=[]
        for product in products or []:
            if product.get('is_deleted'):
                continue
            props=product.get('property_values') or []
            sig=signature(props)
            iid=lid+'-'+hashlib.sha256(sig.encode()).hexdigest()[:24]
            label=' · '.join(html.unescape(str(p.get('property_name') or 'Variante'))+': '+html.unescape(', '.join(map(str,p.get('values') or []))) for p in props) or 'Standard'
            offers=[o for o in product.get('offerings',[]) if not o.get('is_deleted')]
            # Multiple readiness offerings can share inventory; don't sum them.
            quantities=[o.get('quantity') for o in offers if type(o.get('quantity')) is int]
            qty=max(quantities) if quantities else None
            enabled=any(o.get('is_enabled',True) for o in offers)
            rows.append((iid,lid,str(product.get('product_id') or ''),label,sig,qty,int(enabled)))
        if len({r[0] for r in rows}) != len(rows):
            rows=[]
            error='Varianten sind nicht eindeutig. Etsy-Varianten prüfen; Bestand bleibt erhalten.'
            products=None
        result.append((listing,image,error,rows,products is not None))
        time.sleep(.3)
    return result


def fetch_catalog(shop):
    """Refresh known products; stage unknown active Etsy listings for manual import."""
    listings=[]
    active_ids=set()
    warning=''
    try:
        for state in ('active','sold_out','inactive','draft','expired'):
            group=pages(f'/application/shops/{shop}/listings',{'state':state})
            listings.extend(group)
            if state=='active':
                active_ids.update(str(x.get('listing_id') or '') for x in group)
    except RuntimeError as exc:
        if 'HTTP 403' not in str(exc):
            raise
        listings=pages(f'/application/shops/{shop}/listings/active')
        active_ids={str(x.get('listing_id') or '') for x in listings}
        warning='Für alle Varianten und inaktive Produkte bitte Etsy unter Einstellungen erneut verbinden (Leseberechtigung).'
    with connect() as db:
        known={r['id'] for r in db.execute('SELECT id FROM stock_listings')}
    new=[{'id':str(x['listing_id']),'title':html.unescape(str(x.get('title') or 'Neuer Etsy-Artikel'))}
         for x in listings if str(x.get('listing_id') or '') in active_ids
         and str(x.get('listing_id') or '') not in known
         and str(x.get('listing_id') or '').isdigit()]
    existing=[x for x in listings if str(x.get('listing_id') or '') in known]
    return fetch_listing_details(existing),warning,new


def save_import_candidates(db,found,now):
    """Replace only the proposal list, never already imported production records."""
    known={r['id'] for r in db.execute('SELECT id FROM stock_listings')}
    proposals={}
    for row in found:
        lid=str(row.get('id') or '')
        if lid.isdigit() and len(lid)<=32 and lid not in known:
            proposals[lid]=str(row.get('title') or 'Neuer Etsy-Artikel')[:500]
    db.execute('DELETE FROM stock_import_candidates WHERE id NOT IN ('
               + (','.join('?' for _ in proposals) or "''") + ')',tuple(proposals))
    for lid,title in proposals.items():
        db.execute("""INSERT INTO stock_import_candidates(id,title,discovered)
            VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title""",
            (lid,title,now))
    put_cfg(db,'stock_last_import_scan',now)


def import_overview():
    with connect() as db:
        items=[dict(x) for x in db.execute(
            'SELECT id,title,discovered FROM stock_import_candidates ORDER BY discovered DESC,title COLLATE NOCASE')]
        scanned=int(cfg(db,'stock_last_import_scan','0'))
    return {'items':items,'count':len(items),'last_scan':scanned}


def scan_new_listings():
    check_cooldown()
    if not IMPORT_LOCK.acquire(blocking=False):
        raise ValueError('Ein Etsy-Abgleich läuft bereits. Bitte danach erneut suchen.')
    try:
        with connect() as db:
            shop=cfg(db,'shop_id')
        if not shop.isdigit():
            raise ValueError('Bitte Etsy unter Einstellungen verbinden.')
        active=pages(f'/application/shops/{shop}/listings/active')
        found=[{'id':str(x.get('listing_id') or ''),
                'title':html.unescape(str(x.get('title') or 'Neuer Etsy-Artikel'))}
               for x in active]
        with connect() as db:
            db.execute('BEGIN IMMEDIATE')
            save_import_candidates(db,found,int(time.time()))
            # A known listing may have been marked inactive by an older partial
            # catalog refresh. Restore only IDs confirmed active by Etsy.
            for x in active:
                lid=str(x.get('listing_id') or '')
                if lid.isdigit():
                    db.execute("""UPDATE stock_listings SET state='active',title=?
                        WHERE id=? AND state!='active'""",
                        (html.unescape(str(x.get('title') or 'Produkt')),lid))
        return import_overview()
    finally:
        IMPORT_LOCK.release()


def import_new_listings(ids):
    if not isinstance(ids,list) or not 1<=len(ids)<=20:
        raise ValueError('Bitte 1 bis 20 neue Artikel pro Import auswählen.')
    ids=[str(x) for x in ids]
    if len(set(ids))!=len(ids) or any(not lid.isdigit() or len(lid)>32 for lid in ids):
        raise ValueError('Ungültige oder doppelte Etsy-Artikel-ID.')
    check_cooldown()
    if not IMPORT_LOCK.acquire(blocking=False):
        raise ValueError('Ein Etsy-Abgleich läuft bereits. Bitte danach erneut importieren.')
    try:
        with connect() as db:
            pending={r['id'] for r in db.execute('SELECT id FROM stock_import_candidates')}
            imported={r['id'] for r in db.execute('SELECT id FROM stock_listings')}
        if any(lid not in pending or lid in imported for lid in ids):
            raise ValueError('Artikelauswahl ist nicht mehr aktuell. Bitte die Vorschläge neu laden.')
        listings=[]
        for lid in ids:
            listing=api_request(f'/application/listings/{lid}')
            if str(listing.get('listing_id') or '')!=lid or listing.get('state')!='active':
                raise ValueError('Ein ausgewählter Artikel ist bei Etsy nicht mehr aktiv. Bitte erneut suchen.')
            listings.append(listing)
        details=fetch_listing_details(listings)
        for listing,_,error,_,valid in details:
            if not valid:
                title=html.unescape(str(listing.get('title') or 'Artikel'))
                raise ValueError('Import von '+title[:100]+' nicht möglich: '+(error or 'Varianten fehlen.'))
        now=int(time.time())
        with connect() as db:
            db.execute('BEGIN IMMEDIATE')
            write_catalog_listings(db,details,now)
            db.executemany('DELETE FROM stock_import_candidates WHERE id=?',[(lid,) for lid in ids])
        result=import_overview()
        result['imported']=len(ids)
        return result
    finally:
        IMPORT_LOCK.release()


def money_eur(value):
    if not isinstance(value,dict) or value.get('currency_code')!='EUR':
        return None
    amount,divisor=value.get('amount'),value.get('divisor')
    if type(amount) is not int or type(divisor) is not int or divisor<=0 or amount<0:
        return None
    return amount/divisor


def record_sales_amounts(db,receipt,transactions):
    rid=str(receipt.get('receipt_id') or '')
    if not rid.isdecimal(): return
    db.execute("""INSERT INTO pp_sales_amounts VALUES(?,?,?) ON CONFLICT(receipt_id)
        DO UPDATE SET amount_eur=COALESCE(excluded.amount_eur,amount_eur),updated=excluded.updated""",
        (rid,money_eur(receipt.get('grandtotal')),int(time.time())))
    for tx in transactions:
        tid=str(tx.get('transaction_id') or '')
        price=money_eur(tx.get('price'))
        qty=tx.get('quantity')
        if tid.isdecimal() and price is not None and type(qty) is int and qty>0:
            db.execute("""INSERT INTO pp_sales_line_amounts VALUES(?,?) ON CONFLICT(transaction_id)
                DO UPDATE SET amount_eur=excluded.amount_eur""",(tid,price*qty))


def fetch_receipts(shop, include_orders=False, modified_since=None, reconcile_open=True):
    # A calendar month may have 31 days (and a DST change).
    now=int(time.time())
    today=dt.datetime.fromtimestamp(now,ZoneInfo('Europe/Berlin'))
    since=min(now-30*86400,int(today.replace(day=1,hour=0,minute=0,second=0,microsecond=0).timestamp()))
    base=f'/application/shops/{shop}/receipts'
    full=modified_since is None
    if full:
        recent=pages(base,{'min_created':since,'was_paid':'true'})
    else:
        recent=pages(base,{'min_last_modified':max(946684800,int(modified_since)-RECEIPT_OVERLAP),
                           'was_paid':'true','sort_on':'updated','sort_order':'asc'})
    opened=pages(base,{'was_paid':'true','was_shipped':'false'}) if full or reconcile_open else []
    receipts={str(r['receipt_id']):r for r in recent+opened}
    # Missing from a delta is not a cancellation. Only reconcile tracked open
    # receipts against a complete open-order read, then verify missing IDs.
    if full or reconcile_open:
        with connect() as db:
            tracked={str(r[0]) for r in db.execute("""
                SELECT DISTINCT t.receipt_id FROM stock_transactions t
                LEFT JOIN pp_local_orders local ON local.id=t.receipt_id
                WHERE t.status='open' AND local.id IS NULL""")}
            tracked.update(str(r[0]) for r in db.execute("""
                SELECT receipts.id FROM stock_receipts receipts
                LEFT JOIN pp_local_orders local ON local.id=receipts.id
                WHERE local.id IS NULL"""))
        for rid in (rid for rid in tracked-receipts.keys() if rid.isdecimal()):
            receipts[rid]=api_request(base+'/'+rid)
            time.sleep(.3)
    result=[]
    amounts=[]
    orders=[]
    for rid,r in receipts.items():
        status=receipt_status(r)
        txs=r.get('transactions')
        if not isinstance(txs,list):
            txs=pages(base+'/'+rid+'/transactions')
        if status in ('open','shipped') and not txs:
            raise ValueError('Eine bezahlte Bestellung enthält keine Positionen. Abgleich abgebrochen.')
        amounts.append((r,txs))
        lines=[]
        ship_dates=[value for value in [r.get('expected_ship_date'),r.get('ship_by_date')]
                    + [t.get('expected_ship_date') for t in txs]
                    if type(value) is int and value>0]
        for tx in txs:
            tid=str(tx.get('transaction_id') or '')
            lid=str(tx.get('listing_id') or '')
            if not tid.isdigit() or not lid.isdigit():
                raise ValueError('Ungültige Etsy-Bestellposition.')
            qty=integer(tx.get('quantity'),1)
            created=int(r.get('create_timestamp') or r.get('created_timestamp') or 0)
            result.append((tid,rid,lid,str(tx.get('product_id') or ''),signature(tx.get('variations'),True),qty,created,status))
            variations=[]
            for prop in tx.get('variations') or []:
                name=html.unescape(str(prop.get('formatted_name') or prop.get('property_name') or 'Variante'))
                value=html.unescape(str(prop.get('formatted_value') or prop.get('value') or ''))
                if value: variations.append(f'{name}: {value}')
            lines.append({'transaction_id':tid,'listing_id':lid,'quantity':qty,
                          'title':html.unescape(str(tx.get('title') or 'Artikel')),
                          'variant':' · '.join(variations)})
        if status=='open':
            customer=html.unescape(str(r.get('name') or 'Kunde nicht angegeben')).strip()[:120]
            orders.append((rid,int(r.get('create_timestamp') or r.get('created_timestamp') or 0),
                           min(ship_dates) if ship_dates else 0,customer,
                           json.dumps(lines,ensure_ascii=False)))
    def persist_amounts():
        with connect() as db:
            db.execute('BEGIN IMMEDIATE')
            for receipt,txs in amounts:
                record_sales_amounts(db,receipt,txs)
    retry_db(persist_amounts)
    return (result,set(receipts),orders) if include_orders else (result,set(receipts))


def write_catalog_listings(db,catalog,now):
    """Insert/update Etsy metadata without resetting stock, production or 3MF data."""
    for listing,image,error,rows,valid in (catalog or []):
        lid=str(listing['listing_id'])
        qty=listing.get('quantity')
        if type(qty) is not int: qty=None
        db.execute('''INSERT INTO stock_listings(id,title,image,etsy_qty,state,inventory_error,updated)
          VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,
          image=CASE WHEN excluded.image='' THEN stock_listings.image ELSE excluded.image END,
          etsy_qty=excluded.etsy_qty,state=excluded.state,inventory_error=excluded.inventory_error,updated=excluded.updated''',
          (lid,html.unescape(str(listing.get('title') or 'Produkt')),image,qty,str(listing.get('state') or 'active'),error,now))
        if qty is not None and qty>=0:
            db.execute("""INSERT INTO etsy_stock_reference(listing_id,variant_id,peak_qty,updated)
                VALUES(?,'',?,?) ON CONFLICT(listing_id,variant_id) DO UPDATE SET
                peak_qty=MAX(peak_qty,excluded.peak_qty),updated=excluded.updated""",(lid,qty,now))
        if valid:
            db.execute('UPDATE stock_items SET enabled=0 WHERE listing_id=?',(lid,))
            for row in rows:
                db.execute('''INSERT INTO stock_items(id,listing_id,product_id,label,signature,etsy_qty,enabled)
                  VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET product_id=excluded.product_id,
                  label=excluded.label,etsy_qty=excluded.etsy_qty,enabled=excluded.enabled''',row)
                if type(row[5]) is int and row[5]>=0:
                    db.execute("""INSERT INTO etsy_stock_reference(listing_id,variant_id,peak_qty,updated)
                      VALUES(?,?,?,?) ON CONFLICT(listing_id,variant_id) DO UPDATE SET
                      peak_qty=MAX(peak_qty,excluded.peak_qty),updated=excluded.updated""",
                      (lid,row[0],row[5],now))
    db.executemany('DELETE FROM stock_import_candidates WHERE id=?',
                   [(str(entry[0]['listing_id']),) for entry in catalog])


@retry_db_only
def apply_snapshot(catalog, transactions, receipt_ids, warning='', orders=None, candidates=None):
    now=int(time.time())
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        previous_sync=int(cfg(db,'stock_last_sync','0'))
        # Only a complete catalog may retire missing listings. Keep stocks for recovery.
        if catalog is not None and not warning:
            returned={str(entry[0]['listing_id']) for entry in catalog}
            for existing in db.execute('SELECT id FROM stock_listings').fetchall():
                if existing['id'] not in returned:
                    db.execute("UPDATE stock_listings SET state='removed' WHERE id=?",(existing['id'],))
        # Only approved products receive inventory records; new Etsy IDs wait in settings.
        write_catalog_listings(db,catalog or [],now)
        if candidates is not None:
            save_import_candidates(db,candidates,now)
        old={r['id']:dict(r) for r in db.execute('SELECT * FROM stock_transactions')}
        items=[dict(r) for r in db.execute('SELECT * FROM stock_items')]
        observed=set()
        for tid,rid,lid,pid,sig,qty,created,status in transactions:
            observed.add(tid)
            candidates=[i for i in items if i['listing_id']==lid and ((pid and i['product_id']==pid) or i['signature']==sig)]
            iid=candidates[0]['id'] if len(candidates)==1 else None
            prior=old.get(tid)
            newly_shipped=status=='shipped' and ((prior and prior['status']=='open') or (not prior and previous_sync and created>previous_sync))
            if newly_shipped:
                # Assigned pieces still being printed have never entered physical
                # stock. Deduct only the shipped pieces that were booked into it.
                linked=db.execute('SELECT item_id,printing,allocated,assembled FROM stock_order_prints WHERE transaction_id=?',(tid,)).fetchone()
                target=(prior['item_id'] if prior else None) or (linked['item_id'] if linked else None) or iid
                # Already allocated from finished stock was debited when booked.
                # Running prints never entered stock. Never debit either twice.
                stock_debit=max(0,qty-(linked['printing'] if linked else 0)-(linked['allocated'] if linked else 0)-(linked['assembled'] if linked else 0))
                if target and stock_debit:
                    stock=db.execute('SELECT on_hand FROM stock_items WHERE id=?',(target,)).fetchone()
                    if stock and stock['on_hand'] is not None:
                        notice='Versandmenge größer als Lagerbestand: bitte nachzählen.' if stock['on_hand']<stock_debit else ''
                        db.execute('UPDATE stock_items SET on_hand=MAX(0,on_hand-?),revision=revision+1,notice=? WHERE id=?',(stock_debit,notice,target))
            db.execute('''INSERT INTO stock_transactions VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
              receipt_id=excluded.receipt_id,listing_id=excluded.listing_id,item_id=excluded.item_id,
              qty=excluded.qty,created=excluded.created,status=excluded.status''',(tid,rid,lid,iid,qty,created,status))
        filament_planner.record_synced(db, transactions)
        for tid,_,_,_,_,_,_,status in transactions:
            if status not in ('open','shipped'):
                components.recover_cancelled(db,tid)
        # Removed positions release reservations, never imply shipment.
        for tid,previous in old.items():
            if previous['receipt_id'] in receipt_ids and tid not in observed:
                components.recover_cancelled(db,tid)
                db.execute("UPDATE stock_transactions SET status='excluded' WHERE id=?",(tid,))
        if orders is not None:
            # Replace only receipts confirmed in this complete Etsy snapshot.
            # Canceled, refunded and shipped orders disappear without touching stock.
            for rid in receipt_ids:
                db.execute('DELETE FROM stock_receipts WHERE id=?',(rid,))
            for row in orders:
                db.execute('INSERT INTO stock_receipts(id,created,ship_by,customer,lines_json) VALUES(?,?,?,?,?)',row)
        month_start=int(dt.datetime.fromtimestamp(now,ZoneInfo('Europe/Berlin')).replace(day=1,hour=0,minute=0,second=0,microsecond=0).timestamp())
        db.execute("""DELETE FROM stock_transactions WHERE status!='open' AND created<?
          AND id NOT IN (SELECT transaction_id FROM stock_order_prints WHERE printing>0)""",(min(now-31*86400,month_start),))
        # Retain running jobs even when their orders disappear from the open list.
        db.execute("""DELETE FROM stock_order_prints WHERE printing=0 AND updated<?
          AND transaction_id NOT IN (SELECT id FROM stock_transactions)""",(now-90*86400,))
        db.execute('DELETE FROM stock_actions WHERE created<?',(now-7*86400,))
        put_cfg(db,'stock_last_sync',now)
        if catalog is not None:
            put_cfg(db,'stock_last_catalog_sync',now)
            put_cfg(db,'stock_last_availability_sync',now)
            put_cfg(db,'stock_warning',warning)


def refresh_shop_availability(shop, transactions, force=False, scan_variants=True):
    """Refresh listing quantities, optionally scanning a bounded rolling variant batch.
    Explicit full variant checks remain available to internal callers.
    Physical stock, reservations and customer orders are never overwritten.
    """
    with STATUS_LOCK:
        STATUS['message']='Etsy-Verfügbarkeit prüfen …'
    fallback=False
    try:
        active=pages(f'/application/shops/{shop}/listings',{'state':'active'})
        sold_out=pages(f'/application/shops/{shop}/listings',{'state':'sold_out'})
    except RuntimeError as exc:
        if 'HTTP 403' not in str(exc):
            raise
        active=pages(f'/application/shops/{shop}/listings/active')
        sold_out=[]
        fallback=True
    summaries={str(row.get('listing_id') or ''):row for row in active+sold_out
               if str(row.get('listing_id') or '').isdigit()}
    with connect() as db:
        known={r['id']:r['state'] for r in db.execute('SELECT id,state FROM stock_listings')}
        previous_tx={r[0] for r in db.execute('SELECT id FROM stock_transactions')}
        cursor=max(0,int(cfg(db,'stock_availability_cursor','0')))
    # If the Etsy token permits only the /active endpoint, confirm missing
    # formerly active listings directly rather than silently treating them as OK.
    if fallback:
        missing=[lid for lid,state in known.items()
                 if state=='active' and lid not in summaries]
        for lid in missing[:24]:
            try:
                item=api_request(f'/application/listings/{lid}')
                if str(item.get('listing_id') or '')==lid:
                    summaries[lid]=item
            except EtsyRateLimited:
                raise
            except RuntimeError:
                pass
    ids=sorted(lid for lid in known if lid in summaries and
               summaries[lid].get('state') in ('active','sold_out'))
    changed={str(lid) for tid,rid,lid,pid,sig,qty,created,status in transactions
             if str(tid) not in previous_tx and status in ('open','shipped')}
    batch=ids[cursor % len(ids):] + ids[:cursor % len(ids)] if ids else []
    selected=set(ids if force else batch[:12]) if scan_variants or force else set()
    if scan_variants or force:
        selected.update(changed.intersection(ids))
    to_scan=[summaries[lid] for lid in ids if lid in selected]
    if to_scan:
        with STATUS_LOCK:
            STATUS['message']='Etsy-Varianten prüfen: '+str(len(to_scan))+' Artikel'
    details=fetch_listing_details(to_scan,include_images=False) if to_scan else []
    def persist_availability():
        now=int(time.time())
        with connect() as db:
            db.execute('BEGIN IMMEDIATE')
            untracked=[]
            for lid,row in summaries.items():
                state=str(row.get('state') or '')
                if state not in ('active','sold_out'):
                    continue
                qty=row.get('quantity')
                qty=qty if type(qty) is int and qty>=0 else None
                if qty is not None:
                    db.execute("""INSERT INTO etsy_stock_reference(listing_id,variant_id,peak_qty,updated)
                        VALUES(?,'',?,?) ON CONFLICT(listing_id,variant_id) DO UPDATE SET
                        peak_qty=MAX(peak_qty,excluded.peak_qty),updated=excluded.updated""",
                        (lid,qty,now))
                if lid not in known:
                    reference=db.execute("""SELECT peak_qty FROM etsy_stock_reference
                        WHERE listing_id=? AND variant_id=''""",(lid,)).fetchone()
                    untracked.append({'id':lid,
                                      'title':html.unescape(str(row.get('title') or 'Etsy-Artikel')),
                                      'state':state,'etsy_qty':qty,
                                      'etsy_reference_qty':reference[0] if reference else None,
                                      'items':[]})
                    continue
                db.execute('''UPDATE stock_listings SET etsy_qty=?,state=?,updated=?
                    WHERE id=?''',(qty,state,now,lid))
            write_catalog_listings(db,details,now)
            # Read-only Etsy alerts include unimported products; do not silently
            # ignore a sold-out Etsy listing just because it is not in the catalog.
            put_cfg(db,'stock_untracked_availability',json.dumps(untracked,ensure_ascii=False))
            put_cfg(db,'stock_last_availability_sync',now)
            if scan_variants or force:
                put_cfg(db,'stock_availability_cursor',
                        0 if not ids or force else (cursor+min(12,len(ids)))%len(ids))
                put_cfg(db,'stock_last_variant_sync',now)
    retry_db(persist_availability)


def synchronize(force_availability=False):
    started=int(time.time())
    with connect() as db:
        shop=cfg(db,'shop_id')
        existing=db.execute('SELECT COUNT(*) FROM stock_listings').fetchone()[0]
        catalog_at=int(cfg(db,'stock_last_catalog_sync',cfg(db,'stock_last_sync','0')))
        cursor=int(cfg(db,'stock_receipt_cursor','0'))
        full_at=int(cfg(db,'stock_last_receipt_reconcile','0'))
        open_at=int(cfg(db,'stock_last_open_reconcile','0'))
        availability_at=int(cfg(db,'stock_last_availability_sync','0'))
        variant_at=int(cfg(db,'stock_last_variant_sync','0'))
        counter_at=int(cfg(db,'stock_last_shop_counter','0'))
    if not shop.isdigit(): raise ValueError('Bitte Etsy unter Einstellungen verbinden.')
    full=not cursor or not full_at or started-full_at>=RECEIPT_RECONCILE_INTERVAL
    reconcile_open=full or force_availability or started-open_at>=OPEN_RECEIPT_INTERVAL
    with STATUS_LOCK: STATUS['message']='Neue und geänderte Etsy-Bestellungen abrufen …'
    if full:
        transactions,receipts,orders=fetch_receipts(shop,include_orders=True)
    else:
        transactions,receipts,orders=fetch_receipts(shop,include_orders=True,
                            modified_since=cursor,reconcile_open=reconcile_open)

    def store_orders(catalog=None,warning='',candidates=None):
        # Persist only confirmed receipts. Advance the watermark only after
        # the database snapshot succeeds, with overlap for boundary updates.
        apply_snapshot(catalog,transactions,receipts,warning,orders,candidates)
        def save_watermark():
            with connect() as db:
                db.execute('BEGIN IMMEDIATE')
                put_cfg(db,'stock_receipt_cursor',started)
                if reconcile_open: put_cfg(db,'stock_last_open_reconcile',started)
                if full: put_cfg(db,'stock_last_receipt_reconcile',started)
                if catalog is not None: put_cfg(db,'stock_last_variant_sync',started)
        retry_db(save_watermark)

    due=not catalog_at or started-catalog_at>=CATALOG_INTERVAL
    if due:
        with STATUS_LOCK: STATUS['message']='Täglichen Produktkatalog abrufen …'
        try:
            catalog,warning,candidates=fetch_catalog(shop)
        except Exception:
            store_orders()
            raise
        store_orders(catalog,warning,candidates)
    else:
        # Manual refresh reads listing summaries, not every variant. A scheduled
        # variant scan is at most hourly; unchanged listings are rotated.
        availability_due=force_availability or not availability_at or started-availability_at>=AVAILABILITY_INTERVAL
        variants_due=not variant_at or started-variant_at>=VARIANT_INTERVAL
        if availability_due or variants_due:
            try:
                refresh_shop_availability(shop,transactions,scan_variants=variants_due)
            except Exception:
                store_orders()
                raise
        store_orders()

    # Lifetime sales counter is independent of the three-minute order poll.
    if not counter_at or started-counter_at>=SHOP_COUNTER_INTERVAL:
        try:
            shop_data=api_request('/application/shops/'+shop)
            sold=shop_data.get('transaction_sold_count')
            def save_sales_counter():
                with connect() as db:
                    if type(sold) is int and sold>=0:
                        put_cfg(db,'etsy_sales_total',str(sold))
                    put_cfg(db,'stock_last_shop_counter',started)
            retry_db(save_sales_counter)
        except EtsyRateLimited:
            raise
        except Exception as exc:
            log.warning('Etsy-Verkaufszähler derzeit nicht verfügbar: %s',type(exc).__name__)
            def defer_counter():
                with connect() as db: put_cfg(db,'stock_last_shop_counter',started)
            retry_db(defer_counter)


def run_sync(force_availability=False):
    check_cooldown()
    if not IMPORT_LOCK.acquire(blocking=False): return False
    with STATUS_LOCK: STATUS.update(running=True,error=None,message='Etsy wird abgeglichen …')
    def job():
        try:
            synchronize(force_availability=force_availability)
        except Exception as exc:
            log.warning('Etsy-Abgleich fehlgeschlagen: %s',type(exc).__name__)
            with STATUS_LOCK:
                STATUS['error']=('Etsy-Abgleich vorübergehend durch eine Datenbanksperre unterbrochen. Gespeicherte Bestellungen bleiben erhalten. Bitte erneut abgleichen.' if sqlite_busy(exc) else str(exc)[:300])
        finally:
            with STATUS_LOCK: STATUS.update(running=False,message='')
            IMPORT_LOCK.release()
    threading.Thread(target=job,daemon=True).start()
    return True


def recommendation(stock, printing, demand, sold7, sold30, minimum, days, made_to_order, active=True):
    if stock is None: return {'need':None,'coverage':None,'target':None,'level':'unknown'}
    rate=max(sold7/7,sold30/30)
    target=0 if made_to_order or not active else max(minimum,math.ceil(rate*days))
    need=max(0,demand+target-stock-printing)
    free=max(0,stock-demand)
    coverage=round(free/rate,1) if rate else None
    level='red' if demand>stock+printing or (active and not made_to_order and stock+printing==0 and target>0) else 'yellow' if need else 'green'
    return {'need':need,'coverage':coverage,'target':target,'level':level}




def etsy_stock_alerts(listings, percent=25):
    """Etsy-only 25%-style alerts, compared with the highest observed Etsy count."""
    result=[]
    for listing in listings:
        if listing.get('state') not in ('active','sold_out'):
            continue
        total=listing.get('etsy_qty')
        total=total if type(total) is int and total>=0 else None
        baseline=listing.get('etsy_reference_qty')
        baseline=baseline if type(baseline) is int and baseline>=0 else None
        threshold=math.ceil(baseline*percent/100) if baseline is not None else None
        sold_out=listing.get('state')=='sold_out'
        valid_variants=[v for v in listing.get('items',[]) if v.get('enabled') and
                        type(v.get('etsy_qty')) is int and v['etsy_qty']>=0]
        # Use listing quantity as a fallback only: variants can have independent Etsy stock.
        use_total=not valid_variants
        listing_low=(total==0 or (use_total and total is not None and threshold is not None and total<=threshold))
        variants=[]
        for item in valid_variants:
            qty=item['etsy_qty']
            base=item.get('etsy_reference_qty')
            base=base if type(base) is int and base>=0 else qty
            limit=math.ceil(base*percent/100)
            if qty>limit:
                continue
            variants.append({'id':str(item['id']),'label':str(item['label']),
                             'etsy_qty':qty,'etsy_reference_qty':base,
                             'warning_at':limit,'sold30':int(item.get('sold30') or 0)})
        if not (sold_out or listing_low or variants):
            continue
        variants.sort(key=lambda v:(v['etsy_qty'],-v['sold30'],v['label'].casefold()))
        has_zero=sold_out or total==0 or any(v['etsy_qty']==0 for v in variants)
        result.append({
            'listing_id':str(listing['id']),
            'title':str(listing['title']),
            'state':listing['state'],
            'etsy_qty':total,
            'etsy_reference_qty':baseline,
            'warning_at':threshold,
            'severity':'empty' if has_zero else 'low',
            'affected_variants':len(variants),
            'variants':[{'id':v['id'],'label':v['label'],'etsy_qty':v['etsy_qty'],
                         'etsy_reference_qty':v['etsy_reference_qty'],'warning_at':v['warning_at']}
                        for v in variants[:3]],
            'more_variants':max(0,len(variants)-3)
        })
    result.sort(key=lambda x:(0 if x['severity']=='empty' else 1,
                              x['etsy_qty'] if x['etsy_qty'] is not None else 999999,
                              x['title'].casefold()))
    return result

def order_period_counts(db, now):
    """Count receipts, not individual positions, including completed orders."""
    berlin=ZoneInfo('Europe/Berlin')
    today=dt.datetime.fromtimestamp(now,berlin).date()
    day,week,month=today,today-dt.timedelta(days=today.weekday()),today.replace(day=1)
    starts={key:int(dt.datetime.combine(date,dt.time(),berlin).timestamp())
            for key,date in [('today',day),('week',week),('month',month)]}
    rows=db.execute('''SELECT t.receipt_id AS id,MIN(t.created) AS created
        FROM stock_transactions t LEFT JOIN pp_local_orders l ON l.id=t.receipt_id
        WHERE l.id IS NULL AND t.status IN ('open','shipped') AND t.created BETWEEN ? AND ?
        GROUP BY t.receipt_id
        UNION ALL
        SELECT id,created FROM pp_local_orders WHERE status IN ('open','completed')
        AND created BETWEEN ? AND ?''',(min(starts.values()),now,min(starts.values()),now))
    counts=dict.fromkeys(starts,0)
    for row in rows:
        for key,start in starts.items():
            if row['created']>=start: counts[key]+=1
    return counts


_revenue_lock=threading.Lock()
_revenue_last_attempt=0.
_revenue_error=""

def revenue_cockpit(refresh=True):
    global _revenue_last_attempt,_revenue_error
    with connect() as db:
        raw=cfg(db,'revenue_cockpit_connection')
        saved=cfg(db,'revenue_cockpit_snapshot')
    if not raw:
        return {'configured':False,'snapshot':None,'stale':True,'error':''}
    if refresh and (not _revenue_last_attempt or time.monotonic()-_revenue_last_attempt>=90) and _revenue_lock.acquire(False):
        try:
            # Reload under the same lock used for connection changes.
            with connect() as db:
                raw=cfg(db,'revenue_cockpit_connection')
                saved=cfg(db,'revenue_cockpit_snapshot')
            if not raw:
                return {'configured':False,'snapshot':None,'stale':True,'error':''}
            _revenue_last_attempt=time.monotonic()
            try:
                fresh=farm_stats.fetch_revenue_snapshot(farm_stats.revenue_connection(json.loads(raw)))
                encoded=json.dumps(fresh,ensure_ascii=False)
                if encoded!=saved:
                    with connect() as db:put_cfg(db,'revenue_cockpit_snapshot',encoded)
                saved=encoded
                _revenue_error=""
            except (ValueError,TypeError):
                _revenue_error="Abgleich fehlgeschlagen. Letzter bestätigter Stand bleibt erhalten."
        finally:
            _revenue_lock.release()
    try:
        snapshot=farm_stats.validate_revenue_snapshot(json.loads(saved)) if saved else None
    except (ValueError,TypeError):
        snapshot=None
    return {'configured':True,'snapshot':snapshot,
            'stale':bool(_revenue_error) or farm_stats.revenue_snapshot_stale(snapshot),'error':_revenue_error}


def configure_revenue_cockpit(data):
    global _revenue_last_attempt,_revenue_error
    action=data.get('action')
    if action not in ('connect','disconnect'):
        raise ValueError('Unbekannte Umsatz-Verbindungsaktion.')
    with _revenue_lock:
        if action=='disconnect':
            with connect() as db:
                db.execute("DELETE FROM config WHERE k IN ('revenue_cockpit_connection','revenue_cockpit_snapshot')")
        else:
            connection=farm_stats.revenue_connection(data)
            snapshot=farm_stats.fetch_revenue_snapshot(connection)
            with connect() as db:
                put_cfg(db,'revenue_cockpit_connection',json.dumps(connection))
                put_cfg(db,'revenue_cockpit_snapshot',json.dumps(snapshot,ensure_ascii=False))
        _revenue_last_attempt=time.monotonic()
        _revenue_error=""
    return revenue_cockpit(refresh=False)


def sales_statistics(db,period):
    now=dt.datetime.now(ZoneInfo('Europe/Berlin'))
    start=filament_stats._period_start(period,now)
    since=int(start.timestamp()) if start else 0
    rows=db.execute("""SELECT s.receipt_id,s.listing_id,s.quantity,
        COALESCE(l.title,'Artikel '+s.listing_id) AS title,a.amount_eur
        FROM pp_filament_sales s LEFT JOIN stock_listings l ON l.id=s.listing_id
        LEFT JOIN pp_sales_line_amounts a ON a.transaction_id=s.transaction_id
        WHERE s.created>=? AND s.created<=? AND s.status IN ('open','shipped')""",
        (since,int(now.timestamp()))).fetchall()
    receipts={r['receipt_id'] for r in rows}
    amounts={r['receipt_id']:r['amount_eur'] for r in db.execute('SELECT receipt_id,amount_eur FROM pp_sales_amounts')
             if r['receipt_id'] in receipts and r['amount_eur'] is not None}
    products={}
    for r in rows:
        p=products.setdefault(r['listing_id'],{'title':r['title'],'quantity':0,'revenue':0,'missing':0})
        p['quantity']+=r['quantity']
        if r['amount_eur'] is None: p['missing']+=1
        else: p['revenue']+=r['amount_eur']
    local_count=db.execute("""SELECT COUNT(*) FROM pp_local_orders WHERE status IN ('open','completed')
        AND created BETWEEN ? AND ?""",(since,int(now.timestamp()))).fetchone()[0]
    history=db.execute('SELECT checked_at FROM pp_filament_history_state WHERE id=1').fetchone()
    return {'orders':len(receipts),'local_orders':local_count,'items':sum(r['quantity'] for r in rows),
            'revenue':round(sum(amounts.values()),2),'revenue_missing':len(receipts)-len(amounts),
            'top_quantity':sorted(products.values(),key=lambda p:-p['quantity'])[:5],
            'top_revenue':sorted((p for p in products.values() if not p['missing']),key=lambda p:-p['revenue'])[:5],
            'history_imported':bool(history and history['checked_at'])}


def overview():
    now=int(time.time())
    with connect() as db:
        listings=[dict(r) for r in db.execute('SELECT * FROM stock_listings')]
        items=[dict(r) for r in db.execute('SELECT * FROM stock_items')]
        txs=[dict(r) for r in db.execute('SELECT * FROM stock_transactions')]
        order_counts=order_period_counts(db,now)
        sales_total=cfg(db,'etsy_sales_total')
        bulk_ids={r['receipt_id'] for r in db.execute('SELECT receipt_id FROM pp_order_bulk_completion')}
        receipt_rows=[dict(r) for r in db.execute('''SELECT r.* FROM stock_receipts r
          LEFT JOIN pp_local_orders o ON o.id=r.id
          WHERE o.id IS NULL OR o.status='open' ''')]
        print_rows=[dict(r) for r in db.execute('SELECT * FROM stock_order_prints')]
        days=int(cfg(db,'stock_days','7'))
        etsy_percent=max(1,min(100,int(cfg(db,'etsy_alert_percent','25'))))
        etsy_refs={(r['listing_id'],r['variant_id']):r['peak_qty']
                   for r in db.execute('SELECT * FROM etsy_stock_reference')}
        try:
            untracked=json.loads(cfg(db,'stock_untracked_availability','[]'))
            if not isinstance(untracked,list): untracked=[]
        except (TypeError,ValueError):
            untracked=[]
        try:
            production_cloud_links=json.loads(cfg(db,'production_cloud_links','{}'))
            if not isinstance(production_cloud_links,dict): production_cloud_links={}
        except (ValueError,TypeError): production_cloud_links={}
        cloud_profiles=production_cloud_profiles(db)
        sync_at=int(cfg(db,'stock_last_sync','0'))
        configured=bool(cfg(db,'keystring') and cfg(db,'callback'))
        authorized=bool(cfg(db,'access_token'))
        warning=cfg(db,'stock_warning')
        catalog_at=int(cfg(db,'stock_last_catalog_sync',cfg(db,'stock_last_sync','0')))
        availability_at=int(cfg(db,'stock_last_availability_sync',str(catalog_at)))
        cooldown=int(cfg(db,'etsy_rate_limit_until','0'))
        api_day=etsy_api_day()
        api_count=int(cfg(db,'etsy_api_count','0')) if cfg(db,'etsy_api_count_day')==api_day else 0
        action=db.execute('SELECT * FROM stock_actions WHERE undone=0 ORDER BY created DESC,rowid DESC LIMIT 1').fetchone()
        undo=None
        priority_dismissed=[r['key'] for r in db.execute(
            'SELECT key FROM priority_dismissals ORDER BY dismissed_at DESC,key')]
        if action:
            item=db.execute('SELECT revision FROM stock_items WHERE id=?',(action['item_id'],)).fetchone()
            if item and item['revision']==action['after_revision']:
                undo=action['id']
    tx_by_id={t['id']:t for t in txs}
    prints_by_tx={p['transaction_id']:p for p in print_rows}
    # Reuse indexed transactions, items and print jobs across all product cards.
    # The former nested scans multiplied every stock edit by all historical Etsy
    # orders and variants, particularly expensive on a low-power HA host.
    from collections import defaultdict
    sales_by_listing=defaultdict(list)
    sales_by_item=defaultdict(list)
    local_reservations_by_item=defaultdict(list)
    review_by_listing=defaultdict(int)
    items_by_listing=defaultdict(list)
    jobs_by_item=defaultdict(list)
    for item in items:
        items_by_listing[item['listing_id']].append(item)
    for transaction in txs:
        is_local=str(transaction['receipt_id']).startswith('LOK-')
        if transaction['status'] in ('open','shipped') and not is_local:
            sales_by_listing[transaction['listing_id']].append(transaction)
            if transaction['item_id']:
                sales_by_item[transaction['item_id']].append(transaction)
        elif transaction['status']=='open' and is_local and transaction['item_id']:
            local_reservations_by_item[transaction['item_id']].append(transaction)
        elif transaction['status']=='review' and not is_local:
            review_by_listing[transaction['listing_id']]+=transaction['qty']
    for job in print_rows:
        if job['printing']>0:
            jobs_by_item[job['item_id']].append(job)
    # Successfully finished order-linked prints are still physically on hand
    # until shipment. They must not be reassigned to another Etsy order.
    locked_finished={}
    for job in print_rows:
        if tx_by_id.get(job['transaction_id'],{}).get('status')=='open':
            iid=job['item_id']
            locked_finished[iid]=locked_finished.get(iid,0)+job['finished']
    for listing in listings:
        listing['etsy_reference_qty']=etsy_refs.get((listing['id'],''),listing['etsy_qty'])
        sales=sales_by_listing[listing['id']]
        listing['sold30']=sum(t['qty'] for t in sales if t['created']>=now-30*86400)
        listing['sold24h']=sum(t['qty'] for t in sales if t['created']>=now-86400)
        listing['sold3']=sum(t['qty'] for t in sales if t['created']>=now-3*86400)
        listing['sold7']=sum(t['qty'] for t in sales if t['created']>=now-7*86400)
        listing['unmatched']=sum(t['qty'] for t in sales if t['status']=='open' and not t['item_id'])
        listing['review']=review_by_listing[listing['id']]
        variants=[]
        for item in items_by_listing[listing['id']]:
            item['etsy_reference_qty']=etsy_refs.get((listing['id'],item['id']),item['etsy_qty'])
            lines=sales_by_item[item['id']]
            item['sold24h']=sum(t['qty'] for t in lines if t['created']>=now-86400)
            item['sold3']=sum(t['qty'] for t in lines if t['created']>=now-3*86400)
            item['sold7']=sum(t['qty'] for t in lines if t['created']>=now-7*86400)
            item['sold30']=sum(t['qty'] for t in lines if t['created']>=now-30*86400)
            # Pieces already transferred out of stock are no longer reservations.
            item['reserved']=sum(max(0,t['qty']-prints_by_tx.get(t['id'],{}).get('allocated',0)-prints_by_tx.get(t['id'],{}).get('assembled',0))
                                 for t in (*lines,*local_reservations_by_item[item['id']]) if t['status']=='open')
            item['order_jobs']=[{'transaction_id':j['transaction_id'],'receipt_id':j['receipt_id'],
                                 'printing':j['printing'],'finished':j['finished'],
                                 'status':tx_by_id.get(j['transaction_id'],{}).get('status','unknown')}
                                for j in jobs_by_item[item['id']]]
            item['order_printing']=sum(j['printing'] for j in item['order_jobs'])
            item['allocatable']=None if item['on_hand'] is None else max(0,item['on_hand']-locked_finished.get(item['id'],0))
            item['free']=None if item['on_hand'] is None else max(0,item['on_hand']-item['reserved'])
            active=listing['state'] in ('active','sold_out') and bool(item['enabled'])
            item.update(recommendation(item['on_hand'],item['in_print'],item['reserved'],item['sold7'],item['sold30'],item['minimum'],days,bool(listing['made_to_order']),active))
            if item['enabled'] or item['on_hand'] or item['in_print'] or item['reserved']:
                variants.append(item)
        listing['items']=variants
        listing['need']=sum(i['need'] or 0 for i in variants)
        listing['uninitialized']=sum(i['on_hand'] is None for i in variants)
        listing['level']=min((i['level'] for i in variants),key=lambda l:{'red':0,'yellow':1,'unknown':2,'green':3}[l],default='unknown')
    eligible=sorted([p for p in listings if p['sold30']>=5],key=lambda p:-p['sold30'])
    top={p['id'] for p in eligible[:max(1,math.ceil(len(listings)*.2))]}
    for p in listings: p['bestseller']=p['id'] in top
    listings.sort(key=lambda p:({'red':0,'yellow':1,'unknown':2,'green':3}[p['level']],-p['need'],-p['sold7'],p['title'].casefold()))
    low_etsy=etsy_stock_alerts(listings,etsy_percent) if catalog_at else []
    for alert in etsy_stock_alerts(untracked,etsy_percent):
        alert['untracked']=True
        low_etsy.append(alert)
    low_etsy.sort(key=lambda x:(0 if x['severity']=='empty' else 1,
                                x['etsy_qty'] if x['etsy_qty'] is not None else 999999,
                                x['title'].casefold()))
    images={p['id']:safe_etsy_image_url(p['image']) for p in listings}
    titles={p['id']:p['title'] for p in listings}
    orders=[]
    for receipt in receipt_rows:
        lines=json.loads(receipt['lines_json'])
        for line in lines:
            tx=tx_by_id.get(str(line.get('transaction_id') or ''))
            if tx and tx['receipt_id']==receipt['id'] and tx['status']=='open':
                line['item_id']=tx['item_id']
                job=prints_by_tx.get(tx['id'])
                line['printing']=job['printing'] if job else 0
                line['finished']=job['finished'] if job else 0
                line['allocated']=job['allocated'] if job else 0
                line['assembled']=job['assembled'] if job else 0
                line['remaining']=max(0,tx['qty']-line['printing']-line['finished']-line['allocated']-line['assembled'])
            else:
                line['item_id']=None
                line['printing']=0
                line['finished']=0
                line['allocated']=0
                line['assembled']=0
                line['remaining']=0
            line['image']=images.get(line['listing_id'],'')
            # Receipt titles follow the buyer's language. Use our cached shop title.
            line['title']=(line.get('custom_title') or 'Sonderleistung') if line.get('custom_kind') else (titles.get(line['listing_id']) or 'Artikel '+line['listing_id'])
        orders.append({'id':receipt['id'],'bulk_completed':receipt['id'] in bulk_ids,'customer':receipt['customer'],
                       'created':receipt['created'],'ship_by':receipt['ship_by'],
                       'items':lines,'quantity':sum(line['quantity'] for line in lines)})
    with connect() as db:
        components.snapshot(db,listings,orders)
        local_orders.enrich(db,orders)
    with STATUS_LOCK: status=dict(STATUS)
    return {'production_cloud_links':production_cloud_links,'production_cloud_profiles':cloud_profiles,'orders':orders,'order_counts':order_counts,'etsy_sales_total':int(sales_total) if sales_total.isdigit() else None,'products':listings,'days':days,'last_sync':sync_at,'last_catalog_sync':catalog_at,'last_availability_sync':availability_at,'etsy_alert_percent':etsy_percent,'etsy_stock_alerts':low_etsy,'cooldown_until':cooldown,'etsy_api_calls_today':api_count,'etsy_api_count_day':api_day,'sync':status,'configured':configured,'authorized':authorized,'warning':warning,'undo':undo,'priority_dismissed':priority_dismissed,'version':'0.1'}


def mutate_stock(data):
    iid=str(data.get('id') or '')
    action=data.get('action')
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        row=db.execute('SELECT * FROM stock_items WHERE id=?',(iid,)).fetchone()
        if not row: raise ValueError('Variante nicht gefunden.')
        before={k:row[k] for k in ('on_hand','in_print','minimum','notice')}
        after=dict(before)
        if action=='adjust':
            if row['on_hand'] is None: raise ValueError('Bitte zuerst den tatsächlichen Bestand zählen und eintragen.')
            after['on_hand']=integer(row['on_hand']+integer(data.get('delta'),-1,1))
        elif action=='set':
            if data.get('revision')!=row['revision']: raise ValueError('Bestand wurde inzwischen geändert. Bitte neu laden.')
            after['on_hand']=integer(data.get('quantity'))
            after['notice']=''
        elif action=='printing':
            after['in_print']=integer(row['in_print']+integer(data.get('quantity'),1))
        elif action=='finish':
            if row['on_hand'] is None:
                if 'initial_stock' not in data: raise ValueError('Bitte zuerst den bisherigen Lagerbestand erfassen.')
                starting_stock=integer(data['initial_stock'])
            else:
                starting_stock=row['on_hand']
            linked=db.execute('SELECT COALESCE(SUM(printing),0) FROM stock_order_prints WHERE item_id=?',(iid,)).fetchone()[0]
            qty=integer(data.get('quantity'),1,row['in_print']-linked)
            after['in_print']-=qty
            after['on_hand']=integer(starting_stock+qty)
        elif action=='cancel':
            linked=db.execute('SELECT COALESCE(SUM(printing),0) FROM stock_order_prints WHERE item_id=?',(iid,)).fetchone()[0]
            after['in_print']-=integer(data.get('quantity'),1,row['in_print']-linked)
        elif action=='minimum': after['minimum']=integer(data.get('quantity'))
        else: raise ValueError('Unbekannte Lageraktion.')
        revision=row['revision']+1
        db.execute('UPDATE stock_items SET on_hand=?,in_print=?,minimum=?,notice=?,revision=? WHERE id=?',(*after.values(),revision,iid))
        db.execute('INSERT INTO stock_actions VALUES(?,?,?,?,?,0)',(secrets.token_hex(12),iid,json.dumps(before),revision,int(time.time())))



def mutate_order_bulk(data):
    """Confirm physical order completion without counting or creating shelf stock.
    This never marks Etsy shipped or a local order handed over."""
    rid=str(data.get('receipt_id') or '')
    action=data.get('action')
    if action not in ('complete','reopen'): raise ValueError('Ungültige Aktion.')
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        receipt=db.execute('SELECT lines_json FROM stock_receipts WHERE id=?',(rid,)).fetchone()
        if not receipt: raise ValueError('Bestellung nicht mehr offen.')
        lines=json.loads(receipt['lines_json'])
        txs={r['id']:r for r in db.execute("SELECT * FROM stock_transactions WHERE receipt_id=? AND status='open'",(rid,))}
        if not lines or {str(l['transaction_id']) for l in lines}!=set(txs):
            raise ValueError('Bestellpositionen haben sich geändert. Bitte aktualisieren.')
        if data.get('expected') is not None:
            expected=data['expected']
            if not isinstance(expected,dict) or expected!={tid:tx['qty'] for tid,tx in txs.items()}:
                raise ValueError('Bestellmenge hat sich geändert. Bitte neu prüfen.')
        previous_bulk=db.execute('SELECT lines_json FROM pp_order_bulk_completion WHERE receipt_id=?',(rid,)).fetchone()
        if action=='reopen':
            if not previous_bulk: raise ValueError('Keine gemeinsame Fertigmeldung zum Rückgängigmachen.')
            for tid,mode,qty in json.loads(previous_bulk['lines_json']):
                if tid not in txs: raise ValueError('Bestellung wurde inzwischen geändert.')
                if mode=='custom':
                    local_orders.custom_action(db,{'transaction_id':tid,'action_type':'reopen','quantity':qty})
                elif mode=='component':
                    components.mutate(db,{'transaction_id':tid,'action':'quick-reopen','quantity':qty},integer)
                else:
                    changed=db.execute('UPDATE stock_order_prints SET assembled=assembled-?,updated=? WHERE transaction_id=? AND assembled>=?',
                                       (qty,int(time.time()),tid,qty))
                    if not changed.rowcount: raise ValueError('Position wurde inzwischen geändert.')
            db.execute('DELETE FROM pp_order_bulk_completion WHERE receipt_id=?',(rid,))
            return
        if previous_bulk:
            # A later individual correction or a changed quantity allows a
            # new completion. Never silently ignore a newly open position.
            db.execute('DELETE FROM pp_order_bulk_completion WHERE receipt_id=?',(rid,))
        changes=[]
        for line in lines:
            tid=str(line['transaction_id'])
            tx=txs[tid]
            if line.get('local_custom'):
                job=db.execute('SELECT * FROM pp_local_custom_jobs WHERE transaction_id=?',(tid,)).fetchone()
                qty=tx['qty']-(job['finished'] if job else 0)
                if qty>0:
                    local_orders.custom_action(db,{'transaction_id':tid,'action_type':'finish-direct','quantity':qty})
                    changes.append((tid,'custom',qty))
                continue
            job=db.execute('SELECT * FROM stock_order_prints WHERE transaction_id=?',(tid,)).fetchone()
            item_id=job['item_id'] if job else tx['item_id']
            if not item_id: raise ValueError('Eine Bestellvariante ist noch nicht zugeordnet. Bitte im Auftrag prüfen.')
            finished,allocated,assembled,printing=(job[k] if job else 0 for k in ('finished','allocated','assembled','printing'))
            qty=tx['qty']-finished-allocated-assembled
            if qty<=0: continue
            listing=db.execute('SELECT components_enabled FROM stock_listings WHERE id=?',(tx['listing_id'],)).fetchone()
            if listing and listing['components_enabled'] and not (printing or finished or allocated):
                components.mutate(db,{'transaction_id':tid,'action':'quick-complete','quantity':qty},integer)
                # A bad optional component definition must not leave obsolete running jobs.
                db.execute('UPDATE pp_component_orders SET printing=0 WHERE transaction_id=?',(tid,))
                changes.append((tid,'component',qty))
            else:
                # assembled denotes customer-assigned goods, not inventory.
                # Consume previously recorded running quantities without inventing
                # a stock count, and retain pre-existing finishes/allocations.
                if printing:
                    changed=db.execute('UPDATE stock_items SET in_print=in_print-?,revision=revision+1 WHERE id=? AND in_print>=?',
                                       (printing,item_id,printing))
                    if not changed.rowcount: raise ValueError('Druckbestand nicht konsistent.')
                db.execute("""INSERT INTO stock_order_prints
                    (transaction_id,receipt_id,item_id,printing,finished,allocated,assembled,updated)
                    VALUES(?,?,?,0,0,0,?,?) ON CONFLICT(transaction_id) DO UPDATE
                    SET printing=0,assembled=assembled+excluded.assembled,updated=excluded.updated""",
                    (tid,rid,item_id,qty,int(time.time())))
                changes.append((tid,'direct',qty))
        if changes:
            db.execute('INSERT INTO pp_order_bulk_completion VALUES(?,?)',(rid,json.dumps(changes)))
        elif previous_bulk:
            db.execute('INSERT INTO pp_order_bulk_completion VALUES(?,?)',(rid,previous_bulk['lines_json']))


def mutate_order_print(data):
    """Atomic order-linked print job. Etsy itself is never modified."""
    tid=str(data.get('transaction_id') or '')
    receipt_id=str(data.get('receipt_id') or '')
    action=data.get('action')
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        tx=db.execute('SELECT * FROM stock_transactions WHERE id=? AND receipt_id=?',(tid,receipt_id)).fetchone()
        if not tx: raise ValueError('Etsy-Bestellposition nicht gefunden. Bitte Bestellungen aktualisieren.')
        previous=db.execute('SELECT * FROM stock_order_prints WHERE transaction_id=?',(tid,)).fetchone()
        # An already-started job keeps its original item even if a subsequent
        # Etsy catalog refresh can no longer resolve that older variation.
        item_id=(previous['item_id'] if previous else tx['item_id'])
        row=db.execute('SELECT * FROM stock_items WHERE id=?',(item_id,)).fetchone() if item_id else None
        if not row: raise ValueError('Variante nicht eindeutig zugeordnet. Bitte in Etsy prüfen.')
        if data.get('revision')!=row['revision']:
            raise ValueError('Der Bestand wurde inzwischen geändert. Bitte erneut öffnen.')
        if previous and (previous['receipt_id']!=receipt_id or (action=='printing' and tx['item_id'] and tx['item_id']!=previous['item_id'])):
            raise ValueError('Die Zuordnung dieser Bestellvariante hat sich geändert. Bitte prüfen.')
        printing=previous['printing'] if previous else 0
        finished=previous['finished'] if previous else 0
        allocated=previous['allocated'] if previous else 0
        assembled=previous['assembled'] if previous else 0
        if action in ('allocate','printing','finish-direct'):
            chosen=db.execute('SELECT components_enabled FROM stock_listings WHERE id=?',(tx['listing_id'],)).fetchone()
            legacy=bool(previous and (previous['printing'] or previous['finished'] or previous['allocated']))
            if assembled or (not legacy and chosen and chosen['components_enabled'] and
                    db.execute('SELECT 1 FROM pp_components WHERE listing_id=? LIMIT 1',(tx['listing_id'],)).fetchone()):
                raise ValueError('Bauteilfertigung ist für diesen Auftrag aktiviert. Bitte Bauteile im Auftrag bearbeiten.')
        if action=='allocate':
            if tx['status']!='open':
                raise ValueError('Nur offene Etsy-Aufträge können Lagerbestand erhalten.')
            qty=integer(data.get('quantity'),1,tx['qty']-printing-finished-allocated-assembled)
            if row['on_hand'] is None:
                raise ValueError('Lagerbestand noch nicht erfasst. Erst vorhandene Stückzahl eintragen.')
            # Physical stock contains finished prints reserved for other open
            # orders. Only uncommitted stock may be allocated. This check and
            # the debit run in the same BEGIN IMMEDIATE transaction.
            locked=db.execute("""SELECT COALESCE(SUM(j.finished),0)
                FROM stock_order_prints j
                JOIN stock_transactions t ON t.id=j.transaction_id
                WHERE j.item_id=? AND t.status='open'""",(row['id'],)).fetchone()[0]
            if qty>max(0,row['on_hand']-locked):
                raise ValueError('Nicht genug frei zuordenbare Stücke: fertige Drucke sind für andere Aufträge reserviert. Bitte Druckliste prüfen.')
            # Transfer immediately out of physical inventory into this exact
            # Etsy transaction. Shipment must not debit these pieces again.
            new_stock=row['on_hand']-qty
            new_print=row['in_print']
            allocated+=qty
        elif action=='release':
            if tx['status']!='open':
                raise ValueError('Nach Versand oder Stornierung ist keine Rückbuchung möglich.')
            qty=integer(data.get('quantity'),1,allocated)
            if row['on_hand'] is None:
                raise ValueError('Lagerbestand zuerst erfassen, bevor eine Rückbuchung möglich ist.')
            new_stock=integer(row['on_hand']+qty)
            new_print=row['in_print']
            allocated-=qty
        elif action=='printing':
            if tx['status']!='open':
                raise ValueError('Nur offene bezahlte Etsy-Bestellungen können neue Auftragsdrucke erhalten.')
            qty=integer(data.get('quantity'),1,tx['qty']-printing-finished-allocated-assembled)
            new_stock=row['on_hand']
            new_print=integer(row['in_print']+qty)
            printing+=qty
        elif action=='finish-direct':
            # Manual completion is allowed even when the print-start click was missed.
            # First consume any already-running quantity; remaining quantity is
            # marked printed without inventing a past in_print entry. Exactly the
            # chosen pieces are finished and reserved for this transaction.
            if tx['status']!='open':
                raise ValueError('Nur offene Bestellungen können direkt fertiggemeldet werden.')
            qty=integer(data.get('quantity'),1,tx['qty']-finished-allocated-assembled)
            if row['on_hand'] is None:
                if 'initial_stock' not in data:
                    raise ValueError('Bitte zuerst den vorhandenen Lagerbestand erfassen.')
                baseline=integer(data['initial_stock'],0,100000)
            else:
                baseline=row['on_hand']
            consumed_printing=min(printing,qty)
            printing-=consumed_printing
            new_print=row['in_print']-consumed_printing
            if new_print<0:
                raise ValueError('Druckbestand nicht konsistent. Bitte Lager prüfen.')
            finished+=qty
            new_stock=integer(baseline+qty)
        elif action=='reopen':
            # Undo a mistaken completion on this exact open order line. Finished
            # customer pieces were counted in on_hand but are not free stock.
            # Reverse both ledger and physical count in the same transaction.
            if tx['status']!='open':
                raise ValueError('Nach Versand oder Abschluss ist kein Rückgängig möglich.')
            qty=integer(data.get('quantity'),1,finished)
            if row['on_hand'] is None or row['on_hand']<qty:
                raise ValueError('Lagerbestand reicht für die Rücknahme nicht aus. Bitte Bestand prüfen.')
            finished-=qty
            new_stock=row['on_hand']-qty
            new_print=row['in_print']
        elif action in ('finish','cancel'):
            qty=integer(data.get('quantity'),1,printing)
            if action=='finish' and row['on_hand'] is None and tx['status']!='shipped':
                if 'initial_stock' not in data:
                    raise ValueError('Vor dem Fertigmelden bitte den bisherigen Lagerbestand zählen.')
                starting_stock=integer(data['initial_stock'])
            else:
                starting_stock=row['on_hand']
            printing-=qty
            new_print=row['in_print']-qty
            if new_print<0: raise ValueError('Druckbestand nicht mehr konsistent. Bitte Lager prüfen.')
            if action=='finish':
                finished+=qty
                # If Etsy shipment was already recorded, the assigned pieces
                # were excluded from its stock debit; do not add them now.
                new_stock=row['on_hand'] if tx['status']=='shipped' else integer(starting_stock+qty)
            else:
                new_stock=row['on_hand']
        else:
            raise ValueError('Unbekannte Auftragsdruck-Aktion.')
        db.execute('UPDATE stock_items SET on_hand=?,in_print=?,revision=revision+1 WHERE id=?',
                   (new_stock,new_print,row['id']))
        db.execute("""INSERT INTO stock_order_prints(transaction_id,receipt_id,item_id,printing,finished,allocated,updated)
          VALUES(?,?,?,?,?,?,?) ON CONFLICT(transaction_id) DO UPDATE SET
          printing=excluded.printing,finished=excluded.finished,
          allocated=excluded.allocated,updated=excluded.updated""",
          (tid,receipt_id,row['id'],printing,finished,allocated,int(time.time())))


def undo_action(action_id):
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        row=db.execute('SELECT * FROM stock_actions WHERE id=? AND undone=0',(action_id,)).fetchone()
        if not row: raise ValueError('Diese Änderung wurde bereits zurückgenommen.')
        before=json.loads(row['before_json'])
        result=db.execute('UPDATE stock_items SET on_hand=?,in_print=?,minimum=?,notice=?,revision=revision+1 WHERE id=? AND revision=?',(*before.values(),row['item_id'],row['after_revision']))
        if not result.rowcount: raise ValueError('Zwischenzeitlich geändert oder versendet. Bitte Bestand prüfen.')
        db.execute('UPDATE stock_actions SET undone=1 WHERE id=?',(action_id,))



def filament_history_status():
    with HISTORY_LOCK:
        return dict(HISTORY_STATUS)


def filament_history_import():
    """Explicit full read-only Etsy backfill; runs separately from normal sync."""
    check_cooldown()
    with HISTORY_LOCK:
        if HISTORY_STATUS['running']:
            return dict(HISTORY_STATUS)
        if not IMPORT_LOCK.acquire(blocking=False):
            raise ValueError('Bitte zuerst den laufenden Etsy-Abgleich abwarten.')
        HISTORY_STATUS.update(running=True,message='Etsy-Verkäufe seit Juli 2025 lesen …',error=None)
    def job():
        try:
            with connect() as db:
                shop=cfg(db,'shop_id')
            if not shop.isdigit():
                raise ValueError('Bitte zuerst Etsy verbinden.')
            # Limit by the shop's initial launch date. The standard Etsy
            # pagination helper checks complete results and API cooldown.
            receipts=pages('/application/shops/'+shop+'/receipts',
                           {'min_created':filament_planner.SHOP_START,'was_paid':'true'})
            # Finish all remote reads before writing, so database locks
            # are never held while waiting for Etsy.
            complete=[]
            for r in receipts:
                if not isinstance(r,dict):
                    continue
                rid=str(r.get('receipt_id') or '')
                if not rid.isdecimal():
                    continue
                if not isinstance(r.get('transactions'),list):
                    r['transactions']=pages('/application/shops/'+shop+'/receipts/'+rid+'/transactions')
                complete.append(r)
            seen=0
            with connect() as db:
                db.execute('BEGIN IMMEDIATE')
                for r in complete:
                    seen+=filament_planner.record_history_receipt(db,r,signature,receipt_status)
                    record_sales_amounts(db,r,r.get('transactions') or [])
                db.execute("""INSERT INTO pp_filament_history_state(id,checked_at,count)
                  VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET
                  checked_at=excluded.checked_at,count=excluded.count""",
                  (int(time.time()),seen))
            with HISTORY_LOCK:
                HISTORY_STATUS.update(running=False,message=f'{seen} Verkaufspositionen erfasst.',error=None)
        except Exception as exc:
            log.warning('Historischer Etsy-Import fehlgeschlagen: %s',type(exc).__name__)
            with HISTORY_LOCK:
                HISTORY_STATUS.update(running=False,message='',error=str(exc)[:220])
        finally:
            IMPORT_LOCK.release()
    try:
        threading.Thread(target=job,daemon=True).start()
    except Exception:
        IMPORT_LOCK.release()
        with HISTORY_LOCK:
            HISTORY_STATUS.update(running=False,message='',error='Historienimport konnte nicht gestartet werden.')
        raise
    return filament_history_status()


# Local barcode registry: product identifiers only, never order/customer data.
BAMBU_SHOP='https://bambulab-eu.myshopify.com'
BAMBU_HANDLES={'plabasic':'pla-basic-filament','plamatte':'pla-matte','plasilkplus':'pla-silk-upgrade','petghf':'petg-hf','abs':'abs-filament','asa':'asa-filament'}
# Public manufacturer product barcode verified against independent retailer catalogues.
BAMBU_KNOWN_BARCODE='6977252427401'
BAMBU_KNOWN={'brand':'Bambu Lab','material':'PLA Silk+','color':'Candy Red','manufacturer_code':'13205','color_hex':'#BD1735','spool_g':1000,'sku':'A06-R0-1.75-1000-SPL','purchase_url':BAMBU_SHOP+'/products/pla-silk-upgrade'}
_shop_cache={}
def barcode_value(raw):
    value=str(raw or '').strip().upper()
    if not re.fullmatch(r'(?:[0-9]{8,14}|PP-FILAMENT:[1-9][0-9]{0,8})',value):
        raise ValueError('Bitte EAN/GTIN oder Print & Pulse QR-Code scannen.')
    if value.isdigit():
        if len(value) not in (8,12,13,14) or sum(int(c)*(3 if i%2==0 else 1) for i,c in enumerate(reversed(value[:-1])))%10 != (10-int(value[-1]))%10:
            raise ValueError('Barcode-Prüfziffer ungültig. Bitte erneut scannen.')
        value=value.zfill(14)
    return value

def bambu_shop_variants(handle):
    if handle not in BAMBU_HANDLES.values(): return []
    cached=_shop_cache.get(handle)
    if cached and time.time()-cached[0]<3600: return cached[1]
    try:
        req=urllib.request.Request(BAMBU_SHOP+'/products/'+handle+'.js',headers={'User-Agent':'PrintPulse Material Catalog','Accept':'application/json'})
        with urllib.request.urlopen(req,timeout=4) as res:
            if urllib.parse.urlsplit(res.geturl()).hostname not in ('bambulab-eu.myshopify.com','eu.store.bambulab.com'): return []
            obj=json.loads(res.read(2000000))
        variants=obj.get('variants',[])
        if isinstance(variants,list): 
            _shop_cache[handle]=(time.time(),variants)
            return variants
    except (OSError,ValueError,TypeError,AttributeError): pass
    return []

def filament_shop_link(row,online=False):
    if row['purchase_url']: return {'url':row['purchase_url'],'source':'manual'}
    if filament_key(row['brand'])!='bambulab': return {'url':'','source':'none'}
    handle=BAMBU_HANDLES.get(filament_material_key(row['material']))
    if not handle: return {'url':BAMBU_SHOP+'/collections/bambu-lab-3d-printer-filament','source':'collection'}
    base=BAMBU_SHOP+'/products/'+handle
    if online:
        code=str(row['manufacturer_code'] or '').strip()
        match=[]
        for v in bambu_shop_variants(handle):
            title=str(v.get('title',''))
            if (code and re.search(r'(?<!\d)'+re.escape(code)+r'(?!\d)',title)) or (row['color'] and filament_key(row['color'])==filament_key(re.sub(r'\s*\(\d+\).*','',str(v.get('option1',''))))):
                match.append(v)
        if len(match)==1 and str(match[0].get('id','')).isdigit():
            return {'url':base+'?variant='+str(match[0]['id']),'source':'variant'}
    return {'url':base,'source':'product'}

def filament_barcode_lookup(db,raw,online=True):
    code=barcode_value(raw)
    if code.startswith('PP-FILAMENT:'):
        row=db.execute('SELECT id FROM filament_spools WHERE id=?',(int(code.split(':')[1]),)).fetchone()
        return {'code':code,'filament_id':row['id'] if row else None}
    row=db.execute('SELECT filament_id FROM pp_filament_barcodes WHERE code=?',(code,)).fetchone()
    if row: return {'code':code,'filament_id':row['filament_id']}
    product=dict(BAMBU_KNOWN) if code==BAMBU_KNOWN_BARCODE.zfill(14) else None
    if not product and online:
        # Only send requests to the fixed manufacturer's catalogue, never arbitrary scan URLs.
        # Cap remote work to the three common PLA families.
        for material,handle in [('PLA Basic',BAMBU_HANDLES['plabasic']),('PLA Matte',BAMBU_HANDLES['plamatte']),('PLA Silk+',BAMBU_HANDLES['plasilkplus'])]:
            for v in bambu_shop_variants(handle):
                if str(v.get('barcode','')).zfill(14)!=code: continue
                title=str(v.get('option1') or v.get('title') or '')
                m=re.search(r'\((\d{5})\)',title)
                color=re.sub(r'\s*\(\d{5}\).*','',title).split(' / ')[0].strip()
                if not color or len(color)>70: continue
                product={'brand':'Bambu Lab','material':material,'color':color,'manufacturer_code':m.group(1) if m else '', 'spool_g':1000,'sku':str(v.get('sku') or '')[:100], 'purchase_url':BAMBU_SHOP+'/products/'+handle}
                if str(v.get('id','')).isdigit(): product['purchase_url']+='?variant='+str(v['id'])
                break
            if product: break
    if product:
        identity=filament_identity(product['brand'],product['material'],product['color'])
        rows=[r for r in db.execute('SELECT * FROM filament_spools') if filament_identity(r['brand'],r['material'],r['color'])==identity or (product['manufacturer_code'] and filament_key(r['brand'])=='bambulab' and r['manufacturer_code']==product['manufacturer_code'])]
        return {'code':code,'product':product,'filament_id':rows[0]['id'] if len(rows)==1 else None}
    return {'code':code,'filament_id':None}

def filament_barcode_bind(db,raw,fid):
    code=barcode_value(raw)
    if code.startswith('PP-FILAMENT:'): 
        if code!='PP-FILAMENT:'+str(fid): raise ValueError('QR-Code gehört zu einer anderen Farbe.')
        return
    if not db.execute('SELECT 1 FROM filament_spools WHERE id=?',(fid,)).fetchone(): raise ValueError('Farbe nicht vorhanden.')
    old=db.execute('SELECT filament_id FROM pp_filament_barcodes WHERE code=?',(code,)).fetchone()
    if old and old['filament_id']!=fid: raise ValueError('Barcode ist bereits einer anderen Farbe zugeordnet.')
    db.execute('INSERT OR IGNORE INTO pp_filament_barcodes(code,filament_id) VALUES(?,?)',(code,fid))


# Optional, user-authorized Gmail API connection. Only read-only OAuth is accepted.
# Credentials live in the private add-on data directory and are never returned.
GMAIL_READ_SCOPE='https://www.googleapis.com/auth/gmail.readonly'
_gmail_state_lock=threading.Lock()
_gmail_scan_lock=threading.Lock()
_gmail_checked={}
def material_gmail_config_path():
    return DATA/'material-gmail-private.json'

def material_gmail_accounts():
    path=material_gmail_config_path()
    if not path.exists():return {}
    try:
        records=json.loads(path.read_text(encoding='utf-8'))
        return records if isinstance(records,dict) else {}
    except (OSError,ValueError):return {}

def material_gmail_json(url,headers=None,data=None):
    if urllib.parse.urlsplit(url).hostname not in ('oauth2.googleapis.com','gmail.googleapis.com'):
        raise ValueError('Ungültiger Gmail-Dienst.')
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,req,fp,code,msg,headers,newurl):return None
    request=urllib.request.Request(url,headers=headers or {},data=data)
    try:
        with urllib.request.build_opener(NoRedirect()).open(request,timeout=10) as response:
            raw=response.read(5000000)
            return json.loads(raw)
    except (urllib.error.URLError,ValueError,OSError) as exc:
        # Never echo HTTP request/response data or authorization values to UI or logs.
        raise ValueError('Gmail-Verbindung fehlgeschlagen. Bitte Freigabe und Verbindung prüfen.') from None

def material_gmail_access(account):
    data=urllib.parse.urlencode({'client_id':account['client_id'],'client_secret':account['client_secret'],
        'refresh_token':account['refresh_token'],'grant_type':'refresh_token'}).encode()
    result=material_gmail_json('https://oauth2.googleapis.com/token',{'Content-Type':'application/x-www-form-urlencoded'},data)
    scope=set(str(result.get('scope','')).split())
    if GMAIL_READ_SCOPE not in scope or any(x.startswith('https://www.googleapis.com/auth/gmail.') and x!=GMAIL_READ_SCOPE for x in scope) or 'https://mail.google.com/' in scope:
        raise ValueError('Bitte ausschließlich Gmail-Lesezugriff (gmail.readonly) freigeben.')
    access=result.get('access_token')
    if not isinstance(access,str) or not access:raise ValueError('Gmail-Autorisierung ungültig.')
    return access

def material_gmail_status():
    with _gmail_state_lock:
        accounts=material_gmail_accounts()
    return {'configured':[slot for slot in ('1','2') if slot in accounts]}

def material_gmail_settings(data):
    slot=str(data.get('slot',''))
    if slot not in ('1','2'):raise ValueError('Gmail-Konto 1 oder 2 auswählen.')
    action=data.get('action')
    if action=='save':
        record={k:data.get(k) for k in ('client_id','client_secret','refresh_token')}
        if any(not isinstance(v,str) or not 1<=len(v)<=3000 or any(c.isspace() for c in v) for v in record.values()):
            raise ValueError('OAuth-Daten vollständig und ohne Leerzeichen eingeben.')
        if not record['client_id'].endswith('.apps.googleusercontent.com'):raise ValueError('Google OAuth-Client-ID ungültig.')
        material_gmail_access(record)
    elif action!='delete':raise ValueError('Unbekannte Gmail-Einstellung.')
    with _gmail_state_lock:
        records=material_gmail_accounts()
        if action=='save':records[slot]=record
        else:records.pop(slot,None)
        path=material_gmail_config_path()
        fd,tmp=tempfile.mkstemp(prefix='.material-gmail-',dir=path.parent)
        try:
            with os.fdopen(fd,'w',encoding='utf-8') as stream:json.dump(records,stream)
            os.chmod(tmp,0o600);os.replace(tmp,path)
        finally:
            if os.path.exists(tmp):os.unlink(tmp)
        _gmail_checked.clear()
    return material_gmail_status()

def material_gmail_body(raw):
    import email
    from email.policy import default
    from html.parser import HTMLParser
    from email.utils import parseaddr
    class Text(HTMLParser):
        def __init__(self):super().__init__(convert_charrefs=True);self.out=[];self.skip=0
        def handle_starttag(self,tag,attrs):
            if tag in ('style','script'):self.skip+=1
            if tag in ('br','p','div','tr','td','li','h1','h2','h3'):self.out.append('\n')
        def handle_endtag(self,tag):
            if tag in ('style','script') and self.skip:self.skip-=1
            if tag in ('p','div','tr','td','li','h1','h2','h3'):self.out.append('\n')
        def handle_data(self,data):
            if not self.skip:self.out.append(data)
    msg=email.message_from_bytes(base64.urlsafe_b64decode(raw+'='*(-len(raw)%4)),policy=default)
    part=msg.get_body(preferencelist=('plain','html')) if msg.is_multipart() else msg
    if not part:return None
    body=part.get_content()
    if not isinstance(body,str):return None
    if part.get_content_type()=='text/html':
        parser=Text();parser.feed(body);body=''.join(parser.out)
    sender=parseaddr(str(msg.get('From','')))[1].lower().split('@')[-1]
    subject=str(msg.get('Subject',''))
    try:day=email.utils.parsedate_to_datetime(str(msg.get('Date',''))).date().isoformat()
    except (ValueError,TypeError,AttributeError):return None
    return sender,subject,body[:200000],day

def material_gmail_sync(fid,force=False):
    with _gmail_state_lock:
        accounts=material_gmail_accounts()
        checked=_gmail_checked.get(fid)
    if not accounts:return {'configured':0,'imported':0,'review':0,'errors':0}
    if not force and checked and time.time()-checked[0]<900:return {**checked[1],'cached':True}
    if not _gmail_scan_lock.acquire(blocking=False):return {'configured':len(accounts),'busy':True,'imported':0,'review':0,'errors':0}
    try:
        with connect() as db:
            row=db.execute('SELECT * FROM filament_spools WHERE id=?',(fid,)).fetchone()
            if not row:raise ValueError('Filament nicht gefunden.')
            spool=dict(row)
        counts={'configured':len(accounts),'imported':0,'review':0,'errors':0}
        code=str(spool['manufacturer_code'] or '')
        amazon_query=' newer_than:120d {from:amazon.de from:amazon.com from:amazon.eu} {'+('\"'+code+'\" ' if re.fullmatch(r'[A-Za-z0-9._/-]{2,24}',code) else '')+'Filament Bambu} {subject:Bestellung subject:order}'
        bambu_query=' newer_than:120d {from:bambulab.com from:bambulab.eu} {subject:bestätigt subject:confirmed}'
        for account in accounts.values():
            try:
                access=material_gmail_access(account)
                headers={'Authorization':'Bearer '+access,'Accept':'application/json'}
                for query,vendor in ((bambu_query,'Bambu Lab'),(amazon_query,'Amazon')):
                    listing=material_gmail_json('https://gmail.googleapis.com/gmail/v1/users/me/messages?'+urllib.parse.urlencode({'q':query,'maxResults':25}),headers)
                    for item in (listing.get('messages') or [])[:25]:
                        mid=str(item.get('id',''))
                        if not re.fullmatch(r'[A-Za-z0-9_-]{1,100}',mid):continue
                        try:
                            message=material_gmail_json('https://gmail.googleapis.com/gmail/v1/users/me/messages/'+mid+'?format=raw',headers)
                            decoded=material_gmail_body(message.get('raw',''))
                            if not decoded:continue
                            sender,subject,body,day=decoded
                            if vendor=='Bambu Lab' and (sender=='bambulab.com' or sender.endswith('.bambulab.com') or sender=='bambulab.eu'):
                                order=filament_purchases.parse_bambu_mail(subject,body,day)
                            elif vendor=='Amazon' and any(sender==d or sender.endswith('.'+d) for d in ('amazon.de','amazon.com','amazon.eu')):
                                order=filament_purchases.parse_amazon_mail(subject,body,day,spool)
                            else:continue
                            if order:
                                with connect() as db:
                                    db.execute('BEGIN IMMEDIATE')
                                    result=filament_purchases.mail_import(db,order)
                                counts['imported']+=result.get('imported',0)
                            elif vendor=='Bambu Lab' or (code and code in body):
                                counts['review']+=1
                        except (ValueError,TypeError,UnicodeError,sqlite3.Error):counts['review']+=1
            except (ValueError,TypeError,OSError):counts['errors']+=1
        with _gmail_state_lock:_gmail_checked[fid]=(time.time(),counts)
        return counts
    finally:_gmail_scan_lock.release()

def next_internal_filament_code(db):
    seq=db.execute('SELECT last_number FROM pp_internal_filament_sequence WHERE id=1').fetchone()
    numbers=[int(m.group(1)) for row in db.execute('SELECT internal_code FROM filament_spools') if (m:=re.fullmatch(r'I-([0-9]{3,})',row['internal_code'] or ''))]
    return 'I-%03d'%(max([seq[0] if seq else 0,*numbers])+1)

def filament_detail(fid,period):
    with connect() as db:
        spool=db.execute('SELECT * FROM filament_spools WHERE id=?',(fid,)).fetchone()
        if not spool: raise ValueError('Filament nicht gefunden.')
        now=int(time.time())
        since=bambu_history.calendar_since(int(period),now) if period!='all' else 0
        all_spools=bambu_history.inventory(db)
        mappings=bambu_history.saved_mappings(db)
        overrides=bambu_history.job_mappings(db)
        jobs={}
        for jid,ended,c,m,g in bambu_history.usage_rows(db,since,now,with_job=True):
            f,_=bambu_history.resolve(jid,c,m,all_spools,mappings,overrides)
            if f and f['id']==fid:
                jobs[jid]=jobs.get(jid,0)+g
        models={};printers={}
        for jid,g in jobs.items():
            j=db.execute('SELECT title,printer FROM pp_bambu_jobs WHERE id=?',(jid,)).fetchone()
            for group,key in ((models,j['title'] or 'Unbenannt'),(printers,j['printer'] or 'Unbekannt')):
                item=group.setdefault(key,{'name':key,'jobs':0,'grams':0})
                item['jobs']+=1;item['grams']+=g
        history=[dict(r) for r in db.execute("""SELECT q.quantity,q.unit_price_cents AS cents,
          COALESCE(q.total_price_cents,q.quantity*q.unit_price_cents) AS total_cents,q.created,
          COALESCE(NULLIF(q.vendor,''),l.vendor,'') AS vendor,l.ordered_on,l.reference
          FROM pp_filament_quick_receipts q LEFT JOIN pp_mail_purchase_receipts mr ON mr.request_key=q.request_key
          LEFT JOIN pp_mail_purchase_lines l ON l.id=mr.line_id WHERE q.filament_id=?
          UNION ALL SELECT h.quantity,CAST(ROUND(1.0*h.cost_cents/h.quantity) AS INTEGER),
          h.cost_cents,h.created,COALESCE(o.vendor,''),o.ordered_on,o.reference
          FROM pp_filament_cost_history h LEFT JOIN pp_filament_order_lines ol ON ol.id=h.line_id
          LEFT JOIN pp_filament_orders o ON o.id=ol.order_id WHERE h.filament_id=? AND h.cost_cents IS NOT NULL AND h.quantity>0
          ORDER BY created DESC""",(fid,fid))]
        prices=[h for h in history if h['created']>=since]
        vendors={}
        for h in prices:
            v=h['vendor'] or 'Nicht erfasst'
            entry=vendors.setdefault(v,{'vendor':v,'quantity':0,'total_cents':0})
            entry['quantity']+=h['quantity'];entry['total_cents']+=h['total_cents']
        for v in vendors.values():v['average_cents']=round(v['total_cents']/v['quantity'])
        for group in (models,printers):
            for item in group.values():item['grams']=round(item['grams'],1)
        return {'filament':dict(spool),'period':period,'grams':round(sum(jobs.values()),1),'jobs':len(jobs),
            'models':sorted(models.values(),key=lambda x:-x['jobs'])[:15],'printers':sorted(printers.values(),key=lambda x:-x['grams']),
            'history':prices[:250],'history_count':len(prices),'vendors':sorted(vendors.values(),key=lambda x:x['average_cents']),
            'price_min_cents':min((h['cents'] for h in prices),default=None),'price_max_cents':max((h['cents'] for h in prices),default=None),
            'price_last_cents':prices[0]['cents'] if prices else None,
            'price_average_cents':round(sum(h['total_cents'] for h in prices)/sum(h['quantity'] for h in prices)) if prices else None,
            'history_start':db.execute('SELECT MIN(ended) FROM pp_bambu_jobs WHERE status=2').fetchone()[0]}

def filament_overview():
    """Manual filament register and local shopping list, independent of Etsy."""
    with connect() as db:
        rows=[dict(row) for row in db.execute(
            """SELECT s.*,EXISTS(
              SELECT 1 FROM pp_filament_quick_receipts q WHERE q.filament_id=s.id
            ) AS gl_d_active FROM filament_spools s
            ORDER BY s.brand COLLATE NOCASE,s.color COLLATE NOCASE,s.material COLLATE NOCASE,s.id""")]
        usage={}
        now=int(time.time())
        since=bambu_history.calendar_since(7,now)
        oldest=db.execute('SELECT MIN(ended) FROM pp_bambu_jobs').fetchone()[0]
        for item in bambu_history.assigned(db,since,now):
            fid=item['filament_id']
            if fid is not None:usage[fid]=usage.get(fid,0)+item['grams']
        aliases={}
        for (c,m),fid in bambu_history.saved_mappings(db).items():
            if fid is not None:aliases.setdefault(fid,[]).append({'color_hex':c,'material':m})
        prices={}
        for receipt in db.execute('''SELECT filament_id,quantity,unit_price_cents AS cents,created FROM pp_filament_quick_receipts
            UNION ALL SELECT filament_id,quantity,CAST(ROUND(1.0*cost_cents/quantity) AS INTEGER),created FROM pp_filament_cost_history WHERE cost_cents IS NOT NULL AND quantity>0 ORDER BY created DESC'''):
            entries=prices.setdefault(receipt['filament_id'],[])
            if len(entries)<20: entries.append(dict(receipt))
        barcodes={}
        for b in db.execute('SELECT code,filament_id FROM pp_filament_barcodes'): barcodes.setdefault(b['filament_id'],[]).append(b['code'])
        for row in rows:
            row['barcodes']=barcodes.get(row['id'],[])
            row['shop_auto']=filament_shop_link(row)
            row['purchase_history']=prices.get(row['id'],[])
            try: row['alternative_ids']=json.loads(row['alternative_ids'])
            except (TypeError,ValueError): row['alternative_ids']=[]
            row['bambu_aliases']=aliases.get(row['id'],[])
            grams=usage.get(row['id'])
            row['bambu_7_g']=round(grams,1) if grams is not None else None
            row['bambu_reach_days']=None
            if grams and oldest is not None and oldest<=since and row['spool_g'] and row['spool_g']>0:
                stock_g=(row['stock_qty']+.5*row['open_qty'])*row['spool_g']
                row['bambu_reach_days']=round(stock_g*7/grams,1)
        next_code=next_internal_filament_code(db)
    selected=[row for row in rows if row['cart_qty']>0]
    return {'filaments':rows,'next_internal_code':next_code,'cart_count':sum(row['cart_qty'] for row in selected),
            'cart_known_total_cents':sum(row['cart_qty']*row['price_cents'] for row in selected if row['price_cents'] is not None),
            'cart_missing_prices':sum(row['cart_qty'] for row in selected if row['price_cents'] is None)}



def filament_key(value):
    """Normalize names for duplicate safety while retaining PLA vs PLA+."""
    source=str(value).strip().casefold().replace('ß','ss')
    for original,converted in (('ä','ae'),('ö','oe'),('ü','ue')):
        source=source.replace(original,converted)
    source=unicodedata.normalize('NFKD',source)
    source=''.join(c for c in source if not unicodedata.combining(c))
    return ''.join(c for c in source.replace('+','plus') if c.isalnum())


def filament_brand(value):
    aliases={
      'bambu':'Bambu Lab','bambulab':'Bambu Lab',
      'sunlu':'SUNLU','esun':'eSUN',
      'polymaker':'Polymaker','prusament':'Prusament',
      'eryone':'ERYONE','elegoo':'ELEGOO','creality':'Creality',
      'overture':'OVERTURE','extrudr':'extrudr'
    }
    return aliases.get(filament_key(value),value.strip())


def filament_material_key(value):
    key=filament_key(value)
    return {'basicpla':'plabasic','mattepla':'plamatte',
            'silkpla':'plasilk','silkplaplus':'plasilkplus',
            'plaplus':'plaplus','plaplus20':'plaplus20'}.get(key,key)


def filament_color_key(brand,material,color):
    key=filament_key(color)
    # Official English/German variants of known manufacturer's color names.
    if filament_key(brand)=='bambulab':
        synonyms={'jadewhite':'jadeweiss','ivorywhite':'elfenbeinweiss',
                  'bonewhite':'knochenweiss','cocoabrown':'kakaobraun',
                  'sunfloweryellow':'sonnenblumengelb'}
        if filament_material_key(material)=='plabasic' and key in ('white','weiss'):
            return 'jadeweiss'
        return synonyms.get(key,key)
    return key


def filament_identity(brand,material,color):
    return (filament_key(filament_brand(brand)),filament_material_key(material),
            filament_color_key(brand,material,color))


def filament_mutate(data,transaction=None):
    """Validated atomic CRUD, quantity change and received-goods booking."""
    action=data.get('action')
    now=int(time.time())
    if action=='save':
        fields={}
        for key,limit in (('brand',70),('color',70),('material',45)):
            val=data.get(key)
            if not isinstance(val,str) or not (1<=len(val.strip())<=limit):
                raise ValueError('Hersteller, Farbe und Material müssen ausgefüllt sein.')
            fields[key]=val.strip()
        fields['brand']=filament_brand(fields['brand'])
        internal_code=data.get('internal_code','')
        manufacturer_code=data.get('manufacturer_code','')
        notes=data.get('notes','')
        if not isinstance(internal_code,str) or len(internal_code.strip())>24:
            raise ValueError('Interner Farbcode darf maximal 24 Zeichen haben.')
        # Codes are text identifiers, never floating-point numbers:
        # 2.1 and 2.10 designate different shades. German decimal keypads may
        # send a comma; store the canonical dot without losing trailing zeroes.
        internal_code=internal_code.strip().replace(',','.')
        internal_code=internal_code.upper()
        if internal_code and not re.fullmatch(r'(?:[0-9]+(?:\.[0-9]+)?|I-[0-9]{3,}|I-AUTO)',internal_code):
            raise ValueError('Interner Farbcode: z. B. 2, 2.10 oder interne Nummer I-001.')
        if not isinstance(manufacturer_code,str) or len(manufacturer_code.strip())>24 or (manufacturer_code.strip() and not re.fullmatch(r'[A-Za-z0-9._/-]+',manufacturer_code.strip())):
            raise ValueError('Hersteller-Farbnummer darf maximal 24 Zeichen aus Buchstaben, Ziffern, Punkt, Bindestrich, Unterstrich oder Schrägstrich haben.')
        if not isinstance(notes,str) or len(notes.strip())>1500:
            raise ValueError('Filamentnotiz darf maximal 1500 Zeichen haben.')
        internal_code=internal_code.strip()
        manufacturer_code=manufacturer_code.strip()
        notes=notes.strip()
        stock_qty=integer(data.get('stock_qty'),0,100000)
        # Existing clients that do not send open_qty must preserve the count.
        open_qty=integer(data['open_qty'],0,100000) if 'open_qty' in data else None
        color_hex=str(data.get('color_hex') or '#c1c9c1')
        if not re.fullmatch(r'#[0-9A-Fa-f]{6}',color_hex):
            raise ValueError('Ungültiger Farbwert.')
        raw_price=data.get('price')
        if raw_price is None or raw_price=='':
            price_cents=None
        else:
            if not isinstance(raw_price,str) or not re.fullmatch(r'\d{1,4}(?:[,.]\d{1,2})?',raw_price.strip()):
                raise ValueError('Preis bitte in Euro eingeben, z. B. 19,90.')
            parts=raw_price.strip().replace(',','.').split('.')
            price_cents=int(parts[0])*100+(int(parts[1].ljust(2,'0')) if len(parts)==2 else 0)
        url=data.get('purchase_url') or ''
        if not isinstance(url,str) or len(url)>1000:
            raise ValueError('Einkaufslink ist zu lang.')
        url=url.strip()
        if url:
            try:
                parsed=urllib.parse.urlsplit(url)
                if (parsed.scheme!='https' or not parsed.hostname or parsed.username or parsed.password
                        or parsed.port is not None or any(ord(c)<33 for c in url)):
                    raise ValueError('Bitte einen gültigen HTTPS-Einkaufslink eingeben.')
            except (ValueError,TypeError):
                raise ValueError('Bitte einen gültigen HTTPS-Einkaufslink eingeben.')
        from contextlib import nullcontext
        with (connect() if transaction is None else nullcontext(transaction)) as db:
            # Serialize checking and writing to prevent duplicate variants on tablets.
            if transaction is None: db.execute('BEGIN IMMEDIATE')
            rowid=data.get('id')
            if rowid is not None: rowid=integer(rowid,1,999999999)
            if internal_code=='I-AUTO':
                current=db.execute('SELECT internal_code FROM filament_spools WHERE id=?',(rowid,)).fetchone() if rowid is not None else None
                if current and re.fullmatch(r'I-[0-9]{3,}',current['internal_code'] or ''):
                    internal_code=current['internal_code']
                else:
                    seq=db.execute('SELECT last_number FROM pp_internal_filament_sequence WHERE id=1').fetchone()
                    numbers=[int(m.group(1)) for row in db.execute('SELECT internal_code FROM filament_spools') if (m:=re.fullmatch(r'I-([0-9]{3,})',row['internal_code'] or ''))]
                    next_number=max([seq[0] if seq else 0,*numbers])+1
                    db.execute('INSERT INTO pp_internal_filament_sequence(id,last_number) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET last_number=excluded.last_number',(next_number,))
                    internal_code='I-%03d'%next_number
            if internal_code.startswith('I-') and db.execute('SELECT 1 FROM filament_spools WHERE internal_code=? AND id<>?',(internal_code,rowid or -1)).fetchone():
                raise ValueError('Diese interne Nummer ist bereits vergeben.')
            identity=filament_identity(fields['brand'],fields['material'],fields['color'])
            for existing in db.execute('SELECT id,brand,material,color FROM filament_spools'):
                if existing['id']==rowid: continue
                if filament_identity(existing['brand'],existing['material'],existing['color'])==identity:
                    raise ValueError('Filament bereits vorhanden: '+existing['brand']+' · '+existing['material']+' · '+existing['color']+'. Bitte vorhandenen Eintrag bearbeiten.')
            minimum_g=integer(data['minimum_g'],0,10000000) if 'minimum_g' in data else None
            spool_g=integer(data['spool_g'],1,100000) if 'spool_g' in data else None
            alternatives=None
            if 'alternative_ids' in data:
                raw=data['alternative_ids']
                if not isinstance(raw,list) or len(raw)>100: raise ValueError('Ungültige Filamentalternativen.')
                ids=sorted(set(integer(v,1,999999999) for v in raw))
                if rowid in ids or any(not db.execute('SELECT 1 FROM filament_spools WHERE id=?',(v,)).fetchone() for v in ids):
                    raise ValueError('Alternative Farbe nicht verfügbar.')
                alternatives=json.dumps(ids)
            if rowid is None:
                inserted=db.execute("""INSERT INTO filament_spools
                   (brand,color,material,color_hex,price_cents,purchase_url,stock_qty,open_qty,internal_code,manufacturer_code,notes,created,updated,minimum_g,spool_g,alternative_ids)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                   (fields['brand'],fields['color'],fields['material'],color_hex,price_cents,url,stock_qty,open_qty or 0,internal_code,manufacturer_code,notes,now,now,minimum_g or 0,spool_g or 1000,alternatives or '[]'))
            else:
                changed=db.execute("""UPDATE filament_spools
                   SET brand=?,color=?,material=?,color_hex=?,price_cents=?,purchase_url=?,stock_qty=?,
                       open_qty=COALESCE(?,open_qty),internal_code=?,manufacturer_code=?,notes=?,
                       minimum_g=COALESCE(?,minimum_g),spool_g=COALESCE(?,spool_g),alternative_ids=COALESCE(?,alternative_ids),
                       cart_qty=CASE WHEN stock_qty>0 AND ?=0 AND cart_qty=0 THEN 1 ELSE cart_qty END,
                       updated=?
                   WHERE id=?""",(fields['brand'],fields['color'],fields['material'],color_hex,
                   price_cents,url,stock_qty,open_qty,internal_code,manufacturer_code,notes,minimum_g,spool_g,alternatives,stock_qty,now,rowid))
                if not changed.rowcount: raise ValueError('Filament nicht gefunden.')
        return inserted.lastrowid if rowid is None else rowid
    rowid=integer(data.get('id'),1,999999999)
    if action=='color_hex':
        # Dedicated color-swatch correction: never send/rewrite stock, cart, price,
        # roll counts or identity fields from the master dialog.
        hex_value=data.get('color_hex')
        if not isinstance(hex_value,str) or not re.fullmatch(r'#[0-9A-Fa-f]{6}',hex_value):
            raise ValueError('Ungültiger Farbwert.')
        with connect() as db:
            changed=db.execute('UPDATE filament_spools SET color_hex=?,updated=? WHERE id=?',
                               (hex_value.upper(),now,rowid))
            if not changed.rowcount:
                raise ValueError('Filament nicht gefunden.')
        return
    with connect() as db:
        if action=='cart':
            delta=integer(data.get('delta'),-1,1)
            if delta not in (-1,1): raise ValueError('Ungültige Einkaufsmenge.')
            changed=db.execute("""UPDATE filament_spools SET cart_qty=cart_qty+?,updated=?
               WHERE id=? AND cart_qty+? BETWEEN 0 AND 999""",(delta,now,rowid,delta))
            if not changed.rowcount: raise ValueError('Einkaufsmenge nicht verfügbar.')
        elif action=='open':
            changed=db.execute("""UPDATE filament_spools
               SET stock_qty=stock_qty-1,open_qty=open_qty+1,
                   cart_qty=CASE WHEN stock_qty=1 AND cart_qty=0 THEN 1 ELSE cart_qty END,
                   updated=?
               WHERE id=? AND stock_qty>0 AND open_qty<100000""",(now,rowid))
            if not changed.rowcount: raise ValueError('Keine volle Rolle zum Öffnen vorhanden.')
        elif action=='empty':
            changed=db.execute("""UPDATE filament_spools
               SET open_qty=open_qty-1,updated=?
               WHERE id=? AND open_qty>0""",(now,rowid))
            if not changed.rowcount: raise ValueError('Keine angebrochene Rolle vorhanden.')
            # A physical empty-spool action is not identical to measured print
            # grams. Count it in a separate immutable journal, atomically.
            filament_stats.record_empty(db,rowid,created=now)
        elif action=='receive':
            changed=db.execute("""UPDATE filament_spools SET stock_qty=stock_qty+cart_qty,cart_qty=0,updated=?
               WHERE id=? AND cart_qty>0 AND stock_qty+cart_qty<=100000""",(now,rowid))
            if not changed.rowcount: raise ValueError('Keine Spulen auf der Einkaufsliste oder Bestand zu hoch.')
        elif action=='delete':
            changed=db.execute('DELETE FROM filament_spools WHERE id=?',(rowid,))
            if not changed.rowcount: raise ValueError('Filament nicht gefunden.')
        else:
            raise ValueError('Unbekannte Filamentaktion.')





def sync_master_revisions(db, listing_id=None):
    """Safeguard and detect direct saves through the mounted Samba master path.

    Each active project keeps a hidden known-good baseline. On the *next*
    overview after Bambu Studio saves to that same path, the baseline becomes
    a read-only numbered history entry; the stable master ID keeps pointing at
    the changed project. No modifications are made to 3MF projects by the app.
    """
    condition=' WHERE listing_id=? AND is_history=0' if listing_id else ' WHERE is_history=0'
    args=(listing_id,) if listing_id else ()
    active=db.execute('SELECT * FROM master_files'+condition,args).fetchall()
    for item in active:
        path=MASTER_ROOT/item['relative_path']
        try:
            if not path.is_file() or path.is_symlink():
                continue
            statinfo=path.stat()
            # An unchanged file requires no checksum or ZIP parsing.
            if item['mtime_ns'] and item['mtime_ns']==statinfo.st_mtime_ns and item['bytes']==statinfo.st_size:
                continue
            baseline=path.with_name('.'+path.name+'.pp-baseline')
            # Verify the file before ever recording a new revision.
            with zipfile.ZipFile(path,'r') as archive:
                if archive.testzip() is not None:
                    continue
            if not baseline.exists():
                # For pre-existing files, the first scan establishes v1 safely.
                shutil.copy2(path,baseline)
                db.execute('UPDATE master_files SET bytes=?,mtime_ns=? WHERE id=?',
                           (statinfo.st_size,statinfo.st_mtime_ns,item['id']))
                continue
            # A timestamp-only change is not a new version.
            def digest(p):
                hasher=hashlib.sha256()
                with p.open('rb') as inp:
                    for piece in iter(lambda:inp.read(1024*1024),b''):
                        hasher.update(piece)
                return hasher.digest()
            if digest(path)==digest(baseline):
                db.execute('UPDATE master_files SET bytes=?,mtime_ns=? WHERE id=?',
                           (statinfo.st_size,statinfo.st_mtime_ns,item['id']))
                continue
            old_number=int(item['revision_no'] or 1)
            history_id=secrets.token_hex(12)
            historic=path.parent/'.pp-history'
            historic.mkdir(exist_ok=True)
            archive_path=historic/(history_id+'-'+path.name)
            shutil.copy2(baseline,archive_path)
            baseline_new=baseline.with_name(baseline.name+'.new-'+secrets.token_hex(4))
            try:
                shutil.copy2(path,baseline_new)
                db.execute("""INSERT INTO master_files
                    (id,listing_id,variant_id,printer,filename,relative_path,bytes,created,
                     revision_no,is_history,mtime_ns,modified,verified,origin_id)
                     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                   (history_id,item['listing_id'],item['variant_id'],item['printer'],item['filename'],
                    str(archive_path.relative_to(MASTER_ROOT)),baseline.stat().st_size,
                    item['created'],old_number,1,baseline.stat().st_mtime_ns,item['modified'],item['verified'],item['id']))
                db.execute("""INSERT OR IGNORE INTO pp_master_file_insights
                    (file_id,details_json,updated)
                    SELECT ?,details_json,updated FROM pp_master_file_insights WHERE file_id=?""",
                    (history_id,item['id']))
                db.execute('DELETE FROM pp_master_file_insights WHERE file_id=?',(item['id'],))
                db.execute("""UPDATE master_files SET revision_no=?,bytes=?,mtime_ns=?,modified=?
                    WHERE id=?""",(old_number+1,statinfo.st_size,statinfo.st_mtime_ns,int(time.time()),item['id']))
                baseline_new.replace(baseline)
            finally:
                baseline_new.unlink(missing_ok=True)
        except (OSError,zipfile.BadZipFile,RuntimeError,ValueError,sqlite3.Error):
            log.exception('3MF-Versionierung konnte Datei %s nicht prüfen; Projekt bleibt erhalten.',item['id'])


def sync_compatible_bambu_settings(data):
    """Preview or transfer a small whitelist of printer-independent process
    settings from H2D to P1S; never copy its machine/filament/AMS profile.

    Exactly matching 3D model XML is required. Targets must be re-sliced and
    explicitly marked verified after transfer. U1 is intentionally excluded.
    """
    source_id=str(data.get('source_id') or '')
    target_id=str(data.get('target_id') or '')
    action=data.get('action','preview')
    if not all(re.fullmatch(r'[a-f0-9]{24}',x) for x in (source_id,target_id)):
        raise ValueError('Ungültige Masterdatei-IDs.')
    if action not in ('preview','apply'):
        raise ValueError('Ungültige Übertragungsaktion.')
    with connect() as db:
        sync_master_revisions(db)
    source,source_path=master_download_record(source_id)
    target,target_path=master_download_record(target_id)
    if source['printer'] not in ('H2D No1','H2D No2') or target['printer'] not in ('P1S Old','P1S New'):
        raise ValueError('Kompatible Bambu-Einstellungen nur von H2D zu P1S übernehmen.')
    if source['listing_id']!=target['listing_id'] or source['variant_id']!=target['variant_id']:
        raise ValueError('Die Projekte gehören nicht zum selben Modell und derselben Variante.')
    if source['is_history'] or target['is_history']:
        raise ValueError('Bitte aktuelle Projektdateien auswählen.')
    allowed=('wall_loops','top_shell_layers','bottom_shell_layers','sparse_infill_density')
    with zipfile.ZipFile(source_path) as src,zipfile.ZipFile(target_path) as dst:
        model_name='3D/3dmodel.model'
        if model_name not in src.namelist() or model_name not in dst.namelist() or (
                hashlib.sha256(src.read(model_name)).digest()!=hashlib.sha256(dst.read(model_name)).digest()):
            raise ValueError('Die 3D-Geometrie ist nicht identisch; Einstellungen bitte im Slicer übertragen.')
        meta='Metadata/project_settings.config'
        if meta not in src.namelist() or meta not in dst.namelist():
            raise ValueError('Keine kompatiblen Bambu-Projekteinstellungen gefunden. Im Slicer prüfen.')
        for z in (src,dst):
            if z.getinfo(meta).file_size>2*1024*1024 or sum(i.file_size for i in z.infolist())>400*1024*1024:
                raise ValueError('Projektmetadaten zu groß für einen sicheren Einstellungsabgleich.')
        try:
            sdata=json.loads(src.read(meta))
            tdata=json.loads(dst.read(meta))
        except (ValueError,UnicodeDecodeError,TypeError) as exc:
            raise ValueError('Slicer-Projektmetadaten sind nicht lesbar.') from exc
        if not isinstance(sdata,dict) or not isinstance(tdata,dict):
            raise ValueError('Slicer-Projektstruktur nicht kompatibel.')
        changes={}
        for key in allowed:
            x,y=sdata.get(key),tdata.get(key)
            if (key in sdata and key in tdata and isinstance(x,(str,int,float))
                    and not isinstance(x,bool) and isinstance(y,(str,int,float))
                    and not isinstance(y,bool) and x!=y):
                changes[key]={'old':y,'new':x}
        if action=='preview' or not changes:
            return {'ok':True,'changes':changes,'applied':False}
        for key in changes:
            tdata[key]=sdata[key]
        destination=target_path.with_name('.'+target_path.name+'.sync-'+secrets.token_hex(5))
        try:
            with zipfile.ZipFile(destination,'w') as out:
                for entry in dst.infolist():
                    content=(json.dumps(tdata,ensure_ascii=False,indent=2).encode('utf-8')
                             if entry.filename==meta else dst.read(entry))
                    out.writestr(entry,content)
            with zipfile.ZipFile(destination,'r') as verify:
                if verify.testzip() is not None:
                    raise ValueError('Neue 3MF konnte nicht geprüft werden.')
            destination.replace(target_path)
            with connect() as db:
                db.execute('UPDATE master_files SET verified=0 WHERE id=?',(target_id,))
                sync_master_revisions(db,target['listing_id'])
        finally:
            destination.unlink(missing_ok=True)
    return {'ok':True,'changes':changes,'applied':True,'review_required':True}


def restore_master_revision(data):
    """Restore an archived 3MF as another new version, never destroy history."""
    current_id=str(data.get('current_id') or '')
    history_id=str(data.get('history_id') or '')
    if not all(re.fullmatch(r'[a-f0-9]{24}',x) for x in (current_id,history_id)):
        raise ValueError('Ungültige 3MF-Version.')
    current,path=master_download_record(current_id)
    history,old_path=master_download_record(history_id)
    if current['is_history'] or not history['is_history'] or history['origin_id']!=current_id:
        raise ValueError('Diese Version gehört nicht zur aktuellen Master-3MF.')
    if not old_path.is_file() or not path.is_file():
        raise ValueError('Eine Projektdatei fehlt.')
    staged=path.with_name('.'+path.name+'.restore-'+secrets.token_hex(5))
    try:
        shutil.copy2(old_path,staged)
        with zipfile.ZipFile(staged,'r') as z:
            if z.testzip() is not None:raise ValueError('Alte 3MF ist beschädigt.')
        staged.replace(path)
        with connect() as db:
            db.execute('UPDATE master_files SET verified=0 WHERE id=?',(current_id,))
            sync_master_revisions(db,current['listing_id'])
    finally:
        staged.unlink(missing_ok=True)
    return {'ok':True,'id':current_id}


def clone_master_printers(data):
    """Assign an existing 3MF to more printers without another browser upload.

    Target files and their filament/time metadata remain independent. Existing
    assignments are never overwritten, and repeated requests are idempotent.
    """
    source_id=str(data.get('file_id') or '')
    printers=data.get('printers')
    if not re.fullmatch(r'[a-f0-9]{24}',source_id) or not isinstance(printers,list) or len(printers)>len(PRINTERS):
        raise ValueError('Ungültige Datei oder Druckerauswahl.')
    if any(p not in PRINTERS for p in printers) or len(set(printers))!=len(printers):
        raise ValueError('Unbekannter oder mehrfach ausgewählter Drucker.')

    # A previously assigned printer can itself be the starting point. Always
    # extend the original group rather than creating groups of copied files.
    with connect() as db:
        parent=db.execute("""SELECT a.source_file_id FROM pp_master_clone_assignments a
            JOIN master_files f ON f.id=a.source_file_id
            WHERE a.file_id=?""",(source_id,)).fetchone()
    original_id=parent['source_file_id'] if parent else source_id
    source,path=master_download_record(original_id)
    if source['is_history']:
        raise ValueError('Historische Versionen können nicht neu zugeordnet werden.')
    results=[]
    for printer in printers:
        if printer==source['printer']:
            results.append({'printer':printer,'id':original_id,'existing':True})
            continue
        with connect() as db:
            prior=db.execute("""SELECT a.file_id FROM pp_master_clone_assignments a
                JOIN master_files f ON f.id=a.file_id
                WHERE a.source_file_id=? AND a.printer=?""",
                (original_id,printer)).fetchone()
        if prior:
            results.append({'printer':printer,'id':prior['file_id'],'existing':True})
            continue
        with path.open('rb') as inp:
            saved=store_master_file({'listing_id':source['listing_id'],'variant_id':source['variant_id'],
                                     'printer':printer,'filename':source['filename'],'verified':0},
                                    inp,path.stat().st_size)
        # Read original color swatches but do not mislabel H2D slice estimates
        # as P1S/A1 print time or consumption. Both are entered per printer.
        details=master_insights.extract(path)
        details['time_seconds']=None
        details['filaments']=[{**item,'grams':None} for item in details.get('filaments',[])
                              if isinstance(item,dict)]
        with connect() as db:
            db.execute("""INSERT OR REPLACE INTO pp_master_file_insights
                (file_id,details_json,updated) VALUES(?,?,?)""",
                (saved['id'],json.dumps(details,ensure_ascii=False),int(time.time())))
            db.execute('DELETE FROM pp_master_clone_assignments WHERE source_file_id=? AND printer=?',
                       (original_id,printer))
            db.execute("""INSERT INTO pp_master_clone_assignments(source_file_id,printer,file_id)
                VALUES(?,?,?)""",(original_id,printer,saved['id']))
        results.append({'printer':printer,'id':saved['id'],'existing':False})
    return {'ok':True,'files':results,'review_required':any(not r['existing'] for r in results)}


def verify_master_printer(data):
    file_id=str(data.get('file_id') or '')
    if not re.fullmatch(r'[a-f0-9]{24}',file_id):
        raise ValueError('Ungültige Projektdatei.')
    with connect() as db:
        row=db.execute('SELECT is_history FROM master_files WHERE id=?',(file_id,)).fetchone()
        if not row or row['is_history']:
            raise ValueError('Nur aktuelle Projektdateien können freigegeben werden.')
        db.execute('UPDATE master_files SET verified=1,modified=? WHERE id=?',
                   (int(time.time()),file_id))
    return {'ok':True,'id':file_id}


def print_tools_overview(listing_id=None):
    """Central printer assignments and immutable 3MF revisions."""
    with connect() as db:
        sync_master_revisions(db,listing_id)
        db.commit()
        where=' WHERE listing_id=?' if listing_id else ''
        args=(listing_id,) if listing_id else ()
        profiles=[dict(r) for r in db.execute(
            'SELECT * FROM pp_master_filament_profiles'+where+' ORDER BY listing_id,printer,variant_id',args)]
        files=[dict(r) for r in db.execute(
            'SELECT id,listing_id,variant_id,printer,filename,bytes,created,relative_path,revision_no,is_history,modified,verified,origin_id FROM master_files'
            +where+' ORDER BY created DESC,id DESC',args)]
        # Shared-printer labels for existing 3MF projects; no extra upload required.
        # Clones retain their own file ID for independent gram/time data.
        grouped={}
        by_id={f['id']:f for f in files}
        for link in db.execute("""SELECT a.source_file_id,a.printer,a.file_id
            FROM pp_master_clone_assignments a
            JOIN master_files original ON original.id=a.source_file_id
            JOIN master_files target ON target.id=a.file_id"""):
            root=link['source_file_id']
            if root not in by_id or link['file_id'] not in by_id:
                continue
            grouped.setdefault(root,set()).update((by_id[root]['printer'],link['printer']))
        origins={link['file_id']:link['source_file_id'] for link in db.execute(
            """SELECT a.source_file_id,a.file_id FROM pp_master_clone_assignments a
               JOIN master_files original ON original.id=a.source_file_id
               JOIN master_files target ON target.id=a.file_id""")}
        for file in files:
            root=origins.get(file['id'],file['id'])
            file['shared_source_id']=root
            file['shared_printers']=sorted(grouped.get(root,{file['printer']}))
        links=[dict(r) for r in db.execute("""SELECT m.component_id,m.variant_id,m.printer,m.file_id,
            c.listing_id FROM pp_component_master_links m
            JOIN pp_components c ON c.id=m.component_id
            JOIN master_files f ON f.id=m.file_id
            WHERE f.listing_id=c.listing_id""" +
            (' AND c.listing_id=?' if listing_id else '') +
            ' ORDER BY m.component_id,m.variant_id,m.printer',args)]
        defaults=[dict(r) for r in db.execute("""SELECT d.listing_id,d.variant_id,d.file_id
            FROM pp_order_master_defaults d JOIN master_files f ON f.id=d.file_id
            WHERE f.listing_id=d.listing_id""" +
            (' AND d.listing_id=?' if listing_id else '') +
            ' ORDER BY d.listing_id,d.variant_id',args)]
        # A newer H2D project signals possible shared-setting changes.
        h2d={(f['listing_id'],f['variant_id']):int(f['modified'] or f['created'])
             for f in files if f['printer']=='H2D No1' and not f['is_history']}
        for file in files:
            file['needs_review']=not file['is_history'] and file['printer']!='H2D No1' and (
                not file['verified'] or
                h2d.get((file['listing_id'],file['variant_id']),0)>int(file['modified'] or 0))
        # v0.11.x stores two optional filament columns. Old installations may
        # contain older columns; read the common fields without changing data.
        cols={col['name'] for col in db.execute('PRAGMA table_info(filament_spools)')}
        standard=('id','brand','color','material','color_hex')
        available=[col for col in (*standard,'internal_code','notes') if col in cols]
        spools={r['id']:{**dict(r),'internal_code':dict(r).get('internal_code',''),
                         'notes':dict(r).get('notes','')}
                for r in db.execute('SELECT '+','.join(available)+' FROM filament_spools')}
        # Per-file statistics are independent from printer color profiles. The
        # original 3MF archive remains immutable; historical files are scanned
        # only once for small, bounded slicer metadata.
        # A few legacy/isolated databases still have no internal_code or
        # spool_g column. Keep the old 3MF overview working unchanged.
        insight_fields=[c for c in ('id','brand','color','material','color_hex',
                                     'internal_code','price_cents','spool_g') if c in cols]
        insight_spools={}
        for r in db.execute('SELECT '+','.join(insight_fields)+' FROM filament_spools'):
            item=dict(r)
            item.setdefault('internal_code','')
            item.setdefault('price_cents',None)
            item.setdefault('spool_g',1000)
            insight_spools[item['id']]=item
        spool_options=[{'id':r['id'],'name':r['brand']+' · '+r['material']+' '+r['color'],
                        'code':r['internal_code'],'hex':r['color_hex']} for r in insight_spools.values()]
        for file in files:
            try:
                file['insights']=master_insights.summarize(db,file,MASTER_ROOT,insight_spools)
                # Release any lazy cache write before reading the next 3MF archive.
                db.commit()
            except (OSError,ValueError,TypeError,sqlite3.Error):
                db.rollback()
                log.exception('3MF-Druckdaten unvollständig für %s',file['id'])
                file['insights']={'filaments':[],'time_seconds':None,'production_eur':None,
                                  'material_eur':None,'print_count':0,'last_print':None}
            file.pop('relative_path',None)
    for row in profiles:
        raw=row.pop('sources_json',None)
        try:
            parsed=json.loads(raw) if isinstance(raw,str) else []
        except (ValueError,TypeError):
            log.warning('Druckprofil hat unlesbare Filament-Zuordnung, Anzeige bleibt verfügbar.')
            parsed=[]
        if not isinstance(parsed,list):
            parsed=[]
        clean=[]
        row['colors']=[]
        for source in parsed[:12]:
            if not isinstance(source,dict):
                continue
            slots=source.get('slots')
            if not isinstance(slots,list):
                continue
            label=str(source.get('label') or 'Spule')[:80]
            clean.append({**source,'label':label,'slots':slots[:4]})
            for number,fid in enumerate(slots[:4],1):
                # Historical saved JSON may encode ids as strings.
                try: sid=int(fid) if fid not in (None,'') else None
                except (TypeError,ValueError):continue
                f=spools.get(sid)
                if f:
                    row['colors'].append({'id':sid,'code':f['internal_code'],'color':f['color'],
                        'brand':f['brand'],'material':f['material'],'hex':f['color_hex'],
                        'slot':(label if source.get('type')=='toolhead' else
                                ('Düse links · ' if source.get('side')=='left' else
                                 'Düse rechts · ' if source.get('side')=='right' else '')+label+' · '+str(number))})
        row['sources']=clean
    return {'profiles':profiles,'files':files,'component_links':links,'order_master_defaults':defaults,
            'filaments_library':spool_options}




def save_order_master_default(data):
    """Persist a default project for all existing and future orders of a product/variant."""
    lid=str(data.get('listing_id') or '')
    vid=str(data.get('variant_id') or '')
    fid=str(data.get('file_id') or '')
    if not lid.isdigit() or len(lid)>32 or (fid and not re.fullmatch(r'[a-f0-9]{24}',fid)):
        raise ValueError('Ungültiges Produkt oder 3MF-ID.')
    with connect() as db:
        if not db.execute('SELECT 1 FROM stock_listings WHERE id=?',(lid,)).fetchone():
            raise ValueError('Produkt nicht gefunden.')
        if vid and not db.execute('SELECT 1 FROM stock_items WHERE id=? AND listing_id=?',(vid,lid)).fetchone():
            raise ValueError('Variante gehört nicht zum Produkt.')
        if fid:
            record=db.execute('SELECT listing_id,variant_id FROM master_files WHERE id=?',(fid,)).fetchone()
            if not record or record['listing_id']!=lid or record['variant_id'] not in ('',vid):
                raise ValueError('3MF-Datei gehört nicht zu diesem Produkt bzw. dieser Variante.')
            db.execute("""INSERT INTO pp_order_master_defaults(listing_id,variant_id,file_id,updated)
                VALUES(?,?,?,?) ON CONFLICT(listing_id,variant_id)
                DO UPDATE SET file_id=excluded.file_id,updated=excluded.updated""",
                (lid,vid,fid,int(time.time())))
        else:
            db.execute('DELETE FROM pp_order_master_defaults WHERE listing_id=? AND variant_id=?',(lid,vid))
    return print_tools_overview(lid)


def save_component_master_link(data):
    """Attach one verified master revision to a component for a printer/variant.

    Never use a filename guess on the server and never modify existing 3MF data.
    """
    cid=str(data.get('component_id') or '')
    fid=str(data.get('file_id') or '')
    vid=str(data.get('variant_id') or '')
    printer=str(data.get('printer') or '')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,80}',cid) or printer not in PRINTERS:
        raise ValueError('Ungültiges Bauteil oder Drucker.')
    if fid and not re.fullmatch(r'[a-f0-9]{24}',fid):
        raise ValueError('Ungültige 3MF-Datei-ID.')
    with connect() as db:
        part=db.execute('SELECT listing_id FROM pp_components WHERE id=?',(cid,)).fetchone()
        if not part: raise ValueError('Bauteil nicht vorhanden.')
        if vid and not db.execute('SELECT 1 FROM stock_items WHERE id=? AND listing_id=?',
                                  (vid,part['listing_id'])).fetchone():
            raise ValueError('Variante gehört nicht zu diesem Produkt.')
        if fid:
            file=db.execute('SELECT listing_id,variant_id,printer FROM master_files WHERE id=?',(fid,)).fetchone()
            if not file or file['listing_id']!=part['listing_id'] or file['printer']!=printer:
                raise ValueError('3MF-Datei gehört nicht zu Bauteil und Drucker.')
            if file['variant_id'] not in ('',vid):
                raise ValueError('3MF-Datei ist nicht für diese Variante gespeichert.')
            db.execute("""INSERT INTO pp_component_master_links
                (component_id,variant_id,printer,file_id,updated) VALUES(?,?,?,?,?)
                ON CONFLICT(component_id,variant_id,printer)
                DO UPDATE SET file_id=excluded.file_id,updated=excluded.updated""",
                (cid,vid,printer,fid,int(time.time())))
        else:
            db.execute('DELETE FROM pp_component_master_links WHERE component_id=? AND variant_id=? AND printer=?',
                       (cid,vid,printer))
    return print_tools_overview(part['listing_id'])

def validate_profile_target(db, data):
    lid=str(data.get('listing_id') or '')
    variant=str(data.get('variant_id') or '')
    printer=data.get('printer')
    if not lid.isdigit() or len(lid)>32 or printer not in PRINTERS:
        raise ValueError('Produkt oder Drucker ungültig.')
    if not db.execute('SELECT 1 FROM stock_listings WHERE id=?',(lid,)).fetchone():
        raise ValueError('Produkt nicht gefunden.')
    if variant and not db.execute(
        'SELECT 1 FROM stock_items WHERE id=? AND listing_id=?',(variant,lid)).fetchone():
        raise ValueError('Variante gehört nicht zum Produkt.')
    # variant_id='' is an intentional shared master/profile for every color
    # variant of this listing. Only explicit variant IDs require membership.
    # Other parts (ordering/links) continue to prefer a variant-specific file
    # where one exists, falling back to the shared master.
    return lid,variant,printer


def save_print_profile(data):
    """Store nozzle/filament assignments specific to the selected printer.

    Snapmaker U1 has four independent toolheads T0–T3; Bambu printers use
    AMS/AMS HT/external sources, with H2D left/right nozzle routing.
    Existing saved profile JSON is not rewritten by this validation.
    """
    sources=data.get('sources')
    if not isinstance(sources,list) or len(sources)>12:
        raise ValueError('Maximal 12 Filamentquellen erlaubt.')
    printer=data.get('printer')
    is_u1=printer=='Snapmaker U1'
    if is_u1 and len(sources)>4:
        raise ValueError('Der Snapmaker U1 hat genau vier Werkzeugköpfe (T0–T3).')
    clean=[]
    assigned_heads=set()
    for source in sources:
        if not isinstance(source,dict):
            raise ValueError('Ungültige Filamentquelle.')
        typ=source.get('type')
        if is_u1:
            if typ!='toolhead':
                raise ValueError('Snapmaker U1: Bitte T0–T3 statt AMS-Quellen zuordnen.')
        elif typ not in ('ams','ams_ht','external'):
            raise ValueError('Unbekannte Filamentquelle für diesen Drucker.')
        slots=source.get('slots')
        expected=4 if typ=='ams' else 1
        if not isinstance(slots,list) or len(slots)!=expected:
            raise ValueError('Ungültige Anzahl Filamentplätze.')
        clean_slots=[]
        for fid in slots:
            if fid is None or fid=='':
                clean_slots.append(None)
            else:
                clean_slots.append(integer(fid,1,999999999))
        side=source.get('side','')
        if is_u1:
            if side not in ('t0','t1','t2','t3') or side in assigned_heads:
                raise ValueError('Snapmaker U1: Jeder Werkzeugkopf T0–T3 darf nur einmal vorkommen.')
            assigned_heads.add(side)
            label='Kopf '+side.upper()
        else:
            if side not in ('','left','right',None):
                raise ValueError('Ungültige Düsen-Zuordnung.')
            label=('AMS '+str(sum(s['type']=='ams' for s in clean)+1) if typ=='ams'
                   else 'AMS HT '+str(sum(s['type']=='ams_ht' for s in clean)+1) if typ=='ams_ht'
                   else 'Externe Spule '+str(sum(s['type']=='external' for s in clean)+1))
        clean.append({'type':typ,'label':label,'slots':clean_slots,'side':side or ''})
    with connect() as db:
        lid,variant,printer=validate_profile_target(db,data)
        ids={fid for source in clean for fid in source['slots'] if fid is not None}
        for fid in ids:
            if not db.execute('SELECT 1 FROM filament_spools WHERE id=?',(fid,)).fetchone():
                raise ValueError('Ein ausgewähltes Filament existiert nicht mehr.')
        db.execute("""INSERT INTO pp_master_filament_profiles(listing_id,variant_id,printer,sources_json,updated)
          VALUES(?,?,?,?,?) ON CONFLICT(listing_id,variant_id,printer)
          DO UPDATE SET sources_json=excluded.sources_json,updated=excluded.updated""",
          (lid,variant,printer,json.dumps(clean,ensure_ascii=False),int(time.time())))
    return print_tools_overview(lid)


def decode_master_upload_name(params):
    """Accept URL-safe UTF-8 filenames without sending non-ASCII URL query bytes.

    Keep the old filename parameter for existing clients.
    """
    encoded=(params.get('filename_b64') or [''])[0]
    if not encoded:
        return (params.get('filename') or [''])[0]
    if len(encoded)>900 or not re.fullmatch(r'[A-Za-z0-9_-]+',encoded):
        raise ValueError('Ungültiger kodierter 3MF-Dateiname.')
    try:
        padded=encoded+'='*((-len(encoded))%4)
        return base64.urlsafe_b64decode(padded).decode('utf-8','strict')
    except (ValueError,UnicodeError) as exc:
        raise ValueError('3MF-Dateiname ist nicht gültig kodiert.') from exc


def safe_master_basename(filename):
    if not isinstance(filename,str) or not filename.lower().endswith('.3mf') or len(filename)>160:
        raise ValueError('Nur .3mf-Dateien bis 160 Zeichen hochladen.')
    filename=filename.replace('\\','/').split('/')[-1]
    if len(filename)<5 or filename.startswith('.'):
        raise ValueError('Ungültiger Dateiname.')
    return filename


def store_master_file(meta, stream, length):
    """Stream to an immutable master file; never overwrite earlier versions."""
    if not 4<=length<=MAX_MASTER_SIZE:
        raise ValueError('3MF-Datei muss zwischen 4 Byte und 100 MB groß sein.')
    name=safe_master_basename(meta.get('filename'))
    with connect() as db:
        lid,variant,printer=validate_profile_target(db,meta)
    directory=MASTER_ROOT / lid / re.sub(r'[^a-zA-Z0-9_-]', '-', printer)
    directory.mkdir(parents=True,exist_ok=True)
    upload_id=secrets.token_hex(12)
    clean_name=re.sub(r'[^a-zA-Z0-9_.-]', '_',name)
    relative=f'{lid}/{re.sub(r"[^a-zA-Z0-9_-]", "-", printer)}/{upload_id}-{clean_name}'
    path=MASTER_ROOT / relative
    try:
        remaining=length
        with path.open('xb') as target:
            while remaining:
                chunk=stream.read(min(1024*1024,remaining))
                if not chunk: raise ValueError('Upload unvollständig.')
                target.write(chunk)
                remaining-=len(chunk)
        if not zipfile.is_zipfile(path):
            raise ValueError('Die Datei ist kein gültiges 3MF-/ZIP-Archiv.')
        with connect() as db:
            validate_profile_target(db,meta)
            db.execute("""INSERT INTO master_files(id,listing_id,variant_id,printer,filename,
              relative_path,bytes,created) VALUES(?,?,?,?,?,?,?,?)""",
              (upload_id,lid,variant,printer,name,relative,length,int(time.time())))
            st=path.stat()
            db.execute('UPDATE master_files SET mtime_ns=?,modified=?,verified=? WHERE id=?',
                       (st.st_mtime_ns,int(time.time()),1 if meta.get('verified',1) else 0,upload_id))
        # Keep the prior version safe when a Slicer overwrites the SMB file.
        shutil.copy2(path,path.with_name('.'+path.name+'.pp-baseline'))
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return {'ok':True,'id':upload_id,'bytes':length}




def master_share_import_directory():
    """The only directory from which the web UI may import Samba files."""
    if MASTER_IMPORT_ROOT.is_symlink():
        raise ValueError('Der 3MF-Eingangsordner darf keine Verknüpfung sein.')
    MASTER_IMPORT_ROOT.mkdir(parents=True, exist_ok=True)
    return MASTER_IMPORT_ROOT


def master_share_imports():
    """Only list plain .3mf files from the fixed Samba inbox; no paths exposed."""
    root=master_share_import_directory()
    files=[]
    with os.scandir(root) as scan:
        for entry in scan:
            try:
                if not entry.is_file(follow_symlinks=False):
                    continue
                if entry.name!=safe_master_basename(entry.name):
                    continue
                info=entry.stat(follow_symlinks=False)
                if not 4<=info.st_size<=MAX_MASTER_SIZE:
                    continue
                files.append({'filename':entry.name,'bytes':info.st_size,
                              'modified':int(info.st_mtime)})
            except (ValueError,OSError):
                continue
    files.sort(key=lambda f:(-f['modified'],f['filename'].casefold()))
    return {'files':files[:150],'folder':'/share/print-pulse/3mf-eingang'}


def import_master_from_share(data):
    """Register a Mac/SMB copied file as an immutable master for a product.

    The UI supplies only an exact basename and validated product/printer data,
    never an arbitrary source path. Keep the original file in the inbox.
    """
    name=data.get('filename')
    if not isinstance(name,str) or name!=safe_master_basename(name):
        raise ValueError('Bitte eine Datei aus dem 3MF-Eingangsordner auswählen.')
    with connect() as db:
        validate_profile_target(db,data)
    root=master_share_import_directory()
    source_path=root/name
    if source_path.is_symlink():
        raise ValueError('Verknüpfungen können nicht importiert werden.')
    flags=os.O_RDONLY|getattr(os,'O_NOFOLLOW',0)|getattr(os,'O_CLOEXEC',0)
    try:
        handle=os.open(source_path,flags)
    except FileNotFoundError as exc:
        raise ValueError('Datei nicht gefunden. Bitte Eingang aktualisieren.') from exc
    except OSError as exc:
        raise ValueError('3MF-Datei ist nicht lesbar. Bitte Finder-Freigabe prüfen.') from exc
    # os.fdopen() rejects directory descriptors before we can check them.
    # Inspect the opened file descriptor first (not the client supplied path).
    opened_info=os.fstat(handle)
    if not stat.S_ISREG(opened_info.st_mode):
        os.close(handle)
        raise ValueError('Nur echte 3MF-Dateien können übernommen werden.')
    with os.fdopen(handle,'rb') as stream:
        info=os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode):
            raise ValueError('Nur echte 3MF-Dateien können übernommen werden.')
        if not 4<=info.st_size<=MAX_MASTER_SIZE:
            raise ValueError('3MF-Dateien dürfen maximal 100 MB groß sein.')
        # A Finder copy may still be running. Check archive and CRC, then
        # require unchanged source size + mtime before publishing.
        try:
            with zipfile.ZipFile(stream,'r') as archive:
                if archive.testzip() is not None:
                    raise ValueError('Die 3MF-Datei ist beschädigt oder noch nicht fertig kopiert.')
        except (zipfile.BadZipFile,EOFError,RuntimeError) as exc:
            raise ValueError('Die 3MF-Datei ist unvollständig. Bitte Kopieren beenden.') from exc
        verified=os.fstat(stream.fileno())
        if (info.st_size,info.st_mtime_ns)!=(verified.st_size,verified.st_mtime_ns):
            raise ValueError('Datei wird noch kopiert. Bitte anschließend erneut übernehmen.')
        stream.seek(0)
        result=store_master_file({**data,'filename':name},stream,info.st_size)
        final=os.fstat(stream.fileno())
        if (info.st_size,info.st_mtime_ns)!=(final.st_size,final.st_mtime_ns):
            delete_master_file({'id':result['id']})
            raise ValueError('Quelldatei wurde während der Übernahme verändert. Bitte erneut versuchen.')
    return result


def master_upload_paths(upload_id):
    if not isinstance(upload_id,str) or not re.fullmatch(r'[a-f0-9]{24}',upload_id):
        raise ValueError('Ungültige Upload-ID.')
    root=DB_PATH.parent / 'master-upload-parts'
    return root / (upload_id+'.json'),root / (upload_id+'.part')


def master_upload_record(upload_id):
    info,part=master_upload_paths(upload_id)
    if not info.is_file():
        raise ValueError('Upload nicht mehr vorhanden. Bitte erneut starten.')
    record=json.loads(info.read_text(encoding='utf-8'))
    if record.get('upload_id')!=upload_id:
        raise ValueError('Ungültige Upload-Sitzung.')
    return record,info,part


def start_master_upload(data):
    """Create a short-lived, disk-backed upload session without changing existing masters."""
    size=data.get('size')
    if type(size) is not int or not 4<=size<=MAX_MASTER_SIZE:
        raise ValueError('3MF-Datei muss zwischen 4 Byte und 100 MB groß sein.')
    filename=safe_master_basename(data.get('filename'))
    with connect() as db:
        listing,variant,printer=validate_profile_target(db,data)
    with MASTER_UPLOAD_LOCK:
        root=DB_PATH.parent / 'master-upload-parts'
        root.mkdir(parents=True,exist_ok=True)
        # Abandoned partial uploads are never used as published master files.
        for old in root.glob('*.json'):
            try:
                if time.time()-old.stat().st_mtime>24*3600:
                    old.with_suffix('.part').unlink(missing_ok=True)
                    old.unlink(missing_ok=True)
            except OSError:
                pass
        upload_id=secrets.token_hex(12)
        info,part=master_upload_paths(upload_id)
        record={'upload_id':upload_id,'filename':filename,'listing_id':listing,
                'variant_id':variant,'printer':printer,'size':size,'created':int(time.time())}
        with info.open('x',encoding='utf-8') as out:
            json.dump(record,out,ensure_ascii=False)
        with part.open('xb'):
            pass
    return {'ok':True,'upload_id':upload_id,'chunk_size':MASTER_CHUNK_SIZE,'offset':0}


def master_upload_state(upload_id):
    with MASTER_UPLOAD_LOCK:
        record,info,part=master_upload_record(upload_id)
        finished=record.get('result')
        offset=record['size'] if finished else (part.stat().st_size if part.exists() else 0)
        return {'ok':True,'offset':offset,'size':record['size'],'complete':bool(finished),
                'result':finished}


def write_master_chunk(upload_id,offset,body):
    """Idempotent append: a retried or partly written chunk must not corrupt bytes."""
    if type(offset) is not int or offset<0:
        raise ValueError('Ungültige Position der Teilübertragung.')
    if not isinstance(body,bytes) or not 1<=len(body)<=MASTER_CHUNK_SIZE:
        raise ValueError('Teilübertragung überschreitet 2 MB.')
    with MASTER_UPLOAD_LOCK:
        record,info,part=master_upload_record(upload_id)
        if record.get('result'):
            return {'ok':True,'offset':record['size']}
        if offset+len(body)>record['size']:
            raise ValueError('Mehr Daten als angekündigt.')
        with part.open('r+b') as out:
            out.seek(0,2)
            current=out.tell()
            if offset>current:
                raise ValueError('Teil fehlt. Bitte Übertragungsstand aktualisieren.')
            overlap=min(current-offset,len(body))
            if overlap:
                out.seek(offset)
                if out.read(overlap)!=body[:overlap]:
                    raise ValueError('Dateiteile stimmen nicht überein. Upload neu beginnen.')
            if overlap<len(body):
                out.seek(0,2)
                out.write(body[overlap:])
                out.flush()
            total=out.seek(0,2)
    return {'ok':True,'offset':total}


def finish_master_upload(upload_id):
    """Publish only fully transferred CRC-valid archives, and confirm retries consistently."""
    with MASTER_UPLOAD_LOCK:
        record,info,part=master_upload_record(upload_id)
        if record.get('result'):
            return record['result']
        if not part.exists() or part.stat().st_size!=record['size']:
            raise ValueError('Upload ist noch nicht vollständig.')
        try:
            with zipfile.ZipFile(part,'r') as archive:
                if archive.testzip() is not None:
                    raise ValueError('Die 3MF-Datei enthält beschädigte Daten.')
        except (zipfile.BadZipFile,EOFError,RuntimeError) as exc:
            raise ValueError('Die Datei ist kein intaktes 3MF-/ZIP-Archiv.') from exc
        with part.open('rb') as stream:
            result=store_master_file(record,stream,record['size'])
        # Keep the small receipt for idempotent retries, but discard the staging bytes.
        record['result']=result
        saved=info.with_suffix('.tmp')
        saved.write_text(json.dumps(record,ensure_ascii=False),encoding='utf-8')
        saved.replace(info)
        part.unlink(missing_ok=True)
        return result


def delete_master_file(data):
    file_id=data.get('id')
    if not isinstance(file_id,str) or not re.fullmatch(r'[a-f0-9]{24}',file_id):
        raise ValueError('Ungültige Datei-ID.')
    moved=False
    try:
        with connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row=db.execute('SELECT * FROM master_files WHERE id=?',(file_id,)).fetchone()
            if not row:
                return {'ok':True,'id':file_id}
            path=MASTER_ROOT / row['relative_path']
            if not path.resolve().is_relative_to(MASTER_ROOT.resolve()):
                raise ValueError('Ungültiger Dateipfad.')
            staged=path.with_name(path.name+'.deleting-'+secrets.token_hex(6))
            if path.exists():
                path.rename(staged)
                moved=True
            # Remove the backup only after the database change succeeds.
            baseline=path.with_name('.'+path.name+'.pp-baseline')
            db.execute('DELETE FROM pp_component_master_links WHERE file_id=?',(file_id,))
            db.execute('DELETE FROM pp_order_master_defaults WHERE file_id=?',(file_id,))
            db.execute('DELETE FROM pp_master_file_insights WHERE file_id=?',(file_id,))
            db.execute('DELETE FROM pp_master_clone_assignments WHERE source_file_id=? OR file_id=?',
                       (file_id,file_id))
            db.execute('DELETE FROM master_files WHERE id=?',(file_id,))
    except BaseException:
        if moved:
            staged.rename(path)
        raise
    if moved:
        baseline.unlink(missing_ok=True)
        try:
            staged.unlink()
        except OSError:
            log.warning('Gelöschte Masterdatei konnte nicht endgültig entfernt werden: %s',file_id)
    return {'ok':True,'id':file_id}


def master_download_record(file_id):
    if not re.fullmatch(r'[a-f0-9]{24}',file_id or ''):
        raise ValueError('Ungültige Datei-ID.')
    with connect() as db:
        row=db.execute('SELECT * FROM master_files WHERE id=?',(file_id,)).fetchone()
    if not row: raise FileNotFoundError('Masterdatei nicht gefunden.')
    path=MASTER_ROOT / row['relative_path']
    if not path.resolve().is_relative_to(MASTER_ROOT.resolve()):
        raise ValueError('Ungültiger Dateipfad.')
    return dict(row),path


def homeassistant_states(force=False):
    """Read-only Supervisor proxy, never expose the authentication token to a browser."""
    now=time.monotonic()
    with HA_CACHE_LOCK:
        if not force and HA_CACHE["at"] and now-HA_CACHE["at"] < (3 if HA_CACHE["error"] else HA_CACHE_SECONDS):
            if HA_CACHE["error"]: raise RuntimeError(HA_CACHE["error"])
            return HA_CACHE["data"]
        token=os.environ.get('SUPERVISOR_TOKEN') or os.environ.get('HASSIO_TOKEN','')
        if not token:
            message='Home-Assistant-Zugang fehlt. Bitte den Druckplaner 0.11.15 installieren und neu starten.'
            HA_CACHE.update(at=now,data=None,error=message)
            raise RuntimeError(message)
        req=urllib.request.Request('http://supervisor/core/api/states',headers={
            'Authorization':'Bearer '+token,'Accept':'application/json'})
        try:
            with urllib.request.urlopen(req,timeout=10) as response:
                data=json.load(response)
            if not isinstance(data,list) or len(data)>50000:
                raise ValueError('Ungültige Sensorantwort.')
            # Keep only entity states; avoid exposing arbitrary HA attributes.
            result={str(item['entity_id']):item for item in data
                    if isinstance(item,dict) and isinstance(item.get('entity_id'),str)}
            if not result:
                raise ValueError('Leere Sensorantwort.')
            HA_CACHE.update(at=time.monotonic(),data=result,error=None)
            return result
        except (urllib.error.URLError,TimeoutError,ValueError,KeyError,OSError) as exc:
            message='Home Assistant liefert aktuell keine Druckersensordaten.'
            HA_CACHE.update(at=time.monotonic(),data=None,error=message)
            raise RuntimeError(message) from None



# Read-only Panda Sense Pro room climate; only unambiguous sensor matches.
CLIMATE_FIELDS = {
    'aqi': ('aqi',),
    'ch2o': ('ch2o',),
    'co2': ('co2',),
    'etvoc': ('etvoc',),
    'humidity': ('humidity',),
    'pm2_5': ('pm2_5', 'pm25'),
    'pm10': ('pm10',),
    'temper': ('temper', 'temperature'),
}


def climate_snapshot(states):
    readings = {}
    for key, suffixes in CLIMATE_FIELDS.items():
        matches = []
        for entity, item in states.items():
            if not entity.startswith('sensor.') or not isinstance(item, dict):
                continue
            attrs = item.get('attributes') or {}
            name = str(attrs.get('friendly_name') or '').lower()
            slug = entity.lower().removeprefix('sensor.')
            # The discovery-generated ID can contain the device identifier.
            if any((value.startswith('panda_sense_pro_') and
                    any(value.endswith('_' + suffix) for suffix in suffixes))
                   for value in (slug, name)):
                matches.append((entity, item, attrs))
        result = {'value': None, 'unit': None, 'entity': None, 'updated': None,
                  'status': 'ambiguous' if len(matches) > 1 else 'missing'}
        if len(matches) == 1:
            entity, item, attrs = matches[0]
            result.update(entity=entity, unit=attrs.get('unit_of_measurement'),
                          updated=item.get('last_reported') or item.get('last_updated'),
                          status='unavailable')
            try:
                value = float(item.get('state'))
                if math.isfinite(value):
                    result.update(value=value, status='available')
            except (TypeError, ValueError, OverflowError):
                pass
        readings[key] = result
    return {'sensors': readings, 'fetched_at': dt.datetime.now(dt.timezone.utc).isoformat()}


def climate_history(key, days, states):
    if key not in CLIMATE_FIELDS or days not in (1, 7, 30):
        raise ValueError('Ungültiger Sensor oder Zeitraum.')
    entity = climate_snapshot(states)['sensors'][key]['entity']
    if not entity:
        raise LookupError('Panda-Sensor fehlt oder ist nicht eindeutig.')
    token = os.environ.get('SUPERVISOR_TOKEN') or os.environ.get('HASSIO_TOKEN', '')
    if not token:
        raise RuntimeError('Home-Assistant-Zugang fehlt.')
    end = dt.datetime.now(dt.timezone.utc)
    start = end - dt.timedelta(days=days)
    params = urllib.parse.urlencode({'filter_entity_id': entity, 'end_time': end.isoformat(),
                                    'minimal_response': 'true', 'no_attributes': 'true'})
    url = 'http://supervisor/core/api/history/period/' + urllib.parse.quote(start.isoformat(), safe='') + '?' + params
    req = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + token, 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            raw = response.read(12 * 1024 * 1024 + 1)
        if len(raw) > 12 * 1024 * 1024:
            raise RuntimeError('Zu viele Verlaufsdaten. Bitte einen kürzeren Zeitraum auswählen.')
        data = json.loads(raw)
    except (OSError, ValueError, TimeoutError) as exc:
        raise RuntimeError('Home-Assistant-Verlauf derzeit nicht verfügbar.') from exc
    if not isinstance(data, list):
        raise RuntimeError('Ungültige Verlaufsantwort.')
    points = []
    for group in data:
        if not isinstance(group, list):
            continue
        for item in group:
            if not isinstance(item, dict) or item.get('entity_id', entity) != entity:
                continue
            try:
                stamp = dt.datetime.fromisoformat(str(item.get('last_changed') or item.get('last_updated')).replace('Z', '+00:00')).timestamp()
                if not math.isfinite(stamp):
                    continue
            except (ValueError, TypeError, OverflowError, OSError):
                continue
            if stamp < start.timestamp() - 1 or stamp > end.timestamp() + 1:
                continue
            try:
                value = float(item.get('state'))
                if not math.isfinite(value):
                    value = None
            except (ValueError, TypeError, OverflowError):
                value = None
            points.append([stamp, value])
    points.sort(key=lambda point: point[0])
    valid = [point[1] for point in points if point[1] is not None]
    # Preserve recorded extrema and gaps while limiting the plot size.
    stride = max(1, math.ceil(len(points) / 160))
    plotted = []
    for i in range(0, len(points), stride):
        group = points[i:i + stride]
        numeric = [point for point in group if point[1] is not None]
        if len(numeric) != len(group):
            plotted.append([group[0][0], None])
            if numeric:
                plotted.append(numeric[-1])
        elif numeric:
            plotted.extend(sorted({tuple(numeric[0]), tuple(min(numeric, key=lambda x: x[1])),
                                   tuple(max(numeric, key=lambda x: x[1])), tuple(numeric[-1])}))
    return {'points': plotted, 'min': min(valid) if valid else None, 'max': max(valid) if valid else None,
            'samples': len(valid), 'start': start.timestamp(), 'end': end.timestamp()}


PRINTER_ENTITY_SUFFIXES = {
 'status': ('print_status','print_state','printer_status','print_stats_state','druckstatus'),
 'progress': ('print_progress','print_percent','progress','druckfortschritt'),
 'remaining': ('remaining_time','time_remaining','print_time_remaining','verbleibende_zeit'),
 'filename': ('gcode_filename','gcode_file','current_file','print_filename','task_name','filename','gcode_dateiname'),
 'nozzle_left': ('left_nozzle_temperature','linke_dusentemperatur','left_nozzle_temp','nozzle_left_temperature'),
 'nozzle_right': ('right_nozzle_temperature','rechte_dusentemperatur','right_nozzle_temp','nozzle_right_temperature'),
 'nozzle': ('nozzle_temperature','nozzle_temp','temperatur_der_duse'),
 'bed': ('bed_temperature','bed_temp','druckbetttemperatur'),
 'chamber': ('chamber_temperature','temperatur_im_druckraum','chamber_temp'),
 'layer': ('current_layer','print_layer','aktuelle_schicht'),
 'total_layers': ('total_layer_count','total_layers','total_layer','gesamtzahl_der_schichten'),
 'stage': ('current_stage','print_stage','aktueller_arbeitsschritt'),
 'active_tray': ('active_tray','active_ams_tray','aktiver_slot'),
 'head0': ('head_0_nozzle_temperature','head0_nozzle_temperature','tool0_temperature','toolhead_0_temp','extruder_temperature'),
 'head1': ('head_1_nozzle_temperature','head1_nozzle_temperature','tool1_temperature','toolhead_1_temp','extruder1_temperature'),
 'head2': ('head_2_nozzle_temperature','head2_nozzle_temperature','tool2_temperature','toolhead_2_temp','extruder2_temperature'),
 'head3': ('head_3_nozzle_temperature','head3_nozzle_temperature','tool3_temperature','toolhead_3_temp','extruder3_temperature'),
 'ams1': ('tray_1','ams_tray_1','ams_1_slot_1'),
 'ams2': ('tray_2','ams_tray_2','ams_1_slot_2'),
 'ams3': ('tray_3','ams_tray_3','ams_1_slot_3'),
 'ams4': ('tray_4','ams_tray_4','ams_1_slot_4'),
}

def printer_model_for_slug(slug):
    if re.search(r'(?:^|_)h2d_no_?2(?:_|$)',slug): return 'H2D No2'
    if re.search(r'(?:^|_)h2d(?:_|$)',slug): return 'H2D No1'
    if re.search(r'(?:^|_)x2d(?:_|$)',slug): return 'X2D'
    if re.search(r'(?:^|_)p1s(?:_|$)',slug): return 'P1S'
    if re.search(r'(?:^|_)a1_?mini(?:_|$)',slug): return 'A1 mini'
    if re.search(r'(?:^|_)a1(?:_|$)',slug): return 'A1'
    if re.search(r'(?:^|_)snapmaker(?:_|$)',slug) or re.search(r'(?:^|_)u1(?:_|$)',slug):
        return 'Snapmaker U1'
    return None

def discover_printer_candidates(states):
    """Group printer sensors by status entity and exact prefix, never by AMS switches."""
    candidates=[]
    for status_id in sorted(states):
        if not status_id.startswith('sensor.'):continue
        slug=status_id.split('.',1)[1]
        base=next((slug[:-(len(suffix)+1)] for suffix in PRINTER_ENTITY_SUFFIXES['status']
                   if slug.endswith('_'+suffix)),None)
        if not base:continue
        model=printer_model_for_slug(base)
        if not model:continue
        fields={'status':status_id}
        for field,aliases in PRINTER_ENTITY_SUFFIXES.items():
            if field=='status':continue
            found=next((domain+'.'+base+'_'+suffix
                        for suffix in aliases for domain in ('sensor','number')
                        if domain+'.'+base+'_'+suffix in states),None)
            if found:fields[field]=found
        if model=='H2D No2':
            for i in range(1,5):
                slot=next((x for x in (f'sensor.h2d_0948bb521500938_ams_2_slot_{i}',f'sensor.h2d_0948bb521500938_ams_2_tray_{i}') if x in states),None)
                if slot: fields['ams'+str(i)]=slot
        attrs=states[status_id].get('attributes') or {}
        friendly=str(attrs.get('friendly_name') or '') if isinstance(attrs,dict) else ''
        suffix=base.split('_')[-1][:10]
        label=model+' · '+suffix
        if re.search(r'(?:^|[\s_])old(?:[\s_]|$)',base+' '+friendly,re.I):
            label+=' (Old)'
        elif re.search(r'(?:^|[\s_])new(?:[\s_]|$)',base+' '+friendly,re.I):
            label+=' (New)'
        candidates.append({'id':status_id,'model':model,'label':label,'entities':fields})
    return candidates

def automatic_printer_bindings(bindings,candidates):
    """Persist only unique matches; P1S Old/New must be disambiguated."""
    remaining={name:dict(fields) for name,fields in bindings.items()}
    used={fields.get('status') for fields in remaining.values() if fields.get('status')}
    changes={}
    for name in MONITOR_PRINTERS:
        if remaining.get(name,{}).get('status'):continue
        model='P1S' if name.startswith('P1S') else name
        options=[c for c in candidates if c['model']==model and c['id'] not in used]
        if name.startswith('P1S'):
            discriminator='Old' if name.endswith('Old') else 'New'
            options=[c for c in options if c['label'].endswith('('+discriminator+')')]
        if len(options)!=1:continue
        changes[name]=options[0]['entities']
        used.add(options[0]['id'])
    if not changes:return remaining,[]
    with connect() as db:
        try: raw=json.loads(cfg(db,'printer_monitor_bindings','{}'))
        except (ValueError,TypeError):raw={}
        if not isinstance(raw,dict):raw={}
        saved=[]
        for name,fields in changes.items():
            if isinstance(raw.get(name),dict) and raw[name].get('status'):continue
            raw[name]={field:fields.get(field,'') for field in MONITOR_FIELDS}
            saved.append(name)
        put_cfg(db,'printer_monitor_bindings',json.dumps(raw,ensure_ascii=False))
    return saved_printer_bindings(),saved

# Known HA entity patterns from actual printer integrations, with P1S New
# matched against live HA state IDs at runtime. HA display names alone do not
# prove an entity ID exists. Shelly power switches are never printer status.
# No tokens, IPs or private device credentials are stored.
CONFIRMED_PRINTER_ENTITIES = {
    'H2D No1': {
        'status':'sensor.keller_h2d_druckstatus',
        'progress':'sensor.keller_h2d_druckfortschritt',
        'remaining':'sensor.keller_h2d_verbleibende_zeit',
        'filename':'sensor.keller_h2d_gcode_dateiname',
        'nozzle_left':'sensor.keller_h2d_linke_dusentemperatur',
        'nozzle_right':'sensor.keller_h2d_rechte_dusentemperatur',
        'bed':'sensor.keller_h2d_druckbetttemperatur',
        'chamber':'sensor.keller_h2d_temperatur_im_druckraum',
        'layer':'sensor.keller_h2d_aktuelle_schicht',
        'total_layers':'sensor.keller_h2d_gesamtzahl_der_schichten',
        'stage':'sensor.keller_h2d_aktueller_arbeitsschritt',
        'active_tray':'sensor.keller_h2d_aktiver_slot',
        'ams1':'sensor.keller_h2d_ams_1_slot_1',
        'ams2':'sensor.keller_h2d_ams_1_slot_2',
        'ams3':'sensor.keller_h2d_ams_1_slot_3',
        'ams4':'sensor.keller_h2d_ams_1_slot_4',
    },
    'P1S Old': {
        'status':'sensor.keller_p1s_old_druckstatus',
        'progress':'sensor.keller_p1s_old_druckfortschritt',
        'remaining':'sensor.keller_p1s_old_verbleibende_zeit',
        'filename':'sensor.keller_p1s_old_gcode_dateiname',
        'nozzle':'sensor.keller_p1s_old_temperatur_der_duse',
        'bed':'sensor.keller_p1s_old_druckbetttemperatur',
        'layer':'sensor.keller_p1s_old_aktuelle_schicht',
        'total_layers':'sensor.keller_p1s_old_gesamtzahl_der_schichten',
        'stage':'sensor.keller_p1s_old_aktueller_arbeitsschritt',
        'active_tray':'sensor.keller_p1s_old_aktiver_slot',
        'ams1':'sensor.keller_p1s_old_ams_1_slot_1',
        'ams2':'sensor.keller_p1s_old_ams_1_slot_2',
        'ams3':'sensor.keller_p1s_old_ams_1_slot_3',
        'ams4':'sensor.keller_p1s_old_ams_1_slot_4',
    },
    'P1S New': {
        # These IDs follow the existing P1S Old naming convention.
        # Nothing is saved unless the real status entity exists in HA.
        'status':'sensor.keller_p1s_new_druckstatus',
        'progress':'sensor.keller_p1s_new_druckfortschritt',
        'remaining':'sensor.keller_p1s_new_verbleibende_zeit',
        'filename':'sensor.keller_p1s_new_gcode_dateiname',
        'nozzle':'sensor.keller_p1s_new_temperatur_der_duse',
        'bed':'sensor.keller_p1s_new_druckbetttemperatur',
        'layer':'sensor.keller_p1s_new_aktuelle_schicht',
        'total_layers':'sensor.keller_p1s_new_gesamtzahl_der_schichten',
        'stage':'sensor.keller_p1s_new_aktueller_arbeitsschritt',
        'active_tray':'sensor.keller_p1s_new_aktiver_slot',
        'ams1':'sensor.keller_p1s_new_ams_1_slot_1',
        'ams2':'sensor.keller_p1s_new_ams_1_slot_2',
        'ams3':'sensor.keller_p1s_new_ams_1_slot_3',
        'ams4':'sensor.keller_p1s_new_ams_1_slot_4',
    },
    'Snapmaker U1': {
        'status':'sensor.keller_snapmaker_u1_print_state',
        'progress':'sensor.keller_snapmaker_u1_print_progress',
        'remaining':'sensor.keller_snapmaker_u1_time_remaining',
        'filename':'sensor.keller_snapmaker_u1_filename',
        'bed':'sensor.keller_snapmaker_u1_bed_temperature',
        'chamber':'sensor.keller_snapmaker_u1_cavity',
        'layer':'sensor.keller_snapmaker_u1_current_layer',
        'total_layers':'sensor.keller_snapmaker_u1_total_layers',
        'head0':'sensor.keller_snapmaker_u1_t0_nozzle_temperature',
        'head1':'sensor.keller_snapmaker_u1_t1_nozzle_temperature',
        'head2':'sensor.keller_snapmaker_u1_t2_nozzle_temperature',
        'head3':'sensor.keller_snapmaker_u1_t3_nozzle_temperature',
    },
}


def apply_confirmed_printer_bindings(existing,states):
    """Update locally persisted mappings using only verified, present entities.

    The P1S New mappings are candidates inferred from sibling Bambu names:
    only existing Home Assistant sensor entity IDs are accepted. A missing
    device retains a saved mapping but never substitutes Shelly power data.
    """
    patch={}
    for name,known in CONFIRMED_PRINTER_ENTITIES.items():
        if known['status'] not in states:
            continue
        available={field:entity for field,entity in known.items() if entity in states}
        saved=existing.get(name,{})
        target=dict(saved)
        if saved.get('status') != known['status']:
            target={field:'' for field in MONITOR_FIELDS}
        target.update(available)
        if target!=saved:
            patch[name]=target
    if not patch:return existing,[]
    with connect() as db:
        try: stored=json.loads(cfg(db,'printer_monitor_bindings','{}'))
        except (ValueError,TypeError):stored={}
        if not isinstance(stored,dict):stored={}
        for name,fields in patch.items():
            old=stored.get(name,{})
            if isinstance(old,dict) and old.get('status')==CONFIRMED_PRINTER_ENTITIES[name]['status']:
                fields={**old,**{k:v for k,v in fields.items() if v}}
            stored[name]={field:fields.get(field,'') for field in MONITOR_FIELDS}
        put_cfg(db,'printer_monitor_bindings',json.dumps(stored,ensure_ascii=False))
    return saved_printer_bindings(),list(patch)


def saved_printer_bindings():
    with connect() as db:
        try: raw=json.loads(cfg(db,'printer_monitor_bindings','{}'))
        except (ValueError,TypeError): raw={}
    if not isinstance(raw,dict): return {}
    return {name:{field:raw[name].get(field,'') for field in MONITOR_FIELDS
                   if isinstance(raw.get(name),dict) and isinstance(raw[name].get(field,''),str)}
            for name in MONITOR_PRINTERS}


def save_printer_bindings(payload):
    name=payload.get('printer')
    fields=payload.get('entities')
    if name not in MONITOR_PRINTERS or not isinstance(fields,dict):
        raise ValueError('Druckerzuordnung ungültig.')
    if set(fields)-set(MONITOR_FIELDS):
        raise ValueError('Unbekannter Sensortyp.')
    # Only support state domains with no control functionality.
    clean={}
    for field in MONITOR_FIELDS:
        value=fields.get(field,'')
        if not isinstance(value,str) or len(value)>170:
            raise ValueError('Ungültige Sensor-ID.')
        if value and not re.fullmatch(r'(?:sensor|binary_sensor|number|text|select)\.[a-z0-9_]+',value):
            raise ValueError('Sensor-ID muss eine gültige Home-Assistant-Entität sein.')
        clean[field]=value
    with connect() as db:
        try: all_bindings=json.loads(cfg(db,'printer_monitor_bindings','{}'))
        except (ValueError,TypeError): all_bindings={}
        if not isinstance(all_bindings,dict): all_bindings={}
        all_bindings[name]=clean
        put_cfg(db,'printer_monitor_bindings',json.dumps(all_bindings,ensure_ascii=False))
    # Force a subsequent refresh to show new values (only local cache).
    return {'ok':True,'bindings':saved_printer_bindings()}


def ha_entity_choices():
    try:
        states=homeassistant_states()
    except RuntimeError as exc:
        return {'connected':False,'error':str(exc),'entities':[]}
    choices=[]
    for entity_id,item in states.items():
        if not entity_id.startswith(('sensor.','binary_sensor.','number.','text.','select.')):
            continue
        attrs=item.get('attributes') or {}
        if not isinstance(attrs,dict): attrs={}
        friendly=str(attrs.get('friendly_name') or '')[:120]
        # Restrict the picker to printer-related sensors; all existing mappings
        # can still be entered manually as an entity ID.
        haystack=(entity_id+' '+friendly).casefold()
        if not any(term in haystack for term in (
            'bambu','snapmaker','h2d','p1s','a1','a1_mini','a1 mini','u1',
            'nozzle','druck','printer','print_progress','print_status',
            'remaining_time','filament','ams_','toolhead')):
            continue
        choices.append({'id':entity_id,'name':friendly,'state':str(item.get('state',''))[:70],
                        'unit':str(attrs.get('unit_of_measurement') or '')[:16]})
    choices.sort(key=lambda item:item['id'])
    return {'connected':True,'error':'','entities':choices[:1000]}


def sensor_value(states,bindings,field):
    entity_id=bindings.get(field,'')
    if not entity_id:return None
    return states.get(entity_id)


def numeric_sensor(item):
    if not isinstance(item,dict): return None
    value=str(item.get('state','')).strip().replace(',','.').rstrip('%').strip()
    try:
        n=float(value)
        return n if math.isfinite(n) else None
    except (ValueError,TypeError): return None


def sensor_text(item):
    if not isinstance(item,dict): return None
    value=str(item.get('state','')).strip()
    return None if not value or value.casefold() in ('unknown','unavailable','none','null','unbekannt','nicht verfügbar','nicht verfugbar') else value[:180]


def printer_remaining(item,printer):
    if not isinstance(item,dict):return None
    value=sensor_text(item)
    if value is None:return None
    unit=str((item.get('attributes') or {}).get('unit_of_measurement') or '').casefold().strip()
    if ':' in value:
        try:
            parts=[int(n) for n in value.split(':')]
            if len(parts)==3:return max(0,min(parts[0]*3600+parts[1]*60+parts[2],604800))
            if len(parts)==2:return max(0,min(parts[0]*3600+parts[1]*60,604800))
        except ValueError: return None
    amount=numeric_sensor(item)
    if amount is None or amount<0:return None
    # U1 integration exposes remaining seconds; Bambu sensors use minutes.
    factor=3600 if unit in ('h','hr','hour','hours','std') else 1 if unit in ('s','sec','second','seconds','sek') else 60
    if not unit and printer=='Snapmaker U1': factor=1
    return round(min(amount*factor,604800))


def printer_state(item,configured):
    if not configured:return 'setup'
    value=sensor_text(item)
    if value is None:return 'offline'
    key=value.casefold().replace(' ','_')
    if key in ('running','printing','print','working','in_progress','busy','druckt','drucken','druckvorgang_lauft','druckvorgang_läuft'):return 'printing'
    if key in ('finish','finished','complete','completed','success','done','fertig','abgeschlossen'):return 'finished'
    if key in ('pause','paused','pausing','suspended','pausiert','angehalten'):return 'paused'
    if key in ('failed','failure','error','cancelled','canceled','aborted'):return 'error'
    if key in ('offline','disconnected','not_connected','nicht_verbunden'):return 'offline'
    if key in ('idle','ready','standby','stopped','bereit','leerlauf'):return 'idle'
    if key in ('prepare','preparing','heating','calibrating','slicing','vorbereitung','heizt_auf','kalibrierung'):return 'preparing'
    return 'unknown'


def tablet_print_phases(reading, states):
    """Attach HA printer status and actual stage to this exact Shelly snapshot.

    Reuse the configured printer binding. In particular, never merge stages
    across P1S Old/New or A1/A1 mini by fuzzy device-name matching.
    """
    bindings=saved_printer_bindings()
    candidates={item['id']:item['entities']
                for item in discover_printer_candidates(states)}
    for entry in reading.get('devices',[]):
        entry['switch_state']=tablet_monitor.resolve_switch_state(entry,states)
        if entry.get('kind')!='printer':
            continue
        mapping=bindings.get(entry.get('name'),{})
        sensor=sensor_value(states,mapping,'status')
        if entry.get('name')=='H2D No2' and not sensor:
            matches=[c for c in discover_printer_candidates(states) if c['model']=='H2D No2']
            if len(matches)==1:
                mapping=matches[0]['entities'];sensor=sensor_value(states,mapping,'status')
        entry['printer_state']=printer_state(sensor,True) if sensor else None
        if entry.get('name')=='H2D No2':
            if sensor_text(states.get('binary_sensor.h2d_no2_online'))=='off': entry['printer_state']='offline'
            elif sensor_text(states.get('binary_sensor.h2d_no2_druckfehler'))=='on': entry['printer_state']='error'
        stage_entity=mapping.get('stage')
        stage=sensor_text(states.get(stage_entity)) if stage_entity else None
        if stage is None:
            candidate=candidates.get(mapping.get('status'),{}).get('stage')
            stage=sensor_text(states.get(candidate)) if candidate else None
        entry['print_stage']=stage
        entry['job_name']=sensor_text(sensor_value(states,mapping,'filename'))
    return reading


def printer_ams_slot(item):
    if not isinstance(item,dict) or sensor_text(item) is None:return None
    attrs=item.get('attributes') or {}
    if not isinstance(attrs,dict):attrs={}
    name=sensor_text(item)
    raw_color=attrs.get('color') or attrs.get('color_hex') or attrs.get('tray_color')
    color=None
    if isinstance(raw_color,str):
        test=raw_color.strip().lstrip('#')[:6]
        if re.fullmatch(r'[0-9A-Fa-f]{6}',test):color='#'+test.upper()
    material=str(attrs.get('type') or attrs.get('filament_type') or attrs.get('tray_type') or '')[:35]
    return {'name':name,'color':color,'material':material}


H2D_NO2_DIAGNOSTICS={
    'Online':'binary_sensor.h2d_no2_online',
    'Druckfehler':'binary_sensor.h2d_no2_druckfehler',
    'HMS-Fehler':'binary_sensor.h2d_no2_hms_fehler',
    'Gehäusetür offen':'binary_sensor.h2d_no2_gehausetur',
    'Extruder Filament':'binary_sensor.h2d_no2_extruder_filament_status',
    'Linkes Extruderfilament':'binary_sensor.h2d_no2_linkes_extruderfilament',
    'Zeitraffer':'binary_sensor.h2d_no2_aufnahme_von_zeitraffern',
    'Firmware-Update':'binary_sensor.h2d_no2_firmware_status',
    'Entwickler-LAN':'binary_sensor.h2d_no2_entwickler_lan_modus',
    'MQTT-Kontrolle blockiert':'binary_sensor.h2d_no2_hybrides_mqtt_blockiert_die_kontrolle',
    'MQTT-Verschlüsselung':'binary_sensor.h2d_no2_mqtt_verschlusselungsfirmware',
    'AMS 128 aktiv':'binary_sensor.h2d_0948bb521500938_ams_128_aktiv',
    'AMS 128 trocknet':'binary_sensor.h2d_0948bb521500938_ams_128_trocknen',
    'AMS 2 aktiv':'binary_sensor.h2d_0948bb521500938_ams_2_aktiv',
    'AMS 2 trocknet':'binary_sensor.h2d_0948bb521500938_ams_2_trocknen',
    'Externe Spule 1 aktiv':'binary_sensor.h2d_0948bb521500938_externalspool_aktiv',
    'Externe Spule 2 aktiv':'binary_sensor.h2d_0948bb521500938_externalspool2_aktiv',
}


def printer_power_snapshot(states):
    """Reuse the active tablet registry and exact Shelly mapping, read only."""
    with connect() as db:
        settings = power_monitor.config(db, cfg)
    result=tablet_monitor.enrich_currents(power_monitor.snapshot(states, settings), states)
    result['disabled_switch_names']=[d['name'] for d in power_monitor.device_specs(settings) if not d.get('enabled',True)]
    return result


def printer_switch_targets(snapshot, states):
    """Resolve existing Shelly assignments without guessing or using watts."""
    def canonical(value):
        key=re.sub(r'[^a-z0-9]', '', str(value or '').casefold())
        for name in MONITOR_PRINTERS:
            target=re.sub(r'[^a-z0-9]', '', name.casefold())
            if key in (target,'bambu'+target,'keller'+target,'kellerbambu'+target):
                return name
        return value
    devices = [dict(d,name=canonical(d.get('name'))) if d.get('kind')=='printer' else d
               for d in snapshot.get('devices', [])]
    disabled={canonical(n) for n in snapshot.get('disabled_switch_names',[])}
    candidates = []
    switch_ids = [key for key in states if re.fullmatch(r'switch\.[a-z0-9_]+', key)]

    def physical_ids(device):
        return {match.group(1) for field in
                ('switch_entity', 'entity', 'configured_current_entity', 'current_entity', 'energy_entity')
                if (match := tablet_monitor.SHELLY_ID.search(device.get(field) or ''))}

    def switch_state(entity):
        item = states.get(entity)
        return item.get('state') if isinstance(item, dict) else None

    def normalized_label(value):
        return re.sub(r'\s+', ' ', str(value or '').strip()).casefold()

    def from_sensor(sensor):
        """Exact device-name stem from an already assigned Shelly sensor."""
        match = re.fullmatch(
            r'sensor\.(.+)_(?:leistung|power|active_power|stromstarke|stromstaerke|current|energieverbrauch|energie|energy|total_energy)',
            sensor or '')
        if not match:
            return set()
        stem = match.group(1)
        return {key for key in ('switch.' + stem, 'switch.' + stem + '_switch_0')
                if key in states}

    for device in devices:
        explicit = device.get('switch_entity') or ''
        if re.fullmatch(r'switch\.[a-z0-9_]+', explicit) and explicit in states:
            # Even an unavailable explicit assignment remains reserved.
            candidates.append((device, {explicit}))
            continue
        ids = physical_ids(device)
        if len(ids) > 1:
            continue
        name = device.get('name')
        sensors = [device.get(field) for field in
                   ('entity', 'configured_current_entity', 'current_entity', 'energy_entity')]
        derived = set().union(*(from_sensor(sensor) for sensor in sensors))
        # The configured physical ID overrides the historical factory mapping.
        suffix = next(iter(ids), None) or power_monitor.KNOWN_SHELLYS.get(name)
        physical = set()
        if suffix and not any(suffix in physical_ids(other) for other in devices if other is not device):
            prefix = 'switch.shellyplugsg3_' + suffix
            physical = {key for key in switch_ids
                        if key in (prefix, prefix + '_switch_0', prefix + '_0')}
        # Renamed switches can be linked by the exact configured sensor stem.
        # If both routes disagree, do not choose either automatically.
        matches = derived | physical
        if not matches and any(sensor in states for sensor in sensors if sensor):
            # HA friendly names of renamed Shelly sensors/switches often retain
            # the same exact device name. Only accept that precise label.
            labels = set()
            for sensor in sensors:
                item = states.get(sensor, {})
                attrs = item.get('attributes') or {}
                label = normalized_label(attrs.get('friendly_name'))
                base = re.sub(r' (?:leistung|power|stromstärke|stromstaerke|current|energieverbrauch|energie|energy)$', '', label)
                if base != label and base:
                    labels.add(base)
            if len(labels) == 1:
                label = next(iter(labels))
                if label in {normalized_label(name), 'keller ' + normalized_label(name)}:
                    matches = {key for key in switch_ids
                               if normalized_label((states[key].get('attributes') or {}).get('friendly_name'))
                               in {label, label + ' schalter', label + ' switch'}}
        if matches:
            candidates.append((device, matches))

    # Use previously supplied physical Shelly identity if its meter row is absent.
    # Never override disabled or conflicting assignments.
    for name in MONITOR_PRINTERS:
        if name in disabled or any(d.get('name')==name for d in devices):
            continue
        suffix=power_monitor.KNOWN_SHELLYS.get(name)
        if not suffix or any(suffix in physical_ids(d) for d in devices):
            continue
        prefix='switch.shellyplugsg3_'+suffix
        matches={k for k in switch_ids if k in (prefix,prefix+'_switch_0',prefix+'_0')}
        if len(matches)==1 and not any(matches & m for _,m in candidates):
            device={'name':name,'kind':'printer'}
            devices.append(device)
            candidates.append((device,matches))
    result = {}
    for device, matches in candidates:
        name = device.get('name')
        if (device.get('kind') != 'printer' or name not in MONITOR_PRINTERS or name in disabled
                or len(matches) != 1
                or sum(d.get('name') == name for d in devices) != 1):
            continue
        entity = next(iter(matches))
        if sum(entity in other_matches for _, other_matches in candidates) != 1:
            continue
        state = switch_state(entity)
        if state in ('on', 'off'):
            result[name] = (entity, state)
    return result


def printer_power_on(data):
    """Explicit one-way power control; client cannot choose an HA entity or service."""
    printer = data.get('printer')
    if not isinstance(printer, str) or printer not in MONITOR_PRINTERS:
        raise ValueError('Unbekannter Drucker.')
    dashboard = printer_dashboard(force=True)
    if not dashboard['connected']:
        raise ValueError('Home Assistant nicht erreichbar.')
    row = next((r for r in dashboard['printers'] if r['id'] == printer), None)
    if not row or row['state'] not in ('offline','setup','unknown'):
        raise ValueError('Drucker ist nicht offline.')
    states = homeassistant_states()
    target = printer_switch_targets(printer_power_snapshot(states), states).get(printer)
    if not target:
        raise ValueError('Kein eindeutiger erreichbarer Shelly zugeordnet.')
    entity, state = target
    if state == 'on':
        return {'ok': True}
    token = os.environ.get('SUPERVISOR_TOKEN') or os.environ.get('HASSIO_TOKEN', '')
    if not token:
        raise ValueError('Home-Assistant-Zugang fehlt.')
    req = urllib.request.Request(
        'http://supervisor/core/api/services/switch/turn_on',
        data=json.dumps({'entity_id': entity}).encode('utf-8'),
        headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'},
        method='POST')
    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            response.read()
    except (urllib.error.URLError, TimeoutError, OSError):
        raise ValueError('Einschalten nicht bestätigt. Bitte Shelly-Status prüfen.') from None
    return {'ok': True}


def printer_power_summary(snapshot, states):
    """Current aggregate only: no history queries or writes."""
    devices = snapshot.get('devices', [])
    temperatures = [(d['name'], tablet_monitor.shelly_temperature(d, states)) for d in devices]
    measured = [(name, value) for name, value in temperatures if value is not None]
    hottest = max(measured, key=lambda x:x[1]) if measured else (None, None)
    return {
        'watts': snapshot.get('watts'), 'amps': snapshot.get('amps'),
        'warning_w': snapshot.get('warning_w'), 'critical_w': snapshot.get('critical_w'),
        'watts_measured': snapshot.get('measured', 0),
        'amps_real_count': snapshot.get('amps_real_count', 0),
        'amps_estimated_count': snapshot.get('amps_estimated_count', 0),
        'device_count': len(devices), 'temperature_count': len(measured),
        'temperature': hottest[1], 'hottest': hottest[0],
        'overheat': any(f.get('type')=='Überhitzung' and f.get('state')=='on' for f in snapshot.get('faults', []))
    }


def printer_power_readings(states, snapshot=None):
    if snapshot is None:
        snapshot = printer_power_snapshot(states)
    return {d["name"]: {"watts": d.get("watts"), "amps": d.get("amps"),
                        "amps_source": d.get("amps_source")}
            for d in snapshot["devices"] if d.get("kind") == "printer"}


def printer_dashboard(force=False):
    bindings=saved_printer_bindings()
    try:
        states=homeassistant_states(force=force)
        connected=True;error=''
    except RuntimeError as exc:
        states={}
        connected=False;error=str(exc)
    candidates=discover_printer_candidates(states) if connected else []
    assigned=[]
    if connected:
        bindings,confirmed=apply_confirmed_printer_bindings(bindings,states)
        bindings,detected=automatic_printer_bindings(bindings,candidates)
        assigned=confirmed+detected
    readings={};power_summary=None;switch_targets={}
    if connected:
        try:
            power_snapshot=printer_power_snapshot(states)
            readings=printer_power_readings(states,power_snapshot)
            power_summary=printer_power_summary(power_snapshot,states)
            switch_targets=printer_switch_targets(power_snapshot,states)
        except (sqlite3.Error, ValueError, TypeError):
            log.warning('Strommesswerte für Druckerkarten derzeit nicht verfügbar.')
    rows=[]
    for printer in MONITOR_PRINTERS:
        selected=bindings.get(printer,{})
        configured=bool(selected.get('status'))
        status=printer_state(sensor_value(states,selected,'status'),configured) if connected else ('offline' if configured else 'setup')
        if printer=='H2D No2' and connected:
            if sensor_text(states.get('binary_sensor.h2d_no2_online'))=='off': status='offline'
            elif sensor_text(states.get('binary_sensor.h2d_no2_druckfehler'))=='on': status='error'
        if switch_targets.get(printer,(None,None))[1]=='off' and status in ('setup','unknown','idle','finished'):
            status='offline'
        progress=numeric_sensor(sensor_value(states,selected,'progress'))
        if progress is not None: progress=round(max(0,min(100,progress)))
        if status not in ('printing','paused','finished','preparing'):progress=None
        def n(field):
            value=numeric_sensor(sensor_value(states,selected,field))
            return round(value,1) if value is not None else None
        extras={field:(n(field) if status not in ('offline','setup') else None)
                for field in ('nozzle','nozzle_left','nozzle_right','bed','chamber',
                              'head0','head1','head2','head3')}
        layers={field:(n(field) if status not in ('offline','setup') else None)
                for field in ('layer','total_layers')}
        file=sensor_text(sensor_value(states,selected,'filename')) if status not in ('setup','offline') else None
        remaining=printer_remaining(sensor_value(states,selected,'remaining'),printer) if status in ('printing','paused','preparing') else None
        slots=[printer_ams_slot(sensor_value(states,selected,'ams'+str(i)))
               if status not in ('offline','setup') else None for i in range(1,5)]
        diagnostics={}
        if printer=='H2D No2':
            for field,entity in H2D_NO2_DIAGNOSTICS.items():
                value=sensor_text(states.get(entity))
                diagnostics[field]=value if value in ('on','off') else None
        rows.append({'diagnostics':diagnostics,'id':printer,'name':('Bambu '+printer if printer!='Snapmaker U1' else printer),
                     'configured':configured,'state':status,'raw_status':sensor_text(sensor_value(states,selected,'status')) if connected else None,
                     'progress':progress,'remaining_seconds':remaining,'filename':file,'stage':sensor_text(sensor_value(states,selected,'stage')) if status not in ('offline','setup') else None,
                     'active_tray':sensor_text(sensor_value(states,selected,'active_tray')) if status not in ('offline','setup') else None,
                     'temps':extras,'layers':layers,'ams':slots,
                     'power':readings.get(printer),'switch_state':switch_targets.get(printer,(None,None))[1]})
    return {'connected':connected,'error':error,'printers':rows,'bindings':bindings,'power_summary':power_summary,
            'candidates':candidates,'auto_assigned':assigned,
            'updated':int(time.time()) if connected else None}

def theme_sun_state():
    """Expose only day/night; never expose HA credentials or other entities."""
    try:
        states=homeassistant_states()
        sun=states.get('sun.sun')
        value=sun.get('state') if isinstance(sun,dict) else None
        if value=='above_horizon':
            return {'theme':'light','source':'sun.sun'}
        if value=='below_horizon':
            return {'theme':'dark','source':'sun.sun'}
    except RuntimeError:
        pass
    return {'theme':None,'source':'system'}


A1_SHELLY_ENERGY = 'sensor.shellyplugsg3_48f6eeb64e1c_energie'
A1_SHELLY_SWITCH = 'switch.shellyplugsg3_48f6eeb64e1c'


def ensure_a1_energy_binding(db, states):
    """Add only the verified A1 energy entity, preserving existing manual mappings."""
    if A1_SHELLY_ENERGY in states and farm_stats.energy_value(states[A1_SHELLY_ENERGY]) is not None:
        db.execute('INSERT OR IGNORE INTO pp_farm_energy_config(printer,entity) VALUES(?,?)',
                   ('A1', A1_SHELLY_ENERGY))


def migrate_h2d_no2():
    """Transfer the former H2D socket once, without moving historical data."""
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        if cfg(db,'h2d_no2_migrated')=='1':
            return
        settings=power_monitor.config(db,cfg)
        bindings=dict(settings['bindings'])
        registry=settings.get('registry')
        old_binding=bindings.get('H2D') or ''
        if isinstance(registry,list):
            old=next((x for x in registry if x.get('name')=='H2D'),None)
            new=next((x for x in registry if x.get('name')=='H2D No2'),None)
            if new is None:
                new={'id':'h2d-no2','name':'H2D No2','kind':'printer','enabled':True,
                     'power_entity':'','energy_entity':'','switch_entity':''}
                if old:
                    for field in ('power_entity','energy_entity','switch_entity'):
                        new[field]=old.get(field) or ''
                        old[field]=''
                new['power_entity']=old_binding or new['power_entity']
                registry.append(new)
                bindings['H2D No2']=new['power_entity']
                bindings['H2D']=''
                put_cfg(db,tablet_monitor.REGISTRY_KEY,json.dumps({'items':registry},ensure_ascii=False))
        elif 'H2D No2' not in bindings:
            bindings['H2D No2']=old_binding
            bindings['H2D']=''
        persisted={k:settings[k] for k in ('warning_w','critical_w','ntfy_topic')}
        persisted['bindings']=bindings
        put_cfg(db,power_monitor.CONF_KEY,json.dumps(persisted,ensure_ascii=False))
        old=db.execute("SELECT entity FROM pp_farm_energy_config WHERE printer='H2D'").fetchone()
        new=db.execute("SELECT entity FROM pp_farm_energy_config WHERE printer='H2D No2'").fetchone()
        if old and not new:
            db.execute("DELETE FROM pp_farm_energy_config WHERE printer='H2D'")
            db.execute("INSERT INTO pp_farm_energy_config(printer,entity) VALUES('H2D No2',?)",(old['entity'],))
            db.execute("DELETE FROM pp_farm_energy_last WHERE printer IN ('H2D','H2D No2')")
        put_cfg(db,'h2d_no2_migrated','1')


def migrate_h2d_no1():
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        if cfg(db,'h2d_no1_name_01425')!='1':
            tablet_monitor.rename_h2d_no1(db,cfg,put_cfg)
            put_cfg(db,'h2d_no1_name_01425','1')


def provision_h2d_no1(states):
    with connect() as db:
        if cfg(db,'h2d_no1_meter_01425')=='1':
            return
        db.execute('BEGIN IMMEDIATE')
        tablet_monitor.provision_h2d_no1(db,cfg,put_cfg,states)


def energy_settings():
    try: states=homeassistant_states()
    except RuntimeError: states={}
    with connect() as db:
        ensure_a1_energy_binding(db,states)
        bindings={r['printer']:r['entity'] for r in db.execute('SELECT * FROM pp_farm_energy_config')}
        tariff=cfg(db,'farm_energy_tariff')
    sensors=[{'id':key,'name':str((state.get('attributes') or {}).get('friendly_name') or key)}
             for key,state in states.items() if key.startswith('sensor.') and farm_stats.energy_value(state) is not None]
    return {'printers':list(farm_stats.PRODUCTION_PRINTERS),'bindings':bindings,'tariff':tariff,'sensors':sorted(sensors,key=lambda x:x['name'])}


def save_energy_settings(data):
    bindings=data.get('bindings')
    raw=data.get('tariff','')
    if not isinstance(bindings,dict) or set(bindings)-set(farm_stats.PRODUCTION_PRINTERS):
        raise ValueError('Ungültige Druckerzuordnung.')
    try: tariff=float(raw) if raw!='' else None
    except (TypeError,ValueError): raise ValueError('Ungültiger Strompreis.')
    if tariff is not None and (not math.isfinite(tariff) or not 0<=tariff<=10):
        raise ValueError('Strompreis muss zwischen 0 und 10 €/kWh liegen.')
    states=homeassistant_states()
    selected=[entity for entity in bindings.values() if entity]
    if any(not isinstance(entity,str) or not entity.startswith('sensor.') or farm_stats.energy_value(states.get(entity)) is None for entity in selected):
        raise ValueError('Bitte einen verfügbaren kumulativen Energiesensor (kWh/Wh) wählen.')
    if len(set(selected))!=len(selected): raise ValueError('Ein Energiesensor darf nur einem Drucker zugeordnet werden.')
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        for printer in farm_stats.PRODUCTION_PRINTERS:
            entity=bindings.get(printer,'')
            old=db.execute('SELECT entity FROM pp_farm_energy_config WHERE printer=?',(printer,)).fetchone()
            if old and old['entity']!=entity:
                db.execute('DELETE FROM pp_farm_energy_last WHERE printer=?',(printer,))
            if entity:
                db.execute('INSERT INTO pp_farm_energy_config VALUES(?,?) ON CONFLICT(printer) DO UPDATE SET entity=excluded.entity',(printer,entity))
            else:
                db.execute('DELETE FROM pp_farm_energy_config WHERE printer=?',(printer,))
        put_cfg(db,'farm_energy_tariff','' if tariff is None else str(tariff))
    return energy_settings()


def version_history():
    """Read only the packaged, public changelog; return compact release notes."""
    entries=[]
    try:
        lines=(ROOT/'CHANGELOG.md').read_text(encoding='utf-8').splitlines()
    except OSError:
        lines=[]
    for line in lines:
        heading=re.fullmatch(r'#{1,2}\s+v?(\d+\.\d+\.\d+)\s*(?:[·–-]\s*|(?=\())(.+)',line.strip())
        if heading:
            if len(entries)>=16:
                break
            entries.append({'version':heading.group(1),'title':heading.group(2)[:160],'changes':[]})
        elif line.startswith('- ') and entries and len(entries[-1]['changes'])<5:
            entries[-1]['changes'].append(line[2:][:320].replace('`',''))
    return {'version':APP_VERSION,'releases':entries}



def read_chunked_http_body(stream,output,limit):
    """Decode a bounded HTTP/1.1 chunked body from Supervisor ingress_stream.

    The Supervisor removes Content-Length and forwards an async request stream;
    aiohttp can then use Transfer-Encoding: chunked. BaseHTTPRequestHandler
    does not decode that framing automatically.
    """
    total=0
    while True:
        header=stream.readline(96)
        if not header.endswith(b'\r\n'):
            raise ValueError('Unvollständiger HTTP-Dateiteil.')
        size_hex=header[:-2].split(b';',1)[0]
        if not 1<=len(size_hex)<=16 or not re.fullmatch(rb'[0-9a-fA-F]+',size_hex):
            raise ValueError('Ungültiger HTTP-Übertragungsblock.')
        block_size=int(size_hex,16)
        if not block_size:
            for _ in range(16):
                trailer=stream.readline(4096)
                if trailer==b'\r\n':
                    return total
                if not trailer.endswith(b'\r\n'):
                    raise ValueError('Unvollständiger HTTP-Abschluss.')
            raise ValueError('Zu viele HTTP-Abschlusszeilen.')
        if total+block_size>limit:
            raise ValueError('Upload überschreitet die maximale Übertragungsgröße.')
        remaining=block_size
        while remaining:
            part=stream.read(min(65536,remaining))
            if not part:
                raise ValueError('Datenübertragung wurde unterbrochen.')
            output.write(part)
            remaining-=len(part)
            total+=len(part)
        if stream.read(2)!=b'\r\n':
            raise ValueError('Ungültiger Abschluss eines HTTP-Dateiteils.')


def max_ingress_post_body(path):
    if path=='/api/master-upload':
        return MAX_MASTER_SIZE
    if path=='/api/master-upload-chunk':
        return MASTER_CHUNK_SIZE
    if path in ('/api/filament-import-file','/api/filament-invoice-pdf'):
        return 12*1024*1024
    if path=='/api/filament-import-text':
        return 128000
    return 60000


class Handler(BaseHTTPRequestHandler):
    server_version='PrintPulseLager/0.1'

    def log_message(self,*args):
        pass  # Never log OAuth codes, paths, credentials or buyer data.

    def allowed(self):
        return self.client_address[0]==INGRESS_PEER

    def send(self,code,content,mime='application/json; charset=utf-8'):
        body=json.dumps(content,ensure_ascii=False).encode() if isinstance(content,(dict,list)) else content
        self.send_response(code)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        # The existing HA card renders its own shadow DOM styles. Allow inline
        # styles only in the dedicated card frame; keep all other pages strict.
        farm_frame = urllib.parse.urlsplit(self.path).path == '/printer-farm-frame.html' and mime.startswith('text/html')
        style_policy = "'self' 'unsafe-inline'" if farm_frame else "'self'"
        self.send_header('Content-Security-Policy',f"default-src 'self'; script-src 'self'; style-src {style_policy}; img-src 'self' data: https://*.etsystatic.com; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'")
        self.end_headers()
        self.wfile.write(body)

    respond=send

    def do_GET(self):
        if not self.allowed(): return self.send(403,{'error':'Zugriff nur über Home Assistant.'})
        path=urllib.parse.urlsplit(self.path).path
        if path=='/api/model-library':
            with connect() as db:
                return self.send(200,bambu_history.model_library(db))
        if path=='/api/production-manager':
            try:
                with connect() as db:
                    result=bambu_history.production_overview(db,bool(cfg(db,'bambu_history_token')))
                return self.send(200,result)
            except Exception:
                log.exception('Produktionsstand konnte nicht gelesen werden')
                return self.send(503,{'error':'Gemeinsamer Produktionsstand derzeit nicht lesbar. Bitte erneut aktualisieren oder Add-on-Protokoll prüfen.'})
        if path=='/api/production-cloud-links':
            with connect() as db:
                return self.send(200,{'links':production_cloud_links(db),'profiles':production_cloud_profiles(db)})
        if path=='/api/status':
            try:
                return self.send(200,overview())
            except Exception:
                log.exception('Bestell- und Produktübersicht: Abruf fehlgeschlagen')
                return self.send(503,{'error':'Bestell- und Produktdaten momentan nicht lesbar. Bitte das Add-on-Protokoll prüfen.'})
        if path=='/api/master-share-inbox':
            try:return self.send(200,master_share_imports())
            except (OSError,ValueError) as exc:return self.send(400,{'error':str(exc)[:200]})
        if path=='/api/master-upload-state':
            if self.headers.get('Sec-Fetch-Site') not in (None,'same-origin','none'):
                return self.send(403,{'error':'Ungültiger Ursprung.'})
            query=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            try:return self.send(200,master_upload_state((query.get('id') or [''])[0]))
            except ValueError as exc:return self.send(400,{'error':str(exc)})
        if path=='/api/import-candidates': return self.send(200,import_overview())
        if path=='/api/local-orders':
            try:
                query=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                param=lambda key,default:(query.get(key) or [default])[0]
                limit=int(param('limit','50'))
                offset=int(param('offset','0'))
                if not 1<=limit<=100 or not 0<=offset<=100000:
                    raise ValueError('Ungültige Seitengröße oder Position.')
                with connect() as db:
                    result=local_orders.history_page(db,limit=limit,offset=offset,
                      search=param('search',''),stage=param('stage','all'))
                return self.send(200,result)
            except (ValueError,TypeError) as exc:
                return self.send(400,{'error':str(exc)[:200]})
        if path=='/api/local-order-pdf':
            params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            order_id=(params.get('id') or [''])[0]
            kind=(params.get('kind') or ['customer'])[0]
            if not re.fullmatch(r'LOK-[A-Z0-9-]{7,50}',order_id):
                return self.send(400,{'error':'Ungültige lokale Bestellnummer.'})
            if kind not in ('internal','customer'):
                return self.send(400,{'error':'Unbekannte PDF-Vorlage.'})
            try:
                with connect() as db:
                    db.execute('BEGIN')
                    snapshot=local_order_pdf.customer_snapshot(
                        db,order_id,include_internal=(kind=='internal'))
                document=local_order_pdf.render_pdf(snapshot,kind=kind)
                if len(document)>10*1024*1024:
                    return self.send(413,{'error':'PDF zu groß. Bitte weniger Positionen auswählen.'})
                filename=local_order_pdf.safe_filename(snapshot['customer'],kind=kind)
                self.send_response(200)
                self.send_header('Content-Type','application/pdf')
                self.send_header('Content-Length',str(len(document)))
                self.send_header('Content-Disposition',"attachment; filename*=UTF-8''"+urllib.parse.quote(filename))
                self.send_header('Cache-Control','private, no-store')
                self.send_header('X-Content-Type-Options','nosniff')
                self.send_header('Referrer-Policy','no-referrer')
                self.end_headers()
                self.wfile.write(document)
                return
            except (ValueError,json.JSONDecodeError):
                return self.send(404,{'error':'Offener Kundenauftrag nicht verfügbar. Bitte Liste neu laden.'})
            except (sqlite3.Error,ImportError,OSError):
                log.exception('Lokales Kunden-PDF nicht verfügbar')
                return self.send(503,{'error':'Kunden-PDF derzeit nicht verfügbar. Bitte App-Protokoll prüfen.'})
            except Exception:
                log.exception('Kunden-PDF konnte nicht erstellt werden')
                return self.send(500,{'error':'Kunden-PDF konnte nicht erstellt werden.'})
        if path=='/api/audit':
            params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            try:
                limit=int((params.get('limit') or ['80'])[0])
                if not 1<=limit<=150:raise ValueError('Ungültige Anzahl.')
                with connect() as db:
                    result=safety.report(db,limit)
                return self.send(200,{'events':result})
            except (ValueError,sqlite3.Error):
                return self.send(400,{'error':'Buchungsprotokoll konnte nicht geladen werden.'})
        if path=='/api/backup':
            try:
                with tempfile.TemporaryDirectory(prefix='pp-backup-') as scratch:
                    archive=Path(scratch)/'sicherung.zip'
                    safety.build_backup(DB_PATH,MASTER_ROOT,archive)
                    timestamp=dt.datetime.now(dt.timezone.utc).strftime('%Y%m%d-%H%M')
                    self.connection.settimeout(180)
                    self.send_response(200)
                    self.send_header('Content-Type','application/zip')
                    self.send_header('Content-Length',str(archive.stat().st_size))
                    self.send_header('Content-Disposition',
                        'attachment; filename="Print-Pulse-Sicherung-'+timestamp+'.zip"')
                    self.send_header('Cache-Control','no-store')
                    self.send_header('X-Content-Type-Options','nosniff')
                    self.send_header('Referrer-Policy','no-referrer')
                    self.end_headers()
                    with archive.open('rb') as stream:
                        while block:=stream.read(1024*1024):
                            self.wfile.write(block)
                return
            except (OSError,ValueError,sqlite3.Error,zipfile.BadZipFile) as exc:
                log.warning('Verifizierte Sicherung nicht verfügbar: %s',type(exc).__name__)
                return self.send(503,{'error':'Sicherung konnte nicht vollständig verifiziert werden. Bitte App-Protokoll und 3MF-Dateien prüfen.'})
            except Exception:
                log.exception('Fehler bei der verifizierten Sicherung')
                return self.send(500,{'error':'Sicherung fehlgeschlagen. Es wurden keine Lagerdaten verändert.'})
        if path=='/api/theme': return self.send(200,theme_sun_state())
        if path=='/api/versions': return self.send(200,version_history())
        if path=='/api/filaments': return self.send(200,filament_overview())
        if path=='/api/filament-gmail-status':return self.send(200,material_gmail_status())
        if path=='/api/filament-detail':
            args=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            fid=(args.get('id') or [''])[0];period=(args.get('period') or ['all'])[0]
            if not re.fullmatch(r'[1-9][0-9]{0,8}',fid) or period not in ('7','30','90','all'):return self.send(400,{'error':'Ungültige Filamentstatistik.'})
            try:return self.send(200,filament_detail(int(fid),period))
            except ValueError as exc:return self.send(404,{'error':str(exc)})
        if path=='/api/filament-label-qr':
            args=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            fid=(args.get('id') or [''])[0]
            if not re.fullmatch(r'[1-9][0-9]{0,8}',fid): return self.send(400,{'error':'Ungültige Kennung.'})
            from reportlab.graphics.barcode.qrencoder import QRCode, QRErrorCorrectLevel
            qr=QRCode(2,QRErrorCorrectLevel.M); qr.addData('PP-FILAMENT:'+fid); qr.make()
            return self.send(200,{'matrix':qr.modules})
        if path=='/api/bambu-history':
            args=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            days=(args.get('days') or ['7'])[0]
            if days not in ('1','7','30','90'):return self.send(400,{'error':'Ungültiger Zeitraum.'})
            with connect() as db:
                return self.send(200,bambu_history.summary(db,int(days),bool(cfg(db,'bambu_history_token'))))
        if path=='/api/bambu-jobs':
            args=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            try:offset=int((args.get('offset') or ['0'])[0])
            except ValueError:return self.send(400,{'error':'Ungültige Seite.'})
            query=(args.get('q') or [''])[0].strip()
            if not 0<=offset<=100000 or len(query)>120:return self.send(400,{'error':'Ungültige Suche.'})
            with connect() as db:return self.send(200,bambu_history.jobs_page(db,offset,query))
        if path=='/api/filament-forecast':
            args=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            try:days=int((args.get('days') or ['14'])[0]);lead=int((args.get('lead') or ['5'])[0])
            except ValueError:return self.send(400,{'error':'Ungültiger Zeitraum.'})
            if days not in (7,14,30) or lead not in (3,5,7):return self.send(400,{'error':'Ungültiger Zeitraum.'})
            with connect() as db:return self.send(200,filament_planner.quick_forecast(db,days,lead))
        if path=='/api/filament-stats':
            query=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            period=(query.get('period') or ['month'])[0]
            if period not in ('today','7d','30d','week','month','year','all'):
                return self.send(400,{'error':'Ungültiger Statistikzeitraum.'})
            with connect() as db:
                return self.send(200,bambu_history.dashboard(db,period,bool(cfg(db,'bambu_history_token')),filament_stats))
        if path=='/api/revenue-cockpit':
            return self.send(200,revenue_cockpit())
        if path=='/api/sales-statistics':
            query=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            period=(query.get('period') or ['month'])[0]
            if period not in ('today','7d','30d','week','month','year','all'):
                return self.send(400,{'error':'Ungültiger Statistikzeitraum.'})
            with connect() as db:
                return self.send(200,sales_statistics(db,period))
        if path=='/api/filament-orders':
            with connect() as db: return self.send(200,filament_purchases.overview(db))
        if path=='/api/filament-plan':
            args=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            spools=integer(int((args.get('spools') or ['14'])[0]),1,100)
            days=integer(int((args.get('days') or ['60'])[0]),7,180)
            with connect() as db:
                result=filament_planner.plan(db,spools,days)
                result['cart_snapshot']={str(r['id']):r['cart_qty'] for r in db.execute('SELECT id,cart_qty FROM filament_spools')}
            result['history_status']=filament_history_status()
            return self.send(200,result)
        if path=='/api/economics':
            with connect() as db:
                return self.send(200,economics.read(db))
        if path=='/api/printers':
            params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            return self.send(200,printer_dashboard(force=params.get('refresh')==['1']))
        if path=='/api/farm-stats':
            params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            try:
                days=int((params.get('days') or ['7'])[0])
                period=(params.get('period') or [''])[0]
                since=None
                if period:
                    if period not in ('week','month','year','all'): raise ValueError('Ungültiger Zeitraum.')
                    start=filament_stats._period_start(period,dt.datetime.now(ZoneInfo('Europe/Berlin')))
                    since=int(start.timestamp()) if start else 0
                with connect() as db:
                    result=farm_stats.summary(db,days,since=since)
                    measured=farm_stats.energy_summary(db,since if since is not None else result['start'])
                    tariff=cfg(db,'farm_energy_tariff')
                    for printer in result['printers']:
                        reading=measured.get(printer['printer'])
                        printer['energy_kwh']=reading['kwh'] if reading else None
                        printer['energy_cost']=round(reading['kwh']*float(tariff),2) if reading and tariff else None
                    return self.send(200,result)
            except (ValueError,sqlite3.Error):
                return self.send(400,{'error':'Druckfarm-Auswertung konnte nicht geladen werden.'})
        if path=='/api/farm-energy-settings': return self.send(200,energy_settings())
        if path=='/api/room-climate':
            try:
                return self.send(200,climate_snapshot(homeassistant_states()))
            except RuntimeError as exc:
                return self.send(503,{'error':str(exc)[:160]})
        if path=='/api/room-climate-history':
            params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            try:
                key=(params.get('sensor') or ['aqi'])[0]
                days=int((params.get('days') or ['1'])[0])
                return self.send(200,climate_history(key,days,homeassistant_states()))
            except (ValueError,LookupError) as exc:
                return self.send(400,{'error':str(exc)[:160]})
            except RuntimeError as exc:
                return self.send(503,{'error':str(exc)[:160]})
        if path=='/api/power-monitor':
            try:
                with connect() as db:
                    settings=power_monitor.config(db,cfg)
                return self.send(200,power_monitor.snapshot(homeassistant_states(),settings))
            except RuntimeError as exc:
                return self.send(503,{'error':str(exc)[:160]})
        if path=='/api/tablet-history-export':
            try:
                params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                period=(params.get('period') or ['day'])[0]
                if period not in tablet_history.PERIODS:
                    return self.send(400,{'error':'Ungültiger Exportzeitraum.'})
                with connect() as db:
                    document=tablet_history.export_csv(db,period)
                stamp=dt.datetime.now(ZoneInfo('Europe/Berlin')).strftime('%Y%m%d-%H%M')
                label=tablet_history.PERIODS[period][2]
                filename='Print-Pulse-Stromhistorie-'+label+'-'+stamp+'.csv'
                self.send_response(200)
                self.send_header('Content-Type','text/csv; charset=utf-8')
                self.send_header('Content-Disposition','attachment; filename="'+filename+'"')
                self.send_header('Content-Length',str(len(document)))
                self.send_header('Cache-Control','private, no-store')
                self.send_header('X-Content-Type-Options','nosniff')
                self.send_header('Referrer-Policy','no-referrer')
                self.end_headers()
                self.wfile.write(document)
                return
            except LookupError:
                return self.send(409,{'error':'Für diesen Zeitraum liegen noch keine Messdaten vor.'})
            except sqlite3.Error:
                log.exception('Tablet-CSV-Export konnte nicht gelesen werden')
                return self.send(503,{'error':'CSV-Export derzeit nicht verfügbar.'})
        if path=='/api/tablet-monitor':
            try:
                params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                minutes=int((params.get('minutes') or ['60'])[0])
                states=homeassistant_states()
                with connect() as db:
                    settings=power_monitor.config(db,cfg)
                    result=tablet_print_phases(
                        tablet_monitor.enrich_currents(
                            power_monitor.snapshot(states,settings),states),states)
                    result['history']=tablet_monitor.history(db,minutes)
                    result['connection_events']=tablet_monitor.connection_events(db)
                    result['total_peak']=tablet_monitor.total_peak(db)
                    result['total_amps_peak']=tablet_monitor.total_amps_peak(db)
                    result['average_amps_24h']=tablet_monitor.average_amps_24h(db)
                    result['peak_reset_history']=tablet_monitor.peak_reset_history(db)
                    peaks=tablet_monitor.device_peaks(db)
                    result['print_energy_summary']=farm_stats.print_energy_summary(db)
                    result['energy_tariffs']=farm_stats.job_tariffs(db,cfg)
                    result['active_energy_tariff']=farm_stats.rate_at(result['energy_tariffs'],int(time.time()))
                    consumption_overview=tablet_history.overview_statistics(db,result['devices'],result['energy_tariffs'])
                    result['consumption_statistics']=consumption_overview['periods']
                    result['consumption_groups']=consumption_overview['groups']
                    tablet_printer_detail.ensure(db)
                    for entry in result['devices']:
                        entry.update(consumption_overview['devices'].get(entry['name'],{}))
                        key=entry.get('history_key') or entry.get('entity')
                        peak=peaks.get(key,{})
                        for metric,at in (('watts',peak.get('watts_at')),('amps',peak.get('at'))):
                            entry['max_'+metric+'_context']=tablet_printer_detail.peak_context(db,key,metric,at) if key and at else None
                        entry['max_watts_at']=peak.get('watts_at')
                        entry['shelly_health']=tablet_monitor.shelly_health(db,entry,states)
                        entry['shelly_temperature']=entry['shelly_health']['temperature']
                        entry['live_load']=tablet_printer_detail.live_load_indicators(db,entry)
                        if entry.get('kind')=='printer' and entry.get('history_key'):
                            entry['last_print_energy']=farm_stats.last_print_energy(db,entry['history_key'])
                records=tablet_monitor.devices(states,settings)
                by_name={d['name']:d for d in records if d.get('enabled',True)}
                for entry in result['devices']:
                    device=by_name.get(entry['name'],{})
                    energy=states.get(device.get('energy_entity',''))
                    entry['energy_kwh']=tablet_monitor.energy_kwh(energy)
                    peak=peaks.get(entry.get('history_key') or entry.get('entity') or '',{})
                    entry['max_watts']=peak.get('max_watts')
                    entry['max_amps']=peak.get('max_amps')
                    entry['max_amps_at']=peak.get('at')
                    entry['max_amps_source']=peak.get('source')
                    # Keep switch status resolved from the same HA snapshot.
                result['updated']=int(time.time())
                return self.send(200,result)
            except (ValueError, TypeError):
                return self.send(400,{'error':'Ungültiger Zeitraum.'})
            except sqlite3.Error:
                log.exception('Stromübersicht: Datenbankabfrage fehlgeschlagen')
                return self.send(503,{'error':'Stromübersicht vorübergehend nicht verfügbar.'})
            except RuntimeError as exc:
                return self.send(503,{'error':str(exc)[:160]})
        if path=='/api/tablet-printer-detail':
            try:
                params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                entity=(params.get('entity') or [''])[0]
                period=(params.get('period') or ['24h'])[0]
                if (len(entity)>170 or period not in tablet_printer_detail.PERIODS):
                    return self.send(400,{'error':'Ungültiger Drucker oder Zeitraum.'})
                states=homeassistant_states()
                with connect() as db:
                    settings=power_monitor.config(db,cfg)
                    listed=power_monitor.snapshot(states,settings)['devices']
                    allowed={x['entity']:x for x in listed if x.get('entity')}
                    if entity not in allowed:
                        return self.send(404,{'error':'Gerät nicht zugeordnet.'})
                    device=allowed[entity]
                    key=device.get('history_key') or entity
                    name=device['name']
                    data=tablet_printer_detail.detail(db,key,period)
                    if device.get('kind')=='other':
                        data.update(tablet_history.consumer_detail(db,key,period))
                        data['load_stats']=tablet_history.consumer_load_stats(db,key,name)
                        for event in data.get('peaks',[]):
                            context=tablet_printer_detail.peak_context(db,key,event['kind'],event['at'])
                            event['phase']=(context or {}).get('label','Messwert')
                        data['energy_total']=tablet_monitor.energy_kwh(states.get(device.get('energy_entity','')))
                        # The explicitly configured current sensor identifies the exact plug.
                        matched=tablet_monitor.SHELLY_ID.search(device.get('configured_current_entity') or entity)
                        data['electrical']={}
                        if matched:
                            prefix='sensor.shellyplugsg3_'+matched.group(1)+'_'
                            for field,suffix,unit,cls in (('voltage','spannung','V','voltage'),
                                                         ('frequency','frequenz','Hz','frequency')):
                                state=states.get(prefix+suffix,{})
                                attr=state.get('attributes') or {}
                                if attr.get('device_class')==cls and attr.get('unit_of_measurement')==unit:
                                    try:
                                        value=float(state.get('state'))
                                        if 0<=value<10000:data['electrical'][field]=value
                                    except (ValueError,TypeError):pass
                        data['faults']=[x for x in power_monitor.fault_status(states,settings) if x['device']==name]
                    tariffs=farm_stats.job_tariffs(db,cfg)
                    consumption=tablet_history.overview_statistics(db,[device],tariffs,include_year=True)
                    data['energies']=consumption['devices'][name]['energies']
                    data['active_energy_tariff']=farm_stats.rate_at(tariffs,int(time.time()))
                    records=tablet_monitor.devices(states,settings)
                    meter=next((x for x in records if x.get('name')==name and x.get('enabled',True)),{})
                    data['energy_total']=tablet_monitor.energy_kwh(states.get(meter.get('energy_entity','')))
                    data['shelly_health']=tablet_monitor.shelly_health(db,device,states,period)
                    data['card_peaks']=tablet_monitor.shared_peak_cards(db,key)
                    for metric,card in data['card_peaks'].items():
                        card['context']=tablet_printer_detail.peak_context(db,key,metric,card['at'])
                    data['name']=name
                    data['kind']=device.get('kind','printer')
                    if data['kind']=='printer':data['last_print_energy']=farm_stats.last_print_energy(db,key)
                return self.send(200,data)
            except ValueError:
                return self.send(400,{'error':'Ungültige Detailanfrage.'})
            except RuntimeError as exc:
                return self.send(503,{'error':str(exc)[:160]})
        if path=='/api/tablet-devices':
            try:
                states=homeassistant_states()
                with connect() as db:
                    settings=power_monitor.config(db,cfg)
                    return self.send(200,tablet_monitor.read_settings(states,settings))
            except RuntimeError as exc:
                return self.send(503,{'error':str(exc)[:160]})
        if path=='/api/power-monitor-settings':
            try:
                states=homeassistant_states()
                with connect() as db:
                    return self.send(200,power_monitor.read_settings(db,cfg,states))
            except RuntimeError as exc:
                return self.send(503,{'error':str(exc)[:160]})
        if path=='/api/printer-entities': return self.send(200,ha_entity_choices())
        if path=='/api/print-tools':
            params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            lid=(params.get('listing_id') or [''])[0]
            if lid and (not lid.isdigit() or len(lid)>32):
                return self.send(400,{'error':'Ungültige Produkt-ID.'})
            try:
                return self.send(200,print_tools_overview(lid or None))
            except (sqlite3.Error,ValueError,TypeError,KeyError,AttributeError):
                log.exception('Druckprofile: Abruf fehlgeschlagen (keine gespeicherten Daten verändert)')
                return self.send(500,{'error':'Druckprofile momentan nicht lesbar. Die gespeicherten Druckprofile und 3MF-Dateien bleiben erhalten. Bitte das App-Protokoll prüfen.'})
        if path=='/api/master-thumbnail':
            params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            file_id=(params.get('id') or [''])[0]
            try:
                _,master_path=master_download_record(file_id)
                # Reuse only an embedded raster preview; never render arbitrary 3MF XML.
                # Limit decompression to prevent oversized images/ZIP bombs.
                with zipfile.ZipFile(master_path) as archive:
                    names=[item for item in archive.infolist()
                           if not item.is_dir() and 0<item.file_size<=2*1024*1024]
                    def rank(item):
                        name=item.filename.lower()
                        if name.endswith('metadata/plate_1.png'): return 0
                        if name.endswith('metadata/thumbnail.png'): return 1
                        if name.endswith('/thumbnail.png'): return 2
                        if name.endswith('metadata/preview.png'): return 3
                        if name.endswith('metadata/plate_1.jpg'): return 4
                        return 99
                    candidates=sorted((item for item in names if rank(item)<99),key=rank)
                    for item in candidates[:12]:
                        with archive.open(item) as source:
                            image=source.read(2*1024*1024+1)
                        if len(image)>2*1024*1024: continue
                        if image.startswith(b'\x89PNG\r\n\x1a\n'):
                            return self.send(200,image,'image/png')
                        if image.startswith(b'\xff\xd8\xff'):
                            return self.send(200,image,'image/jpeg')
                return self.send(404,{'error':'Keine eingebettete 3MF-Vorschau.'})
            except (ValueError,FileNotFoundError,KeyError,OSError,zipfile.BadZipFile,RuntimeError):
                return self.send(404,{'error':'3MF-Vorschau nicht verfügbar.'})
        if path=='/api/master-download':
            params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            file_id=(params.get('id') or [''])[0]
            launcher=(params.get('launcher') or [''])[0]=='mac'
            try:
                row,file=master_download_record(file_id)
                with file.open('rb') as stream:
                    self.send_response(200)
                    self.send_header('Content-Type','model/3mf')
                    self.send_header('Content-Length',str(row['bytes']))
                    download_name=('PP3MF-'+row['id']+'-'+row['filename']) if launcher else row['filename']
                    self.send_header('Content-Disposition',"attachment; filename*=UTF-8''"+urllib.parse.quote(download_name))
                    self.send_header('X-Content-Type-Options','nosniff')
                    self.send_header('Cache-Control','no-store')
                    self.end_headers()
                    while block:=stream.read(1024*1024): self.wfile.write(block)
                return
            except (ValueError,FileNotFoundError):
                return self.send(404,{'error':'Datei nicht verfügbar.'})
        assets={'/room-climate-ui.js':('room-climate-ui.js','application/javascript'),'/monitor':('tablet-monitor.html','text/html'),'/monitor/':('tablet-monitor.html','text/html'),'/tablet-monitor.html':('tablet-monitor.html','text/html'),'/tablet-monitor.js':('tablet-monitor.js','application/javascript'),'/homescreen-link.js':('homescreen-link.js','application/javascript'),'/tablet-monitor.css':('tablet-monitor.css','text/css'),'/tablet-devices-ui.js':('tablet-devices-ui.js','application/javascript'),'/printer-farm-frame.html':('printer-farm-frame.html','text/html'),'/printer-farm-frame.js':('printer-farm-frame.js','application/javascript'),'/':('index.html','text/html'),'/index.html':('index.html','text/html'),'/app.js':('app.js','application/javascript'),'/filament-quick-ui.js':('filament-quick-ui.js','application/javascript'),'/filament-stats-ui.js':('filament-stats-ui.js','application/javascript'),'/bambu-history-ui.js':('bambu-history-ui.js','application/javascript'),'/farm-ui.js':('farm-ui.js','application/javascript'),'/farm-ui.css':('farm-ui.css','text/css'),'/power-safety-ui.js':('power-safety-ui.js','application/javascript'),'/power-safety-ui.css':('power-safety-ui.css','text/css'),'/dashboard-order-cards.css':('dashboard-order-cards.css','text/css'),'/master-insights-ui.js':('master-insights-ui.js','application/javascript'),'/components-ui.js':('components-ui.js','application/javascript'),'/catalog-3mf-info.js':('catalog-3mf-info.js','application/javascript'),'/priority-ui.js':('priority-ui.js','application/javascript'),'/test-management.js':('test-management.js','application/javascript'),'/production-pool-ui.js':('production-pool-ui.js','application/javascript'),'/production-pool.css':('production-pool.css','text/css'),'/economics-ui.js':('economics-ui.js','application/javascript'),'/import-ui.js':('import-ui.js','application/javascript'),'/local-orders-ui.js':('local-orders-ui.js','application/javascript'),'/dialog-behavior.js':('dialog-behavior.js','application/javascript'),'/order-zoom-ui.js':('order-zoom-ui.js','application/javascript'),'/stock-orders-ui.js':('stock-orders-ui.js','application/javascript'),'/filament-planner-ui.js':('filament-planner-ui.js','application/javascript'),'/filament-purchases-ui.js':('filament-purchases-ui.js','application/javascript'),'/filament-purchases.css':('filament-purchases.css','text/css'),'/filament-planner.css':('filament-planner.css','text/css'),'/style.css':('style.css','text/css'),'/brand.svg':('brand.svg','image/svg+xml'),'/install-slicer-helper-mac.command':('install-slicer-helper-mac.command','application/octet-stream')}
        if path=='/zxing-local.js':
            lib=ROOT/'web'/'zxing-local.js'
            return self.send(200,lib.read_bytes(),'application/javascript; charset=utf-8') if lib.is_file() else self.send(404,{'error':'Scannerbibliothek nicht installiert.'})
        if path in assets:
            name,mime=assets[path]
            return self.send(200,(ROOT/'web'/name).read_bytes(),mime+'; charset=utf-8')
        return self.send(404,{'error':'Nicht gefunden.'})

    def do_POST(self):
        if not self.allowed(): return self.send(403,{'error':'Zugriff nur über Home Assistant.'})
        transfer=self.headers.get('Transfer-Encoding','').strip().lower()
        if transfer and transfer!='chunked':
            return self.send(415,{'error':'Nicht unterstützter HTTP-Übertragungsmodus.'})
        if not transfer:
            return self._handle_POST()
        # Supervisor ingress_stream forwards a chunked HTTP/1.1 request body.
        # Decode with a strict per-endpoint cap and spool to disk when needed.
        # Keep the existing POST handlers unchanged, including JSON mutations.
        try:
            self.connection.settimeout(60)
            with tempfile.SpooledTemporaryFile(max_size=1024*1024,mode='w+b') as decoded:
                length=read_chunked_http_body(
                    self.rfile,decoded,max_ingress_post_body(
                        urllib.parse.urlsplit(self.path).path))
                decoded.seek(0)
                source=self.rfile
                self.rfile=decoded
                self.headers['Content-Length']=str(length)
                del self.headers['Transfer-Encoding']
                try:
                    return self._handle_POST()
                finally:
                    self.rfile=source
        except (ValueError,TimeoutError,OSError) as error:
            self.close_connection=True
            return self.send(413 if 'überschreitet' in str(error) else 400,
                             {'error':str(error)[:200]})

    def _handle_POST(self):
        if not self.allowed(): return self.send(403,{'error':'Zugriff nur über Home Assistant.'})
        if urllib.parse.urlsplit(self.path).path=='/api/master-upload-chunk':
            if self.headers.get('Sec-Fetch-Site') not in (None,'same-origin','none'):
                return self.send(403,{'error':'Ungültiger Ursprung.'})
            if self.headers.get('Content-Type')!='application/octet-stream' or self.headers.get('X-PP-Upload')!='1':
                return self.send(415,{'error':'3MF-Teilstück erwartet.'})
            try:
                length=int(self.headers.get('Content-Length','0'))
                if not 1<=length<=MASTER_CHUNK_SIZE:
                    return self.send(413,{'error':'Teil darf maximal 2 MB groß sein.'})
                offset=int(self.headers.get('X-PP-Offset','-1'))
                self.connection.settimeout(60)
                body=self.rfile.read(length)
                if len(body)!=length: raise ValueError('Teilstück nicht vollständig empfangen.')
                return self.send(200,write_master_chunk(self.headers.get('X-PP-Upload-ID'),offset,body))
            except (ValueError,OSError) as exc:
                return self.send(400,{'error':str(exc)[:200]})
            except Exception:
                log.exception('Fehler bei 3MF-Teilstück')
                return self.send(500,{'error':'Dateiteil konnte nicht gespeichert werden.'})
        if urllib.parse.urlsplit(self.path).path=='/api/master-upload':
            if self.headers.get('Sec-Fetch-Site') not in (None,'same-origin','none'):
                return self.send(403,{'error':'Ungültiger Ursprung.'})
            if self.headers.get('Content-Type')!='application/octet-stream' or self.headers.get('X-PP-Upload')!='1':
                return self.send(415,{'error':'3MF-Upload erwartet.'})
            try:
                length=int(self.headers.get('Content-Length','0'))
                if not 4<=length<=MAX_MASTER_SIZE:
                    return self.send(413,{'error':'Maximal 100 MB pro 3MF-Datei.'})
                params=urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query,keep_blank_values=True)
                # New clients send ASCII-safe metadata headers. Avoid query strings
                # for binary uploads through Home Assistant's ingress proxy.
                if self.headers.get('X-PP-Filename-B64') is not None:
                    meta={
                        'listing_id':self.headers.get('X-PP-Listing',''),
                        'variant_id':self.headers.get('X-PP-Variant',''),
                        'printer':self.headers.get('X-PP-Printer',''),
                    }
                    meta['filename']=decode_master_upload_name({
                        'filename_b64':[self.headers.get('X-PP-Filename-B64','')]})
                else:
                    meta={key:(params.get(key) or [''])[0] for key in ('listing_id','variant_id','printer')}
                    meta['filename']=decode_master_upload_name(params)
                self.connection.settimeout(120)
                return self.send(200,store_master_file(meta,self.rfile,length))
            except (ValueError,OSError) as exc:
                return self.send(400,{'error':str(exc)[:200]})
            except Exception:
                log.exception('Fehler beim lokalen 3MF-Upload')
                return self.send(500,{'error':'Upload fehlgeschlagen.'})

        if urllib.parse.urlsplit(self.path).path=='/api/filament-invoice-pdf':
            if self.headers.get('Sec-Fetch-Site') not in (None,'same-origin','none'):
                return self.send(403,{'error':'Ungültiger Ursprung.'})
            if self.headers.get('Content-Type','').split(';')[0]!='application/pdf':
                return self.send(415,{'error':'PDF erforderlich.'})
            try:
                import subprocess
                length=int(self.headers.get('Content-Length','0'))
                if not 1<=length<=12*1024*1024:raise ValueError('PDF darf maximal 12 MB groß sein.')
                self.connection.settimeout(30)
                source=self.rfile.read(length)
                if len(source)!=length or not source.startswith(b'%PDF-'):raise ValueError('Keine gültige PDF-Datei.')
                proc=subprocess.run(['pdftotext','-f','1','-l','30','-layout','-enc','UTF-8','-','-'],input=source,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=15,check=False)
                if proc.returncode:raise ValueError('PDF konnte nicht gelesen werden.')
                text=proc.stdout[:200000].decode('utf-8','replace').strip()
                if not text:raise ValueError('PDF enthält keinen lesbaren Text. Bitte die Position manuell bestätigen.')
                return self.send(200,{'text':text})
            except (ValueError,OSError,TimeoutError,subprocess.TimeoutExpired):
                return self.send(400,{'error':'PDF nicht lesbar oder zu groß. Bitte die bestätigten Positionsdaten eingeben.'})

        # Retired receipt OCR import. Historical purchases and quick booking remain intact.
        if urllib.parse.urlsplit(self.path).path=='/api/filament-import-file':
            self.close_connection=True
            return self.send(410,{'error':'Der alte Foto- und PDF-Import ist außer Betrieb. Bitte Rollen direkt erfassen.'})

        if self.headers.get('Content-Type','').split(';')[0]!='application/json':
            return self.send(415,{'error':'JSON erforderlich.'})
        if self.headers.get('Sec-Fetch-Site') not in (None,'same-origin','none'):
            return self.send(403,{'error':'Ungültiger Ursprung.'})
        try:
            length=int(self.headers.get('Content-Length','0'))
            request_path=urllib.parse.urlsplit(self.path).path
            max_length=128000 if request_path=='/api/filament-import-text' else 60000
            if not 1<=length<=max_length: raise ValueError('Ungültige Eingabegröße.')
            self.connection.settimeout(15)
            data=json.loads(self.rfile.read(length))
            if not isinstance(data,dict): raise ValueError('JSON-Objekt erforderlich.')
            path=urllib.parse.urlsplit(self.path).path
            if path=='/api/revenue-cockpit':
                return self.send(200,configure_revenue_cockpit(data))
            if path=='/api/local-order':
                action=data.get('action')
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    if action=='create': result=local_orders.create(db,data)
                    elif action=='update': result=local_orders.update(db,data)
                    elif action in ('complete','cancel'):
                        result=local_orders.close(db,data,components)
                    elif action=='handover':
                        result=local_orders.handover(db,data,components)
                    elif action=='undo-handover':
                        result=local_orders.undo_handover(db,data)
                    elif action=='custom-job': result=local_orders.custom_action(db,data)
                    else:raise ValueError('Unbekannte lokale Bestellaktion.')
                return self.send(200,{'result':result,'overview':overview()})
            if path=='/api/economics':
                if data.get('action') == 'refresh-etsy-fees':
                    try:
                        verified = economics.fetch_official_rates()
                    except (ValueError, OSError, TimeoutError) as exc:
                        return self.send(502, {'error': 'Offizielle Etsy-Gebühren konnten nicht vollständig geprüft werden. Alte Werte bleiben gespeichert. ' + str(exc)[:160]})
                    with connect() as db:
                        db.execute('BEGIN IMMEDIATE')
                        economics.store_fee_rates(db, verified)
                        result = economics.read(db)
                    return self.send(200, result)
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    result=economics.mutate(db,data)
                return self.send(200,result)
            if path=='/api/priority-dismiss':
                key=data.get('key')
                action=data.get('action')
                if type(key) is not str or not re.fullmatch(
                        r'(?:variant|part):[A-Za-z0-9._:-]{1,100}:[A-Za-z0-9._:-]{1,100}',key):
                    raise ValueError('Ungültige Empfehlung.')
                if action not in ('dismiss','restore'):
                    raise ValueError('Ungültige Empfehlungsaktion.')
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    if action=='dismiss':
                        db.execute('INSERT OR IGNORE INTO priority_dismissals(key,dismissed_at) VALUES (?,?)',
                                   (key,int(time.time())))
                    else:
                        db.execute('DELETE FROM priority_dismissals WHERE key=?',(key,))
                    dismissed=[r['key'] for r in db.execute(
                        'SELECT key FROM priority_dismissals ORDER BY dismissed_at DESC,key')]
                return self.send(200,{'priority_dismissed':dismissed})
            if path=='/api/farm-manual':
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    result=farm_stats.manual_action(db,data.get('printer'),data.get('action'))
                return self.send(200,result)
            if path=='/api/printer-power-on':
                return self.send(200,printer_power_on(data))
            if path=='/api/printer-config':
                return self.send(200,save_printer_bindings(data))
            if path=='/api/master-share-import':
                return self.send(200,import_master_from_share(data))
            if path=='/api/master-upload-start':
                return self.send(200,start_master_upload(data))
            if path=='/api/master-upload-finish':
                return self.send(200,finish_master_upload(data.get('upload_id')))
            if path=='/api/master-delete':
                return self.send(200,delete_master_file(data))
            if path=='/api/master-clone':
                return self.send(200,clone_master_printers(data))
            if path=='/api/master-verify':
                return self.send(200,verify_master_printer(data))
            if path=='/api/master-sync-settings':
                return self.send(200,sync_compatible_bambu_settings(data))
            if path=='/api/master-restore':
                return self.send(200,restore_master_revision(data))
            if path=='/api/master-insights':
                with connect() as db:
                    return self.send(200,master_insights.change(db,MASTER_ROOT,data.get('id'),data,
                        on_count=lambda connection,file,estimate:filament_stats.record_print(connection,file,estimate)))
            if path=='/api/model-library':
                if self.headers.get('Sec-Fetch-Site') not in (None,'same-origin','none'):
                    return self.send(403,{'error':'Ungültiger Ursprung.'})
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    bambu_history.model_note_mutate(db,data)
                    result=bambu_history.model_library(db)
                return self.send(200,result)
            if path=='/api/production-manager':
                if self.headers.get('Sec-Fetch-Site') not in (None,'same-origin','none'):
                    return self.send(403,{'error':'Ungültiger Ursprung.'})
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    bambu_history.production_mutate(db,data)
                with connect() as db:
                    result=bambu_history.production_overview(db,bool(cfg(db,'bambu_history_token')))
                return self.send(200,result)
            if path=='/api/production-cloud-link':
                if self.headers.get('Sec-Fetch-Site') not in (None,'same-origin','none'):
                    return self.send(403,{'error':'Ungültiger Ursprung.'})
                return self.send(200,save_production_cloud_link(data))
            if path=='/api/print-profile':
                return self.send(200,save_print_profile(data))
            if path=='/api/master-component-link':
                return self.send(200,save_component_master_link(data))
            if path=='/api/order-master-default':
                return self.send(200,save_order_master_default(data))
            if path=='/api/bambu-history':
                action=data.get('action')
                if action in ('job-map','job-unmap'):
                    with connect() as db:
                        db.execute('BEGIN IMMEDIATE')
                        result=bambu_history.save_job_mapping(db,data)
                    return self.send(200,result)
                if action in ('map','unmap','ambiguous','ignore','restore'):
                    with connect() as db:
                        db.execute('BEGIN IMMEDIATE')
                        result=bambu_history.save_mapping(db,data)
                        if action in ('ignore','restore'):
                            result['history']=bambu_history.summary(db,30,bool(cfg(db,'bambu_history_token')))
                    return self.send(200,result)
                if action=='request-code':
                    bambu_history.request_code(data.get('email'))
                    return self.send(200,{'ok':True,'message':'Code bei Bambu angefordert. Bitte E-Mail prüfen.'})
                if action in ('connect','verify-code'):
                    token=bambu_history.verify_code(data.get('email'),data.get('code')) if action=='verify-code' else data.get('credential')
                    if not isinstance(token,str) or not re.fullmatch(r'[A-Za-z0-9._~+/-]{20,8192}={0,2}',token.strip()):
                        raise ValueError('Bitte einen gültigen Bambu-Cloud-Zugangstoken eingeben.')
                    with connect() as db:
                        put_cfg(db,'bambu_history_token',token.strip())
                        db.execute('DELETE FROM pp_bambu_state WHERE id=1')
                elif action=='disconnect':
                    with connect() as db:db.execute("DELETE FROM config WHERE k='bambu_history_token'")
                    return self.send(200,{'ok':True})
                elif action!='sync':raise ValueError('Unbekannte Aktion.')
                return self.send(200,sync_bambu_history())
            if path=='/api/filament-history':
                return self.send(202,filament_history_import())
            if path=='/api/filament-plan':
                if data.get('action')!='apply':
                    raise ValueError('Unbekannte Planungsaktion.')
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    result=filament_planner.apply(db,data.get('additions'),data.get('expected_cart'))
                return self.send(200,result)
            if path=='/api/filament-import-text':
                source=data.get('text','')
                with connect() as db:
                    result=filament_purchases.parse_text(source,db)
                result['fingerprint']=hashlib.sha256(source.encode('utf-8')).hexdigest()
                result['source_type']='text'
                return self.send(200,result)
            if path=='/api/filament-barcode':
                with connect() as db:
                    result=filament_barcode_lookup(db,data.get('code'))
                return self.send(200,result)
            if path=='/api/filament-shop-link':
                with connect() as db:
                    row=db.execute('SELECT * FROM filament_spools WHERE id=?',(integer(data.get('id'),1,999999999),)).fetchone()
                if not row: raise ValueError('Filament nicht gefunden.')
                return self.send(200,filament_shop_link(row,True))
            if path=='/api/filament-gmail-settings':
                return self.send(200,material_gmail_settings(data))
            if path=='/api/filament-gmail-sync':
                return self.send(200,material_gmail_sync(integer(data.get('id'),1,999999999),data.get('force') is True))
            if path=='/api/filament-mail-import':
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    result=filament_purchases.mail_import_position(db,data) if data.get('action')=='position' else filament_purchases.mail_import(db,data)
                return self.send(200,result)
            if path=='/api/filament-mail-offers':
                with connect() as db:
                    result=filament_purchases.mail_offers(db,integer(data.get('id'),1,999999999))
                return self.send(200,{'offers':result})
            if path=='/api/filament-quick-book':
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    if 'new_filament' in data:
                        product=data['new_filament']
                        if not isinstance(product,dict):raise ValueError('Neue Farbe ungültig.')
                        prior=db.execute('SELECT filament_id FROM pp_filament_quick_receipts WHERE request_key=?',(str(data.get('request_key','')),)).fetchone()
                        if prior:
                            fid=prior['filament_id']
                            saved=db.execute('SELECT * FROM filament_spools WHERE id=?',(fid,)).fetchone()
                            if not saved or filament_identity(saved['brand'],saved['material'],saved['color'])!=filament_identity(product.get('brand',''),product.get('material',''),product.get('color','')):
                                raise ValueError('Buchungskennung gehört zu einer anderen Farbe.')
                        else:
                            if data.get('barcode'):
                                known=filament_barcode_lookup(db,data['barcode'],False)
                                if known.get('filament_id'):raise ValueError('Barcode gehört zu einer vorhandenen Farbe. Bitte diese auswählen.')
                            fid=filament_mutate({'action':'save','brand':product.get('brand'),'material':product.get('material'),'color':product.get('color'),'manufacturer_code':product.get('manufacturer_code',''),'color_hex':product.get('color_hex','#808080'),'spool_g':product.get('spool_g',1000),'stock_qty':0,'open_qty':0,'internal_code':'I-AUTO','price':'','purchase_url':''},transaction=db)
                        data={**data,'filament_id':fid}
                    if data.get('barcode'): filament_barcode_bind(db,data['barcode'],integer(data.get('filament_id'),1,999999999))
                    result=filament_purchases.mail_quick_book(db,data) if data.get('mail_line_id') else filament_purchases.quick_book(db,data)
                return self.send(200,result)
            if path=='/api/filament-orders':
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    if data.get('action')=='create':
                        result={'order_id':filament_purchases.create(db,data)}
                    elif data.get('action')=='receive':
                        result={'receipt_id':filament_purchases.receive(db,data)}
                    elif data.get('action')=='correct_quantity':
                        result=filament_purchases.correct_quantity(db,data)
                    elif data.get('action')=='complete_data':
                        result=filament_purchases.complete_missing_purchase_data(db,data)
                    elif data.get('action')=='delete':
                        result=filament_purchases.delete_order(db,data)
                    else:raise ValueError('Unbekannte Einkaufsaktion.')
                with connect() as db:result.update(filament_purchases.overview(db))
                return self.send(200,result)
            if path=='/api/filament':
                filament_mutate(data)
                return self.send(200,filament_overview())
            if path=='/api/components':
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    components.mutate(db,data,integer)
                    # Return only verified affected rows for simple component stock
                    # actions; never rebuild every Etsy order and product card.
                    patch=(components.stock_patch(db,data)
                           if data.get('action') in components.STOCK_QUICK_ACTIONS else None)
                # Transaction is committed before the response is sent.
                if patch is not None:
                    return self.send(200,{'stock_patch':patch})
                return self.send(200,overview())
            if path=='/api/stock':
                mutate_stock(data)
                return self.send(200,overview())
            if path=='/api/order-print':
                mutate_order_print(data)
                return self.send(200,overview())
            if path=='/api/order-bulk':
                mutate_order_bulk(data)
                return self.send(200,overview())
            if path=='/api/farm-energy-settings':
                return self.send(200,save_energy_settings(data))
            if path=='/api/print-energy-tariffs':
                if self.headers.get('Sec-Fetch-Site') not in (None,'same-origin','none'):
                    return self.send(403,{'error':'Ungültiger Ursprung.'})
                with connect() as db:
                    tariffs=farm_stats.save_job_tariffs(db,cfg,put_cfg,data.get('tariffs'))
                return self.send(200,{'tariffs':tariffs})
            if path=='/api/tablet-reset-peaks':
                if self.headers.get('Sec-Fetch-Site') not in (None,'same-origin','none'):
                    return self.send(403,{'error':'Ungültiger Ursprung.'})
                action=data.get('action')
                if action not in ('reset_all_amperes','reset_device_peak','reset_temperature_peak'):
                    raise ValueError('Ungültige Aktion.')
                states=homeassistant_states()
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    settings=power_monitor.config(db,cfg)
                    current=power_monitor.snapshot(states,settings)
                    devices={x['entity']:x for x in current['devices'] if x.get('entity')}
                    if action=='reset_temperature_peak':
                        entity=data.get('entity')
                        if not isinstance(entity,str) or entity not in devices:
                            return self.send(404,{'error':'Gerät nicht zugeordnet.'})
                        result=tablet_monitor.reset_shelly_temperature(db,devices[entity])
                    elif action=='reset_device_peak':
                        entity=data.get('entity')
                        if not isinstance(entity,str) or entity not in devices:
                            return self.send(404,{'error':'Gerät nicht zugeordnet.'})
                        period=data.get('period','24h')
                        if not isinstance(period,str) or period not in tablet_printer_detail.PERIODS:
                            raise ValueError('Ungültiger Zeitraum.')
                        kind=data.get('kind')
                        now=int(time.time())
                        device=devices[entity]
                        key=device.get('history_key') or entity
                        previous=tablet_monitor.reset_device_metric(db,device,kind,now)
                        result=tablet_printer_detail.reset_peak(db,key,kind,period,now,previous=previous)
                        result['history']=tablet_monitor.peak_reset_history(db)
                    else:
                        previous={entity:tablet_monitor.shared_peak_cards(db,device.get('history_key') or entity)['amps']
                                  for entity,device in devices.items()}
                        result=tablet_monitor.reset_all_amperes(db,current['devices'])
                        for entity,device in devices.items():
                            tablet_printer_detail.reset_peak(db,device.get('history_key') or entity,
                                'amps','30d',now=result['reset_at'],previous=previous[entity])
                return self.send(200,result)
            if path=='/api/tablet-devices':
                states=homeassistant_states()
                with connect() as db:
                    result=tablet_monitor.save(db,cfg,put_cfg,data,states)
                return self.send(200,result)
            if path=='/api/power-monitor-settings':
                states=homeassistant_states()
                with connect() as db:
                    settings=power_monitor.save_settings(db,cfg,put_cfg,data,states)
                return self.send(200,{'ok':True,'settings':settings})
            if path=='/api/power-monitor-test':
                with connect() as db:
                    result=power_monitor.test_notification(db,cfg)
                return self.send(200,result)
            if path=='/api/undo':
                undo_action(str(data.get('id') or ''))
                return self.send(200,overview())
            if path=='/api/mode':
                if type(data.get('enabled')) is not bool: raise ValueError('Ungültiger Modus.')
                with connect() as db:
                    changed=db.execute('UPDATE stock_listings SET made_to_order=? WHERE id=?',(int(data['enabled']),str(data.get('id') or '')))
                    if not changed.rowcount: raise ValueError('Produkt nicht gefunden.')
                return self.send(200,overview())
            if path=='/api/settings':
                days=integer(data.get('days'),1,60)
                percent=integer(data.get('etsy_alert_percent',25),1,100)
                with connect() as db:
                    put_cfg(db,'stock_days',days)
                    put_cfg(db,'etsy_alert_percent',percent)
                return self.send(200,overview())
            if path == "/api/config":
                if IMPORT_LOCK.locked():
                    raise ValueError("Bitte den laufenden Etsy-Abgleich abwarten.")
                key = str(data.get("keystring", "")).strip()
                secret = str(data.get("shared_secret", "")).strip()
                shop = str(data.get("shop_id", "")).strip()
                callback = str(data.get("callback", "")).strip()
                parsed = urllib.parse.urlsplit(callback)
                if not key or not secret or not shop.isdigit() or parsed.scheme != "https" or not parsed.hostname or parsed.fragment or parsed.query:
                    raise ValueError("Keystring, Shared Secret, numerische Shop-ID und registrierte HTTPS-Callback-URL erforderlich.")
                with connect() as db:
                    if cfg(db,"shop_id") and cfg(db,"shop_id") != shop and db.execute("SELECT 1 FROM stock_listings LIMIT 1").fetchone():
                        raise ValueError("Shopwechsel würde Bestände vermischen. Bitte eine getrennte Installation verwenden.")
                    # Reset only THIS planner's Etsy tokens when identity changes.
                    previous = (cfg(db,"keystring"),cfg(db,"shared_secret"),cfg(db,"shop_id"))
                    for k, v in (("keystring",key),("shared_secret",secret),("shop_id",shop),("callback",callback)):
                        put_cfg(db,k,v)
                    if previous != (key,secret,shop):
                        for k in ("access_token","refresh_token","expires_at","pending_state","pending_verifier","pending_at"):
                            db.execute("DELETE FROM config WHERE k=?", (k,))
                return self.respond(200, {"ok": True})
            if path == "/api/oauth/start":
                with connect() as db:
                    key, callback = cfg(db,"keystring"),cfg(db,"callback")
                    if not key or not callback:
                        raise ValueError("Zuerst Etsy-App konfigurieren.")
                    verifier = secrets.token_urlsafe(48)
                    state = secrets.token_urlsafe(32)
                    put_cfg(db,"pending_verifier",verifier)
                    put_cfg(db,"pending_state",state)
                    put_cfg(db,"pending_at",str(int(time.time())))
                challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
                query = {"response_type":"code", "redirect_uri": callback,"scope":"transactions_r listings_r", "client_id":key,"state":state,"code_challenge":challenge,"code_challenge_method":"S256"}
                return self.respond(200, {"url":OAUTH_AUTH+"?"+urllib.parse.urlencode(query)})
            if path == "/api/oauth/finish":
                redirected = str(data.get("redirected_url", "")).strip()
                parsed = urllib.parse.urlsplit(redirected)
                with connect() as db:
                    registered = cfg(db,"callback")
                    state, verifier = cfg(db,"pending_state"), cfg(db,"pending_verifier")
                    created = int(cfg(db,"pending_at","0"))
                    key = cfg(db,"keystring")
                    if not verifier or time.time()-created>900:
                        raise ValueError("Autorisierung abgelaufen. Bitte neu starten.")
                    clean = urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, parsed.path, "", ""))
                    if clean != registered:
                        raise ValueError("Die kopierte Redirect-Adresse stimmt nicht mit deiner registrierten Callback-URL überein.")
                    query = urllib.parse.parse_qs(parsed.query)
                    received_state = (query.get("state") or [""])[0]
                    code = (query.get("code") or [""])[0]
                    if not state or not hmac.compare_digest(state,received_state) or not code:
                        raise ValueError("Ungültiger OAuth-Code oder Status. Bitte erneut autorisieren.")
                    # One-time state invalidated prior to network exchange.
                    for k in ("pending_state","pending_verifier","pending_at"):
                        db.execute("DELETE FROM config WHERE k=?", (k,))
                tokens = token_post({"grant_type":"authorization_code","client_id":key,"redirect_uri":registered,"code":code,"code_verifier":verifier})
                save_tokens(tokens)
                run_sync()
                return self.respond(200, {"ok": True})
            if path == "/api/import-scan":
                return self.send(200,scan_new_listings())
            if path == "/api/import-products":
                return self.send(200,import_new_listings(data.get('ids')))
            if path == "/api/sync":
                if not run_sync(force_availability=True):
                    return self.respond(200, {"ok": True,"running":True})
                return self.respond(202, {"ok": True, "running":True})
            return self.send(404,{'error':'Nicht gefunden.'})
        except EtsyRateLimited as exc:
            return self.send(429,{'error':str(exc)[:300]})
        except RuntimeError as exc:
            return self.send(502,{'error':str(exc)[:300]})
        except sqlite3.OperationalError as exc:
            if sqlite_busy(exc):
                return self.send(503,{'error':'Datenbank gerade beschäftigt. Bitte aktualisieren und den Speicherstand prüfen, bevor du die Aktion wiederholst.'})
            log.exception('Lokaler Datenbankfehler')
            return self.send(500,{'error':'Datenbankoperation fehlgeschlagen. Bitte App-Protokoll prüfen.'})
        except sqlite3.IntegrityError:
            return self.send(409,{'error':'Diese Bestellung oder Buchung existiert bereits. Bitte die Bestellübersicht aktualisieren.'})
        except (ValueError, TypeError) as exc:
            return self.send(400,{'error':str(exc)[:300]})
        except Exception:
            log.exception('Lokaler Fehler (keine Request-Daten)')
            return self.send(500,{'error':'Aktion fehlgeschlagen. Bitte neu laden und Bestand prüfen.'})


def farm_poll_loop():
    """Capture HA printer states even when no browser is open, including nights."""
    while True:
        try:
            current=printer_dashboard(force=True)
            # Never keep SQLite's single writer slot while waiting for HA.
            states=None
            if current['connected']:
                try:states=homeassistant_states()
                except RuntimeError:pass
            with connect() as db:
                db.execute('BEGIN IMMEDIATE')
                farm_stats.record_poll(db,current['printers'])
                if states is not None:
                    ensure_a1_energy_binding(db,states)
                    farm_stats.record_energy(db,states)
        except Exception:
            log.exception('Druckfarm-Messung konnte nicht gespeichert werden')
        time.sleep(60)


# One immutable handoff from the existing sampling worker. Publishing the
# widget state happens in a separate thread, never delaying power recording.
WIDGET_READING = None
WIDGET_ENTITY = 'sensor.print_pulse_strom_widget'


def widget_payload(reading, sampled_at, now=None):
    now=time.time() if now is None else now
    if reading is None or now-sampled_at>90:
        return {'state':'unavailable','attributes':{
            'friendly_name':'Print & Pulse Strom Widget','sampled_at':sampled_at}}
    devices=reading.get('devices') or []
    valid=lambda v:isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and v>=0
    missing_w=[x['name'] for x in devices if not valid(x.get('watts'))]
    missing_a=[x['name'] for x in devices if not (valid(x.get('amps')) and x.get('amps_source')=='shelly')]
    estimated=[x['name'] for x in devices if valid(x.get('amps')) and x.get('amps_source')!='shelly']
    active=sum(x.get('kind')=='printer' and x.get('switch_state')!='off'
               and x.get('printer_state') in ('printing','preparing') for x in devices)
    return {'state':str(reading['watts']) if valid(reading.get('watts')) else 'unavailable',
            'attributes':{'friendly_name':'Print & Pulse Strom Widget',
            'unit_of_measurement':'W','icon':'mdi:flash',
            'watts':reading.get('watts'),'amps':reading.get('amps'),
            'sampled_at':sampled_at,'printing':active,
            'devices':len(devices),'watts_measured':len(devices)-len(missing_w),
            'amps_measured':len(devices)-len(missing_a),
            'missing_watts':missing_w,'missing_amps':missing_a,'estimated_amps':estimated,
            'faults':sum(x.get('state')=='on' for x in reading.get('faults',[])),
            'warning_w':reading.get('warning_w'),'critical_w':reading.get('critical_w')}}



def esp32_payload(reading, sampled_at, peak=None, average=None):
    """Compact read-only HA attribute for the CYD; all configured devices."""
    valid=lambda v:isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and v>=0
    number=lambda v:round(v,3) if valid(v) else None
    def phase(d):
        if d.get('switch_state')=='off': return ('Aus',1)
        p=d.get('printer_state')
        if p=='error': return ('Fehler',3)
        if not d.get('entity'): return ('Offen',2)
        if p=='offline': return ('Offline',3)
        if p=='paused': return ('Pause',0)
        if p=='finished': return ('Fertig',0)
        if p=='idle': return ('Bereit',0)
        if p=='printing': return ('Druckt',0)
        if p=='preparing': return ('Startet',0)
        if d.get('watts') is None and d.get('amps') is None: return ('Fehlt',2)
        if d.get('switch_state')=='on': return ('An',0)
        return ('Unklar',2)
    devices=reading.get('devices') or []
    rows=[]
    for d in sorted(devices,key=lambda d:(d.get('kind')=='other',phase(d)[1])):
        name=str(d.get('name') or '?').translate(str.maketrans({'ä':'ae','ö':'oe','ü':'ue','Ä':'Ae','Ö':'Oe','Ü':'Ue','ß':'ss'}))
        name=name.encode('ascii','replace').decode('ascii')[:18]
        rows.append([name,number(d.get('watts')),number(d.get('amps')),
                     phase(d)[0],d.get('amps_source')=='shelly'])
    result={'t':sampled_at,'w':number(reading.get('watts')),'a':number(reading.get('amps')),
            'mw':number(reading.get('warning_w')),'cw':number(reading.get('critical_w')),
            'p':number((peak or {}).get('amps')),'avg':number((average or {}).get('amps')),
            'n':len(devices),'nw':sum(valid(d.get('watts')) for d in devices),
            'na':sum(valid(d.get('amps')) and d.get('amps_source')=='shelly' for d in devices),
            'e':sum(valid(d.get('amps')) and d.get('amps_source')!='shelly' for d in devices),
            'rows':rows}
    return json.dumps(result,ensure_ascii=True,separators=(',',':'),allow_nan=False)

def widget_publish_loop():
    while True:
        try:
            token=os.environ.get('SUPERVISOR_TOKEN') or os.environ.get('HASSIO_TOKEN','')
            sample=WIDGET_READING
            if token and sample:
                payload=widget_payload(*sample)
                # Same persisted observed peak and complete-sample 24h mean as the tablet monitor.
                # If statistics are temporarily unavailable, still publish live readings.
                if payload['state']!='unavailable':
                    peak=average=None
                    try:
                        with connect() as db:
                            peak=tablet_monitor.total_amps_peak(db)
                            average=tablet_monitor.average_amps_24h(db)
                    except Exception:
                        log.debug('ESP32 Spitzenwerte momentan nicht verfügbar.')
                    payload['attributes']['esp32_payload']=esp32_payload(*sample,peak,average)
                else:
                    payload['attributes']['esp32_payload']='{}'
                req=urllib.request.Request(
                    'http://supervisor/core/api/states/'+WIDGET_ENTITY,
                    data=json.dumps(payload,allow_nan=False).encode('utf-8'),
                    headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'},
                    method='POST')
                with urllib.request.urlopen(req,timeout=5) as response:
                    response.read(1024)
        except Exception:
            # Never expose credentials or disrupt the measurement worker.
            log.debug('Widget-Sensor momentan nicht publizierbar.')
        time.sleep(15)


def observe_power_connection(available):
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        event=tablet_monitor.observe_connection(db,available)
        topic=power_monitor.config(db,cfg)['ntfy_topic']
    if event is not None and topic:
        try:
            power_monitor.send_ntfy(topic,'Stromüberwachung ohne Live-Daten',
                'Seit mindestens 2 Minuten keine verwertbaren Leistungs- oder Stromdaten. Home Assistant und Shellys prüfen. Keine Aussage über die tatsächliche Last.','4')
            with connect() as db:
                tablet_monitor.mark_connection_alert(db,event)
        except Exception:
            log.warning('Verbindungswarnung derzeit nicht versendbar.')


def power_alarm_loop():
    """Sample the tablet history every 15s and send opted-in ntfy warnings."""
    global WIDGET_READING
    while True:
        try:
            states=homeassistant_states()
        except RuntimeError:
            try:
                observe_power_connection(False)
            except Exception:
                log.warning('HA-Verbindungsprotokoll derzeit nicht verfügbar.')
            time.sleep(3)
            continue
        try:
            try:
                provision_h2d_no1(states)
            except Exception:
                log.warning('H2D-No1-Zuordnung derzeit nicht möglich.')
            # Provision the verified local profile separately from sampling.
            # A migration error must never interrupt power recording.
            for profile in tablet_monitor.CONSUMER_PROFILES:
                try:
                    with connect() as setup_db:
                        if cfg(setup_db,profile[2])!='1':
                            setup_db.execute('BEGIN IMMEDIATE')
                            tablet_monitor.provision_consumer(setup_db,cfg,put_cfg,states,*profile)
                except Exception:
                    log.warning('Automatische Verbraucher-Zuordnung derzeit nicht möglich.')
            with connect() as db:
                # This transaction will write samples: obtain the writer slot before reading.
                db.execute('BEGIN IMMEDIATE')
                settings=power_monitor.config(db,cfg)
                reading=tablet_print_phases(
                    tablet_monitor.enrich_currents(
                        power_monitor.snapshot(states,settings),states),states)
                tablet_monitor.record_sample(db,reading)
                tablet_history.record_sample(db,reading)
                tablet_printer_detail.record(db,reading)
                temperature_alerts=[]
                db.execute('SAVEPOINT shelly_health_sample')
                try:
                    def health_phase(device):
                        key,label=tablet_printer_detail.classify(device.get('print_stage'),device.get('printer_state'),device.get('switch_state'))
                        return tablet_printer_detail.exact_action(device.get('print_stage'),key) or label
                    temperature_alerts=tablet_monitor.record_shelly_health(db,reading['devices'],states,health_phase)
                    db.execute('RELEASE shelly_health_sample')
                except Exception:
                    db.execute('ROLLBACK TO shelly_health_sample')
                    db.execute('RELEASE shelly_health_sample')
                    log.exception('Shelly-Diagnoseaufzeichnung fehlgeschlagen')
                # Job tracking uses the registry's exact cumulative energy meter.
                # Never let a new statistics failure roll back the power history.
                db.execute('SAVEPOINT print_energy_job')
                try:
                    records={d['name']:d for d in tablet_monitor.devices(states,settings) if d.get('enabled',True)}
                    job_devices=[dict(d,energy_entity=records.get(d['name'],{}).get('energy_entity','')) for d in reading['devices']]
                    farm_stats.record_print_energy(db,job_devices,states,farm_stats.job_tariffs(db,cfg))
                    db.execute('RELEASE print_energy_job')
                except Exception:
                    db.execute('ROLLBACK TO print_energy_job')
                    db.execute('RELEASE print_energy_job')
                    log.exception('Druckstrom-Aufzeichnung fehlgeschlagen')
                message=fault=None
                if settings['ntfy_topic']:
                    message=power_monitor.poll_alert(db,cfg,put_cfg,states)
                    fault=power_monitor.poll_fault_alert(db,cfg,put_cfg,states)
            WIDGET_READING=(reading,int(time.time()))
            try:
                observe_power_connection(tablet_monitor.has_live_power(reading))
            except Exception:
                log.warning('HA-Verbindungsprotokoll derzeit nicht verfügbar.')
            if fault:
                power_monitor.send_ntfy(
                    fault['topic'],fault['title'],fault['message'],fault['priority'])
                with connect() as db:
                    power_monitor.mark_fault_sent(db,cfg,put_cfg,fault)
            if message:
                power_monitor.send_ntfy(
                    message['topic'],message['title'],message['message'],message['priority'])
                with connect() as db:
                    power_monitor.mark_sent(db,cfg,put_cfg,message)
            if settings['ntfy_topic']:
                for alert in temperature_alerts:
                    try:
                        power_monitor.send_ntfy(settings['ntfy_topic'],'Shelly Temperaturwarnung',
                            alert['name']+': '+str(round(alert['temperature'],1))+' °C intern. Erwärmung und Anschluss prüfen; bei kritischer Erwärmung Betrieb sicher beenden. Keine automatische Abschaltung.',
                            '5' if alert['level']==4 else '4')
                        with connect() as db:
                            tablet_monitor.mark_shelly_temperature_alert(db,alert)
                    except Exception:
                        log.warning('Shelly-Temperaturmeldung derzeit nicht versendbar.')
        except Exception:
            # Do not log topic URLs or private message bodies.
            log.warning('Stromwarnung derzeit nicht versendbar; wird erneut geprüft.')
        time.sleep(15)


def sync_bambu_history():
    if not bambu_history.LOCK.acquire(blocking=False):
        return {'ok':False,'message':'Druckhistorie wird bereits geladen.'}
    try:
        with connect() as db:
            credential=cfg(db,'bambu_history_token')
            previous=db.execute('SELECT checked,error FROM pp_bambu_state WHERE id=1').fetchone()
        if not credential:return {'ok':False,'message':'Bitte Bambu Cloud verbinden.'}
        if previous and not previous['error'] and time.time()-previous['checked']<300:
            return {'ok':True,'message':'Druckhistorie ist aktuell (letzter Abgleich vor weniger als fünf Minuten).'}
        if previous and 'begrenzt' in previous['error'] and time.time()-previous['checked']<3600:
            return {'ok':False,'message':'Bambu begrenzt Abrufe. Bitte später erneut versuchen.'}
        error=''
        limited=False
        count=0
        try:
            hits,limited=bambu_history.fetch(credential)
            def persist_history():
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    if cfg(db,'bambu_history_token')!=credential:return None
                    count=bambu_history.ingest(db,hits)
                    bambu_history.production_reconcile(db)
                    return count
            count=retry_db(persist_history)
            if count is None:return {'ok':False,'message':'Verbindung geändert.'}
        except (ValueError,OSError) as exc:
            error=str(exc) if isinstance(exc,ValueError) else 'Bambu Cloud derzeit nicht verfügbar.'
        except sqlite3.OperationalError as exc:
            if not sqlite_busy(exc):raise
            return {'ok':False,'message':'Datenbank beschäftigt. Bisherige Historie bleibt erhalten; bitte erneut abgleichen.'}
        def persist_sync_state():
            with connect() as db:
                db.execute('INSERT OR REPLACE INTO pp_bambu_state VALUES(1,?,?,?)',(int(time.time()),error,int(limited)))
        retry_db(persist_sync_state)
        return {'ok':not error,'message':error or str(count)+' Druckaufträge abgeglichen.'}
    finally:
        bambu_history.LOCK.release()


def periodic_bambu_history():
    while True:
        try:
            with connect() as db:
                connected=bool(cfg(db,'bambu_history_token'))
                last=db.execute('SELECT checked FROM pp_bambu_state WHERE id=1').fetchone()
            if connected and (not last or time.time()-last['checked']>=900):
                sync_bambu_history()
        except Exception:
            log.warning('Bambu-Druckhistorie derzeit nicht synchronisierbar.')
        time.sleep(900)


def periodic_sync():
    while True:
        try:
            with connect() as db:
                authorized=bool(cfg(db,'access_token'))
            if authorized:run_sync()
        except EtsyRateLimited:
            pass
        except Exception as exc:
            # A transient DB/network error must not terminate the scheduler.
            log.warning('Etsy-Zeitsteuerung: %s; nächster Abgleich bleibt aktiv.',type(exc).__name__)
        time.sleep(RECEIPT_INTERVAL)


if __name__=='__main__':
    init_db()
    migrate_h2d_no2()
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        tablet_monitor.migrate_local_farm_status(db,cfg,put_cfg)
    migrate_h2d_no1()
    threading.Thread(target=periodic_sync,daemon=True).start()
    threading.Thread(target=periodic_bambu_history,daemon=True).start()
    threading.Thread(target=farm_poll_loop,daemon=True).start()
    threading.Thread(target=power_alarm_loop,daemon=True).start()
    threading.Thread(target=widget_publish_loop,daemon=True).start()
    ThreadingHTTPServer(('0.0.0.0',8099),Handler).serve_forever()
