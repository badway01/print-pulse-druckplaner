import sqlite3
import unittest
from print_pulse_druckplaner import filament_purchases as fp

class InvoiceTests(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.db.row_factory=sqlite3.Row
        self.db.execute('CREATE TABLE filament_spools (id INTEGER PRIMARY KEY,brand TEXT,material TEXT,color TEXT,manufacturer_code TEXT,color_hex TEXT,internal_code TEXT,stock_qty INTEGER,open_qty INTEGER,price_cents INTEGER,cart_qty INTEGER,updated INTEGER,spool_g INTEGER)')
        fp.schema(self.db)
        self.db.execute("INSERT INTO filament_spools VALUES(1,'Bambu Lab','PLA Basic','Bordeaux Rot','10205','#771122','7',0,0,NULL,0,0,1000)")
        self.source="""Bambu Lab EU
Invoice Number: TESTINV001
Order Number: TESTORD001
Invoice Date: 2026-01-02
PLA Matte
SKU: A01-W2-1.75-1000-          2    €16.99    €15.97   DE MwSt(19%)   €2.88   €18.01
SPLFREE
Variant: Elfenbeinweiß (11100) /
Nachfüllung / 1 kg

PLA Basic
SKU: A00-R2-1.75-1000-           1    €16.99    €7.99    DE MwSt(19%)    €1.44   €9.00
SPLFREE
Variant: Kastanienrot (10205) /
Nachfüllung / 1 kg

Bambu Lab AMS HT
SKU: SA008-EU                    1    €109.00   DE MwSt(19%)   €17.40   €109.00
Variant: H2D
"""
    def tearDown(self):
        self.db.close()
    def test_exact_discount_and_color(self):
        result=fp.parse_bambu_invoice(self.source,self.db)
        self.assertEqual([x['gross_cents'] for x in result['items']],[1801,900])
        self.assertEqual(result['items'][1]['filament_id'],1)
        self.assertEqual(result['excluded'],['SA008-EU'])
    def test_bad_price_rejected(self):
        with self.assertRaises(ValueError):
            fp.parse_bambu_invoice(self.source.replace('€18.01','€18.02'),self.db)
    def test_book_learn_duplicate_and_price(self):
        data=fp.parse_bambu_invoice(self.source,self.db)
        data['items'][0]['skip']=True
        data.update(fingerprint='a'*64,received=True)
        self.assertEqual(fp.invoice_book(self.db,data,None)['booked'],1)
        with self.assertRaises(ValueError):fp.invoice_book(self.db,data,None)
        self.assertTrue(fp.parse_bambu_invoice(self.source.replace('TESTINV001','TESTINV002').replace('TESTORD001','TESTORD002'),self.db)['items'][1]['learned'])
        fp.quick_book(self.db,{'filament_id':1,'quantity':1,'total_price_cents':1300,'request_key':'later_receipt_123456'})
        rid=self.db.execute('SELECT MIN(id) FROM pp_filament_quick_receipts').fetchone()[0]
        fp.correct_quick_price(self.db,{'receipt_id':rid,'expected_total_cents':900,'total_price_cents':700})
        row=self.db.execute('SELECT stock_qty,price_cents FROM filament_spools').fetchone()
        self.assertEqual(tuple(row),(2,1000))
        self.assertEqual(fp.invoice_overview(self.db)['imports'][0]['total_cents'],700)


    def test_document_partial_import_does_not_book_stock(self):
        src=self.source.replace('Kastanienrot (10205) /','Kastanienrot /').replace('€18.01','€18.02')
        data=fp.invoice_document_upload(self.db,b'%PDF-synthetic-partial',src)
        self.assertEqual(len(data['items']),3)
        self.assertEqual(data['items'][1]['manufacturer_code'],'')
        self.assertIsNone(data['items'][0]['gross_cents'])
        self.assertEqual(self.db.execute('SELECT stock_qty FROM filament_spools WHERE id=1').fetchone()[0],0)
        data['items'][1]['filament_id']=1
        data['items'][1]['gross_cents']=900
        data['items'][1]['quantity']=1
        saved=fp.invoice_document_save(self.db,data,None)
        self.assertEqual(self.db.execute('SELECT stock_qty,price_cents FROM filament_spools WHERE id=1').fetchone()[:],(0,None))
        self.assertEqual(len(fp.mail_offers(self.db,1)),1)
        same=fp.invoice_document_upload(self.db,b'%PDF-synthetic-partial','')
        self.assertEqual(same['revision'],saved['revision'])
        offer=fp.mail_offers(self.db,1)[0]
        fp.mail_quick_book(self.db,{'filament_id':1,'mail_line_id':offer['id'],'mail_expected_received':0,'quantity':1,'total_price_cents':900,'request_key':'document_manual_receipt'})
        self.assertEqual(self.db.execute('SELECT stock_qty FROM filament_spools WHERE id=1').fetchone()[0],1)
        self.assertEqual(fp.mail_offers(self.db,1),[])
        self.assertEqual(fp.invoice_document_get(self.db,data['fingerprint'])['items'][1]['received'],1)

    def test_unknown_vendor_and_empty_text_still_saved(self):
        data=fp.invoice_document_upload(self.db,b'%PDF-synthetic-unknown','')
        self.assertEqual(data['items'],[])
        self.assertTrue(data['warnings'])
        saved=fp.invoice_document_save(self.db,data,None)
        self.assertEqual(saved['revision'],1)
        self.assertEqual(len(fp.invoice_document_list(self.db)),1)
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM pp_filament_quick_receipts').fetchone()[0],0)

    def test_sku_alias_without_color_code(self):
        src=self.source.replace('Kastanienrot (10205) /','Kastanienrot /')
        doc=fp.invoice_document_upload(self.db,b'%PDF-one',src)
        doc['items'][1]['filament_id']=1
        fp.invoice_document_save(self.db,doc,None)
        next_doc=fp.invoice_document_upload(self.db,b'%PDF-two',src.replace('TESTINV001','TESTINV002').replace('TESTORD001','TESTORD002'))
        self.assertEqual(next_doc['items'][1]['filament_id'],1)
        self.assertTrue(next_doc['items'][1]['learned'])


    def test_document_overview_distinguishes_pdf_and_confirmed_data(self):
        doc=fp.invoice_document_upload(self.db,b'%PDF-synthetic-overview',self.source)
        row=fp.invoice_document_list(self.db)[0]
        self.assertEqual(row['revision'],0)
        self.assertEqual(row['positions'],3)
        self.assertEqual(row['relevant_positions'],2)
        self.assertEqual(row['assigned'],1)
        self.assertEqual(row['open'],2)
        self.assertGreater(row['created'],0)
        self.assertGreaterEqual(row['updated'],row['created'])
        fp.invoice_document_save(self.db,doc,None)
        row=fp.invoice_document_list(self.db)[0]
        self.assertEqual(row['revision'],1)
        self.assertEqual(row['open'],1)
        self.assertEqual(self.db.execute('SELECT stock_qty FROM filament_spools WHERE id=1').fetchone()[0],0)
