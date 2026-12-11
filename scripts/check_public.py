"""Reject obviously unsafe artifacts and plausible embedded private identifiers."""
from pathlib import Path
import re
import sys

root=Path(__file__).resolve().parents[1]
allowed={'print_pulse_druckplaner/web/brand.svg', 'tests/ui.cjs', 'tests/ui_safari.cjs', 'tests/preview.py', 'print_pulse_druckplaner/web/app.js', 'print_pulse_druckplaner/config.yaml', 'repository.yaml', 'print_pulse_druckplaner/README.md', '.github/workflows/validate.yml', 'scripts/check_public.py', 'print_pulse_druckplaner/app.py', 'CHANGELOG.md', 'print_pulse_druckplaner/Dockerfile', 'print_pulse_druckplaner/CHANGELOG.md', '.gitignore', 'README.md', 'print_pulse_druckplaner/web/index.html', 'tests/test_order_prints.py', 'tests/test_stock.py', 'tests/test_filaments.py', 'tests/test_master.py', 'tests/test_etsy_stock_alert.py', 'tests/test_printer_monitor.py', 'print_pulse_druckplaner/web/style.css', 'print_pulse_druckplaner/components.py', 'print_pulse_druckplaner/safety.py', 'print_pulse_druckplaner/web/components-ui.js', 'print_pulse_druckplaner/web/catalog-3mf-info.js', 'print_pulse_druckplaner/web/priority-ui.js', 'print_pulse_druckplaner/web/import-ui.js', 'tests/test_etsy_imports.py', 'tests/test_components.py', 'tests/test_order_reservation_quick.py', 'tests/test_direct_component_completion.py', 'tests/test_safety.py', 'print_pulse_druckplaner/local_orders.py', 'print_pulse_druckplaner/local_order_pdf.py', 'print_pulse_druckplaner/web/local-orders-ui.js', 'tests/test_local_orders.py', 'tests/local_ui.cjs', 'tests/local_mobile_ui.cjs', 'tests/local_shipping_ui.cjs', 'print_pulse_druckplaner/web/dialog-behavior.js', 'tests/dialog_ui.cjs', 'print_pulse_druckplaner/web/order-zoom-ui.js', 'print_pulse_druckplaner/web/stock-orders-ui.js', 'tests/stock_orders_ui.cjs', 'tests/test_priority_dismiss.py', 'print_pulse_druckplaner/economics.py', 'print_pulse_druckplaner/cost_v2.py', 'tests/test_cost_v2.py', 'print_pulse_druckplaner/web/economics-ui.js', 'tests/test_economics.py', 'tests/test_filament_planner.py', 'print_pulse_druckplaner/filament_planner.py', 'print_pulse_druckplaner/web/filament-planner-ui.js', 'print_pulse_druckplaner/web/filament-planner.css', 'print_pulse_druckplaner/filament_purchases.py', 'print_pulse_druckplaner/web/filament-purchases-ui.js', 'print_pulse_druckplaner/web/filament-purchases.css', 'tests/test_filament_purchases.py', 'tests/filament_purchases_ui.cjs', 'tests/master_picker_ui.cjs', 'tests/order_part_master_ui.cjs', 'tests/order_existing_master_ui.cjs', 'print_pulse_druckplaner/web/install-slicer-helper-mac.command', 'print_pulse_druckplaner/master_insights.py', 'print_pulse_druckplaner/web/master-insights-ui.js', 'tests/test_master_insights.py', 'tests/test_existing_master_printers.py', 'print_pulse_druckplaner/farm_stats.py', 'print_pulse_druckplaner/web/farm-ui.js', 'print_pulse_druckplaner/web/farm-ui.css', 'tests/test_farm_stats.py', 'tests/test_static_assets.py', 'tests/test_filament_quick.py', 'tests/filament_quick_ui.cjs', 'print_pulse_druckplaner/web/filament-quick-ui.js', 'print_pulse_druckplaner/web/dashboard-order-cards.css', 'tests/dashboard_card_ui.cjs', 'tests/catalog_gallery_ui.cjs', 'print_pulse_druckplaner/filament_stats.py', 'print_pulse_druckplaner/web/filament-stats-ui.js', 'tests/test_filament_stats.py'}
allowed.add('tests/master_batch_ui.cjs')
allowed.add('tests/farm_utilization_ui.cjs')
allowed.update({'print_pulse_druckplaner/web/printer-farm-frame.html','print_pulse_druckplaner/web/printer-farm-frame.js','tests/printer_farm_bridge.cjs'})
allowed.update({'print_pulse_druckplaner/web/production-pool-ui.js','print_pulse_druckplaner/web/production-pool.css','tests/production_pool_ui.cjs'})
# Previously published source files and the new history implementation.
allowed.update(["extras/Print-Pulse-Strom.js","extras/README.md","print_pulse_druckplaner/bambu_history.py","print_pulse_druckplaner/power_monitor.py","print_pulse_druckplaner/tablet_history.py","print_pulse_druckplaner/tablet_monitor.py","print_pulse_druckplaner/tablet_printer_detail.py","print_pulse_druckplaner/web/bambu-history-ui.js","print_pulse_druckplaner/web/homescreen-link.js","print_pulse_druckplaner/web/power-safety-ui.css","print_pulse_druckplaner/web/power-safety-ui.js","print_pulse_druckplaner/web/tablet-devices-ui.js","print_pulse_druckplaner/web/tablet-monitor.css","print_pulse_druckplaner/web/tablet-monitor.html","print_pulse_druckplaner/web/tablet-monitor.js","print_pulse_druckplaner/web/test-management.js","tests/tablet_device_groups.cjs","tests/tablet_device_sort.cjs","tests/tablet_load_coverage.cjs","tests/test_bambu_history.py","tests/test_consumer_provisioning.py","tests/test_esp32_payload.py","tests/test_explicit_current.py","tests/test_management.cjs","tests/test_tablet_peak_reset.py","tests/test_tablet_printer_detail.py","tests/test_tablet_switch_state.py","tests/test_widget_payload.py"])
# Exact known configuration key names and synthetic fixtures only. No blanket file exclusions.
known_literals={
 'print_pulse_druckplaner/app.py':["BAMBU_KNOWN_BARCODE='6977252427401'"],
 'print_pulse_druckplaner/farm_stats.py':["TARIFF_KEY = 'print_energy_tariffs'"],
 'print_pulse_druckplaner/power_monitor.py':["CONF_KEY = 'power_monitor_config'","ALERT_KEY = 'power_monitor_alert_state'","FAULT_ALERT_KEY = 'power_monitor_fault_alert_state'"],
 'print_pulse_druckplaner/tablet_monitor.py':['REGISTRY_KEY = "tablet_monitor_devices"', "key='printer_monitor_bindings'"],
 'print_pulse_druckplaner/web/test-management.js':["storageKey='pp-test-management-v1'"],
 'tests/test_farm_stats.py':['self.at=1795900000'],
 'tests/test_tablet_peak_reset.py':['self.now = 1763986000'],
 'tests/test_tablet_printer_detail.py':['self.now=1763986200'],
 'tests/test_tablet_switch_state.py':['switch.shellyplugsg3_0123456789ab','switch.shellyplugsg3_0123456789ac','sensor.shellyplugsg3_0123456789ab_leistung'],
}
files={str(p.relative_to(root)) for p in root.rglob('*') if p.is_file() and '__pycache__' not in str(p) and '.git/' not in str(p)}
errors=[]
allowed.update({'print_pulse_druckplaner/web/room-climate-ui.js','tests/test_room_climate.py'})
allowed.add('tests/room_climate_rating.cjs')
allowed.add('.github/workflows/prebuilt-image.yml')
allowed.update({'.github/workflows/materialbestand-check.yml','tests/test_material_inventory.py'})
allowed.update({'print_pulse_druckplaner/web/invoice-import-ui.js','tests/test_invoice_import.py'})
allowed.add('print_pulse_druckplaner/lager_transfer.py')
if files!=allowed:
 errors.append(f'Unexpected/missing files: {sorted(files^allowed)}')
