"""Room climate sensor selection: no fabricated measurements."""
import ast
import datetime as dt
import math
import unittest
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1] / 'print_pulse_druckplaner' / 'app.py'
tree = ast.parse(SOURCE.read_text())
nodes = [node for node in tree.body if
         (isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'CLIMATE_FIELDS' for t in node.targets))
         or (isinstance(node, ast.FunctionDef) and node.name == 'climate_snapshot')]
scope = {'dt': dt, 'math': math}
exec(compile(ast.Module(body=nodes, type_ignores=[]), str(SOURCE), 'exec'), scope)
snapshot = scope['climate_snapshot']


class RoomClimateTests(unittest.TestCase):
    def test_discovery_and_missing(self):
        states = {'sensor.panda_sense_pro_aqi': {'state': '14', 'attributes': {}},
                  'sensor.panda_sense_pro_device_temper': {'state': '21.9', 'attributes': {'unit_of_measurement': '°C'}},
                  'sensor.other_co2': {'state': '100'}}
        readings = snapshot(states)['sensors']
        self.assertEqual(len(readings), 8)
        self.assertEqual(readings['aqi']['value'], 14)
        self.assertEqual(readings['temper']['value'], 21.9)
        self.assertIsNone(readings['co2']['value'])
        self.assertEqual(readings['co2']['status'], 'missing')

    def test_ambiguity_and_non_numeric(self):
        states = {'sensor.panda_sense_pro_aqi': {'state': '14'},
                  'sensor.panda_sense_pro_other_aqi': {'state': '20'},
                  'sensor.panda_sense_pro_co2': {'state': 'unavailable'},
                  'sensor.panda_sense_pro_etvoc': {'state': 'nan'}}
        readings = snapshot(states)['sensors']
        self.assertEqual(readings['aqi']['status'], 'ambiguous')
        self.assertIsNone(readings['aqi']['value'])
        self.assertEqual(readings['co2']['status'], 'unavailable')
        self.assertIsNone(readings['etvoc']['value'])

    def test_dashboard_placement(self):
        html = (SOURCE.parent / 'web' / 'index.html').read_text()
        start = html.index('id="printers-shell"')
        end = html.index('id="pp-models-shell"')
        self.assertNotIn('data-workspace="climate"', html)
        self.assertEqual(html.count('id="pp-climate-shell"'), 1)
        self.assertLess(start, html.index('id="pp-farm-load"'))
        self.assertLess(html.index('id="pp-farm-load"'), html.index('id="pp-climate-shell"'))
        self.assertLess(html.index('id="pp-climate-shell"'), html.index('id="printer-connect-grid"'))
        self.assertLess(html.index('id="printer-connect-grid"'), end)
