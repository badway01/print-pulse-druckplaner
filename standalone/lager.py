#!/usr/bin/env python3
"""Local inventory PWA. No Supervisor, HA credentials, Etsy polling or external database."""
import argparse, base64, hashlib, hmac, io, ipaddress, json, os, re, secrets, sqlite3, ssl, subprocess, sys, tarfile, tempfile, threading, time, urllib.parse, urllib.request, zipfile
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BASE = Path(__file__).resolve().parent
DATA = Path(os.environ.get("PP_LAGER_HOME", str(Path.home() / "Library/Application Support/PrintPulseLager"))).expanduser()
DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
os.chmod(DATA, 0o700)
os.environ["PP_DATA_DIR"] = str(DATA)
os.environ["PP_MASTER_DIR"] = str(DATA / "masters")
os.environ["PP_MASTER_IMPORT_DIR"] = str(DATA / "imports")
sys.path.insert(0, str(BASE.parent / "print_pulse_druckplaner"))
import app as core

VERSION = "0.1.1"
SCANNER = DATA / "zxing-0.21.3.js"
NPM = "https://registry.npmjs.org/@zxing/library/0.21.3"

def scanner_install():
    if SCANNER.is_file(): return
    with urllib.request.urlopen(NPM, timeout=30) as f:
        meta = json.load(f)
    dist = meta["dist"]
    url = dist["tarball"]
    if not url.startswith("https://registry.npmjs.org/") or not dist["integrity"].startswith("sha512-"):
        raise ValueError("Unerwartete Scannerquelle.")
    with urllib.request.urlopen(url, timeout=60) as f:
        payload = f.read(12*1024*1024+1)
    if len(payload)>12*1024*1024 or base64.b64encode(hashlib.sha512(payload).digest()).decode() != dist["integrity"][7:]:
        raise ValueError("Scanner-Prüfsumme ungültig.")
    with tarfile.open(fileobj=io.BytesIO(payload), mode="r:gz") as t:
        js=t.extractfile("package/umd/index.min.js").read()
        license=t.extractfile("package/LICENSE").read()
    (DATA/"ZXING-LICENSE").write_bytes(license)
    tmp=SCANNER.with_suffix(".tmp")
    tmp.write_bytes(js)
    tmp.replace(SCANNER)

def inventory():
    # Deliberately omit heavy historic job calculations from initial rendering.
    with core.connect() as db:
        rows=[dict(r) for r in db.execute("SELECT id,brand,material,color,color_hex,internal_code,manufacturer_code,stock_qty,open_qty,cart_qty,price_cents,spool_g,minimum_g FROM filament_spools ORDER BY brand COLLATE NOCASE,color COLLATE NOCASE,material COLLATE NOCASE")]
    return {"filaments":rows,"version":VERSION}

def lookup(code):
    with core.connect() as db:
        return core.filament_barcode_lookup(db,code,online=False)

def book(data):
    with core.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        product=data.get("new_filament")
        if product is not None:
            if not isinstance(product,dict): raise ValueError("Neue Farbe ungültig.")
            old=db.execute("SELECT filament_id FROM pp_filament_quick_receipts WHERE request_key=?",(str(data.get("request_key","")),)).fetchone()
            if old:
                fid=old["filament_id"]
                row=db.execute("SELECT * FROM filament_spools WHERE id=?",(fid,)).fetchone()
                if not row or core.filament_identity(row["brand"],row["material"],row["color"])!=core.filament_identity(product.get("brand",""),product.get("material",""),product.get("color","")):
                    raise ValueError("Buchungskennung gehört zu einer anderen Farbe.")
            else:
                if data.get("barcode") and core.filament_barcode_lookup(db,data["barcode"],False).get("filament_id"):
                    raise ValueError("Barcode ist bereits zugeordnet. Vorhandene Farbe auswählen.")
                fid=core.filament_mutate({"action":"save","brand":product.get("brand"),"material":product.get("material"),"color":product.get("color"),"manufacturer_code":product.get("manufacturer_code",""),"internal_code":product.get("internal_code") or "I-AUTO","color_hex":product.get("color_hex","#808080"),"spool_g":product.get("spool_g",1000),"stock_qty":0,"open_qty":0,"price":"","purchase_url":""},transaction=db)
            data={**data,"filament_id":fid}
        if data.get("barcode"):
            core.filament_barcode_bind(db,data["barcode"],core.integer(data.get("filament_id"),1,999999999))
        return core.filament_purchases.quick_book(db,data)

