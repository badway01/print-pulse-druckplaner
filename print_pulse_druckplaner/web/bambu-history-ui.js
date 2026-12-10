/* Bambu connection and persistent color mappings, at the top of Filament. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const root=$('bambu-history');
 if(!root)return;
 let busy=false,seq=0,currentData=null,jobData=null,jobOffset=0,jobQuery="",jobSerial=0;
 const fmt=n=>Number(n||0).toLocaleString('de-DE',{maximumFractionDigits:1});
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const swatch=c=>/^#[0-9A-Fa-f]{6}$/.test(c||'')?'<svg class="bh-swatch" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="'+c+'" stroke="#929292" stroke-width="1"/></svg>':'<span class="bh-swatch bh-unknown-swatch" aria-hidden="true">?</span>';
 function option(f,selected){
  return '<option value="'+Number(f.id)+'"'+(selected?' selected':'')+'>'+esc(f.name+(f.internal_code?' · Intern '+f.internal_code:''))+'</option>';
 }
 function row(r,i,choices){
  if(r.ignored)return '<div class="bh-map-row" data-bh-index="'+i+'"><div class="bh-map-head">'+swatch(r.color_hex)+'<div class="bh-stat-name"><b>'+esc(r.material+' '+r.color_hex)+'</b><small>Ignoriert · Verbrauch bleibt erhalten</small></div><strong>'+fmt(r.grams)+' g</strong><button type="button" class="secondary small" data-bh-restore>Wieder aktivieren</button></div></div>';
  const suggested=r.candidate_ids.map(id=>choices.get(id)).filter(Boolean);
  const remaining=r.compatible_ids.filter(id=>!r.candidate_ids.includes(id)).map(id=>choices.get(id)).filter(Boolean);
  const opts='<option value="">Filament aus Lager auswählen …</option>'+
   (suggested.length?'<optgroup label="Ähnliche Farben">'+suggested.map(f=>option(f,f.id===r.filament_id)).join('')+'</optgroup>':'')+
   (remaining.length?'<optgroup label="Weitere passende Materialien">'+remaining.map(f=>option(f,f.id===r.filament_id)).join('')+'</optgroup>':'');
  return '<div class="bh-map-row" data-bh-index="'+i+'"><div class="bh-map-head">'+swatch(r.color_hex)+
   '<div class="bh-stat-name"><b>'+esc(r.material+' '+r.color_hex)+'</b><small>'+esc(r.blocked?'Wechselnde Farbe · '+fmt(r.open_grams)+' g offen':r.filament_id==null?'Zuordnung offen':r.name+(r.manual?' · gespeichert':' · automatisch'))+'</small></div><strong>'+fmt(r.grams)+' g</strong>'+
   (r.filament_id==null&&r.open_grams>0?'<button type="button" class="icon-button bh-ignore" data-bh-ignore aria-label="Farbe ignorieren" title="Farbe ignorieren">×</button>':'')+'</div>'+
   (r.compatible_ids.length?'<div class="bh-map-actions"><select aria-label="'+esc('Filament für '+r.material+' '+r.color_hex)+'">'+opts+'</select><button type="button" class="primary small" data-bh-map>Speichern</button></div>':'<p class="hint">Kein passendes Material im Lager. Lege zuerst eine Filamentfarbe an.</p>')+
   '<div class="bh-map-links">'+(r.manual||r.blocked?'<button type="button" class="text-button small" data-bh-unmap>Automatik verwenden</button>':'')+(!r.blocked?'<button type="button" class="text-button small" data-bh-ambiguous>Wechselt je Druck</button>':'')+'</div></div>';
 }
 function render(d){
  currentData=d;
  $('material-usage').textContent=fmt(d.grams/1000)+' kg';
  $('material-jobs').textContent=d.finished+' Drucke · Bambu';
  $('bh-status').textContent=(d.connected?'Verbunden':'Nicht verbunden')+(d.checked?' · Letzter Abruf: '+new Date(d.checked*1000).toLocaleString('de-DE'):'')+(d.error?' · '+d.error:'')+(d.limited?' · Historie möglicherweise unvollständig.':'');
  if(!d.connected&&!d.checked)$('bh-settings').open=true;
  const m=d.mapping||{rows:[],choices:[],open_count:0,open_grams:0,unknown_grams:0};
  $('bh-overview').innerHTML='<div><b>'+fmt(d.grams/1000)+' kg</b><small>Verbrauch · 30 Tage</small></div><div><b>'+d.finished+'</b><small>Erfolgreiche Drucke</small></div><div><b>'+m.open_count+'</b><small>Offene Farben · gesamt</small></div>';
  $('bh-mapping-title').textContent=m.open_count?'Farben zuordnen · '+m.open_count+' offen ('+fmt(m.open_grams)+' g)':'Farbzuordnungen · '+m.rows.length+' erkannt';
  const choices=new Map(m.choices.map(f=>[f.id,f]));
  const open=m.rows.map((r,i)=>[r,i]).filter(([r])=>!r.ignored&&r.filament_id==null&&r.open_grams>0);
  const done=m.rows.map((r,i)=>[r,i]).filter(([r])=>!r.ignored&&(r.filament_id!=null||!(r.open_grams>0)));
  const ignored=m.rows.map((r,i)=>[r,i]).filter(([r])=>r.ignored);
  $('bh-ignored').hidden=!ignored.length;
  $('bh-ignored-title').textContent='Ignorierte Farben ('+ignored.length+')';
  $('bh-ignored-mappings').innerHTML=ignored.map(([r,i])=>row(r,i,choices)).join('');
  $('bh-open-mappings').innerHTML=open.length?open.map(([r,i])=>row(r,i,choices)).join(''):'<p class="hint">'+(m.rows.length?'Alle zuordenbaren Cloud-Farben sind verknüpft.':'Noch keine Farben in der importierten Historie.')+'</p>';
  $('bh-confirmed').hidden=!done.length;
  $('bh-confirmed-title').textContent='Zugeordnete Farben bearbeiten ('+done.length+')';
  $('bh-confirmed-mappings').innerHTML=done.map(([r,i])=>row(r,i,choices)).join('');
  $('bh-unknown').textContent=m.unknown_grams?fmt(m.unknown_grams)+' g ohne ausreichenden Farb-/Materialcode bleiben im Gesamtverbrauch, können aber nicht sicher einer Lagerfarbe zugewiesen werden.':'';

 }
 function renderJobs(d){
  jobData=d;
  const opened=new Set([...$('bh-jobs').querySelectorAll('details[open]')].map(e=>e.dataset.bhJobId));
  const choices=new Map(d.choices.map(f=>[f.id,f]));
  $('bh-jobs').innerHTML=d.jobs.length?d.jobs.map((j,i)=>{
   const parts=j.colors.map((c,k)=>{
    const opts='<option value="">Lagerfarbe auswählen …</option>'+c.compatible_ids.map(id=>choices.get(id)).filter(Boolean).map(f=>option(f,f.id===c.filament_id)).join('');
    return '<div class="bh-map-row" data-bh-job-index="'+i+'" data-bh-part-index="'+k+'"><div class="bh-map-head">'+swatch(c.color_hex)+'<div class="bh-stat-name"><b>'+esc((c.material||'Unbekannt')+' '+c.color_hex)+'</b><small>'+esc(c.name+(c.corrected?' · Einzelkorrektur':''))+'</small></div><strong>'+fmt(c.grams)+' g</strong></div>'+
     (c.compatible_ids.length?'<div class="bh-map-actions"><select aria-label="Tatsächlich verwendete Lagerfarbe">'+opts+'</select><button class="primary small" type="button" data-bh-job-map>Nur diesen Druck speichern</button></div>':'<p class="hint">Keine sichere Farb-/Materialangabe oder passende Lagerfarbe.</p>')+
     (c.corrected?'<button class="text-button small" type="button" data-bh-job-unmap>Einzelkorrektur entfernen</button>':'')+'</div>';
   }).join('');
   return '<details class="bh-job" data-bh-job-id="'+esc(j.id)+'"'+(opened.has(j.id)?' open':'')+'><summary><span class="bh-job-summary"><span><b>'+esc(j.title)+'</b><small>'+esc(j.printer)+' · '+esc(new Date(j.ended*1000).toLocaleString('de-DE'))+' · '+esc(j.status===2?'Erfolgreich':'Fehlgeschlagen / abgebrochen')+'</small></span><strong>'+esc(j.grams==null?'—':fmt(j.grams)+' g')+'</strong></span></summary>'+(parts||'<p class="hint">Keine verwendbaren Verbrauchsdaten.</p>')+'</details>';
  }).join(''):'<p class="hint">Keine gespeicherten Drucke gefunden.</p>';
  $('bh-job-status').textContent=d.jobs.length?'Drucke '+(d.offset+1)+'–'+(d.offset+d.jobs.length):'Keine Treffer';
  $('bh-prev').disabled=d.offset===0;
  $('bh-next').disabled=!d.more;
 }
 async function refreshJobs(){
  const current=++jobSerial;
  $('bh-job-status').textContent='Drucke werden geladen …';
  try{
   const d=await api('bambu-jobs?offset='+jobOffset+'&q='+encodeURIComponent(jobQuery));
   if(current===jobSerial)renderJobs(d);
  }catch(e){if(current===jobSerial)$('bh-job-status').textContent=e.message;}
 }
 async function refresh(){
  const current=++seq;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),25000);
  try{const d=await api('bambu-history?days=30',undefined,controller.signal);if(current===seq)render(d);}
  catch(e){if(current===seq)$('bh-status').textContent=e.name==='AbortError'?'Druckhistorie antwortet nicht. Bitte erneut abgleichen.':e.message;}
  finally{clearTimeout(timeout);}
 }
 async function act(action,fields={}){
  if(busy)return;
  busy=true;
  const localAction=['ignore','restore'].includes(action);
  const localStatus=$('bh-action-status');
  const controller=new AbortController();
  const timeout=localAction?setTimeout(()=>controller.abort(),25000):null;
  if(localAction){localStatus.hidden=false;localStatus.textContent='Farbe wird gespeichert …';}
  const buttons=[...root.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
  $('bh-status').textContent=['map','unmap','ambiguous','ignore','restore','job-map','job-unmap'].includes(action)?'Farbzuordnung wird gespeichert …':'Bambu Cloud wird abgeglichen …';
  try{
   const result=await api('bambu-history',{action,...fields},controller.signal);
   if(action==='request-code')$('bh-status').textContent=result.message;
   else{
    if(localAction){
     if(!result.ok||!result.history)throw Error('Speicherung wurde nicht eindeutig bestätigt.');
     // Use the committed response, not an earlier in-flight GET.
     ++seq;
     render(result.history);
     localStatus.textContent=result.message||'Farbe gespeichert.';
    }else{
     await refresh();
     if($('bh-recent').open)await refreshJobs();
    }
    if(result.message)$('bh-status').textContent+=' · '+result.message;
    if(result.ok&&(action==='verify-code'||action==='connect')){$('bh-settings').open=false;$('bh-email').value='';}
    window.ppFilamentStats?.refresh?.();
    window.dispatchEvent(new Event('pp-bambu-history-changed'));
    if(typeof loadFilaments==='function')loadFilaments();
   }
  }catch(e){
   const message=e.name==='AbortError'?'Keine rechtzeitige Bestätigung. Bitte erneut abgleichen, bevor du den Klick wiederholst.':e.message;
   $('bh-status').textContent=message;
   if(localAction){localStatus.hidden=false;localStatus.textContent=message;}
  }
  finally{if(timeout!==null)clearTimeout(timeout);busy=false;root.querySelectorAll('button').forEach(b=>b.disabled=false);$('bh-prev').disabled=!jobData||jobData.offset===0;$('bh-next').disabled=!jobData?.more;}
  if(localAction&&$('bh-recent').open)refreshJobs();
 }
 root.addEventListener('click',e=>{
  const jobButton=e.target.closest('[data-bh-job-map],[data-bh-job-unmap]');
  if(jobButton&&jobData){
   const box=jobButton.closest('[data-bh-job-index]');
   const j=jobData.jobs[Number(box.dataset.bhJobIndex)],r=j?.colors[Number(box.dataset.bhPartIndex)];
   if(!r)return;
   const args={job_id:j.id,color_hex:r.color_hex,material:r.material};
   if(jobButton.hasAttribute('data-bh-job-unmap')){act('job-unmap',args);return;}
   const id=Number(box.querySelector('select')?.value);
   if(!Number.isInteger(id)||id<=0){$('bh-job-status').textContent='Bitte eine Lagerfarbe auswählen.';return;}
   act('job-map',{...args,filament_id:id});return;
  }
  const button=e.target.closest('[data-bh-map],[data-bh-unmap],[data-bh-ambiguous],[data-bh-ignore],[data-bh-restore]');if(!button||!currentData)return;
  const box=button.closest('[data-bh-index]');
  const r=currentData.mapping.rows[Number(box.dataset.bhIndex)];
  if(!r)return;
  if(button.hasAttribute('data-bh-ignore')||button.hasAttribute('data-bh-restore')){
   act(button.hasAttribute('data-bh-ignore')?'ignore':'restore',{color_hex:r.color_hex,material:r.material});return;
  }
  if(button.hasAttribute('data-bh-ambiguous')){
   if(confirm('Diesen Farbcode nicht mehr pauschal einer Rolle zuordnen? Nicht einzeln korrigierte Drucke bleiben offen.'))act('ambiguous',{color_hex:r.color_hex,material:r.material});
   return;
  }
  if(button.hasAttribute('data-bh-unmap')){
   if(confirm('Manuelle Zuordnung entfernen und automatische Erkennung verwenden?'))act('unmap',{color_hex:r.color_hex,material:r.material});
   return;
  }
  const id=Number(box.querySelector('select')?.value);
  if(!Number.isInteger(id)||id<=0){$('bh-status').textContent='Bitte zuerst eine Filamentfarbe auswählen.';return;}
  act('map',{color_hex:r.color_hex,material:r.material,filament_id:id});
 });
 $('bh-recent').addEventListener('toggle',()=>{if($('bh-recent').open&&!busy)refreshJobs();});
 $('bh-job-search').addEventListener('submit',e=>{e.preventDefault();jobQuery=$('bh-job-query').value.trim();jobOffset=0;refreshJobs();});
 $('bh-prev').addEventListener('click',()=>{jobOffset=Math.max(0,jobOffset-20);refreshJobs();});
 $('bh-next').addEventListener('click',()=>{if(jobData?.more){jobOffset+=20;refreshJobs();}});
 $('bh-sync').addEventListener('click',()=>act('sync'));
 $('bh-form').addEventListener('submit',e=>{e.preventDefault();const credential=$('bh-credential').value.trim();$('bh-credential').value='';act('connect',{credential});});
 $('bh-email-form').addEventListener('submit',e=>{e.preventDefault();act('request-code',{email:$('bh-email').value.trim()});});
 $('bh-code-form').addEventListener('submit',e=>{e.preventDefault();const email=$('bh-email').value.trim();const code=$('bh-code').value.trim();$('bh-code').value='';act('verify-code',{email,code});});
 $('bh-disconnect').addEventListener('click',()=>{if(confirm('Cloud-Verbindung trennen? Gespeicherte Druckhistorie bleibt erhalten.'))act('disconnect');});
 window.ppBambuHistory={refresh,openMappings(){ window.ppSetMaterialView?.('connections');$('bh-mapping').open=true;root.scrollIntoView({block:'start'}); }};
 if(!root.closest('[hidden]'))refresh();
})();

/* Automatic purchase forecast, no mutation unless user explicitly adds a row. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id),root=$('filament-forecast');
 if(!root)return;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=n=>Number(n||0).toLocaleString('de-DE',{maximumFractionDigits:1});
 const eur=n=>(Number(n)/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
 const swatch=c=>/^#[0-9A-Fa-f]{6}$/.test(c||'')?'<svg class="bh-swatch" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="'+c+'" stroke="#929292" stroke-width="1"/></svg>':'<span class="bh-swatch bh-unknown-swatch">?</span>';
 let latest=null,serial=0,lastAt=0,loading=false,applying=false,expanded=false,lastKey='';
 function render(d){
  latest=d;
  const rows=expanded?d.rows:d.rows.slice(0,5);
  $('ff-rows').innerHTML=rows.length?rows.map(r=>{
   const planned=r.pending_spools||r.cart_qty?'<small>'+r.cart_qty+' auf Liste · '+r.pending_spools+' bestellt / ausstehend</small>':'';
   const qty=Math.min(100,r.needed_spools);
   return '<div class="ff-row"><div class="bh-map-head">'+swatch(r.color_hex)+'<div class="bh-stat-name"><b>'+esc(r.color)+(r.internal_code?' · '+esc(r.internal_code):'')+'</b><small>'+esc(r.brand)+' · '+esc(r.material)+'</small></div><span class="ff-state '+(r.urgent?'ff-urgent':'')+'">'+(r.urgent?'Zeitnah prüfen':'Einplanen')+'</span></div>'+
    '<div class="ff-detail"><small>'+r.stock_spools+' voll · '+r.open_spools+' offen</small><small>Reichweite: '+(r.reach_days==null?'unbekannt':'ca. '+fmt(r.reach_days)+' Tage')+'</small><small>Bambu 7 / 14 / 30 Tage: '+fmt(r.cloud_7_g)+' / '+fmt(r.cloud_14_g)+' / '+fmt(r.cloud_30_g)+' g</small>'+planned+
    (r.trend!=null?'<small>7-Tage-Tempo: '+fmt(r.trend)+' % des 30-Tage-Tempos</small>':'')+'</div>'+
    '<div class="ff-action"><b>'+(r.needed_spools?'+'+r.needed_spools+' Rollen empfohlen':'Bereits eingeplant – Lieferung prüfen')+'</b>'+(qty?'<button class="primary small" type="button" data-ff-add="'+r.id+'">+'+qty+' auf Liste</button>':'')+'</div></div>';
  }).join(''):'<p class="hint">Aus den vorhandenen Daten ergibt sich aktuell kein zusätzlicher Bedarf.</p>';
  const notes=[d.cloud_coverage_days>=7?'Bambu-Verbrauch und Etsy-Bedarf berücksichtigt.':'Noch weniger als 7 Tage zeitliche Bambu-Historie: Prognose vorläufig auf Etsy-Bedarf gestützt.'];
  if(d.unassigned_7_g)notes.push(fmt(d.unassigned_7_g)+' g der letzten 7 Tage ohne Lagerzuordnung – Empfehlung möglicherweise zu niedrig.');
  if(d.cloud_error)notes.push('Cloud-Abgleich: '+d.cloud_error);
  if(d.limited)notes.push('Import möglicherweise unvollständig.');
  $('ff-status').textContent=notes.join(' ');
  $('ff-total').textContent=d.total_spools?'Zusätzlicher Bedarf: '+d.total_spools+' Rollen · '+eur(d.total_known_cents)+(d.unknown_price_spools?' zzgl. '+d.unknown_price_spools+' Rollen ohne Preis':' geschätzt'):'';
  $('ff-more').hidden=d.rows.length<=5;
  $('ff-more').textContent=expanded?'Weniger anzeigen':'Alle '+d.rows.length+' Empfehlungen anzeigen';
 }
 async function refresh(force=false){
  if(root.closest('[hidden]')||applying)return;
  const key=$('ff-days').value+'-'+$('ff-lead').value;
  if(!force&&(loading||(key===lastKey&&Date.now()-lastAt<30000)))return;
  const current=++serial;
  loading=true;
  $('ff-refresh').disabled=true;
  $('ff-status').textContent='Filamentbedarf wird berechnet …';
  try{
   const d=await api('filament-forecast?days='+$('ff-days').value+'&lead='+$('ff-lead').value);
   if(current===serial){lastAt=Date.now();lastKey=key;render(d);}
  }catch(e){if(current===serial)$('ff-status').textContent='Prognose nicht verfügbar: '+e.message;}
  finally{if(current===serial){loading=false;$('ff-refresh').disabled=false;}}
 }
 root.addEventListener('click',async e=>{
  const b=e.target.closest('[data-ff-add]');if(!b||applying||loading||!latest)return;
  const row=latest.rows.find(r=>r.id===Number(b.dataset.ffAdd));
  if(!row||!row.needed_spools)return;
  const qty=Math.min(100,row.needed_spools);
  if(!confirm(qty+' Rollen '+row.color+' zusätzlich auf die Einkaufsliste setzen?'))return;
  applying=true;b.disabled=true;
  try{
   await api('filament-plan',{action:'apply',additions:[{id:row.id,qty}],expected_cart:latest.cart_snapshot});
   if(typeof loadFilaments==='function')await loadFilaments();
   flash('Einkaufsliste aktualisiert.');
  }catch(e){flash(e.message,true);}
  finally{applying=false;b.disabled=false;refresh(true);}
 });
 $('ff-refresh').addEventListener('click',()=>refresh(true));
 $('ff-days').addEventListener('change',()=>refresh(true));
 $('ff-lead').addEventListener('change',()=>refresh(true));
 $('ff-more').addEventListener('click',()=>{expanded=!expanded;if(latest)render(latest);});
 window.addEventListener('pp-bambu-history-changed',()=>refresh(true));
 window.ppFilamentForecast={refresh};
})();
