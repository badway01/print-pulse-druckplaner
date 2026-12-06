"""Regression: assets linked by the dashboard must be served by the HA webserver."""
import importlib.util
from pathlib import Path
import re
import unittest
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1] / "print_pulse_druckplaner"
spec = importlib.util.spec_from_file_location("static_asset_app", ROOT / "app.py")
app = importlib.util.module_from_spec(spec)
spec.loader.exec_module(app)


class FakeRequest:
    def __init__(self, path):
        self.path = path

    def allowed(self):
        return True

    def send(self, code, body, mime="application/json; charset=utf-8"):
        return code, body, mime


class StaticAssetsTests(unittest.TestCase):
    def test_status_uses_global_overview(self):
        from unittest.mock import patch
        expected = {'orders': [{'id': 'test'}], 'products': []}
        with patch.object(app, 'overview', return_value=expected) as get_overview:
            code, body, _ = app.Handler.do_GET(FakeRequest('/api/status'))
        self.assertEqual(code, 200)
        self.assertEqual(body, expected)
        get_overview.assert_called_once_with()

    def test_cloud_link_read_and_write(self):
        import json
        import sqlite3
        from contextlib import contextmanager
        from unittest.mock import patch
        db = sqlite3.connect(':memory:')
        db.row_factory = sqlite3.Row
        db.execute('CREATE TABLE config(k TEXT PRIMARY KEY,value TEXT)')
        @contextmanager
        def connection():
            with db:
                yield db
        key = json.dumps([json.dumps(['1','b','*']),'P1S'])
        url = 'https://www.icloud.com/iclouddrive/abc123#Test'
        try:
            with patch.object(app,'connect',connection):
                saved = app.save_production_cloud_link({'key':key,'url':url})
                self.assertEqual(saved['links'],{key:url})
                code,body,_ = app.Handler.do_GET(FakeRequest('/api/production-cloud-links'))
                self.assertEqual((code,body),(200,{'links':{key:url},'profiles':{}}))
                with self.assertRaises(ValueError):
                    app.save_production_cloud_link({'key':key,'url':'https://evil.example/iclouddrive/abc'})
                second=json.dumps([json.dumps(['1','b','*']),'X2D'])
                profile={'slicer':'orca','units':6,'minutes':180}
                saved=app.save_production_cloud_link({'key':key,'keys':[key,second],'url':url,'profile':profile})
                self.assertEqual(saved['links'],{key:url,second:url})
                self.assertEqual(saved['profiles'],{key:profile,second:profile})
                with self.assertRaises(ValueError):
                    app.save_production_cloud_link({'key':key,'url':url,'profile':{'units':0}})
                saved=app.save_production_cloud_link({'key':key,'keys':[key,second],'url':''})
                self.assertEqual(saved['links'],{})
                self.assertEqual(saved['profiles'],{})
        finally:
            db.close()

    def test_printer_farm_frame_assets(self):
        for asset, mime in [('printer-farm-frame.html', 'text/html'), ('printer-farm-frame.js', 'application/javascript')]:
            with self.subTest(asset=asset):
                code, body, content_type = app.Handler.do_GET(FakeRequest('/' + asset))
                self.assertEqual(code, 200)
                self.assertTrue(body)
                self.assertIn(mime, content_type)

    def test_every_index_script_and_stylesheet_is_served(self):
        html = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
        urls = re.findall(r'(?:src|href)="([^"]+)"', html)
        assets = sorted({
            urlsplit(url).path
            for url in urls
            if urlsplit(url).path.endswith((".js", ".css"))
        })
        self.assertIn("farm-ui.js", assets)
        self.assertIn("farm-ui.css", assets)
        self.assertIn("dashboard-order-cards.css", assets)
        for asset in assets:
            with self.subTest(asset=asset):
                code, body, mime = app.Handler.do_GET(FakeRequest("/" + asset))
                self.assertEqual(code, 200, f"Static asset {asset} must not return 404")
                self.assertTrue(body)
                self.assertIn("javascript" if asset.endswith(".js") else "css", mime)


if __name__ == "__main__":
    unittest.main()
