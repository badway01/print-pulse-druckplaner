"""Regression: Max-A reset keeps permanent per-device history and CSV logs."""
import importlib.util
import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "print_pulse_druckplaner"


def module(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / (name + ".py"))
    obj = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(obj)
    return obj


monitor = module("tablet_monitor")
history = module("tablet_history")


class PeakResetTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.now = 1763986000
        self.a = "sensor.shellyplugsg3_90706948a600_leistung"
        self.b = "sensor.shellyplugsg3_80b54e287eac_leistung"

    def tearDown(self):
        self.db.close()

    def snapshot(self, wa, wb, aa, ab):
        return {
            "watts": wa + wb, "amps": aa + ab,
            "printers_measured": 2, "printers_total": 2,
            "devices": [
                {"name": "H2D", "entity": self.a, "watts": wa,
                 "amps": aa, "amps_source": "shelly", "current_entity": "sensor.a"},
                {"name": "X2D", "entity": self.b, "watts": wb,
                 "amps": ab, "amps_source": "shelly", "current_entity": "sensor.b"},
            ]
        }

    def test_total_peak_read_does_not_lock_writer(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            path = str(Path(tmp) / 'power.sqlite')
            writer = sqlite3.connect(path, timeout=0.1)
            reader = sqlite3.connect(path, timeout=0.1)
            try:
                writer.row_factory = reader.row_factory = sqlite3.Row
                writer.execute('PRAGMA journal_mode=WAL')
                monitor.record_sample(writer, self.snapshot(500., 250., 3., 1.), now=self.now)
                writer.commit()
                writer.execute('BEGIN IMMEDIATE')
                writer.execute('UPDATE pp_power_total_peak SET max_watts=900 WHERE id=1')
                reader.execute('PRAGMA query_only=ON')
                self.assertEqual(monitor.total_peak(reader)['watts'], 750.)
                writer.commit()
                self.assertEqual(monitor.total_peak(reader)['watts'], 900.)
            finally:
                reader.close()
                writer.close()

    def test_visual_load_indicators(self):
        detail=module("tablet_printer_detail")
        limits=detail.live_load_profile("H2D No1")["amps"]
        now=1000
        data=[(now-30,.8),(now-15,7.42)]
        peak=detail.live_load_indicator(data,7.42,limits,now)
        self.assertEqual(peak["tone"],"elevated")
        self.assertTrue(peak["rising"])
        self.assertEqual(peak["peak"]["value"],7.42)
        self.assertEqual(peak["peak"]["at"],now-15)
        low=detail.live_load_indicator(data,.85,limits,now)
        self.assertEqual(low["tone"],"normal")
        self.assertFalse(low["rising"])
        self.assertEqual(low["peak"]["value"],7.42)
        self.assertIsNone(detail.live_load_indicator(data,.85,limits,now+61)["peak"])
        self.assertEqual(detail.live_load_indicator([],12.1,limits,now)["tone"],"critical")
        self.assertEqual(detail.live_load_indicator([],0,limits,now)["tone"],"off")
        self.assertEqual(detail.live_load_indicator(data,7.42,limits,now,False)["tone"],"unknown")
        self.assertIsNone(detail.live_load_indicator([(now-90,.8),(now-10,7.42)],7.42,limits,now)["peak"])
        self.assertIsNone(detail.live_load_indicator([(now-30,.8),(now-20,None),(now-10,7.42)],7.42,limits,now)["peak"])
        detail.ensure(self.db)
        device={"name":"H2D No1","kind":"printer","entity":self.a,"watts":180,"amps":.8,"amps_source":"shelly"}
        detail.record(self.db,{"devices":[device]},now-30)
        device.update(watts=1650,amps=7.42)
        detail.record(self.db,{"devices":[device]},now-15)
        device.update(watts=185,amps=.85)
        indicators=detail.live_load_indicators(self.db,device,now)
        self.assertEqual(indicators["watts"]["peak"]["value"],1650)
        self.assertEqual(indicators["amps"]["peak"]["value"],7.42)
        self.assertEqual(indicators["amps"]["tone"],"normal")
        self.assertFalse(indicators["amps"]["rising"])

    def test_partial_zero_is_not_total_zero(self):
        power=module("power_monitor")
        state={"state":"0","attributes":{"unit_of_measurement":"W","device_class":"power"}}
        settings={"bindings":{"A":"sensor.a","B":"sensor.b"},"registry":[{"name":"A","kind":"other"},{"name":"B","kind":"other"}],"warning_w":2500,"critical_w":3200,"ntfy_topic":""}
        self.assertIsNone(power.snapshot({"sensor.a":state},settings)["watts"])
        self.assertEqual(power.snapshot({"sensor.a":state,"sensor.b":state},settings)["watts"],0)

    def test_connection_outage(self):
        self.assertIsNone(monitor.observe_connection(self.db,False,1000))
        self.assertIsNone(monitor.observe_connection(self.db,False,1119))
        self.assertEqual(monitor.observe_connection(self.db,False,1120),1000)
        monitor.mark_connection_alert(self.db,1000)
        self.assertIsNone(monitor.observe_connection(self.db,False,1150))
        monitor.observe_connection(self.db,True,1160)
        self.assertEqual(monitor.connection_events(self.db),[{"started":1000,"ended":1160,"notified":1}])
        self.assertFalse(monitor.has_live_power({"devices":[{"watts":None,"amps":None}]}))
        self.assertTrue(monitor.has_live_power({"devices":[{"watts":0,"amps":0}]}))

    def test_temperature_diagnostics_and_history(self):
        from datetime import datetime, timezone
        now=int(datetime(2026,1,1,tzinfo=timezone.utc).timestamp())
        prefix="sensor.shellyplugsg3_abcdefabcdef_"
        device={"name":"Test","entity":prefix+"power","watts":100,"amps":.5,"amps_source":"shelly","switch_state":"off"}
        def sensor(value,cls,unit=None):
            return {"state":str(value),"attributes":{"device_class":cls,"unit_of_measurement":unit}}
        states={prefix+"temperatur":sensor(46.8,"temperature","°C"),
                prefix+"signalstarke":sensor(-54,"signal_strength","dBm"),
                prefix+"betriebszeit":sensor("2025-12-31T12:00:00+00:00","uptime")}
        diag=monitor.shelly_diagnostics(device,states)
        self.assertEqual((diag["temperature"],diag["rssi"]),(46.8,-54))
        self.assertIsNotNone(diag["boot_at"])
        self.assertEqual(monitor.record_shelly_health(self.db,[device],states,lambda d:"Aus",now),[])
        states[prefix+"temperatur"]["state"]="76"
        alerts=monitor.record_shelly_health(self.db,[device],states,lambda d:"Kalibriert",now+300)
        self.assertEqual(alerts[0]["level"],3)
        monitor.mark_shelly_temperature_alert(self.db,alerts[0])
        self.assertEqual(monitor.record_shelly_health(self.db,[device],states,lambda d:"Kalibriert",now+315),[])
        states[prefix+"temperatur"]["state"]="86"
        states[prefix+"betriebszeit"]["state"]="2026-01-01T00:05:00+00:00"
        alerts=monitor.record_shelly_health(self.db,[device],states,lambda d:"Heizt",now+600)
        self.assertEqual(alerts[0]["level"],4)
        h=monitor.shelly_health(self.db,device,states,"24h",now+600)
        self.assertEqual(h["peak"]["temperature"],86)
        self.assertEqual(h["peak"]["phase"],"Heizt")
        self.assertEqual(h["restarts_30d"],1)
        self.assertEqual(len(h["series"]),3)
        monitor.reset_shelly_temperature(self.db,device,now+601)
        h=monitor.shelly_health(self.db,device,states,"24h",now+601)
        self.assertIsNone(h["peak"])
        self.assertEqual(len(h["series"]),3)
        self.assertEqual(h["max_24h"],86)
        self.assertIsNone(monitor.shelly_diagnostics({"entity":prefix+"power","switch_entity":"switch.shellyplugsg3_abcdefabcdea"},states)["temperature"])

    def test_consumption_overview_reused_socket_and_missing_values(self):
        from datetime import datetime
        now=int(datetime(2026,11,29,12,0,tzinfo=history.TZ).timestamp())
        sample={"devices":[{"name":"A1","entity":self.a,"kind":"printer","watts":240,"amps":1,"amps_source":"shelly"}]}
        history.record_sample(self.db,sample,now=now-7200)
        sample["devices"][0].update(name="H2D",watts=120,amps=.5)
        history.record_sample(self.db,sample,now=now-3600)
        sample["devices"][0].update(watts=0,amps=0)
        history.record_sample(self.db,sample,now=now-1800)
        devices=sample["devices"]+[{"name":"X2D","entity":self.b,"kind":"printer"}]
        data=history.overview_statistics(self.db,devices,[{"from":"2026-01-01","rate":.4}],now)
        self.assertEqual(data["devices"]["H2D"]["avg_amps"],.25)
        self.assertEqual(data["devices"]["H2D"]["today_kwh"],.0005)
        self.assertIsNone(data["devices"]["X2D"]["today_kwh"])
        for period in ("today","week","month"):
            result=data["periods"][period]
            self.assertAlmostEqual(result["kwh"],.0005)
            self.assertAlmostEqual(result["cost"],.0002)
            self.assertEqual((result["measured"],result["expected"]),(1,2))
        states={"sensor.shellyplugsg3_abcdefabcdef_temperature":{"state":"42","attributes":{"device_class":"temperature","unit_of_measurement":"°C"}}}
        self.assertEqual(monitor.shelly_temperature({"entity":"sensor.shellyplugsg3_abcdefabcdef_power"},states),42)
        self.assertIsNone(monitor.shelly_temperature({"entity":"sensor.other"},states))

    def test_shared_costs_for_all_devices_across_tariff_change(self):
        from datetime import datetime
        now=int(datetime(2027,1,1,12,tzinfo=history.TZ).timestamp())
        before=int(datetime(2026,12,31,12,tzinfo=history.TZ).timestamp())
        devices=[{"name":"Printer","entity":self.a,"kind":"printer","watts":1200},
                 {"name":"Fridge","entity":self.b,"kind":"other","watts":600}]
        for at in (before,now-3600):
            history.record_sample(self.db,{"devices":devices},now=at)
        tariffs=[{"from":"2026-01-01","rate":.39},{"from":"2027-01-01","rate":.2879}]
        result=history.overview_statistics(self.db,devices,tariffs,now,include_year=True)
        for name,kwh in (("Printer",.005),("Fridge",.0025)):
            self.assertAlmostEqual(result["devices"][name]["today_cost"],kwh*.2879)
            self.assertAlmostEqual(result["devices"][name]["energies"]["week"]["cost"],kwh*(.39+.2879))
            self.assertAlmostEqual(result["devices"][name]["energies"]["year"]["cost"],kwh*.2879)
        self.assertAlmostEqual(result["groups"]["today"]["other"]["cost"],.0025*.2879)
        self.assertAlmostEqual(result["periods"]["today"]["cost"],.005*.2879)

    def test_reset_preserves_history_and_watt_peak(self):
        first = self.snapshot(500., 250., 3.250, 1.600)
        monitor.record_sample(self.db, first, now=self.now)
        history.record_sample(self.db, first, now=self.now)
        old_watts = monitor.total_peak(self.db)
        self.assertEqual(old_watts["watts"], 750.)
        self.assertAlmostEqual(monitor.total_amps_peak(self.db)["amps"], 4.85)
        devices = first["devices"]
        result = monitor.reset_all_amperes(self.db, devices, now=self.now+2)
        self.assertTrue(result["ok"])
        self.assertEqual(result["reset_count"], 2)
        self.assertIsNone(monitor.total_amps_peak(self.db))
        self.assertNotIn("max_amps", monitor.device_peaks(self.db)[self.a])
        self.assertEqual(monitor.device_peaks(self.db)[self.a]["max_watts"],500.)
        self.assertEqual(monitor.total_peak(self.db), old_watts)
        audit = monitor.peak_reset_history(self.db)
        self.assertEqual(len(audit), 3)
        self.assertEqual({x["name"] for x in audit},
                         {"H2D", "X2D", "Strompeak gesamt"})
        self.assertAlmostEqual(next(x["previous_amps"] for x in audit
                                    if x["name"] == "H2D"), 3.25)

        newer = self.snapshot(140., 90., 0.550, 0.410)
        monitor.record_sample(self.db, newer, now=self.now+15)
        history.record_sample(self.db, newer, now=self.now+15)
        self.assertAlmostEqual(monitor.device_peaks(self.db)[self.a]["max_amps"], 0.55)
        self.assertAlmostEqual(monitor.total_amps_peak(self.db)["amps"], 0.96)
        self.assertEqual(monitor.total_peak(self.db), old_watts)
        rows = history.collect(self.db, "day", now=self.now+30)
        h2d = next(x for x in rows if x["device_key"] == self.a)
        self.assertEqual(h2d["amps_max"], 3.25)  # original sample remains
        csv = history.export_csv(self.db, "day", now=self.now+30).decode("utf-8-sig")
        self.assertIn("Max-A-Reset", csv)
        self.assertIn("3,250", csv)
        self.assertIn("Strompeak gesamt", csv)
        self.assertIn("Messwerte", csv)

    def test_total_amps_peak_uses_available_real_sensors(self):
        sample = self.snapshot(100., 200., .5, 2.)
        sample["devices"].append({"name":"Offline","entity":"sensor.offline","amps":None,"amps_source":"unavailable","watts":None})
        sample["devices"].append({"name":"Unassigned","entity":"","amps":None,"amps_source":"unavailable","watts":None})
        sample["devices"][1]["amps_source"]="calculated"
        monitor.record_sample(self.db,sample,now=self.now)
        peak=monitor.total_amps_peak(self.db)
        self.assertEqual((peak["amps"],peak["measured"],peak["expected"]),(.5,1,4))
        sample["devices"][0]["amps"]=3.
        monitor.record_sample(self.db,sample,now=self.now+15)
        self.assertEqual(monitor.total_amps_peak(self.db)["amps"],3.)
        sample["devices"][0]["amps"]=None
        sample["devices"][0]["amps_source"]="unavailable"
        monitor.record_sample(self.db,sample,now=self.now+30)
        self.assertEqual(monitor.total_amps_peak(self.db)["amps"],3.)
        monitor.reset_all_amperes(self.db,sample["devices"],now=self.now+31)
        self.assertIsNone(monitor.total_amps_peak(self.db))
        monitor.record_sample(self.db,sample,now=self.now+45)
        self.assertIsNone(monitor.total_amps_peak(self.db))
        sample["devices"][0]["amps"]=0.
        sample["devices"][0]["amps_source"]="shelly"
        monitor.record_sample(self.db,sample,now=self.now+60)
        self.assertEqual(monitor.total_amps_peak(self.db)["amps"],0.)

    def test_24h_average_is_real_observed_current_and_survives_peak_reset(self):
        first = self.snapshot(100., 200., 1.25, 2.75)  # 4.0 A total
        monitor.record_sample(self.db, first, now=self.now)
        mean = monitor.average_amps_24h(self.db, now=self.now + 1)
        self.assertEqual(mean["amps"], 4.0)
        self.assertEqual(mean["samples"], 1)
        # Partially unavailable: no misleading zeros or W/230 fallbacks.
        unavailable = self.snapshot(80., 90., 0.4, 0.6)
        unavailable["devices"][1]["amps_source"] = "calculated"
        monitor.record_sample(self.db, unavailable, now=self.now + 15)
        mean = monitor.average_amps_24h(self.db, now=self.now + 16)
        self.assertEqual(mean["amps"], 4.0)
        self.assertEqual(mean["samples"], 1)
        second = self.snapshot(90., 120., 2.0, 4.0)  # 6.0 A
        monitor.record_sample(self.db, second, now=self.now + 30)
        mean = monitor.average_amps_24h(self.db, now=self.now + 31)
        self.assertEqual(mean["amps"], 5.0)
        self.assertEqual(mean["samples"], 2)
        monitor.reset_all_amperes(self.db, second["devices"], now=self.now + 33)
        self.assertEqual(monitor.average_amps_24h(self.db, now=self.now + 34), mean)
        # A new measurement after reset belongs to the average, regardless of peak reset.
        third = self.snapshot(50., 50., 0.5, 1.5)  # 2.0 A
        monitor.record_sample(self.db, third, now=self.now + 45)
        self.assertEqual(monitor.average_amps_24h(self.db, now=self.now + 46)["amps"], 4.0)

    def test_24h_average_migrates_existing_watt_history(self):
        # Simulates v0.13.89 before the first 0.13.90 average-current sample.
        self.db.execute("""CREATE TABLE pp_power_history
            (at INTEGER PRIMARY KEY, watts REAL, measured INTEGER NOT NULL,
             expected INTEGER NOT NULL)""")
        self.db.execute("INSERT INTO pp_power_history VALUES (?,?,?,?)",
                        (self.now-60, 420., 2, 2))
        self.assertIsNone(monitor.average_amps_24h(self.db, now=self.now))
        snapshot = self.snapshot(200., 100., 1.0, 1.0)
        monitor.record_sample(self.db, snapshot, now=self.now)
        mean = monitor.average_amps_24h(self.db, now=self.now)
        self.assertEqual(mean["samples"], 1)
        self.assertEqual(mean["amps"], 2.0)
        before = self.db.execute("SELECT watts FROM pp_power_history WHERE at=?",
                                 (self.now-60,)).fetchone()
        self.assertEqual(before["watts"], 420.)

    def test_history_includes_real_amps_and_keeps_missing_samples(self):
        first = self.snapshot(100., 200., 1.25, 2.75)
        monitor.record_sample(self.db, first, now=self.now)
        missing = self.snapshot(80., 90., 0.4, 0.6)
        missing["devices"][1]["amps_source"] = "calculated"
        monitor.record_sample(self.db, missing, now=self.now+15)
        monitor.record_sample(self.db, self.snapshot(0.,0.,0.,0.), now=self.now+30)
        for minutes in (15,60,180,1440):
            rows=monitor.history(self.db,minutes,now=self.now+31)
            self.assertEqual([r["watts"] for r in rows],[300.,170.,0.])
            self.assertEqual([r["amps"] for r in rows],[4.,None,0.])
            self.assertEqual([r["amps_observed"] for r in rows],[4.,.4,0.])
            self.assertEqual([r["amps_complete"] for r in rows],[True,False,True])
            self.assertEqual([r["amps_count"] for r in rows],[2,1,2])
        self.assertEqual(monitor.history(self.db,15,now=self.now-1),[])

    def test_partial_history_excludes_estimates_and_missing_devices(self):
        s=self.snapshot(100.,200.,.5,2.)
        s["devices"].append({"name":"Unzugeordnet","entity":"","amps":None,
                             "amps_source":"unavailable","watts":None})
        s["printers_total"]=3
        monitor.record_sample(self.db,s,now=self.now)
        row=monitor.history(self.db,15,now=self.now+1)[0]
        self.assertIsNone(row["amps"])
        self.assertEqual(row["amps_observed"],2.5)
        self.assertEqual((row["amps_count"],row["amps_expected"]),(2,3))
        self.assertFalse(row["amps_complete"])
        self.assertIsNone(monitor.average_amps_24h(self.db,now=self.now+1))

    def test_history_does_not_skip_short_peaks_in_24h(self):
        monitor.ensure_24h_current_column(self.db)
        self.db.executemany(
            "INSERT INTO pp_power_history(at,watts,measured,expected,amps) VALUES(?,?,?,?,?)",
            [(self.now+i*15, 900. if i==511 else 10.,2,2,4. if i==511 else .1)
             for i in range(1100)])
        rows=monitor.history(self.db,1440,now=self.now+1100*15)
        self.assertEqual(len(rows),1100)
        self.assertEqual(rows[511]["amps"],4.)
        self.assertEqual(rows[511]["watts"],900.)

    def test_single_metric_resets_do_not_affect_other_device_or_total(self):
        reading=self.snapshot(500.,250.,3.25,1.6)
        monitor.record_sample(self.db,reading,now=self.now)
        history.record_sample(self.db,reading,now=self.now)
        a,b=reading["devices"]
        original_total=monitor.total_amps_peak(self.db)
        original_watts_total=monitor.total_peak(self.db)
        original_b=monitor.shared_peak_cards(self.db,self.b)
        prior=monitor.reset_device_metric(self.db,a,"amps",now=self.now+1)
        self.assertEqual(prior["value"],3.25)
        cards=monitor.shared_peak_cards(self.db,self.a)
        self.assertIsNone(cards["amps"]["value"])
        self.assertEqual(cards["watts"]["value"],500.)
        self.assertEqual(monitor.shared_peak_cards(self.db,self.b),original_b)
        self.assertEqual(monitor.total_amps_peak(self.db),original_total)
        self.assertEqual(monitor.total_peak(self.db),original_watts_total)
        monitor.record_sample(self.db,self.snapshot(100.,50.,.6,.3),now=self.now+15)
        self.assertAlmostEqual(monitor.shared_peak_cards(self.db,self.a)["amps"]["value"],.6)
        monitor.reset_device_metric(self.db,a,"watts",now=self.now+16)
        cards=monitor.shared_peak_cards(self.db,self.a)
        self.assertIsNone(cards["watts"]["value"])
        self.assertAlmostEqual(cards["amps"]["value"],.6)
        self.assertEqual(monitor.shared_peak_cards(self.db,self.b),original_b)
        self.assertEqual(monitor.total_amps_peak(self.db),original_total)
        old=next(r for r in history.collect(self.db,"day",now=self.now+17)
                 if r["device_key"]==self.a)
        self.assertEqual(old["watts_max"],500.)
        self.assertEqual(old["amps_max"],3.25)

    def test_fallback_peak_is_independent_of_watts_reset(self):
        data=self.snapshot(230.,100.,1.,.5)
        data["devices"][0]["amps_source"]="calculated"
        monitor.record_sample(self.db,data,now=self.now)
        a=data["devices"][0]
        self.assertEqual(monitor.shared_peak_cards(self.db,self.a)["amps"]["value"],1.)
        monitor.reset_device_metric(self.db,a,"amps",now=self.now+1)
        self.assertIsNone(monitor.shared_peak_cards(self.db,self.a)["amps"]["value"])
        self.assertEqual(monitor.shared_peak_cards(self.db,self.a)["watts"]["value"],230.)
        data["devices"][0]["watts"]=46.
        data["devices"][0]["amps"]=.2
        monitor.record_sample(self.db,data,now=self.now+15)
        self.assertEqual(monitor.shared_peak_cards(self.db,self.a)["amps"]["value"],.2)
        monitor.reset_device_metric(self.db,a,"watts",now=self.now+16)
        self.assertEqual(monitor.shared_peak_cards(self.db,self.a)["amps"]["value"],.2)

    def test_consumer_history_uses_measured_values(self):
        data=self.snapshot(69.,0.,.314,0.)
        history.record_sample(self.db,data,now=self.now)
        stats=history.consumer_detail(self.db,self.a,"24h",now=self.now+15,tariff=.3)
        self.assertEqual(stats["samples"],1)
        self.assertEqual(stats["summary"]["watts_avg"],69.)
        self.assertAlmostEqual(stats["summary"]["amps_avg"],.314)
        self.assertAlmostEqual(stats["summary"]["energy_est_kwh"],69*15/3600000)
        self.assertEqual(stats["summary"]["amps_direct_pct"],100)
        empty=history.consumer_detail(self.db,"sensor.missing","24h",now=self.now+15)
        self.assertIsNone(empty["summary"]["watts_avg"])
        self.assertIsNone(empty["energies"]["today"]["kwh"])

    def test_repeat_reset_keeps_first_audit(self):
        first = self.snapshot(200.,100.,0.8,0.6)
        monitor.record_sample(self.db,first,now=self.now)
        monitor.reset_all_amperes(self.db,first["devices"],now=self.now+2)
        second = self.snapshot(100.,100.,0.4,0.4)
        monitor.record_sample(self.db,second,now=self.now+20)
        monitor.reset_all_amperes(self.db,second["devices"],now=self.now+22)
        logs = monitor.peak_reset_history(self.db)
        self.assertEqual(len(logs),6)
        self.assertEqual(len({x["batch_id"] for x in logs}),2)
        self.assertEqual(sum(x["scope"]=="overall" for x in logs),2)


if __name__ == "__main__":
    unittest.main()