for name in sorted(files):
 if name == 'print_pulse_druckplaner/web/brand.png':
  if not (root/name).read_bytes().startswith(b'\x89PNG\r\n\x1a\n'):errors.append('Brand asset is not PNG')
  continue
 data=(root/name).read_text(encoding='utf-8')
 literals=known_literals.get(name,[])
 # This scanner also contains the exact fixture literals as its exception list.
 if name=='scripts/check_public.py':literals=[literal for values in known_literals.values() for literal in values]
 for literal in literals:data=data.replace(literal,'<known fixture or config key>')
 if re.search(r'(?<!\d)\d{10,}(?!\d)',data):errors.append(f'Potential hardcoded order/listing/shop ID: {name}')
 if re.search(r'(?i)\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b',data):errors.append(f'Email address in code: {name}')
 if re.search(r'(?i)(?:(?:etsy[_-]?)?(?:api[_-]?)?(?:key|secret|token|password))\s*[:=]\s*[\\\"\\\']?[A-Za-z0-9_-]{20,}',data):errors.append(f'Potential embedded credential: {name}')
 if re.search(r'(?i)-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',data):errors.append(f'Private key: {name}')
 if re.search(r'(?i)\b(?:sqlite3|production\.sqlite3|\.db)\b',name):errors.append(f'Database tracked: {name}')
if errors:
 print('PUBLICATION BLOCKED:')
 print('\n'.join(' - '+s for s in errors))
 sys.exit(1)
print(f'Public source scan: PASS ({len(files)} permitted source files)')