def history():
    with core.connect() as db:
        return {"events":[dict(r) for r in db.execute("""SELECT q.created,q.quantity,q.unit_price_cents,q.total_price_cents,q.vendor,s.brand,s.color,s.material
          FROM pp_filament_quick_receipts q JOIN filament_spools s ON s.id=q.filament_id ORDER BY q.created DESC,q.id DESC LIMIT 100""")]}

def import_backup(path):
    # Read a local HA add-on backup exported by the existing app. Never import config,
    # customer orders, tokens, credentials or arbitrary SQL from the source database.
    with tempfile.TemporaryDirectory() as tmp:
        source=Path(tmp)/"source.sqlite3"
        if zipfile.is_zipfile(path):
            with zipfile.ZipFile(path) as z:
                if z.namelist().count("production.sqlite3")!=1:
                    raise ValueError("Print & Pulse Sicherungs-ZIP mit production.sqlite3 erforderlich.")
                import shutil
                with z.open("production.sqlite3") as a, source.open("wb") as b: shutil.copyfileobj(a,b)
        else:
            raise ValueError("Bitte die Sicherungs-ZIP aus dem Druckertool verwenden.")
        with sqlite3.connect(source) as s:
            if s.execute("PRAGMA quick_check").fetchone()[0]!="ok": raise ValueError("Quelldatenbank beschädigt.")
        def allowed(t):
            return t=="filament_spools" or t=="pp_internal_filament_sequence" or t.startswith(("pp_filament_","pp_invoice_","pp_quick_price_","pp_mail_purchase_")) or t in {"pp_bambu_jobs","pp_bambu_usage","pp_bambu_color_map","pp_bambu_color_ambiguous","pp_bambu_color_ignored","pp_bambu_job_color_map"}
        with sqlite3.connect(core.DB_PATH) as db:
            if db.execute("SELECT COUNT(*) FROM filament_spools").fetchone()[0]:
                raise ValueError("Zieldatenbank enthält bereits Farben. Import abgebrochen, nichts überschrieben.")
            db.execute("ATTACH DATABASE ? AS source",(str(source),))
            names={r[0] for r in db.execute("SELECT name FROM source.sqlite_master WHERE type='table'")}
            target={r[0] for r in db.execute("SELECT name FROM main.sqlite_master WHERE type='table'")}
            if "filament_spools" not in names: raise ValueError("Keine Filamentdaten in Sicherung.")
            tables=sorted(t for t in names&target if allowed(t) and re.fullmatch(r"[a-z_0-9]+",t))
            db.execute("PRAGMA foreign_keys=OFF")
            db.execute("BEGIN IMMEDIATE")
            for t in tables:
                src={r[1] for r in db.execute(f'PRAGMA source.table_info("{t}")')}
                cols=[r[1] for r in db.execute(f'PRAGMA main.table_info("{t}")') if r[1] in src]
                if not cols or any(not re.fullmatch(r"[a-zA-Z_0-9]+",c) for c in cols): raise ValueError("Unbekanntes Sicherungsschema.")
                columns=",".join('"'+c+'"' for c in cols)
                db.execute(f'DELETE FROM main."{t}"')
                db.execute(f'INSERT INTO main."{t}" ({columns}) SELECT {columns} FROM source."{t}"')
            if db.execute("PRAGMA main.foreign_key_check").fetchone(): raise ValueError("Import nicht vollständig konsistent. Keine Änderungen übernommen.")
            count=db.execute("SELECT COUNT(*) FROM filament_spools").fetchone()[0]
            db.commit()
        print(f"Import erfolgreich: {count} Farben. Original-Sicherung unverändert.")

