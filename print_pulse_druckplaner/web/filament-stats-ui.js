/* One filament statistic: cloud usage + physical inventory movements. */
(()=>{
 'use strict';
 const el=id=>document.getElementById(id);
 const root=el('filament-statistics');
 if(!root)return;
 const fmt=(n,d=1)=>Number(n||0).toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d});
 const eur=n=>n==null?'—':Number(n).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
 const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const swatch=c=>/^#[0-9A-Fa-f]{6}$/.test(c||'')?'<svg class="bh-swatch" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="'+c+'" stroke="#929292" stroke-width="1"/></svg>':'<span class="bh-swatch bh-unknown-swatch" aria-hidden="true">?</span>';
 let period='7d',serial=0;
 function tile(label,value,sub){
  return '<div class="filament-stats-tile"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(sub)+'</small></div>';
 }
 function render(d){
  const cloud=d.cloud?.mode;
  const cost=d.material_cost_eur==null&&d.unpriced_grams&&(!cloud||d.priced_grams>0)?eur(d.known_material_cost_eur)+'*':eur(d.material_cost_eur);
  const spent=d.purchase_spend_eur==null&&d.purchased_rolls?eur(d.known_purchase_spend_eur)+'*':eur(d.purchase_spend_eur);
  el('filament-stats-tiles').innerHTML=[
   tile(cloud?'Materialverbrauch (Bambu)':'Manuell erfasster Materialverbrauch',fmt(d.printed_grams/1000,2)+' kg',fmt(d.printed_grams,0)+' g · '+d.recorded_prints+' erfolgreiche '+(cloud?'Cloud-Drucke':'Druckbuchungen')+(cloud?' · '+d.failed_prints+' fehlgeschlagen/abgebrochen':'')),
   tile(cloud?'Entspricht 1-kg-Rollen':'Entspricht vollen Rollen',fmt(d.roll_equivalents,2)+' Rollen',cloud?'Vergleichsgröße: 1.000 g je Rolle':'Hinterlegte Spulengewichte'),
   tile('Filamentstrecke',d.meters_estimate==null?'—':fmt(d.meters_estimate,0)+' m','Näherung mit 1,75 mm und Materialdichte'),
   tile('Materialkosten (GLD)',cost,cloud?'Schätzung mit aktuellem Filamentpreis':'Preisstand zum bestätigten Druck'),
   tile('Als leer ausgebuchte Rollen',String(d.empty_rolls),'Physisch als leer gebuchte Rollen'),
   tile('Dokumentierte Einkäufe',spent,d.purchased_rolls+' Rollen mit Wareneingang')
  ].join('');
  const max=Math.max(1,...d.chart.map(x=>x.grams));
  el('filament-stats-chart').innerHTML=d.chart.map((x,i)=>'<div class="filament-stats-bar-col"><small>'+esc(fmt(x.grams,0)+' g')+'</small><div class="filament-stats-bar-track"><span class="filament-stats-bar" data-bar-index="'+i+'"></span></div><span class="filament-stats-bar-label">'+esc(x.label)+'</span></div>').join('');
  el('filament-stats-chart').querySelectorAll('[data-bar-index]').forEach(bar=>{
   const g=Number(d.chart[Number(bar.dataset.barIndex)]?.grams||0);
   bar.style.height=(g>0?Math.max(4,100*g/max):0)+'%';bar.title=fmt(g,1)+' g';
  });
  const colors=cloud?d.color_rows:(d.top_colors||[]).map(x=>({...x,filament_id:null}));
  el('filament-stats-top').innerHTML=colors.length?colors.map((c,i)=>{
   const open=cloud&&c.filament_id==null;
   const stock=cloud&&c.filament_id!=null?'<small>'+esc(c.stock_qty+' voll · '+c.open_qty+' angebrochen')+'</small>':open?'<small>Farbzuordnung offen</small>':'';
   return '<div class="bh-stat-color"><div class="bh-stat-color-head">'+swatch(c.color_hex)+'<div class="bh-stat-name"><b>'+esc(c.name)+'</b>'+stock+'</div><strong>'+fmt(c.grams,1)+' g</strong></div><div class="filament-stats-track"><span data-color-index="'+i+'"></span></div></div>';
  }).join(''):'<p class="filament-stats-empty">Noch keine Verbrauchsdaten für diesen Zeitraum.</p>';
  el('filament-stats-top').querySelectorAll('[data-color-index]').forEach(bar=>{
   const g=Number(colors[Number(bar.dataset.colorIndex)]?.grams||0);bar.style.width=Math.min(100,100*g/Math.max(1,d.printed_grams))+'%';
  });
  const notes=[cloud?'Bambu-Grammwerte sind Slicer-Schätzungen. Fehlgeschlagene Drucke zählen nicht als voller Verbrauch. Der Snapmaker U1 ist nicht in der Bambu-Historie enthalten.':'Noch keine Bambu-Historie verbunden. Es werden nur die vorhandenen manuellen Druckbuchungen angezeigt.'];
  if(cloud&&d.manual_recorded_prints)notes.push(d.manual_recorded_prints+' manuelle Druckbuchungen bleiben gespeichert, werden aber nicht zur Cloud addiert.');
  if(cloud&&d.unassigned_grams)notes.push(fmt(d.unassigned_grams,1)+' g ohne eindeutige Lagerfarbe. Zuordnung im Filament-Reiter; der Gesamtverbrauch enthält diese Gramm bereits.');
  if(d.incomplete_prints)notes.push(d.incomplete_prints+' Drucke ohne vollständige Grammangabe.');
  if(d.unpriced_grams)notes.push(fmt(d.unpriced_grams,1)+' g ohne hinterlegten Preis. * zeigt nur den bekannten Kostenanteil.');
  if(d.missing_meter_grams)notes.push(fmt(d.missing_meter_grams,1)+' g ohne berechenbare Materialdichte.');
  if(d.unpriced_purchase_rolls)notes.push(d.unpriced_purchase_rolls+' Einkaufsrollen ohne Preis.');
  notes.push('Keine automatische Lagerabbuchung.');
  el('filament-stats-notes').textContent=notes.join(' ');
  const state=d.cloud||{};
  el('filament-stats-status').textContent=cloud?
   (state.connected?'Bambu verbunden':'Gespeicherte Bambu-Historie')+(state.checked?' · Letzter Abruf: '+new Date(state.checked*1000).toLocaleString('de-DE'):'')+(state.error?' · '+state.error:'')+(state.limited?' · Historie möglicherweise unvollständig.':''):
   'Bambu noch nicht verbunden · manuelle Daten';
 }
 async function refresh(){
  if(root.hidden||root.closest('[hidden]'))return;
  const current=++serial;
  el('filament-stats-status').textContent='Filament-Statistik wird geladen …';
  try{const d=await api('filament-stats?period='+encodeURIComponent(period));if(current===serial)render(d);}
  catch(e){if(current===serial)el('filament-stats-status').textContent='Statistik derzeit nicht verfügbar: '+e.message;}
 }
 root.addEventListener('click',event=>{
  const b=event.target.closest('[data-filament-stats-period]');if(!b)return;
  period=b.dataset.filamentStatsPeriod;
  root.querySelectorAll('[data-filament-stats-period]').forEach(x=>{x.classList.toggle('selected',x===b);x.setAttribute('aria-pressed',String(x===b));});
  refresh();
 });
 el('stats-bambu-open').addEventListener('click',()=>{
  document.querySelector('[data-workspace="filament"]')?.click();
  window.ppBambuHistory?.openMappings?.();
 });
 window.ppFilamentStats={refresh};
})();
