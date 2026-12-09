"""Persistent compact electrical history & CSV exports for the HA tablet monitor.

Unlike the 24h chart, this keeps real per-device W/A samples aggregated at
5 minutes for 10 days and at one hour for 400 days. The export groups them
further so even a year's data is compact enough to upload for analysis.
"""
import csv
import io
import math
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Europe/Berlin")
TOTAL = "__gesamt__"
PERIODS = {
    "day": (86400, 300, "1-Tag"),
    "week": (7 * 86400, 900, "7-Tage"),
    "month": (30 * 86400, 3600, "30-Tage"),
    "year": (365 * 86400, 86400, "365-Tage"),
}
SCHEMAS = {
    300: "pp_power_trend_5m",
    3600: "pp_power_trend_1h",
}
HEADERS = [
    "zeitraum", "intervall_start", "intervall_ende",
    "geraet", "sensor_entitaet",
    "watt_mittel", "watt_max", "ampere_mittel", "ampere_max",
    "energie_geschaetzt_kwh",
    "leistungswerte", "messintervalle", "abdeckung_prozent",
    "ampere_direkt_prozent", "drucker_erfasst_mittel",
    "drucker_erwartet_mittel",
    "datensatztyp", "max_a_vor_reset", "max_a_alter_messzeitpunkt",
    "max_a_reset_zeitpunkt", "max_a_peak_herkunft",
]


def ensure(db):
    for name in SCHEMAS.values():
        db.execute(f"""CREATE TABLE IF NOT EXISTS {name}(
            bucket INTEGER NOT NULL,
            device_key TEXT NOT NULL,
            device_name TEXT NOT NULL,
            samples INTEGER NOT NULL,
            watts_count INTEGER NOT NULL,
            watts_sum REAL NOT NULL,
            watts_max REAL NOT NULL,
            amps_count INTEGER NOT NULL,
            amps_sum REAL NOT NULL,
            amps_max REAL NOT NULL,
            amps_direct_count INTEGER NOT NULL,
            energy_est_kwh REAL NOT NULL,
            measured_sum INTEGER NOT NULL,
            expected_sum INTEGER NOT NULL,
            PRIMARY KEY(bucket,device_key)
        )""")


def _number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value) if math.isfinite(value) and value >= 0 else None


