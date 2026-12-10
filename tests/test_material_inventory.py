"""Material inventory regression tests (legacy IDs and stock are preserved)."""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest

BOOT=tempfile.TemporaryDirectory()
os.environ['PP_DATA_DIR']=BOOT.name
spec=importlib.util.spec_from_file_location('material_v2_app',Path(__file__).resolve().parents[1]/'print_pulse_druckplaner/app.py')
app=importlib.util.module_from_spec(spec)
spec.loader.exec_module(app)

class MaterialV2Tests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        app.DB_PATH=Path(self.temp.name)/'production.sqlite3'
        app.init_db()

    def tearDown(self):
        self.temp.cleanup()

    def save(self,color,code,**kw):
        data={'action':'save','brand':'Bambu Lab','material':'PLA Silk','color':color,
            'color_hex':'#bb0022','internal_code':code,'manufacturer_code':'',
            'stock_qty':2,'open_qty':1,'price':'19,90','purchase_url':'https://example.com/filament',
            'notes':'Test'}
        data.update(kw)
        app.filament_mutate(data)
        return next(f for f in app.filament_overview()['filaments'] if f['color']==color)

    def test_internal_sequence_and_existing_codes(self):
        old=self.save('Rot','2.10')
        first=self.save('Candy Red','I-AUTO',minimum_g=500,spool_g=500)
        second=self.save('Gold','I-AUTO',alternative_ids=[first['id']])
        self.assertEqual(first['internal_code'],'I-001')
        self.assertEqual(second['internal_code'],'I-002')
        self.assertEqual(first['stock_qty'],2)
        self.assertEqual(first['open_qty'],1)
        self.assertEqual(first['spool_g'],500)
        self.assertEqual(first['minimum_g'],500)
        self.assertEqual(second['alternative_ids'],[first['id']])
        edited=self.save('Candy Red','I-AUTO',id=first['id'])
        self.assertEqual(edited['internal_code'],'I-001')
        self.assertEqual(edited['minimum_g'],500)
        promoted=self.save('Candy Red','27',id=first['id'])
        self.assertEqual(promoted['id'],first['id'])
        self.assertEqual(promoted['internal_code'],'27')
        third=self.save('Silber','I-AUTO')
        self.assertEqual(third['internal_code'],'I-003')
        self.assertEqual(next(f for f in app.filament_overview()['filaments'] if f['id']==old['id'])['internal_code'],'2.10')

    def test_price_history_and_duplicate_protection(self):
        f=self.save('Candy Red','I-AUTO')
        with self.assertRaises(ValueError):
            self.save('Anderes Rot',f['internal_code'])
        with app.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            app.filament_purchases.quick_book(db,{'filament_id':f['id'],'quantity':2,'unit_price_cents':1499,'request_key':'material-test-12345678'})
        row=next(x for x in app.filament_overview()['filaments'] if x['id']==f['id'])
        self.assertEqual(row['stock_qty'],4)
        self.assertEqual(row['purchase_history'][0]['cents'],1499)
        self.assertEqual(row['purchase_history'][0]['quantity'],2)

    def test_scanner_binding_and_total_price(self):
        f=self.save('Candy Red','I-AUTO',manufacturer_code='13205',material='PLA Silk+')
        code=app.BAMBU_KNOWN_BARCODE
        with app.connect() as db:
            result=app.filament_barcode_lookup(db,code,False)
            self.assertEqual(result['filament_id'],f['id'])
            app.filament_barcode_bind(db,code,f['id'])
            self.assertEqual(app.filament_barcode_lookup(db,code,False)['filament_id'],f['id'])
            self.assertEqual(app.filament_barcode_lookup(db,'PP-FILAMENT:'+str(f['id']),False)['filament_id'],f['id'])
        with app.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            receipt=app.filament_purchases.quick_book(db,{'filament_id':f['id'],'quantity':3,'total_price_cents':3991,'request_key':'material-scan-test-1234'})
            self.assertEqual(receipt['stock_qty'],5)
            self.assertEqual(receipt['gld_cents'],1594)
            self.assertTrue(app.filament_purchases.quick_book(db,{'filament_id':f['id'],'quantity':3,'total_price_cents':3991,'request_key':'material-scan-test-1234'})['replayed'])
        row=next(x for x in app.filament_overview()['filaments'] if x['id']==f['id'])
        self.assertIn(app.barcode_value(code),row['barcodes'])
        self.assertEqual(row['purchase_url'],'https://example.com/filament')
        self.assertEqual(row['shop_auto']['source'],'manual')
        from reportlab.graphics.barcode.qrencoder import QRCode,QRErrorCorrectLevel
        qr=QRCode(2,QRErrorCorrectLevel.M); qr.addData('PP-FILAMENT:'+str(f['id'])); qr.make()
        self.assertEqual(len(qr.modules),25)


    def test_imported_purchase_partial_receipts(self):
        f=self.save('Testrot','I-AUTO',material='PLA Silk+',manufacturer_code='13205',stock_qty=0)
        data={'vendor':'Bambu Lab','reference':'TEST-PARTIAL','ordered_on':'2026-01-01','lines':[{'brand':'Bambu Lab','material':'PLA Silk+','color':'Testrot','manufacturer_code':'13205','packaging':'refill','grams':1000,'quantity':4,'paid_cents':3602}]}
        p=app.filament_purchases
        with app.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            self.assertEqual(p.mail_import(db,data)['quantity'],4)
            self.assertTrue(p.mail_import(db,data)['duplicate'])
            self.assertEqual(db.execute('SELECT stock_qty FROM filament_spools WHERE id=?',(f['id'],)).fetchone()[0],0)
            line=p.mail_offers(db,f['id'])[0]
            args={'filament_id':f['id'],'quantity':1,'mail_line_id':line['id'],'mail_expected_received':0,'total_price_cents':901,'request_key':'mail-test-partial-0001'}
            self.assertEqual(p.mail_quick_book(db,args)['stock_qty'],1)
            self.assertTrue(p.mail_quick_book(db,args)['replayed'])
            self.assertEqual(p.mail_offers(db,f['id'])[0]['received'],1)
            with self.assertRaises(ValueError):
                p.mail_quick_book(db,{**args,'request_key':'mail-test-partial-0002'})
            with self.assertRaises(ValueError):
                p.mail_quick_book(db,{**args,'request_key':'mail-test-partial-0003','mail_expected_received':1,'total_price_cents':901})
            result=p.mail_quick_book(db,{**args,'request_key':'mail-test-partial-0004','mail_expected_received':1,'quantity':3,'total_price_cents':2701})
            self.assertEqual(result['stock_qty'],4)
            self.assertEqual(p.mail_offers(db,f['id']),[])
            self.assertEqual(db.execute('SELECT SUM(paid_cents) FROM pp_mail_purchase_receipts').fetchone()[0],3602)
            self.assertTrue(p.mail_import(db,data)['duplicate'])


    def test_vendor_history_and_confirmed_invoice(self):
        f=self.save('Testrot','I-AUTO',material='PLA Silk+',manufacturer_code='13205',stock_qty=0)
        p=app.filament_purchases
        with app.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            data={'vendor':'Amazon','reference':'TEST-INVOICE','ordered_on':'2026-01-01','filament_id':f['id'],'quantity':2,'paid_cents':4420}
            self.assertEqual(p.mail_import_position(db,data)['imported'],1)
            self.assertTrue(p.mail_import_position(db,data)['duplicate'])
            line=p.mail_offers(db,f['id'])[0]
            p.mail_quick_book(db,{'filament_id':f['id'],'quantity':1,'mail_line_id':line['id'],'mail_expected_received':0,'total_price_cents':2210,'request_key':'vendor-test-receipt-1'})
        d=app.filament_detail(f['id'],'all')
        self.assertEqual(d['vendors'][0]['vendor'],'Amazon')
        self.assertEqual(d['price_average_cents'],2210)
        self.assertEqual(d['filament']['stock_qty'],1)
        self.assertEqual(app.filament_overview()['next_internal_code'],'I-002')

    def test_bambu_confirmation_exact_prices(self):
        p=app.filament_purchases
        body='Bestellübersicht\n\nPLA Basic x 4\n\nSchwarz (10101) / Nachfüllung / 1 kg\n\nFilament-Großverkauf -€31.94 EUR\n\n€36.02 EUR\n\n€67.96 EUR\n\nZubehör x 1\n\n€10.00 EUR\n\nZwischensumme €46.02 EUR\n\nCredit verwenden -0.00\n\nVersand €4.00 EUR'
        order=p.parse_bambu_mail('Ihre Bestellung EN'+'1'*18+' wurde bestätigt',body,'2026-01-01')
        self.assertIsNotNone(order)
        self.assertEqual(order['lines'][0]['paid_cents'],3602)
        self.assertEqual(order['lines'][0]['quantity'],4)
        self.assertIsNone(p.parse_bambu_mail('Ihre Bestellung EN'+'1'*18+' wurde bestätigt',body.replace('46.02','47.02'),'2026-01-01'))


    def test_shop_resolves_color_code_and_packaging(self):
        from unittest.mock import patch
        row={'brand':'Bambu Lab','material':'PLA Basic','color':'Blau','manufacturer_code':'10601','spool_g':1000,'purchase_url':''}
        variants=[
            {'id':11,'title':'Blue (10601) / Refill / 1 kg','option1':'Blue (10601)','available':True},
            {'id':12,'title':'Blue (10601) / Filament with spool / 1 kg','option1':'Blue (10601)','available':True},
            {'id':13,'title':'Red (10200) / Refill / 1 kg','option1':'Red (10200)'},
            {'id':14,'title':'Blue (10601) / Refill / 0.5 kg','option1':'Blue (10601)'}
        ]
        with patch.object(app,'bambu_shop_variants',return_value=variants):
            result=app.filament_shop_link(row,True)
            self.assertEqual(result['source'],'choices')
            self.assertEqual([x['id'] for x in result['variants']],['11','12'])
            self.assertTrue(result['variants'][0]['url'].endswith('?variant=11'))
        with patch.object(app,'bambu_shop_variants',return_value=[variants[1]]):
            self.assertEqual(app.filament_shop_link(row,True)['source'],'variant')
        with patch.object(app,'bambu_shop_variants',return_value=[variants[2]]):
            self.assertEqual(app.filament_shop_link(row,True)['source'],'product')
        self.assertEqual(app.filament_shop_link({**row,'purchase_url':'https://example.com/filament'},True)['source'],'manual')

if __name__=='__main__':
    unittest.main()
