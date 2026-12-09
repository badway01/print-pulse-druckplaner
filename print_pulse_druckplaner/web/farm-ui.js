/* Druckfarm: no fictitious readings; all calculations come from the HA backend. */
let farmDays=7, farmBusy=false, farmStats=null;
let statsPeriod='7d',statsSerial=0;
const statsPeriodName={today:'Heute','7d':'7 Tage','30d':'30 Tage',week:'Kalenderwoche',month:'Kalendermonat',year:'Kalenderjahr',all:'Gesamt'};
async function loadSalesStatistics(){
 loadRevenueCockpit();
 const serial=++statsSerial,host=document.getElementById('stats-sales-content');
 if(!host)return;
 host.textContent='Verkaufsdaten werden geladen …';
 try{
  const d=await api('sales-statistics?period='+statsPeriod);
  if(serial!==statsSerial)return;
  const euro=n=>Number(n||0).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
  const rank=(rows,key,format)=>rows.length?rows.map((p,i)=>'<div class="stats-rank"><span>'+ (i+1)+'. '+farmSafe(p.title)+'</span><b>'+farmSafe(format(p[key]))+'</b></div>').join(''):'<p class="hint">Noch keine Daten.</p>';
  host.innerHTML='<div class="farm-kpis">'+
   farmKpi('Bestellungen',String(d.orders+d.local_orders),d.orders+' Etsy · '+d.local_orders+' lokal')+
   farmKpi('Verkaufte Artikel',String(d.items),'Etsy · Stückzahl')+
   farmKpi('Etsy-Bestellwert',d.revenue_missing===d.orders&&d.orders?'–':euro(d.revenue)+(d.revenue_missing?' *':''),'Inkl. Versand/Steuern, vor Gebühren')+
   '</div><div class="stats-ranking"><section><h4>Top 5 nach Stückzahl</h4>'+rank(d.top_quantity,'quantity',n=>n+' Stk.')+'</section>'+
   '<section><h4>Top 5 nach Artikelwert</h4>'+rank(d.top_revenue,'revenue',euro)+'</section></div>'+
   '<p class="hint">'+(d.history_imported?'Historische Etsy-Positionen eingelesen.':'Ältere Verkäufe können fehlen. Etsy-Historie einmal einlesen.')+
   (d.revenue_missing?' * '+d.revenue_missing+' Bestellungen ohne erfassten Euro-Betrag.':'')+' Kein Nettogewinn; Rückerstattungen und Etsy-Gebühren sind nicht verrechnet.</p>';
 }catch(e){if(serial===statsSerial)host.textContent='Verkaufsdaten nicht verfügbar: '+e.message;}
}