def backup():
    folder=DATA/"Backups";folder.mkdir(mode=0o700,exist_ok=True)
    target=folder/time.strftime("Lager-%Y%m%d-%H%M%S.sqlite3")
    with sqlite3.connect(core.DB_PATH) as src, sqlite3.connect(target) as dst: src.backup(dst)
    os.chmod(target,0o600)
    return target.name

HTML="""<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#111827"><meta name="apple-mobile-web-app-capable" content="yes"><link rel="manifest" href="/manifest.json"><link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/style.css"><title>Print &amp; Pulse Lager</title></head><body>
<header><div class="brand">P&amp;P <span>PRINT &amp; PULSE</span></div><small>LAGER</small></header>
<main><section id="home"><h1>Dein Filamentlager</h1><p class="muted">Alles im Blick. Schnell eingebucht.</p><div class="stats"><article><small>Volle Rollen</small><strong id="full">…</strong></article><article><small>Offene Rollen</small><strong id="open">…</strong></article><article><small>Nachbestellen</small><strong id="low">…</strong></article></div>
<button class="scan" id="startscan">▣ &nbsp; Barcode scannen<small>Neue Rollen einbuchen</small></button><button class="secondary wide" id="manual">+ Rollen manuell einbuchen</button><h2>Lagerbestand</h2><input id="search" placeholder="Farbe, Hersteller oder Nummer suchen" aria-label="Filament suchen"><div id="list"></div></section>
<section id="hist" hidden><h1>Buchungshistorie</h1><p class="muted">Letzte 100 direkte Wareneingänge</p><div id="events"></div></section>
<section id="settings" hidden><h1>Einstellungen</h1><p>Lokale Datenbank · keine Cloud-Datenbank</p><p id="version"></p><button id="backup" class="secondary">Lokale Sicherung erstellen</button><p class="muted">Die Sicherung bleibt auf dem Mac im Ordner PrintPulseLager/Backups.</p></section>
<p id="notice" role="status" aria-live="polite"></p></main>
<nav><button data-tab="home">Übersicht</button><button data-tab="hist">Historie</button><button data-tab="settings">Einstellungen</button></nav>
<dialog id="dialog"><form id="form"><h2>Rollen einbuchen</h2><button type="button" class="secondary" id="close">Schließen</button><video id="video" playsinline muted hidden></video><p id="scanstatus" role="status"></p><label>Barcode (optional)<div class="inline"><input id="barcode" autocomplete="off" placeholder="Barcode eingeben"><button type="button" id="lookup">Suchen</button></div></label>
<label>Filament<select id="choice"></select></label><div id="new" hidden><label>Hersteller<input id="brand" maxlength="70"></label><label>Material<input id="material" value="PLA" maxlength="45"></label><label>Farbe<input id="color" maxlength="70"></label><div class="inline"><label>Farbwert<input id="hex" type="color" value="#808080"></label><label>Interne Nummer<input id="internal" placeholder="Automatisch"></label></div><label>Hersteller-Farbnummer<input id="manufacturer"></label><label>Gewicht je Rolle (g)<input id="grams" type="number" min="1" max="100000" value="1000"></label></div>
<label>Wie viele Rollen buchst du ein?<input id="quantity" type="number" min="1" max="500" value="1" required></label><label>Gesamtpreis für diese Rollen (€)<input id="price" inputmode="decimal" placeholder="z. B. 29,00" required></label><label>Händler (optional)<input id="vendor" maxlength="100"></label><button class="primary wide" id="save">Rollen einbuchen</button><p id="error" role="alert"></p></form></dialog>
<script src="/app.js" defer></script></body></html>"""
CSS="""*{box-sizing:border-box}html{font-family:-apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#172033;background:#f5f6f8}body{margin:0}header{background:#111827;color:white;padding:18px max(20px,env(safe-area-inset-left));display:flex;align-items:center;justify-content:space-between}.brand{font-weight:850;font-size:23px}.brand span{font-size:12px;letter-spacing:1px;margin-left:10px}header small{color:#a7b3c5;letter-spacing:2px}main{max-width:760px;margin:auto;padding:20px 16px 110px}h1{font-size:27px;margin:6px 0}h2{font-size:19px;margin-top:24px}.muted,small{color:#657286}p{line-height:1.45}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:20px 0}article,.item{background:white;border:1px solid #e3e7ed;border-radius:15px;padding:14px}article small{font-size:11px;display:block}article strong{font-size:28px;display:block;margin-top:5px}.scan{width:100%;padding:24px;background:#172033;color:white;font-size:20px}.scan small{display:block;color:#c5d0df;margin-top:8px;font-size:13px;font-weight:400}button{border:0;border-radius:12px;padding:12px 14px;font:inherit;font-weight:650;cursor:pointer;background:#e8edf3;color:#172033;min-height:44px}.secondary{background:white;border:1px solid #dce2e9}.wide{width:100%;margin-top:10px}.primary{background:#166a55;color:white}button:disabled{opacity:.5}input,select{width:100%;border:1px solid #cfd6e0;border-radius:10px;padding:12px;font:inherit;font-size:16px;background:white;color:#172033;min-height:44px}#list,#events{display:grid;gap:8px;margin-top:12px}.item{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.swatch{width:34px;height:34px;border-radius:50%;border:1px solid #aeb8c2;flex-shrink:0}.desc{flex:1;min-width:120px}.desc b,.desc small{display:block}.count{text-align:right;font-size:23px;font-weight:750}.count small{font-size:11px;display:block;font-weight:400}.actions{display:flex;gap:6px;width:100%;justify-content:flex-end}.actions button{font-size:12px;padding:7px;min-height:36px}nav{position:fixed;bottom:0;left:0;right:0;background:white;display:flex;justify-content:center;gap:10px;border-top:1px solid #e2e8f0;padding:8px 8px max(8px,env(safe-area-inset-bottom))}nav button{background:transparent;font-size:13px}nav button.active{background:#e5f1ed;color:#166a55}dialog{border:0;border-radius:20px;width:min(94vw,480px);max-height:90dvh;padding:20px;box-shadow:0 12px 60px #0003}dialog::backdrop{background:#17203388}dialog h2{margin-top:0}label{display:block;font-weight:600;font-size:13px;margin:12px 0}label input,label select{display:block;margin-top:6px}.inline{display:flex;gap:8px;align-items:center}.inline label{flex:1}video{width:100%;max-height:240px;background:#111;border-radius:12px}#error{color:#a62929}#notice{color:#166a55}#notice.bad{color:#a62929}[hidden]{display:none!important}@media(min-width:650px){.actions{width:auto}.item{flex-wrap:nowrap}}"""
JS="""'use strict';
const $=id=>document.getElementById(id);
let rows=[],reader=null,scanGeneration=0,requestKey='',busy=false,lookupGeneration=0;
const money=c=>c==null?'Preis offen':(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
function el(tag,txt,cls){const node=document.createElement(tag);if(txt!=null)node.textContent=txt;if(cls)node.className=cls;return node;}
async function api(path,data){const options=data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)};const r=await fetch(path,{...options,cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error||'Anfrage fehlgeschlagen');return j;}
function notice(msg,bad=false){$('notice').textContent=msg;$('notice').className=bad?'bad':'';}
function low(r){return r.stock_qty===0||r.cart_qty>0||(r.minimum_g>0&&r.stock_qty*r.spool_g<r.minimum_g);}
function render(){const q=$('search').value.toLocaleLowerCase();$('list').replaceChildren();for(const r of rows.filter(r=>[r.brand,r.color,r.material,r.internal_code,r.manufacturer_code].join(' ').toLocaleLowerCase().includes(q))){const item=el('div',null,'item'),sw=el('div',null,'swatch');sw.style.backgroundColor=r.color_hex;const d=el('div',null,'desc');d.append(el('b',r.color),el('small',[r.brand,r.material,r.internal_code].filter(Boolean).join(' · ')),el('small',money(r.price_cents)+' / Rolle'));const count=el('div',String(r.stock_qty),'count');count.append(el('small',r.open_qty+' offen'));const a=el('div',null,'actions');for(const [label,action,disabled] of [['+ Einbuchen','book',false],['Öffnen','open',r.stock_qty===0],['Leer','empty',r.open_qty===0]]){const b=el('button',label);b.disabled=disabled;b.onclick=async()=>{if(action==='book'){showForm(r.id);return;}b.disabled=true;try{await api('/api/action',{id:r.id,action});await refresh();notice('Bestand aktualisiert.');}catch(e){notice(e.message,true);b.disabled=false;}};a.append(b);}item.append(sw,d,count,a);$('list').append(item);}if(!$('list').children.length)$('list').append(el('p','Keine passenden Farben gefunden.','muted'));}
async function refresh(){const data=await api('/api/inventory');rows=data.filaments;$('version').textContent='Version '+data.version;$('full').textContent=rows.reduce((n,r)=>n+r.stock_qty,0);$('open').textContent=rows.reduce((n,r)=>n+r.open_qty,0);$('low').textContent=rows.filter(low).length;render();}
function tab(id){for(const x of ['home','hist','settings'])$(x).hidden=x!==id;document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===id));if(id==='hist')loadHistory();}
async function loadHistory(){try{const data=await api('/api/history');$('events').replaceChildren();for(const r of data.events){const item=el('div',null,'item'),d=el('div',null,'desc');d.append(el('b',r.color+' · '+r.quantity+' Rollen'),el('small',[r.brand,r.material,r.vendor].filter(Boolean).join(' · ')),el('small',new Date(r.created*1000).toLocaleString('de-DE')));item.append(d,el('b',money(r.total_price_cents??r.unit_price_cents*r.quantity)));$('events').append(item);}if(!data.events.length)$('events').append(el('p','Noch keine Buchungen.'));}catch(e){notice(e.message,true);}}
function choices(id){$('choice').replaceChildren();for(const r of rows){const o=el('option',r.color+' · '+r.brand+' · '+r.material+' ('+r.stock_qty+' voll)');o.value=r.id;$('choice').append(o);}const o=el('option','+ Neue Farbe anlegen');o.value='new';$('choice').append(o);$('choice').value=id==null?'new':String(id);changeChoice();}
function changeChoice(){$('new').hidden=$('choice').value!=='new';}
function showForm(id){if(busy)return;$('form').reset();$('error').textContent='';$('scanstatus').textContent='';$('barcode').value='';requestKey=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');choices(id);$('dialog').showModal();}
function stop(){scanGeneration++;lookupGeneration++;try{reader?.reset();}catch{}reader=null;$('video').hidden=true;}
async function findCode(){const gen=++lookupGeneration;const code=$('barcode').value.trim();if(!code)return;try{const d=await api('/api/lookup',{code});if(gen!==lookupGeneration)return;if(d.filament_id){choices(d.filament_id);$('scanstatus').textContent='Barcode erkannt.';}else{choices(null);$('scanstatus').textContent='Unbekannter Barcode: vorhandene Farbe auswählen oder neue anlegen.';if(d.product){$('brand').value=d.product.brand||'';$('color').value=d.product.color||'';$('material').value=d.product.material||'PLA';$('manufacturer').value=d.product.manufacturer_code||'';}}}catch(e){if(gen===lookupGeneration)$('scanstatus').textContent=e.message;}}
async function scanner(){showForm(null);if(!navigator.mediaDevices?.getUserMedia){$('scanstatus').textContent='Kamera benötigt HTTPS. Barcode kann auch eingegeben werden.';return;}const generation=++scanGeneration;try{if(!window.ZXing){await new Promise((ok,no)=>{const s=document.createElement('script');s.src='/zxing.js';s.onload=ok;s.onerror=no;document.head.append(s);});}if(generation!==scanGeneration)return;reader=new ZXing.BrowserMultiFormatReader();$('video').hidden=false;$('scanstatus').textContent='Barcode vor die Kamera halten.';await reader.decodeFromConstraints({video:{facingMode:{ideal:'environment'}},audio:false},$('video'),(result)=>{if(result&&generation===scanGeneration){$('barcode').value=result.getText();stop();findCode();}});}catch(e){if(generation===scanGeneration){stop();$('scanstatus').textContent='Kamera nicht verfügbar. Barcode bitte manuell eingeben.';}}}
$('form').onsubmit=async e=>{e.preventDefault();if(busy)return;$('error').textContent='';const p=$('price').value.trim().replace(',','.');if(!/^\\d{1,7}(\\.\\d{1,2})?$/.test(p)){$('error').textContent='Bitte einen gültigen Gesamtpreis eingeben.';return;}const d={request_key:requestKey,quantity:Number($('quantity').value),total_price_cents:Math.round(Number(p)*100),vendor:$('vendor').value};if($('barcode').value.trim())d.barcode=$('barcode').value.trim();if($('choice').value==='new'){d.new_filament={brand:$('brand').value,material:$('material').value,color:$('color').value,color_hex:$('hex').value,internal_code:$('internal').value,manufacturer_code:$('manufacturer').value,spool_g:Number($('grams').value)};}else d.filament_id=Number($('choice').value);busy=true;$('save').disabled=true;$('close').disabled=true;try{const result=await api('/api/book',d);stop();$('dialog').close();notice('✓ '+result.quantity+' Rollen eingebucht.'+(result.missing_previous_price?' Alter Einkaufspreis unbekannt. Neuer Preis als Basis verwendet.':''));try{await refresh();}catch(err){notice('Buchung gespeichert. Liste bitte neu laden.',true);}}catch(err){$('error').textContent=err.message;}finally{busy=false;$('save').disabled=false;$('close').disabled=false;}};
$('dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault();else stop();});$('dialog').addEventListener('close',stop);
$('close').onclick=()=>{if(!busy){stop();$('dialog').close();}};$('choice').onchange=changeChoice;$('search').oninput=render;$('manual').onclick=()=>showForm(null);$('startscan').onclick=scanner;$('lookup').onclick=findCode;
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>tab(b.dataset.tab));$('backup').onclick=async()=>{try{const r=await api('/api/backup',{});notice('Sicherung gespeichert: '+r.filename);}catch(e){notice(e.message,true);}};tab('home');refresh().catch(e=>notice(e.message,true));
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('/sw.js').catch(()=>{});
"""
ICON="""<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="80" fill="#111827"/><circle cx="256" cy="256" r="172" fill="#166a55"/><circle cx="256" cy="256" r="70" fill="#111827"/><path d="M92 256h328M256 92v328" stroke="#111827" stroke-width="24"/></svg>"""
MANIFEST={"name":"Print & Pulse Lager","short_name":"P&P Lager","start_url":"/","scope":"/","display":"standalone","background_color":"#f5f6f8","theme_color":"#111827","icons":[{"src":"/icon.svg","sizes":"any","type":"image/svg+xml","purpose":"any"}]}
# Network only: no stale asset cache or offline mutations.
SW="self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));"

