import datetime as dt
import importlib.util
import sqlite3
import unittest
from pathlib import Path

spec=importlib.util.spec_from_file_location("bambu_history",Path(__file__).resolve().parents[1]/"print_pulse_druckplaner"/"bambu_history.py")
cloud=importlib.util.module_from_spec(spec)
spec.loader.exec_module(cloud)

class CloudHistory(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:")
        self.db.row_factory=sqlite3.Row
        self.db.executescript("""CREATE TABLE filament_spools(id INTEGER PRIMARY KEY,brand TEXT,material TEXT,color TEXT,color_hex TEXT,stock_qty INTEGER,open_qty INTEGER,spool_g REAL,cart_qty INTEGER);
        INSERT INTO filament_spools VALUES(1,'Bambu','PLA Basic','Weiß','#FFFFFF',2,1,1000,0);""")
        cloud.schema(self.db)
        self.now=int(dt.datetime(2026,12,5,tzinfo=dt.timezone.utc).timestamp())
    def test_equivalent_models_persist_and_unlink_without_touching_queue(self):
        self.db.executescript("""
        CREATE TABLE stock_listings(id TEXT PRIMARY KEY);
        CREATE TABLE stock_items(id TEXT,listing_id TEXT);
        CREATE TABLE pp_components(id TEXT,listing_id TEXT);
        INSERT INTO stock_listings VALUES('a'),('b');
        INSERT INTO pp_components VALUES('part','a');
        INSERT INTO stock_items VALUES('variant','b');
        """)
        data={"action":"link-model","left_key":'["a","part","beige"]',
              "right_key":'["b","","variant"]',"left_color":"beige","right_color":"",
              "label":"Schale","confirmed":True}
        with self.assertRaises(ValueError):
            cloud.production_mutate(self.db,dict(data,right_color="schwarz"))
        cloud.production_mutate(self.db,data)
        self.assertEqual(len(cloud.model_equivalences(self.db)),1)
        with self.assertRaises(ValueError):cloud.production_mutate(self.db,data)
        self.assertEqual(cloud.production_queue(self.db),[])
        cloud.production_mutate(self.db,{"action":"unlink-model","left_key":data["right_key"]})
        self.assertEqual(cloud.model_equivalences(self.db),[])

    def tearDown(self):
        self.db.close()
    def task(self,id=1,status=2):
        return dict(id=id,status=status,startTime="2026-12-04T10:00:00Z",endTime="2026-12-04T12:00:00Z",weight=100,amsDetailMapping=[dict(targetColor="FFFFFFFF",filamentType="PLA",weight=80)])
    def test_dedup_and_failed_not_full_consumption(self):
        cloud.ingest(self.db,[self.task(),self.task(2,3)],self.now)
        cloud.ingest(self.db,[self.task()],self.now)
        s=cloud.summary(self.db,7,True,self.now)
        self.assertEqual((s["finished"],s["failed"],s["grams"]),(1,1,100))
        self.assertEqual(s["unassigned_grams"],20)
        self.assertEqual(s["colors"][0]["filament_id"],1)
        self.assertEqual(self.db.execute("SELECT stock_qty FROM filament_spools").fetchone()[0],2)
    def test_ambiguous_color_is_not_assigned(self):
        self.db.execute("INSERT INTO filament_spools VALUES(2,'Other','PLA Matte','Weiß','#FFFFFF',1,0,1000,0)")
        cloud.ingest(self.db,[self.task()],self.now)
        self.assertEqual(cloud.summary(self.db,7,True,self.now)["unassigned_grams"],100)
    def test_manual_mapping_updates_history_and_new_jobs(self):
        self.db.execute("INSERT INTO filament_spools VALUES(2,'Other','PLA Matte','Weiß','#FFFFFF',1,0,1000,0)")
        cloud.ingest(self.db,[self.task()],self.now)
        self.assertEqual(cloud.mapping_overview(self.db,self.now)["open_count"],1)
        cloud.save_mapping(self.db,{"action":"map","color_hex":"#FFFFFF","material":"PLA","filament_id":2})
        self.assertEqual(cloud.assigned(self.db,0,self.now)[0]["filament_id"],2)
        cloud.ingest(self.db,[self.task(2)],self.now)
        s=cloud.summary(self.db,7,True,self.now)
        self.assertEqual(s["grams"],200)
        self.assertEqual(s["colors"][0]["filament_id"],2)
        self.assertEqual(s["colors"][0]["grams"],160)
        self.assertEqual(s["mapping"]["open_count"],0)
        cloud.save_mapping(self.db,{"action":"unmap","color_hex":"#FFFFFF","material":"PLA"})
        self.assertEqual(cloud.mapping_overview(self.db,self.now)["open_count"],1)
        with self.assertRaises(ValueError):
            cloud.save_mapping(self.db,{"action":"map","color_hex":"#FFFFFF","material":"PLA","filament_id":99})
        with self.assertRaises(ValueError):
            cloud.save_mapping(self.db,{"action":"map","color_hex":"#123456","material":"PLA","filament_id":1})
    def test_ignored_colors_persist_without_losing_usage_and_restore(self):
        cloud.ingest(self.db,[self.task()],self.now)
        args={"color_hex":"#FFFFFF","material":"PLA"}
        cloud.save_mapping(self.db,{"action":"ignore",**args})
        cloud.ingest(self.db,[self.task(2)],self.now)
        result=cloud.summary(self.db,7,True,self.now)
        self.assertEqual(result["grams"],200)
        self.assertEqual(result["mapping"]["open_count"],0)
        self.assertEqual(result["mapping"]["ignored_count"],1)
        self.assertEqual(sum(r["grams"] for r in result["colors"] if r["ignored"]),160)
        cloud.save_mapping(self.db,{"action":"restore",**args})
        result=cloud.summary(self.db,7,True,self.now)
        self.assertEqual(result["mapping"]["ignored_count"],0)
        self.assertEqual(sum(r["grams"] for r in result["colors"] if r["filament_id"]==1),160)

    def test_missing_color_data_still_counts(self):
        self.db.execute("INSERT INTO pp_bambu_jobs VALUES(?,?,?,?,?,?,?)",("old","old","P1S",self.now-60,2,100,60))
        result=cloud.summary(self.db,7,True,self.now)
        self.assertEqual(result["grams"],100)
        self.assertEqual(result["unassigned_grams"],100)
        self.assertEqual(result["mapping"]["unknown_grams"],100)
    def test_job_correction_and_ambiguous_code_survive_import(self):
        self.db.execute("INSERT INTO filament_spools VALUES(2,'Other','PLA Matte','Grau','#999999',1,0,1000,0)")
        cloud.ingest(self.db,[self.task(),self.task(2)],self.now)
        cloud.save_mapping(self.db,{"action":"ambiguous","color_hex":"#FFFFFF","material":"PLA"})
        self.assertEqual(cloud.summary(self.db,7,True,self.now)["unassigned_grams"],200)
        cloud.save_job_mapping(self.db,{"action":"job-map","job_id":"1","color_hex":"#FFFFFF","material":"PLA","filament_id":2})
        cloud.ingest(self.db,[self.task()],self.now)
        s=cloud.summary(self.db,7,True,self.now)
        self.assertEqual(s["grams"],200)
        self.assertEqual(s["unassigned_grams"],120)
        self.assertEqual(sum(r["grams"] for r in s["colors"] if r["filament_id"]==2),80)
        cloud.save_mapping(self.db,{"action":"map","color_hex":"#FFFFFF","material":"PLA","filament_id":1})
        s=cloud.summary(self.db,7,True,self.now)
        self.assertEqual(sum(r["grams"] for r in s["colors"] if r["filament_id"]==1),80)
        self.assertEqual(sum(r["grams"] for r in s["colors"] if r["filament_id"]==2),80)
        page=cloud.jobs_page(self.db,0,"P1S")
        self.assertEqual(len(page["jobs"]),0)
        cloud.save_job_mapping(self.db,{"action":"job-unmap","job_id":"1","color_hex":"#FFFFFF","material":"PLA"})
        self.assertEqual(sum(r["grams"] for r in cloud.summary(self.db,7,True,self.now)["colors"] if r["filament_id"]==1),160)
    def test_auth_validation_and_code_flow(self):
        from unittest.mock import patch
        cloud.AUTH_LAST.update(request=0.,verify=0.)
        email="sample"+"@"+"example.invalid"
        with patch.object(cloud,"auth_post",return_value={"success":True}) as req:
            cloud.request_code(email)
            req.assert_called_once_with("sendemail/code",{"email":email,"type":"codeLogin"})
            with self.assertRaises(ValueError):cloud.request_code(email)
        with patch.object(cloud,"auth_post",return_value={"accessToken":"fake"+"credential"}) as req:
            self.assertEqual(cloud.verify_code(email,"123456"),"fakecredential")
            req.assert_called_once_with("login",{"account":email,"code":"123456"})
        with self.assertRaises(ValueError):cloud.verify_code(email,"bad")
    def test_mismatch_and_unfinished(self):
        t=self.task()
        t["amsDetailMapping"][0]["weight"]=500
        cloud.ingest(self.db,[t,self.task(2,1)],self.now)
        s=cloud.summary(self.db,7,True,self.now)
        self.assertEqual(s["finished"],1)
        self.assertEqual(s["unassigned_grams"],100)



    def test_production_learning_and_partial_reservation(self):
        import json
        from unittest.mock import patch
        key=json.dumps(['1','book','brown'],separators=(',',':'))
        task=self.task()
        task.update(title='Book_brown',deviceName='Farm printer')
        cloud.ingest(self.db,[task],self.now)
        cloud.production_mutate(self.db,dict(action='map',job_id='1',kind='business',
            key=key,printer='P1S New',units=3))
        result=cloud.production_overview(self.db,True)
        self.assertEqual(result['learned'][key]['P1S New']['success'],1)
        self.assertEqual(result['learned'][key]['P1S New']['units'],3)
        row=dict(id='order-part',qty=3,baseline=5)
        with patch.object(cloud.time,'time',return_value=self.now):
            cloud.production_mutate(self.db,dict(action='reserve',key=key,
                label='Book brown',printer='P1S New',qty=3,allocations=[row]))
            with self.assertRaises(ValueError):
                cloud.production_mutate(self.db,dict(action='reserve',key=key,
                    label='Book brown',printer='H2D No1',qty=3,allocations=[row]))
            cloud.production_mutate(self.db,dict(action='have',key=key,
                label='Book brown',qty=2,allocations=[dict(id='order-part',qty=2,baseline=5)]))
        queue=cloud.production_queue(self.db)
        self.assertEqual(sum(r['qty'] for r in queue),5)
        self.assertEqual(cloud.production_coverage([a for r in queue for a in r['allocations']],3),3)
        cloud.production_reconcile(self.db)
        self.assertEqual(cloud.production_queue(self.db)[0]['state'],'active')
        # Only a new, exactly mapped cloud job can finish this reservation.
        task.update(id=2,startTime='2026-12-05T00:01:00Z',endTime='2026-12-05T02:01:00Z')
        cloud.ingest(self.db,[task],self.now+3*3600)
        cloud.production_reconcile(self.db)
        first=cloud.production_queue(self.db)[0]
        self.assertEqual((first['state'],first['cloud_job']),('finished','2'))
        cloud.production_mutate(self.db,dict(action='cancel',id=first['id']))
        self.assertEqual(len(cloud.production_queue(self.db)),1)

    def test_production_private_or_changed_color_not_learned(self):
        import json
        key=json.dumps(['1','','v'],separators=(',',':'))
        task=self.task()
        task.update(title='Model',deviceName='A1 Mini')
        cloud.ingest(self.db,[task],self.now)
        cloud.production_mutate(self.db,dict(action='map',job_id='1',kind='private'))
        self.assertEqual(cloud.production_overview(self.db,True)['learned'],{})
        cloud.production_mutate(self.db,dict(action='map',job_id='1',kind='business',
            key=key,printer='A1 mini',units=2))
        changed=self.task(2)
        changed.update(title='Model',deviceName='A1 Mini',
            amsDetailMapping=[dict(targetColor='000000FF',filamentType='PLA',weight=80)])
        cloud.ingest(self.db,[changed],self.now)
        data=cloud.production_overview(self.db,True)
        self.assertEqual(data['unmapped'],1)
        self.assertEqual(data['learned'][key]['A1 mini']['success'],1)



    def test_model_library_stats_and_shared_notes(self):
        import json
        key=json.dumps(['1','book','brown'],separators=(',',':'))
        first=self.task()
        first.update(title='Book',deviceName='Farm printer')
        recent=self.task(2)
        recent.update(title='Book',deviceName='Farm printer')
        older=self.task(3)
        older.update(title='Book',deviceName='Farm printer',startTime='2026-10-01T10:00:00Z',endTime='2026-10-01T12:00:00Z')
        private=self.task(4)
        private.update(title='Private',deviceName='A1 Mini')
        failed=self.task(5,3)
        failed.update(title='Book',deviceName='Farm printer')
        cloud.ingest(self.db,[first,recent,older,private,failed],self.now)
        cloud.production_mutate(self.db,dict(action='map',job_id='1',kind='business',
            key=key,printer='P1S New',units=3))
        cloud.production_mutate(self.db,dict(action='map',job_id='4',kind='private'))
        result=cloud.model_library(self.db,self.now)
        model=result['models']['1']['periods']
        self.assertEqual(model['all']['success'],3)
        self.assertEqual(model['all']['units'],9)
        self.assertEqual(model['7']['success'],2)
        self.assertEqual(model['30']['success'],2)
        self.assertEqual(model['all']['failed'],0)
        self.assertEqual(result['failed_unknown'],1)
        self.assertEqual(result['unmapped'],0)
        cloud.model_note_mutate(self.db,dict(action='add',listing_id='1',category='proven',
            printer='',text='0.12 mm'))
        note=cloud.model_library(self.db,self.now)['notes']['1'][0]
        cloud.model_note_mutate(self.db,dict(action='edit',listing_id='1',id=note['id'],
            category='problem',printer='A1 mini',text='Check first layer'))
        note=cloud.model_library(self.db,self.now)['notes']['1'][0]
        self.assertEqual((note['category'],note['printer'],note['text']),('problem','A1 mini','Check first layer'))
        with self.assertRaises(ValueError):
            cloud.model_note_mutate(self.db,dict(action='delete',listing_id='2',id=note['id']))
        cloud.model_note_mutate(self.db,dict(action='delete',listing_id='1',id=note['id']))
        self.assertEqual(cloud.model_library(self.db,self.now)['notes'],{})




    def test_optional_observed_quantity_and_history_failure(self):
        import json
        from unittest.mock import patch
        key=json.dumps(['1','book','brown'],separators=(',',':'))
        cloud.production_mutate(self.db,dict(action='have',key=key,label='Book',
            qty=5,observed_qty=12,allocations=[dict(id='order-part',qty=5,baseline=5)]))
        result=cloud.production_overview(self.db,True)
        self.assertEqual(result['queue'][0]['observed_qty'],12)
        with patch.object(cloud,'production_history',side_effect=sqlite3.OperationalError('test')):
            self.assertEqual(cloud.production_overview(self.db)['queue'][0]['qty'],5)
        cloud.production_mutate(self.db,dict(action='have',key=key,label='Book',
            qty=2,forecast=True,allocations=[]))
        self.assertIsNone(cloud.production_queue(self.db)[1]['observed_qty'])
        with self.assertRaises(ValueError):
            cloud.production_mutate(self.db,dict(action='have',key=key,label='Book',
                qty=3,forecast=True,observed_qty=2,allocations=[]))


    def test_model_library_icloud_exact_match(self):
        import json
        self.db.execute("CREATE TABLE config(k TEXT PRIMARY KEY,value TEXT)")
        key=json.dumps([json.dumps(['1','','*']),'P1S'])
        name='Example_Model_P1S'
        links={key:'https://www.icloud.com/iclouddrive/Example#'+name}
        self.db.execute("INSERT INTO config VALUES(?,?)",('production_cloud_links',json.dumps(links)))
        t=self.task()
        t.update(title=name+'.3mf',deviceName='P1S New')
        wrong=self.task(2)
        wrong.update(title=name,deviceName='X2D')
        failed=self.task(3,3)
        failed.update(title=name,deviceName='P1S Old')
        cloud.ingest(self.db,[t,wrong,failed],self.now)
        cloud.ingest(self.db,[t],self.now)
        result=cloud.model_library(self.db,self.now)
        self.assertEqual(result['models']['1']['periods']['all']['success'],1)
        self.assertEqual(result['models']['1']['periods']['all']['units'],0)
        self.assertEqual(result['auto_matched'],1)
        self.assertEqual(result['unmapped'],1)
        self.assertEqual(result['failed_unknown'],1)
        links[json.dumps([json.dumps(['2','','*']),'P1S'])]=links[key]
        self.db.execute("UPDATE config SET value=?",(json.dumps(links),))
        self.assertEqual(cloud.model_library(self.db,self.now)['auto_matched'],0)

    def test_model_library_names_are_statistical_only_and_recent_success(self):
        self.db.execute("CREATE TABLE stock_listings(id TEXT,title TEXT)")
        self.db.executemany("INSERT INTO stock_listings VALUES(?,?)",[
            ("1","Rentier Figur Weihnachten · Japandi"),
            ("2","Lesender Geist · LED"),
            ("3","Katze mit Laterne"),("4","Katze mit Herz")])
        samples=[("M_Rentier_175_langes_Geweih_P1S.3mf",2),
                 ("Lesender_Geist_H2D.3mf",2),("Katze_P1S",2),
                 ("Rentier_Test_P1S",3)]
        for idx,(title,status) in enumerate(samples,1):
            t=self.task(idx,status)
            t.update(title=title,deviceName="P1S New")
            cloud.ingest(self.db,[t],self.now)
        data=cloud.model_library(self.db,self.now)
        self.assertEqual(data["name_matched"],2)
        self.assertEqual(data["unmapped"],1)
        self.assertEqual(data["failed_unknown"],1)
        stats=data["models"]["1"]["periods"]["7"]
        self.assertEqual((stats["success"],stats["units"],stats["name_matched"]),(1,0,1))
        self.assertGreater(stats["last"],0)
        self.assertEqual(data["material_profiles"],{})
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM pp_production_learning").fetchone()[0],0)
        self.db.execute("INSERT INTO stock_listings VALUES('5','Rentier klein')")
        self.assertEqual(cloud.model_library(self.db,self.now)["unmapped"],2)

if __name__=="__main__":unittest.main()
