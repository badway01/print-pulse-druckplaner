'use strict';
/* Experimental read-only planner. No POST, no shared production mutations. */
(function(){
const N=v=>Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v):0;
const norm=v=>String(v||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ß/g,'ss').trim();
const compact=v=>norm(v).replace(/[^a-z0-9]/g,'');
const colorName=v=>norm(v).replace(/^\d{1,3}\s*[.:-]\s*/, '').replace(/[^a-z0-9]/g,'');
const fields=l=>String(l.variant||'').split(/\s+[·|]\s+/).map(x=>{const i=x.indexOf(':');return i<0?null:{name:x.slice(0,i).trim(),value:x.slice(i+1).trim()};}).filter(Boolean);
function setInfo(line){
 const matches=fields(line).filter(x=>/^(set|setgroesse|setgrosse|setanzahl|stuckzahl|anzahl|packung|menge|quantity|setsize)$/.test(compact(x.name))||/^\d{1,2}\s*er\s*[- ]?\s*set$|^einzelstuck$/i.test(norm(x.value)));
 const parse=v=>{const s=norm(v);if(/^(einzel(stuck|figur|set)?|single|1(er)?(\s*[- ]?\s*set)?)$/.test(s))return 1;const m=s.match(/^(\d{1,2})\s*(?:er\s*[- ]?\s*set|er|[- ]?\s*set|stuck|pcs)?$/);return m&&+m[1]>=1&&+m[1]<=50?+m[1]:null;};
 if(!matches.length)return {size:1,explicit:false,error:''};
 const sizes=matches.map(x=>parse(x.value));
 return sizes.some(x=>x===null)||new Set(sizes).size!==1?{size:null,explicit:true,error:'Setgröße nicht eindeutig'}:{size:sizes[0],explicit:true,error:''};
}
function demand(snapshot,rules={},done={}){
 const products=new Map((snapshot?.products||[]).map(p=>[String(p.id),p])),groups=new Map(),rows=[],reviews=[],orders=[];
 for(const o of (snapshot?.orders||[]).slice().sort((a,b)=>(a.ship_by||Infinity)-(b.ship_by||Infinity))){
  if(o.bulk_completed||o.status==='ready')continue;
  const lines=[];
  for(const l of o.items||[]){
   const q=N(l.quantity),remaining=N(l.remaining),p=products.get(String(l.listing_id)),set=setInfo(l);
   if(!remaining&&l.item_id)continue;
   const entry={line:l,set,rows:[],warnings:[]};lines.push(entry);
   const fail=msg=>{entry.warnings.push(msg);reviews.push({orderId:String(o.id),title:l.title||p?.title||'Artikel',message:msg});};
   function add(part,color,need,total,running,warning){
    const key=JSON.stringify([String(l.listing_id),String(part?.id||''),part?norm(color):String(l.item_id||''),part?'':String(l.variant||'')]);
    const id=JSON.stringify([String(o.id),String(l.transaction_id),String(part?.id||''),norm(color)]);
    const testDone=Math.min(need,N(done[id]?.qty));
    const r={key,id,orderId:String(o.id),listingId:String(l.listing_id),variantId:String(l.item_id||''),partId:String(part?.id||''),title:part?.name||p?.title||l.title,product:p?.title||l.title,image:l.image||p?.image||'',color:String(color||''),due:Number(o.ship_by)||Infinity,qty:Math.max(0,need-testDone),total,running,testDone,warning:warning||''};
    entry.rows.push(r);rows.push(r);
    if(warning&&need)fail(r.title+': '+warning);
   }
   if(!q||!l.item_id||!p||l.local_custom){fail('Artikel oder Variante nicht eindeutig zugeordnet');continue;}
   if(set.error){fail(set.error);continue;}
   if(l.components_enabled){
    if(!(l.components||[]).length){fail('Bauteile fehlen');continue;}
    if(N(l.printing)||N(l.finished)||N(l.allocated)){fail('Bestehender klassischer Druckauftrag – Mengen prüfen');continue;}
    for(const part of l.components){
     const cp=p.components?.find(x=>String(x.id)===String(part.id))||part;
     const rule=rules.parts?.[String(part.id)]||'auto',configured=Boolean(part.quantity_property);
     const base=N(cp.units)||(!configured&&N(part.required)%q===0?N(part.required)/q:0);
     if(part.error&&(!set.explicit||!base||!/setgro|setgröße|setgrösse/i.test(part.error))){fail(part.name+': '+part.error);continue;}
     if(!base){fail(part.name+': Stückzahl je Figur fehlt');continue;}
     const required=rule==='auto'&&configured&&!part.error&&N(part.required)>0?N(part.required):q*base*(rule==='once'?1:set.size);
     if(!Number.isSafeInteger(required)||required<1||required>100000||required%q){fail(part.name+': ungültige Bauteilmenge');continue;}
     const detail=typeof ppPoolPartDisplay==='function'?ppPoolPartDisplay(part,l):{color:part.label||part.color||'',warning:''};
     let color=detail.color,warning=detail.warning||'';
     const fixed=typeof ppPoolExplicitColor==='function'?ppPoolExplicitColor(part):part.color||'';
     if(warning.startsWith('Bauteilfarbe widerspricht')&&fixed&&color&&colorName(fixed)===colorName(color))warning='';
     if(fixed&&color&&colorName(fixed)!==colorName(color)&&typeof ppPoolRole==='function'&&(l.components||[]).some(other=>other.id!==part.id&&ppPoolRole(other.name)===ppPoolRole(part.name)&&colorName(ppPoolExplicitColor(other))===colorName(color)))continue;
     if(!part.property_name&&!color&&cp.color&&!fields(l).some(x=>compact(x.name).includes(compact(part.name)))){color=cp.color;warning='';}
     if(color&&typeof ppPoolExplicitColor==='function'&&ppPoolExplicitColor(part)&&!ppPoolColorsMatch(ppPoolExplicitColor(part),color)&&ppPoolHasBetterPart(l,part,color))continue;
     if(part.property_name&&(!color||/[,+/;]|\s(?:und|and)\s/i.test(color)))warning='Mehrere oder unklare Farben: Aufteilung prüfen';
     if(String(l.personalization||'').trim()&&part.property_name)warning='Personalisierung prüfen';
     const finished=Math.max(0,N(part.finished)+(part.kind==='stock'?N(part.booked):0)-N(part.consumed));
     const running=N(part.printing);
     add(part,color,Math.max(0,remaining*(required/q)-finished-running),required,running,warning);
    }
   }else{
    if(set.size>1){fail('Set ohne Bauteildefinition – Einzelteile in Modelle hinterlegen');continue;}
    const color=String(l.color||fields(l).filter(x=>/farbe|color/i.test(x.name)).map(x=>x.value).join(' · ')||'');
    add(null,color,remaining,q,N(l.printing),String(l.personalization||'').trim()?'Personalisierung prüfen':'');
   }
  }
  if(lines.length)orders.push({order:o,lines});
 }
 for(const r of rows){
  if(!r.qty&&!r.running&&!r.testDone)continue;
  if(!groups.has(r.key))groups.set(r.key,{...r,qty:0,running:0,testDone:0,total:0,due:Infinity,rows:[],variants:new Set()});
  const g=groups.get(r.key);g.qty+=r.qty;g.running+=r.running;g.testDone+=r.testDone;g.total+=r.total;g.due=Math.min(g.due,r.due);g.rows.push(r);g.variants.add(r.variantId);g.warning=g.warning||r.warning;
 }
 return {orders,rows,groups:[...groups.values()].sort((a,b)=>a.due-b.due||a.title.localeCompare(b.title,'de')),reviews};
}
function preferred(g,printer,rules){
 const custom=rules.preferred?.[g.partId||g.listingId];if(custom)return custom===printer?0:2;
 if(/laterne/.test(norm(g.title)))return /^P1S/.test(printer)?0:1;
 if(/katze/.test(norm(g.title)))return /^(H2D|X2D)/.test(printer)?0:1;
 return 1;
}
function options(g,printer,tools){
 if(g.warning)return [];
 const all=(tools.files||[]).filter(f=>!f.is_history&&!f.needs_review&&f.printer===printer&&String(f.listing_id)===g.listingId&&/^[a-f0-9]{24}$/.test(f.id));
 let candidates=[];
 if(g.partId){
  const links=(tools.component_links||[]).filter(l=>String(l.component_id)===g.partId&&l.printer===printer);
  const variants=[...g.variants].map(v=>{const exact=links.filter(l=>String(l.variant_id||'')===v);return exact.length?exact:links.filter(l=>!l.variant_id);});
  const ids=variants[0]?.map(l=>l.file_id).filter(id=>variants.every(ls=>ls.some(l=>l.file_id===id)))||[];
  candidates=all.filter(f=>ids.includes(f.id));
 }else{
  const variants=[...g.variants];if(variants.length!==1)return [];
  const v=variants[0],def=(tools.order_master_defaults||[]).find(d=>String(d.listing_id)===g.listingId&&String(d.variant_id||'')===v);
  candidates=all.filter(f=>String(f.variant_id||'')===v||(def&&def.file_id===f.id));
  if(def&&candidates.some(f=>f.id===def.file_id))candidates=candidates.filter(f=>f.id===def.file_id);
 }
 return candidates.flatMap(f=>{
  const batch=N(f.insights?.batch_units),seconds=N(f.insights?.time_seconds);if(!batch||!seconds)return [];
  const filament=(f.insights?.filaments||[]).filter(x=>Number(x.grams)>0);
  const names=filament.map(x=>norm(x.name)),codes=filament.map(x=>String(x.code||'').trim()),color=norm(g.color);
  const code=color.match(/^\s*(\d{1,3})(?:\s|[-.:]|$)/)?.[1];
  const verified=!color||names.some(n=>n===color||n.endsWith(' '+color)||colorName(n)===colorName(color)||n.endsWith(' '+norm(g.color).replace(/^\d{1,3}\s*[.:-]\s*/,'')))||Boolean(code&&codes.includes(code));
  return [{f,batch,seconds,cost:f.insights?.production_eur??null,requiresColorCheck:!verified||f.insights?.color_mode==='custom'}];
 });
}
function makePlan(groups,printers,tools,rules={},active={}){
 const rowLeft=new Map(groups.flatMap(g=>g.rows.map(r=>[r.id,r.qty])));
 for(const a of Object.values(active))for(const x of a.allocations||[])rowLeft.set(x.id,Math.max(0,(rowLeft.get(x.id)||0)-N(x.qty)));
 const left=new Map(groups.map(g=>[g.key,g.rows.reduce((n,r)=>n+(rowLeft.get(r.id)||0),0)]));
 const out=printers.map(printer=>({printer,active:active[printer.id]||null,job:null}));
 const eligible=x=>['idle','finished','printing','preparing'].includes(x.printer.state)&&!rules.disabled?.[x.printer.id]&&(!['printing','preparing'].includes(x.printer.state)||Number.isFinite(x.printer.remaining_seconds));
 const compare=(a,b)=>a.g.due-b.g.due||Number(a.option.requiresColorCheck)-Number(b.option.requiresColorCheck)||a.preference-b.preference||a.finish-b.finish||b.cover-a.cover||((a.option.cost??Infinity)-(b.option.cost??Infinity));
 for(let pass=0;pass<out.length;pass++){
  const choices=[];
  for(const row of out.filter(x=>!x.job&&eligible(x)))for(const g of groups){
   const qty=left.get(g.key)||0;if(!qty||g.warning)continue;
   for(const option of options(g,row.printer.id,tools)){
    if(option.batch>qty&&!rules.surplus)continue;
    choices.push({row,g,option,cover:Math.min(qty,option.batch),preference:preferred(g,row.printer.id,rules),finish:(row.printer.remaining_seconds||0)+option.seconds});
   }
  }
  if(!choices.length)break;
  choices.sort(compare);const x=choices[0],allocations=[];let remain=x.cover;
  for(const r of x.g.rows){const n=Math.min(remain,rowLeft.get(r.id)||0);if(n){allocations.push({id:r.id,qty:n,orderId:r.orderId});rowLeft.set(r.id,rowLeft.get(r.id)-n);remain-=n;}}
  x.row.job={key:x.g.key,title:x.g.title,color:x.g.color,qty:x.option.batch,cover:x.cover,surplus:x.option.batch-x.cover,allocations,...x.option};
  left.set(x.g.key,left.get(x.g.key)-x.cover);
 }
 return {rows:out,left};
}

function salesNumbers(i){return {h:N(i.sold24h),d:N(i.sold3),w:N(i.sold7),m:N(i.sold30)};}
function salesRank(x){return Math.max(x.h,x.d/3,x.w/7,x.m/30);}
function salesCandidates(snapshot,tools,groups,active,ignored={}){
 const byKey=new Map(),busyListings=new Set(groups.filter(g=>g.qty||g.running).map(g=>g.listingId));
 for(const a of Object.values(active))if(a.listingId)busyListings.add(a.listingId);
 const liveFiles=(tools.files||[]).filter(f=>!f.is_history&&!f.needs_review);
 const links=tools.component_links||[];
 for(const p of snapshot.products||[]){
  const lid=String(p.id);
  if(p.state!=='active'||busyListings.has(lid))continue;
  for(const i of p.items||[]){
   if(!i.enabled||!i.id)continue;
   const sale=salesNumbers(i);if(!salesRank(sale))continue;
   const variant=String(i.id),fs=fields({variant:i.label});
   let parts=[];
   if(p.components_enabled){
    for(const part of p.components||[]){
     const assigned=String(part.effective_variant_id||part.variant_id||'');
     if(assigned&&assigned!==variant)continue;
     const mapped=part.property_name?fs.find(x=>compact(x.name)===compact(part.property_name))?.value:'';
     if(part.property_name&&!mapped)continue;
     const fixed=String(part.color||String(part.name||'').match(/[-–]\s*(weiß|weiss|schwarz|beige|gold|rot|blau|grün|gruen|silber)$/i)?.[1]||'');
     if(mapped&&fixed&&colorName(mapped)!==colorName(fixed))continue;
     const color=mapped||fixed;
     if(!color&&!assigned&&!links.some(l=>String(l.component_id)===String(part.id)&&String(l.variant_id||'')===variant))continue;
     parts.push({id:String(part.id),name:part.name,color});
    }
   }else{
    if(p.made_to_order||setInfo({variant:i.label}).size!==1)continue;
    parts=[{id:'',name:p.title,color:fs.filter(x=>/farbe|color/i.test(x.name)).map(x=>x.value).join(' · ')}];
   }
   for(const part of parts){
    const key=JSON.stringify([lid,part.id,part.id?colorName(part.color):variant]);
    if(ignored[key])continue;
    const g={key,listingId:lid,partId:part.id,title:part.name,product:p.title,image:p.image||'',color:part.color,variants:new Set([variant]),warning:'',sale};
    const available=liveFiles.filter(f=>{
     if(String(f.listing_id)!==lid)return false;
     if(!part.id)return String(f.variant_id||'')===variant;
     return links.some(l=>String(l.component_id)===part.id&&l.file_id===f.id&&l.printer===f.printer&&(String(l.variant_id||'')===variant||(!l.variant_id&&!!part.color)));
    });
    if(!available.length)continue;
    const opts=[...new Set(available.map(f=>f.printer))].flatMap(printer=>options(g,printer,{...tools,files:available})).filter(o=>!o.requiresColorCheck);
    if(!opts.length)continue;
    if(!byKey.has(key))byKey.set(key,{...g,candidates:[],sale:{h:0,d:0,w:0,m:0}});
    const row=byKey.get(key);
    for(const k of Object.keys(sale))row.sale[k]+=sale[k];
    for(const o of opts)if(!row.candidates.some(x=>x.f.id===o.f.id))row.candidates.push(o);
   }
  }
 }
 return [...byKey.values()];
}
function addSalesJobs(plan,snapshot,tools,groups,rules,active,ignored){
 const candidates=salesCandidates(snapshot,tools,groups,active,ignored);
 const used=new Set(),choices=[];
 for(const row of plan.rows){
  const p=row.printer;
  if(row.job||row.active||rules.disabled?.[p.id]||!['idle','finished','printing','preparing'].includes(p.state)||(['printing','preparing'].includes(p.state)&&!Number.isFinite(p.remaining_seconds)))continue;
  for(const g of candidates)for(const o of g.candidates.filter(x=>x.f.printer===p.id)){
   choices.push({row,g,o,rank:salesRank(g.sale),pref:preferred(g,p.id,rules),finish:(p.remaining_seconds||0)+o.seconds});
  }
 }
 choices.sort((a,b)=>b.rank-a.rank||a.pref-b.pref||a.finish-b.finish||b.o.batch-a.o.batch);
 for(const x of choices){
  if(x.row.job||used.has(x.g.key))continue;
  used.add(x.g.key);
  x.row.job={...x.o,key:x.g.key,listingId:x.g.listingId,title:x.g.title,color:x.g.color,qty:x.o.batch,cover:0,surplus:0,allocations:[],sale:x.g.sale,forecast:true};
 }
 return plan;
}

function orderPositions(lines,expanded=false){return {first:lines.slice(0,1),extra:expanded?lines.slice(1):[],remaining:Math.max(0,lines.length-1)};}
if(typeof module!=='undefined'&&module.exports){module.exports={setInfo,demand,options,makePlan,colorName,orderPositions,salesNumbers,salesRank,salesCandidates,addSalesJobs};return;}
const $t=id=>document.getElementById(id);
let search='',orderFilter='all',orderSort='ship';
let ignoredSales={};
const salesDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const expandedOrders=new Set();
let settings={preferred:{},parts:{},disabled:{},surplus:false,slicer:{}},done={},active={},snapshot=null,live=null,tools=null,power=null,errors={},refreshing=false,lastPlan=null,lastDemand=null;
const storageKey='pp-test-management-v1';
try{const x=JSON.parse(localStorage.getItem(storageKey)||'{}');settings={...settings,...x.settings};done=x.done||{};active=x.active||{};ignoredSales=x.ignoredSales||{};}catch{}
function save(){try{localStorage.setItem(storageKey,JSON.stringify({settings,done,active,ignoredSales}));}catch{flash('Testdaten konnten nicht im Browser gespeichert werden.',true);}}
function status(label,ok,detail){return '<div class="tm-source"><span class="tm-dot '+(ok?'good':'muted')+'"></span><div><b>'+esc(label)+'</b><small>'+esc(detail)+'</small></div></div>';}
const fmtTime=s=>Number.isFinite(s)?printerRemaining(s):'–';
const fmtMoney=n=>Number.isFinite(n)?n.toLocaleString('de-DE',{style:'currency',currency:'EUR'}):'Kosten offen';
function deadline(d){if(!Number.isFinite(d))return 'Versanddatum offen';const n=calendarDaysUntil(d);return n<0?'Überfällig':n===0?'Versand heute':n===1?'Versand morgen':n===2?'Versand übermorgen':'Versand '+new Date(d*1000).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'});}
function picture(url,title){const safe=thumbnail(url);return safe?'<img class="tm-photo" src="'+esc(safe)+'" alt="'+esc(title)+'" loading="lazy">':'<span class="tm-photo tm-placeholder">▣</span>';}
function openLink(j,p){
 const mac=masterSlicerMac(),slicer=settings.slicer?.[p]||(p==='Snapmaker U1'?'snapmaker':'bambu');
 const url=mac?masterSlicerUrl(j.f,slicer):'api/master-download?id='+encodeURIComponent(j.f.id);
 return '<a class="tm-open" href="'+esc(url)+'"'+(mac?'':' download')+'>'+(mac?'3MF öffnen ↗':'3MF herunterladen ↓')+'</a>';
}
function shortTitle(v){return typeof orderShortProductTitle==='function'?orderShortProductTitle(v):String(v||'').split(' – ')[0].split(',')[0];}
function etsyLink(o){return o.source!=='local'&&/^\d+$/.test(String(o.id))?'https://www.etsy.com/your/orders/sold/new?order_id='+encodeURIComponent(o.id):'';}
function orderDetailsButton(o){const url=etsyLink(o);return url?'<a class="tm-etsy-link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Groß ansehen ↗</a>':'<button type="button" class="tm-etsy-link" data-tm-order="'+esc(o.id)+'">Groß ansehen ↗</button>';}
function displayColor(v){return String(v||'').replace(/^\s*\d{1,3}\s*[.:-]\s*/,'').trim();}
function colorDot(v){const colors={'weiss':'#faf9f2','schwarz':'#25282c','braun':'#94633c','grun':'#44996b','gold':'#c6a04b','rot':'#c84c4c','beige':'#d7c3a0','eisblaupastell':'#aed5ea','graublau':'#758da8','blau':'#407cbd','rosa':'#dfa8b8'};const x=colors[colorName(v)];return x?'<span class="tm-color-dot" style="background:'+x+'"></span>':'';}
function reviewButton(key){return '<button type="button" class="tm-review-button" data-tm-review="'+esc(key)+'">! Prüfen</button>';}
function modal(title,html){const d=$t('tm-dialog');$t('tm-dialog-title').textContent=title;$t('tm-dialog-body').innerHTML=html;if(!d.open)d.showModal();}
function inspectGroup(key){
 const g=lastDemand?.groups.find(x=>x.key===key);if(!g)return;
 const matches=lastDemand.orders.filter(x=>g.rows.some(r=>r.orderId===String(x.order.id)));
 const detail=matches.map(({order,lines})=>'<section class="tm-dialog-order"><b>'+esc(order.customer||'Bestellung')+' · #'+esc(order.id)+'</b>'+lines.filter(l=>l.rows.some(r=>r.key===key)).map(l=>'<p>'+esc(l.line.variant||'Standard')+'</p>').join('')+orderDetailsButton(order)+'</section>').join('');
 const available=(live?.printers||[]).flatMap(p=>options({...g,warning:''},p.id,tools||{}).map(x=>'<li>'+esc(p.id)+' · '+esc(x.f.filename)+' · '+x.batch+' Stück · '+esc(fmtTime(x.seconds))+'</li>')).join('');
 modal('Prüfen: '+g.title+' · '+displayColor(g.color),'<p><strong>'+esc(g.warning||'Kein passender Druckjob eingeplant')+'</strong></p><p>'+g.qty+' Teile offen. Bitte Bestellvariante und Bauteildefinition vergleichen. Eine echte Farbabweichung muss im Modell korrigiert werden.</p>'+detail+'<h3>Vorhandene Masterdateien</h3>'+(available?'<ul>'+available+'</ul>':'<p>Keine passende Masterdatei mit bestätigter Plattengröße und Druckzeit gefunden.</p>')+'<p class="hint">Nur wenn die Teile tatsächlich bereits vorhanden sind, kannst du sie im Test als vorhanden bestätigen. Keine Änderung an Etsy oder dem Live-Bestand.</p><div class="tm-actions"><button type="button" class="tm-open" data-tm-have="'+esc(g.key)+'">Haben wir bereits</button><button type="button" class="secondary" data-tm-models>Modellzuordnung öffnen</button></div>');
}
function inspectOrder(id){
 const found=lastDemand?.orders.find(x=>String(x.order.id)===id);if(!found)return;
 const {order,lines}=found;
 modal('Bestellung #'+id,'<h3>'+esc(order.customer||'')+'</h3><p>'+esc(deadline(Number(order.ship_by)||Infinity))+'</p>'+lines.map(({line,set,rows,warnings})=>'<section class="tm-dialog-order"><b>'+N(line.quantity)+' × '+esc(line.title)+'</b><p>'+esc(line.variant||'Standard')+'</p>'+(line.personalization?'<p>Personalisierung: '+esc(line.personalization)+'</p>':'')+rows.map(r=>'<p>'+r.qty+' offen · '+esc(r.title)+' '+esc(r.color)+(r.warning?' '+reviewButton(r.key):'')+'</p>').join('')+warnings.map(w=>'<p class="tm-warn">'+esc(w)+'</p>').join('')+'</section>').join('')+orderDetailsButton(order));
}
function render(){
 if(workspace!=='test-management'||$t('tm-dialog')?.open)return;
 if(!snapshot){$t('tm-content').innerHTML='<section class="tm-panel"><h3>Bestellungen</h3><p class="hint">'+esc(errors.status||'Bestellungen werden geladen …')+'</p><p class="hint">'+(refreshing?'Weitere Datenquellen werden einzeln geprüft.':'Über Plan aktualisieren erneut versuchen.')+'</p></section><section class="tm-panel"><h3>Datenquellen</h3>'+status('Etsy',false,errors.status||'Noch keine Daten')+status('Druckerfarm',!!live?.connected&&!errors.printers,errors.printers||(live?.printers?.length||0)+' Drucker')+status('Masterdateien',!!tools&&!errors['print-tools'],errors['print-tools']||(tools?.files?.length||0)+' Dateien')+status('Stromüberwachung',!!power&&!errors['power-monitor'],errors['power-monitor']||'Messdaten')+'</section>';return;}
 const data=demand(snapshot,settings,done);
 const printers=(live?.printers?.length?live.printers:printerRows()).map(p=>errors.printers?{...p,state:'unknown'}:p);
 const fresh=Boolean(!errors.status&&snapshot.authorized&&snapshot.last_sync&&Date.now()/1000-Number(snapshot.last_sync)<3600&&!snapshot.sync?.error);
 const masterOK=Boolean(tools&&!errors['print-tools']);
 const plannerTools=masterOK&&fresh&&live?.connected&&!errors.printers?tools:{files:[],component_links:[],order_master_defaults:[]};
 const productionPrinters=printers.filter(p=>!['A1','A1 mini'].includes(p.id));
 const plan=makePlan(data.groups,productionPrinters,plannerTools,settings,active);
 if(masterOK&&fresh&&live?.connected&&!errors.printers)addSalesJobs(plan,snapshot,plannerTools,data.groups,settings,active,Object.fromEntries(Object.entries(ignoredSales).filter(([,day])=>day===salesDay())));
 lastPlan=plan;lastDemand=data;
 const files=(tools?.files||[]).filter(f=>!f.is_history);
 const sources=status('Etsy',fresh,errors.status|| (snapshot.last_sync?'Abgleich '+new Date(snapshot.last_sync*1000).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'}):'Kein bestätigter Abgleich'))+status('Druckerfarm',!!live?.connected&&!errors.printers,errors.printers||printers.length+' Drucker · '+printers.filter(p=>p.configured).length+' zugeordnet')+status('Masterdateien',masterOK,errors['print-tools']||files.length+' aktive 3MF')+status('Filament',masterOK&&!!tools?.filaments_library?.length,(tools?.filaments_library||[]).length+' Farbdaten · AMS aus HA');
 const ruleGroups=data.groups.filter(g=>g.qty>0);
 const rules=ruleGroups.map(g=>'<div class="tm-rule"><b>'+esc(g.title)+(g.color?' · '+esc(g.color):'')+'</b><label>Bevorzugt<select data-tm-pref="'+esc(g.partId||g.listingId)+'"><option value="">Automatisch</option>'+printers.map(p=>'<option value="'+esc(p.id)+'"'+(settings.preferred?.[g.partId||g.listingId]===p.id?' selected':'')+'>'+esc(p.id)+'</option>').join('')+'</select></label>'+(g.partId?'<label>Setmenge<select data-tm-part="'+esc(g.partId)+'"><option value="auto"'+(!settings.parts[g.partId]||settings.parts[g.partId]==='auto'?' selected':'')+'>Automatisch</option><option value="each"'+(settings.parts[g.partId]==='each'?' selected':'')+'>Je Figur</option><option value="once"'+(settings.parts[g.partId]==='once'?' selected':'')+'>Einmal je Set</option></select></label>':'')+'</div>').join('');
 const needs=data.groups.map(g=>'<article class="tm-need">'+picture(g.image,g.product)+'<div><b title="'+esc(g.title)+'">'+g.qty+' × '+esc(shortTitle(g.title))+'</b><small>'+colorDot(g.color)+esc(displayColor(g.color)||'Standard')+'</small>'+(g.running?'<small>'+g.running+' im Druck</small>':'')+(g.warning||((plan.left.get(g.key)||0)>0&&g.qty)?reviewButton(g.key):'')+(g.testDone?'<small>'+g.testDone+' im Test fertig</small>':'')+'</div></article>').join('');
 const filtered=data.orders.filter(({order,lines})=>{
  const complete=lines.every(l=>l.rows.length&&!l.warnings.length&&l.rows.every(r=>!r.qty&&!r.running));
  if(orderFilter==='ready'&&!complete||orderFilter==='pending'&&complete)return false;
  return !search||norm([order.id,order.customer,...lines.flatMap(x=>[x.line.title,x.line.variant,x.line.personalization])].join(' ')).includes(norm(search));
 }).sort((a,b)=>orderSort==='new'?(Number(b.order.created)||0)-(Number(a.order.created)||0):(a.order.ship_by||Infinity)-(b.order.ship_by||Infinity));
 const orders=filtered.map(({order,lines})=>{
  const complete=lines.every(l=>l.rows.length&&!l.warnings.length&&l.rows.every(r=>!r.qty&&!r.running));
  const shipping=typeof shipInfo==='function'?shipInfo(order):{date:deadline(Number(order.ship_by)||Infinity),countdown:''};
  const renderPosition=({line,set,rows,warnings})=>'<div class="tm-order-item"><div class="tm-order-line">'+picture(line.image,line.title)+'<div><strong title="'+esc(line.title)+'">'+N(line.quantity)+' × '+esc(shortTitle(line.title))+'</strong><small>'+N(Math.max(0,N(line.quantity)-N(line.remaining)))+'/'+N(line.quantity)+' im Live-Betrieb erledigt</small></div></div><div class="tm-variants">'+(fields(line).length?fields(line).map(x=>'<span><small>'+esc(x.name)+'</small><b>'+colorDot(x.value)+esc(x.value)+'</b></span>').join(''):'<span><small>Variante</small><b>'+esc(line.variant||'Standard')+'</b></span>')+'</div><div class="tm-order-parts">'+rows.map(r=>'<span>'+r.qty+' × '+esc(shortTitle(r.title))+' '+esc(displayColor(r.color))+(r.warning?' '+reviewButton(r.key):'')+'</span>').join('')+(warnings.length&&!rows.some(r=>r.warning)?'<button type="button" class="tm-review-button" data-tm-order="'+esc(order.id)+'">! Prüfen</button>':'')+'</div></div>';
  const orderId=String(order.id),expanded=expandedOrders.has(orderId),positions=orderPositions(lines,expanded);
  return '<article class="tm-order'+(expanded?' tm-order-expanded':'')+'"><div class="tm-order-title"><b><span class="tm-etsy-mark">'+(order.source==='local'?'L':'E')+'</span> '+(order.source==='local'?'Lokal':'Etsy')+' · #'+esc(order.id)+'</b><span class="tm-order-state '+(complete?'ready':'')+'">'+(complete?'Test fertig':'Offen')+'</span></div><h4>'+esc(order.customer||'Bestellung')+'</h4><div class="tm-deadline"><span>'+esc(shipping.date)+'</span><span>'+esc(shipping.countdown||'')+'</span></div>'+
  positions.first.map(renderPosition).join('')+(positions.remaining?'<button type="button" class="tm-order-expand" data-tm-expand="'+esc(orderId)+'" aria-expanded="'+String(expanded)+'">'+(expanded?'Weniger anzeigen ↑':'+ '+positions.remaining+' weitere '+(positions.remaining===1?'Position':'Positionen')+' anzeigen ↓')+'</button>':'')+(expanded?'<div class="tm-order-extra" aria-label="Weitere Positionen">'+positions.extra.map(renderPosition).join('')+'</div>':'')+'<div class="tm-order-footer">'+orderDetailsButton(order)+'<button type="button" class="tm-open" data-tm-order="'+esc(order.id)+'">Bestellung ansehen ›</button></div></article>';
 }).join('');
 const cards=plan.rows.map(({printer:p,job:j,active:a})=>{
  const running=['printing','preparing','paused'].includes(p.state),blocked=settings.disabled?.[p.id],pstate=printerStateLabels[p.state]||'Status unklar';
  const current=a?'<b>'+a.qty+' × '+esc(a.title)+'</b> · Zugeordnet':esc(p.filename||'Datei nicht gemeldet');
  const image=typeof connectImages!=='undefined'?connectImages[p.id]:null;
  const progress=Number.isFinite(p.progress)?Math.max(0,Math.min(100,p.progress)):null;
  const choices=running&&!a?'<select data-tm-running="'+esc(p.id)+'"><option value="">Laufenden Druck zuordnen …</option>'+data.groups.filter(g=>g.qty&&!g.warning).map(g=>'<option value="'+esc(g.key)+'">'+esc(g.title+' '+g.color)+' · '+g.qty+' offen</option>').join('')+'</select>':'';
  return '<article class="tm-printer" data-tm-printer="'+esc(p.id)+'"><div class="tm-printer-head">'+(image?'<img class="tm-printer-photo" src="/local/print-pulse-farm/'+esc(image)+'" alt="" loading="lazy">':'')+'<div><b>'+esc(p.id)+'</b><small class="tm-printer-state '+esc(p.state)+'">'+esc(pstate)+'</small></div><label class="tm-disable"><input type="checkbox" data-tm-disable="'+esc(p.id)+'"'+(blocked?' checked':'')+'> Sperren</label></div>'+
   (running||a?'<div class="tm-current"><small>Aktuell</small><div>'+current+'</div>'+(running?'<small>'+esc(fmtTime(p.remaining_seconds))+' Restzeit'+(Number.isFinite(p.progress)?' · '+p.progress+' %':'')+'</small>'+(progress!==null?'<div class="tm-progress"><span style="width:'+progress+'%"></span></div>':''):'<small>HA: '+esc(pstate)+' · Ergebnis bestätigen</small>')+choices+(a?'<div class="tm-actions"><button type="button" class="secondary small" data-tm-finish="'+esc(p.id)+'"'+(!['idle','finished'].includes(p.state)||errors.printers?' disabled':'')+'>Test fertig</button><button type="button" class="secondary small" data-tm-cancel="'+esc(p.id)+'">Zuordnung lösen</button></div>':'')+'</div>':'')+
   (j?'<div class="tm-job"><small>'+(running||a?'Danach':'Jetzt empfohlen')+' · '+(j.forecast?'Verkaufstrend':'Offene Aufträge')+'</small><strong>'+j.qty+' × '+esc(shortTitle(j.title))+(j.color?' · '+esc(displayColor(j.color)):'')+'</strong><span>'+esc(fmtTime(j.seconds))+' · '+esc(fmtMoney(j.cost))+' je Platte</span>'+
   (j.forecast?'<div class="tm-sale-numbers"><span><b>'+j.sale.h+'</b>24 h</span><span><b>'+j.sale.d+'</b>3 Tage</span><span><b>'+j.sale.w+'</b>7 Tage</span><span><b>'+j.sale.m+'</b>30 Tage</span></div><small>Verkaufte Etsy-Einheiten, kein gemessener Lagerbedarf.</small>':'<small>'+j.cover+' Teile für offene Aufträge'+(j.surplus?' · '+j.surplus+' zusätzlich':'')+(j.requiresColorCheck?' · Farbe im Slicer prüfen':'')+'</small>')+
   '<div class="tm-actions">'+openLink(j,p.id)+(!a&&!running&&!j.forecast?'<button type="button" class="secondary small" data-tm-start="'+esc(p.id)+'">Druck zuordnen</button>':'')+(j.forecast?'<button type="button" class="secondary small" data-tm-skip-sale="'+esc(j.key)+'">Heute nicht nötig</button>':'')+'</div><details><summary>Datei &amp; Slicer</summary><small>'+esc(j.f.filename)+'</small><label>Slicer <select data-tm-slicer="'+esc(p.id)+'">'+[['bambu','Bambu Studio'],['orca','OrcaSlicer'],['snapmaker','Snapmaker Orca']].map(([v,n])=>'<option value="'+v+'"'+((settings.slicer?.[p.id]||(p.id==='Snapmaker U1'?'snapmaker':'bambu'))===v?' selected':'')+'>'+n+'</option>').join('')+'</select></label></details></div>':'<div class="tm-no-job">'+esc(blocked?'Gesperrt':!['idle','finished','printing','preparing'].includes(p.state)?'Nicht verfügbar':!fresh?'Etsy-Daten nicht aktuell':!masterOK?'Masterdaten fehlen':'Noch kein passender Druckvorschlag')+'</div>')+'</article>';
 }).join('');
 const unplanned=data.groups.filter(g=>(plan.left.get(g.key)||0)>0).map(g=>'<li>'+plan.left.get(g.key)+' × '+esc(g.title+' '+g.color)+(g.warning?' · prüfen':' · keine weitere passende Platte zugeordnet')+'</li>').join('');
 const qty=data.groups.reduce((n,g)=>n+g.qty,0);
 const jobs=plan.rows.filter(x=>x.job),secs=jobs.reduce((n,x)=>n+x.job.seconds,0);
 const dueSoon=data.orders.filter(x=>Number(x.order.ship_by)>0&&calendarDaysUntil(Number(x.order.ship_by))<=2).length;
 const stat=(icon,n,label,tone)=>'<div class="tm-stat '+tone+'"><span class="tm-stat-icon" aria-hidden="true">'+icon+'</span><div><strong>'+esc(n)+'</strong><small>'+esc(label)+'</small></div></div>';
 const html='<div class="tm-simple-status">'+sources+'</div>'+
 '<section class="tm-panel tm-plan-panel"><div class="tm-section-head"><h3>Deine nächsten Drucke <small>'+jobs.length+' Vorschläge</small></h3><span class="tm-live-pill">Automatisch</span></div><div class="tm-printer-grid">'+cards+'</div></section>'+
 '<div id="tm-rules-content" hidden><label class="tm-check"><input type="checkbox" id="tm-surplus"'+(settings.surplus?' checked':'')+'> Volle Druckplatte mit Überschuss erlauben</label>'+rules+'<p class="hint">Nur lokal in diesem Browser.</p><button class="secondary small" id="tm-reset" type="button">Testdaten zurücksetzen</button></div>'+
 ((unplanned||data.reviews.length)?'<details class="tm-panel tm-simple-more"><summary>Offene Zuordnungen ('+data.groups.filter(g=>(plan.left.get(g.key)||0)>0).length+' Teilegruppen)</summary><div class="tm-need-grid">'+needs+'</div>'+data.reviews.map(r=>'<div class="tm-review-line"><span>'+esc(shortTitle(r.title))+': '+esc(r.message)+'</span><button type="button" class="tm-review-button" data-tm-order="'+esc(r.orderId)+'">Prüfen</button></div>').join('')+'</details>':'');

 const scroll=$t('tm-order-strip')?.scrollLeft||0;
 updateHTML($t('tm-content'),html);
 if($t('tm-order-strip'))$t('tm-order-strip').scrollLeft=scroll;

}
async function refresh(full=true){
 if(refreshing||document.hidden||workspace!=='test-management')return;refreshing=true;
 const endpoints=full||!tools||errors['print-tools']?['status','printers','print-tools']:['status','printers'];
 const btn=$t('tm-refresh');btn.disabled=true;
 try{
  for(const key of endpoints){
   if(workspace!=='test-management'||document.hidden)break;
   try{
   const x=await api(key);
   if(key==='status'){if(!Array.isArray(x.orders)||!Array.isArray(x.products))throw Error('Bestelldaten unvollständig');snapshot=x;}
   if(key==='printers'){if(!Array.isArray(x.printers))throw Error('Druckerdaten unvollständig');live=x;}
   if(key==='print-tools'){if(!Array.isArray(x.files))throw Error('Masterdaten unvollständig');tools=x;}
   if(key==='power-monitor')power=x;
   delete errors[key];
  }catch(e){errors[key]=String(e.message||e);}
   render();
  }
 }finally{refreshing=false;btn.disabled=false;render();}
}
function enter(){
 if(!snapshot&&model&&Array.isArray(model.orders)&&Array.isArray(model.products)){snapshot=model;errors.status='Gespeicherte Ansicht · Datenabgleich läuft';}
 if(!live&&printerLive){live=printerLive;errors.printers='Druckerstatus wird aktualisiert';}
 if(!tools&&Array.isArray(printTools?.files)&&printTools.files.length){tools=printTools;errors['print-tools']='Masterdaten werden aktualisiert';}
 render();refresh(true);
}
function assign(printer,key,qty,allocations,title){if(active[printer])return;active[printer]={key,qty,allocations,title};save();render();}
$t('tm-refresh').addEventListener('click',()=>refresh(true));
function handleChange(e){
 const b=e.target;
 if(b.id==='tm-surplus')settings.surplus=b.checked;
 else if(b.id==='tm-sort'){orderSort=b.value;render();return;}
 else if(b.dataset.tmPref!==undefined)settings.preferred[b.dataset.tmPref]=b.value;
 else if(b.dataset.tmPart!==undefined)settings.parts[b.dataset.tmPart]=b.value;
 else if(b.dataset.tmDisable!==undefined)settings.disabled[b.dataset.tmDisable]=b.checked;
 else if(b.dataset.tmSlicer!==undefined)settings.slicer[b.dataset.tmSlicer]=b.value;
 else if(b.dataset.tmRunning!==undefined&&b.value){
  const g=lastDemand?.groups.find(x=>x.key===b.value);if(!g)return;
  const reserved=new Map();for(const a of Object.values(active))for(const x of a.allocations||[])reserved.set(x.id,(reserved.get(x.id)||0)+N(x.qty));
  const maximum=g.rows.reduce((n,r)=>n+Math.max(0,r.qty-(reserved.get(r.id)||0)),0);if(!maximum){b.value='';return;}
  const value=prompt('Wie viele Teile dieses laufenden Drucks sind für offene Bestellungen? (max. '+maximum+')',String(maximum));
  if(value===null){b.value='';return;}const qty=N(value);if(!qty||qty>maximum){flash('Ungültige Testmenge.',true);b.value='';return;}
  let left=qty;const allocations=[];for(const r of g.rows){const n=Math.min(left,Math.max(0,r.qty-(reserved.get(r.id)||0)));if(n){allocations.push({id:r.id,qty:n});left-=n;}}
  assign(b.dataset.tmRunning,g.key,qty,allocations,g.title+' '+g.color);return;
 }else return;
 save();if($t('tm-dialog').open){$t('tm-dialog').close();render();}else render();
}
$t('tm-content').addEventListener('change',handleChange);
$t('tm-dialog').addEventListener('change',handleChange);
function handleClick(e){
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.tmExpand!==undefined){const id=b.dataset.tmExpand;if(expandedOrders.has(id))expandedOrders.delete(id);else expandedOrders.add(id);render();const next=[...$t('tm-content').querySelectorAll('[data-tm-expand]')].find(x=>x.dataset.tmExpand===id);next?.focus({preventScroll:true});return;}
 if(b.dataset.tmSkipSale!==undefined){ignoredSales[b.dataset.tmSkipSale]=salesDay();save();render();return;}
 if(b.dataset.tmFilter){orderFilter=b.dataset.tmFilter;render();return;}
 if(b.dataset.tmScroll){$t('tm-order-strip')?.scrollBy({left:Number(b.dataset.tmScroll)*360,behavior:'smooth'});return;}
 if(b.dataset.tmReview!==undefined){inspectGroup(b.dataset.tmReview);return;}
 if(b.dataset.tmOrder!==undefined){inspectOrder(b.dataset.tmOrder);return;}
 if(b.id==='tm-rules-open'||b.id==='tm-top-rules'){const content=$t('tm-rules-content');if(content)modal('Planungsregeln',content.innerHTML);return;}
 if(b.dataset.tmModels!==undefined){$t('tm-dialog').close();showWorkspace('catalog');return;}
 if(b.dataset.tmHave!==undefined){
  const g=lastDemand?.groups.find(x=>x.key===b.dataset.tmHave);if(!g||!g.qty)return;
  if(Object.values(active).some(a=>a.key===g.key)){flash('Zuerst laufende Testzuordnung abschließen.',true);return;}
  if(!confirm(g.qty+' Teile sind tatsächlich vorhanden? Nur Testbedarf wird reduziert.'))return;
  for(const r of g.rows)done[r.id]={qty:N(done[r.id]?.qty)+r.qty};
  save();$t('tm-dialog').close();render();return;
 }
 if(b.id==='tm-reset'){if(!confirm('Nur die lokalen Testregeln und Testbuchungen zurücksetzen?'))return;settings={preferred:{},parts:{},disabled:{},surplus:false,slicer:{}};done={};active={};ignoredSales={};save();if($t('tm-dialog').open)$t('tm-dialog').close();render();return;}
 const start=b.dataset.tmStart;if(start){const row=lastPlan?.rows.find(x=>x.printer.id===start);if(!row?.job||row.job.forecast||active[start]||!['idle','finished'].includes(row.printer.state))return;const j=row.job;assign(start,j.key,j.cover,j.allocations,j.title+' '+j.color);return;}
 const finish=b.dataset.tmFinish;if(finish&&active[finish]){const p=live?.printers?.find(x=>x.id===finish);if(errors.printers||!p||!['idle','finished'].includes(p.state)){flash('Drucker muss bereit oder fertig sein.',true);return;}if(!confirm('Sind die zugeordneten Teile vollständig und fehlerfrei? Nur Teststatus wird geändert.'))return;for(const x of active[finish].allocations||[])done[x.id]={qty:N(done[x.id]?.qty)+N(x.qty)};delete active[finish];save();render();return;}
 const cancel=b.dataset.tmCancel;if(cancel){delete active[cancel];save();render();}
}
$t('tm-content').addEventListener('click',handleClick);
$t('tm-dialog').addEventListener('click',handleClick);
$t('tm-top-rules').addEventListener('click',handleClick);
$t('tm-dialog-close').addEventListener('click',()=>$t('tm-dialog').close());
$t('tm-dialog').addEventListener('close',render);
$t('tm-search').addEventListener('input',e=>{search=e.target.value;render();});
window.ppTestManagement={enter,render};
setInterval(()=>{if(workspace==='test-management'&&!document.hidden)refresh(false);},20000);
})();
