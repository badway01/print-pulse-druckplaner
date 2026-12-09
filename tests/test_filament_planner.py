"""Regression tests for read-only filament demand planning and safe cart updates."""
import importlib.util
import os
from pathlib import Path
import tempfile
import time
import unittest

BOOT=tempfile.TemporaryDirectory()
os.environ['PP_DATA_DIR']=BOOT.name
spec=importlib.util.spec_from_file_location('pp_filament_test_app',
    Path(__file__).resolve().parents[1]/'print_pulse_druckplaner/app.py')
app=importlib.util.module_from_spec(spec)
spec.loader.exec_module(app)


class FilamentPlannerTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        app.DB_PATH=Path(self.temp.name)/'production.sqlite3'
        app.init_db()

    def tearDown(self):
        self.temp.cleanup()

    def add(self,color='Schwarz',stock=0,cart=0):
        app.filament_mutate({'action':'save','brand':'Bambu Lab',
            'color':color,'material':'PLA Basic','color_hex':'#080808',
            'stock_qty':stock,'price':'14,50','purchase_url':''})
        row=next(x for x in app.filament_overview()['filaments'] if x['color']==color)
        with app.connect() as db:
            db.execute('UPDATE filament_spools SET cart_qty=? WHERE id=?',(cart,row['id']))
        return row['id']

    def sale(self,lid='123',quantity=40,variant='Farbe: Schwarz',days_ago=2,status='shipped'):
        with app.connect() as db:
            db.execute("""INSERT OR IGNORE INTO pp_filament_sales
                (transaction_id,receipt_id,listing_id,variant_text,quantity,created,status,updated)
                VALUES(?,?,?,?,?,?,?,?)""",
                (str(time.time_ns()),'456',lid,variant,quantity,
                 int(time.time())-days_ago*86400,status,int(time.time())))

    def test_docker_image_includes_new_python_module(self):
        dockerfile=(Path(__file__).resolve().parents[1]/
                    'print_pulse_druckplaner'/'Dockerfile').read_text()
        self.assertIn('COPY filament_planner.py ./filament_planner.py',dockerfile)
        self.assertIn('COPY economics.py ./economics.py',dockerfile)

    def test_50g_per_unit_and_sales_history(self):
        fid=self.add()
        self.sale(quantity=40)
        with app.connect() as db:
            result=app.filament_planner.plan(db,14,60)
        f=result['suggestions'][0]
        self.assertEqual(f['id'],fid)
        self.assertEqual(f['historical_g'],2000)
        self.assertGreaterEqual(f['add_spools'],2)
        self.assertEqual(result['estimated_g_90'],2000)
        self.assertEqual(result['unassigned_count_90'],0)

    def test_multi_colour_splits_one_50g_total(self):
        self.add('Schwarz')
        self.add('Weiß')
        self.sale(quantity=2,variant='Farbe: Schwarz · Farbe 2: Weiß')
        with app.connect() as db:
            result=app.filament_planner.plan(db,14,60)
        self.assertEqual(sum(f['historical_g'] for f in result['suggestions']),100)

    def test_no_fabricated_colour_and_cancelled_excluded(self):
        self.add()
        self.sale(quantity=2,variant='Größe: 10 cm')
        self.sale(quantity=10,variant='Farbe: Schwarz',status='excluded')
        with app.connect() as db:
            result=app.filament_planner.plan(db)
        self.assertEqual(result['unassigned_count_90'],2)
        self.assertEqual(result['unassigned_g_90'],100)
        self.assertEqual(result['suggestions'],[])

    def test_real_print_weight_preferred(self):
        fid=self.add()
        now=int(time.time())
        with app.connect() as db:
            db.execute("""INSERT INTO stock_listings(id,title,image,state,updated)
               VALUES('123','Vase','','active',?)""",(now,))
            db.execute("""INSERT INTO pp_cost_profiles
                (listing_id,variant_id,printer,status,fields_json,materials_json,updated)
                VALUES('123','','H2D','approved','{"batch_units":2}',
                       ? ,?)""",('[{"filament_id":%d,"grams":400,"spool_g":1000}]'%fid,now))
        self.sale(quantity=3,variant='Größe: groß')
        with app.connect() as db:
            result=app.filament_planner.plan(db)
        self.assertEqual(result['exact_g_90'],600)
        self.assertEqual(result['estimated_g_90'],0)

    def test_cloud_only_adds_independent_demand_and_preserves_inventory(self):
        fid=self.add()
        now=int(time.time())
        with app.connect() as db:
            db.execute("INSERT INTO pp_bambu_jobs VALUES(?,?,?,?,?,?,?)",("old","old","P1S",now-8*86400,2,100,60))
            db.execute("INSERT INTO pp_bambu_jobs VALUES(?,?,?,?,?,?,?)",("recent","recent","P1S",now-86400,2,700,60))
            db.execute("INSERT INTO pp_bambu_usage VALUES(?,?,?,?)",("recent","#080808","PLA",700))
            result=app.filament_planner.plan(db,14,30)
            self.assertEqual(result["suggestions"][0]["id"],fid)
            self.assertEqual(result["suggestions"][0]["cloud_7_g"],700)
            self.assertEqual(result["suggestions"][0]["forecast_g"],3000)
            self.assertEqual(db.execute("SELECT stock_qty FROM filament_spools WHERE id=?",(fid,)).fetchone()[0],0)
    def test_shared_dashboard_mapping_cost_and_planner(self):
        fid=self.add(stock=3)
        now=int(time.time())
        import datetime as dt
        from zoneinfo import ZoneInfo
        with app.connect() as db:
            db.execute("INSERT INTO pp_bambu_jobs VALUES(?,?,?,?,?,?,?)",("old","old","P1S",now-8*86400,2,100,60))
            db.execute("INSERT INTO pp_bambu_jobs VALUES(?,?,?,?,?,?,?)",("recent","recent","P1S",now-60,2,700,60))
            db.execute("INSERT INTO pp_bambu_usage VALUES(?,?,?,?)",("recent","#000000","PLA",700))
            app.filament_stats.record_print(db,{"id":"manual"},{"filaments":[{"filament_id":fid,"grams":700}]},created=now-60)
            stamp=dt.datetime.fromtimestamp(now,ZoneInfo("Europe/Berlin"))
            out=app.bambu_history.dashboard(db,"7d",True,app.filament_stats,stamp)
            self.assertEqual(out["printed_grams"],700)
            self.assertEqual(out["manual_recorded_prints"],1)
            self.assertEqual(out["unassigned_grams"],700)
            self.assertIsNone(out["material_cost_eur"])
            app.bambu_history.save_mapping(db,{"action":"map","color_hex":"#000000","material":"PLA","filament_id":fid})
            out=app.bambu_history.dashboard(db,"7d",True,app.filament_stats,stamp)
            self.assertEqual(out["printed_grams"],700)
            self.assertEqual(out["unassigned_grams"],0)
            self.assertEqual(out["material_cost_eur"],10.15)
            self.assertEqual(out["color_rows"][0]["filament_id"],fid)
            self.assertEqual(sum(r["grams"] for r in out["chart"]),700)
            plan=app.filament_planner.plan(db,14,30)
            self.assertEqual(plan["suggestions"][0]["cloud_7_g"],700)
            self.assertEqual(db.execute("SELECT stock_qty FROM filament_spools WHERE id=?",(fid,)).fetchone()[0],3)
        row=next(x for x in app.filament_overview()["filaments"] if x["id"]==fid)
        self.assertEqual(row["bambu_7_g"],700)
        self.assertEqual(row["bambu_reach_days"],30)
    def test_quick_forecast_without_mutating_cart(self):
        fid=self.add(stock=1)
        now=int(time.time())
        with app.connect() as db:
            db.execute("INSERT INTO pp_bambu_jobs VALUES(?,?,?,?,?,?,?)",("old","old","P1S",now-31*86400,2,100,60))
            db.execute("INSERT INTO pp_bambu_jobs VALUES(?,?,?,?,?,?,?)",("recent","recent","P1S",now-60,2,1400,60))
            db.execute("INSERT INTO pp_bambu_usage VALUES(?,?,?,?)",("recent","#080808","PLA",1400))
            out=app.filament_planner.quick_forecast(db,14,5)
            row=out["rows"][0]
            self.assertEqual(row["id"],fid)
            self.assertEqual(row["cloud_14_g"],1400)
            self.assertEqual(row["reach_days"],5)
            self.assertTrue(row["urgent"])
            self.assertEqual(row["needed_spools"],3)
            self.assertEqual(db.execute("SELECT cart_qty FROM filament_spools WHERE id=?",(fid,)).fetchone()[0],0)
            db.execute("UPDATE filament_spools SET cart_qty=3 WHERE id=?",(fid,))
            self.assertEqual(app.filament_planner.quick_forecast(db,14,5)["total_spools"],0)
    def test_learned_components_same_colour_and_transfer(self):
        black=self.add("Schwarz")
        gold=self.add("Gold")
        now=int(time.time())
        with app.connect() as db:
            db.execute("INSERT INTO stock_listings(id,title,state,updated,components_enabled) VALUES('123','Katze','active',?,1)",(now,))
            for part,name,prop in (("cat","Katze","Katzenfarbe"),("lamp","Laterne","Laternenfarbe")):
                db.execute("INSERT INTO pp_components(id,listing_id,name,kind,property_name,units,updated) VALUES(?,'123',?,'stock',?,1,?)",(part,name,prop,now))
            for job,part,grams,units in (("catjob","cat",126,3),("lampjob","lamp",72,6)):
                db.execute("INSERT INTO pp_bambu_jobs VALUES(?,?,?,?,?,?,?)",(job,job,"P1S Old",now-60,2,grams,60))
                db.execute("INSERT INTO pp_bambu_usage VALUES(?,?,?,?)",(job,"#080808","PLA",grams))
                db.execute("INSERT INTO pp_bambu_job_color_map VALUES(?,?,?,?,?)",(job,"#080808","pla",black,now))
                app.bambu_history.production_mutate(db,{"action":"map","job_id":job,"kind":"business","key":'["123","'+part+'","schwarz"]',"printer":"P1S Old","units":units})
        self.sale(quantity=2,variant="Katzenfarbe: Schwarz · Laternenfarbe: Schwarz")
        self.sale(quantity=1,variant="Katzenfarbe: Schwarz · Laternenfarbe: Gold")
        with app.connect() as db:
            result=app.filament_planner.plan(db,14,60)
            self.assertEqual(result["learned_items_90"],3)
            self.assertEqual(result["transferred_items_90"],1)
            self.assertEqual(result["learned_g_90"],162)
            by_id={r["id"]:r for r in result["suggestions"]}
            self.assertEqual(by_id[black]["historical_g"],150)
            self.assertEqual(by_id[gold]["historical_g"],12)
            self.assertEqual(db.execute("SELECT SUM(stock_qty) FROM filament_spools").fetchone()[0],0)
            library=app.bambu_history.model_library(db)
            self.assertEqual(sorted(r["grams_per_unit"] for r in library["material_profiles"]["123"]),[12,42])
            # Failed jobs and incomplete splits must not change learned values.
            db.execute("INSERT INTO pp_bambu_jobs VALUES(?,?,?,?,?,?,?)",("failed","catjob","P1S Old",now-30,3,300,60))
            db.execute("INSERT INTO pp_bambu_usage VALUES(?,?,?,?)",("failed","#080808","PLA",300))
            db.execute("INSERT INTO pp_bambu_jobs VALUES(?,?,?,?,?,?,?)",("partial","catjob","P1S Old",now-30,2,900,60))
            db.execute("INSERT INTO pp_bambu_usage VALUES(?,?,?,?)",("partial","#080808","PLA",1))
            self.assertEqual(app.filament_planner.plan(db,14,60)["learned_g_90"],162)

    def test_explicit_opt_in_and_existing_cart_preserved(self):
        fid=self.add(cart=5)
        self.sale(quantity=100)
        with app.connect() as db:
            result=app.filament_planner.plan(db,14,60)
            snap={str(x['id']):x['cart_qty'] for x in db.execute('SELECT id,cart_qty FROM filament_spools')}
            self.assertEqual(result['current_cart'],5)
            self.assertEqual(db.execute('SELECT cart_qty FROM filament_spools').fetchone()[0],5)
            app.filament_planner.apply(db,[{'id':fid,'qty':2}],snap)
            self.assertEqual(db.execute('SELECT cart_qty FROM filament_spools').fetchone()[0],7)
            with self.assertRaisesRegex(ValueError,'geändert'):
                app.filament_planner.apply(db,[{'id':fid,'qty':2}],snap)

    def test_backfill_existing_does_not_destroy_transactions(self):
        self.add()
        now=int(time.time())
        with app.connect() as db:
            db.execute("""INSERT INTO stock_transactions(id,receipt_id,listing_id,item_id,qty,created,status)
                          VALUES('5','6','123',NULL,3,?,'shipped')""",(now,))
            app.filament_planner.backfill_existing(db)
            app.filament_planner.backfill_existing(db)
            self.assertEqual(db.execute('SELECT count(*) FROM pp_filament_sales').fetchone()[0],1)
            self.assertEqual(db.execute('SELECT count(*) FROM stock_transactions').fetchone()[0],1)


if __name__ == '__main__':
    unittest.main()