def prepare_lan(ip):
    # Local-only trust root and TLS server certificate. No public service/account.
    address=ipaddress.ip_address(ip)
    if address.version!=4 or not address.is_private or address.is_loopback or address.is_link_local:
        raise ValueError("Bitte die private WLAN-IP des Macs verwenden.")
    folder=DATA/"TLS";folder.mkdir(mode=0o700,exist_ok=True)
    os.chmod(folder,0o700)
    def cmd(*args):
        subprocess.run(["openssl",*args],cwd=folder,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    root_conf="""[req]
distinguished_name=dn
x509_extensions=ca
[dn]
[ca]
basicConstraints=critical,CA:TRUE,pathlen:0
keyUsage=critical,keyCertSign,cRLSign
subjectKeyIdentifier=hash
"""
    server_conf=f"""[server]
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=IP:{ip}
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid,issuer
"""
    old_umask=os.umask(0o077)
    try:
        if not (folder/"root.pem").is_file() or not (folder/"root.key").is_file():
            (folder/"root.cnf").write_text(root_conf)
            cmd("req","-x509","-newkey","rsa:2048","-nodes","-days","3650","-sha256","-subj","/CN=Print Pulse Lager Root","-config","root.cnf","-keyout","root.key","-out","root.pem")
            (folder/"ip.txt").unlink(missing_ok=True)
        cmd("x509","-in","root.pem","-outform","DER","-out","Print-Pulse-Lager-CA.cer")
        valid=(folder/"ip.txt").is_file() and (folder/"ip.txt").read_text()==ip and (folder/"server.pem").is_file() and (folder/"server.key").is_file()
        if valid:
            try:cmd("x509","-in","server.pem","-noout","-checkend","604800")
            except subprocess.CalledProcessError:valid=False
        if not valid:
            (folder/"server.cnf").write_text(server_conf)
            cmd("req","-new","-newkey","rsa:2048","-nodes","-subj",f"/CN={ip}","-keyout","server.key","-out","server.csr")
            cmd("x509","-req","-in","server.csr","-CA","root.pem","-CAkey","root.key","-set_serial","0x"+secrets.token_hex(16),"-days","365","-sha256","-extfile","server.cnf","-extensions","server","-out","server.pem")
            (folder/"ip.txt").write_text(ip)
        password_file=folder/"password.txt"
        if not password_file.is_file():password_file.write_text(secrets.token_urlsafe(18))
        password=password_file.read_text().strip()
        if len(password)<18:raise ValueError("Lokales Passwort ungültig.")
        ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.minimum_version=ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(folder/"server.pem",folder/"server.key")
        return ctx,password,folder/"Print-Pulse-Lager-CA.cer"
    finally:os.umask(old_umask)

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def reply(self,status,data,mime="application/json; charset=utf-8",challenge=False):
        if isinstance(data,(dict,list)): data=json.dumps(data,ensure_ascii=False)
        if isinstance(data,str): data=data.encode()
        self.send_response(status)
        if challenge:self.send_header("WWW-Authenticate",'Basic realm="Print Pulse Lager", charset="UTF-8"')
        self.send_header("Content-Type",mime)
        self.send_header("Content-Length",str(len(data)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("Permissions-Policy","camera=(self), microphone=()")
        self.send_header("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers();self.wfile.write(data)
    def allowed(self):
        host=self.headers.get("Host","").split(":")[0].lower()
        lan=getattr(self.server,"lan_host",None)
        if lan:
            expected="Basic "+base64.b64encode(("lager:"+self.server.lan_password).encode()).decode()
            return host==lan and hmac.compare_digest(self.headers.get("Authorization","").encode("utf-8"),expected.encode())
        return host in {"localhost","127.0.0.1"}
    def denied(self):
        if getattr(self.server,"lan_host",None) and self.headers.get("Host","").split(":")[0]==self.server.lan_host:
            return self.reply(401,{"error":"Bitte am Lager anmelden."},challenge=True)
        return self.reply(403,{"error":"Zugriff verweigert."})
    def do_GET(self):
        if not self.allowed(): return self.denied()
        path=urllib.parse.urlsplit(self.path).path
        static={"/":(HTML,"text/html"),"/style.css":(CSS,"text/css"),"/app.js":(JS,"application/javascript"),"/icon.svg":(ICON,"image/svg+xml"),"/manifest.json":(json.dumps(MANIFEST),"application/manifest+json"),"/sw.js":(SW,"application/javascript")}
        try:
            if path in static:
                data,mime=static[path];return self.reply(200,data,mime+"; charset=utf-8")
            if path=="/zxing.js":
                if not SCANNER.is_file():return self.reply(404,{"error":"Scanner nicht installiert."})
                return self.reply(200,SCANNER.read_bytes(),"application/javascript")
            if path=="/api/inventory":return self.reply(200,inventory())
            if path=="/api/history":return self.reply(200,history())
            return self.reply(404,{"error":"Nicht gefunden."})
        except (sqlite3.Error,OSError):return self.reply(503,{"error":"Datenbank oder Datei momentan nicht verfügbar."})
    def do_POST(self):
        if not self.allowed():return self.denied()
        if self.headers.get("Sec-Fetch-Site") not in (None,"same-origin","none"):
            return self.reply(403,{"error":"Ungültiger Ursprung."})
        if self.headers.get("Content-Type","").split(";")[0]!="application/json":
            return self.reply(415,{"error":"JSON erforderlich."})
        origin=self.headers.get("Origin")
        if origin and urllib.parse.urlsplit(origin).netloc!=self.headers.get("Host"):
            return self.reply(403,{"error":"Ungültiger Ursprung."})
        try:
            size=int(self.headers.get("Content-Length","0"))
            if not 1<=size<=32000:raise ValueError("Ungültige Eingabegröße.")
            self.connection.settimeout(15)
            data=json.loads(self.rfile.read(size))
            if not isinstance(data,dict):raise ValueError("Ungültige Eingabe.")
            path=urllib.parse.urlsplit(self.path).path
            if path=="/api/lookup":result=lookup(data.get("code"))
            elif path=="/api/book":result=book(data)
            elif path=="/api/action":
                if data.get("action") not in ("open","empty"):raise ValueError("Unbekannte Aktion.")
                core.filament_mutate(data);result={"ok":True}
            elif path=="/api/backup":result={"filename":backup()}
            else:return self.reply(404,{"error":"Nicht gefunden."})
            return self.reply(200,result)
        except (ValueError,TypeError,KeyError) as e:return self.reply(400,{"error":str(e)[:250]})
        except (sqlite3.Error,OSError):return self.reply(503,{"error":"Datenbank momentan nicht verfügbar. Bitte erneut versuchen."})

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--import-backup",type=Path)
    parser.add_argument("--install-scanner",action="store_true")
    parser.add_argument("--port",type=int,default=8790)
    parser.add_argument("--lan-ip",help="Private WLAN-IP für passwortgeschützten lokalen HTTPS-Zugriff")
    args=parser.parse_args()
    core.init_db()
    if args.import_backup: import_backup(args.import_backup);return
    if args.install_scanner:scanner_install();return
    print(f"Print & Pulse Lager {VERSION}: http://127.0.0.1:{args.port}",flush=True)
    lan_server=None
    with ThreadingHTTPServer(("127.0.0.1",args.port),Handler) as local:
        if args.lan_ip:
            ctx,password,cert=prepare_lan(args.lan_ip)
            lan_server=ThreadingHTTPServer((args.lan_ip,args.port),Handler)
            lan_server.lan_host=args.lan_ip;lan_server.lan_password=password
            lan_server.socket=ctx.wrap_socket(lan_server.socket,server_side=True)
            threading.Thread(target=lan_server.serve_forever,daemon=True).start()
            print(f"WLAN: https://{args.lan_ip}:{args.port}",flush=True)
            print(f"Anmeldung: lager / {password} (nicht weitergeben)",flush=True)
            print(f"iPhone-Vertrauenszertifikat: {cert}",flush=True)
        try:local.serve_forever()
        finally:
            if lan_server:lan_server.shutdown();lan_server.server_close()
if __name__=="__main__":main()
