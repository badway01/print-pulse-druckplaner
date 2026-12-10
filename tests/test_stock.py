"""Synthetic inventory, sync, migration and ingress tests. No live shop data."""
import importlib.util
import datetime as dt
import json
import io
import zipfile
import os
from pathlib import Path
import tempfile
import threading
import time
import unittest
import urllib.request
import urllib.error
from unittest.mock import patch
from zoneinfo import ZoneInfo

BOOT=tempfile.TemporaryDirectory()
os.environ['PP_DATA_DIR']=BOOT.name
spec=importlib.util.spec_from_file_location('lager',Path(__file__).resolve().parents[1]/'print_pulse_druckplaner/app.py')
app=importlib.util.module_from_spec(spec)
spec.loader.exec_module(app)


def catalog(qty=50, variants=1):
    rows=[('101-default','101','201','Standard','[]',qty,1)]
    if variants==2:
        rows=[('101-white','101','201','Farbe: Weiß','[["1","11"]]',qty,1),('101-black','101','202','Farbe: Schwarz','[["1","12"]]',qty,1)]
    return [({'listing_id':101,'title':'Testprodukt','quantity':qty,'state':'active'},'', '', rows, True)]


def transaction(status='open',qty=2,tid='301',product='201',created=None):
    return (tid,'401','101',product,'[]',qty,created or int(time.time()),status)


class StockTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        app.DB_PATH=Path(self.temp.name)/'production.sqlite3'
        app.init_db()
        app.STATUS.update(running=False,error=None,message='')
        app.apply_snapshot(catalog(),[],set())

    def tearDown(self): self.temp.cleanup()

    def item(self): return app.overview()['products'][0]['items'][0]

    def test_sqlite_retry_only_for_transient_locks(self):
        import sqlite3
        from unittest.mock import Mock
        operation=Mock(side_effect=[sqlite3.OperationalError("database is locked"),"ok"])
        with patch.object(app.time,'sleep'):
            self.assertEqual(app.retry_db(operation),"ok")
        self.assertEqual(operation.call_count,2)
        operation=Mock(side_effect=sqlite3.OperationalError("no such table: missing"))
        with self.assertRaises(sqlite3.OperationalError):
            app.retry_db(operation)
        self.assertEqual(operation.call_count,1)

    def test_retry_rolled_back_snapshot_never_debits_twice(self):
        import sqlite3
        first=transaction(status='open',qty=2)
        app.apply_snapshot(None,[first],{'401'})
        item_id=self.item()['id']
        with app.connect() as db:
            db.execute('UPDATE stock_items SET on_hand=10 WHERE id=?',(item_id,))
        shipped=(*first[:-1],'shipped')
        original=app.filament_planner.record_synced
        attempts=[]
        def temporarily_locked(db,rows):
            attempts.append(1)
            if len(attempts)==1:
                raise sqlite3.OperationalError("database is locked")
            return original(db,rows)
        with patch.object(app.filament_planner,'record_synced',side_effect=temporarily_locked),patch.object(app.time,'sleep'):
            app.apply_snapshot(None,[shipped],{'401'})
        self.assertEqual(len(attempts),2)
        self.assertEqual(self.item()['on_hand'],8)

    def test_dashboard_order_counts_calendar_periods_and_completed_orders(self):
        berlin=ZoneInfo('Europe/Berlin')
        def at(month,day,hour=0,minute=0):
            return int(dt.datetime(2026,month,day,hour,minute,tzinfo=berlin).timestamp())
        now=at(11,19,13)
        with app.connect() as db:
            # Several items and multiple units must still count as one receipt.
            for tid,rid,created,status in [
                ('a','1001',at(11,19),'open'),('b','1001',at(11,19),'open'),
                ('c','1002',at(11,19,9),'shipped'),('d','1003',at(11,18),'shipped'),
                ('e','1004',at(11,16),'open'),('f','1005',at(11,1),'shipped'),
                ('g','1006',at(10,31,23,59),'shipped'),('h','1007',at(11,19),'excluded'),
                ('i','1008',at(11,19),'review'),('j','1009',at(11,20),'open'),
                ('k','LOK-1',at(11,19),'shipped')]:
                db.execute('INSERT INTO stock_transactions VALUES(?,?,?,?,?,?,?)',
                           (tid,rid,'101',None,5,created,status))
            db.executemany('''INSERT INTO pp_local_orders(id,customer,fulfillment,created,due,status)
                              VALUES(?,?,?,?,?,?)''',[
                ('LOK-1','Test','pickup',at(11,19),now,'completed'),
                ('LOK-2','Test','shipping',at(11,17),now,'open'),
                ('LOK-3','Test','pickup',at(11,19),now,'cancelled'),
                ('LOK-4','Test','pickup',at(11,3),now,'completed')])
            self.assertEqual(app.order_period_counts(db,now),{'today':3,'week':6,'month':8})
            # On the first of a month the Monday-based week also includes October.
            self.assertEqual(app.order_period_counts(db,at(11,1,12)),
                             {'today':1,'week':2,'month':1})
        with patch.object(app.time,'time',return_value=now):
            self.assertEqual(app.overview()['order_counts'],{'today':3,'week':6,'month':8})

    def act(self,action,quantity=None,**more):
        data={'id':'101-default','action':action,**more}
        if quantity is not None:data['quantity']=quantity
        if action=='set':data.setdefault('revision',self.item()['revision'])
        app.mutate_stock(data)

    def test_etsy_quantity_never_becomes_stock(self):
        self.assertIsNone(self.item()['on_hand'])
        self.assertIsNone(self.item()['need'])
        self.act('set',3)
        app.apply_snapshot(catalog(999),[],set())
        self.assertEqual(self.item()['on_hand'],3)
        self.assertEqual(self.item()['etsy_qty'],999)

    def test_reservation_shipping_and_repeated_sync(self):
        self.act('set',5)
        app.apply_snapshot(catalog(),[transaction()],{'401'})
        self.assertEqual((self.item()['on_hand'],self.item()['reserved'],self.item()['free']),(5,2,3))
        for _ in range(3):app.apply_snapshot(catalog(),[transaction('shipped')],{'401'})
        self.assertEqual((self.item()['on_hand'],self.item()['reserved']),(3,0))

    def test_initial_historical_shipments_do_not_reduce_count(self):
        self.act('set',5)
        app.apply_snapshot(catalog(),[transaction('shipped',created=int(time.time())-86400)],{'401'})
        self.assertEqual(self.item()['on_hand'],5)
        self.assertEqual(self.item()['sold30'],2)

    def test_order_bought_and_shipped_between_syncs(self):
        self.act('set',5)
        with app.connect() as db:app.put_cfg(db,'stock_last_sync',int(time.time())-100)
        tx=transaction('shipped',created=int(time.time())-50)
        app.apply_snapshot(catalog(),[tx],{'401'})
        app.apply_snapshot(catalog(),[tx],{'401'})
        self.assertEqual(self.item()['on_hand'],3)

    def test_cancellation_and_removed_line_release_only(self):
        for status in ('excluded','review'):
            app.apply_snapshot(catalog(),[transaction()],{'401'})
            self.act('set',5)
            app.apply_snapshot(catalog(),[transaction(status)],{'401'})
            self.assertEqual((self.item()['on_hand'],self.item()['reserved']),(5,0))
        app.apply_snapshot(catalog(),[transaction()],{'401'})
        app.apply_snapshot(catalog(),[],{'401'})
        self.assertEqual(self.item()['reserved'],0)
        self.assertEqual(self.item()['on_hand'],5)

    def test_short_stock_shipment_warns_and_clamps(self):
        self.act('set',1)
        app.apply_snapshot(catalog(),[transaction()],{'401'})
        app.apply_snapshot(catalog(),[transaction('shipped')],{'401'})
        self.assertEqual(self.item()['on_hand'],0)
        self.assertIn('nachzählen',self.item()['notice'])

    def test_print_finish_cancel_and_undo(self):
        self.act('set',1)
        self.act('printing',5)
        self.assertEqual(self.item()['need'],0)
        self.act('finish',4)
        self.assertEqual((self.item()['on_hand'],self.item()['in_print']),(5,1))
        self.act('cancel',1)
        app.undo_action(app.overview()['undo'])
        self.assertEqual(self.item()['in_print'],1)
        with self.assertRaises(ValueError):self.act('finish',2)
        self.assertEqual(self.item()['on_hand'],5)

    def test_undo_cannot_override_shipment(self):
        self.act('set',5)
        undo=app.overview()['undo']
        app.apply_snapshot(catalog(),[transaction()],{'401'})
        app.apply_snapshot(catalog(),[transaction('shipped')],{'401'})
        with self.assertRaises(ValueError):app.undo_action(undo)
        self.assertEqual(self.item()['on_hand'],3)

    def test_edit_revision_and_validation(self):
        self.act('set',2)
        revision=self.item()['revision']
        self.act('adjust',delta=1)
        with self.assertRaises(ValueError):self.act('set',0,revision=revision)
        for value in (-1,1.5,True,'2',None):
            with self.assertRaises(ValueError):self.act('set',value)
        self.assertEqual(self.item()['on_hand'],3)

    def test_parallel_plus_is_atomic(self):
        self.act('set',0)
        errors=[]
        def increment():
            try:self.act('adjust',delta=1)
            except Exception as e:errors.append(e)
        threads=[threading.Thread(target=increment) for _ in range(15)]
        for t in threads:t.start()
        for t in threads:t.join()
        self.assertFalse(errors)
        self.assertEqual(self.item()['on_hand'],15)

    def test_variants_and_product_id_change(self):
        app.apply_snapshot(catalog(50,2),[transaction(product='201')],{'401'})
        byid={i['id']:i for i in app.overview()['products'][0]['items']}
        # Retired default and new white share a product id in this synthetic transition;
        # ambiguity is explicit, never silently booked against a different variant.
        self.assertEqual(app.overview()['products'][0]['unmatched'],2)
        with app.connect() as db:db.execute("DELETE FROM stock_items WHERE id='101-default'")
        app.apply_snapshot(catalog(50,2),[transaction(product='202')],{'401'})
        byid={i['id']:i for i in app.overview()['products'][0]['items']}
        self.assertEqual(byid['101-black']['reserved'],2)
        self.assertEqual(byid['101-white']['reserved'],0)
        app.mutate_stock({'id':'101-white','action':'set','quantity':4,'revision':0})
        cat=catalog(50,2)
        row=cat[0][3][0]
        cat[0][3][0]=(*row[:2],'209',*row[3:])
        app.apply_snapshot(cat,[],set())
        byid={i['id']:i for i in app.overview()['products'][0]['items']}
        self.assertEqual(byid['101-white']['on_hand'],4)

    def test_recommendations_and_made_to_order(self):
        r=app.recommendation(3,1,2,7,12,2,7,False)
        self.assertEqual(r['need'],5)
        self.assertEqual(r['coverage'],1)
        self.assertEqual(app.recommendation(3,0,5,7,12,2,7,True)['need'],2)
        self.assertEqual(app.recommendation(0,0,0,0,0,2,7,True)['need'],0)
        self.assertEqual(app.recommendation(0,0,0,0,0,2,7,False,False)['need'],0)

    def test_sales_window_bestseller_and_idempotence(self):
        tx=transaction(qty=6)
        old=transaction(qty=80,tid='302',created=int(time.time())-32*86400)
        for _ in range(2):app.apply_snapshot(catalog(),[tx,old],{'401'})
        p=app.overview()['products'][0]
        self.assertEqual(p['sold30'],6)
        self.assertEqual(p['sold7'],6)
        self.assertTrue(p['bestseller'])

    def test_absent_catalog_not_recommended_but_stock_retained(self):
        self.act('set',2)
        app.apply_snapshot([],[],set())
        self.assertEqual(app.overview()['products'][0]['state'],'removed')
        self.assertEqual(self.item()['on_hand'],2)
        self.assertEqual(self.item()['need'],0)

    def test_api_inventory_failure_preserves_stock(self):
        self.act('set',5)
        cat=catalog()
        cat[0]=(cat[0][0],'','Bitte Etsy erneut verbinden.',[],False)
        app.apply_snapshot(cat,[],set(),'Berechtigung fehlt')
        self.assertEqual(self.item()['on_hand'],5)
        self.assertIn('verbinden',app.overview()['products'][0]['inventory_error'])

    def test_snapshot_rollback(self):
        self.act('set',3)
        cat=catalog(10)
        bad=({'title':'Bad'},'','',[],True)
        with self.assertRaises(KeyError):app.apply_snapshot(cat+[bad],[],set())
        self.assertEqual(self.item()['etsy_qty'],50)

    def test_migration_keeps_legacy_and_auth(self):
        with app.connect() as db:
            app.put_cfg(db,'keystring','synthetic-test')
            db.execute('CREATE TABLE legacy_test(value INTEGER)')
            db.execute('INSERT INTO legacy_test VALUES(7)')
        self.act('set',4)
        app.init_db()
        with app.connect() as db:
            self.assertEqual(app.cfg(db,'keystring'),'synthetic-test')
            self.assertEqual(db.execute('SELECT value FROM legacy_test').fetchone()[0],7)
        self.assertEqual(self.item()['on_hand'],4)

    def test_catalog_uses_inventory_properties_and_keeps_etsy_quantity_separate(self):
        listing={'listing_id':101,'title':'Test &amp; Artikel','quantity':99,'state':'active'}
        inventory={'products':[{'product_id':201,'property_values':[{'property_id':1,'property_name':'Farbe','value_ids':[11],'values':['Weiß']}], 'offerings':[{'quantity':8,'is_enabled':True},{'quantity':8,'is_enabled':True}]}]}
        def request(path,params=None):
            if path.endswith('/images'):return {'results':[]}
            if path.endswith('/inventory'):return inventory
            raise AssertionError(path)
        with patch.object(app,'pages',side_effect=lambda path,params:[listing] if params['state']=='active' else []),patch.object(app,'api_request',side_effect=request),patch.object(app.time,'sleep'):
            result,warning,candidates=app.fetch_catalog('501')
        self.assertFalse(warning)
        row=result[0][3][0]
        self.assertEqual(row[3],'Farbe: Weiß')
        self.assertEqual(row[5],8)  # Shared readiness offerings aren't summed.
        self.assertEqual(row[4],app.signature([{'property_id':1,'value_id':11}],True))
        app.apply_snapshot(result,[],set())
        product=app.overview()['products'][0]
        self.assertEqual(product['etsy_qty'],99)
        self.assertEqual(product['items'][0]['etsy_qty'],8)
        self.assertIsNone(product['items'][0]['on_hand'])

    def test_catalog_permission_fallback_is_visible(self):
        def paged(path,params=None):
            if path.endswith('/active'):return [{'listing_id':101,'title':'Test','quantity':50}]
            raise RuntimeError('Etsy API meldet HTTP 403')
        def request(path,params=None):
            if path.endswith('/images'):return {'results':[]}
            raise RuntimeError('Etsy API meldet HTTP 403')
        with patch.object(app,'pages',side_effect=paged),patch.object(app,'api_request',side_effect=request),patch.object(app.time,'sleep'):
            result,warning,candidates=app.fetch_catalog('501')
        self.assertIn('erneut verbinden',warning)
        self.assertFalse(result[0][4])
        self.assertIn('erneut verbinden',result[0][2])

    def test_fetch_verifies_missing_open_order_instead_of_assuming_shipped(self):
        self.act('set',4)
        app.apply_snapshot(catalog(),[transaction()],{'401'})
        receipt={'receipt_id':401,'status':'canceled','transactions':[{'transaction_id':301,'listing_id':101,'product_id':201,'quantity':2}]}
        with patch.object(app,'pages',return_value=[]),patch.object(app,'api_request',return_value=receipt) as request,patch.object(app.time,'sleep'):
            txs,rids=app.fetch_receipts('501')
        request.assert_called_once_with('/application/shops/501/receipts/401')
        app.apply_snapshot(catalog(),txs,rids)
        self.assertEqual(self.item()['on_hand'],4)
        self.assertEqual(self.item()['reserved'],0)


    def test_order_carousel_stores_only_open_receipts_and_preserves_stock(self):
        self.act('set', 6)
        orders=[
            ('401',int(time.time())-120, int(time.time())+86400,
             'Musterkunde',json.dumps([{'listing_id':'101','title':'Testprodukt',
             'quantity':2,'variant':'Farbe: Weiß'}])),
        ]
        tx=transaction()
        app.apply_snapshot(catalog(),[tx],{'401'},orders=orders)
        state=app.overview()
        self.assertEqual(len(state['orders']),1)
        self.assertEqual(state['orders'][0]['customer'],'Musterkunde')
        self.assertEqual(state['orders'][0]['quantity'],2)
        self.assertEqual(state['orders'][0]['items'][0]['variant'],'Farbe: Weiß')
        self.assertEqual(self.item()['on_hand'],6)
        app.apply_snapshot(catalog(),[transaction('excluded')],{'401'},orders=[])
        self.assertEqual(app.overview()['orders'],[])
        self.assertEqual(self.item()['on_hand'],6)
        self.assertEqual(self.item()['reserved'],0)

    def test_orders_use_cached_german_titles_without_etsy_calls(self):
        lines=[{'listing_id':'101','title':'English buyer title','quantity':1},
               {'listing_id':'999','title':'Unknown English title','quantity':1}]
        app.apply_snapshot(None,[],set(),orders=[('401',1,2,'Musterkunde',json.dumps(lines))])
        with patch.object(app,'api_request',side_effect=AssertionError('No extra API calls')):
            displayed=app.overview()['orders'][0]['items']
        self.assertEqual(displayed[0]['title'],'Testprodukt')
        self.assertEqual(displayed[1]['title'],'Artikel 999')
        with app.connect() as db:
            stored=json.loads(db.execute('SELECT lines_json FROM stock_receipts').fetchone()[0])
        self.assertEqual(stored[0]['title'],'English buyer title')

    def test_order_carousel_migration_keeps_existing_stock(self):
        self.act('set', 4)
        app.init_db()
        with app.connect() as db:
            self.assertIsNotNone(db.execute(
                "SELECT name FROM sqlite_master WHERE name='stock_receipts'"
            ).fetchone())
        self.assertEqual(self.item()['on_hand'],4)
        self.assertEqual(app.overview()['orders'],[])

    def test_receipt_carousel_metadata_from_etsy(self):
        order={
            'receipt_id':401,'status':'paid','is_paid':True,
            'name':'Anna Beispiel','create_timestamp':(1700000*1000),
            'expected_ship_date':(1700200*1000),
            'transactions':[{
                'transaction_id':301,'listing_id':101,'product_id':201,
                'title':'Katze mit Laterne','quantity':2,
                'variations':[{'formatted_name':'Katzenfarbe','formatted_value':'Schwarz'}]
            }]
        }
        with patch.object(app,'pages',side_effect=[
            [order],[order]
        ]),patch.object(app.time,'sleep'):
            transactions,ids,orders=app.fetch_receipts('501',include_orders=True)
        self.assertEqual(len(transactions),1)
        self.assertEqual(ids,{'401'})
        self.assertEqual(orders[0][2],(1700200*1000))
        self.assertEqual(orders[0][3],'Anna Beispiel')
        self.assertEqual(json.loads(orders[0][4])[0]['variant'],'Katzenfarbe: Schwarz')
        order['status']='canceled'
        with patch.object(app,'pages',side_effect=[
            [order],[order]
        ]),patch.object(app.time,'sleep'):
            _transactions,_ids,orders=app.fetch_receipts('501',include_orders=True)
        self.assertEqual(orders,[])

    def test_refunds_and_payment_status(self):
        self.assertEqual(app.receipt_status({'status':'paid','is_paid':True}),'open')
        self.assertEqual(app.receipt_status({'status':'paid','is_shipped':True}),'shipped')
        self.assertEqual(app.receipt_status({'status':'completed','refunds':[{}]}),'review')
        self.assertEqual(app.receipt_status({'status':'payment processing'}),'review')

    def test_brand_logo_svg_is_well_formed(self):
        import base64
        import xml.etree.ElementTree as ET
        svg=(Path(__file__).resolve().parents[1]/
             'print_pulse_druckplaner/web/brand.svg').read_text(encoding='utf-8')
        element=ET.fromstring(svg)
        self.assertEqual(element.tag,'{http://www.w3.org/2000/svg}svg')
        data=svg.split('data:image/webp;base64,',1)[1].split('"',1)[0]
        self.assertTrue(base64.b64decode(data).startswith(b'RIFF'))


    def test_receipt_only_sync_keeps_listings_and_physical_stock(self):
        self.act('set',5)
        before=app.overview()
        app.apply_snapshot(None,[transaction()],{'401'},orders=[])
        after=app.overview()
        self.assertEqual(after['products'][0]['state'],'active')
        self.assertEqual(after['products'][0]['items'][0]['on_hand'],5)
        self.assertEqual(after['products'][0]['items'][0]['reserved'],2)
        self.assertEqual(before['last_catalog_sync'],after['last_catalog_sync'])

    def test_cached_catalog_is_skipped_for_fifteen_minute_order_sync(self):
        self.act('set',6)
        with app.connect() as db:
            app.put_cfg(db,'shop_id','501')
            app.put_cfg(db,'stock_last_catalog_sync',int(time.time()))
        with patch.object(app,'fetch_catalog',side_effect=AssertionError('Catalog should be cached')) as cat,\
             patch.object(app,'fetch_receipts',return_value=([transaction()],{'401'},[])) as sales,\
             patch.object(app,'refresh_shop_availability') as availability:
            app.synchronize()
        cat.assert_not_called()
        sales.assert_called_once_with('501',include_orders=True)
        availability.assert_called_once()
        self.assertEqual(self.item()['on_hand'],6)
        self.assertEqual(self.item()['reserved'],2)

    def test_incremental_receipts_do_not_remove_unchanged_open_orders(self):
        order=('401',int(time.time())-120,0,'Musterkunde',json.dumps([{'listing_id':'101','quantity':2,'title':'Testprodukt'}]))
        app.apply_snapshot(catalog(),[transaction()],{'401'},orders=[order])
        cursor=int(time.time())
        with patch.object(app,'pages',return_value=[]) as paged, patch.object(app,'api_request') as single:
            txs,ids,orders=app.fetch_receipts('501',include_orders=True,modified_since=cursor,reconcile_open=False)
        paged.assert_called_once()
        self.assertEqual(paged.call_args.args[1]['min_last_modified'],cursor-app.RECEIPT_OVERLAP)
        single.assert_not_called()
        app.apply_snapshot(None,txs,ids,orders=orders)
        self.assertEqual(app.overview()['orders'][0]['id'],'401')

    def test_regular_delta_skips_catalog_variants_and_shop_counter(self):
        now=int(time.time())
        with app.connect() as db:
            app.put_cfg(db,'shop_id','501')
            for key in ('stock_last_catalog_sync','stock_receipt_cursor','stock_last_receipt_reconcile',
                        'stock_last_open_reconcile','stock_last_availability_sync','stock_last_variant_sync',
                        'stock_last_shop_counter'):
                app.put_cfg(db,key,now)
        with patch.object(app,'fetch_receipts',return_value=([],set(),[])) as receipts, \
             patch.object(app,'refresh_shop_availability') as availability, \
             patch.object(app,'fetch_catalog') as catalog_fetch, patch.object(app,'api_request') as request:
            app.synchronize()
        receipts.assert_called_once_with('501',include_orders=True,modified_since=now,reconcile_open=False)
        availability.assert_not_called()
        catalog_fetch.assert_not_called()
        request.assert_not_called()
        with app.connect() as db:
            self.assertGreaterEqual(int(app.cfg(db,'stock_receipt_cursor')),now)

    def test_daily_counter_is_local_and_counts_attempts(self):
        with patch.object(app,'etsy_api_day',return_value='2026-01-01'):
            app.count_etsy_request()
            app.count_etsy_request()
            self.assertEqual(app.overview()['etsy_api_calls_today'],2)
        with patch.object(app,'etsy_api_day',return_value='2026-01-02'):
            self.assertEqual(app.overview()['etsy_api_calls_today'],0)
            app.count_etsy_request()
            self.assertEqual(app.overview()['etsy_api_calls_today'],1)

    def test_catalog_failure_still_keeps_confirmed_orders_and_counted_stock(self):
        self.act('set',8)
        with app.connect() as db:
            app.put_cfg(db,'shop_id','501')
            app.put_cfg(db,'stock_last_catalog_sync',int(time.time())-app.CATALOG_INTERVAL-5)
        with patch.object(app,'fetch_receipts',return_value=([transaction()],{'401'},[])),\
             patch.object(app,'fetch_catalog',side_effect=app.EtsyRateLimited('Retry later')):
            with self.assertRaises(app.EtsyRateLimited):
                app.synchronize()
        self.assertEqual(self.item()['on_hand'],8)
        self.assertEqual(self.item()['reserved'],2)
        self.assertEqual(app.overview()['products'][0]['state'],'active')

    def test_http_429_retry_after_persists_cooldown_and_prevents_retries(self):
        with app.connect() as db:
            app.put_cfg(db,'keystring','synthetic')
            app.put_cfg(db,'shared_secret','synthetic')
            app.put_cfg(db,'access_token','synthetic')
            app.put_cfg(db,'expires_at',int(time.time())+3600)
        error=urllib.error.HTTPError('https://api.etsy.com/',429,'Too many requests',
                                     {'retry-after':'1800'},None)
        with patch.object(app.urllib.request,'urlopen',side_effect=error) as request,\
             patch.object(app.time,'sleep'):
            with self.assertRaisesRegex(app.EtsyRateLimited,'pausiert'):
                app.api_request('/application/test')
            until=app.rate_limit_until()
            self.assertGreaterEqual(until,int(time.time())+1750)
            with self.assertRaises(app.EtsyRateLimited):
                app.api_request('/application/test')
            with self.assertRaises(app.EtsyRateLimited):
                app.run_sync()
            request.assert_called_once()
        with app.connect() as db:
            self.assertEqual(int(app.cfg(db,'etsy_rate_limit_until')),until)
        self.assertEqual(app.overview()['cooldown_until'],until)

    def test_image_lookup_does_not_swallow_rate_limit(self):
        listing={'listing_id':101,'title':'Test','quantity':50,'state':'active'}
        def request(path,params=None):
            raise app.EtsyRateLimited('Wait for Etsy')
        with patch.object(app,'pages',side_effect=lambda path,params:[listing] if params['state']=='active' else []),\
             patch.object(app,'api_request',side_effect=request):
            with self.assertRaises(app.EtsyRateLimited):
                app.fetch_catalog('501')

    def test_no_etsy_write_api(self):
        with self.assertRaises(ValueError):app.api_request('/application/listings/101',method='PUT')

    def test_ingress_and_http_stock(self):
        server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler)
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        base='http://127.0.0.1:'+str(server.server_port)
        try:
            with self.assertRaises(urllib.error.HTTPError) as ctx:urllib.request.urlopen(base+'/api/status')
            self.assertEqual(ctx.exception.code,403)
            with patch.object(app,'INGRESS_PEER','127.0.0.1'):
                response=urllib.request.urlopen(base+'/')
                self.assertIn("script-src 'self'",response.headers['Content-Security-Policy'])
                self.assertNotIn("'unsafe-inline'",response.headers['Content-Security-Policy'])
                with urllib.request.urlopen(base+'/printer-farm-frame.html') as farm_frame:
                    self.assertIn("style-src 'self' 'unsafe-inline'",farm_frame.headers['Content-Security-Policy'])
                    self.assertIn("script-src 'self';",farm_frame.headers['Content-Security-Policy'])
                    self.assertIn(b'printer-farm-frame.js',farm_frame.read())
                logo=urllib.request.urlopen(base+'/brand.svg')
                self.assertEqual(logo.headers.get_content_type(),'image/svg+xml')
                self.assertIn(b'data:image/webp;base64,',logo.read())
                # v0.11.39: Home Assistant must actually serve the optional
                # component UI script referenced in index.html (previously 404).
                html_page=response.read().decode('utf-8')
                self.assertIn('components-ui.js',html_page)
                components_asset=urllib.request.urlopen(base+'/components-ui.js')
                self.assertEqual(components_asset.status,200)
                self.assertEqual(components_asset.headers.get_content_type(),'application/javascript')
                self.assertIn(b'Vorproduktion verwenden',components_asset.read())
                # The new compact priority panel requires a second allowed
                # static script; guard against the 0.11.38 missing-route bug.
                self.assertIn('priority-ui.js',html_page)
                priority_asset=urllib.request.urlopen(base+'/priority-ui.js')
                self.assertEqual(priority_asset.status,200)
                self.assertEqual(priority_asset.headers.get_content_type(),'application/javascript')
                self.assertIn(b'priorityCandidates',priority_asset.read())
                audit=json.load(urllib.request.urlopen(base+'/api/audit?limit=25'))
                self.assertIn('events',audit)
                backup=urllib.request.urlopen(base+'/api/backup')
                self.assertEqual(backup.headers.get_content_type(),'application/zip')
                self.assertIn('attachment;',backup.headers.get('Content-Disposition'))
                with zipfile.ZipFile(io.BytesIO(backup.read())) as z:
                    self.assertIn('production.sqlite3',z.namelist())
                    self.assertIn('manifest.json',z.namelist())
                    manifest=json.loads(z.read('manifest.json'))
                    self.assertEqual(manifest['format'],'print-pulse-backup')
                    self.assertTrue(manifest['contains_credentials'])
                payload=json.dumps({'id':'101-default','action':'set','quantity':8,'revision':0}).encode()
                request=urllib.request.Request(base+'/api/stock',data=payload,headers={'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'})
                result=json.load(urllib.request.urlopen(request))
                self.assertEqual(result['products'][0]['items'][0]['on_hand'],8)
                request.add_header('Sec-Fetch-Site','cross-site')
                with self.assertRaises(urllib.error.HTTPError) as ctx:urllib.request.urlopen(request)
                self.assertEqual(ctx.exception.code,403)
        finally:server.shutdown();server.server_close();thread.join()


if __name__=='__main__':unittest.main()