function farmSafe(value){
 return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function farmHours(seconds){
 const n=Math.max(0,Number(seconds)||0);
 return (n/3600).toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})+' h';
}
function farmPercent(n){return Math.max(0,Math.min(100,Number(n)||0));}
function farmPctLabel(n){return n==null?'–':farmPercent(n).toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})+' %';}
function farmMeasured(printing,recorded){
 return recorded>=3600?farmPercent(100*printing/recorded):null;
}
function farmUtilization(printing,recorded){
 const measured=farmMeasured(printing,recorded);
 return '<div class="farm-utilization"><div class="farm-utilization-head"><div><small>Gemessene Auslastung</small><strong>'+farmPctLabel(measured)+'</strong></div><span>'+farmHours(recorded)+' erfasst</span></div>'+
  (measured===null?'<div class="farm-utilization-track is-unknown" role="img" aria-label="Noch zu wenig Messdaten"></div>':
   '<progress class="farm-utilization-track" max="100" value="'+measured+'" aria-label="'+farmSafe(farmPctLabel(measured)+' gedruckt, '+farmPctLabel(100-measured)+' ohne Druck')+'"></progress>')+
  '<div class="farm-utilization-key"><span><i class="farm-dot-print"></i>'+farmHours(printing)+' Druckzeit</span><span><i class="farm-dot-other"></i>'+farmHours(Math.max(0,recorded-printing))+' ohne Druck</span></div>'+
  (measured===null?'<p class="farm-card-hint">Mindestens eine Stunde Messdaten erforderlich.</p>':'')+'</div>';
}
function farmCoverage(recorded,capacity,percent){
 const cover=farmPercent(percent);
 return '<div class="farm-coverage"><div class="farm-bar-title"><span>Messabdeckung</span><b>'+farmPctLabel(cover)+'</b></div>'+
  '<progress class="farm-coverage-track" max="100" value="'+cover+'" aria-label="'+farmSafe(farmPctLabel(cover)+' des Zeitraums erfasst')+'"></progress>'+
  '<div class="farm-coverage-caption">'+farmHours(recorded)+' von '+farmHours(capacity)+' erfasst'+
  (cover<75?' · Noch wenig Messdaten':'')+'</div></div>';
}
function farmKpi(title,value,sub){
 return '<div class="farm-kpi"><small>'+farmSafe(title)+'</small><strong>'+farmSafe(value)+'</strong><span>'+farmSafe(sub)+'</span></div>';
}
function farmButton(printer,action,label,tone){
 return '<button type="button" class="'+(tone||'secondary')+' small" data-farm-printer="'+farmSafe(printer)+'" data-farm-action="'+farmSafe(action)+'">'+farmSafe(label)+'</button>';
}
function farmPrinterCard(r,data){
 const recorded=Math.max(0,Number(r.observed_seconds)||0);
 const printing=Math.max(0,Number(r.printing_seconds)||0);
 const cover=farmPercent(r.coverage_percent);
 const capacity=Math.max(0,Number(data.end)-Number(data.start))||0;
 const manual=r.source==='manual',running=!!r.manual_active_since;
 const last=r.last_sample_at?new Date(r.last_sample_at*1000).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'}):'keine';
 let actionHtml='';
 if(manual){
   actionHtml='<div class="farm-manual-actions">'+(running
    ?farmButton(r.printer,'finish','✓ Druck fertig','primary')+farmButton(r.printer,'failed','Fehldruck')+farmButton(r.printer,'cancel','Abbruch')
    :farmButton(r.printer,'start','▶ Druck starten','primary'))+'</div>';
 }
 let status=manual?(running?'Manueller Druck läuft':'Manuelle Zeiterfassung'):(r.last_sample_at?'HA-Erfassung':'Noch keine Statusdaten');
 return '<article class="farm-card'+(running?' is-running':'')+'">'+
   '<div class="farm-card-head"><div><small>'+farmSafe(manual?'MANUELL · STOPPUHR':'HOME ASSISTANT · STATUS')+'</small><h3>'+farmSafe(r.printer)+'</h3></div><span class="farm-card-status">'+farmSafe(status)+'</span></div>'+
   farmUtilization(printing,recorded)+farmCoverage(recorded,capacity,cover)+
   '<details class="farm-card-details"><summary>Weitere Messwerte</summary>'+
   '<div class="farm-card-bottom"><span>Nachgewiesener Anteil der 24/7-Kapazität: '+farmPctLabel(r.capacity_percent)+'</span></div>'+
   '<div class="farm-card-bottom"><span>Leerlauf: '+farmHours(r.idle_seconds)+'</span><span>Pausen: '+farmHours(r.paused_seconds)+'</span><span>Vorbereitung: '+farmHours(r.preparing_seconds)+'</span><span>Störung: '+farmHours(r.fault_seconds)+'</span></div>'+
   '<div class="farm-card-bottom"><span>Erkannte Fertigstellungen: '+Number(r.successes||0)+'</span><span>Fehldrucke erkannt: '+Number(r.failures||0)+'</span></div>'+
   '<div class="farm-card-bottom"><span>Strom: '+(r.energy_kwh==null?'keine Messung':Number(r.energy_kwh).toLocaleString('de-DE',{maximumFractionDigits:3})+' kWh')+'</span><span>Kosten: '+(r.energy_cost==null?'–':Number(r.energy_cost).toLocaleString('de-DE',{style:'currency',currency:'EUR'}))+'</span></div>'+
   (manual?'<p class="farm-card-hint">Nur die manuell gestartete Druckzeit wird erfasst. Fehlende Stunden bleiben unbekannt.</p>':
    '<p class="farm-card-hint">Letzter protokollierter HA-Status: '+farmSafe(last)+'</p>')+
   '</details>'+actionHtml+'</article>';
}
function renderFarmStats(){
 const root=document.getElementById('farm-printer-grid');
 const kpis=document.getElementById('farm-kpis');
 const invest=document.getElementById('farm-invest');
 if(!root||!kpis||!invest)return;
 if(!farmStats){root.innerHTML='';kpis.innerHTML='';invest.innerHTML='';return;}
 const d=farmStats;
 const total=Math.max(0,Number(d.capacity_seconds)||0);
 const recorded=Math.max(0,Number(d.observed_seconds)||0);
 const printing=Math.max(0,Number(d.printing_seconds)||0);
 kpis.innerHTML=[
   '<div class="farm-overview-utilization">'+farmUtilization(printing,recorded)+farmCoverage(recorded,total,d.coverage_percent)+'</div>',
   farmKpi('Erfasste Druckzeit',farmHours(printing),'Über alle '+String(d.printer_count)+' Produktionsdrucker'),
   farmKpi('Ohne Druck',farmHours(Math.max(0,recorded-printing)),'Nur gemessene Zeit, keine unbekannten Stunden'),
   farmKpi('Produktionsdrucker',String(d.printer_count),(d.printers||[]).map(p=>p.printer).join(' · '))
 ].join('');
 root.innerHTML=(d.printers||[]).map(r=>farmPrinterCard(r,d)).join('');
 const h2d=(d.printers||[]).filter(p=>p.printer==='H2D No1'||p.printer==='H2D No2');
 invest.innerHTML='<h3>H2D-Auslastung im Vergleich</h3>'+h2d.map(p=>'<p><strong>'+farmSafe(p.printer)+'</strong> · '+farmSafe(String(p.coverage_percent??0))+' % Messabdeckung · '+farmSafe(String(p.capacity_percent??0))+' % der Gesamtkapazität</p>').join('')+
  '<small>Neue Drucker sammeln eigene Messwerte ab der Einbindung.</small>';
}
async function loadFarmStats(force=false){
 if(farmBusy || document.hidden)return;
 const requested=farmDays;
 farmBusy=true;
 const label=document.getElementById('farm-status');
 const refresh=document.getElementById('farm-refresh');
 if(refresh)refresh.disabled=true;
 if(label)label.textContent='Messdaten werden aktualisiert …';
 try{
   const result=await api('farm-stats?days='+requested);
   if(requested===farmDays){
    farmStats=result;
    renderFarmStats();
    if(label)label.textContent='Letzte '+(requested===1?'24 Stunden':requested+' Tage')+
      ' · Unbekannte Zeiten werden nicht als Leerlauf gewertet.';
   }
 }catch(err){
   if(label)label.textContent='Druckfarm derzeit nicht erreichbar: '+err.message;
 }finally{
   if(refresh)refresh.disabled=false;
   farmBusy=false;
   if(requested!==farmDays)loadFarmStats();
 }
}
document.querySelectorAll('[data-farm-days]').forEach(btn=>btn.addEventListener('click',()=>{
 const days=Number(btn.dataset.farmDays);
 if(![1,7,30].includes(days))return;
 farmDays=days;
 document.querySelectorAll('[data-farm-days]').forEach(b=>{
  const selected=b===btn;
  b.classList.toggle('selected',selected);
  b.setAttribute('aria-pressed',String(selected));
 });
 loadFarmStats();
}));
document.getElementById('farm-refresh')?.addEventListener('click',()=>loadFarmStats(true));
document.querySelectorAll('[data-stats-period]').forEach(btn=>btn.addEventListener('click',()=>{
 document.querySelectorAll('[data-stats-period]').forEach(b=>{b.classList.toggle('selected',b===btn);b.setAttribute('aria-pressed',String(b===btn));});
 statsPeriod=btn.dataset.statsPeriod;
 loadSalesStatistics();
}));
document.getElementById('stats-history')?.addEventListener('click',async event=>{
 const b=event.currentTarget;b.disabled=true;
 try{
  await api('filament-history',{action:'start'});
  flash('Etsy-Historie wird eingelesen. Das kann einige Minuten dauern.');
 }catch(e){flash(e.message,true);}
 finally{b.disabled=false;}
});
const energyDetails=document.getElementById('farm-energy-config');
async function loadEnergySettings(){
 const status=document.getElementById('farm-energy-status');
 status.textContent='Sensoren werden geladen …';
 try{
  const d=await api('farm-energy-settings');
  document.getElementById('farm-energy-tariff').value=d.tariff;
  document.getElementById('farm-energy-fields').innerHTML=d.printers.map(name=>{
   const saved=d.bindings[name]||'';
   const sensors=d.sensors.slice();
   if(saved&&!sensors.some(s=>s.id===saved))sensors.push({id:saved,name:'Gespeichert, derzeit nicht verfügbar'});
   return '<label>'+farmSafe(name)+'<select data-energy-printer="'+farmSafe(name)+'"><option value="">Nicht zugeordnet</option>'+sensors.map(s=>'<option value="'+farmSafe(s.id)+'" '+(s.id===saved?'selected':'')+'>'+farmSafe(s.name+' · '+s.id)+'</option>').join('')+'</select></label>';
  }).join('');
  status.textContent=d.sensors.length?'Nur kumulative Energiezähler werden angeboten.':'Keine passenden HA-Energiezähler verfügbar.';
 }catch(e){status.textContent=e.message;}
}
energyDetails?.addEventListener('toggle',()=>{if(energyDetails.open)loadEnergySettings();});
document.getElementById('farm-energy-form')?.addEventListener('submit',async event=>{
 event.preventDefault();
 const form=event.currentTarget,btn=form.querySelector('button[type="submit"]'),status=document.getElementById('farm-energy-status');
 const bindings=Object.fromEntries([...form.querySelectorAll('[data-energy-printer]')].map(el=>[el.dataset.energyPrinter,el.value]));
 btn.disabled=true;
 try{
  await api('farm-energy-settings',{bindings,tariff:document.getElementById('farm-energy-tariff').value});
  status.textContent='Gespeichert. Messung startet mit der nächsten HA-Abfrage.';loadFarmStats(true);
 }catch(e){status.textContent=e.message;}
 finally{btn.disabled=false;}
});
document.getElementById('farm-printer-grid')?.addEventListener('click',async event=>{
 const btn=event.target.closest('[data-farm-action]');
 if(!btn||farmBusy)return;
 const printer=btn.dataset.farmPrinter, action=btn.dataset.farmAction;
 if(!['A1 mini','Prusa MK4'].includes(printer)||!['start','finish','failed','cancel'].includes(action))return;
 if((action==='failed'||action==='cancel')&&!window.confirm(
  action==='failed'?'Diesen Druck als fehlgeschlagen verbuchen?':'Manuelle Druckzeit abbrechen?'))return;
 farmBusy=true;
 btn.disabled=true;
 try{
   await api('farm-manual',{printer,action});
   if(typeof flash==='function')flash('Druckfarm: '+printer+' aktualisiert.');
 }catch(err){
   if(typeof flash==='function')flash(err.message,true);
 }finally{
   farmBusy=false;
   btn.disabled=false;
 }
 await loadFarmStats(true);
});
setInterval(()=>{if(typeof workspace!=='undefined'&&workspace==='farm'&&!document.hidden)loadFarmStats();},120000);


