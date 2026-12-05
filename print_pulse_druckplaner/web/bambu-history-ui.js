(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const root=$('bambu-history');
 if(!root)return;
 let days=7,busy=false,seq=0;
 const fmt=n=>Number(n||0).toLocaleString('de-DE',{maximumFractionDigits:1});
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function tile(name,value,sub){
  return '<div class="filament-stats-tile"><span>'+esc(name)+'</span><strong>'+esc(value)+'</strong><small>'+esc(sub)+'</small></div>';
 }
 function render(d){
  $('bh-status').textContent=(d.connected?'Verbunden':'Nicht verbunden')+(d.checked?' · Letzter Abruf: '+new Date(d.checked*1000).toLocaleString('de-DE'):'')+(d.error?' · '+d.error:'')+(d.limited?' · Abruf begrenzt, Historie möglicherweise unvollständig.':'');
  if(!d.connected&&!d.checked)$('bh-settings').open=true;
  $('bh-tiles').innerHTML=tile('Materialverbrauch',fmt(d.grams/1000)+' kg',fmt(d.grams)+' g (Slicer-Schätzung)')+
   tile('Erfolgreiche Drucke',d.finished,d.unknown_weight+' ohne Grammangabe')+
   tile('Abgebrochen / fehlgeschlagen',d.failed,'Nicht als voller Verbrauch gerechnet')+
   tile('Ohne eindeutige Farbe',fmt(d.unassigned_grams)+' g','Nicht in Einkaufsprognose zugeordnet');
  $('bh-colors').innerHTML=d.colors.length?d.colors.map(c=>{
   const swatch=/^#[0-9A-F]{6}$/.test(c.color_hex)?'<span class="fp-swatch" style="background:'+c.color_hex+'"></span>':'';
   const stock=c.filament_id!=null?' · '+c.stock_qty+' voll, '+c.open_qty+' offen'+(c.reach_days==null?'':' · ca. '+fmt(c.reach_days)+' Tage Reichweite'):' · Zuordnung offen';
   return '<div class="fp-line">'+swatch+'<div class="fp-name"><b>'+esc(c.name)+'</b><small>'+esc(c.material+' '+c.color_hex+stock)+'</small></div><b>'+fmt(c.grams)+' g</b></div>';
  }).join(''):'<p class="hint">Noch keine Cloud-Verbräuche in diesem Zeitraum.</p>';
  $('bh-jobs').innerHTML=d.jobs.map(j=>'<div class="fp-line"><div class="fp-name"><b>'+esc(j.title)+'</b><small>'+esc(j.printer)+' · '+esc(new Date(j.ended*1000).toLocaleString('de-DE'))+' · '+esc(j.status===2?'Erfolgreich':'Abgebrochen / fehlgeschlagen')+'</small></div><b>'+esc(j.grams==null?'—':fmt(j.grams)+' g')+'</b></div>').join('');
 }
 async function refresh(){
  const current=++seq;
  try{const d=await api('bambu-history?days='+days);if(current===seq)render(d);}
  catch(e){if(current===seq)$('bh-status').textContent=e.message;}
 }
 async function act(action,fields={}){
  if(busy)return;
  busy=true;$('bh-sync').disabled=true;
  $('bh-status').textContent='Bambu Cloud wird abgeglichen …';
  try{
   const body={action,...fields};
   const result=await api('bambu-history',body);
   if(action==='request-code')$('bh-status').textContent=result.message;
   else{await refresh();if(result.message)$('bh-status').textContent+=' · '+result.message;if(result.ok&&action==='verify-code'){$('bh-settings').open=false;$('bh-email').value='';}}
   if(action!=='request-code'&&typeof loadFilaments==='function')loadFilaments();
  }catch(e){$('bh-status').textContent=e.message;}
  finally{busy=false;$('bh-sync').disabled=false;}
 }
 root.addEventListener('click',e=>{
  const b=e.target.closest('[data-bh-days]');if(!b)return;
  days=Number(b.dataset.bhDays);
  root.querySelectorAll('[data-bh-days]').forEach(x=>x.classList.toggle('selected',x===b));
  refresh();
 });
 $('bh-sync').addEventListener('click',()=>act('sync'));
 $('bh-form').addEventListener('submit',e=>{e.preventDefault();const credential=$('bh-credential').value.trim();$('bh-credential').value='';act('connect',{credential});});
 $('bh-email-form').addEventListener('submit',e=>{e.preventDefault();act('request-code',{email:$('bh-email').value.trim()});});
 $('bh-code-form').addEventListener('submit',e=>{e.preventDefault();const email=$('bh-email').value.trim();const code=$('bh-code').value.trim();$('bh-code').value='';act('verify-code',{email,code});});
 $('bh-disconnect').addEventListener('click',()=>{if(confirm('Cloud-Verbindung trennen? Gespeicherte Druckhistorie bleibt erhalten.'))act('disconnect');});
 // Existing statistic refresh also refreshes this separate source.
 const old=window.ppFilamentStats?.refresh;
 if(old)window.ppFilamentStats.refresh=(...args)=>{old(...args);if(!root.closest('[hidden]'))refresh();};
 if(!root.closest('[hidden]'))refresh();
})();
