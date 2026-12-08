"""Read-only printer status, duration units, safe mapping and absence handling."""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

BOOT=tempfile.TemporaryDirectory()
os.environ['PP_DATA_DIR']=BOOT.name
spec=importlib.util.spec_from_file_location('printer_app',Path(__file__).resolve().parents[1]/'print_pulse_druckplaner/app.py')
app=importlib.util.module_from_spec(spec)
spec.loader.exec_module(app)


def entity(name,value,unit=''):
    return {'entity_id':name,'state':str(value),'attributes':{'unit_of_measurement':unit,'friendly_name':name}}


class PrinterMonitorTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        app.DB_PATH=Path(self.temp.name)/'production.sqlite3'
        app.init_db()

    def tearDown(self):
        self.temp.cleanup()

    def test_h2d_no1_migration_and_new_meter(self):
        import json
        old_power="sensor.old_meter_power"
        old_binding={"status":"sensor.h2d_print_status"}
        with app.connect() as db:
            app.put_cfg(db,"printer_monitor_bindings",json.dumps({"H2D":old_binding}))
            app.put_cfg(db,app.tablet_monitor.REGISTRY_KEY,json.dumps({"items":[
                {"id":"h2d-old","name":"H2D","kind":"printer","enabled":True,"power_entity":old_power},
                {"id":"h2d-no2","name":"H2D No2","kind":"printer","enabled":True,"power_entity":"sensor.no2_power"}]}))
            app.put_cfg(db,app.power_monitor.CONF_KEY,json.dumps({"bindings":{"H2D":old_power,"H2D No2":"sensor.no2_power"}}))
            db.execute("INSERT INTO pp_farm_energy_config VALUES('H2D','sensor.old_energy')")
            db.execute("INSERT INTO pp_farm_energy_daily VALUES('H2D','2026-11-28',2.5,2)")
            db.execute("INSERT INTO pp_farm_events(printer,happened,result) VALUES('H2D',1000,'finished')")
        app.migrate_h2d_no1()
        app.migrate_h2d_no1()
        self.assertEqual(app.saved_printer_bindings()["H2D No1"]["status"],old_binding["status"])
        prefix="sensor.shellyplugsg3_abcdefabcdef_"
        power="sensor.keller_h2d_no1_leistung"
        switch="switch.keller_h2d_no1"
        current=prefix+"stromstarke"
        energy=prefix+"energieverbrauch"
        def state(value,cls,unit,label):
            return {"state":str(value),"attributes":{"device_class":cls,"unit_of_measurement":unit,"friendly_name":label}}
        states={power:state(13.7,"power","W","H2D No1 Leistung"),
                switch:{"state":"on"},
                current:state(.246,"current","A","H2D No1 Stromstärke"),
                energy:state(.004,"energy","kWh","H2D No1 Energieverbrauch"),
                prefix+"temperatur":state(39,"temperature","°C","H2D No1 Temperatur")}
        app.provision_h2d_no1(states)
        with app.connect() as db:
            settings=app.power_monitor.config(db,app.cfg)
            target=next(x for x in settings["registry"] if x["name"]=="H2D No1")
            self.assertEqual(target["id"],"h2d-old")
            self.assertEqual(target["power_entity"],power)
            self.assertEqual(target["current_entity"],current)
            self.assertEqual(target["switch_entity"],switch)
            self.assertEqual(db.execute("SELECT kwh FROM pp_farm_energy_daily WHERE printer='H2D No1'").fetchone()[0],2.5)
            self.assertEqual(db.execute("SELECT entity FROM pp_farm_energy_config WHERE printer='H2D No1'").fetchone()[0],energy)
            snapshot=app.tablet_monitor.enrich_currents(app.power_monitor.snapshot(states,settings),states)
            reading=next(x for x in snapshot["devices"] if x["name"]=="H2D No1")
            self.assertEqual(reading["watts"],13.7)
            self.assertEqual(reading["amps"],.246)
            self.assertEqual(app.tablet_monitor.shelly_temperature(reading,states),39)
            self.assertEqual(reading["history_key"],power)

    def test_s6_start_restores_supervisor_access_token(self):
        """Regression: bare CMD hides the Supervisor token in S6."""
        root=Path(__file__).resolve().parents[1]/'print_pulse_druckplaner'
        dockerfile=(root/'Dockerfile').read_text()
        config=(root/'config.yaml').read_text()
        self.assertIn('CMD ["/command/with-contenv", "python3"',dockerfile)
        self.assertIn('homeassistant_api: true',config)

    def test_four_printers_start_unconfigured_without_fake_values(self):
        with patch.object(app,'homeassistant_states',return_value={}):
            data=app.printer_dashboard()
        self.assertEqual(len(data['printers']),len(app.MONITOR_PRINTERS))
        self.assertTrue(all(p['state']=='setup' and p['progress'] is None for p in data['printers']))
        self.assertEqual([p['id'] for p in data['printers']],list(app.MONITOR_PRINTERS))

    def test_printer_power_uses_exact_active_registry(self):
        import json
        registry = [
            {"name":"H2D No1","kind":"printer","enabled":True,"power_entity":"sensor.old_power","current_entity":"sensor.old_current"},
            {"name":"H2D No2","kind":"printer","enabled":True,"power_entity":"sensor.new_power","current_entity":"sensor.new_current"},
            {"name":"A1","kind":"printer","enabled":False,"power_entity":"sensor.a1_power"}
        ]
        with app.connect() as db:
            app.put_cfg(db,app.tablet_monitor.REGISTRY_KEY,json.dumps({"items":registry}))
        states={}
        for name,value,unit,kind in [
            ("sensor.old_power",0,"W","power"),("sensor.old_current",0,"A","current"),
            ("sensor.new_power",69,"W","power"),("sensor.new_current",.314,"A","current"),
            ("sensor.a1_power",42,"W","power")]:
            states[name]=entity(name,value,unit)
            states[name]["attributes"]["device_class"]=kind
        with patch.object(app,"homeassistant_states",return_value=states):
            data=app.printer_dashboard()
        rows={p["id"]:p for p in data["printers"]}
        self.assertEqual(rows["H2D No1"]["power"]["watts"],0)
        self.assertEqual(rows["H2D No2"]["power"],{"watts":69,"amps":.314,"amps_source":"shelly"})
        self.assertIsNone(rows["A1"]["power"])
        del states["sensor.new_current"]
        with patch.object(app,"homeassistant_states",return_value=states):
            data=app.printer_dashboard()
        rows={p["id"]:p for p in data["printers"]}
        self.assertEqual(rows["H2D No2"]["power"]["amps_source"],"calculated")
        with patch.object(app,"homeassistant_states",side_effect=RuntimeError("Offline")):
            data=app.printer_dashboard()
        self.assertTrue(all(p["power"] is None for p in data["printers"]))

    def test_power_on_only_exact_active_unique_switch(self):
        switch = 'switch.example_printer'
        snapshot = {'devices': [{'name': 'H2D No1', 'kind': 'printer', 'switch_entity': switch}]}
        states = {switch: {'state': 'off'}}
        self.assertEqual(app.printer_switch_targets(snapshot, states), {'H2D No1': (switch, 'off')})
        duplicate = {'devices': snapshot['devices'] + [{'name': 'PC', 'kind': 'other', 'switch_entity': switch}]}
        self.assertEqual(app.printer_switch_targets(duplicate, states), {})
        self.assertEqual(app.printer_switch_targets(snapshot, {switch: {'state': 'unavailable'}}), {})
        with patch.object(app, 'printer_dashboard', return_value={'connected': True, 'printers': [{'id': 'H2D No1', 'state': 'offline'}]}), \
             patch.object(app, 'homeassistant_states', return_value=states), \
             patch.object(app, 'printer_power_snapshot', return_value=snapshot), \
             patch.dict(os.environ, {'SUPERVISOR_TOKEN': 'test'}), \
             patch.object(app.urllib.request, 'urlopen') as request:
            self.assertEqual(app.printer_power_on({'printer': 'H2D No1', 'entity_id': 'switch.other'}), {'ok': True})
            req = request.call_args.args[0]
            self.assertTrue(req.full_url.endswith('/services/switch/turn_on'))
            self.assertEqual(req.data, b'{"entity_id": "switch.example_printer"}')
        with patch.object(app, 'printer_dashboard', return_value={'connected': True, 'printers': [{'id': 'H2D No1', 'state': 'printing'}]}), \
             patch.object(app.urllib.request, 'urlopen') as request:
            with self.assertRaises(ValueError):
                app.printer_power_on({'printer': 'H2D No1'})
            request.assert_not_called()

    def test_power_on_resolves_known_and_renamed_switches(self):
        names = ('H2D No2', 'P1S Old', 'P1S New', 'Snapmaker U1', 'X2D')
        devices = [{'name': name, 'kind': 'printer',
                    'entity': 'sensor.meter_' + str(i)} for i, name in enumerate(names)]
        states = {'switch.shellyplugsg3_' + app.power_monitor.KNOWN_SHELLYS[name]: {'state': 'off'}
                  for name in names}
        snapshot = {'devices': devices}
        targets = app.printer_switch_targets(snapshot, states)
        self.assertEqual(set(targets), set(names))
        for name in names:
            self.assertEqual(targets[name], ('switch.shellyplugsg3_' + app.power_monitor.KNOWN_SHELLYS[name], 'off'))
        old = 'switch.shellyplugsg3_' + app.power_monitor.KNOWN_SHELLYS['P1S Old']
        del states[old]
        devices[1]['entity'] = 'sensor.keller_p1s_old_leistung'
        states['switch.keller_p1s_old'] = {'state': 'off'}
        self.assertEqual(app.printer_switch_targets(snapshot, states)['P1S Old'],
                         ('switch.keller_p1s_old', 'off'))
        states[old] = {'state': 'off'}
        self.assertNotIn('P1S Old', app.printer_switch_targets(snapshot, states))
        devices[1]['switch_entity'] = 'switch.keller_p1s_old'
        self.assertEqual(app.printer_switch_targets(snapshot, states)['P1S Old'],
                         ('switch.keller_p1s_old', 'off'))

    def test_known_shelly_without_meter_and_disabled_guard(self):
        name='P1S New'
        switch='switch.shellyplugsg3_'+app.power_monitor.KNOWN_SHELLYS[name]
        states={switch:{'state':'off'}}
        self.assertEqual(app.printer_switch_targets({'devices':[]},states)[name],(switch,'off'))
        self.assertNotIn(name,app.printer_switch_targets({'devices':[],'disabled_switch_names':[name]},states))
        self.assertNotIn(name,app.printer_switch_targets({'devices':[{'name':'PC','kind':'other','switch_entity':switch}]},states))

    def test_printer_power_summary_uses_current_measurements(self):
        snap={'devices':[{'name':'P1S Old'},{'name':'X2D'},{'name':'PC'}],
              'watts':170,'amps':0.9,'measured':2,'amps_real_count':1,
              'amps_estimated_count':1,'warning_w':2500,'critical_w':3200}
        with patch.object(app.tablet_monitor,'shelly_temperature',side_effect=[39,57,None]):
            summary=app.printer_power_summary(snap,{})
        self.assertEqual(summary['hottest'],'X2D')
        self.assertEqual(summary['temperature'],57)
        self.assertEqual(summary['temperature_count'],2)
        self.assertEqual(summary['device_count'],3)
        self.assertEqual(summary['watts'],170)
        self.assertEqual(summary['amps_estimated_count'],1)

    def test_two_h2d_devices_discovered_separately(self):
        states={x['entity_id']:x for x in (
            entity('sensor.keller_h2d_druckstatus','running'),
            entity('sensor.h2d_no2_druckstatus','idle'),
            entity('sensor.h2d_no2_linke_dusentemperatur',42,'°C'),
            entity('binary_sensor.h2d_no2_online','on'),
            entity('binary_sensor.h2d_0948bb521500938_ams_2_aktiv','on'),
        )}
        with patch.object(app,'homeassistant_states',return_value=states):
            data=app.printer_dashboard()
        rows={p['id']:p for p in data['printers']}
        self.assertEqual(rows['H2D No1']['state'],'printing')
        self.assertEqual(rows['H2D No2']['state'],'idle')
        self.assertEqual(rows['H2D No2']['temps']['nozzle_left'],42)
        self.assertEqual(rows['H2D No2']['diagnostics']['AMS 2 aktiv'],'on')
        self.assertNotEqual(data['bindings']['H2D No1']['status'],data['bindings']['H2D No2']['status'])

    def test_bambu_minutes_and_snapmaker_seconds(self):
        app.save_printer_bindings({'printer':'H2D No1','entities':{
            'status':'sensor.h2d_print_status','progress':'sensor.h2d_print_progress',
            'remaining':'sensor.h2d_remaining_time','filename':'sensor.h2d_gcode_file',
            'nozzle_left':'sensor.h2d_left_nozzle_temperature','nozzle_right':'sensor.h2d_right_nozzle_temperature'}})
        app.save_printer_bindings({'printer':'Snapmaker U1','entities':{
            'status':'sensor.u1_print_state','progress':'sensor.u1_print_progress',
            'remaining':'sensor.u1_time_remaining','head0':'sensor.u1_tool0_temperature'}})
        states={row['entity_id']:row for row in (
            entity('sensor.h2d_print_status','RUNNING'),
            entity('sensor.h2d_print_progress','72','%'),
            entity('sensor.h2d_remaining_time','84','min'),
            entity('sensor.h2d_gcode_file','goldene_hochzeit.3mf'),
            entity('sensor.h2d_left_nozzle_temperature','210','°C'),
            entity('sensor.h2d_right_nozzle_temperature','215','°C'),
            entity('sensor.u1_print_state','printing'),
            entity('sensor.u1_print_progress','43','%'),
            entity('sensor.u1_time_remaining','3660','s'),
            entity('sensor.u1_tool0_temperature','205.5','°C'))}
        with patch.object(app,'homeassistant_states',return_value=states):
            data=app.printer_dashboard()
        h2d=next(p for p in data['printers'] if p['id']=='H2D No1')
        u1=next(p for p in data['printers'] if p['id']=='Snapmaker U1')
        self.assertEqual((h2d['state'],h2d['progress'],h2d['remaining_seconds']),('printing',72,5040))
        self.assertEqual(h2d['filename'],'goldene_hochzeit.3mf')
        self.assertEqual((h2d['temps']['nozzle_left'],h2d['temps']['nozzle_right']),(210,215))
        self.assertEqual((u1['state'],u1['progress'],u1['remaining_seconds']),('printing',43,3660))
        self.assertEqual(u1['temps']['head0'],205.5)
        self.assertEqual(data['bindings']['H2D No1']['status'],'sensor.h2d_print_status')

    def test_confirmed_german_entities_populate_real_printer_cards(self):
        """Exact sensor IDs from the user's HA device exports."""
        states={x['entity_id']:x for x in (
            entity('sensor.keller_h2d_druckstatus','running'),
            entity('sensor.keller_h2d_druckfortschritt',72,'%'),
            entity('sensor.keller_h2d_verbleibende_zeit',1.5,'h'),
            entity('sensor.keller_h2d_gcode_dateiname','test.gcode'),
            entity('sensor.keller_h2d_linke_dusentemperatur',210,'°C'),
            entity('sensor.keller_h2d_rechte_dusentemperatur',215,'°C'),
            entity('sensor.keller_p1s_old_druckstatus','offline'),
            entity('sensor.keller_p1s_old_druckfortschritt',70,'%'),
            entity('sensor.keller_snapmaker_u1_print_state','standby'),
            entity('sensor.keller_snapmaker_u1_print_progress',40,'%'),
            entity('sensor.keller_snapmaker_u1_time_remaining',900,'s'),
            entity('sensor.keller_snapmaker_u1_t0_nozzle_temperature',25,'°C'),
            entity('sensor.keller_h2d_ams_1_slot_1','Bambu PLA Matte'),
        )}
        with patch.object(app,'homeassistant_states',return_value=states):
            result=app.printer_dashboard()
        self.assertEqual([p['id'] for p in result['printers']],
            list(app.MONITOR_PRINTERS))
        self.assertIn('H2D No1',result['auto_assigned'])
        self.assertIn('P1S Old',result['auto_assigned'])
        self.assertIn('Snapmaker U1',result['auto_assigned'])
        h2d,_,old,new,u1,x2d,_a1=result['printers']
        self.assertEqual(x2d['state'],'setup')
        self.assertEqual((h2d['state'],h2d['progress'],h2d['remaining_seconds']),('printing',72,5400))
        self.assertEqual((h2d['temps']['nozzle_left'],h2d['temps']['nozzle_right']),(210,215))
        self.assertEqual(h2d['ams'][0]['name'],'Bambu PLA Matte')
        self.assertEqual(old['state'],'offline')
        self.assertIsNone(old['progress'])
        self.assertEqual(new['state'],'setup')
        self.assertIsNone(new['progress'])
        self.assertEqual(u1['state'],'idle')
        self.assertEqual(u1['temps']['head0'],25)
        self.assertIsNone(u1['progress'])


    def test_p1s_new_detected_from_real_german_bambu_sensors(self):
        rows=[
            entity('sensor.keller_p1s_new_druckstatus','Fertig'),
            entity('sensor.keller_p1s_new_druckfortschritt','100','%'),
            entity('sensor.keller_p1s_new_verbleibende_zeit','0','h'),
            entity('sensor.keller_p1s_new_druckbetttemperatur','24','°C'),
            entity('sensor.keller_p1s_new_temperatur_der_duse','28','°C'),
            entity('sensor.keller_p1s_new_gcode_dateiname','Unbekannt'),
            entity('sensor.keller_p1s_new_aktuelle_schicht','0'),
            entity('sensor.keller_p1s_new_gesamtzahl_der_schichten','0'),
            entity('sensor.keller_p1s_new_aktueller_arbeitsschritt','Leerlauf'),
            entity('sensor.keller_p1s_new_ams_1_slot_1','PLA'),
            # Shelly plug is present but must never be interpreted as a printer.
            entity('sensor.keller_p1s_new_leistung','32.1','W')
        ]
        states={row['entity_id']:row for row in rows}
        with patch.object(app,'homeassistant_states',return_value=states):
            result=app.printer_dashboard()
        p=next(p for p in result['printers'] if p['id']=='P1S New')
        self.assertEqual(result['auto_assigned'],['P1S New'])
        self.assertTrue(p['configured'])
        self.assertEqual((p['state'],p['progress']),('finished',100))
        self.assertIsNone(p['remaining_seconds'])
        self.assertIsNone(p['filename'])
        self.assertEqual(p['temps']['bed'],24)
        self.assertEqual(p['temps']['nozzle'],28)
        self.assertEqual(p['ams'][0]['name'],'PLA')
        self.assertEqual(result['bindings']['P1S New']['status'],'sensor.keller_p1s_new_druckstatus')
        self.assertNotIn('sensor.keller_p1s_new_leistung',
                         result['bindings']['P1S New'].values())
        with patch.object(app,'homeassistant_states',return_value=states):
            unchanged=app.printer_dashboard()
        self.assertEqual(unchanged['auto_assigned'],[])

    def test_alternative_german_bambu_ids_auto_match_without_false_positives(self):
        states={row['entity_id']:row for row in (
            entity('sensor.werkstatt_p1s_new_druckstatus','Druckt'),
            entity('sensor.werkstatt_p1s_new_druckfortschritt',58,'%'),
            entity('sensor.werkstatt_p1s_new_verbleibende_zeit',1.25,'h'),
            entity('sensor.werkstatt_p1s_new_gcode_dateiname','vase.gcode'),
            entity('sensor.werkstatt_p1s_new_temperatur_der_duse','220','°C'),
            entity('sensor.werkstatt_p1s_new_druckbetttemperatur','65','°C'),
            entity('sensor.keller_p1s_new_leistung',165,'W'))}
        with patch.object(app,'homeassistant_states',return_value=states):
            p=next(p for p in app.printer_dashboard()['printers'] if p['id']=='P1S New')
        self.assertEqual(p['state'],'printing')
        self.assertEqual(p['progress'],58)
        self.assertEqual(p['remaining_seconds'],4500)
        self.assertEqual(p['filename'],'vase.gcode')
        self.assertEqual(p['temps']['nozzle'],220)
        self.assertEqual(p['temps']['bed'],65)

    def test_german_status_values_are_handled(self):
        expected={'Druckt':'printing','Fertig':'finished','Bereit':'idle',
                  'Leerlauf':'idle','Pausiert':'paused','Nicht verbunden':'offline'}
        for value,status in expected.items():
            self.assertEqual(app.printer_state(entity('sensor.some_print_status',value),True),status)

    def test_only_shelly_power_sensors_do_not_make_p1s_new_printable(self):
        states={x['entity_id']:x for x in (
            entity('sensor.keller_p1s_new_leistung',32.1,'W'),
            entity('sensor.keller_p1s_new_energie',50.1,'kWh')
        )}
        with patch.object(app,'homeassistant_states',return_value=states):
            result=app.printer_dashboard()
        self.assertFalse(next(p for p in result['printers'] if p['id']=='P1S New')['configured'])
        self.assertEqual(next(p for p in result['printers'] if p['id']=='P1S New')['state'],'setup')
        self.assertNotIn('P1S New',result['auto_assigned'])

    def test_no_guess_if_confirmed_device_missing(self):
        states={x['entity_id']:x for x in (
            entity('binary_sensor.keller_h2d_ams_128_aktiv','on'),
            entity('sensor.keller_h2d_ams_128_temperatur',24,'°C'))}
        with patch.object(app,'homeassistant_states',return_value=states):
            result=app.printer_dashboard()
        self.assertEqual(result['auto_assigned'],[])
        self.assertEqual(next(p for p in result['printers'] if p['id']=='H2D No1')['state'],'setup')

    def test_two_p1s_remain_separate_and_offline_wipes_progress(self):
        app.save_printer_bindings({'printer':'P1S Old','entities':{
            'status':'sensor.p1s_old_print_status','progress':'sensor.p1s_old_print_progress'}})
        app.save_printer_bindings({'printer':'P1S New','entities':{
            'status':'sensor.p1s_new_print_status','progress':'sensor.p1s_new_print_progress'}})
        states={row['entity_id']:row for row in (
            entity('sensor.p1s_old_print_status','idle'),
            entity('sensor.p1s_old_print_progress','89','%'),
            entity('sensor.p1s_new_print_status','unavailable'),
            entity('sensor.p1s_new_print_progress','70','%'))}
        with patch.object(app,'homeassistant_states',return_value=states):
            result=app.printer_dashboard()
        self.assertEqual(next(p for p in result['printers'] if p['id']=='P1S Old')['state'],'idle')
        self.assertIsNone(next(p for p in result['printers'] if p['id']=='P1S Old')['progress'])
        self.assertEqual(next(p for p in result['printers'] if p['id']=='P1S New')['state'],'offline')
        self.assertIsNone(next(p for p in result['printers'] if p['id']=='P1S New')['progress'])
        with patch.object(app,'homeassistant_states',side_effect=RuntimeError('Keine Verbindung')):
            lost=app.printer_dashboard()
        self.assertFalse(lost['connected'])
        self.assertTrue(all(p['progress'] is None for p in lost['printers']))


    def test_unambiguous_h2d_and_u1_auto_bind_and_remain_persistent(self):
        state_rows=[
            entity('sensor.keller_h2d_01a_print_status','running'),
            entity('sensor.keller_h2d_01a_print_progress',65,'%'),
            entity('sensor.keller_h2d_01a_remaining_time',40,'min'),
            entity('sensor.keller_h2d_01a_gcode_file','sample.3mf'),
            entity('sensor.snapmaker_u1_print_state','printing'),
            entity('sensor.snapmaker_u1_print_progress',11,'%'),
            entity('sensor.snapmaker_u1_time_remaining',600,'s')
        ]
        states={x['entity_id']:x for x in state_rows}
        with patch.object(app,'homeassistant_states',return_value=states):
            response=app.printer_dashboard()
        h2d=next(p for p in response['printers'] if p['id']=='H2D No1')
        u1=next(p for p in response['printers'] if p['id']=='Snapmaker U1')
        self.assertEqual(response['auto_assigned'],['H2D No1','Snapmaker U1'])
        self.assertEqual((h2d['state'],h2d['progress'],h2d['remaining_seconds']),('printing',65,2400))
        self.assertEqual((u1['state'],u1['progress'],u1['remaining_seconds']),('printing',11,600))
        self.assertEqual(response['bindings']['H2D No1']['filename'],'sensor.keller_h2d_01a_gcode_file')
        self.assertEqual(response['bindings']['Snapmaker U1']['progress'],'sensor.snapmaker_u1_print_progress')
        with patch.object(app,'homeassistant_states',return_value=states):
            again=app.printer_dashboard()
        self.assertEqual(again['auto_assigned'],[])
        self.assertEqual(again['bindings']['H2D No1']['status'],response['bindings']['H2D No1']['status'])

    def test_two_identical_p1s_are_not_guessed_from_serial_or_order(self):
        states={x['entity_id']:x for x in (
            entity('sensor.p1s_01p012_print_status','idle'),
            entity('sensor.p1s_01p012_print_progress',0,'%'),
            entity('sensor.p1s_01p999_print_status','running'),
            entity('sensor.p1s_01p999_print_progress',80,'%'))}
        with patch.object(app,'homeassistant_states',return_value=states):
            result=app.printer_dashboard()
        self.assertEqual(len([c for c in result['candidates'] if c['model']=='P1S']),2)
        self.assertIsNone(next(p for p in result['printers'] if p['id']=='P1S Old')['progress'])
        self.assertEqual(next(p for p in result['printers'] if p['id']=='P1S Old')['state'],'setup')
        self.assertEqual(next(p for p in result['printers'] if p['id']=='P1S New')['state'],'setup')
        self.assertEqual(result['auto_assigned'],[])
        chosen=next(c for c in result['candidates'] if '01p012' in c['id'])
        app.save_printer_bindings({'printer':'P1S Old','entities':chosen['entities']})
        with patch.object(app,'homeassistant_states',return_value=states):
            result=app.printer_dashboard()
        self.assertEqual(next(p for p in result['printers'] if p['id']=='P1S Old')['state'],'idle')
        self.assertEqual(next(p for p in result['printers'] if p['id']=='P1S New')['state'],'setup')


    def test_named_p1s_old_and_new_are_autoconfigured_without_crossing(self):
        states={x['entity_id']:x for x in (
            entity('sensor.keller_p1s_old_print_status','running'),
            entity('sensor.keller_p1s_old_print_progress',32,'%'),
            entity('sensor.keller_p1s_new_print_status','idle'),
            entity('sensor.keller_p1s_new_print_progress',99,'%'))}
        with patch.object(app,'homeassistant_states',return_value=states):
            result=app.printer_dashboard()
        self.assertEqual(result['bindings']['P1S Old']['status'],'sensor.keller_p1s_old_print_status')
        self.assertEqual(result['bindings']['P1S New']['status'],'sensor.keller_p1s_new_print_status')
        self.assertEqual(next(p for p in result['printers'] if p['id']=='P1S Old')['progress'],32)
        self.assertIsNone(next(p for p in result['printers'] if p['id']=='P1S New')['progress'])

    def test_ams_helpers_without_printer_integration_are_not_false_positives(self):
        states={x['entity_id']:x for x in (
            entity('binary_sensor.keller_h2d_ams_128_aktiv','on'),
            entity('binary_sensor.keller_h2d_ams_128_trocknen','off'),
            entity('sensor.keller_h2d_ams_temperatur',32,'°C'))}
        self.assertEqual(app.discover_printer_candidates(states),[])
        with patch.object(app,'homeassistant_states',return_value=states):
            result=app.printer_dashboard()
        self.assertFalse(any(p['configured'] for p in result['printers']))

    def test_ambiguous_h2d_sources_not_automatically_paired(self):
        states={x['entity_id']:x for x in (
            entity('sensor.h2d_abc_print_status','printing'),
            entity('sensor.h2d_xyz_print_status','running'))}
        with patch.object(app,'homeassistant_states',return_value=states):
            result=app.printer_dashboard()
        self.assertFalse(next(p for p in result['printers'] if p['id']=='H2D No1')['configured'])
        self.assertEqual(len(result['candidates']),2)

    def test_invalid_mappings_rejected_and_empty_source_safe(self):
        for value in ('http://example.org','sensor.foo/../bar','script.turn_on','sensor.bad id'):
            with self.assertRaises(ValueError):
                app.save_printer_bindings({'printer':'H2D No1','entities':{'status':value}})
        with self.assertRaises(ValueError):
            app.save_printer_bindings({'printer':'Prusa MK4','entities':{'status':'sensor.prusa_status'}})
        self.assertEqual(app.printer_remaining(entity('sensor.u1_time','01:05:20'),'Snapmaker U1'),3920)
        self.assertIsNone(app.printer_remaining(entity('sensor.u1_time','unknown'),'Snapmaker U1'))

    def test_ha_sensor_choices_only_printer_relevant(self):
        states={row['entity_id']:row for row in (
            entity('sensor.h2d_print_status','running'),
            entity('sensor.living_room_temperature','23.1','°C'),
            entity('switch.bedroom_light','on'))}
        with patch.object(app,'homeassistant_states',return_value=states):
            result=app.ha_entity_choices()
        self.assertTrue(result['connected'])
        self.assertEqual([x['id'] for x in result['entities']],['sensor.h2d_print_status'])


if __name__=='__main__':
    unittest.main()