/* Umsatzmanager remains the single source of truth. No Etsy re-calculation. */
let revenueBusy=false,revenueFetched=0,revenueAngle=null;
const revenueEuro=n=>n==null?'—':Number(n).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const revenuePct=n=>n==null?'—':Number(n).toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})+' %';
function revenueArc(from,to){
 const point=p=>[120-100*Math.cos(Math.PI*p/100),119-100*Math.sin(Math.PI*p/100)];
 const a=point(from),b=point(to);
 return 'M'+a.join(' ')+' A100 100 0 0 1 '+b.join(' ');
}
function revenueForecast(goal){
 if(!goal)return ['Keine Prognose',''];
 if(goal.status==='erreicht')return ['Bereits erreicht',''];
 if(goal.status==='nicht_dieses_jahr')return ['Nicht bis Jahresende','Beim aktuellen Tempo'];
 if(goal.status==='prognose'&&goal.date){
  const date=new Date(goal.date+'T12:00:00Z').toLocaleDateString('de-DE',{day:'numeric',month:'long',timeZone:'UTC'});
  return [date,goal.days==null?'':'In ca. '+goal.days+' Tagen'];
 }
 return ['Keine Prognose',''];
}
function revenueMarkup(state,previousAngle=null,animate=false){
 const d=state?.snapshot||null;
 const color=d?.color||'#64748b';
 const progress=d?Math.min(100,Math.max(0,d.percent)):0;
 const ratio=d&&d.budget>0?d.average/d.budget*100:null;
 const over=!!d&&d.average>d.budget;
 const paceColor=!d?'#64748b':over?(ratio!=null&&ratio<=120?'#eab308':'#dc2626'):'#16a34a';
 const angle=ratio!=null?Math.min(200,Math.max(0,ratio))*0.9:(d&&d.average>0?180:null);
 const deadline=revenueForecast(d?.forecast);
 const reduction=over&&d.average>0?(d.average-d.budget)/d.average*100:null;
 const arc=(from,to,stroke)=>'<path d="'+revenueArc(from,to)+'" fill="none" stroke="'+stroke+'" stroke-width="16"/>';
 const needle=angle==null?'':'<g transform="rotate('+angle+' 120 119)"><line x1="120" y1="119" x2="29" y2="119" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>'+
  (animate&&previousAngle!=null&&previousAngle!==angle?'<animateTransform attributeName="transform" type="rotate" from="'+previousAngle+' 120 119" to="'+angle+' 120 119" dur="0.45s" fill="freeze"/>':'')+'</g><circle cx="120" cy="119" r="6" fill="currentColor"/>';
 const ticks=[0,50,100,150,200].map(p=>'<text x="'+(120-78*Math.cos(Math.PI*p/200))+'" y="'+(123-78*Math.sin(Math.PI*p/200))+'" text-anchor="middle" fill="currentColor" font-size="9">'+p+'%</text>').join('');
 const left='<article class="revenue-card"><small>Etsy-Jahresumsatz'+(d?' '+d.year:'')+'</small><strong class="revenue-value">'+farmSafe(revenueEuro(d?.annual))+'</strong>'+
  '<svg viewBox="0 0 240 147" role="img" aria-label="Umsatz zur Vorsorgeschwelle"><path d="'+revenueArc(0,100)+'" fill="none" stroke="var(--line)" stroke-width="16" stroke-linecap="round"/>'+
  (progress?'<path d="'+revenueArc(0,100)+'" pathLength="100" stroke-dasharray="'+progress+' 100" fill="none" stroke="'+farmSafe(color)+'" stroke-width="16" stroke-linecap="round"/>':'')+
  '<text x="120" y="92" text-anchor="middle" font-size="34" font-weight="750" fill="currentColor">'+farmSafe(revenuePct(d?.percent))+'</text><text x="120" y="110" text-anchor="middle" font-size="10" fill="currentColor">der Etsy-Schwelle</text><text x="20" y="140" font-size="10" fill="currentColor">0 €</text><text x="220" y="140" text-anchor="end" font-size="10" fill="currentColor">'+farmSafe(revenueEuro(d?.threshold))+'</text></svg>'+
  '<small>Noch verfügbarer Etsy-Umsatz</small><strong class="revenue-subvalue" data-tone="'+(color==='#dc2626'?'red':color==='#16a34a'?'green':color==='#64748b'?'muted':'amber')+'">'+farmSafe(revenueEuro(d?.remaining))+'</strong><p class="revenue-state">'+farmSafe(d?.status||'Keine Daten')+'</p>'+
  '<div class="revenue-footer"><small>Sicherheitslimit voraussichtlich erreicht</small><strong>'+farmSafe(deadline[0])+'</strong><small>'+farmSafe(deadline[1])+'</small></div></article>';
 const right='<article class="revenue-card"><small>Aktuelles Verkaufstempo</small><strong class="revenue-value" data-tone="'+(paceColor==='#dc2626'?'red':paceColor==='#eab308'?'amber':d?'green':'muted')+'">'+farmSafe(ratio==null?(d&&d.average>0?'Kein Restbudget':d?'—':'—'):revenuePct(ratio))+'</strong>'+
  '<svg viewBox="0 0 240 147" role="img" aria-label="Verkaufstempo Soll 100 Prozent">'+arc(0,50,'#229e65')+arc(50,60,'#eab308')+arc(60,100,'#dc2626')+ticks+needle+'<text x="120" y="141" text-anchor="middle" font-size="10" fill="'+paceColor+'">'+farmSafe(d?(d.budget<=0?'Kein Restbudget':over?'Verkaufstempo zu hoch':'Im Budget'):'Keine Daten')+'</text></svg>'+
  '<div class="revenue-tempo-values"><div><small>Tagesbudget</small><strong>'+farmSafe(revenueEuro(d?.budget))+'</strong></div><div><small>Tagesdurchschnitt</small><strong>'+farmSafe(revenueEuro(d?.average))+'</strong></div></div><p class="revenue-state">'+farmSafe(d?'Letzte '+d.days+' abgeschlossene Tage':'Warte auf Umsatz-App')+'</p>'+
  '<div class="revenue-footer"><small>'+farmSafe(over?'Über dem Tagesbudget':'Täglicher Spielraum')+'</small><strong>'+farmSafe(d?revenueEuro(Math.abs(d.average-d.budget)):'—')+'</strong><small>'+farmSafe(state?.stale?'Datenstand prüfen':reduction!=null?'Tempo um '+revenuePct(reduction)+' reduzieren':d?'Verkaufstempo im Rahmen':'')+'</small></div></article>';
 return {html:left+right,angle};
}
function renderRevenueCockpit(state){
 const host=document.getElementById('revenue-cards');
 if(!host)return;
 const animate=typeof matchMedia==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 const card=revenueMarkup(state,revenueAngle,animate);
 host.innerHTML=card.html;revenueAngle=card.angle;
 const d=state.snapshot;
 const status=document.getElementById('revenue-status');
 status.textContent=d?(state.stale?'Datenstand prüfen · ':'Aktuell · ')+new Date(d.generated).toLocaleString('de-DE')+(state.error?' · '+state.error:''):state.configured?'Keine bestätigten Daten · '+(state.error||'Export prüfen'):'Umsatz-App noch nicht verbunden.';
 document.getElementById('revenue-disconnect').disabled=!state.configured;
}
async function loadRevenueCockpit(force=false){
 if(revenueBusy||!document.getElementById('revenue-cards')||(!force&&revenueFetched&&Date.now()-revenueFetched<90000))return;
 revenueBusy=true;
 try{
  renderRevenueCockpit(await api('revenue-cockpit'));
  revenueFetched=Date.now();
 }catch(e){document.getElementById('revenue-status').textContent='Abgleich nicht verfügbar · Letzter Anzeigestand bleibt erhalten.';}
 finally{revenueBusy=false;}
}
document.getElementById('revenue-refresh')?.addEventListener('click',()=>loadRevenueCockpit(true));
document.getElementById('revenue-form')?.addEventListener('submit',async e=>{
 e.preventDefault();
 const form=e.currentTarget,button=form.querySelector('button[type="submit"]'),status=document.getElementById('revenue-config-status');
 button.disabled=true;
 try{
  const result=await api('revenue-cockpit',{action:'connect',...Object.fromEntries(new FormData(form))});
  form.reset();renderRevenueCockpit(result);revenueFetched=Date.now();status.textContent='Privater Datenabgleich verbunden.';
 }catch(err){status.textContent=err.message;}
 finally{button.disabled=false;}
});
document.getElementById('revenue-disconnect')?.addEventListener('click',async ()=>{
 if(!confirm('Umsatz-App vom Druckertool trennen? Die Umsatz-App bleibt unverändert.'))return;
 try{renderRevenueCockpit(await api('revenue-cockpit',{action:'disconnect'}));revenueFetched=0;}
 catch(err){document.getElementById('revenue-config-status').textContent=err.message;}
});
if(document.getElementById('revenue-cards'))renderRevenueCockpit({snapshot:null,configured:false,stale:true});
setInterval(()=>{if(typeof workspace!=='undefined'&&workspace==='farm'&&!document.hidden)loadRevenueCockpit();},120000);
