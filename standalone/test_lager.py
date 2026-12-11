import base64, http.client, json, os, sqlite3, ssl, sys, tempfile, threading, urllib.request, zipfile
from pathlib import Path
from http.server import ThreadingHTTPServer
import unittest

TMP=tempfile.TemporaryDirectory()
os.environ["PP_LAGER_HOME"]=TMP.name
sys.path.insert(0,str(Path(__file__).resolve().parent))
import lager

class TestStandalone(unittest.TestCase):
    def setUp(self):
        self.home=tempfile.TemporaryDirectory()
        self.addCleanup(self.home.cleanup)
        lager.DATA=Path(self.home.name)
        lager.core.DB_PATH=lager.DATA/"production.sqlite3"
        lager.core.init_db()
    def test_booking_and_import(self):
        d={"request_key":"test-standalone-123456","quantity":3,"total_price_cents":4350,"vendor":"Test","barcode":"4006381333931","new_filament":{"brand":"ZIRO","material":"PLA","color":"Candy Red","internal_code":"9","color_hex":"#c01234","spool_g":1000}}
        result=lager.book(d)
        fid=result["filament_id"]
        self.assertEqual(result["stock_qty"],3)
        self.assertTrue(lager.book(d)["replayed"])
        self.assertEqual(lager.lookup(d["barcode"])["filament_id"],fid)
        self.assertEqual(lager.inventory()["filaments"][0]["price_cents"],1450)
        self.assertEqual(len(lager.history()["events"]),1)
        lager.core.filament_mutate({"id":fid,"action":"open"})
        lager.core.filament_mutate({"id":fid,"action":"empty"})
        self.assertEqual(lager.inventory()["filaments"][0]["stock_qty"],2)
        with lager.core.connect() as db:lager.core.put_cfg(db,"test_token","private")
        snapshot=lager.backup()
        z=lager.DATA/"source.zip"
        with zipfile.ZipFile(z,"w") as archive: archive.write(lager.DATA/"Backups"/snapshot,"production.sqlite3")
        with tempfile.TemporaryDirectory() as dest:
            lager.core.DB_PATH=Path(dest)/"production.sqlite3"
            lager.core.init_db()
            lager.import_backup(z)
            self.assertEqual(lager.inventory()["filaments"][0]["stock_qty"],2)
            self.assertEqual(lager.lookup(d["barcode"])["filament_id"],fid)
            self.assertEqual(len(lager.history()["events"]),1)
            with lager.core.connect() as db:self.assertEqual(lager.core.cfg(db,"test_token",""),"")
            with self.assertRaises(ValueError):lager.import_backup(z)
    def test_http(self):
        with ThreadingHTTPServer(("127.0.0.1",0),lager.Handler) as s:
            thread=threading.Thread(target=s.serve_forever,daemon=True);thread.start()
            try:
                url="http://127.0.0.1:"+str(s.server_port)
                with urllib.request.urlopen(url+"/api/inventory") as r:self.assertEqual(json.load(r)["filaments"],[])
                with urllib.request.urlopen(url+"/") as r:self.assertIn(b"Barcode scannen",r.read())
                with self.assertRaises(urllib.error.HTTPError) as e:urllib.request.urlopen(url+"/api/status")
                self.assertEqual(e.exception.code,404)
                req=urllib.request.Request(url+"/api/backup",data=b"{}",headers={"Content-Type":"application/json","Origin":"https://example.com"})
                with self.assertRaises(urllib.error.HTTPError) as e:urllib.request.urlopen(req)
                self.assertEqual(e.exception.code,403)
            finally:s.shutdown();thread.join()


    def test_local_https_requires_password(self):
        ctx,password,cert=lager.prepare_lan("192.168.123.45")
        self.assertTrue(cert.is_file())
        with ThreadingHTTPServer(("127.0.0.1",0),lager.Handler) as s:
            s.lan_host="192.168.123.45";s.lan_password=password
            s.socket=ctx.wrap_socket(s.socket,server_side=True)
            thread=threading.Thread(target=s.serve_forever,daemon=True);thread.start()
            try:
                trust=ssl.create_default_context(cafile=str(cert.parent/"root.pem"))
                # Test loopback transport against a certificate issued for the private LAN IP.
                trust.check_hostname=False
                for auth,status in [(None,401),("Basic "+base64.b64encode(("lager:"+password).encode()).decode(),200)]:
                    c=http.client.HTTPSConnection("127.0.0.1",s.server_port,context=trust)
                    headers={"Host":"192.168.123.45:"+str(s.server_port)}
                    if auth:headers["Authorization"]=auth
                    c.request("GET","/api/inventory",headers=headers)
                    r=c.getresponse();self.assertEqual(r.status,status);r.read();c.close()
            finally:s.shutdown();thread.join()

if __name__=="__main__":unittest.main()
