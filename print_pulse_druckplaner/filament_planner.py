"""Additive, read-only planning of filament purchases from actual Etsy sales.

The planner does not change production or stock. Missing print weights default to
50 g per sold unit, but material is not assigned to a colour by guessing.
"""
import datetime as dt
import json
import math
import re
import time
import unicodedata

DEFAULT_GRAMS = 50
SHOP_START = int(dt.datetime(2025, 7, 1, tzinfo=dt.timezone.utc).timestamp())


def schema(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS pp_filament_sales(
      transaction_id TEXT PRIMARY KEY, receipt_id TEXT NOT NULL,
      listing_id TEXT NOT NULL, product_id TEXT NOT NULL DEFAULT '',
      signature TEXT NOT NULL DEFAULT '', variant_text TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL CHECK(quantity>0),
      created INTEGER NOT NULL, status TEXT NOT NULL,
      updated INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS pp_filament_sales_created ON pp_filament_sales(created);
    CREATE TABLE IF NOT EXISTS pp_filament_history_state(
      id INTEGER PRIMARY KEY CHECK(id=1),
      checked_at INTEGER NOT NULL DEFAULT 0,
      count INTEGER NOT NULL DEFAULT 0);
    """)


def record_synced(db, rows):
    """Persist regular Etsy sync before its transient transaction table expires."""
    now = int(time.time())
    for tid, rid, lid, pid, sig, qty, created, status in rows:
        if not str(tid).isdigit() or not str(rid).isdigit():
            continue
        db.execute("""INSERT INTO pp_filament_sales
          (transaction_id,receipt_id,listing_id,product_id,signature,variant_text,quantity,created,status,updated)
          VALUES (?,?,?,?,?,'',?,?,?,?)
          ON CONFLICT(transaction_id) DO UPDATE SET
          product_id=excluded.product_id,signature=excluded.signature,
          quantity=excluded.quantity,created=excluded.created,
          status=excluded.status,updated=excluded.updated""",
          (tid,rid,lid,pid,sig,qty,created,status,now))


def backfill_existing(db):
    """Recover what is still present in the regular order table on first update."""
    now = int(time.time())
    db.execute("""INSERT OR IGNORE INTO pp_filament_sales
      (transaction_id,receipt_id,listing_id,quantity,created,status,updated)
      SELECT id,receipt_id,listing_id,qty,created,status,? FROM stock_transactions
      WHERE receipt_id NOT LIKE 'LOK-%'""", (now,))


def record_history_receipt(db, receipt, signature_fn, status_fn):
    status = status_fn(receipt)
    rid = str(receipt.get('receipt_id') or '')
    if not rid.isdecimal():
        return 0
    created = int(receipt.get('create_timestamp') or receipt.get('created_timestamp') or 0)
    if created <= 0:
        return 0
    count = 0
    for tx in receipt.get('transactions') or []:
        tid, lid = str(tx.get('transaction_id') or ''), str(tx.get('listing_id') or '')
        if not tid.isdecimal() or not lid.isdecimal():
            continue
        qty = tx.get('quantity')
        if type(qty) is not int or not 1 <= qty <= 100000:
            continue
        opts = []
        for p in tx.get('variations') or []:
            name = str(p.get('formatted_name') or p.get('property_name') or '').strip()
            value = str(p.get('formatted_value') or p.get('value') or '').strip()
            if name and value:
                opts.append(name + ': ' + value)
        db.execute("""INSERT INTO pp_filament_sales
          (transaction_id,receipt_id,listing_id,product_id,signature,variant_text,quantity,created,status,updated)
          VALUES (?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(transaction_id) DO UPDATE SET
          product_id=excluded.product_id,signature=excluded.signature,
          variant_text=excluded.variant_text,quantity=excluded.quantity,
          created=excluded.created,status=excluded.status,updated=excluded.updated""",
          (tid,rid,lid,str(tx.get('product_id') or ''),
           signature_fn(tx.get('variations'), True), ' · '.join(opts),
           qty,created,status,int(time.time())))
        count += 1
    return count


def _norm(s):
    value = unicodedata.normalize('NFKD',str(s or '').casefold().replace('ß','ss'))
    return ''.join(c for c in value if c.isalnum() and not unicodedata.combining(c))


def _color_key(value):
    return _norm(re.sub(r"^\s*\d{1,3}\s*[.:-]\s*","",str(value or "")))


def _sale_options(text):
    return {_norm(k):v.strip() for chunk in re.split(r"\s+[·|]\s+",str(text or ""))
            for k,sep,v in [chunk.partition(": ")] if sep and k.strip() and v.strip()}


def _color_ids(value,filaments):
    text=_norm(value)
    key=_color_key(value)
    if not key:return []
    return [f["id"] for f in filaments if text in
            ({_norm(f.get("internal_code")),_norm(f.get("manufacturer_code"))}-{""})
            or key==_color_key(f["color"])]


def _set_size(options):
    sizes=[]
    for k,v in options.items():
        raw=str(v).casefold().replace("ß","ss")
        if k not in ("set","setgroesse","setgrosse","setanzahl","stuckzahl","anzahl","packung","menge","quantity","setsize") and not re.fullmatch(r"\d{1,2}\s*er\s*[- ]?\s*set|einzelstück",raw):
            continue
        if _norm(raw) in ("einzel","einzelstuck","einzelfigur","einzelset","single"):sizes.append(1);continue
        m=re.fullmatch(r"(\d{1,2})\s*(?:er\s*[- ]?\s*set|er|[- ]?\s*set|stück|stuck|pcs)?",raw)
        if not m or not 1<=int(m[1])<=50:return None
        sizes.append(int(m[1]))
    return sizes[0] if sizes and len(set(sizes))==1 else 1 if not sizes else None


def _learned_allocations(sale,variant_id,parts,profiles,filaments):
    """Complete sale estimates only; transfer single-colour parts conservatively."""
    if not profiles:return [],False
    opts=_sale_options(sale.get("variant_text"))
    size=_set_size(opts)
    if size is None:return [],False
    by_id={f["id"]:f for f in filaments}
    def estimate(rows,targets,variant=None):
        matching=[r for r in rows if {m["filament_id"] for m in r["grams"]}==set(targets)] if targets else []
        transfer=False
        if matching:rows=matching
        elif len(targets)==1 and rows and all(len(r["grams"])==1 for r in rows):
            rows=[r for r in rows if _norm(r["grams"][0]["material"])==_norm(by_id[targets[0]]["material"])]
            transfer=True
        elif not targets and variant and rows and all(r["variant"]==variant for r in rows):
            if len({tuple(m["filament_id"] for m in r["grams"]) for r in rows})!=1:return None
        else:return None
        if not rows:return None
        units=sum(r["units"] for r in rows)
        weights={}
        for r in rows:
            for m in r["grams"]:
                fid=targets[0] if transfer else m["filament_id"]
                weights[fid]=weights.get(fid,0)+m["grams"]*r["units"]/units
        return weights,transfer
    result={};inferred=False
    if parts:
        # Without a known variant, do not accidentally omit variant-specific parts.
        if not variant_id and any(p["variant_id"] for p in parts):return [],False
        for part in parts:
            if part["variant_id"] and part["variant_id"]!=variant_id:continue
            prop=_norm(part["quantity_property"])
            multiplier=1
            if prop:
                value=opts.get(prop,"")
                if not value:return [],False
                # Explicit component quantity rule; no guessing when a set is unclear.
                if _norm(value) in ("einzel","einzelstuck","single"):multiplier=1
                else:
                    match=re.search(r"\d+",value)
                    if not match or not 1<=int(match[0])<=50:return [],False
                    multiplier=int(match[0])
            elif size!=1:return [],False
            color=opts.get(_norm(part["property_name"]),"") if part["property_name"] else ""
            if part["property_name"] and not color:return [],False
            if not color and not part["property_name"]:
                name=_norm(part["name"])
                options=[v for k,v in opts.items() if name and name in k and any(x in k for x in ("farbe","color","colour"))]
                if len(set(options))==1 and options:color=options[0]
            if color and part["color"] and _color_key(color)!=_color_key(part["color"]):return [],False
            color=color or part["color"]
            targets=_color_ids(color,filaments)
            if len(targets)!=1:return [],False
            candidates=[r for r in profiles if r["part_id"]==part["id"]]
            exact=[r for r in candidates if _color_key(r["variant"])==_color_key(color)]
            found=estimate(exact,targets) if exact else None
            if found is None:found=estimate(candidates,targets)
            if found is None:return [],False
            weights,transfer=found
            inferred|=transfer
            for fid,g in weights.items():result[fid]=result.get(fid,0)+g*part["units"]*multiplier
    else:
        if size!=1:return [],False
        names=[v for k,v in opts.items() if any(x in k for x in ("farbe","color","colour","filament"))]
        ids=[_color_ids(v,filaments) for v in names]
        if any(len(x)!=1 for x in ids):return [],False
        targets=sorted(set(x[0] for x in ids))
        candidates=[r for r in profiles if not r["part_id"] and variant_id and r["variant"]==variant_id]
        if candidates:found=estimate(candidates,targets,variant_id)
        else:
            candidates=[r for r in profiles if not r["part_id"] and r["variant"]=="*" and len(r["grams"])==1]
            found=estimate(candidates,targets) if len(targets)==1 else None
        if found is None:return [],False
        result,inferred=found
    return [(fid,g*sale["quantity"]) for fid,g in result.items()],inferred


def _colors_from_sale(sale, filaments, static_parts):
    """Only explicit variant colour options and recorded fixed component colours."""
    names = []
    for chunk in str(sale.get('variant_text') or '').split(' · '):
        prop, sep, value = chunk.partition(': ')
        if sep and any(x in _norm(prop) for x in ('farbe','color','colour','filament')):
            names.append(value)
    for part in static_parts.get(sale['listing_id'], []):
        if not part['property_name'] and part['color']:
            names.extend([part['color']] * min(25, max(1,part['units'])))
    found = []
    for name in names:
        candidates=_color_ids(name,filaments)
        if len(candidates)==1:found.append(candidates[0])
    return found


def _profiles(db):
    profiles = {}
    for row in db.execute("""SELECT listing_id,variant_id,status,materials_json,fields_json,updated
        FROM pp_cost_profiles ORDER BY (status='approved') DESC,updated DESC"""):
        key = (row['listing_id'],row['variant_id'])
        if key in profiles:
            continue
        try:
            mats = json.loads(row['materials_json'])
            fields = json.loads(row['fields_json'])
            units = int(fields.get('batch_units') or 1)
            if not 1 <= units <= 1000 or not isinstance(mats,list):
                continue
            weights = []
            for mat in mats:
                fid = int(mat['filament_id'])
                grams = float(mat['grams'])
                if math.isfinite(grams) and 0 < grams <= 20000:
                    weights.append((fid,grams/units))
            if weights:
                profiles[key] = weights
        except (TypeError,ValueError,KeyError,OverflowError,AttributeError):
            continue
    return profiles


def _master_colours(db):
    """Safely use saved HA master/AMS colour assignments when unambiguous.

    Different printers may have different 3MF filament layouts. Reject
    conflicting assignments rather than counting unrelated loaded spools.
    """
    options={}
    for row in db.execute('SELECT listing_id,variant_id,sources_json FROM pp_master_filament_profiles'):
        ids=set()
        try:
            sources=json.loads(row['sources_json'])
            if not isinstance(sources,list):
                continue
            for source in sources:
                for sid in source.get('slots',[]):
                    if sid not in (None,''):
                        ids.add(int(sid))
        except (ValueError,TypeError,AttributeError):
            continue
        if not ids:
            continue
        key=(row['listing_id'],row['variant_id'])
        options.setdefault(key,[]).append(frozenset(ids))
    result={}
    for key,choices in options.items():
        if len(set(choices))==1:
            result[key]=list(choices[0])
    return result


def plan(db, spools=14, days=60, default_grams=DEFAULT_GRAMS):
    if type(spools) is not int or not 1 <= spools <= 100:
        raise ValueError('Bitte 1 bis 100 Spulen wählen.')
    if type(days) is not int or not 7 <= days <= 180:
        raise ValueError('Bitte 7 bis 180 Tage wählen.')
    if type(default_grams) is not int or not 5 <= default_grams <= 500:
        raise ValueError('Der Schätzwert muss zwischen 5 und 500 g liegen.')
    filaments=[dict(r) for r in db.execute('SELECT * FROM filament_spools ORDER BY brand,color')]
    by_id={f['id']:f for f in filaments}
    profiles=_profiles(db)
    master=_master_colours(db)
    parts={}
    for r in db.execute('SELECT id,listing_id,name,property_name,quantity_property,color,units,variant_id FROM pp_components'):
        parts.setdefault(r['listing_id'],[]).append(dict(r))
    items=[dict(r) for r in db.execute('SELECT id,listing_id,product_id,signature,label FROM stock_items')]
    enabled={r["id"] for r in db.execute("SELECT id FROM stock_listings WHERE components_enabled=1")}
    learned={}
    cloud=None
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pp_bambu_jobs'").fetchone():
        import importlib.util
        from pathlib import Path
        spec=importlib.util.spec_from_file_location("pp_cloud_plan",Path(__file__).with_name("bambu_history.py"))
        cloud=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cloud)
        learned=cloud.material_profiles(db, int(time.time()))
    by_listing={}
    for i in items: by_listing.setdefault(i['listing_id'],[]).append(i)
    now=int(time.time())
    cutoff=now-90*86400
    sold=[dict(r) for r in db.execute("""SELECT * FROM pp_filament_sales
       WHERE status IN ('open','shipped') AND created>=?""",(cutoff,))]
    grams_30,grams_90,open_g={}, {}, {}
    exact_g=estimated_g=unassigned_g=0.0
    sold_items=unassigned_items=0
    learned_items=transferred_items=0
    learned_g=transferred_g=0.
    learned_by_color={}
    for sale in sold:
        qty=sale['quantity']
        sold_items+=qty
        is30=sale['created']>=now-30*86400
        matches=[i for i in by_listing.get(sale['listing_id'],[])
                 if (sale['product_id'] and i['product_id']==sale['product_id'])
                 or (sale['signature'] and i['signature']==sale['signature'])]
        variant_id=matches[0]['id'] if len(matches)==1 else ''
        # A uniquely matched Etsy inventory variant also preserves the option
        # labels when a regular sync did not store human-readable variation text.
        if not sale.get("variant_text") and len(matches)==1:
            sale["variant_text"]=matches[0]["label"]
        weights = profiles.get((sale['listing_id'],variant_id)) or profiles.get((sale['listing_id'],''))
        sale_parts=parts.get(sale["listing_id"],[]) if sale["listing_id"] in enabled else []
        allocations,transfer=_learned_allocations(sale,variant_id,sale_parts,learned.get(sale["listing_id"],[]),filaments) if sale_parts or sale["listing_id"] not in enabled else ([],False)
        if allocations:
            learned_items+=qty
            total=sum(g for _,g in allocations)
            learned_g+=total
            if transfer:transferred_items+=qty;transferred_g+=total
            for fid,g in allocations:learned_by_color[fid]=learned_by_color.get(fid,0)+g
        elif weights:
            allocations=[(fid,weight*qty) for fid,weight in weights if fid in by_id]
            if len(allocations)!=len(weights):
                allocations=[]
        if allocations:
            # Learned Slicer weights are estimates, not physical measurements.
            if transfer:estimated_g+=sum(g for _,g in allocations)
            else:exact_g+=sum(g for _,g in allocations)
        else:
            colors=_colors_from_sale(sale,filaments,parts)
            if not colors:
                colors=[fid for fid in (master.get((sale['listing_id'],variant_id)) or
                    master.get((sale['listing_id'],'')) or []) if fid in by_id]
            if colors:
                # Divide the one 50g product estimate across its identified
                # materials, never count 50g once for every colour.
                total=qty*default_grams
                allocations=[(fid,total*colors.count(fid)/len(colors)) for fid in set(colors)]
                estimated_g+=total
            else:
                unassigned_g+=qty*default_grams
                unassigned_items+=qty
        for fid,grams in allocations:
            grams_90[fid]=grams_90.get(fid,0)+grams
            if is30: grams_30[fid]=grams_30.get(fid,0)+grams
            if sale['status']=='open':open_g[fid]=open_g.get(fid,0)+grams
    # Use cloud estimates as an independent signal, never add them to Etsy estimates.
    cloud_7,cloud_14,cloud_30={},{},{}
    coverage=0
    cloud_unassigned=0.
    pending={}
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pp_filament_order_lines'").fetchone():
        for r in db.execute('SELECT filament_id,SUM(quantity-received) AS qty,SUM((quantity-received)*grams) AS grams FROM pp_filament_order_lines WHERE received<quantity GROUP BY filament_id'):
            pending[r['filament_id']]=(r['qty'],r['grams'])
    if cloud is not None:
        oldest=db.execute("SELECT MIN(ended) FROM pp_bambu_jobs").fetchone()[0]
        if oldest:coverage=min(30,max(0,(now-oldest)//86400))
        for window,target in ((7,cloud_7),(14,cloud_14),(30,cloud_30)):
            for r in cloud.assigned(db,cloud.calendar_since(window,now),now):
                fid=r['filament_id']
                if fid is not None:target[fid]=target.get(fid,0)+r['grams']
                elif window==7 and not r.get('ignored'):cloud_unassigned+=r['grams']
    cart=sum(f['cart_qty'] for f in filaments)
    free=max(0,spools-cart)
    suggestions=[]
    for f in filaments:
        fid=f['id']
        recent=grams_30.get(fid,0)
        ninety=grams_90.get(fid,0)
        # Fast recent trend but never fill the shopping budget blindly.
        cloud_recent=cloud_7.get(fid,0)
        cloud_fortnight=cloud_14.get(fid,0)
        cloud_month=cloud_30.get(fid,0)
        cloud_rate=max(cloud_recent/7,cloud_fortnight/14,cloud_month/30) if coverage>=7 else 0
        forecast=max(recent/30.0,ninety/90.0,cloud_rate)*days
        committed=open_g.get(fid,0)
        required=max(forecast,committed)
        reserve=round(required*.15) if required>0 else 0
        spool_g=f.get('spool_g') or 1000
        available=(f['stock_qty']+f['open_qty']*.5)*spool_g
        pending_qty,pending_g=pending.get(fid,(0,0))
        # A registered supplier order may still be on the shopping list until receipt.
        # Count overlapping quantities only once; never assume delivery has arrived.
        planned_g=pending_g+max(0,f['cart_qty']-pending_qty)*spool_g
        deficit=max(0,required+reserve-available-planned_g)
        needed=math.ceil(deficit/spool_g) if deficit>0 else 0
        if not ninety and not committed and not f['cart_qty'] and not cloud_rate:
            continue
        suggestions.append(dict(id=fid,brand=f['brand'],material=f['material'],
          color=f['color'],color_hex=f['color_hex'],internal_code=f['internal_code'],
          stock_spools=f['stock_qty'],open_spools=f['open_qty'],cart_qty=f['cart_qty'],
          historical_g=round(ninety),recent_g=round(recent),forecast_g=round(forecast),
          learned_g=round(learned_by_color.get(fid,0)),
          cloud_7_g=round(cloud_recent),cloud_14_g=round(cloud_fortnight),cloud_30_g=round(cloud_month),
          daily_g=round(forecast/days,2),available_g=round(available),
          pending_spools=pending_qty,pending_g=round(pending_g),
          open_order_g=round(committed),reserve_g=reserve,
          needed_spools=needed,add_spools=0,deficit_g=round(deficit),
          price_cents=f['price_cents'],purchase_url=f['purchase_url']))
    suggestions.sort(key=lambda f:(-bool(f['needed_spools']),-f['deficit_g'],
                    -f['recent_g'],-f['historical_g'],f['color'].casefold()))
    for row in suggestions:
        add=min(free,row['needed_spools'])
        row['add_spools']=add
        free-=add
    checked=db.execute('SELECT checked_at,count FROM pp_filament_history_state WHERE id=1').fetchone()
    known=sum(grams_90.values())
    return {'target_spools':spools,'days':days,'default_grams':default_grams,
      'current_cart':cart,'recommended_add':sum(x['add_spools'] for x in suggestions),
      'remaining_capacity':free,'over_target':max(0,cart-spools),
      'sales_count_90':sold_items,'unassigned_count_90':unassigned_items,
      'learned_items_90':learned_items,'learned_g_90':round(learned_g),
      'transferred_items_90':transferred_items,'transferred_g_90':round(transferred_g),
      'learned_models':len(learned),
      'unassigned_g_90':round(unassigned_g),
      'exact_g_90':round(exact_g),'estimated_g_90':round(estimated_g),
      'assigned_g_90':round(known),
      'history_checked_at':checked['checked_at'] if checked else 0,
      'history_count':checked['count'] if checked else 0,
      'cloud_coverage_days':coverage,'cloud_unassigned_7_g':round(cloud_unassigned,1),'suggestions':suggestions}


def quick_forecast(db,days=14,lead=5):
    """Automatic read-only forecast, independent of the manual shopping budget."""
    p=plan(db,100,days)
    rows=[]
    for f in p["suggestions"]:
        rate=f["daily_g"]
        # Open order needs are a separate minimum, not added to forecast twice.
        reach=round(f["available_g"]/rate,1) if rate else None
        need=f["needed_spools"]
        urgent=(reach is not None and reach<=lead) or f["open_order_g"]>f["available_g"]
        if not need and not urgent:continue
        row=dict(f,reach_days=reach,urgent=urgent,
                 trend=(round((f["cloud_7_g"]/7)/(f["cloud_30_g"]/30)*100) if p["cloud_coverage_days"]>=30 and f["cloud_30_g"] else None))
        rows.append(row)
    rows.sort(key=lambda r:(not r["urgent"],r["reach_days"] if r["reach_days"] is not None else float("inf"),-r["deficit_g"],r["color"].casefold()))
    state=db.execute("SELECT checked,error,limited FROM pp_bambu_state WHERE id=1").fetchone()
    return dict(days=days,lead=lead,rows=rows,cloud_coverage_days=p["cloud_coverage_days"],
        unassigned_7_g=p["cloud_unassigned_7_g"],checked=state["checked"] if state else 0,
        cloud_error=state["error"] if state else "",limited=bool(state["limited"]) if state else False,
        total_spools=sum(r["needed_spools"] for r in rows),
        total_known_cents=sum(r["needed_spools"]*r["price_cents"] for r in rows if r["price_cents"] is not None),
        unknown_price_spools=sum(r["needed_spools"] for r in rows if r["price_cents"] is None),
        cart_snapshot={str(r["id"]):r["cart_qty"] for r in db.execute("SELECT id,cart_qty FROM filament_spools")})

def apply(db, additions, expected_cart):
    """One transaction. Existing cart selections are never cleared or reduced."""
    if type(additions) is not list or len(additions)>100:
        raise ValueError('Ungültiger Einkaufsplan.')
    if type(expected_cart) is not dict:
        raise ValueError('Einkaufsliste wurde geändert. Bitte Empfehlungen neu berechnen.')
    current={str(r['id']):r['cart_qty'] for r in db.execute('SELECT id,cart_qty FROM filament_spools')}
    if current != expected_cart:
        raise ValueError('Einkaufsliste wurde inzwischen geändert. Bitte Empfehlungen neu berechnen.')
    seen=set()
    for item in additions:
        if not isinstance(item,dict):
            raise ValueError('Ungültiger Vorschlag.')
        fid,qty=item.get('id'),item.get('qty')
        if type(fid) is not int or type(qty) is not int or not 1<=qty<=100:
            raise ValueError('Ungültige Spulenmenge.')
        if fid in seen or str(fid) not in current or current[str(fid)]+qty>999:
            raise ValueError('Doppelte oder nicht vorhandene Farbe.')
        seen.add(fid)
    for item in additions:
        db.execute('UPDATE filament_spools SET cart_qty=cart_qty+?,updated=? WHERE id=?',
                   (item['qty'],int(time.time()),item['id']))
    return {'added':sum(x['qty'] for x in additions)}