def record_sample(db, snapshot, now=None):
    """Append the current monitored snapshot to the compact 5m and 1h series.

    Values come from exactly the same HA snapshot as the safety monitor. Missing
    measurements never become a zero average. No extrapolation over downtime.
    """
    now = int(time.time() if now is None else now)
    ensure(db)
    rows = [{
        "name": "GESAMT",
        "entity": TOTAL,
        "watts": snapshot.get("watts"),
        "amps": snapshot.get("amps"),
        "amps_source": snapshot.get("amps_source"),
        "measured": snapshot.get("printers_measured", 0),
        "expected": snapshot.get("printers_total", 0),
    }]
    rows.extend(snapshot.get("devices") or [])
    for row in rows:
        if not isinstance(row, dict):
            continue
        name = str(row.get("name") or "Unbenannt")[:70]
        entity = str(row.get("entity") or "")[:170]
        key = str(row.get("history_key") or entity) if entity else "nicht-zugeordnet:" + name
        watts = _number(row.get("watts"))
        amps = _number(row.get("amps"))
        watts_count = int(watts is not None)
        amps_count = int(amps is not None)
        measured = (max(0, int(row.get("measured") or 0))
                    if entity == TOTAL else watts_count)
        expected = (max(0, int(row.get("expected") or 0))
                    if entity == TOTAL else 1)
        direct = int(amps_count and row.get("amps_source") == "shelly")
        # Approximation: one 15-second reading represents 15 seconds, never
        # the entire gap if HA or the add-on was unavailable.
        energy = (watts or 0.0) * 15 / 3600000
        for interval, table in SCHEMAS.items():
            start = (now // interval) * interval
            db.execute(f"""INSERT INTO {table}(
                bucket,device_key,device_name,samples,watts_count,watts_sum,
                watts_max,amps_count,amps_sum,amps_max,amps_direct_count,
                energy_est_kwh,measured_sum,expected_sum)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(bucket,device_key) DO UPDATE SET
                    device_name=excluded.device_name,
                    samples=samples+excluded.samples,
                    watts_count=watts_count+excluded.watts_count,
                    watts_sum=watts_sum+excluded.watts_sum,
                    watts_max=MAX(watts_max,excluded.watts_max),
                    amps_count=amps_count+excluded.amps_count,
                    amps_sum=amps_sum+excluded.amps_sum,
                    amps_max=MAX(amps_max,excluded.amps_max),
                    amps_direct_count=amps_direct_count+excluded.amps_direct_count,
                    energy_est_kwh=energy_est_kwh+excluded.energy_est_kwh,
                    measured_sum=measured_sum+excluded.measured_sum,
                    expected_sum=expected_sum+excluded.expected_sum""",
                (start,key,name,1,watts_count,watts or 0.0,watts or 0.0,
                 amps_count,amps or 0.0,amps or 0.0,direct,energy,
                 measured,expected))
    # Retain fine data for ten days and hourly history for > one year.
    # Cleanup at most every five minutes.
    if now % 300 < 16:
        db.execute("DELETE FROM pp_power_trend_5m WHERE bucket<?",
                   (now - 10 * 86400,))
        db.execute("DELETE FROM pp_power_trend_1h WHERE bucket<?",
                   (now - 400 * 86400,))


def _local_midnight(timestamp):
    date = datetime.fromtimestamp(timestamp, TZ).date()
    return int(datetime(date.year, date.month, date.day,
                        tzinfo=TZ).timestamp())


def overview_statistics(db, devices, tariffs, now=None, include_year=False):
    """Calendar-period estimates from stored samples; never fill missing time.

    Match current device name AND history key, so a reused socket does not
    include old device-labelled buckets. A mixed reassignment bucket cannot
    be separated retrospectively.
    """
    now = int(time.time() if now is None else now)
    ensure(db)
    local = datetime.fromtimestamp(now, TZ)
    midnight = local.replace(hour=0, minute=0, second=0, microsecond=0)
    starts = {"today": int(midnight.timestamp()),
              "week": int((midnight-timedelta(days=midnight.weekday())).timestamp()),
              "month": int(midnight.replace(day=1).timestamp())}
    if include_year:
        starts["year"] = int(midnight.replace(month=1, day=1).timestamp())
    active = {(d.get("history_key") or d.get("entity"), d["name"]): d
              for d in devices if d.get("entity")}
    stats = {d["name"]: {"avg_amps": None, "avg_estimated": False,
                         "avg_samples": 0, "today_kwh": None, "today_cost": None, "energies": {}} for d in devices}
    periods = {k: {"rows": [], "kwh": None, "cost": None} for k in starts}
    groups = {}
    # The first partial 5-minute bucket may include <5 min before the 24h window.
    for row in db.execute("""SELECT device_key,device_name,SUM(amps_count) AS n,
            SUM(amps_sum) AS a,SUM(amps_direct_count) AS direct
            FROM pp_power_trend_5m WHERE bucket>=? AND bucket<=?
            GROUP BY device_key,device_name""", ((now-86400)//300*300,now)):
        if (row["device_key"],row["device_name"]) in active and row["n"]:
            stats[row["device_name"]].update(avg_amps=round(row["a"]/row["n"],3),
                avg_estimated=row["direct"]<row["n"],avg_samples=row["n"])
    for period,start in starts.items():
        table = SCHEMAS[300 if period=="today" else 3600]
        acc = {}
        for row in db.execute(f"""SELECT bucket,device_key,device_name,watts_count,energy_est_kwh
                FROM {table} WHERE bucket>=? AND bucket<=? AND watts_count>0
                ORDER BY bucket""", (start,now)):
            device = active.get((row["device_key"],row["device_name"]))
            if not device:
                continue
            name=device["name"]
            item=acc.setdefault(name,{"name":name,"kwh":0.0,"cost":0.0,"hours":0.0})
            energy=row["energy_est_kwh"]
            item["kwh"]+=energy
            item["hours"]+=row["watts_count"]*15/3600
            day=datetime.fromtimestamp(row["bucket"],TZ).date().isoformat()
            rate=next((x["rate"] for x in reversed(tariffs) if x["from"]<=day),None)
            if rate is None:
                item["cost"]=None
            elif item["cost"] is not None:
                item["cost"]+=energy*rate
        rows=[]
        for d in devices:
            entry=acc.get(d["name"])
            stats[d["name"]]["energies"][period] = {
                "kwh": entry["kwh"] if entry else None,
                "cost": entry["cost"] if entry else None,
                "measured_hours": entry["hours"] if entry else 0,
            }
            if period=="today" and entry:
                stats[d["name"]]["today_kwh"]=round(entry["kwh"],4)
                stats[d["name"]]["today_cost"]=entry["cost"]
            if d.get("kind")=="printer":
                rows.append(entry or {"name":d["name"],"kwh":None,"cost":None,"hours":0})
        measured=[x for x in rows if x["kwh"] is not None]
        total=sum(x["kwh"] for x in measured) if measured else None
        cost=(sum(x["cost"] for x in measured)
              if measured and all(x["cost"] is not None for x in measured) else None)
        periods[period]={"rows":sorted(rows,key=lambda x:-(x["kwh"] if x["kwh"] is not None else -1)),
                         "kwh":total,"cost":cost,"measured":len(measured),"expected":len(rows)}
        groups[period] = {}
        for group, members in (
            ("printers", [d for d in devices if d.get("kind")=="printer"]),
            ("other", [d for d in devices if d.get("kind")=="other"]),
        ):
            values=[stats[d["name"]]["energies"][period] for d in members]
            valid=[x for x in values if x["kwh"] is not None]
            groups[period][group]={
                "kwh":sum(x["kwh"] for x in valid) if valid else None,
                "cost":sum(x["cost"] for x in valid) if valid and all(x["cost"] is not None for x in valid) else None,
                "measured":len(valid),"expected":len(values),
            }
    return {"devices":stats,"periods":periods,"groups":groups}


def collect(db, period, now=None):
    if period not in PERIODS:
        raise ValueError("Ungültiger Exportzeitraum.")
    now = int(time.time() if now is None else now)
    duration, spacing, _ = PERIODS[period]
    source_interval = 300 if period in ("day","week") else 3600
    table = SCHEMAS[source_interval]
    ensure(db)
    start = now - duration
    start_bucket = start // source_interval * source_interval
    data = db.execute(f"""SELECT * FROM {table}
        WHERE bucket>=? AND bucket<=?
        ORDER BY bucket,device_name""",
        (start_bucket, now)).fetchall()
    grouped = {}
    for row in data:
        timestamp = row["bucket"]
        bucket = (_local_midnight(timestamp) if period == "year"
                  else timestamp // spacing * spacing)
        key = (bucket, row["device_key"])
        obj = grouped.get(key)
        if obj is None:
            obj = {
                "bucket": bucket,
                "device_key": row["device_key"],
                "device_name": row["device_name"],
                "samples": 0,
                "watts_count": 0, "watts_sum": 0.0, "watts_max": 0.0,
                "amps_count": 0, "amps_sum": 0.0, "amps_max": 0.0,
                "amps_direct_count": 0, "energy_est_kwh": 0.0,
                "measured_sum": 0, "expected_sum": 0,
            }
            grouped[key] = obj
        obj["device_name"] = row["device_name"]
        for field in ("samples","watts_count","amps_count","amps_direct_count",
                      "measured_sum","expected_sum"):
            obj[field] += row[field]
        for field in ("watts_sum","amps_sum","energy_est_kwh"):
            obj[field] += row[field]
        for field in ("watts_max","amps_max"):
            obj[field] = max(obj[field], row[field])
    return sorted(grouped.values(), key=lambda r:
                  (r["bucket"],0 if r["device_key"] == TOTAL else 1,
                   r["device_name"].casefold()))


def _safe_cell(value):
    """Prevent spreadsheet-formula execution from user-editable device names."""
    text = str(value).replace("\r"," ").replace("\n"," ")
    return "'" + text if text.lstrip().startswith(("=","+","-","@")) else text


def reset_events(db, period, now=None):
    """Include permanent Max-A reset events alongside the measured trend."""
    if period not in PERIODS:
        raise ValueError("Ungültiger Exportzeitraum.")
    exists = db.execute("""SELECT 1 FROM sqlite_master
        WHERE type='table' AND name='pp_power_peak_reset_log'""").fetchone()
    if not exists:
        return []
    now = int(time.time() if now is None else now)
    return db.execute("""SELECT at,device_key,device_name,previous_amps,
        previous_source,previous_peak_at,scope
        FROM pp_power_peak_reset_log WHERE at>=? AND at<=?
        ORDER BY at,id""",(now-PERIODS[period][0],now)).fetchall()


def export_csv(db, period, now=None):
    """German Excel-compatible UTF-8 CSV, machine-readable by ChatGPT."""
    if period not in PERIODS:
        raise ValueError("Ungültiger Exportzeitraum.")
    rows = collect(db, period, now=now)
    events = reset_events(db, period, now=now)
    if not rows and not events:
        raise LookupError("Für diesen Zeitraum liegen noch keine Messdaten vor.")
    _duration, spacing, label = PERIODS[period]
    out = io.StringIO(newline="")
    writer = csv.writer(out, delimiter=";", lineterminator="\r\n")
    writer.writerow(HEADERS)
    def val(n, precision=3):
        return ("" if n is None else
                f"{n:.{precision}f}".replace(".",","))
    for row in rows:
        start = datetime.fromtimestamp(row["bucket"], TZ)
        if period == "year":
            finish = start + timedelta(days=1)
        else:
            finish = datetime.fromtimestamp(row["bucket"]+spacing, TZ)
        wc = row["watts_count"]
        ac = row["amps_count"]
        samples = row["samples"]
        coverage = (row["measured_sum"] / row["expected_sum"]*100
                    if row["expected_sum"] else None)
        if row["device_key"] != TOTAL:
            coverage = wc/samples*100 if samples else None
        direct = row["amps_direct_count"]/ac*100 if ac else None
        measured_mean = (row["measured_sum"] / samples
                         if row["device_key"] == TOTAL and samples else None)
        expected_mean = (row["expected_sum"] / samples
                         if row["device_key"] == TOTAL and samples else None)
        writer.writerow([
            label,
            start.isoformat(timespec="seconds"),
            finish.isoformat(timespec="seconds"),
            _safe_cell(row["device_name"]),
            _safe_cell(row["device_key"]),
            val(row["watts_sum"]/wc if wc else None,2),
            val(row["watts_max"] if wc else None,1),
            val(row["amps_sum"]/ac if ac else None,3),
            val(row["amps_max"] if ac else None,3),
            val(row["energy_est_kwh"],5),
            wc,samples,val(coverage,1),val(direct,1),
            val(measured_mean,2),val(expected_mean,2),
            "Messwerte","","","","",
        ])
    # Same CSV structure throughout. Peak reset events are ordinary rows with
    # an explicit dataset type so ChatGPT/Excel can filter them reliably.
    for event in events:
        stamp = datetime.fromtimestamp(event["at"], TZ).isoformat(timespec="seconds")
        previous_at = (datetime.fromtimestamp(event["previous_peak_at"], TZ)
                       .isoformat(timespec="seconds")
                       if event["previous_peak_at"] is not None else "")
        cells = [""] * len(HEADERS)
        cells[0] = label
        cells[1] = stamp
        cells[2] = stamp
        cells[3] = _safe_cell(event["device_name"])
        cells[4] = _safe_cell(event["device_key"])
        cells[16] = "Max-A-Reset"
        cells[17] = val(event["previous_amps"],3)
        cells[18] = previous_at
        cells[19] = stamp
        cells[20] = event["previous_source"] or ""
        writer.writerow(cells)
    return ("\ufeff"+out.getvalue()).encode("utf-8")


def consumer_detail(db, entity, period, now=None, tariff=None):
    """Existing per-device trend history, without inventing printer phases."""
    durations={"1h":3600,"24h":86400,"7d":7*86400,"30d":30*86400}
    if period not in durations:
        raise ValueError("Ungültiger Zeitraum.")
    now=int(time.time() if now is None else now)
    ensure(db)
    span=durations[period]
    interval=3600 if period=="30d" else 300
    table=SCHEMAS[interval]
    start=(now-span)//interval*interval
    rows=db.execute(f"""SELECT * FROM {table} WHERE device_key=? AND bucket>=?
        AND bucket<=? ORDER BY bucket""",(entity,start,now)).fetchall()
    wc=sum(r["watts_count"] for r in rows)
    ac=sum(r["amps_count"] for r in rows)
    direct=sum(r["amps_direct_count"] for r in rows)
    series=[{"at":r["bucket"],
             "watts":r["watts_sum"]/r["watts_count"] if r["watts_count"] else None,
             "amps":r["amps_sum"]/r["amps_count"] if r["amps_count"] else None}
            for r in rows]
    midnight=_local_midnight(now)
    date=datetime.fromtimestamp(now,TZ).date()
    week=date-timedelta(days=date.weekday())
    month=date.replace(day=1)
    def stamp(d):return int(datetime(d.year,d.month,d.day,tzinfo=TZ).timestamp())
    energies={}
    for key,since in (("today",midnight),("week",stamp(week)),("month",stamp(month))):
        row=db.execute("""SELECT SUM(energy_est_kwh) AS kwh,SUM(watts_count) AS n
            FROM pp_power_trend_1h WHERE device_key=? AND bucket>=? AND bucket<=?""",
            (entity,since,now)).fetchone()
        n=row["n"] or 0
        value=row["kwh"] if n else None
        energies[key]={"kwh":value,"cost":value*tariff if value is not None and tariff is not None else None,
                       "measured_hours":n*15/3600}
    return {"period":period,"updated":now,"samples":sum(r["samples"] for r in rows),
            "summary":{"watts_avg":sum(r["watts_sum"] for r in rows)/wc if wc else None,
                       "amps_avg":sum(r["amps_sum"] for r in rows)/ac if ac else None,
                       "amps_direct_pct":100*direct/ac if ac else None,
                       "energy_est_kwh":sum(r["energy_est_kwh"] for r in rows) if wc else None},
            "series":series,"series_step":interval,"energies":energies,
            "note":"Verlauf aus gespeicherten Intervallmitteln; einzelne Spitzen stehen in den Peak-Karten. Verbrauch aus erfassten 15-Sekunden-Messungen geschätzt, keine Hochrechnung von Lücken.",
            "retention":"5-Minuten-Historie bis 10 Tage, Stundenhistorie bis 400 Tage"}


def consumer_load_stats(db, entity, name, now=None):
    """Threshold-based observed load, not a component/operating-state diagnosis."""
    now=int(time.time() if now is None else now)
    limits={"kühlschrank":(5,2,"Geschätzte Kompressoraktivität"),
            "pc":(30,25,"Erhöhte PC-Gesamtlast"),
            "werkstatt zubehör":(15,10,"Erhöhte Zubehör-Gesamtlast")}
    high,low,label=limits.get(name.casefold(),(15,10,"Erhöhte Last"))
    exists=db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pp_printer_phase_samples'").fetchone()
    rows=db.execute("""SELECT at,watts FROM pp_printer_phase_samples
        WHERE device_key=? AND at>=? AND at<=? ORDER BY at""",(entity,now-86400,now)).fetchall() if exists else []
    mode=None
    last=None
    starts=0
    active=0
    base=[]
    valid=0
    for row in rows:
        at,w=row["at"],row["watts"]
        if w is None:
            mode=None;last=None
            continue
        if last is None or at-last>30:
            mode=None
        new=True if w>=high else False if w<=low else mode
        if mode is False and new is True:
            starts+=1
        if new is True:
            active+=15
        elif new is False:
            base.append(w)
        valid+=1
        mode=new
        last=at
    return {"label":label,"threshold_w":high,"release_w":low,"starts":starts if valid else None,
            "active_minutes":active/60 if valid else None,"base_w":sum(base)/len(base) if base else None,
            "measured_minutes":valid*15/60,"window_hours":24}
