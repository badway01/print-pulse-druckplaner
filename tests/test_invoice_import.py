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
