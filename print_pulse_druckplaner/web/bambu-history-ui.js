/* Bambu connection and persistent color mappings, at the top of Filament. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const root=$('bambu-history');
 if(!root)return;
 let busy=false,seq=0,currentData=null;
 const fmt=n=>Number(n||0).toLocaleString('de-DE',{maximumFractionDigits:1});
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const swatch=c=>/^#[0-9A-Fa-f]{6}$/.test(c||'')?'<svg class="bh-swatch" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="'+c+'" stroke="#929292" stroke-width="1"/></svg>':'<span class="bh-swatch bh-unknown-swatch" aria-hidden="true">?</span>';
 function option(f,selected){
  return '<option value="'+Number(f.id)+'"'+(selected?' selected':'')+'>'+esc(f.name+(f.internal_code?' · Intern '+f.internal_code:''))+'</option>';
 }
 function row(r,i,choices){
  const suggested=r.candidate_ids.map(id=>choices.get(id)).filter(Boolean);
  const remaining=r.compatible_ids.filter(id=>!r.candidate_ids.includes(id)).map(id=>choices.get(id)).filter(Boolean);
  const opts='<option value="">Filament aus Lager auswählen …</option>'+
   (suggested.length?'<optgroup label="Ähnliche Farben">'+suggested.map(f=>option(f,f.id===r.filament_id)).join('')+'</optgroup>':'')+
   (remaining.length?'<optgroup label="Weitere passende Materialien">'+remaining.map(f=>option(f,f.id===r.filament_id)).join('')+'</optgroup>':'');
  return '<div class="bh-map-row" data-bh-index="'+i+'"><div class="bh-map-head">'+swatch(r.color_hex)+
   '<div class="bh-stat-name"><b>'+esc(r.material+' '+r.color_hex)+'</b><small>'+esc(r.filament_id==null?'Zuordnung offen':r.name+(r.manual?' · gespeichert':' · automatisch'))+'</small></div><strong>'+fmt(r.grams)+' g</strong></div>'+
   (r.compatible_ids.length?'<div class="bh-map-actions"><select aria-label="'+esc('Filament für '+r.material+' '+r.color_hex)+'">'+opts+'</select><button type="button" class="primary small" data-bh-map>Speichern</button></div>':'<p class="hint">Kein passendes Material im Lager. Lege zuerst eine Filamentfarbe an.</p>')+
   (r.manual?'<button type="button" class="text-button small" data-bh-unmap>Automatik verwenden</button>':'')+'</div>';
 }
 function render(d){
  currentData=d;
  $('bh-status').textContent=(d.connected?'Verbunden':'Nicht verbunden')+(d.checked?' · Letzter Abruf: '+new Date(d.checked*1000).toLocaleString('de-DE'):'')+(d.error?' · '+d.error:'')+(d.limited?' · Historie möglicherweise unvollständig.':'');
  if(!d.connected&&!d.checked)$('bh-settings').open=true;
  const m=d.mapping||{rows:[],choices:[],open_count:0,open_grams:0,unknown_grams:0};
  $('bh-overview').innerHTML='<div><b>'+fmt(d.grams/1000)+' kg</b><small>Verbrauch · 30 Tage</small></div><div><b>'+d.finished+'</b><small>Erfolgreiche Drucke</small></div><div><b>'+m.open_count+'</b><small>Offene Farben · gesamt</small></div>';
  $('bh-mapping-title').textContent=m.open_count?'Farben zuordnen · '+m.open_count+' offen ('+fmt(m.open_grams)+' g)':'Farbzuordnungen · '+m.rows.length+' erkannt';
  const choices=new Map(m.choices.map(f=>[f.id,f]));
  const open=m.rows.map((r,i)=>[r,i]).filter(([r])=>r.filament_id==null);
  const done=m.rows.map((r,i)=>[r,i]).filter(([r])=>r.filament_id!=null);
  $('bh-open-mappings').innerHTML=open.length?open.map(([r,i])=>row(r,i,choices)).join(''):'<p class="hint">'+(m.rows.length?'Alle zuordenbaren Cloud-Farben sind verknüpft.':'Noch keine Farben in der importierten Historie.')+'</p>';
  $('bh-confirmed').hidden=!done.length;
  $('bh-confirmed-title').textContent='Zugeordnete Farben bearbeiten ('+done.length+')';
  $('bh-confirmed-mappings').innerHTML=done.map(([r,i])=>row(r,i,choices)).join('');
  $('bh-unknown').textContent=m.unknown_grams?fmt(m.unknown_grams)+' g ohne ausreichenden Farb-/Materialcode bleiben im Gesamtverbrauch, können aber nicht sicher einer Lagerfarbe zugewiesen werden.':'';
  $('bh-jobs').innerHTML=d.jobs.length?d.jobs.map(j=>'<div class="bh-map-head bh-job"><div class="bh-stat-name"><b>'+esc(j.title)+'</b><small>'+esc(j.printer)+' · '+esc(new Date(j.ended*1000).toLocaleString('de-DE'))+' · '+esc(j.status===2?'Erfolgreich':'Fehlgeschlagen / abgebrochen')+'</small></div><strong>'+esc(j.grams==null?'—':fmt(j.grams)+' g')+'</strong></div>').join(''):'<p class="hint">Keine Drucke im Zeitraum.</p>';
 }
 async function refresh(){
  const current=++seq;
  try{const d=await api('bambu-history?days=30');if(current===seq)render(d);}
  catch(e){if(current===seq)$('bh-status').textContent=e.message;}
 }
 async function act(action,fields={}){
  if(busy)return;
  busy=true;
  const buttons=[...root.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
  $('bh-status').textContent=action==='map'||action==='unmap'?'Farbzuordnung wird gespeichert …':'Bambu Cloud wird abgeglichen …';
  try{
   const result=await api('bambu-history',{action,...fields});
   if(action==='request-code')$('bh-status').textContent=result.message;
   else{
    await refresh();
    if(result.message)$('bh-status').textContent+=' · '+result.message;
    if(result.ok&&(action==='verify-code'||action==='connect')){$('bh-settings').open=false;$('bh-email').value='';}
    window.ppFilamentStats?.refresh?.();
    window.dispatchEvent(new Event('pp-bambu-history-changed'));
    if(typeof loadFilaments==='function')loadFilaments();
   }
  }catch(e){$('bh-status').textContent=e.message;}
  finally{busy=false;root.querySelectorAll('button').forEach(b=>b.disabled=false);}
 }
 root.addEventListener('click',e=>{
  const button=e.target.closest('[data-bh-map],[data-bh-unmap]');if(!button||!currentData)return;
  const box=button.closest('[data-bh-index]');
  const r=currentData.mapping.rows[Number(box.dataset.bhIndex)];
  if(!r)return;
  if(button.hasAttribute('data-bh-unmap')){
   if(confirm('Manuelle Zuordnung entfernen und automatische Erkennung verwenden?'))act('unmap',{color_hex:r.color_hex,material:r.material});
   return;
  }
  const id=Number(box.querySelector('select')?.value);
  if(!Number.isInteger(id)||id<=0){$('bh-status').textContent='Bitte zuerst eine Filamentfarbe auswählen.';return;}
  act('map',{color_hex:r.color_hex,material:r.material,filament_id:id});
 });
 $('bh-sync').addEventListener('click',()=>act('sync'));
 $('bh-form').addEventListener('submit',e=>{e.preventDefault();const credential=$('bh-credential').value.trim();$('bh-credential').value='';act('connect',{credential});});
 $('bh-email-form').addEventListener('submit',e=>{e.preventDefault();act('request-code',{email:$('bh-email').value.trim()});});
 $('bh-code-form').addEventListener('submit',e=>{e.preventDefault();const email=$('bh-email').value.trim();const code=$('bh-code').value.trim();$('bh-code').value='';act('verify-code',{email,code});});
 $('bh-disconnect').addEventListener('click',()=>{if(confirm('Cloud-Verbindung trennen? Gespeicherte Druckhistorie bleibt erhalten.'))act('disconnect');});
 window.ppBambuHistory={refresh,openMappings(){ $('bh-mapping').open=true;root.scrollIntoView({block:'start'}); }};
 if(!root.closest('[hidden]'))refresh();
})();
