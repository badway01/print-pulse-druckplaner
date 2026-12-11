'use strict';
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let model=null,filter='all',busy=false,polling=false,sortTimer=null,quantityContext=null;
let order=[];
let workspace='test-management',filamentView='colors',filamentData=null,filamentBusy=false,filamentLoading=false;
let filamentSort='default';
let filamentCategory='all';
try{const c=localStorage.getItem('pp-filament-category');if(['all','catalog','internal'].includes(c))filamentCategory=c;}catch{}
const isProductionFilament=f=>/^I-\d+$/.test(f.internal_code||'');
try{const saved=localStorage.getItem('pp-filament-sort');if(['default','stock-desc','stock-asc','internal-code','manufacturer-code','hex-code'].includes(saved))filamentSort=saved;}catch{}
let printTools={profiles:[],files:[],component_links:[],order_master_defaults:[],filaments_library:[]}, masterContext=null,masterSources=[],masterColorEditFileId=null,masterBusy=false,masterUploadPending=null;
let printerLive=null,printerLoading=false,printerEntities=[],printerConfigId=null,printerConfigBusy=false;
let etsyAlertExpanded=false,etsyAlertFocused=null,etsyAlertPreviousSeverity='none';

/* Theme choice is local to this browser; Auto follows HA sun.sun, then OS theme. */
const THEME_KEY='pp-theme-mode';
let themeMode='auto',themeRequest=0,historyLoaded=false;
const systemDark=window.matchMedia('(prefers-color-scheme: dark)');
function systemTheme(){return systemDark.matches?'dark':'light';}
function resolvedTheme(value){document.documentElement.dataset.theme=value;}
function showThemeMode(){
 for(const b of document.querySelectorAll('[data-farm-theme]'))b.setAttribute('aria-pressed',String(b.dataset.farmTheme===themeMode));
 for(const button of document.querySelectorAll('[data-theme-mode]')){
  const pressed=button.dataset.themeMode===themeMode;
  button.setAttribute('aria-pressed',String(pressed));
 }
}
async function updateAutomaticTheme(){
 if(themeMode!=='auto')return;
 const request=++themeRequest;
 resolvedTheme(systemTheme());
 try{
  const data=await api('theme');
  if(themeMode!=='auto'||request!==themeRequest)return;
  resolvedTheme(data.theme==='dark'||data.theme==='light'?data.theme:systemTheme());
 }catch{
  if(themeMode==='auto'&&request===themeRequest)resolvedTheme(systemTheme());
 }
}
function selectThemeMode(mode){
 if(!['light','dark','auto'].includes(mode))return;
 themeMode=mode;
 try{localStorage.setItem(THEME_KEY,mode);}catch{}
 showThemeMode();
 if(mode==='auto')updateAutomaticTheme();
 else{themeRequest++;resolvedTheme(mode);}
}
function initTheme(){
 try{const saved=localStorage.getItem(THEME_KEY);if(['light','dark','auto'].includes(saved))themeMode=saved;}catch{}
 showThemeMode();
 if(themeMode==='auto')updateAutomaticTheme();
 else resolvedTheme(themeMode);
 for(const button of document.querySelectorAll('[data-theme-mode]')){
  button.addEventListener('click',()=>selectThemeMode(button.dataset.themeMode));
 }
 const onSystemChange=()=>{if(themeMode==='auto')updateAutomaticTheme();};
 if(systemDark.addEventListener)systemDark.addEventListener('change',onSystemChange);
 else if(systemDark.addListener)systemDark.addListener(onSystemChange);
 setInterval(()=>{if(themeMode==='auto'&&!document.hidden)updateAutomaticTheme();},60000);
}
async function loadVersionHistory(){
 if(historyLoaded)return;
 try{
  const result=await api('versions');
  $('app-version').textContent='v'+String(result.version||'0.11.43');
  const entries=Array.isArray(result.releases)?result.releases:[];
  if(!entries.length){$('release-history-content').textContent='Noch keine Versionshistorie vorhanden.';historyLoaded=true;return;}
  $('release-history-content').innerHTML=entries.map(entry=>
   '<section class="release-entry"><h4>v'+esc(entry.version)+' · '+esc(entry.title)+'</h4><ul>'+
   (Array.isArray(entry.changes)?entry.changes:[]).map(note=>'<li>'+esc(note)+'</li>').join('')+
   '</ul></section>').join('');
  historyLoaded=true;
 }catch(err){$('release-history-content').textContent='Versionshistorie momentan nicht erreichbar: '+err.message;}
}
$('release-history').addEventListener('toggle',()=>{if($('release-history').open)loadVersionHistory();});
initTheme();

const expanded=new Set();
const stockExpanded=new Set();
const selectedVariants=new Map();
// Patch existing nodes so polling never recreates unchanged cards or images.
function nodeKey(node){
 if(node.nodeType!==1)return null;
 for(const name of ['data-product','data-order-card','data-variant','data-notice-key','data-expand','data-mode','data-filament-line']){
  if(node.hasAttribute(name))return node.tagName+':'+name+':'+node.getAttribute(name);
 }
 if(node.hasAttribute('data-action'))return 'action:'+node.dataset.action+':'+node.dataset.id+':'+(node.dataset.delta||'');
 if(node.hasAttribute('data-picker'))return 'picker:'+node.dataset.picker+':'+(node.dataset.dimension||'item');
 return node.tagName+':'+(node.getAttribute('class')||'');
}
function patchNode(current,next){
 if(current.nodeType===3||current.nodeType===8){
  if(current.nodeValue!==next.nodeValue)current.nodeValue=next.nodeValue;
  return;
 }
 for(const attr of [...current.attributes])if(!next.hasAttribute(attr.name))current.removeAttribute(attr.name);
 for(const attr of next.attributes)if(current.getAttribute(attr.name)!==attr.value)current.setAttribute(attr.name,attr.value);
 if(current.tagName==='INPUT'&&current.type==='checkbox')current.checked=next.checked;
 patchChildren(current,next);
 if(current.tagName==='SELECT'&&current.value!==next.value)current.value=next.value;
}
function patchChildren(current,next){
 // Large Etsy variant lists used to scan every sibling for every child.
 // Keep ordered buckets by node identity: O(n) matching even with 784 variants.
 const siblings=new Map();
 const keyFor=node=>node.nodeType+':'+node.nodeName+':'+nodeKey(node);
 for(const node of current.childNodes){
  const key=keyFor(node);
  if(!siblings.has(key))siblings.set(key,[]);
  siblings.get(key).push(node);
 }
 let cursor=current.firstChild;
 for(const wanted of next.childNodes){
  const key=keyFor(wanted);
  const bucket=siblings.get(key);
  const found=bucket?.length?bucket.shift():null;
  if(found){
   if(found!==cursor)current.insertBefore(found,cursor);
   patchNode(found,wanted);
   cursor=found.nextSibling;
  }else{
   current.insertBefore(wanted.cloneNode(true),cursor);
  }
 }
 for(const bucket of siblings.values())for(const unused of bucket)unused.remove();
}
// Keeping a markup fingerprint per container avoids rebuilding all 76 product
// cards on every poll when neither Etsy nor local stock actually changed.
// Explicit user actions still call render(), which updates changed markup.
const markupCache=new WeakMap();
function updateHTML(element,html){
 if(markupCache.get(element)===html)return;
 const template=document.createElement('template');template.innerHTML=html;
 patchChildren(element,template.content);
 markupCache.set(element,html);
}

function variantPicker(p,controlsOnly=false){
 let item=p.items.find(i=>i.id===selectedVariants.get(p.id))||p.items[0];
 selectedVariants.set(p.id,item.id);
 const parts=p.items.map(i=>i.label.split(' · '));
 const dimensions=parts[0].map(part=>part.includes(': ')?part.slice(0,part.indexOf(': ')):null);
 const structured=dimensions.every(Boolean)&&parts.every(row=>row.length===dimensions.length&&row.every((part,n)=>part.startsWith(dimensions[n]+': ')));
 let controls='';
 if(structured){
  const current=item.label.split(' · ');
  controls=dimensions.map((name,n)=>{
   const candidates=parts.filter(row=>row.slice(0,n).every((part,k)=>part===current[k]));
   const values=[...new Set(candidates.map(row=>row[n]))];
   return `<label>${esc(name)}<select data-dimension="${n}" data-picker="${esc(p.id)}" aria-label="${esc(name)}">${values.map(value=>`<option value="${esc(value)}" ${value===current[n]?'selected':''}>${esc(value.slice(name.length+2))}</option>`).join('')}</select></label>`;
  }).join('');
 }else{
  controls=`<label>Variante auswählen<select data-picker="${esc(p.id)}" data-item-picker aria-label="Variante auswählen">${p.items.map(i=>`<option value="${esc(i.id)}" ${i.id===item.id?'selected':''}>${esc(i.label)}</option>`).join('')}</select></label>`;
 }
 return `<div class="variant-picker">${controls}<small>${controlsOnly?'Wähle die Variante für diesen Druck.':'Bestand gilt für die ausgewählte Kombination.'}</small></div>${controlsOnly?'':variant(p,item)}`;
}

let openNotices=new Set(),noticesInitialized=false;
function notices(messages,key){
 const unique=[...new Set(messages.filter(Boolean))];
 return unique.length?`<details class="notices" data-notice-key="${esc(key)}" ${openNotices.has(key)?'open':''}><summary>Hinweise (${unique.length})</summary>${unique.map(message=>`<p class="warning">${esc(message)}</p>`).join('')}</details>`:'';
}
function showAlert(messages){const html=notices(messages,'global');updateHTML($('alert'),html);$('alert').hidden=!html;}
// KPI cards navigate to actual existing work rather than being decorative.
$('summary').addEventListener('click',event=>{
 const jump=event.target.closest('[data-dashboard-jump]')?.dataset.dashboardJump;
 if(jump==='need'){
  showWorkspace('production');
  filter='need';
  order=model.products.map(p=>p.id);
  render();
  $('product-toolbar').scrollIntoView({behavior:'smooth',block:'start'});
 }else if(jump==='critical'){
  openOrdersWorkspace(true);
 }
});
$('dashboard-orders-open').addEventListener('click',()=>openOrdersWorkspace());
function openOrdersWorkspace(critical=false){
 showWorkspace('orders');
 if(critical){
  $('full-orders-search').value='';
  document.querySelector('[data-full-orders-filter="all"]').click();
  document.querySelector('[data-full-orders-sort="ship"]').click();
 }
 $('full-orders-shell').scrollIntoView({behavior:'smooth',block:'start'});
}
const stateNames={active:'Aktiv',sold_out:'Bei Etsy ausverkauft',inactive:'Inaktiv',draft:'Entwurf',expired:'Abgelaufen'};
function flash(message,error=false){$('toast').textContent=message;$('toast').classList.toggle('error',error);$('toast').hidden=false;clearTimeout(flash.timer);flash.timer=setTimeout(()=>$('toast').hidden=true,error?9000:3500);}
const ppReadRequests=new Map();
function api(path,body,signal){
 if(body!==undefined||signal)return ppApiRequest(path,body,signal);
 if(ppReadRequests.has(path))return ppReadRequests.get(path);
 const promise=ppApiRequest(path,body,signal).finally(()=>{if(ppReadRequests.get(path)===promise)ppReadRequests.delete(path);});
 ppReadRequests.set(path,promise);return promise;
}
async function ppApiRequest(path,body,signal){
 // Safari reports misleading "string did not match expected pattern" when an
 // ingress or upstream error returns HTML instead of the expected JSON.
 const response=await fetch('api/'+path,{
  method:body===undefined?'GET':'POST',
  headers:body===undefined?{}:{'Content-Type':'application/json'},
  body:body===undefined?undefined:JSON.stringify(body),
  credentials:'same-origin',signal
 });
 const raw=await response.text();
 let data;
 try{data=JSON.parse(raw);}
 catch{
  const html=/^\s*(?:<!doctype html|<html|<head|<body)/i.test(raw);
  if(html)throw Error('Home Assistant hat statt JSON eine Webseite zurückgegeben (HTTP '+response.status+'). Bitte die Druckplanung neu öffnen und den App-Status prüfen.');
  throw Error('Ungültige Serverantwort (HTTP '+response.status+'). Bitte den Druckplaner neu starten und die App-Protokolle prüfen.');
 }
 if(!response.ok)throw Error((data&&typeof data.error==='string'?data.error:'Serverfehler')+' (HTTP '+response.status+')');
 if(!data||typeof data!=='object')throw Error('Unvollständige Serverantwort von '+path+'.');
 return data;
}
function thumbnail(url){try{const u=new URL(url);return u.protocol==='https:'&&u.hostname.endsWith('.etsystatic.com')&&!u.username&&!u.password?u.href:'';}catch{return '';}}
let lastModelSignature='';
let modelEpoch=0;
function setModel(data,resort=false){
 // Data changes, not polling intervals, trigger full UI repaint.
 const signature=JSON.stringify(data);
 if(signature===lastModelSignature&&!resort)return;
 lastModelSignature=signature;
 modelEpoch++;
 model=data;
 window.ppTestManagement?.renderModels();
 if(resort||!order.length)order=data.products.map(p=>p.id);
 else{
  const freshIds=new Set(data.products.map(p=>p.id));
  order=[...order.filter(id=>freshIds.has(id)),
   ...data.products.filter(p=>!order.includes(p.id)).map(p=>p.id)];
 }
 render();
}
// Count the component production need for one listing, using the same rules
// as the complete dashboard. This lets a stock-only patch update its summary.
/* Count only components still required by the unfinished order units.
   Already completed customer products are not new stock and must not
   generate fresh replenishment recommendations. */
function orderComponentOutstanding(line,part){
 const units=Math.max(0,Number(line.remaining)||0);
 const all=Math.max(1,Number(line.quantity)||0);
 const perUnit=Math.max(0,Number(part.required)||0)/all;
 const remaining=units*perUnit;
 const recorded=(part.kind==='stock'
  ?Math.max(0,(Number(part.booked)||0)+(Number(part.finished)||0)-(Number(part.consumed)||0))
  :Math.max(0,(Number(part.finished)||0)-(Number(part.consumed)||0)))+
   Math.max(0,Number(part.printing)||0);
 return Math.max(0,Math.ceil(remaining-recorded));
}
function componentProductDue(p){
 if(!p.components_enabled)return 0;
 const waiting=new Map();
 let due=0;
 for(const order of model.orders||[]){
  for(const line of order.items||[]){
   if(String(line.listing_id)!==String(p.id)||!line.components_enabled)continue;
   for(const part of line.components||[]){
    if(part.error)continue;
    if(part.kind==='demand'){
     due+=orderComponentOutstanding(line,part);
    }else if(part.kind==='stock'){
     waiting.set(part.id,(waiting.get(part.id)||0)+
      orderComponentOutstanding(line,part));
    }
   }
  }
 }
 for(const part of p.components||[]){
  if(part.kind==='stock')due+=Math.max(0,(waiting.get(part.id)||0)-(Number(part.stock)||0));
 }
 return due;
}
// Stock-only mutations return confirmed part quantities instead of an expensive
// complete model snapshot. All unrelated product cards and form inputs stay put.
function applyComponentStockPatch(patch){
 const id=String(patch?.listing_id||'');
 const product=model?.products?.find(p=>String(p.id)===id);
 const rows=patch?.parts;
 if(!product||!Array.isArray(rows)||!rows.length){load();return;}
 const byId=new Map((product.components||[]).map(p=>[String(p.id),p]));
 if(rows.some(row=>!byId.has(String(row.id))||
     !Number.isSafeInteger(row.stock)||row.stock<0||
     !Number.isSafeInteger(row.printing_stock)||row.printing_stock<0)){
  load();return;
 }
 const before=componentProductDue(product);
 for(const row of rows){
  const part=byId.get(String(row.id));
  part.stock=row.stock;
  part.printing_stock=row.printing_stock;
  if(Number.isSafeInteger(row.updated))part.updated=row.updated;
 }
 // Open order details use an independent copy of component stock.
 for(const order of model.orders||[])for(const line of order.items||[]){
  if(String(line.listing_id)!==id)continue;
  for(const part of line.components||[]){
   const fresh=byId.get(String(part.id));
   if(fresh&&part.kind==='stock')part.stock=fresh.stock;
  }
 }
 const after=componentProductDue(product);
 const summary=$('summary').querySelector('[data-summary="need"] .dashboard-kpi-value');
 if(summary&&before!==after){
  const previous=Number.parseInt(summary.textContent,10);
  if(Number.isFinite(previous))summary.textContent=Math.max(0,previous+after-before)+' Stk.';
 }
 modelEpoch++; // An earlier background request must not overwrite this booking.
 lastModelSignature=JSON.stringify(model);
 if(typeof componentRerenderCard==='function')componentRerenderCard(id);
 else render();
 if(typeof renderPriorityUI==='function')renderPriorityUI();
 if($('order-details').open){
  const order=(model.orders||[]).find(o=>String(o.id)===$('order-details').dataset.orderId);
  if(order?.items?.some(line=>String(line.listing_id)===id))showOrder(order.id);
 }
}
function scheduleSort(){clearTimeout(sortTimer);sortTimer=setTimeout(()=>{if(busy||$('quantity').open||$('settings').open){scheduleSort();return;}order=model.products.map(p=>p.id);render();},5000);}
function variant(p,i){
 const unknown=i.on_hand===null;
 let recommendation=unknown?(p.made_to_order?'Fertigung nach Bestellung. Vorhandene fertige Stücke kannst du bei Bedarf eintragen.':'Einmal zählen – danach übernimmt deine Lagerübersicht.'):i.need?`${i.need} Stück nachdrucken${i.reserved?' · '+i.reserved+' für Bestellungen benötigt':''}`:i.in_print?'Laufende Drucke decken den Bedarf.':p.made_to_order?'Fertigung nach Bestellung.':'Vorrat ausreichend.';
 const coverage=i.coverage===null?'':` · frei für ca. ${i.coverage.toLocaleString('de-DE')} Tage`;
 return `<div class="variant" data-variant="${esc(i.id)}"><div class="variant-heading"><b>${esc(i.label)}</b>${!i.enabled?'<small>Variante inaktiv</small>':''}<span>Etsy: ${i.etsy_qty??'–'}</span></div>
 <div class="stock-label">Tatsächlicher Bestand</div><div class="stock-row"><button data-action="adjust" data-id="${esc(i.id)}" data-delta="-1" class="step" ${unknown||i.on_hand===0?'disabled':''} aria-label="Ein Stück weniger, ${esc(i.label)}">−</button><button data-action="set" data-id="${esc(i.id)}" class="stock-number" aria-label="Bestand direkt eingeben, ${esc(i.label)}">${unknown?(p.made_to_order?'Eintragen':'Zählen'):i.on_hand}</button><button data-action="adjust" data-id="${esc(i.id)}" data-delta="1" class="step" ${unknown?'disabled':''} aria-label="Ein Stück mehr, ${esc(i.label)}">+</button></div>
 <p class="availability">${unknown?(p.made_to_order?'Bestand optional – noch nicht erfasst':'Noch nicht erfasst'):`${i.reserved} bestellt · ${i.free} frei${coverage}`}</p>
 <div class="recommend ${i.level}"><span class="dot"></span>${esc(recommendation)}</div>
 <div class="print-row"><button class="secondary small" data-action="printing" data-id="${esc(i.id)}" ${unknown?'disabled':''}>+ Im Druck ${i.in_print?`(${i.in_print})`:''}</button>${i.in_print>(i.order_printing||0)?`<button class="primary print-finish-large" data-action="finish" data-id="${esc(i.id)}">✓ Fertig</button><button class="text-button small" data-action="cancel" data-id="${esc(i.id)}">Abbruch</button>`:''}<button class="text-button small minimum" data-action="minimum" data-id="${esc(i.id)}">Minimum ${i.minimum}</button></div>${i.order_printing?`<p class="hint">Davon ${i.order_printing} für Etsy-Aufträge · Fertigmelden in der Bestellung.</p>`:''}
 ${notices([i.notice],'variant-'+i.id)}</div>`;
}
function printOverview(p){
 const needed=p.items.filter(i=>i.on_hand!==null&&i.need>0).sort((a,b)=>b.need-a.need);
 const unknown=p.items.filter(i=>i.on_hand===null).length;
 const shortLabel=label=>label.includes(' · ')?label:(label.includes(': ')?label.slice(label.indexOf(': ')+2):label);
 return `<section class="print-overview" aria-label="Nachdruckübersicht"><b class="print-overview-title">${needed.length?'Nachdrucken':'Nachdruckbedarf'}</b>
 ${needed.length?`<div class="print-needs">${needed.map(i=>`<button class="print-need" data-show-variant="${esc(i.id)}" data-listing="${esc(p.id)}" title="${esc(i.label)}"><strong>${i.need} ×</strong><span>${esc(shortLabel(i.label))}</span></button>`).join('')}</div>`:`<p>${unknown?'Bestände noch erfassen.':'Bedarf gedeckt.'}</p>`}
 ${unknown&&needed.length?`<small>Zusätzlich ${unknown} Variante${unknown===1?'':'n'} noch nicht gezählt.</small>`:''}</section>`;
}
function shortVariant(label){return label.includes(' · ')?label:label.includes(': ')?label.slice(label.indexOf(': ')+2):label;}
function stockOverview(p){
 const items=[...p.items].sort((a,b)=>{
  const priority=i=>i.reserved>0?0:i.on_hand>0?1:i.on_hand===0?2:3;
  return priority(a)-priority(b)||String(a.label).localeCompare(String(b.label),'de');
 });
 const counted=p.items.filter(i=>i.on_hand!==null).length;
 const uncounted=p.items.length-counted;
 const stockStatus=p.made_to_order?(counted?counted+' Bestandseinträge · freiwillig':'Bestand optional'):counted+' gezählt'+(uncounted?' · '+uncounted+' noch zählen':'');
 return `<section class='stock-overview' id='stock-panel-${esc(p.id)}' aria-label='Alle Lagerbestände nach Variante'>
  <div class='stock-overview-title'><b>Alle ${p.items.length} Varianten</b><small>${stockStatus}</small></div>
  <div class='stock-variants'>${items.map(i=>`<button type='button' class='stock-variant' data-show-variant='${esc(i.id)}' data-listing='${esc(p.id)}' title='${esc(i.label)}'><strong>${i.on_hand===null?(p.made_to_order?'—':'Noch zählen'):i.on_hand+' ×'}</strong><span>${esc(shortVariant(i.label))}</span></button>`).join('')}</div>
  <small>${p.made_to_order?'Bei Bedarf Variante antippen und vorhandene Stückzahl eintragen.':'Variante antippen, um den Bestand zu bearbeiten.'}</small>
 </section>`;
}
/* Show physical stock only for variants in open orders, never Etsy quantity or print demand.
   A one-variant product shows its stock even if no order is open. */
function stockQuickView(p){
 const ordered=p.items.filter(i=>Number(i.reserved||0)>0).sort((a,b)=>b.reserved-a.reserved);
 const stocked=p.items.filter(i=>Number(i.on_hand)>0).sort((a,b)=>b.on_hand-a.on_hand);
 const relevant=p.made_to_order?stocked:ordered.length?ordered:p.items.length===1?p.items:[];
 const parts=relevant.slice(0,2).map(i=>`<span class='stock-quick-item' title='${esc(i.label)}'><span>${esc(shortVariant(i.label))}</span><strong>${i.on_hand===null?'Noch zählen':i.on_hand+' ×'}</strong></span>`).join('');
 const rest=relevant.length>2?`<span class='stock-quick-extra'>+ ${relevant.length-2} weitere</span>`:'';
 const fallback=`<span class='stock-quick-empty'>${p.made_to_order?'Bei Bedarf eintragen':'Keine offenen Bestellvarianten'}</span>`;
 const isOpen=stockExpanded.has(p.id);
 return `<button type='button' class='stock-quick-toggle' data-stock-toggle='${esc(p.id)}' aria-expanded='${isOpen}' aria-label='Lagerübersicht für ${esc(p.title)} ${isOpen?'schließen':'öffnen'}'>
  <span class='stock-quick-label'>${p.made_to_order?'Lager optional':ordered.length?'Lager für Aufträge':'Im Lager'}</span>
  <span class='stock-quick-items'>${parts||fallback}${rest}</span>
  <span class='stock-quick-arrow' aria-hidden='true'>${isOpen?'▴':'▾'}</span>
 </button>`;
}
// The bookmark has no independent traffic-light thresholds. Its colour is
// entirely derived from the very same product card status via CSS inheritance.
function productPrintBadge(p){
 const amount=p.components_enabled?componentProductDue(p):Number(p.need)||0;
 const qty=Number.isFinite(amount)?Math.max(0,Math.trunc(amount)):0;
 return qty?'<span class="product-need-postit" aria-label="'+qty+' Stück nachdrucken" title="'+qty+' Stück nachdrucken"><strong>'+qty+'</strong></span>':'';
}
function card(p){
 const image=thumbnail(p.image),open=expanded.has(p.id)||p.items.length===1;
 return `<article class="product ${p.level}" data-product="${esc(p.id)}">${productPrintBadge(p)}<div class="product-photo">${image?`<img src="${esc(image)}" alt="${esc(p.title)}" loading="lazy" referrerpolicy="no-referrer">`:'<div class="placeholder">P<span>+</span>P<small>Produktbild folgt</small></div>'}<span class="etsy-total">Etsy-Menge <b>${p.etsy_qty??'–'}</b></span><button type="button" class="photo-stock-toggle" data-stock-toggle="${esc(p.id)}" aria-expanded="${stockExpanded.has(p.id)}" aria-label="Lagerbestand für ${esc(p.title)} anzeigen">Im Lager <span aria-hidden="true">${stockExpanded.has(p.id)?"▴":"▾"}</span></button></div><div class="product-body">${stockQuickView(p)}${stockExpanded.has(p.id)?stockOverview(p):""}<h2 title="${esc(p.title)}">${esc(p.title)}</h2><div class="sales"><span><b>${p.sold7}</b> verkauft / 7 Tage</span><span><b>${p.sold30}</b> / 30 Tage</span>${p.state!=='active'?`<span>${esc(stateNames[p.state]||p.state)}</span>`:''}</div>
 ${notices([p.inventory_error,p.unmatched?`${p.unmatched} bestellte Stück noch keiner Variante zugeordnet. Bedarf zusätzlich in Etsy prüfen.`:'',p.review?`${p.review} Stück mit Erstattung oder unklarem Zahlungsstatus: in Etsy prüfen.`:''],'product-'+p.id)}
 ${p.items.length>1&&!p.made_to_order?printOverview(p):''}
 ${toolSummary(p)}
 ${productPrintActions(p)}
 ${p.items.length>1?`<button class="variant-toggle" data-expand="${esc(p.id)}" aria-expanded="${open}"><span>${open?'Varianten schließen':'Bestände bearbeiten'} · ${p.items.length} Varianten</span><b>${open?'−':'+'}</b></button>`:''}
 ${open?(p.items.length>1?variantPicker(p):variant(p,p.items[0])):''}
 <div class="card-bottom"><label class="order-mode"><input type="checkbox" data-mode="${esc(p.id)}" ${p.made_to_order?'checked':''}><span>Auf Bestellung</span></label><div class="badges">${p.made_to_order?'<span class="badge made">Nur auf Bestellung</span>':''}${p.bestseller?'<span class="badge best">Bestseller</span>':''}</div></div></div></article>`;
}


function productPrintActions(p){
 const running=p.items.filter(i=>i.in_print>0);
 const own=running.some(i=>i.in_print>(i.order_printing||0));
 const jobs=running.flatMap(i=>(i.order_jobs||[]).map(j=>({...j,label:i.label})));
 return `<div class="product-print-actions"><button class="primary print-start" data-product-print="${esc(p.id)}" data-print-action="printing" ${p.items.length?'':'disabled'}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6z"/><path d="M17 11h1"/></svg>In Druck</button>
 ${running.length?`<div class="running-print"><b>Im Druck</b><ul>${running.map(i=>`<li><strong>${i.in_print} ×</strong> ${esc(shortVariant(i.label))}${i.order_printing?` · ${i.order_printing} auftragsbezogen`:''}</li>`).join('')}</ul>
 ${own?`<div><button class="primary print-finish-large" data-product-print="${esc(p.id)}" data-print-action="finish">✓ Fertig (frei)</button><button class="text-button" data-product-print="${esc(p.id)}" data-print-action="cancel">Abbruch (frei)</button></div>`:''}
 ${jobs.map(j=>`<div class="order-job"><small>Auftrag #${esc(j.receipt_id)} · ${j.printing} × ${esc(j.label)}${j.status==='shipped'?' · bereits versendet':''}</small><div><button class="primary print-finish-large" data-order-job="${esc(j.transaction_id)}" data-job-action="finish">✓ Fertig</button><button class="text-button" data-order-job="${esc(j.transaction_id)}" data-job-action="cancel">Abbruch</button></div></div>`).join('')}</div>`:''}</div>`;
}
function printCandidates(p,action){return p.items.filter(i=>action==='printing'?i.enabled:i.in_print>(i.order_printing||0));}
function productPrintDialog(id,action){
 const original=model.products.find(p=>p.id===id);if(!original)return;
 const items=printCandidates(original,action);
 if(!items.length){flash('Keine passende Variante vorhanden.',true);return;}
 const p={...original,items};
 const i=items.find(i=>i.id===selectedVariants.get(id))||items.find(i=>i.on_hand!==null&&i.need>0)||items[0];
 selectedVariants.set(id,i.id);
 quantityDialog(i.id,action);
 quantityContext.productId=id;
 renderPrintPicker(p);
}
function renderPrintPicker(p){
 $('quantity-variants').hidden=p.items.length<2;
 updateHTML($('quantity-variants'),p.items.length>1?variantPicker(p,true):'');
}
function chooseVariant(p,picker){
 if(picker.hasAttribute('data-item-picker'))selectedVariants.set(p.id,picker.value);
 else{
  const n=Number(picker.dataset.dimension);
  const old=p.items.find(i=>i.id===selectedVariants.get(p.id))||p.items[0];
  const parts=old.label.split(' · ');
  const matches=p.items.filter(i=>{const row=i.label.split(' · ');return row[n]===picker.value&&row.slice(0,n).every((part,k)=>part===parts[k]);});
  const next=matches.find(i=>i.label.split(' · ').slice(n+1).every((part,k)=>part===parts[n+1+k]))||matches[0];
  if(next)selectedVariants.set(p.id,next.id);
 }
}

const berlinParts=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'});
function berlinDay(value){
 const fields=Object.fromEntries(berlinParts.formatToParts(new Date(value)).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));
 return Date.UTC(fields.year,fields.month-1,fields.day)/86400000;
}
function calendarDaysUntil(timestamp){return timestamp?berlinDay(timestamp*1000)-berlinDay(Date.now()):null;}
function shortDate(timestamp){return timestamp?new Date(timestamp*1000).toLocaleDateString('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric'}):'Nicht angegeben';}
function shipInfo(o){
 const days=calendarDaysUntil(o.ship_by);
 // Abholbereit is not an unfinished production task.
 if(o.source==='local'&&o.status==='ready'){
  const date=o.fulfillment==='shipping'?'Versandbereit · Geplant für '+shortDate(o.ship_by):
   'Abholbereit · Abholung geplant am '+shortDate(o.ship_by);
  return {date,countdown:days!==null&&days<0?'Übergabe noch offen':'',
   level:'ready'};
 }
 if(days===null)return {date:'Versandfrist unbekannt',countdown:'',level:'unknown'};
 const date=(o.source==='local'?(o.fulfillment==='pickup'?'Abholung bis ':'Fertig bis '):'Versand bis ')+shortDate(o.ship_by);
 const countdown=days<0?`${Math.abs(days)} ${Math.abs(days)===1?'Tag':'Tage'} überfällig`:days===0?(o.source==='local'?'Heute fertigstellen':'Heute versenden'):`Noch ${days} ${days===1?'Tag':'Tage'}`;
 return {date,countdown,level:days<=2?'red':days===3?'yellow':'green'};
}
function shippingMarkup(shipping){
 return `<span class="order-ship-date">${esc(shipping.date)}</span>${shipping.countdown?`<strong class="order-countdown ${shipping.level}">${esc(shipping.countdown)}</strong>`:''}`;
}
/* The green completion check is earned only by confirmed finishes on every
   order line. Printing starts, free inventory and unmatched positions do not count. */
function orderPrintProgress(o){
 const lines=Array.isArray(o?.items)?o.items:[];
 const qty=line=>Math.max(0,Number(line.quantity)||0);
 const total=lines.reduce((sum,line)=>sum+qty(line),0);
 const finished=lines.reduce((sum,line)=>sum+Math.min(qty(line),
  Math.max(0,Number(line.finished)||0)+Math.max(0,Number(line.allocated)||0)),0);
 const complete=total>0&&lines.every(line=>Boolean(line.item_id)&&qty(line)>0&&
  (Number(line.finished||0)+Number(line.allocated||0))>=qty(line)&&
  Number(line.printing||0)===0&&Number(line.remaining||0)===0);
 return {total,finished,complete};
}
function orderPrintMarker(progress,compact=false){
 // Compact paper tab on cards, expanded confirmation remains in order details.
 if(progress.complete)return `<div class="order-print-complete" role="status" aria-label="Alle Positionen fertig" ><span class="order-print-check" aria-hidden="true">✓</span><strong>${compact?'FERTIG':'DRUCK FERTIG'}</strong></div>`;
 if(progress.finished>0)return `<div class="order-print-partial" role="status"><span aria-hidden="true">◔</span><strong>${compact?`${progress.finished}/${progress.total} fertig`:`${progress.finished} von ${progress.total} Stück fertig`}</strong></div>`;
 return '';
}
function stockForOrder(line){
 if(!line?.item_id)return 0;
 const item=findItem(line.item_id)?.i;
 return Number.isSafeInteger(item?.allocatable)?Math.max(0,item.allocatable):0;
}
// One prominent next step per order position. A multi-position order keeps
// its variant selection in Details; neither Etsy nor the printer is changed.
function orderNextAction(line){
 if(!line?.item_id)return null;
 const printing=Math.max(0,Number(line.printing)||0);
 const remaining=Math.max(0,Number(line.remaining)||0);
 if(printing>0)return {action:'finish',qty:printing,label:`✓ ${printing} × Fertig`};
 if(!remaining)return null;
 const inStock=Math.min(remaining,stockForOrder(line));
 return inStock>0
  ?{action:'allocate',qty:inStock,label:`${inStock} × Aus Lager`}
  :{action:'printing',qty:remaining,label:`${remaining} × Drucken`};
}
function orderQuickButton(line,compact=false){
 const next=orderNextAction(line);
 if(!next)return '';
 const label=compact?(next.action==='finish'?'✓ Fertig':next.action==='allocate'?'Aus Lager':'Drucken'):next.label;
 return `<button type="button" class="primary order-print ${compact?'order-card-work-button ':''}${next.action==='allocate'?'order-allocate':''}" data-order-quick="${esc(line.transaction_id)}" data-quick-action="${esc(next.action)}" data-quick-qty="${next.qty}" aria-label="${esc(next.label+' für '+line.title)}">${esc(label)}</button>`;
}
/* Every ordered position has its own manual workshop state. A click marks
   work in the planner; it never starts/stops a physical printer. */
function orderCardWorkLine(line,controlsOnly=false){
 const qty=Math.max(0,Number(line.quantity)||0);
 const printing=Math.max(0,Number(line.printing)||0);
 const remaining=Math.max(0,Number(line.remaining)||0);
 const finished=Math.min(qty,Math.max(0,Number(line.finished)||0)+
  Math.max(0,Number(line.allocated)||0)+Math.max(0,Number(line.assembled)||0));
 const complete=qty>0&&finished>=qty&&printing===0&&remaining===0;
 const isComponent=Boolean(line.components_enabled&&
  typeof componentLegacyJob==='function'&&!componentLegacyJob(line));
 let state='pending',label='Offen',button='';
 if(complete){
  state='ready';label='Fertig';
 }else if(line.local_custom){
  if(printing>0){
   state='printing';label=finished?`${finished}/${qty} fertig · ${printing} ${line.custom_kind==='laser'?'beim Lasern':'im Druck'}`:`${printing}/${qty} ${line.custom_kind==='laser'?'beim Lasern':'im Druck'}`;
   button=`<button type="button" class="primary order-card-work-button" data-local-custom-action="${esc(line.transaction_id)}" data-local-type="finish" data-local-custom-kind="${esc(line.custom_kind||'')}" data-local-custom-quantity="${printing}" aria-label="${printing} Stück ${esc(line.title)} fertigmelden">✓ Fertig</button>`;
  }else if(remaining>0){
   button=`<button type="button" class="primary order-card-work-button" data-local-custom-action="${esc(line.transaction_id)}" data-local-type="start" data-local-custom-kind="${esc(line.custom_kind||'')}" data-local-custom-quantity="${remaining}" aria-label="${remaining} Stück ${esc(line.title)} bearbeiten">${line.custom_kind==='laser'?'Lasern':'Drucken'}</button>`;
  }
 }else if(isComponent){
  const ready=typeof componentReadyUnits==='function'?componentReadyUnits(line):0;
  if(ready>0){
   state='printing';label='Montieren';
   button=componentButton(line,null,'assemble',ready,'✓ Fertig').replace('class="primary"','class="primary order-card-work-button"');
  }else{
   const partPrinting=(line.components||[]).reduce((sum,part)=>sum+Math.max(0,Number(part.printing)||0),0);
   state=partPrinting?'printing':'component';
   label=partPrinting?'Bauteile im Druck':'Vorproduktion';
  }
 }else{
  const next=orderNextAction(line);
  if(printing>0){state='printing';label=finished?`${finished}/${qty} fertig · ${printing} im Druck`:`${printing}/${qty} im Druck`;}
  else if(!line.item_id){state='check';label='Prüfen';}
  else if(finished>0){state='partial';label=finished+'/'+qty+' fertig';}
  if(next)button=orderQuickButton(line,true);
 }
 const variation=[line.variant,line.color?'Farbe: '+line.color:''].filter(Boolean).join(' · ');
 return `<div class="order-card-work-line">
${controlsOnly?'':`  <div class="order-card-work-name" title="${esc(line.title+(variation?' · '+variation:''))}">
   <strong>${qty} × ${esc(orderShortProductTitle(line.title))}</strong>
   ${variation?`<small>${esc(variation)}</small>`:''}
  </div>`}
  <div class="order-card-work-controls">
   <span class="order-card-work-status ${state}">${esc(label)}</span>${button}
  </div>
 </div>`;
}
function orderBulkButton(o){
 const complete=orderPrintProgress(o).complete;
 if(o.bulk_completed&&complete)return '<button type="button" class="secondary small" data-bulk-order="'+esc(o.id)+'" data-bulk-action="reopen">↶ Wieder öffnen</button>';
 if(complete)return '';
 return '<button type="button" class="primary small" data-bulk-order="'+esc(o.id)+'" data-bulk-action="complete">✓ Bestellung fertig</button>';
}
async function handleOrderBulk(button){
 if(busy)return;
 const action=button.dataset.bulkAction,id=button.dataset.bulkOrder;
 if(action==='complete'&&!window.confirm('Sind wirklich alle Artikel dieser Bestellung fertig? Der Auftrag bleibt bis Versand oder Übergabe offen.'))return;
 if(action==='reopen'&&!window.confirm('Gemeinsame Fertigmeldung rückgängig machen?'))return;
 const order=(model?.orders||[]).find(o=>String(o.id)===id);
 if(!order)return;
 button.disabled=true;
 await mutate('order-bulk',{receipt_id:id,action,expected:Object.fromEntries(order.items.map(l=>[String(l.transaction_id),Number(l.quantity)]))});
 button.disabled=false;
}
function orderCard(o){
 const shipping=shipInfo(o);
 const printProgress=orderPrintProgress(o);
 const lines=o.items||[];
 const image=thumbnail(lines[0]?.image||'');
 const shown=lines.slice(0,3);
 return `<article class="order-card ${shipping.level}${printProgress.complete?' print-complete':''}" data-order-card="${esc(o.id)}">
  <div class="order-card-top"><b>#${esc(o.id)}</b><small>${esc(shortDate(o.created))}</small></div>
  ${orderPrintMarker(printProgress,true)}
  <div class="order-card-main">${image?`<img src="${esc(image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:''}
   <div><strong>${esc(o.customer)}</strong><small>${o.quantity} Stück · ${lines.length} Position${lines.length===1?'':'en'}</small></div></div>
  <div class="order-card-worklist" aria-label="Druckstatus je Position">
   ${shown.map(line=>orderCardWorkLine(line)).join('')}
   ${lines.length>shown.length?`<small class="order-card-work-more">+ ${lines.length-shown.length} weitere Positionen in Details</small>`:''}
  </div>
  <div class="order-card-foot"><span class="order-deadline ${shipping.level}">${shippingMarkup(shipping)}</span>
   <div class="order-card-actions">${orderBulkButton(o)}<button type="button" class="order-open order-open-only" data-order-open="${esc(o.id)}" aria-label="Bestellung ${esc(o.id)} öffnen">Details ›</button></div></div>
 </article>`;
}
function renderOrders(){
 const total=model?.etsy_sales_total;
 if($('etsy-sales-total'))$('etsy-sales-total').textContent=Number.isSafeInteger(total)?total.toLocaleString('de-DE'):'–';
 const time=new Date();
 const day=berlinDay(time.getTime());
 const hour=Number(new Intl.DateTimeFormat('de-DE',{hour:'numeric',hourCycle:'h23',timeZone:'Europe/Berlin'}).format(time));
 const greetings=['Hallo','Moin','Schön, dass du da bist','Hallo','Moin','Hallo','Moin'];
 const messages=['Ein neuer Tag, neue Möglichkeiten.','Alles im Blick für deine Produktion.','Bereit für die nächsten Aufträge.','Heute läuft die Druckfarm.','Deine Werkstatt wartet.','Zeit für neue Ideen.','Schritt für Schritt zum nächsten Auftrag.'];
 if($('dashboard-greeting'))$('dashboard-greeting').textContent=(day%2===0?(hour<10?'Guten Morgen':hour>=18?'Guten Abend':greetings[day%7]):greetings[day%7])+', Marco!';
 if($('dashboard-greeting-sub'))$('dashboard-greeting-sub').textContent=messages[day%7];
 for(const key of ['today','week','month']){
  const value=model?.order_counts?.[key];
  $('orders-'+key).textContent=Number.isSafeInteger(value)&&value>=0?String(value):'–';
 }
}
function renderOrderCards(orders){
 $('order-count').textContent=orders.length+' angezeigt';
 updateHTML($('orders'),orders.length?orders.map(orderCard).join(''):'<p class="orders-empty">Keine passenden offenen Bestellungen vorhanden.</p>');
 $('orders-prev').disabled=!orders.length;
 $('orders-next').disabled=!orders.length;
}
function orderLineActions(line){
 if(!line.item_id)return '<small>Variante nicht eindeutig zugeordnet. Etsy-Abgleich und Varianten prüfen.</small>';
 const main=orderNextAction(line);
 const remaining=Math.max(0,Number(line.remaining)||0);
 const allocatable=Math.min(remaining,stockForOrder(line));
 const stillToPrint=Math.max(0,remaining-allocatable);
 return `<small>${line.printing} im Druck · ${line.finished} gedruckt · ${line.allocated||0} aus Lager · ${line.remaining} noch offen</small>
 <div class="order-line-actions">
  ${orderQuickButton(line)}
  ${main?.action==='allocate'&&stillToPrint>0?`<button type="button" class="secondary" data-order-quick="${esc(line.transaction_id)}" data-quick-action="printing" data-quick-qty="${stillToPrint}">${stillToPrint} × Drucken</button>`:''}
  ${main?.action==='allocate'&&stillToPrint===0?`<button type="button" class="text-button" data-order-line="${esc(line.transaction_id)}" data-job-action="printing">Stattdessen drucken</button>`:''}
  ${main?.action==='finish'&&remaining>0?`<button type="button" class="secondary" data-order-line="${esc(line.transaction_id)}" data-job-action="printing">${remaining} weitere drucken</button>`:''}
  ${line.allocated>0?`<button type="button" class="secondary" data-order-line="${esc(line.transaction_id)}" data-job-action="release">Zurück ins Lager (${line.allocated})</button>`:''}
  ${line.printing>0?`<button type="button" class="text-button" data-order-line="${esc(line.transaction_id)}" data-job-action="cancel">Abbruch / Teilmenge</button>`:''}
 </div>`;
}

/* A workshop-first order view: variant values and next physical steps are
   visible before the administrative details and booking instructions. */
function orderVariantLabels(variant){
 const text=String(variant||'').trim();
 if(!text)return '';
 return '<div class="order-work-variants" aria-label="Bestellte Ausführung">'+
  text.split(/\s+[·|]\s+/).filter(Boolean).map(entry=>{
   const colon=entry.indexOf(':');
   if(colon<0)return '<span class="order-work-variant"><b>'+esc(entry.trim())+'</b></span>';
   return '<span class="order-work-variant"><small>'+esc(entry.slice(0,colon).trim())+':'+
    '</small> <b>'+esc(entry.slice(colon+1).trim())+'</b></span>';
  }).join('')+'</div>';
}
function orderProductionSummary(line){
 const remaining=Math.max(0,Number(line.remaining)||0);
 if(!line.item_id)return '<strong class="order-work-step needs-attention">Variante nicht eindeutig zugeordnet – bitte prüfen</strong>';
 if(!remaining){
  const printing=Math.max(0,Number(line.printing)||0);
  return printing?'<strong class="order-work-step in-print">'+printing+' × im Druck</strong>':
   '<strong class="order-work-step is-ready">Für diesen Auftrag fertig</strong>';
 }
 const components=Array.isArray(line.components)?line.components:[];
 const legacy=typeof componentLegacyJob==='function'&&componentLegacyJob(line);
 const steps=[];
 const add=(kind,message)=>steps.push('<strong class="order-work-step '+kind+'">'+esc(message)+'</strong>');
 if(line.components_enabled&&!legacy){
  if(!components.length)add('needs-attention','Bauteile noch nicht eingerichtet');
  for(const part of components){
   const required=Math.max(0,Number(part.required)||0);
   const name=String(part.name||'Bauteil')+(part.label?' · '+part.label:'');
   if(part.error){add('needs-attention',name+': Zuordnung prüfen');continue;}
   if(part.kind==='stock'){
    const missing=orderComponentOutstanding(line,part);
    const ready=Math.min(missing,Math.max(0,Number(part.stock)||0));
    if(ready)add('from-stock',ready+' × '+name+' aus Bauteillager');
    if(missing>ready)add('needs-attention',(missing-ready)+' × '+name+' im Vorrat fehlen');
   }else{
    const inPrint=Math.max(0,Number(part.printing)||0);
    const toPrint=orderComponentOutstanding(line,part);
    if(toPrint)add('to-print',toPrint+' × '+name+' DRUCKEN');
    if(inPrint)add('in-print',inPrint+' × '+name+' im Druck');
   }
  }
  if(!steps.length){
   const ready=typeof componentReadyUnits==='function'?componentReadyUnits(line):0;
   add(ready?'is-ready':'in-print',ready?ready+' × Produkt montieren':'Auf Bereitstellung der Bauteile warten');
  }
 }else{
  const stock=Math.min(remaining,stockForOrder(line));
  const printing=Math.max(0,Number(line.printing)||0);
  if(stock)add('from-stock',stock+' × fertigen Artikel aus Lager');
  if(remaining-stock)add('to-print',(remaining-stock)+' × Artikel DRUCKEN');
  if(printing)add('in-print',printing+' × im Druck');
 }
 return '<div class="order-work-steps" aria-label="Nächste Produktionsschritte">'+steps.join('')+'</div>';
}
function orderShortProductTitle(value){
 const main=String(value||'Artikel').split(/\s[–—|]\s/)[0].trim();
 return main.length>75?main.slice(0,72)+'…':main;
}

function showOrder(id){
 const o=(model.orders||[]).find(order=>order.id===id);
 if(!o)return;
 const shipping=shipInfo(o);
 const printProgress=orderPrintProgress(o);
 $('order-details').dataset.orderId=o.id;
 $('order-details-title').textContent=(o.source==='local'?'Lokale Bestellung ':'Etsy-Bestellung #')+o.id;
 updateHTML($('order-details-content'),`<div class="order-work-meta">
  <div><strong>${esc(o.customer)}</strong><small>Bestellt am ${esc(shortDate(o.created))}</small></div>
  <div class="order-deadline ${shipping.level}">${shippingMarkup(shipping)}</div>
 </div>
 ${orderPrintMarker(printProgress)}
 <section class="order-worklist" aria-label="Produktionsübersicht">
  <div class="order-worklist-heading"><span>AUF EINEN BLICK</span><h3>Für diesen Auftrag</h3></div>
  ${(o.items||[]).map(line=>{
   const image=thumbnail(line.image||'');
   return `<article class="order-work-item">
    <div class="order-work-product">
     ${image?`<img src="${esc(image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:''}
     <div><small>BESTELLT · ${Math.max(0,Number(line.quantity)||0)} STÜCK</small>
      <h4 title="${esc(line.title)}">${esc(orderShortProductTitle(line.title))}</h4></div>
    </div>
    ${orderVariantLabels(line.variant)}
    ${orderProductionSummary(line)}
    <div class="order-work-booking">${orderLineActions(line)}</div>
   </article>`;
  }).join('')}
 </section>
 <details class="order-work-help"><summary>Hinweise zur Lagerbuchung</summary><p class="hint">„Aus Lager“ bucht sofort auf diesen Auftrag; fertige Auftragsdrucke bleiben für ihren Auftrag reserviert. „Drucken“ erfasst nur den Druckstart. Beim Etsy-Versand erfolgt keine doppelte Lagerabbuchung.</p></details>`);
 if(!$('order-details').open)$('order-details').showModal();
}
let lastShippingDay=berlinDay(Date.now());
function refreshShippingDay(){
 const current=berlinDay(Date.now());
 if(current===lastShippingDay)return;
 lastShippingDay=current;
 if(!model)return;
 renderOrders();
 if($('order-details').open&&$('order-details').dataset.orderId)showOrder($('order-details').dataset.orderId);
}
function findOrderJob(tid){
 for(const o of model.orders||[]){
  const line=o.items.find(i=>i.transaction_id===tid);
  if(line&&line.item_id)return {line,receiptId:o.id,itemId:line.item_id,status:'open'};
 }
 for(const p of model.products)for(const item of p.items){
  const job=(item.order_jobs||[]).find(j=>j.transaction_id===tid);
  if(job)return {line:{printing:job.printing,remaining:0,quantity:job.printing},receiptId:job.receipt_id,itemId:item.id,status:job.status};
 }
 return null;
}
function setInitialStockRequired(required){
 const wrap=$('quantity-initial-choice'),label=$('quantity-initial-stock-label');
 const field=$('quantity-initial-stock');
 wrap.hidden=!required;
 const checked=document.querySelector('input[name="initial-stock-choice"][value="none"]');
 if(checked)checked.checked=true;
 label.hidden=true;
 field.required=false;
 field.value='';
}
function updateInitialStockChoice(){
 const some=document.querySelector('input[name="initial-stock-choice"]:checked')?.value==='some';
 const label=$('quantity-initial-stock-label'),field=$('quantity-initial-stock');
 label.hidden=!some;field.required=some;
 if(!some)field.value='';
}
$('quantity-initial-choice').addEventListener('change',event=>{
 if(event.target.name!=='initial-stock-choice')return;
 updateInitialStockChoice();
 if(event.target.value==='some')$('quantity-initial-stock').focus();
});

function orderPrintDialog(tid,action){
 if(busy)return;
 const job=findOrderJob(tid);
 if(!job){flash('Bestellposition nicht zugeordnet. Bitte Etsy-Abgleich prüfen.',true);return;}
 const found=findItem(job.itemId);
 if(!found){flash('Variante nicht verfügbar.',true);return;}
 const stockAvailable=stockForOrder({item_id:job.itemId});
 const count=action==='allocate'?Math.min(job.line.remaining,stockAvailable):
  action==='release'?(job.line.allocated||0):
  action==='printing'?job.line.remaining:job.line.printing;
 if(!count){flash('Für diese Aktion sind keine Stücke verfügbar.',true);return;}
 if($('order-details').open)$('order-details').close();
 quantityDialog(found.i.id,action);
 const ctx=quantityContext;
 ctx.orderPrint=true;
 ctx.transactionId=tid;
 ctx.receiptId=job.receiptId;
 $('quantity-variants').hidden=true;
 $('quantity-title').textContent=action==='allocate'?'Fertige Stücke aus Lager zuordnen':
  action==='release'?'Zuordnung rückgängig machen':
  action==='printing'?'Auftrag in Druck nehmen':action==='finish'?'Auftragsdruck fertigmelden':'Auftragsdruck abbrechen';
 $('quantity-label').textContent='#'+job.receiptId+' · '+found.p.title+' · '+found.i.label;
 const field=$('quantity-value');
 field.min=1;field.max=count;
 field.value=count>1?1:count; // Start and finish partial quantities safely by default.
 const needsInitialStock=action==='finish'&&found.i.on_hand===null&&job.status!=='shipped';
 setInitialStockRequired(needsInitialStock);
 $('quantity-confirm').disabled=false;
 $('quantity-help').textContent=action==='allocate'?
  stockAvailable+' fertig auf Lager · Buche die gewählte Menge auf Etsy-Auftrag #'+job.receiptId+'. Sie wird sofort aus dem Lager genommen und nicht erneut beim Versand abgezogen.':
  action==='release'?'Diese Menge wird von der Bestellung gelöst und sofort in den verfügbaren Lagerbestand zurückgebucht.':
  action==='printing'?
  'Der Druck wird genau diesem Auftrag zugeordnet und reduziert die offene Nachdruckempfehlung. Dein Lagerbestand bleibt bis „Fertig“ unverändert.':
  action==='finish'?(needsInitialStock?'Wähle, ob du vorher schon fertige Exemplare hattest. Die gerade gedruckten Stücke kommen zusätzlich dazu.':job.status==='shipped'?'Bereits versendet: Fertigmelden erhöht den Lagerbestand nicht erneut.':'Erfolgreich gedruckte Stücke werden ins Lager gebucht. Etsy zieht sie beim Versand einmalig ab.'):'Fehldruck oder Abbruch: Die Menge wird aus „Im Druck“ entfernt.';
 (needsInitialStock?$('quantity-initial-choice').querySelector('input[type="radio"]'):field).focus();if(!needsInitialStock)field.select();
}



function renderEtsyStockBanner(){
 const alerts=Array.isArray(model?.etsy_stock_alerts)?model.etsy_stock_alerts:[];
 const wrapper=$('etsy-stock-banner');
 if(workspace!=='production'||(!alerts.length&&!model?.authorized)){
  wrapper.hidden=true;
  etsyAlertPreviousSeverity='none';
  return;
 }
 const empty=alerts.filter(item=>item.severity==='empty').length;
 const low=alerts.length-empty;
 const availabilityAt=Number(model?.last_availability_sync||model?.last_catalog_sync||0);
 const stale=!availabilityAt||Date.now()/1000-availabilityAt>3600;
 if(!alerts.length&&!stale){
  wrapper.hidden=true;
  etsyAlertPreviousSeverity='none';
  return;
 }
 const severity=empty?'empty':alerts.length?'low':'none';
 // Low stock stays compact on first load. A zero/sold-out listing opens
 // the details immediately; returning to low stock collapses them again.
 // Manual toggling is respected until the alert severity changes.
 if(severity!==etsyAlertPreviousSeverity)etsyAlertExpanded=severity==='empty';
 etsyAlertPreviousSeverity=severity;
 const quantities=alerts.map(item=>{
  const variants=(item.variants||[]).filter(v=>Number.isInteger(v.etsy_qty)&&v.etsy_qty>=0);
  if(variants.length)return Math.min(...variants.map(v=>v.etsy_qty));
  return Number.isInteger(item.etsy_qty)&&item.etsy_qty>=0?item.etsy_qty:null;
 }).filter(qty=>qty!==null);
 const minimum=quantities.length?Math.min(...quantities):null;
 wrapper.hidden=false;
 wrapper.classList.toggle('etsy-alert-critical',empty>0);
 wrapper.classList.toggle('etsy-alert-stale',stale);
 wrapper.classList.toggle('etsy-alert-expanded',!!alerts.length&&etsyAlertExpanded);
 $('etsy-alert-title').textContent=empty?
  'SOFORT HANDELN · '+empty+' Etsy-Artikel mit 0 Stück / ausverkauft':
  low?low+' Etsy-Artikel mit niedrigem Bestand':'Etsy-Bestandsprüfung überfällig';
 $('etsy-alert-subtitle').textContent=empty?
  (low?low+' weitere Artikel knapp · ':'')+'Betroffene Artikel direkt unten prüfen und bei Etsy nachfüllen':
  low?(minimum!==null?'Niedrigster Variantenbestand: '+minimum+' '+(minimum===1?'Stück':'Stück'):
   'Artikelbestand niedrig · Details prüfen'):
  'Keine verlässliche aktuelle Entwarnung möglich. Bitte Etsy-Abgleich prüfen.';
 $('etsy-alert-updated').textContent=availabilityAt?
  'Etsy-Stand: '+new Date(availabilityAt*1000).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'})+
  (stale?' · DATEN VERALTET':' · Shop-Status alle 15 Min.') :
  'Noch kein erfolgreicher Etsy-Bestandsabgleich';
 $('etsy-alert-toggle').textContent=!alerts.length?'Jetzt prüfen':etsyAlertExpanded?'Schließen':'Details';
 $('etsy-alert-toggle').setAttribute('aria-expanded',String(!!alerts.length&&etsyAlertExpanded));
 $('etsy-alert-list').hidden=!alerts.length||!etsyAlertExpanded;
 $('etsy-alert-foot').hidden=!alerts.length||!etsyAlertExpanded;
 if(!alerts.length||!etsyAlertExpanded)return;
 updateHTML($('etsy-alert-list'),alerts.map(item=>{
  const isEmpty=item.severity==='empty',amount=item.etsy_qty;
  const variants=item.variants||[];
  const zeroVariant=variants.some(v=>v.etsy_qty===0);
  const qty=zeroVariant&&Number.isInteger(amount)&&amount>0?
   'Variante auf 0 · Gesamt '+amount+' Stk. bei Etsy':
   Number.isInteger(amount)?amount+' Stk. bei Etsy':
   item.state==='sold_out'?'Bei Etsy ausverkauft':'Etsy-Gesamtmenge unbekannt';
  const reference=Number.isInteger(item.etsy_reference_qty)&&Number.isInteger(item.warning_at)?
   ' · Referenz '+item.etsy_reference_qty+' Stk. · Warnung bis '+item.warning_at+' Stk.':'';
  return '<article class="etsy-alert-item '+(isEmpty?'empty':'low')+'">'+
   '<div class="etsy-alert-item-text"><b title="'+esc(item.title)+'">'+esc(item.title)+'</b>'+
   '<span class="etsy-alert-qty">'+esc(qty)+(variants.length?'':esc(reference))+'</span>'+
   (item.state==='sold_out'?'<small>Dieses Listing ist bei Etsy als ausverkauft markiert.</small>':'')+
   (variants.length?'<div class="etsy-alert-variants">'+variants.map(v=>
    '<span><strong>'+esc(v.etsy_qty)+' Stk.</strong> '+esc(v.label)+
     ' <small>(von '+esc(v.etsy_reference_qty)+' · Warnung bis '+esc(v.warning_at)+')</small></span>').join('')+
    (item.more_variants?'<small>+ '+item.more_variants+' weitere betroffene Variante'+(item.more_variants===1?'':'n')+'</small>':'')+
    '</div>':'')+
   '</div><button type="button" class="secondary small" data-etsy-alert-to="'+esc(item.listing_id)+'" data-etsy-alert-variant="'+esc(variants[0]?.id||'')+'">'+(item.untracked?'Bei Etsy prüfen ↗':'Zur Produktkarte ↗')+'</button>'+
   '</article>';
 }).join(''));
}
function goToEtsyAlertListing(listingId,variantId){
 const product=model?.products.find(p=>p.id===listingId);
 if(!product){
  // Not every Etsy listing has been imported into the production catalog.
  if(/^[0-9]+$/.test(String(listingId)))window.open('https://www.etsy.com/listing/'+encodeURIComponent(listingId),'_blank','noopener,noreferrer');
  return;
 }
 showWorkspace('catalog');
 $('catalog-search').value='';
 renderCatalog();
 const catalogCard=[...document.querySelectorAll('[data-catalog-item]')].find(el=>el.dataset.catalogItem===listingId);
 if(catalogCard){
  const toggle=catalogCard.querySelector('[data-catalog-expand]');
  if(toggle&&toggle.getAttribute('aria-expanded')!=='true')toggle.click();
  catalogCard.scrollIntoView({behavior:'smooth',block:'center'});
  return;
 }
 if(/^[0-9]+$/.test(String(listingId)))window.open('https://www.etsy.com/listing/'+encodeURIComponent(listingId),'_blank','noopener,noreferrer');
}
$('etsy-alert-toggle').addEventListener('click',()=>{
 if(!model?.etsy_stock_alerts?.length){$('sync').click();return;}
 etsyAlertExpanded=!etsyAlertExpanded;renderEtsyStockBanner();
});
$('etsy-alert-list').addEventListener('click',event=>{
 const b=event.target.closest('[data-etsy-alert-to]');
 if(b)goToEtsyAlertListing(b.dataset.etsyAlertTo,b.dataset.etsyAlertVariant);
});

function render(){if(!model)return;
 openNotices=new Set([...document.querySelectorAll('[data-notice-key][open]')].map(el=>el.dataset.noticeKey));
 if(!noticesInitialized){openNotices.add('global');noticesInitialized=true;}
 const products=model.products.filter(p=>p.state==='active');
 const visibleProducts=model.products.filter(p=>p.state==='active'||(p.id===etsyAlertFocused&&p.state==='sold_out'));
 renderEtsyStockBanner();
 const cooldownActive=Number(model.cooldown_until||0)*1000>Date.now();
 $('sync').disabled=!!model.sync.running||!model.authorized||cooldownActive;
 $('undo').disabled=!model.undo||busy;
 const when=seconds=>seconds?new Date(seconds*1000).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}):'noch kein Abgleich';
 const date=when(model.last_sync),catalogDate=when(model.last_catalog_sync),availabilityDate=when(model.last_availability_sync);
 const cooldownDate=when(model.cooldown_until);
 $('sync-state').textContent=model.sync.running?model.sync.message:cooldownActive?`Etsy-Anfragelimit erreicht · Pause bis ${cooldownDate} · gespeicherte Bestände bleiben sichtbar`:`Bestellungen: ${date} (alle 3 Minuten, Kontrolle alle 15 Minuten) · Etsy-Bestand: ${availabilityDate} (alle 30 Minuten) · Produktkatalog: ${catalogDate} (täglich)`;
 $('sync-state').textContent+=` · API-Anfragen Druckmanager heute: ${Number(model.etsy_api_calls_today||0)}`;
 const stale=model.last_sync&&Date.now()/1000-model.last_sync>3600;
 const staleAvailability=!!model.authorized&&(!model.last_availability_sync||Date.now()/1000-model.last_availability_sync>3600);
 showAlert([model.sync.error,model.warning,!model.authorized?'Bitte Etsy unter Einstellungen verbinden.':cooldownActive?`Etsy hat zu viele Anfragen gemeldet. Bis ${cooldownDate} pausiert unser Druckplaner automatisch.`:stale?'Bestelldaten sind älter als eine Stunde. Etsy-Abgleich prüfen.':'',staleAvailability?'Etsy-Bestandsdaten sind älter als eine Stunde. Ausverkaufte Artikel könnten noch fehlen.':'']);
 // Legacy dashboard and shelf calculations are only needed while those views are open.
 if(workspace!=='production'&&workspace!=='stock'){
  renderOrders();
  if(workspace==='catalog')renderCatalog();
  updateHTML($('products'),'');return;
 }
 const critical=(model.orders||[]).filter(o=>{if(o.source==='local'&&o.status==='ready')return false;const days=calendarDaysUntil(o.ship_by);return days!==null&&days<=2;}).length;
 // When an item is assembled from components, unfinished Etsy variant stock is
 // not a production recommendation. Count only real component jobs.
 const componentDue=new Map(),componentPrinting=new Map(),stockPartWaiting=new Map();
 for(const receipt of model.orders||[]){
  for(const line of receipt.items||[]){
   if(!line.components_enabled)continue;
   const id=String(line.listing_id||'');
   for(const part of line.components||[]){
    if(part.error)continue; // unknown Etsy mappings must not invent demand
    if(part.kind==='demand'){
     const needed=orderComponentOutstanding(line,part);
     componentDue.set(id,(componentDue.get(id)||0)+needed);
     componentPrinting.set(id,(componentPrinting.get(id)||0)+(Number(part.printing)||0));
    }else if(part.kind==='stock'){
     // Subtract shared, unreserved component stock once per part, not for
     // every Etsy order or every colour variation.
     const key=id+':'+part.id;
     stockPartWaiting.set(key,(stockPartWaiting.get(key)||0)+
      orderComponentOutstanding(line,part));
    }
   }
  }
 }
 for(const p of products.filter(product=>product.components_enabled)){
  for(const part of p.components||[]){
   if(part.kind!=='stock')continue;
   const waiting=stockPartWaiting.get(p.id+':'+part.id)||0;
   const shortage=Math.max(0,waiting-(Number(part.stock)||0));
   componentDue.set(p.id,(componentDue.get(p.id)||0)+shortage);
  }
 }
 const dueFor=p=>p.components_enabled?(componentDue.get(p.id)||0):(p.need||0);
 const runningFor=p=>p.items.reduce((n,i)=>n+(Number(i.in_print)||0),0)+
  (p.components_enabled?(componentPrinting.get(p.id)||0)+
   (p.components||[]).reduce((n,part)=>n+(part.kind==='stock'?(Number(part.printing_stock)||0):0),0):0);
 const due=products.reduce((n,p)=>n+dueFor(p),0);
 const inProgress=products.reduce((n,p)=>n+runningFor(p),0);
 updateHTML($('summary'),
  '<button type="button" class="dashboard-kpi dashboard-kpi-need" data-summary="need" data-dashboard-jump="need" aria-label="Nachdruckbedarf anzeigen: '+due+' Stück">'+
  '<span class="dashboard-kpi-icon" aria-hidden="true">▤</span><span class="dashboard-kpi-copy"><span>Nachdrucken</span><b class="dashboard-kpi-value">'+due+' Stk.</b></span><span class="dashboard-kpi-arrow" aria-hidden="true">›</span></button>'+
  '<button type="button" class="dashboard-kpi dashboard-kpi-critical'+(critical?' has-critical':'')+'" data-summary="critical" data-dashboard-jump="critical" aria-label="Kritische Bestellungen anzeigen: '+critical+' Aufträge">'+
  '<span class="dashboard-kpi-icon" aria-hidden="true">!</span><span class="dashboard-kpi-copy"><span>Versand kritisch</span><b class="dashboard-kpi-value">'+critical+' Aufträge</b></span><span class="dashboard-kpi-arrow" aria-hidden="true">›</span></button>');
 renderOrders();
 if(workspace!=='stock'){updateHTML($('products'),'');return;}
 const filterCounts={
  all:products.length,
  need:products.filter(p=>dueFor(p)>0||p.unmatched>0).length,
  printing:products.filter(p=>runningFor(p)>0).length,
  uncounted:products.filter(p=>!p.components_enabled&&p.uninitialized>0).length
 };
 document.querySelectorAll('[data-filter]').forEach(b=>{
  const active=b.dataset.filter===filter;
  b.classList.toggle('selected',active);
  b.setAttribute('aria-pressed',String(active));
  const count=b.querySelector('.product-filter-count');
  if(count)count.textContent=String(filterCounts[b.dataset.filter]||0);
 });
 const search=$('search').value.trim().toLocaleLowerCase('de');
 const selected=order.map(id=>visibleProducts.find(p=>p.id===id)).filter(Boolean).filter(p=>
  (filter!=='need'||dueFor(p)>0||p.unmatched>0)&&
  (filter!=='printing'||runningFor(p)>0)&&
  (filter!=='uncounted'||(!p.components_enabled&&p.uninitialized>0))
 ).filter(p=>(p.title+' '+p.items.map(i=>i.label).join(' ')).toLocaleLowerCase('de').includes(search));
 const focus=document.activeElement,focusId=focus?.dataset.id,focusAction=focus?.dataset.action,delta=focus?.dataset.delta;
 updateHTML($('products'),selected.length?selected.map(card).join(''):`<div class="empty"><h2>${products.length?'Hier ist alles erledigt.':'Dein Lager startet hier.'}</h2><p>${products.length?'Kein Produkt passt zu dieser Auswahl.':'Etsy verbinden, Produkte laden und einmal deine echten Bestände zählen.'}</p></div>`);
 if(focusId){const next=[...document.querySelectorAll('[data-action]')].find(b=>b.dataset.id===focusId&&b.dataset.action===focusAction&&b.dataset.delta===delta);next?.focus({preventScroll:true});}
}


// Offline swatches from manufacturer publications, not live price or stock data.
// Bambu Lab PLA Basic: https://store.bblcdn.eu/s8/default/903b60b06ac142e9b1b49ad53cfa4c82/Bambu_PLA_Basic_Hex_Code.pdf
// Bambu Lab PLA Matte: https://store.bblcdn.com/s1/default/699cd85d9a194edea3423dc34e164579/Bambu_PLA_Matte_10_rolls_Hex_Code.pdf
// SUNLU PLA / PLA+: https://www.sunlu.com/de/products/pla-3d-printing-filament
// SUNLU Silk: https://www.sunlu.com/products/Silk%20PLA%2B2.0
const filamentCatalog={
 'Bambu Lab':{
  'PLA Basic':[
   ['Jade-Weiß','#FFFFFF',['Jadeweiß','Jade White','Weiß','White']],
   ['Beige','#F7E6DE'],['Hellgrau','#D1D3D5',['Light Gray']],['Silber','#A6A9AA'],
   ['Grau','#8E9089',['Gray']],['Dunkelgrau','#545454',['Dark Gray']],
   ['Schwarz','#000000',['Black']],['Magenta','#EC008C'],['Pink','#F55A74'],
   ['Hot Pink','#F5547C'],['Orange','#FF6A13'],['Kürbisorange','#FF9016',['Pumpkin Orange']],
   ['Gold','#E4BD68'],['Sonnenblumengelb','#FEC600',['Sunflower Yellow']],
   ['Gelb','#F4EE2A',['Yellow']],['Bambu-Grün','#00AE42',['Bambu Green']],
   ['Mistelgrün','#3F8E43',['Mistletoe Green']],['Türkis','#00B1B7',['Turquoise']],
   ['Cyan','#0086D6'],['Blau','#0A2989',['Blue']],['Kobaltblau','#0056B8',['Cobalt Blue']],
   ['Lila','#5E43B7',['Purple']],['Indigoviolett','#482960',['Indigo Purple']],
   ['Bronze','#847D48'],['Kakaobraun','#6F5034',['Cocoa Brown']],
   ['Braun','#9D432C',['Brown']],['Rot','#C12E1F',['Red']]
  ],
  'PLA Matte':[
   ['Elfenbeinweiß','#FFFFFF',['Ivory White']],['Wüstenbeige','#E8DBB7',['Desert Tan']],
   ['Flieder','#AE96D4',['Lilac Purple']],['Mandarinenorange','#F99963',['Mandarin Orange']],
   ['Scharlachrot','#DE4343',['Scarlet Red']],['Grasgrün','#61C680',['Grass Green']],
   ['Marineblau','#0078BF',['Marine Blue']],['Zitronengelb','#F7D959',['Lemon Yellow']],
   ['Kohleschwarz','#000000',['Charcoal']],['Aschgrau','#9B9EA0',['Ash Gray']]
  ]
 },
 'SUNLU':{
  'PLA':[
   ['Weiß','#FFFFFF',['White']],['Schwarz','#000000',['Black']],['Grau','#75787B',['Grey']],
   ['Rot','#BC2726',['Red']],['Gelb','#FFF13F',['Yellow']],['Grün','#1DAA27',['Green']],
   ['Cyan','#00A3E0'],['Beige','#F0E0D6'],['Keramik','#F4F9FF',['Ceramic']],
   ['Knochenweiß','#EEE7D4',['Bone White']],['Olivgrün','#5A6D3D',['Olive Green']],
   ['Sonniges Orange','#ED7334',['Sunny Orange']],['Klein-Blau','#1729AB',['Klein Blue']],
   ['Lavendelviolett','#685BC7',['Lavender Purple']]
  ],
  'PLA+':[
   ['Weiß','#FFFFFF',['White']],['Schwarz','#000000',['Black']],['Grau','#75787B',['Grey']],
   ['Rot','#BC2726',['Red']],['Gelb','#FFF13F',['Yellow']],['Grün','#1DAA27',['Green']],
   ['Cyan','#00A3E0'],['Beige','#F0E0D6'],['Keramik','#F4F9FF',['Ceramic']],
   ['Knochenweiß','#EEE7D4',['Bone White']],['Olivgrün','#5A6D3D',['Olive Green']],
   ['Sonniges Orange','#ED7334',['Sunny Orange']],['Klein-Blau','#1729AB',['Klein Blue']]
  ],
  'PLA Silk':[
   ['Gold','#F1BE48'],['Silber','#919CAC'],['Kupferrot','#A55F49',['Copper Red']],
   ['Schwarz','#000000'],['Weiß','#FFFFFF'],['Titanstahl','#8C8B89',['Titanium Steel']]
  ]
 }
};
const filamentBrands=['Bambu Lab','SUNLU','eSUN','Polymaker','Prusament','ERYONE','ELEGOO','Creality','OVERTURE','extrudr'];
const filamentMaterials=['PLA','PLA Basic','PLA Matte','PLA Silk','PLA+','PLA Silk+','PETG','TPU','ABS','ASA','PA-CF'];
const normFilament=s=>String(s||'').trim().toLocaleLowerCase('de')
 .replace(/ß/g,'ss').replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue')
 .normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/\+/g,'plus').replace(/[^a-z0-9]/g,'');
// Eindeutig bekannte Bambu-Materialfarbnummern; andere Farben bleiben ohne automatische Nummer.
const bambuColorNumbers={
 'plabasic|jadeweiss':'10100','plabasic|schwarz':'10101',
 'plabasic|silber':'10102','plabasic|grau':'10103',
 'plabasic|beige':'10201','plabasic|braun':'10800',
 'plamatte|elfenbeinweiss':'11100','plamatte|kohleschwarz':'11101'
};
function canonicalFilamentBrand(s){
 const key=normFilament(s);
 if(key==='bambu'||key==='bambulab')return 'Bambu Lab';
 return filamentBrands.find(name=>normFilament(name)===key)||String(s||'').trim();
}
function normFilamentMaterial(s){
 const k=normFilament(s);
 return ({basicpla:'plabasic',mattepla:'plamatte',silkpla:'plasilk'}[k]||k);
}
function filamentUniqueIdentity(brand,material,color){
 const b=normFilament(canonicalFilamentBrand(brand)),m=normFilamentMaterial(material);
 let c=normFilament(color);
 if(b==='bambulab'){
  c=({jadewhite:'jadeweiss',ivorywhite:'elfenbeinweiss',bonewhite:'knochenweiss',
    cocoabrown:'kakaobraun',sunfloweryellow:'sonnenblumengelb'}[c]||c);
  if(m==='plabasic'&&(c==='white'||c==='weiss'))c='jadeweiss';
 }
 return [b,m,c].join('|');
}
function filamentManufacturerCode(f){
 const stored=String(f.manufacturer_code||'').trim();
 if(stored)return stored;
 if(normFilament(canonicalFilamentBrand(f.brand))!=='bambulab')return '';
 return bambuColorNumbers[normFilamentMaterial(f.material)+'|'+normFilament(f.color)]||'';
}
function filamentSuggestions(field){
 const form=$('filament-form');
 const brand=canonicalFilamentBrand(form.elements.brand.value);
 const material=form.elements.material.value;
 const records=filamentData?.filaments||[];
 const result=[],seen=new Set();
 function add(name,hex='',source='',family='',aliases=[]){
  const key=normFilament(name)+'|'+normFilamentMaterial(family);
  if(!name||seen.has(key))return;
  const existing=field==='color'?records.find(f=>filamentUniqueIdentity(f.brand,f.material,f.color)===filamentUniqueIdentity(brand,family,name)):null;
  const manufacturer_code=existing?.manufacturer_code||filamentManufacturerCode({brand,material:family,color:name});
  seen.add(key);result.push({name,hex,source,family,aliases,manufacturer_code,internal_code:existing?.internal_code||''});
 }
 if(field==='brand'){
  filamentBrands.forEach(name=>add(name));
  records.forEach(f=>add(f.brand));
 }else if(field==='material'){
  const bkey=normFilament(brand);
  Object.keys(filamentCatalog[brand]||{}).forEach(name=>add(name));
  records.filter(f=>normFilament(canonicalFilamentBrand(f.brand))===bkey).forEach(f=>add(f.material));
  filamentMaterials.forEach(name=>add(name));
 }else{
  const catalog=filamentCatalog[brand]||{};
  const materialId=normFilamentMaterial(material);
  // Never offer a PLA Basic manufacturer color as a PETG suggestion.
  // An exact material match is required for product-specific colors and codes.
  const materialFamilies=Object.entries(catalog)
    .filter(([family])=>normFilamentMaterial(family)===materialId);
  materialFamilies.forEach(([family,values])=>
   values.forEach(([name,hex,aliases])=>add(name,hex,'Herstellerfarbcode',family,aliases||[])));
  records.filter(f=>normFilament(canonicalFilamentBrand(f.brand))===normFilament(brand)&&
    normFilamentMaterial(f.material)===materialId)
    .forEach(f=>add(f.color,f.color_hex,'Bereits angelegt',f.material));
  if(!materialFamilies.length){
   // Neutral swatches are only visual aids, NOT verified manufacturer PETG
   // numbers. Users may enter any other color or customize its HEX.
   [
    ['Weiß','#FFFFFF'],['Schwarz','#000000'],['Grau','#808080'],
    ['Beige','#E6D5BD'],['Rot','#DC4040'],['Blau','#3985D5'],
    ['Grün','#479F70'],['Gelb','#F3D64C'],['Orange','#F49A46']
   ].forEach(([name,hex])=>add(name,hex,'Farbvorlage',material));
  }
 }
 return result;
}
function matchingFilamentSuggestion(field,query){
 const key=normFilament(query);
 return filamentSuggestions(field).filter(o=>!key||[o.name,...o.aliases,o.manufacturer_code,o.internal_code].some(x=>normFilament(x).includes(key))).slice(0,12);
}
let filamentSuggestOptions={brand:[],material:[],color:[]},filamentAutoHex=false;
// Protect loaded values and manual edits from automatic exact-color suggestions.
let filamentHexProtected=false,filamentManufacturerProtected=false;
function showFilamentSuggestions(field){
 const fieldEl=$('filament-'+field),menu=$('filament-'+field+'-options');
 const options=matchingFilamentSuggestion(field,fieldEl.value);
 filamentSuggestOptions[field]=options;
 menu.innerHTML=options.map((o,i)=>`<button type="button" class="filament-suggest-item" role="option" data-suggest-field="${field}" data-suggest-index="${i}">
 ${o.hex?`<span class="filament-swatch" style="background:${esc(o.hex)}" aria-hidden="true"></span>`:''}
 <span><strong>${esc(o.name)}</strong>${o.family?`<small>${esc(o.family)} · ${esc(o.source)}</small>`:''}</span>
 ${o.hex||o.manufacturer_code||o.internal_code?`<span class="filament-suggest-codes">${o.hex?`<code>${esc(o.hex.toUpperCase())}</code>`:''}${o.manufacturer_code?`<small>Hersteller ${esc(o.manufacturer_code)}</small>`:''}${o.internal_code?`<small>Intern ${esc(o.internal_code)}</small>`:''}</span>`:''}</button>`).join('');
 menu.hidden=!options.length;
 fieldEl.setAttribute('aria-expanded',String(!!options.length));
}
function closeFilamentSuggestions(except=''){
 for(const field of ['brand','material','color']){
  if(field===except)continue;
  $('filament-'+field+'-options').hidden=true;
  $('filament-'+field).setAttribute('aria-expanded','false');
 }
}
function filamentHexPreview(source=''){
 const value=$('filament-color-hex').value.toUpperCase();
 $('filament-hex-code').textContent=value;
 $('filament-manufacturer-preview').textContent=$('filament-manufacturer-code').value.trim()||'—';
 $('filament-internal-preview').textContent=$('filament-internal-code').value.trim()||'—';
 $('filament-hex-status').textContent=source||(filamentAutoHex?'Herstellerfarbcode übernommen':'Farbcode selbst gewählt oder später anpassbar');
}
function applyFilamentSuggestion(field,item,automatic=false){
 const form=$('filament-form');
 form.elements[field].value=item.name;
 if(field==='brand'){
  form.elements.brand.value=canonicalFilamentBrand(item.name);
 }else if(field==='color'&&item.hex){
  // Selecting a color NEVER selects another material. The user's PETG,
  // PLA Basic, etc. is authoritative, including on explicit clicks.
  // Only an explicit suggestion click may overwrite a saved/manually entered code.
  if(!automatic||!filamentHexProtected){
   form.elements.color_hex.value=item.hex;
   filamentAutoHex=item.source==='Herstellerfarbcode';
  }
  if(!automatic||!filamentManufacturerProtected){
   form.elements.manufacturer_code.value=item.manufacturer_code||'';
  }
  if(!automatic){filamentHexProtected=false;filamentManufacturerProtected=false;}
  filamentHexPreview(item.source==='Bereits angelegt'?'Farbcode aus deinem Lager übernommen':
   item.source==='Herstellerfarbcode'?'Herstellerfarbcode übernommen':
   'Allgemeines Farbmuster, kein bestätigter Herstellerfarbcode');
 }
 closeFilamentSuggestions();
 if(field!=='color')matchExactFilamentColor();
 updateFilamentDuplicate();
}
function matchExactFilamentColor(){
 const query=$('filament-color').value.trim();
 if(!query)return;
 const key=normFilament(query);
 const matches=filamentSuggestions('color').filter(o=>[o.name,...o.aliases].some(name=>normFilament(name)===key));
 if(matches.length!==1)return;
 // Typing "Weiß" is not consent to rename it to "Jade-Weiß" just
 // because a different product lists Weiß as an alias. Minor spelling
 // normalization (Jadeweiß -> Jade-Weiß) stays supported.
 if(normFilament(query)!==normFilament(matches[0].name))return;
 applyFilamentSuggestion('color',matches[0],true);
}
function updateFilamentDuplicate(){
 const form=$('filament-form'),brand=form.elements.brand.value,color=form.elements.color.value,material=form.elements.material.value;
 const currentId=Number(form.elements.id.value||0);
 const item=brand&&color&&material?(filamentData?.filaments||[]).find(f=>f.id!==currentId&&
  filamentUniqueIdentity(f.brand,f.material,f.color)===filamentUniqueIdentity(brand,material,color)):null;
 $('filament-duplicate').hidden=!item;
 $('filament-existing').hidden=!item;
 $('filament-save').disabled=!!item;
 if(item)$('filament-duplicate').textContent='Bereits vorhanden: '+item.brand+' · '+item.material+' · '+item.color+'. Diesen Eintrag bearbeiten statt doppelt anlegen.';
 $('filament-existing').dataset.existingId=item?.id||'';
}

const filamentMoney=cents=>cents===null||cents===undefined?'Preis offen':(cents/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
/* Value of recorded full spools only; shopping cart is excluded. */
// Currency keypad: every typed digit represents cents. No floating point maths.
function filamentPriceFromDigits(raw){
 const digits=String(raw||'').replace(/\D/g,'').slice(0,6);
 if(!digits)return '';
 return (Math.floor(Number(digits)/100))+','+digits.slice(-2).padStart(2,'0');
}
function filamentPriceMask(input,event){
 // When the last significant cent digit is erased, return to an empty field.
 // Leaving the value as 0,00 would trap users in an endless Backspace loop.
 const deleting=event?.inputType==='deleteContentBackward'||event?.inputType==='deleteContentForward';
 const value=deleting&&!Number(input.value.replace(/\D/g,''))?'':filamentPriceFromDigits(input.value);
 input.value=value;
 // Keep subsequent keystrokes at the end; this behaves like a cash-register keypad.
 input.setSelectionRange(value.length,value.length);
}
function filamentStockValue(rows){
 return rows.reduce((total,f)=>{
  const qty=Number(f.stock_qty);
  if(!Number.isSafeInteger(qty)||qty<=0)return total;
  total.spools+=qty;
  if(f.price_cents===null||f.price_cents===undefined)total.missing_qty+=qty;
  else total.known_total_cents+=qty*Number(f.price_cents);
  return total;
 },{spools:0,known_total_cents:0,missing_qty:0});
}
const filamentSpoolCart='<svg class="spool-cart" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h3l3 16h18l3-11H8"/><circle cx="13" cy="27" r="2"/><circle cx="25" cy="27" r="2"/><circle cx="18" cy="13" r="5"/><circle cx="18" cy="13" r="2"/></svg>';
function filamentLine(f,inCart){
 const name=esc(f.brand)+' · '+esc(f.color);
 const swatch=/^#[0-9A-Fa-f]{6}$/.test(f.color_hex||"")?`<svg class="filament-swatch filament-spool-art" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#353638"/><circle cx="32" cy="32" r="25" fill="${esc(f.color_hex)}"/>${[12,15,18,21,24].map(r=>`<circle cx="32" cy="32" r="${r}" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="1"/>`).join("")}<circle cx="32" cy="32" r="10" fill="#414345"/><circle cx="32" cy="32" r="5" fill="#a2a3a4"/></svg>`:`<span class="filament-swatch" aria-hidden="true"></span>`;
 const code=filamentManufacturerCode(f);
 const aliases=(f.bambu_aliases||[]).map(x=>esc(x.color_hex)).join(", ");
 const aliasHtml=aliases?`<small class="filament-identity-codes">Bambu-Farbcodes: ${aliases}</small>`:"";
 const intro=`<button type="button" class="filament-identity material-detail-trigger" data-material-detail="${f.id}" aria-label="Statistik und Details zu ${name} öffnen">${swatch}<div><strong>${esc(f.color)}${f.internal_code?` <em class="filament-internal-code">${esc(f.internal_code)}</em>`:""}</strong><small>${esc(f.brand)} · ${esc(f.material)}</small></div><span class="material-card-chevron" aria-hidden="true">›</span></button>`;
 const shopUrl=f.purchase_url||(f.shop_auto?.source!=='manual'?f.shop_auto?.url:'');
 const shop=shopUrl?`<a class="filament-shop" href="${esc(shopUrl)}" ${!f.purchase_url?`data-auto-shop="${f.id}" title="Automatischer Bambu-Shoplink"`:""} target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Shop ↗</a>`:
  (inCart?'':`<span class="filament-shop filament-shop-placeholder" aria-hidden="true"></span>`);
 const opened=Number(f.open_qty)||0;
 const fullGrams=Number(f.stock_qty||0)*Number(f.spool_g||1000);
 const low=Number(f.minimum_g)>0&&fullGrams<Number(f.minimum_g);
 const alternatives=(f.alternative_ids||[]).map(id=>(filamentData?.filaments||[]).find(x=>x.id===id)).filter(Boolean);
 const purchaseHistory=(f.purchase_history||[]).length?`<details class="filament-price-history"><summary>Preishistorie (${f.purchase_history.length})</summary>${f.purchase_history.map(p=>`<small>${new Date(p.created*1000).toLocaleDateString("de-DE")} · ${Number(p.quantity)} Rollen · ${filamentMoney(p.cents)} je Rolle</small>`).join("")}</details>`:"";
 return `<article class="filament-line" data-filament-line="${f.id}">
   ${intro}<div class="filament-meta material-card-metrics">${inCart?`<span><small>Auf Einkaufsliste</small><b>${f.cart_qty}</b></span>`:`<span><small>Voll</small><b class="${f.stock_qty===0?'material-zero':''}">${f.stock_qty}</b></span><span><small>Angebrochen</small><b>${opened}</b></span>`}<span><small>Ø Rollenpreis</small><b>${filamentMoney(f.price_cents)}</b></span>${low&&!inCart?`<small class="material-low">Unter Mindestbestand</small>`:""}</div>
   <div class="filament-line-actions ${inCart?'is-cart':'is-colors'}">${shop}${inCart?
     `<button type="button" class="filament-step" data-filament-delta="-1" data-filament-id="${f.id}" aria-label="Eine Spule von der Einkaufsliste nehmen">−</button><b class="filament-cart-qty">${f.cart_qty}</b><button type="button" class="filament-step" data-filament-delta="1" data-filament-id="${f.id}" aria-label="Eine weitere Spule vormerken">+</button><button type="button" class="secondary filament-receive" data-filament-receive="${f.id}">Einbuchen</button>`:
     `<button type="button" class="filament-cart-button" data-filament-cart="${f.id}" aria-label="${name} zur Einkaufsliste hinzufügen"><span>Einkauf ${f.cart_qty? `(${f.cart_qty})`:''}</span></button><button type="button" class="secondary small filament-label-button" data-filament-label="${f.id}">Etikett</button><button type="button" class="filament-roll-button" data-filament-rolls="${f.id}" aria-label="Volle und angebrochene Rollen für ${name} verwalten">Rollen</button><button type="button" class="filament-edit" data-filament-edit="${f.id}">Bearbeiten</button>`}
   </div></article>`;
}
// Hierarchical, integer-based identifiers rather than decimal numbers:
 // '2' < '2.1' < '2.2' < '2.10' < '3'. Never parseFloat('2.10').
function compareFilamentShadeCodes(left,right){
 const valid=/^[0-9]+(?:\.[0-9]+)?$/;
 if(!valid.test(left)||!valid.test(right)){
  return new Intl.Collator('de',{numeric:true,sensitivity:'base'}).compare(left,right);
 }
 const a=left.split('.'),b=right.split('.');
 for(let i=0;i<Math.max(a.length,b.length);i++){
  if(i>=a.length)return -1;
  if(i>=b.length)return 1;
  const partA=BigInt(a[i]),partB=BigInt(b[i]);
  if(partA!==partB)return partA<partB?-1:1;
 }
 // Values with leading zeroes may be numerically equal but remain separate IDs.
 return left===right?0:left.localeCompare(right,'de');
}
function sortFilamentRows(rows,mode=filamentSort){
 if(mode==='default')return rows;
 if(['internal-code','manufacturer-code','hex-code'].includes(mode)){
  const collator=new Intl.Collator('de',{numeric:true,sensitivity:'base'});
  const code=f=>String(mode==='internal-code'?f.internal_code:mode==='manufacturer-code'?filamentManufacturerCode(f):f.color_hex||'').trim();
  return [...rows].sort((a,b)=>{
   const av=code(a),bv=code(b);
   if(!av||!bv){if(!av&&!bv)return (a.brand+' '+a.color).localeCompare(b.brand+' '+b.color,'de');return av?-1:1;}
   return (mode==='internal-code'?compareFilamentShadeCodes(av,bv):collator.compare(av,bv))||(a.brand+' '+a.color).localeCompare(b.brand+' '+b.color,'de');
  });
 }
 const multiplier=mode==='stock-desc'?-1:1;
 return [...rows].sort((a,b)=>
  multiplier*(Number(a.stock_qty||0)-Number(b.stock_qty||0)) ||
  (a.brand+' '+a.color).localeCompare(b.brand+' '+b.color,'de')
 );
}
function renderFilaments(){
 if(!filamentData)return;
 const rows=filamentData.filaments||[];
 const cart=rows.filter(f=>f.cart_qty>0);
 const categoryRows=rows.filter(f=>filamentCategory==='all'||isProductionFilament(f)===(filamentCategory==='internal'));
 const inventory=filamentStockValue(categoryRows);
 const total=filamentStockValue(rows);
 $('material-full').textContent=total.spools;
 $('material-open').textContent=rows.reduce((n,f)=>n+Math.max(0,Number(f.open_qty)||0),0)+' angebrochen';
 $('material-value').textContent=filamentMoney(total.known_total_cents);
 $('material-value-note').textContent=total.missing_qty?'Nur volle Rollen · '+total.missing_qty+' ohne Preis':'Nur volle Rollen';
 $('material-cart').textContent=filamentData.cart_count+' Rollen';
 const opened=categoryRows.reduce((sum,f)=>sum+Math.max(0,Number(f.open_qty)||0),0);
 $('filament-stock-summary').hidden=filamentView!=='colors';
 updateMaterialPanels();
 $('filament-stock-title').textContent=filamentCategory==='all'?'Filament-Gesamtwert':filamentCategory==='internal'?'Interner Materialwert':'Sortimentswert';
 $('filament-stock-spools').textContent=inventory.spools+' '+(inventory.spools===1?'volle Spule':'volle Spulen')+' · '+opened+' angebrochen';
 $('filament-stock-value').textContent=filamentMoney(inventory.known_total_cents);
 $('filament-stock-missing').textContent=inventory.missing_qty
  ?inventory.missing_qty+' '+(inventory.missing_qty===1?'Spule ohne Preis':'Spulen ohne Preis')+' – Wert unvollständig'
  :'Wert nur voller Spulen – angebrochene ohne Schätzung';
 $('filament-color-count').textContent=rows.length;
 $('filament-cart-count').textContent=filamentData.cart_count;
 $('filament-tab-count').textContent=filamentData.cart_count;
 $('filament-tab-count').hidden=!filamentData.cart_count;
 document.querySelectorAll('[data-filament-view]').forEach(b=>{const selected=b.dataset.filamentView===filamentView;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));});
 $('filament-search-wrap').hidden=filamentView!=='colors';
 $('filament-sort-wrap').hidden=filamentView!=='colors';
 $('filament-sort').value=filamentSort;
 const query=$('filament-search').value.trim().toLocaleLowerCase('de');
 $('filament-category-filter').hidden=filamentView!=='colors';
 document.querySelectorAll('[data-filament-category]').forEach(b=>{const selected=b.dataset.filamentCategory===filamentCategory;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));const k=b.dataset.filamentCategory;const count=k==='all'?rows.length:rows.filter(f=>isProductionFilament(f)===(k==='internal')).length;b.textContent=(k==='all'?'Alle Farben':k==='internal'?'Intern':'Sortiment')+' · '+count;});
 const visible=filamentView==='cart'?cart:sortFilamentRows(categoryRows.filter(f=>(f.brand+' '+f.color+' '+f.material+' '+(f.internal_code||'')+' '+filamentManufacturerCode(f)+' '+(f.color_hex||'')+' '+(f.notes||'')).toLocaleLowerCase('de').includes(query)));

 $('filament-message').textContent=filamentView==='cart'?
  'Spulen für deinen nächsten Einkauf. Mit „Einbuchen“ nur Rollenanzahl und tatsächlichen Preis eingeben.':
  'Volle und angebrochene Rollen zählen – ohne Wiegen. Über „Rollen“ kannst du eine Spule öffnen oder als leer markieren.';
 updateHTML($('filament-rows'),visible.length?visible.map(f=>filamentLine(f,filamentView==='cart')).join(''):
  `<div class="filament-empty">${filamentView==='cart'?'Deine Einkaufsliste ist leer. Füge bei „Meine Farben“ eine Spule hinzu.':query?'Kein Filament passt zur Suche.':'Noch keine Farben angelegt. Starte mit „+ Filament anlegen“.'}</div>`);
 if($('filament-rolls').open)renderFilamentRolls();
 const summary=$('filament-cart-summary');
 summary.hidden=filamentView!=='cart'||!cart.length;
 if(!summary.hidden)updateHTML(summary,`<span><b>${filamentData.cart_count} ${filamentData.cart_count===1?'Spule':'Spulen'}</b> auf der Einkaufsliste</span><strong>${filamentMoney(filamentData.cart_known_total_cents)}${filamentData.cart_missing_prices?' + Preise offen':''}</strong>`);
}
async function loadFilaments(){
 if(filamentLoading||filamentBusy||$('filament-editor').open)return;
 filamentLoading=true;
 try{filamentData=await api('filaments');renderFilaments();window.ppFilamentForecast?.refresh?.();}
 catch(err){$('filament-message').textContent='Filamente konnten nicht geladen werden: '+err.message;}
 finally{filamentLoading=false;}
}
const filamentActionLabels={
 cart:'Einkaufsliste wird aktualisiert …',
 open:'Spule wird geöffnet …',empty:'Leere Spule wird ausgebucht …',
 receive:'Lieferung wird eingebucht …',save:'Filament wird gespeichert …',
 delete:'Filament wird gelöscht …'
};
async function filamentAction(data,trigger=null){
 if(filamentBusy)return false;
 filamentBusy=true;
 const status=$('filament-action-status');
 const buttons=[...document.querySelectorAll('#filament-shell button,#filament-form button,#filament-rolls button')];
 const prior=new Map(buttons.map(button=>[button,button.disabled]));
 for(const button of buttons)button.disabled=true;
 if(trigger)trigger.classList.add('filament-waiting');
 status.textContent=filamentActionLabels[data.action]||'Filamentdaten werden gespeichert …';
 status.hidden=false;
 $('filament-shell').setAttribute('aria-busy','true');
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),20000);
 try{
  const before=filamentData?.filaments?.find(f=>f.id===data.id);
  filamentData=await api('filament',data,controller.signal);
  if(data.action==='save'){
   // Backend responds with a fresh SQLite read. No false success for lost codes.
   const saved=(filamentData?.filaments||[]).find(f=>data.id!=null?f.id===data.id:
    filamentUniqueIdentity(f.brand,f.material,f.color)===filamentUniqueIdentity(data.brand,data.material,data.color));
   const manufacturer=String(data.manufacturer_code||'').trim();
   const internal=String(data.internal_code||'').trim().replace(',','.');
   if(!saved||String(saved.manufacturer_code||'').trim()!==manufacturer||
      (internal==='I-AUTO'?!isProductionFilament(saved):String(saved.internal_code||'').trim()!==internal)){
    throw Error('Hersteller-Farbnummer bzw. interner Farbcode wurden vom Druckplaner nicht bestätigt.');
   }
  }
  renderFilaments();
  window.ppFilamentForecast?.refresh?.(true);
  if(['save','delete','color_hex'].includes(data.action))window.ppBambuHistory?.refresh?.();
  if(data.action==='empty')window.ppFilamentStats?.refresh?.(true);
  const after=filamentData?.filaments?.find(f=>f.id===data.id);
  const automaticallyListed=(data.action==='open'||data.action==='save')&&
    before&&after&&Number(before.stock_qty)>0&&Number(after.stock_qty)===0&&
    Number(before.cart_qty)===0&&Number(after.cart_qty)===1;
  flash(automaticallyListed?'Letzte volle Spule: automatisch 1 Rolle auf die Einkaufsliste gesetzt.':'Filamentliste gespeichert.');
  return true;
 }catch(err){
  // A request may have committed despite a lost response. Refresh, NEVER retry
  // the POST automatically: that would be a double stock/cart booking.
  status.textContent='Speicherstand wird überprüft …';
  const refresh=new AbortController();
  const refreshTimeout=setTimeout(()=>refresh.abort(),10000);
  try{filamentData=await api('filaments',undefined,refresh.signal);renderFilaments();}
  catch{}
  finally{clearTimeout(refreshTimeout);}
  flash((err.name==='AbortError'?'Keine rechtzeitige Antwort vom Druckplaner.':err.message)+
    (data.action==='save'?' Bitte die Farbcodes vor erneutem Speichern prüfen.':' Bitte Bestand und Einkaufsliste prüfen, bevor du erneut klickst.'),true);
  return false;
 }finally{
  clearTimeout(timeout);
  filamentBusy=false;
  for(const [button,disabled] of prior)if(button.isConnected)button.disabled=disabled;
  if(trigger)trigger.classList.remove('filament-waiting');
  $('filament-shell').removeAttribute('aria-busy');
  status.hidden=true;
  if($('filament-rolls').open)renderFilamentRolls();
  if($('filament-editor').open)updateFilamentDuplicate();
 }
}
function showWorkspace(value){
 if(value==='calculator')value='test-management';
 workspace=value;
 document.body.classList.toggle('tm-workspace-active',value==='test-management');
 document.body.classList.toggle('pp-models-active',value==='models');
 document.body.classList.toggle('pp-simple-workspace',!['production','stock','orders','queue','catalog'].includes(value));
 for(const b of document.querySelectorAll('[data-workspace]')){const chosen=b.dataset.workspace===value;b.classList.toggle('selected',chosen);b.setAttribute('aria-pressed',String(chosen));}
 // Keep the selected tab in view without scrolling the entire page vertically.
 if(window.matchMedia('(max-width:759px)').matches){
  const tabs=document.querySelector('.workspace-tabs');
  const active=tabs?.querySelector('[data-workspace].selected');
  if(tabs&&active){
   const left=tabs.scrollLeft+active.getBoundingClientRect().left-tabs.getBoundingClientRect().left-3;
   tabs.scrollTo({left:Math.max(0,left),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  }
 }
 const production=value==='production';
 for(const id of ['dashboard-title','dashboard-orders-summary'])$(id).hidden=!production;
 const powerPanel=document.getElementById('pp-power-shell');
 if(powerPanel)powerPanel.hidden=!(production||value==='power');
 window.ppPowerView?.(value==='power');
 window.ppClimateView?.(value==='printers'&&ppFarmView==='overview');
 $('dashboard-heading').hidden=!production;
 $('summary').hidden=true;
 $('priority-shell').hidden=value!=='queue';
 $('pp-test-shell').hidden=value!=='test-management';
 if(value==='test-management')window.ppTestManagement?.enter();
 for(const id of ['product-toolbar','product-sort-note','products'])$(id).hidden=value!=='stock';
 if(model){if(value==='stock'||production)render();else updateHTML($('products'),'');}
 if(value==='queue'&&typeof renderPriorityUI==='function'){priorityExpanded=true;renderPriorityUI();loadPrinters();}
 renderEtsyStockBanner();
 $('printer-strip').hidden=!production;
 $('filament-shell').hidden=value!=='filament';
 $('catalog-shell').hidden=value!=='catalog';
 $('pp-models-shell').hidden=value!=='models';
 if(value==='models'){window.ppTestManagement?.enterModels();loadPrintTools();}
 $('printers-shell').hidden=value!=='printers';
 $('farm-shell').hidden=value!=='farm';
 updateMaterialPanels();
 if(value==='catalog'){renderCatalog();loadPrintTools();}
 if(value==='filament'){loadFilaments();window.ppFilamentStats?.refresh?.();window.ppBambuHistory?.refresh?.();window.ppFilamentForecast?.refresh?.(true);}
 if(value!=='printers')closePrinterDetails();
 if(value==='printers'){showThemeMode();renderPrinterMonitor();loadPrinters();}
 if(value==='farm'&&typeof loadFarmStats==='function'){
  loadFarmStats();
  if(typeof loadSalesStatistics==='function')loadSalesStatistics();
 }
}
function renderFilamentRolls(){
 const d=$('filament-rolls');
 const f=(filamentData?.filaments||[]).find(x=>x.id===Number(d.dataset.filamentId));
 if(!f){d.close();return;}
 $('filament-rolls-name').textContent=f.brand+' · '+f.color+' · '+f.material;
 $('filament-rolls-full').textContent=f.stock_qty;
 $('filament-rolls-open').textContent=f.open_qty||0;
 $('filament-roll-open').disabled=filamentBusy||f.stock_qty<1;
 $('filament-roll-empty').disabled=filamentBusy||!f.open_qty;
 $('filament-roll-edit').disabled=filamentBusy;
 $('filament-roll-add').disabled=filamentBusy;
}
function openFilamentRolls(id){
 $('filament-rolls').dataset.filamentId=id;
 renderFilamentRolls();
 $('filament-rolls').showModal();
}
function openFilamentEditor(id){
 const f=(filamentData?.filaments||[]).find(x=>x.id===id);
 const form=$('filament-form');form.reset();
 form.elements.id.value=f?.id||'';
 for(const name of ['brand','color','material','color_hex','stock_qty','open_qty','purchase_url','internal_code','manufacturer_code','notes']){
  form.elements[name].value=f?f[name]:(name==='color_hex'?'#ffffff':name==='material'?'PLA':['stock_qty','open_qty'].includes(name)?0:'');
 }
 form.elements.color_type.value=f&&isProductionFilament(f)?'internal':'catalog';
 updateProductionType(false);
 form.elements.spool_g.value=f?.spool_g||1000;
 form.elements.minimum_g.value=f?.minimum_g||0;
 chosenFilamentAlternatives=new Set(f?.alternative_ids||[]);
 $('filament-alternative-search').value='';
 renderFilamentAlternatives();
 if(f&&!f.manufacturer_code)form.elements.manufacturer_code.value=filamentManufacturerCode(f);
 form.elements.price.value=f&&f.price_cents!==null?(f.price_cents/100).toFixed(2).replace('.',','):'';
 $('filament-title').textContent=f?'Filament bearbeiten':'Filament anlegen';
 $('filament-delete').hidden=!f;
 filamentAutoHex=false;
 filamentHexProtected=!!f;
 filamentManufacturerProtected=!!f;
 filamentHexPreview();
 closeFilamentSuggestions();
 updateFilamentDuplicate();
 $('filament-editor').showModal();
 $('filament-brand').focus();
}

async function load(resort=false){
 // Don't compete with edits or redraw hidden tabs and inactive dashboards.
 if(polling||busy||document.hidden||
    $('quantity').open||$('settings').open||$('order-details').open)return;
 polling=true;
 const startedAtEpoch=modelEpoch;
 try{
  const data=await api('status');
  // A stock change might have committed while this earlier poll was in flight.
  // Never redraw the new stock from an older status response.
  if(startedAtEpoch===modelEpoch&&!busy&&!document.hidden&&!$('quantity').open&&
     !$('settings').open&&!$('order-details').open)setModel(data,resort);
 }catch(err){showAlert(['Verbindung zum Lager unterbrochen: '+err.message]);}
 finally{polling=false;}
}
async function mutate(path,data){
 if(busy)return false;
 busy=true;
 modelEpoch++; // invalidate any in-flight pre-mutation status refresh
 // Visible feedback without disabling unrelated product cards.
 clearTimeout(flash.timer);
 $('toast').textContent='Änderung wird gespeichert …';
 $('toast').classList.remove('error');
 $('toast').hidden=false;
 let saved=false,updated=null;
 try{
  // Never disable the entire product grid: even a long-running request must
  // not leave every control greyed out on Mac or tablet.
  updated=await api(path,data);
  saved=true;
 }catch(err){
  flash(err.message,true);
  // A failed response may still have reached the server. Refresh first;
  // never retry a stock adjustment automatically.
  try{updated=await api('status');}catch{}
 }finally{
  busy=false;
  // Exactly one render after the network request, not once while busy
  // and again after unlocking the whole interface.
  if(updated?.stock_patch)applyComponentStockPatch(updated.stock_patch);
  else if(updated)setModel(updated);
  else $('undo').disabled=!model?.undo;
 }
 if(saved){
  flash('Gespeichert.');
  if(!updated?.stock_patch)scheduleSort();
 }
 return saved;
}
function findItem(id){for(const p of model.products){const i=p.items.find(i=>i.id===id);if(i)return {p,i};}return null;}
function quantityDialog(id,action){const found=findItem(id);if(!found)return;const {p,i}=found;quantityContext={id,action,revision:i.revision};$('quantity-variants').hidden=true;const needsInitialStock=action==='finish'&&i.on_hand===null;setInitialStockRequired(needsInitialStock);$('quantity-confirm').disabled=false;$('quantity-confirm').textContent=['printing','finish','cancel'].includes(action)?'Bestätigen':'Speichern';const labels={set:'Bestand erfassen',printing:'In Druck nehmen',finish:'Fertige Stücke einlagern',cancel:'Druckmenge zurücknehmen',minimum:'Mindestbestand'};$('quantity-title').textContent=labels[action];$('quantity-label').textContent=p.title+' · '+i.label;const input=$('quantity-value');input.min=['set','minimum'].includes(action)?0:1;input.max=['finish','cancel'].includes(action)?i.in_print-(i.order_printing||0):100000;input.value=action==='set'?(i.on_hand??0):action==='minimum'?i.minimum:action==='printing'?Math.max(1,i.need||1):i.in_print-(i.order_printing||0);$('quantity-help').textContent=action==='set'?'Alle fertigen Stücke zählen, einschließlich reservierter und gepackter Ware.':action==='finish'&&i.on_hand===null?'Wähle erst, ob du vor diesem Druck bereits Stücke auf Lager hattest. Die neue Druckmenge wird dazugebucht.':action==='finish'?'Nur erfolgreich gedruckte Stücke buchen. Fehlgeschlagene Stücke über „Abbruch“ zurücknehmen.':action==='printing'?'Merkt die Menge vor. Startet keinen Drucker.':action==='minimum'?'Wird bei Lagerartikeln mindestens als freier Vorrat empfohlen.':'Entfernt die Menge aus „Im Druck“, ohne den Lagerbestand zu erhöhen.';if(!$('quantity').open){$('quantity').showModal();(needsInitialStock?$('quantity-initial-choice').querySelector('input[type="radio"]'):input).focus();if(!needsInitialStock)input.select();}}
// Quick buttons use the same atomic API as the quantity dialog. The item
// revision rejects stale clicks and double submits across browser sessions.
async function runOrderQuick(button){
 if(busy)return;
 const tid=button.dataset.orderQuick;
 const action=button.dataset.quickAction;
 const qty=Number(button.dataset.quickQty);
 const job=findOrderJob(tid);
 const found=job&&findItem(job.itemId);
 if(!job||!found||!Number.isSafeInteger(qty)||qty<1){
  flash('Auftragsposition nicht verfügbar. Bitte Bestellungen aktualisieren.',true);return;
 }
 // Multi-unit actions always ask for the exact count. Never assume that
 // two ordered pieces are both being printed, finished or taken from stock.
 // An unknown initial stock also needs a deliberate count.
 if((qty>1&&['printing','finish','allocate'].includes(action))||
    (action==='finish'&&found.i.on_hand===null)){
  orderPrintDialog(tid,action);return;
 }
 const saved=await mutate('order-print',{
  transaction_id:tid,receipt_id:job.receiptId,
  action,quantity:qty,revision:found.i.revision
 });
 if(saved&&$('order-details').open&&$('order-details').dataset.orderId===job.receiptId)showOrder(job.receiptId);
}
$('orders').addEventListener('click',async event=>{
 const bulk=event.target.closest('[data-bulk-order]');
 if(bulk){await handleOrderBulk(bulk);return;}
 const quick=event.target.closest('[data-order-quick]');
 if(quick){await runOrderQuick(quick);return;}
 const button=event.target.closest('[data-order-open]');
 if(button)showOrder(button.dataset.orderOpen);
});
$('order-details-content').addEventListener('click',async event=>{
 const quick=event.target.closest('[data-order-quick]');
 if(quick){await runOrderQuick(quick);return;}
 const button=event.target.closest('[data-order-line]');
 if(button&&!busy)orderPrintDialog(button.dataset.orderLine,button.dataset.jobAction);
});
for(const dir of ['prev','next'])$('orders-'+dir).addEventListener('click',()=>$('orders').scrollBy({left:(dir==='prev'?-1:1)*Math.max(260,$('orders').clientWidth*.75),behavior:'smooth'}));
$('products').addEventListener('click',async event=>{
 const linked=event.target.closest('[data-order-job]');
 if(linked&&!busy){orderPrintDialog(linked.dataset.orderJob,linked.dataset.jobAction);return;}
 const printButton=event.target.closest('[data-product-print]');
 if(printButton&&!busy){productPrintDialog(printButton.dataset.productPrint,printButton.dataset.printAction);return;}
 const stockButton=event.target.closest('[data-stock-toggle]');
 if(stockButton&&!busy){const id=stockButton.dataset.stockToggle;stockExpanded.has(id)?stockExpanded.delete(id):stockExpanded.add(id);render();scheduleSort();return;}
 const shortcut=event.target.closest('[data-show-variant]');
 if(shortcut&&!busy){
  selectedVariants.set(shortcut.dataset.listing,shortcut.dataset.showVariant);
  expanded.add(shortcut.dataset.listing);render();scheduleSort();return;
 }
 const expand=event.target.closest('[data-expand]');if(expand){const id=expand.dataset.expand;expanded.has(id)?expanded.delete(id):expanded.add(id);render();scheduleSort();return;}const b=event.target.closest('[data-action]');if(!b||busy)return;const {id,action}=b.dataset;if(action==='adjust'){await mutate('stock',{id,action,delta:Number(b.dataset.delta)});}else quantityDialog(id,action);});
$('products').addEventListener('change',event=>{
 const picker=event.target.closest('[data-picker]');
 if(picker){
  const p=model.products.find(p=>p.id===picker.dataset.picker);
  chooseVariant(p,picker);
  render();
  const next=[...document.querySelectorAll('[data-picker]')].find(el=>el.dataset.picker===picker.dataset.picker&&el.dataset.dimension===picker.dataset.dimension);
  next?.focus({preventScroll:true});return;
 }
 const b=event.target.closest('[data-mode]');if(b)mutate('mode',{id:b.dataset.mode,enabled:b.checked});});
$('quantity-variants').addEventListener('change',event=>{
 const picker=event.target.closest('[data-picker]');if(!picker)return;
 const {productId,action}=quantityContext;
 const original=model.products.find(p=>p.id===productId);
 const p={...original,items:printCandidates(original,action)};
 chooseVariant(p,picker);
 quantityDialog(selectedVariants.get(productId),action);
 quantityContext.productId=productId;renderPrintPicker(p);
});
$('quantity-form').addEventListener('submit',async event=>{
 event.preventDefault();
 if(busy)return;
 const data={...quantityContext,quantity:Number($('quantity-value').value)};
 if(!$('quantity-initial-choice').hidden){
  const choice=document.querySelector('input[name="initial-stock-choice"]:checked')?.value;
  data.initial_stock=choice==='some'?Number($('quantity-initial-stock').value):0;
 }
 const button=$('quantity-confirm');
 const oldText=button.textContent;
 button.disabled=true;
 button.textContent='Wird gespeichert …';
 try{
  const saved=data.orderPrint
   ?await mutate('order-print',{transaction_id:data.transactionId,receipt_id:data.receiptId,action:data.action,quantity:data.quantity,revision:data.revision,...(data.initial_stock===undefined?{}:{initial_stock:data.initial_stock})})
   :await mutate('stock',data);
  if(saved)$('quantity').close();
 }finally{button.disabled=false;button.textContent=oldText;}
});
$('search').addEventListener('input',()=>{render();scheduleSort();});
for(const b of document.querySelectorAll('[data-filter]'))b.addEventListener('click',()=>{filter=b.dataset.filter;order=model.products.map(p=>p.id);render();});
for(const b of document.querySelectorAll('[data-close]'))b.addEventListener('click',() => $(b.dataset.close).close());
$('undo').addEventListener('click',()=>mutate('undo',{id:model.undo}));
$('sync').addEventListener('click',async()=>{try{await api('sync',{});await load();}catch(err){flash(err.message,true);await load();}});
$('settings-open').addEventListener('click',()=>{if(!model)return;$('days').value=model.days;$('etsy-alert-percent').value=model.etsy_alert_percent??25;$('settings').showModal();refreshEtsyImports();});
$('settings-form').addEventListener('submit',async event=>{event.preventDefault();try{setModel(await api('settings',{days:Number($('days').value),etsy_alert_percent:Number($('etsy-alert-percent').value)}),true);$('settings').close();flash('Einstellungen gespeichert.');}catch(err){flash(err.message,true);}});
$('config-form').addEventListener('submit',async event=>{event.preventDefault();try{await api('config',Object.fromEntries(new FormData(event.target)));event.target.reset();flash('Zugangsdaten gespeichert. Jetzt Etsy-Freigabe öffnen.');}catch(err){flash(err.message,true);}});
$('authorize').addEventListener('click',async()=>{try{const {url}=await api('oauth/start',{});const link=$('oauth-link');link.href=url;link.hidden=false;link.focus();}catch(err){flash(err.message,true);}});
$('finish-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.target.querySelector('button');button.disabled=true;try{await api('oauth/finish',Object.fromEntries(new FormData(event.target)));event.target.reset();$('settings').close();await load();flash('Etsy verbunden. Produkte werden geladen.');}catch(err){flash(err.message,true);}finally{button.disabled=false;}});

for(const b of document.querySelectorAll('[data-workspace]'))b.addEventListener('click',()=>showWorkspace(b.dataset.workspace));
for(const b of document.querySelectorAll('[data-filament-category]'))b.addEventListener('click',()=>{filamentCategory=b.dataset.filamentCategory;try{localStorage.setItem('pp-filament-category',filamentCategory);}catch{}renderFilaments();});
function updateMaterialPanels(){
 const active=workspace==='filament',colors=filamentView==='colors',cart=filamentView==='cart',stats=filamentView==='stats',connections=filamentView==='connections';
 for(const id of ['filament-message','filament-rows'])$(id).hidden=!(colors||cart);
 $('material-color-tools').hidden=!colors;
 $('material-buy-panel').hidden=!cart;
 $('fp-panel').hidden=!cart;
 $('material-stats-panel').hidden=!stats;
 $('filament-statistics').hidden=!active||!stats;
 $('material-connections-panel').hidden=!connections;
}
function setMaterialView(value){
 if(!['colors','cart','stats','connections'].includes(value))return;
 filamentView=value;
 updateMaterialPanels();
 renderFilaments();
 if(value==='stats')window.ppFilamentStats?.refresh?.();
 if(value==='cart')window.ppFilamentForecast?.refresh?.(true);
 if(value==='connections')window.ppBambuHistory?.refresh?.();
}
window.ppSetMaterialView=setMaterialView;
for(const b of document.querySelectorAll('[data-filament-view]'))b.addEventListener('click',()=>setMaterialView(b.dataset.filamentView));
$('filament-sort').addEventListener('change',event=>{filamentSort=event.target.value;try{localStorage.setItem('pp-filament-sort',filamentSort);}catch{}renderFilaments();});
// Neue Farbe und Wareneingang werden gemeinsam in filament-quick-ui.js geöffnet.
$('filament-search').addEventListener('input',renderFilaments);
$('filament-roll-open').addEventListener('click',()=>{const id=Number($('filament-rolls').dataset.filamentId);if(!filamentBusy)filamentAction({action:'open',id},$('filament-roll-open'));});
$('filament-roll-empty').addEventListener('click',()=>{const id=Number($('filament-rolls').dataset.filamentId);if(!filamentBusy)filamentAction({action:'empty',id},$('filament-roll-empty'));});
$('filament-roll-edit').addEventListener('click',()=>{const id=Number($('filament-rolls').dataset.filamentId);$('filament-rolls').close();openFilamentEditor(id);});
$('filament-rows').addEventListener('click',event=>{
 if(filamentBusy)return;
 const rolls=event.target.closest('[data-filament-rolls]');
 if(rolls){openFilamentRolls(Number(rolls.dataset.filamentRolls));return;}
 const edit=event.target.closest('[data-filament-edit]');
 if(edit){openFilamentEditor(Number(edit.dataset.filamentEdit));return;}
 const add=event.target.closest('[data-filament-cart]');
 if(add){filamentAction({action:'cart',id:Number(add.dataset.filamentCart),delta:1},add);return;}
 const delta=event.target.closest('[data-filament-delta]');
 if(delta){filamentAction({action:'cart',id:Number(delta.dataset.filamentId),delta:Number(delta.dataset.filamentDelta)},delta);return;}
 const receive=event.target.closest('[data-filament-receive]');
 if(receive){
  const spool=filamentData.filaments.find(f=>f.id===Number(receive.dataset.filamentReceive));
  if(spool){if(window.ppFilamentQuick)window.ppFilamentQuick.open(spool.id);else flash('Rollenbuchung ist nicht geladen. Bitte Seite neu öffnen.',true);}
 }
});
for(const field of ['brand','material','color']){
 const input=$('filament-'+field);
 input.addEventListener('focus',()=>{closeFilamentSuggestions(field);showFilamentSuggestions(field);});
 input.addEventListener('input',()=>{
  closeFilamentSuggestions(field);showFilamentSuggestions(field);
  if(field==='brand'||field==='material'){
   // Manufacturer codes are tied to both the material AND the brand.
   // Clear only auto-managed codes, preserve explicit edits.
   if(!filamentManufacturerProtected)$('filament-manufacturer-code').value='';
   matchExactFilamentColor();
   filamentHexPreview();
  }
  updateFilamentDuplicate();
 });
 input.addEventListener('change',()=>{
  if(field==='brand'){
   const found=filamentSuggestions('brand').find(o=>normFilament(o.name)===normFilament(input.value));
   if(found)input.value=found.name;
  }
  if(field==='color')matchExactFilamentColor();
  updateFilamentDuplicate();
 });
 input.addEventListener('keydown',event=>{
  if(event.key==='Escape'){closeFilamentSuggestions();return;}
  if(event.key==='ArrowDown'&&!$('filament-'+field+'-options').hidden){
   event.preventDefault();$('filament-'+field+'-options').querySelector('button')?.focus();
  }
 });
}
$('filament-form').addEventListener('click',event=>{
 const option=event.target.closest('[data-suggest-field]');
 if(!option)return;
 const field=option.dataset.suggestField;
 const item=filamentSuggestOptions[field]?.[Number(option.dataset.suggestIndex)];
 if(item){applyFilamentSuggestion(field,item);$('filament-'+field).focus();closeFilamentSuggestions();}
});
$('filament-existing').addEventListener('click',()=>{
 const id=Number($('filament-existing').dataset.existingId);
 if(id){$('filament-editor').close();openFilamentEditor(id);}
});
$('filament-color-hex').addEventListener('input',()=>{filamentAutoHex=false;filamentHexProtected=true;filamentHexPreview('Manuell gewählter Farbcode');});
$('filament-manufacturer-code').addEventListener('input',()=>{filamentManufacturerProtected=true;filamentHexPreview();});
$('filament-internal-code').addEventListener('input',()=>filamentHexPreview());
$('filament-form').elements.price.addEventListener('input',event=>filamentPriceMask(event.target,event));
document.addEventListener('click',event=>{
 if(!event.target.closest('.filament-autocomplete'))closeFilamentSuggestions();
});
$('filament-form').addEventListener('submit',async event=>{
 event.preventDefault();
 if(filamentBusy)return;
 if($('filament-save').disabled)return;
 matchExactFilamentColor();
 updateFilamentDuplicate();
 if($('filament-save').disabled)return;
 const values=Object.fromEntries(new FormData(event.target).entries());
 if(values.color_type==='internal'&&$('filament-internal-code').dataset.auto==='true')values.internal_code='I-AUTO';
 const payload={action:'save',id:values.id?Number(values.id):null,brand:values.brand,color:values.color,material:values.material,color_hex:values.color_hex,stock_qty:Number(values.stock_qty),open_qty:Number(values.open_qty),price:values.price.trim(),purchase_url:values.purchase_url,internal_code:values.internal_code,manufacturer_code:values.manufacturer_code,notes:values.notes,spool_g:Number(values.spool_g),minimum_g:Number(values.minimum_g),alternative_ids:[...chosenFilamentAlternatives]};
 // Keep the editor visible on network errors so the entered values are not lost.
 const saved=await filamentAction(payload,$('filament-save'));
 if(saved){
  $('filament-editor').close();
  const color=(filamentData?.filaments||[]).find(f=>
   filamentUniqueIdentity(f.brand,f.material,f.color)===filamentUniqueIdentity(payload.brand,payload.material,payload.color));
  if(color)window.ppFilamentQuick?.resumeAfterColor?.(color.id);
 }
});


let chosenFilamentAlternatives=new Set();
function renderFilamentAlternatives(){
 const query=$('filament-alternative-search').value.trim().toLocaleLowerCase('de');
 const current=Number($('filament-id').value);
 const rows=(filamentData?.filaments||[]).filter(f=>f.id!==current&&(!query||[f.internal_code,f.color,f.brand,f.material].join(' ').toLocaleLowerCase('de').includes(query)));
 $('filament-alternative-options').innerHTML=rows.map(f=>'<label class="filament-alternative-option"><input type="checkbox" data-alternative-id="'+f.id+'" '+(chosenFilamentAlternatives.has(f.id)?'checked':'')+'><span>'+esc([f.internal_code,f.color,f.brand,f.material].filter(Boolean).join(' · '))+'</span></label>').join('')||'<small>Keine passende Farbe.</small>';
}
$('filament-alternative-search').addEventListener('input',renderFilamentAlternatives);
$('filament-alternative-options').addEventListener('change',event=>{
 const id=Number(event.target.dataset.alternativeId);if(!id)return;
 if(event.target.checked)chosenFilamentAlternatives.add(id);else chosenFilamentAlternatives.delete(id);
});

function updateProductionType(changed=true){
 const form=$('filament-form'),input=form.elements.internal_code;
 const internal=form.elements.color_type.value==='internal';
 if(internal){
  const saved=(filamentData?.filaments||[]).find(f=>String(f.id)===form.elements.id.value);
  const existing=saved&&isProductionFilament(saved);
  input.dataset.auto=String(!existing);
  input.value=existing?saved.internal_code:(filamentData?.next_internal_code||'Automatisch');
  input.readOnly=true;
  input.inputMode='text';input.removeAttribute('pattern');
  $('filament-code-hint').textContent=existing?'Interne Nummer bleibt erhalten.':'Voraussichtliche Nummer. Wird beim Speichern automatisch vergeben.';
 }else{
  const saved=(filamentData?.filaments||[]).find(f=>String(f.id)===form.elements.id.value);
  if(input.dataset.auto==='true'||input.value.startsWith('I-'))input.value=saved&&!isProductionFilament(saved)?(saved.internal_code||''):'';
  input.dataset.auto='false';
  input.readOnly=false;
  input.inputMode='decimal';input.setAttribute('pattern','[0-9]+([.,][0-9]+)?');
  $('filament-code-hint').textContent='Bestehende Nummern bleiben unverändert. Neue Sortimentsnummer selbst vergeben.';
 }
 if(changed)filamentHexPreview();
}
for(const radio of $('filament-form').querySelectorAll('[name="color_type"]'))radio.addEventListener('change',()=>updateProductionType());

let materialDetailId=null,materialDetailPeriod='all',materialDetailGeneration=0;
function materialDetailChart(history){
 const h=history.slice(0,40).reverse();
 if(h.length<2)return '<p class="hint">Für eine Preisentwicklung sind mindestens zwei Einkäufe erforderlich.</p>';
 const min=Math.min(...h.map(x=>x.cents)),max=Math.max(...h.map(x=>x.cents)),range=Math.max(max-min,100);
 const coords=h.map((x,i)=>[36+i*264/(h.length-1),105-(x.cents-min)*80/range]);
 const points=coords.map(p=>p.join(',')).join(' ');
 return '<svg class="material-price-chart" viewBox="0 0 320 140" role="img" aria-label="Einkaufspreise in chronologischer Reihenfolge"><line x1="36" x2="300" y1="105" y2="105" stroke="currentColor" opacity=".22"/><line x1="36" x2="300" y1="25" y2="25" stroke="currentColor" opacity=".15"/><text x="0" y="108" font-size="9" fill="currentColor">'+esc(filamentMoney(min))+'</text><text x="0" y="28" font-size="9" fill="currentColor">'+esc(filamentMoney(min+range))+'</text><polyline points="'+points+'" fill="none" stroke="#438b62" stroke-width="2.5"/>'+coords.map((p,i)=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="3" fill="#438b62"><title>'+esc(filamentMoney(h[i].cents))+'</title></circle>').join('')+'<text x="36" y="131" font-size="9" fill="currentColor">'+esc(new Date(h[0].created*1000).toLocaleDateString('de-DE'))+'</text><text x="300" y="131" text-anchor="end" font-size="9" fill="currentColor">'+esc(new Date(h[h.length-1].created*1000).toLocaleDateString('de-DE'))+'</text></svg>';
}
function materialDetailRows(rows){
 return rows.length?rows.map(r=>'<div class="material-detail-row"><span>'+esc(r.name)+'</span><b>'+r.jobs+' Drucke · '+Number(r.grams).toLocaleString('de-DE')+' g</b></div>').join(''):'<p class="hint">Keine eindeutig zugeordneten Druckdaten im Zeitraum.</p>';
}
async function loadMaterialDetail(){
 const gen=++materialDetailGeneration,id=materialDetailId,period=materialDetailPeriod;
 const box=$('material-detail-content');box.textContent='Statistik wird geladen …';
 document.querySelectorAll('[data-material-period]').forEach(b=>{b.classList.toggle('selected',b.dataset.materialPeriod===period);b.setAttribute('aria-pressed',String(b.dataset.materialPeriod===period));});
 try{
  const d=await api('filament-detail?id='+encodeURIComponent(id)+'&period='+period);
  if(gen!==materialDetailGeneration||!$('material-detail-dialog').open)return;
  const f=d.filament;
  const money=n=>n==null?'Keine Daten':filamentMoney(n);
  const kg=(f.stock_qty*f.spool_g/1000).toLocaleString('de-DE',{maximumFractionDigits:2});
  const metrics=[['Volle Rollen',f.stock_qty+' · '+kg+' kg'],['Angebrochen',String(f.open_qty)],['Verdruckt (Bambu)',d.history_start==null?'Keine Daten':Number(d.grams).toLocaleString('de-DE')+' g'],['Druckaufträge',d.history_start==null?'Keine Daten':String(d.jobs)],['Lagerwert (voll)',f.price_cents==null?'Keine Daten':money(f.price_cents*f.stock_qty)],['Reichweite',(filamentData?.filaments||[]).find(x=>x.id===f.id)?.bambu_reach_days!=null?'ca. '+Number((filamentData.filaments.find(x=>x.id===f.id)).bambu_reach_days).toLocaleString('de-DE')+' Tage':'Keine Prognose']];
  const prices=[['Letzter Einkauf',money(d.price_last_cents)],['Ø Einkauf',money(d.price_average_cents)],['Günstigster',money(d.price_min_cents)],['Teuerster',money(d.price_max_cents)]];
  const tiles=arr=>'<div class="material-detail-grid">'+arr.map(([k,v])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div>';
  box.innerHTML='<div class="material-detail-heading"><svg class="material-detail-swatch" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#353638"/><circle cx="32" cy="32" r="25" fill="'+esc(/^#[0-9a-f]{6}$/i.test(f.color_hex)?f.color_hex:'#888888')+'"/><circle cx="32" cy="32" r="10" fill="#353638"/><circle cx="32" cy="32" r="5" fill="#aaa"/></svg><div><h3>'+esc(f.color)+'</h3><p>'+esc([f.brand,f.material,f.internal_code].filter(Boolean).join(' · '))+'</p><p class="hint">'+esc([f.color_hex,f.manufacturer_code?'Hersteller '+f.manufacturer_code:''].filter(Boolean).join(' · '))+'</p></div></div>'+tiles(metrics)+'<p class="hint">Druckdaten aus eindeutig zugeordneten erfolgreichen Bambu-Aufträgen. Reichweite ist eine Schätzung, offene Rollen zu 50 %.</p><h3>Preisentwicklung</h3>'+tiles(prices)+materialDetailChart(d.history)+'<h3>Händlervergleich</h3>'+(d.vendors.length?d.vendors.map(v=>'<div class="material-detail-row"><span>'+esc(v.vendor)+' · '+v.quantity+' Rollen</span><b>'+esc(money(v.average_cents))+' Ø</b></div>').join(''):'<p class="hint">Noch keine dokumentierten Einkäufe.</p>')+'<h3>Einkaufshistorie ('+d.history_count+')</h3>'+(d.history.length?d.history.map(h=>'<div class="material-detail-row"><span>'+esc(h.vendor||'Händler nicht erfasst')+'<small>'+esc(h.ordered_on||new Date(h.created*1000).toLocaleDateString('de-DE'))+' · '+h.quantity+' Rollen</small></span><b>'+esc(money(h.total_cents))+' gesamt<small>'+esc(money(h.cents))+' je Rolle</small>'+(h.editable_receipt_id?'<button type="button" class="secondary small" data-price-correct="'+Number(h.editable_receipt_id)+'" data-price-old="'+Number(h.total_cents)+'">Preis bearbeiten</button>':'')+'</b></div>').join(''):'<p class="hint">Noch keine Einkäufe im Zeitraum.</p>')+'<h3>Meistgedruckte Modelle</h3>'+materialDetailRows(d.models)+'<h3>Drucker</h3>'+materialDetailRows(d.printers)+'<h3>Erfahrungen und Notizen</h3><p class="material-detail-notes">'+esc(f.notes||'Noch keine Notizen. Über Bearbeiten ergänzen.')+'</p>';
 }catch(e){if(gen===materialDetailGeneration)box.textContent=e.message||'Statistik nicht verfügbar.';}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-material-detail]');
 if(b){materialDetailId=Number(b.dataset.materialDetail);materialDetailPeriod='all';$('material-detail-dialog').showModal();loadMaterialDetail();}
 const p=e.target.closest('[data-material-period]');
 if(p){materialDetailPeriod=p.dataset.materialPeriod;loadMaterialDetail();}
});

let labelFilament=null,labelMatrix=null;
document.addEventListener('click',async event=>{
 const a=event.target.closest('a[data-auto-shop]');if(!a||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 event.preventDefault();const win=window.open('about:blank','_blank');if(!win){location.href=a.href;return;}
 try{win.opener=null;const result=await api('filament-shop-link',{id:Number(a.dataset.autoShop)});win.location.href=result.url||a.href;}catch{win.location.href=a.href;}
});
function renderMaterialLabel(){
 if(!labelFilament)return;
 const width=Number($('filament-label-width').value),height=Number($('filament-label-height').value);
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<15||height<15||width>200||height>200)return;
 const canvas=$('filament-label-preview');
 canvas.width=Math.round(width*203/25.4);canvas.height=Math.round(height*203/25.4);
 const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
 const m=Math.max(3,Math.round(Math.min(w,h)*.04)),b=Math.round(h*.23);
 ctx.fillStyle='#000';ctx.fillRect(m,m,w-2*m,b);ctx.fillRect(m,h-m-b,w-2*m,b);
 ctx.lineWidth=Math.max(2,m*.35);ctx.strokeStyle='#000';ctx.strokeRect(m,m,w-2*m,h-2*m);
 function line(value,y,maxSize,maxWidth,color){let size=maxSize;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;do{ctx.font='bold '+size+'px Arial,sans-serif';if(ctx.measureText(value).width<=maxWidth)break;size--;}while(size>5);ctx.fillText(value,w/2,y,maxWidth);}
 line('PRINT & PULSE',m+b/2,Math.floor(b*.63),w-4*m,'#fff');
 if(labelMatrix?.length){
  const n=labelMatrix.length,scale=Math.max(1,Math.floor(Math.min(w*.30,h*.48)/(n+8))),size=(n+8)*scale,x=w-m-size,y=Math.round((h-size)/2);
  ctx.fillStyle='#fff';ctx.fillRect(x,y,size,size);ctx.fillStyle='#000';
  for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(labelMatrix[r][c])ctx.fillRect(x+(c+4)*scale,y+(r+4)*scale,scale,scale);
  ctx.save();ctx.translate(-size/2,0);line(labelFilament.color,h*.43,Math.floor(h*.20),w-4*m-size,'#000');line(labelFilament.brand+' · '+labelFilament.material,h*.61,Math.floor(h*.09),w-4*m-size,'#000');ctx.restore();
 }else{
  line(labelFilament.color,h*.43,Math.floor(h*.22),w-4*m,'#000');line(labelFilament.brand+' · '+labelFilament.material,h*.61,Math.floor(h*.10),w-4*m,'#000');
 }
 line(labelFilament.internal_code||('ID '+labelFilament.id),h-m-b/2,Math.floor(b*.77),w-4*m,'#fff');
}
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-filament-label]');if(!button)return;
 labelFilament=(filamentData?.filaments||[]).find(f=>f.id===Number(button.dataset.filamentLabel));if(!labelFilament)return;
 try{const size=JSON.parse(localStorage.getItem('pp-material-label-size')||'null');if(size){$('filament-label-width').value=size[0];$('filament-label-height').value=size[1];}}catch{}
 labelMatrix=null;renderMaterialLabel();$('filament-label-dialog').showModal();
 const id=labelFilament.id;api('filament-label-qr?id='+encodeURIComponent(id)).then(result=>{if(labelFilament?.id===id){labelMatrix=result.matrix;renderMaterialLabel();}}).catch(()=>{});
});
for(const id of ['filament-label-width','filament-label-height'])$(id).addEventListener('input',renderMaterialLabel);
$('filament-label-form').addEventListener('submit',event=>{
 event.preventDefault();if(!labelFilament)return;renderMaterialLabel();
 try{localStorage.setItem('pp-material-label-size',JSON.stringify([Number($('filament-label-width').value),Number($('filament-label-height').value)]));}catch{}
 $('filament-label-preview').toBlob(blob=>{
  if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='PP-Filament-'+(labelFilament.internal_code||labelFilament.id)+'-'+labelFilament.color.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g,'-')+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 },'image/png');
});

$('filament-delete').addEventListener('click',async()=>{
 const id=Number($('filament-id').value);
 const f=filamentData?.filaments.find(x=>x.id===id);
 if(!f||!confirm(`Filament „${f.brand} · ${f.color}“ und alle vorgemerkten Einkaufsmengen wirklich löschen?`))return;
 const saved=await filamentAction({action:'delete',id},$('filament-delete'));
 if(saved)$('filament-editor').close();
});
setInterval(()=>{if(workspace==='filament'&&!document.hidden)loadFilaments();},30000);


const isH2D=name=>name==='H2D No1'||name==='H2D No2';
const masterPrinters=['H2D No1','H2D No2','P1S Old','P1S New','Snapmaker U1','X2D','A1','A1 mini','Prusa MK4'];
function toolSummary(p){
 const profiles=printTools.profiles.filter(r=>r.listing_id===p.id);
 const files=printTools.files.filter(r=>!r.is_history&&r.listing_id===p.id);
 const preferred=profiles.find(r=>r.variant_id===(selectedVariants.get(p.id)||'')&&r.printer==='H2D No1')||profiles.find(r=>r.variant_id===''&&r.printer==='H2D No1')||profiles[0];
 const colors=preferred?.colors||[];
 return '<div class="master-card-row"><button type="button" class="secondary small" data-master-open="'+esc(p.id)+'">▣ 3MF &amp; Farben'+(files.length?' · '+files.length:'')+'</button>'
  +(colors.length?'<div class="master-card-colors" title="'+esc(preferred.printer)+'">'+colors.map(f=>'<span class="master-chip" title="'+esc(f.slot+' · '+f.brand+' '+f.color)+'"><span class="filament-swatch" style="background:'+esc(f.hex)+'"></span><b>'+esc(f.code||f.color)+'</b></span>').join('')+'</div>':'')+'</div>';
}
function renderCatalog(){
 if(!model)return;
 const shell=$('catalog-rows');if(!shell)return;
 const search=$('catalog-search').value.trim().toLocaleLowerCase('de');
 const rows=model.products.filter(p=>p.state==='active'&&p.title.toLocaleLowerCase('de').includes(search));
 updateHTML(shell,rows.length?rows.map(p=>{
  const files=printTools.files.filter(f=>!f.is_history&&f.listing_id===p.id).length;
  const profiles=printTools.profiles.filter(f=>f.listing_id===p.id).length;
  const img=thumbnail(p.image);
  return '<article class="catalog-item" data-catalog-item="'+esc(p.id)+'">'+(img?'<img src="'+esc(img)+'" alt="" loading="lazy">':'<div class="catalog-placeholder">P+</div>')+
   '<div><b>'+esc(p.title)+'</b><small>'+files+' Masterdatei(en) · '+profiles+' Druckprofil(e)</small>'+
    '</div><button type="button" class="secondary small" data-master-open="'+esc(p.id)+'">3MF &amp; Belegung</button></article>';
 }).join(''):'<p class="hint">Kein aktives Produkt passt zur Suche.</p>');
}
let masterToolsLoading=false;
async function loadPrintTools(){
 if(masterToolsLoading)return;
 masterToolsLoading=true;
 let next;
 try{
  next=await api('print-tools');
  if(!Array.isArray(next.profiles)||!Array.isArray(next.files)){
   throw Error('Druckprofile-Antwort ist unvollständig.');
  }
 }catch(err){
  console.error('Druckprofile API:',err);
  flash('Druckprofile nicht abrufbar: '+err.message,true);
  masterToolsLoading=false;
  return;
 }
 // Keep the last valid snapshot intact if a redraw ever fails in a browser.
 printTools=next;
 masterToolsLoading=false;
 if(model){
  try{render();if(workspace==='models')window.ppTestManagement?.renderModels();}
  catch(err){
   console.error('Druckprofile Darstellung:',err);
   flash('Druckprofile geladen, aber Darstellung fehlgeschlagen: '+err.message,true);
  }
 }
}
function selectedMasterTarget(){
 return {listing_id:masterContext?.id||'',variant_id:$('master-variant').value,printer:$('master-printer').value};
}
function selectedUploadPrinterTargets(){
 const values=[...document.querySelectorAll('#master-upload-printers input[type="checkbox"]:checked')].map(i=>i.value);
 const allowed=masterPrinters;
 const choices=values.filter(value=>allowed.includes(value));
 if(!choices.length)throw Error('Wähle mindestens einen Drucker aus.');
 return choices;
}
function syncUploadPrinterTargets(){
 const current=$('master-printer').value;
 document.querySelectorAll('#master-upload-printers input[type="checkbox"]').forEach(input=>{
  input.checked=input.value===current;
 });
 $('master-upload-printers-status').textContent='';
}
async function distributeMasterFile(sourceId,printers,primary){
 const others=printers.filter(p=>p!==primary);
 if(!others.length)return '';
 const response=await masterUploadApi('master-clone',{file_id:sourceId,printers:others},120000);
 if(!response.ok||!Array.isArray(response.files))throw Error('3MF-Kopien konnten nicht bestätigt werden.');
 return ' Weitere Zuordnungen: '+response.files.map(item=>item.printer).join(', ')+
  '. Für diese Drucker unbedingt das Projekt im Slicer anpassen und freigeben.';
}
function findMasterProfile(){
 const x=selectedMasterTarget();
 return printTools.profiles.find(p=>p.listing_id===x.listing_id&&p.variant_id===x.variant_id&&p.printer===x.printer);
}
function masterU1Toolheads(existing=[]){
 const heads=Array.from({length:4},(_,i)=>({type:'toolhead',side:'t'+i,label:'Kopf T'+i,slots:[null]}));
 if(existing.every(s=>s.type==='toolhead')){
  for(const source of existing){
   const head=heads.find(h=>h.side===source.side);
   if(head)head.slots[0]=(source.slots||[])[0]||null;
  }
  return {heads,legacy:false};
 }
 // Previously stored U1 AMS colors are merely suggested, not auto-saved.
 const oldSlots=existing.flatMap(s=>s.slots||[]).filter(Boolean);
 heads.forEach((h,i)=>h.slots[0]=oldSlots[i]||null);
 return {heads,legacy:existing.length>0};
}
function masterSelectionChanged(){
 closeMasterPicker(false);
 const panel=$('master-color-editor-panel');if(panel){$('master-color-editor-home').appendChild(panel);panel.hidden=true;}
 masterColorEditFileId=null;
 $('master-source-side').hidden=!isH2D($('master-printer').value);
 $('master-upload-status').textContent='';
 $('master-profile-status').textContent='';
 syncUploadPrinterTargets();
 const existing=findMasterProfile();
 const isU1=$('master-printer').value==='Snapmaker U1';
 const savedSources=existing?JSON.parse(JSON.stringify(existing.sources)):[];
 const u1Data=isU1?masterU1Toolheads(savedSources):null;
 masterSources=isU1?u1Data.heads:savedSources;
 $('master-add-source').hidden=isU1;
 $('master-source-side').hidden=isU1||!isH2D($('master-printer').value);
 const u1Note=$('master-u1-note');
 u1Note.hidden=!isU1;
 if(isU1)u1Note.textContent=u1Data.legacy?
  'Alte AMS-Belegung erkannt. Die bisherigen Farben wurden zur Kontrolle auf T0–T3 verteilt. Bitte die Werkzeugköpfe prüfen und erst dann speichern. Die bisherige Zuordnung bleibt bis dahin erhalten.':
  'Snapmaker U1: vier unabhängige Werkzeugköpfe T0–T3, jeweils eine Filamentrolle. Kein AMS.';
 renderMasterSources();renderMasterFiles();
 const slots=masterSources.flatMap(s=>s.slots||[]);
 const filled=slots.filter(Boolean).length;
 $('master-colors-summary').textContent=filled?filled+' von '+slots.length+' Plätzen belegt':'Noch keine Farben zugeordnet';
}
async function openMasterEditor(id){
 const p=model?.products.find(p=>p.id===id);
 if(!p)return;
 masterContext=p;
 $('master-title').textContent=p.title;
 // A single geometry master is shared by all color variants unless the user explicitly chooses a special variant.
 $('master-variant').innerHTML='<option value="">Gemeinsame Masterdatei · alle Farbvarianten</option>'+
    (p.items||[]).map(i=>'<option value="'+esc(i.id)+'">Nur: '+esc(i.label)+'</option>').join('');
 $('master-printer').innerHTML=masterPrinters.map(name=>'<option value="'+esc(name)+'">'+esc(name==='X2D'?'Bambu X2D':name)+'</option>').join('');
 $('master-variant').value='';
 $('master-printer').value='H2D No1';
 $('master-editor').showModal();
 $('master-share-path').textContent=masterShareFolderUrl();
 void refreshMasterShareInbox();
 try{const [tool,spool]=await Promise.all([api('print-tools?listing_id='+encodeURIComponent(id)),api('filaments')]);
  printTools.profiles=[...printTools.profiles.filter(r=>r.listing_id!==id),...tool.profiles];
  printTools.files=[...printTools.files.filter(r=>r.listing_id!==id),...tool.files];
  printTools.component_links=[...(printTools.component_links||[]).filter(r=>r.listing_id!==id),...(tool.component_links||[])];
  printTools.order_master_defaults=[...(printTools.order_master_defaults||[]).filter(r=>r.listing_id!==id),...(tool.order_master_defaults||[])];
  filamentData=spool;
  masterSelectionChanged();
  $('master-upload-details').open=!printTools.files.some(f=>!f.is_history&&f.listing_id===id&&f.variant_id===''&&f.printer==='H2D No1');
 }catch(err){flash(err.message,true);}
}
function masterSwatchHex(value){
 return /^#[0-9a-f]{6}$/i.test(String(value||''))?value:'#c9d0c9';
}
function masterFilament(fid){
 return (filamentData?.filaments||[]).find(f=>String(f.id)===String(fid))||null;
}
function masterNozzleSide(s){return s?.side==='left'?'left':s?.side==='right'?'right':'unassigned';}
function masterNozzleLabel(side){return side==='left'?'Düse links':side==='right'?'Düse rechts':'Düse noch nicht zugeordnet';}
function masterSlotMarkup(fid,sourceIndex,slotIndex){
 const row=masterFilament(fid),name=row?row.color:fid?'Filament nicht mehr vorhanden':'Farbe wählen';
 const label=row?[(row.internal_code||row.manufacturer_code||''),row.color].filter(Boolean).join(' · '):'+ Farbe';
 const slotName=masterSources[sourceIndex]?.type==='toolhead'?'Filament':'Platz '+(slotIndex+1);
 const dot='<span class="master-insight-dot'+(row?'':' master-slot-empty')+'"'+(row?' style="background:'+esc(masterSwatchHex(row.color_hex))+'"':'')+'></span>';
 return '<div class="pp-palette-slot"><button type="button" class="pp-palette-chip" data-master-slot-open="'+slotIndex+'" data-master-source="'+sourceIndex+'" title="'+esc(name+' · '+slotName)+'" aria-label="'+esc(name)+' · '+slotName+' wählen">'+dot+'<span>'+esc(label)+'</span></button>'+
 (fid?'<button type="button" class="pp-palette-chip-remove" data-master-slot-clear="'+slotIndex+'" data-master-source="'+sourceIndex+'" aria-label="'+esc(name)+' entfernen" title="Farbe entfernen">×</button>':'')+'</div>';
}
function renderMasterSources(){
 updateHTML($('master-sources'),masterSources.length?masterSources.map((s,n)=>
 '<div class="pp-palette-source"><div class="pp-palette-source-top"><strong>'+esc(s.label)+'</strong>'+
 (isH2D($('master-printer').value)?'<select data-master-source-side="'+n+'" aria-label="Düse für '+esc(s.label)+' wählen"><option value=""'+(masterNozzleSide(s)==='unassigned'?' selected':'')+'>Düse zuordnen</option><option value="left"'+(masterNozzleSide(s)==='left'?' selected':'')+'>Düse links</option><option value="right"'+(masterNozzleSide(s)==='right'?' selected':'')+'>Düse rechts</option></select>':'')+
 ($('master-printer').value==='Snapmaker U1'?'':'<button type="button" class="text-button" data-master-remove="'+n+'">Quelle entfernen</button>')+'</div><div class="pp-palette-slots">'+s.slots.map((fid,j)=>masterSlotMarkup(fid,n,j)).join('')+'</div></div>').join(''):'<p class="hint">Noch keine Quelle. AMS, AMS HT oder externe Spule hinzufügen.</p>');
}
function masterPalettePreviewMarkup(file){
 const selected=selectedMasterTarget();
 const active=masterContext&&file.listing_id===selected.listing_id&&file.variant_id===selected.variant_id&&file.printer===selected.printer;
 const exact=(printTools.profiles||[]).find(p=>p.listing_id===file.listing_id&&p.variant_id===file.variant_id&&p.printer===file.printer);
 const profile=exact||(printTools.profiles||[]).find(p=>p.listing_id===file.listing_id&&!p.variant_id&&p.printer===file.printer);
 const sources=(active?masterSources:profile?.sources)||[];
 const sides=isH2D(file.printer)?['left','right','unassigned']:
  file.printer==='Snapmaker U1'?['t0','t1','t2','t3']:['unassigned'];
 const groups=sides.map(side=>({
  side,sources:sources.filter(s=>isH2D(file.printer)?masterNozzleSide(s)===side:
   file.printer==='Snapmaker U1'?s.side===side:side==='unassigned')
 })).filter(g=>g.sources.some(s=>s.slots.some(Boolean)));
 const swatch=hex=>'<span class="master-insight-dot" style="background:'+esc(masterSwatchHex(hex))+'"></span>';
 const previewGroups=groups.map(g=>'<div class="pp-palette-view-group"><div class="pp-palette-view-label">'+
  esc(isH2D(file.printer)?masterNozzleLabel(g.side):file.printer==='Snapmaker U1'?'Kopf '+g.side.toUpperCase():'Filamentquellen')+'</div>'+
  g.sources.map(s=>'<div class="pp-palette-view-source"><small>'+esc(s.label)+'</small><div class="master-insight-colors">'+
   s.slots.map((fid,slot)=>{
    if(!fid)return '';
    const f=masterFilament(fid);
    const caption=f?[(f.internal_code||f.manufacturer_code||''),f.color].filter(Boolean).join(' · '):'Filament nicht mehr vorhanden';
    const info=(f?.brand||'')+' · '+(f?.material||'')+' · Platz '+(slot+1);
    return '<span class="master-insight-color pp-palette-label-chip" data-master-preview-filament="'+esc(fid)+'" title="'+esc(caption+' · '+info)+'">'+
     swatch(f?.color_hex)+'<span>'+esc(caption)+'</span></span>';
   }).join('')+'</div></div>').join('')+'</div>').join('');
 // The raw 3MF already contains colors. Display them first, without
 // pretending that a slicer color uniquely identifies a stock filament.
 const originalRows=Array.isArray(file.insights?.filaments)?file.insights.filaments:[];
 const original=originalRows.map((row,i)=>{
  const name=[row.code,row.name].filter(Boolean).join(' · ')||'3MF-Farbe '+(i+1);
  const sideButtons=isH2D(file.printer)?[['left','Links'],['right','Rechts']]:
   file.printer==='Snapmaker U1'?['t0','t1','t2','t3'].map(v=>[v,v.toUpperCase()]):[['unassigned','Zuordnen']];
  const actions=active?'<div class="master-original-assign" role="group" aria-label="'+esc(name)+' zuordnen">'+
   sideButtons.map(([side,label])=>'<button type="button" class="secondary small" data-master-original-assign="'+i+
    '" data-master-original-side="'+esc(side)+'" data-master-original-file="'+esc(file.id)+'" title="'+esc(name+' · '+label)+'">'+label+'</button>').join('')+'</div>':'';
  return '<div class="master-original-row">'+swatch(row.color_hex)+'<span class="master-original-name">'+esc(name)+'</span>'+
   (Number.isFinite(row.grams)&&row.grams>0?'<small>'+Number(row.grams).toLocaleString('de-DE')+' g</small>':'')+
   actions+'</div>';
 }).join('');
 const assigned=sources.some(s=>(s.slots||[]).some(Boolean));
 const activePalette=assigned?previewGroups:
  '<p class="master-insight-missing">Noch keine Filamentbelegung gespeichert. Oben eine 3MF-Farbe zuordnen oder unten „+ Farbe suchen“ verwenden.</p>';
 return '<div class="master-insight-palette pp-palette-inline">'+
  (original?'<div class="master-original-box"><strong>Farben direkt aus der 3MF</strong>'+
   '<p>Farbe dem passenden Druckkopf zuweisen. Die konkrete Lagerfarbe wird eindeutig erkannt oder über die Suche ausgewählt.</p>'+
   '<div class="master-original-list">'+original+'</div></div>':
   '<p class="master-original-empty">In dieser 3MF wurden keine eindeutigen Originalfarben gefunden. Du kannst die Filamente manuell zuordnen.</p>')+
  '<div class="pp-palette-header"><strong>Deine Filament- und Düsenbelegung</strong>'+
  (active?'<div class="master-workflow-color-actions">'+
   '<button type="button" class="secondary small" data-master-color-add="'+esc(file.id)+'">+ Farbe suchen</button>'+
   '<button type="button" class="pp-palette-edit-button" data-master-color-edit="'+esc(file.id)+'" aria-expanded="'+(masterColorEditFileId===file.id)+'">'+
   (masterColorEditFileId===file.id?'Schließen':'AMS & Düsen bearbeiten')+'</button></div>':'')+'</div>'+
  '<div class="pp-palette-live-preview" data-master-palette-preview="'+esc(file.id)+'">'+activePalette+'</div>'+
  (active?'<div data-master-palette-mount="'+esc(file.id)+'"></div>':'')+'</div>';
}
function refreshMasterPalettePreview(){
 if(!masterColorEditFileId||!masterContext)return;
 const target=selectedMasterTarget();
 const file=printTools.files.find(f=>f.id===masterColorEditFileId)||
  (masterColorEditFileId==='profile'?{id:'profile',...target,insights:{filaments:[]}}:null);
 if(!file)return;
 const current=document.querySelector('[data-master-palette-preview="'+masterColorEditFileId+'"]');
 if(!current)return;
 const wrapper=document.createElement('div');
 wrapper.innerHTML=masterPalettePreviewMarkup(file);
 const updated=wrapper.querySelector('[data-master-palette-preview]');
 if(updated)updateHTML(current,updated.innerHTML);
}
window.masterPalettePreviewMarkup=masterPalettePreviewMarkup;
let masterPickerTarget=null;
function closeMasterPicker(returnFocus=true){
 masterColorFixTarget=null;
 $('master-color-correction').hidden=true;
 const target=masterPickerTarget;
 masterPickerTarget=null;
 $('master-filament-picker-overlay').hidden=true;
 if(returnFocus&&target){
  $('master-sources').querySelector('[data-master-source="'+target.source+'"][data-master-slot-open="'+target.slot+'"]')?.focus();
 }
}
function renderMasterPickerResults(){
 if(!masterPickerTarget)return;
 const q=String($('master-filament-search').value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const terms=q.split(/\s+/).filter(Boolean);
 const spools=(filamentData?.filaments||[]).filter(f=>{
  const haystack=[f.internal_code,f.manufacturer_code,f.brand,f.color,f.material,f.color_hex].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  return terms.every(term=>haystack.includes(term));
 }).sort((a,b)=>String(a.internal_code||'zzz').localeCompare(String(b.internal_code||'zzz'),'de',{numeric:true})||String(a.color||'').localeCompare(String(b.color||''),'de'));
 const selected=masterSources[masterPickerTarget.source]?.slots[masterPickerTarget.slot];
 $('master-filament-count').textContent=spools.length+' Farben';
 updateHTML($('master-filament-results'),'<button type="button" class="master-picker-choice master-picker-empty'+(!selected?' is-selected':'')+'" data-master-pick="" aria-pressed="'+(!selected)+'">'+
  '<span class="master-picker-color master-slot-empty"></span><span><strong>Nicht belegt</strong><small>Platz freilassen</small></span></button>'+
  spools.map(f=>'<div class="pp-picker-item"><button type="button" class="master-picker-choice'+(String(f.id)===String(selected)?' is-selected':'')+'" data-master-pick="'+esc(f.id)+'" aria-pressed="'+(String(f.id)===String(selected))+'">'+
   '<span class="master-picker-color" style="background:'+esc(masterSwatchHex(f.color_hex))+'"></span><span><strong>'+
   esc([(f.internal_code||f.manufacturer_code||''),f.color].filter(Boolean).join(' · '))+'</strong><small>'+
   esc([f.brand,f.material].filter(Boolean).join(' · '))+'</small>'+
   (f.manufacturer_code?'<small>Hersteller '+esc(f.manufacturer_code)+'</small>':'')+'</span></button>'+
   '<button type="button" class="pp-picker-fix" data-master-color-fix="'+esc(f.id)+'" aria-label="Farbmuster für '+esc(f.color)+' korrigieren" title="HEX-Farbmuster korrigieren">Farbton</button></div>').join('')+
  (!spools.length?'<p class="master-picker-no-results">Keine Farbe gefunden. Bitte Suchbegriff ändern oder die Farbe zuerst in der Filamentbibliothek anlegen.</p>':''));
}
let masterColorFixTarget=null;
function openMasterPicker(source,slot,search=''){
 if(!masterSources[source]||slot<0||slot>=masterSources[source].slots.length)return;
 masterColorFixTarget=null;$('master-color-correction').hidden=true;
 masterPickerTarget={source,slot};
 $('master-filament-picker-title').textContent=masterSources[source].label+' · '+(masterSources[source].type==='toolhead'?'Filament':'Platz '+(slot+1));
 $('master-filament-search').value=search;
 $('master-filament-picker-overlay').hidden=false;
 renderMasterPickerResults();
 $('master-filament-search').focus();
}

function masterSlicerMac(){
 return /Macintosh/.test(navigator.userAgent) && !('ontouchend' in document);
}
function masterSlicerUrl(file,slicer='bambu'){
 if(!file||!/^[a-f0-9]{24}$/.test(file.id)||!['bambu','orca','snapmaker','prusa'].includes(slicer))return '';
 const candidate=window.location.hostname.toLowerCase();
 const host=/^(10\.(\d{1,3}\.){2}\d{1,3}|192\.168\.(\d{1,3}\.)\d{1,3}|172\.(1[6-9]|2\d|3[01])\.(\d{1,3}\.)\d{1,3}|[a-z0-9-]+\.local)$/.test(candidate)?candidate:'';
 return 'printpulse3mf://'+slicer+'/'+file.id+(host?'?server='+encodeURIComponent(host):'');
}
function masterExistingPrinterMarkup(file){
 const assigned=new Set((Array.isArray(file.shared_printers)?file.shared_printers:[file.printer])
  .filter(name=>masterPrinters.includes(name)));
 assigned.add(file.printer);
 const chips=masterPrinters.map(printer=>{
  const linked=assigned.has(printer);
  return '<label class="master-shared-printer-tile'+(linked?' is-linked':'')+'">'+
   '<input type="checkbox" value="'+esc(printer)+'" data-master-share-file="'+esc(file.id)+'"'+
   (linked?' checked disabled':'')+' aria-label="'+esc(printer)+(linked?' bereits zugeordnet':' zuordnen')+'">'+
   '<span>'+esc(printer==='X2D'?'Bambu X2D':printer)+'</span></label>';
 }).join('');
 return '<details class="master-shared-printers"><summary>Auch auf anderen Druckern verwenden'+
  '<small>'+assigned.size+' von '+masterPrinters.length+' zugeordnet</small></summary>'+
  '<p>Weitere Drucker einfach anklicken – kein erneuter 3MF-Upload. Druckzeit und Grammzahl bleiben je Drucker getrennt.</p>'+
  '<div class="master-shared-printer-grid" role="group" aria-label="Zusätzliche Drucker für '+esc(file.filename)+'">'+chips+'</div>'+
  '<small>Grüne Häkchen sind bereits gespeichert. Drucker oben auswählen, um dessen Daten zu bearbeiten.</small>'+
  '<p class="master-inline-status" data-master-share-status="'+esc(file.id)+'" role="status"></p></details>';
}
function renderMasterFiles(){
 const panel=$('master-color-editor-panel'),home=$('master-color-editor-home');
 if(panel&&home&&panel.parentElement!==home)home.appendChild(panel);
 const x=selectedMasterTarget();
 const files=printTools.files.filter(f=>!f.is_history&&f.listing_id===x.listing_id&&f.printer===x.printer&&
   (f.variant_id===x.variant_id||(x.variant_id&&f.variant_id==='')));
 const history=printTools.files.filter(f=>f.is_history&&f.listing_id===x.listing_id&&f.printer===x.printer);
 const mac=masterSlicerMac();
 $('master-file-count').textContent=files.length===1?'1 Projektdatei':files.length+' Projektdateien';
 updateHTML($('master-files'),files.length?files.map((f,index)=>{
  const id=encodeURIComponent(f.id), stamp=new Date(f.created*1000).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
  const printerLabel=x.printer||'Drucker';
  const bambu='<a class="master-action master-action-'+(printerLabel==='Snapmaker U1'?'secondary':'primary')+'" data-master-slicer-file="'+esc(f.id)+'" href="'+esc(masterSlicerUrl(f,'bambu'))+'">In Bambu Studio öffnen</a>';
  const orca='<a class="master-action master-action-secondary" data-master-slicer-file="'+esc(f.id)+'" href="'+esc(masterSlicerUrl(f,'orca'))+'">In Orca öffnen</a>';
  const snap='<a class="master-action master-action-primary" data-master-slicer-file="'+esc(f.id)+'" href="'+esc(masterSlicerUrl(f,'snapmaker'))+'">In Snapmaker Orca öffnen</a>';
  const actions=mac?(printerLabel==='Snapmaker U1'?snap+bambu+orca:bambu+snap+orca):'';
  const download='<a class="master-file-download" href="api/master-download?id='+id+'" download>3MF herunterladen</a>';
  const base=printTools.files.find(other=>!other.is_history&&other.listing_id===f.listing_id&&
    other.variant_id===f.variant_id&&other.printer==='H2D No1');
  return '<article class="master-file master-project-card"><div class="master-project-top"><span class="master-project-icon" aria-hidden="true">3MF</span><div class="master-project-info"><div class="master-project-name">'+
   '<strong title="'+esc(f.filename)+'">'+esc(f.filename)+'</strong>'+
   '<span class="master-project-latest">Version '+(f.revision_no||1)+'</span>'+
   (f.variant_id===''?'<span class="master-project-latest">Alle Farben</span>':'')+
   (index===0?'<span class="master-project-latest">Aktuell</span>':'')+'</div>'+
   '<div class="master-project-meta"><span>'+esc(printerLabel)+'</span><span>'+esc(stamp)+'</span><span>'+(f.bytes/1048576).toFixed(1)+' MB</span></div></div>'+
   '<button type="button" class="master-delete" data-master-delete="'+esc(f.id)+'" title="3MF löschen" aria-label="'+esc(f.filename)+' löschen"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button></div>'+
   masterExistingPrinterMarkup(f)+
   '<section class="master-workflow-inner master-workflow-colors"><div class="master-workflow-heading"><span class="master-workflow-number">2</span><div><h3>Farben und Düsen zuordnen</h3><p>Originalfarben anklicken, Druckkopf zuordnen und bei Bedarf in deiner Filamentbibliothek suchen.</p></div></div>'+
   masterPalettePreviewMarkup(f)+'</section>'+
   '<section class="master-workflow-inner master-workflow-metrics"><div class="master-workflow-heading"><span class="master-workflow-number">3</span><div><h3>Gramm und Druckzeit</h3><p>Filamente aus Schritt 2 werden übernommen. Fehlende Mengen und Druckdauer ergänzen.</p></div></div>'+
   (typeof masterInsightsMarkup==='function'?masterInsightsMarkup(f,false,'',true,index===0):'')+'</section>'+
   (f.needs_review?'<p class="master-verify-warning">Für diesen Drucker prüfen: Die H2D hat neuere Projekteinstellungen oder die Datei wurde nur als Vorlage kopiert. Erst nach Anpassung im Slicer freigeben.</p>'+
    ((base&&['P1S Old','P1S New'].includes(f.printer))?
      '<button type="button" class="secondary small" data-master-sync="'+esc(f.id)+'" data-master-source="'+esc(base.id)+'">Kompatible H2D-Einstellungen übernehmen</button>':'')+
    '<button type="button" class="secondary small" data-master-verify="'+esc(f.id)+'">Druckerprofil im Slicer geprüft ✓</button>':'')+
   '<div class="master-project-actions">'+actions+download+'</div>'+
   (f.revision_no>1?'<details class="master-revision-history"><summary>Ältere Versionen ('+(f.revision_no-1)+')</summary>'+
    '<div class="master-revision-items">'+history.filter(h=>h.origin_id===f.id)
      .sort((a,b)=>b.revision_no-a.revision_no).map(h=>
     '<div><span>Version '+h.revision_no+' · gesichert</span>'+
      '<a href="api/master-download?id='+encodeURIComponent(h.id)+'" download>3MF herunterladen</a>'+
      '<button type="button" class="secondary small" data-master-restore="'+esc(h.id)+'" data-current-id="'+esc(f.id)+'">Wiederherstellen</button></div>').join('')+
    '</div></details>':'')+'</article>';
 }).join(''):'<div class="master-files-empty"><strong>Noch keine 3MF-Datei hinterlegt</strong><p>Lege dein fertig eingerichtetes Druckprojekt unter „Neue Masterdatei speichern“ ab. Alle im Projekt gespeicherten Einstellungen bleiben enthalten.</p>'+masterPalettePreviewMarkup({id:'profile',listing_id:x.listing_id,variant_id:x.variant_id,printer:x.printer,insights:{filaments:[]}})+'</div>');
 const mount=masterColorEditFileId?document.querySelector('[data-master-palette-mount="'+masterColorEditFileId+'"]'):null;
 if(panel){panel.hidden=!mount;if(mount)mount.appendChild(panel);}
}

async function deleteMasterFile(id){
 if(masterBusy)return;
 const file=printTools.files.find(f=>f.id===id);
 if(!file)return;
 if(!window.confirm('3MF-Datei „'+file.filename+'“ endgültig löschen?\n\nDie gespeicherte Datei und ihre Zuordnungen zu Bauteilen und Bestellungen werden entfernt.'))return;
 masterBusy=true;
 document.querySelectorAll('[data-master-delete]').forEach(b=>b.disabled=true);
 try{
  const result=await api('master-delete',{id});
  if(!result.ok)throw Error('Löschen wurde nicht bestätigt.');
  printTools.files=printTools.files.filter(f=>f.id!==id);
  printTools.component_links=(printTools.component_links||[]).filter(f=>f.file_id!==id);
  printTools.order_master_defaults=(printTools.order_master_defaults||[]).filter(f=>f.file_id!==id);
  renderMasterFiles();render();renderCatalog();
  flash('3MF-Datei gelöscht.');
 }catch(error){flash(error.message,true);}
 finally{
  masterBusy=false;
  document.querySelectorAll('[data-master-delete]').forEach(b=>b.disabled=false);
 }
}

async function saveMaster(){
 if(masterBusy||!masterContext)return;
 masterBusy=true;$('master-save').disabled=true;
 try{const next=await api('print-profile',{...selectedMasterTarget(),sources:masterSources});
  printTools.profiles=[...printTools.profiles.filter(r=>r.listing_id!==masterContext.id),...next.profiles];
  window.ppSyncMasterInsightForms?.();
  render();renderCatalog();renderMasterFiles();
  $('master-profile-status').textContent='✓ Filamentbelegung gespeichert.';
  $('master-profile-status').dataset.state='success';
  window.markDruckplanerDialogSaved?.('master-editor');
  flash('Filamentbelegung gespeichert.');
 }catch(err){flash(err.message,true);}
 finally{masterBusy=false;$('master-save').disabled=false;}
}

// Prevent an unresponsive Home Assistant ingress request from locking the
// upload dialog permanently at 0 %. Abort both the request and body read.
async function withMasterUploadTimeout(run,ms=12000){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),ms);
 try{return await run(controller.signal);}
 catch(error){
  if(controller.signal.aborted){
   const timeout=Object.assign(new Error('Keine Antwort vom Home-Assistant-Proxy innerhalb von '+Math.ceil(ms/1000)+' Sekunden.'),{code:'UPLOAD_TIMEOUT'});
   throw timeout;
  }
  throw error;
 }finally{clearTimeout(timer);}
}
const masterUploadApi=(path,body,ms=12000)=>
 withMasterUploadTimeout(signal=>api(path,body,signal),ms);

// Stream larger chunks and show the *bytes sent* while the server confirms
// them. Only server-acknowledged offsets count as safely stored.
function masterChunkRequest(uploadId,offset,body,onProgress){
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.open('POST','api/master-upload-chunk',true);
  xhr.withCredentials=true;
  xhr.timeout=25000;
  xhr.setRequestHeader('Content-Type','application/octet-stream');
  xhr.setRequestHeader('X-PP-Upload','1');
  xhr.setRequestHeader('X-PP-Upload-ID',uploadId);
  xhr.setRequestHeader('X-PP-Offset',String(offset));
  xhr.upload.onprogress=event=>{
   if(event.lengthComputable&&onProgress)onProgress(Math.min(event.loaded,body.size));
  };
  xhr.onerror=()=>reject(new Error('Netzwerkverbindung beim Dateiteil unterbrochen.'));
  xhr.onabort=()=>reject(Object.assign(new Error('Die Dateiübertragung wurde abgebrochen.'),{code:'UPLOAD_TIMEOUT'}));
  xhr.ontimeout=()=>reject(Object.assign(new Error('Home Assistant antwortet auf den Dateiteil nicht innerhalb von 25 Sekunden.'),{code:'UPLOAD_TIMEOUT'}));
  xhr.onload=()=>{
   const raw=xhr.responseText||'';
   let data;
   try{data=JSON.parse(raw);}
   catch{
    const html=/<(?:!doctype|html|head|body)/i.test(raw);
    const detail=html?'Der Home-Assistant-Proxy hat den Dateiteil abgewiesen.':
     'Unerwartete Antwort vom Druckplaner.';
    reject(Object.assign(new Error(detail+' HTTP '+xhr.status+'.'),{status:xhr.status}));
    return;
   }
   if(xhr.status<200||xhr.status>=300||!data?.ok){
    reject(Object.assign(new Error((data?.error||'Dateiteil nicht angenommen.')+' HTTP '+xhr.status+'.'),{status:xhr.status}));
    return;
   }
   resolve(data);
  };
  try{xhr.send(body);}
  catch(error){reject(error);}
 });
}
async function uploadMaster(){
 if(masterBusy||!masterContext)return;
 const file=$('master-upload-input').files[0];
 const status=$('master-upload-status');
 const progress=$('master-upload-progress');
 if(!file||!file.name.toLowerCase().endsWith('.3mf')||file.size<4){
  status.textContent='Bitte eine gültige .3mf-Datei auswählen.';status.dataset.state='error';return;
 }
 if(file.size>100*1024*1024){
  status.textContent='Maximal 100 MB pro Datei.';status.dataset.state='error';return;
 }
 let printers;
 try{printers=selectedUploadPrinterTargets();}
 catch(error){status.textContent=error.message;status.dataset.state='error';return;}
 const selected=selectedMasterTarget();
 const target={...selected,printer:printers.includes(selected.printer)?selected.printer:printers[0]};
 const signature=JSON.stringify([target.listing_id,target.variant_id,printers,file.name,file.size,file.lastModified]);
 masterBusy=true;$('master-upload').disabled=true;
 progress.hidden=false;progress.value=0;progress.max=file.size;
 status.dataset.state='pending';
 let stored=false;
 try{
  // Keep a failed session in memory so the next click continues instead of
  // creating a second master version. Filenames stay UTF-8 in JSON, not URLs.
  if(!masterUploadPending||masterUploadPending.signature!==signature){
   status.textContent='Bereite sichere Übertragung vor …';
   const started=await masterUploadApi('master-upload-start',{...target,filename:file.name,size:file.size});
   if(!started.ok||!started.upload_id)throw Error('Upload konnte nicht gestartet werden.');
   masterUploadPending={signature,id:started.upload_id,chunkSize:started.chunk_size||2*1024*1024};
  }
  const session=masterUploadPending;
  let state=await masterUploadApi('master-upload-state?id='+encodeURIComponent(session.id));
  let offset=state.offset;
  let chunkSize=session.chunkSize;
  if(!Number.isInteger(offset)||offset<0||offset>file.size)throw Error('Ungültiger Übertragungsstand. Bitte Datei erneut auswählen.');
  progress.value=offset;
  while(offset<file.size){
   const end=Math.min(offset+chunkSize,file.size);
   const body=file.slice(offset,end);
   let delivered=false;
   for(let attempt=1;attempt<=4&&!delivered;attempt++){
    status.textContent='3MF wird übertragen: '+Math.floor(offset/file.size*100)+' % · '+(offset/1048576).toFixed(1)+' von '+(file.size/1048576).toFixed(1)+' MB';
    try{
     const result=await masterChunkRequest(session.id,offset,body,sent=>{
       const bytes=Math.min(file.size,offset+sent);
       progress.value=bytes;
       status.textContent='An Home Assistant gesendet: '+Math.floor(bytes/file.size*100)+
        ' % · '+(bytes/1048576).toFixed(1)+' von '+(file.size/1048576).toFixed(1)+
        ' MB · Speicherbestätigung folgt';
      });
     if(!Number.isInteger(result.offset)||result.offset<=offset||result.offset>file.size)
      throw Error('Ungültige Bestätigung für den Dateiteil.');
     offset=result.offset;
     delivered=true;
    }catch(err){
     progress.value=offset;
     // A timed-out request may nevertheless have been written. Always
     // re-read the acknowledged offset before retrying to avoid duplicates.
     try{
      const recovered=await masterUploadApi('master-upload-state?id='+encodeURIComponent(session.id));
      if(Number.isInteger(recovered.offset)&&recovered.offset>offset&&recovered.offset<=file.size){
       offset=recovered.offset;delivered=true;break;
      }
     }catch(recoverError){console.warn('3MF-Uploadstand nicht lesbar:',recoverError);}
     // A timeout can happen even when the proxy never replies with 413.
     // Reduce request size so upload continues without manual intervention.
     if((err.status===413||err.code==='UPLOAD_TIMEOUT')&&chunkSize>16*1024){
      chunkSize=Math.max(16*1024,Math.floor(chunkSize/2));
      session.chunkSize=chunkSize;
      status.textContent='Keine Antwort für diesen Dateiteil. Ich versuche automatisch '+Math.round(chunkSize/1024)+' KB …';
      delivered=true;
      break;
     }
     if(attempt===4)throw Error(err.message+' Der Upload wurde angehalten und kann mit derselben Datei fortgesetzt werden.');
     status.textContent='Übertragungsfehler – neuer Versuch '+(attempt+1)+' von 4 …';
     await new Promise(resolve=>setTimeout(resolve,attempt*500));
    }
   }
   progress.value=offset;
  }
  status.textContent='100 % übertragen · 3MF-Archiv wird geprüft und gespeichert …';
  const data=await masterUploadApi('master-upload-finish',{upload_id:session.id},60000);
  if(!data.ok||!data.id)throw Error('Speicherbestätigung unvollständig. Bitte die Dateiliste prüfen.');
  stored=true;
  masterUploadPending=null;
  let multiMessage='';
  try{multiMessage=await distributeMasterFile(data.id,printers,target.printer);}
  catch(copyError){multiMessage=' Weitere Druckerzuordnungen fehlgeschlagen: '+copyError.message+' Bitte nicht erneut hochladen, sondern die Dateiliste prüfen.';}
  progress.value=file.size;
  $('master-upload-input').value='';
  printTools.files=[{id:data.id,...target,filename:file.name,bytes:data.bytes||file.size,created:Math.floor(Date.now()/1000)},...printTools.files.filter(f=>f.id!==data.id)];
  status.textContent='✓ 3MF vollständig geprüft und sicher gespeichert.'+multiMessage;
  status.dataset.state='success';
  try{renderMasterFiles();render();renderCatalog();}
  catch(error){console.warn('Master-3MF-Anzeige:',error);}
  try{
   const tool=await masterUploadApi('print-tools?listing_id='+encodeURIComponent(target.listing_id),undefined,12000);
   if(!Array.isArray(tool.files))throw Error('Dateiliste unvollständig.');
   printTools.files=[...printTools.files.filter(r=>r.listing_id!==target.listing_id),...tool.files];
   printTools.component_links=[...(printTools.component_links||[]).filter(r=>r.listing_id!==target.listing_id),...(tool.component_links||[])];
   printTools.order_master_defaults=[...(printTools.order_master_defaults||[]).filter(r=>r.listing_id!==target.listing_id),...(tool.order_master_defaults||[])];
   renderMasterFiles();render();renderCatalog();
  }catch(error){
   console.warn('3MF-Datei gespeichert, aber Dateiliste nicht neu ladbar:',error);
   status.textContent='✓ Datei ist abgelegt. Nur die Aktualisierung der Dateiliste ist fehlgeschlagen. Beim erneuten Öffnen prüfen, nicht nochmals hochladen.';
   status.dataset.state='warning';
  }
 }catch(err){
  console.error('3MF-Upload:',err);
  status.textContent=stored?'✓ Datei abgelegt. Die Anzeige konnte nicht aktualisiert werden.':
   'Upload noch nicht abgeschlossen: '+err.message+' '+(masterUploadPending?'Zum Fortsetzen erneut auf „Datei sicher ablegen“ klicken.':'');
  status.dataset.state=stored?'warning':'error';
 }finally{masterBusy=false;$('master-upload').disabled=false; if(stored||!masterUploadPending)progress.hidden=true;}
}


let masterShareInbox=[];
function masterShareFolderUrl(){
 const hostname=window.location.hostname||'homeassistant.local';
 return 'smb://'+hostname+'/share/print-pulse/3mf-eingang';
}
async function copyMasterShareFolder(){
 const path=masterShareFolderUrl();
 try{
  await navigator.clipboard.writeText(path);
  flash('Ordneradresse kopiert. Im Finder mit ⌘ K öffnen und 3MF hineinkopieren.');
 }catch{
  window.prompt('Im Finder mit ⌘ K verbinden:',path);
 }
}
async function refreshMasterShareInbox(){
 const status=$('master-share-status');
 const select=$('master-share-file');
 const refresh=$('master-share-refresh');
 const importButton=$('master-share-import');
 const previous=select.value;
 refresh.disabled=true;
 importButton.disabled=true;
 status.textContent='3MF-Eingangsordner wird gelesen …';
 status.dataset.state='pending';
 try{
  const data=await masterUploadApi('master-share-inbox',undefined,12000);
  if(!Array.isArray(data.files))throw Error('Ungültige Dateiliste vom Eingangsordner.');
  masterShareInbox=data.files;
  select.innerHTML=data.files.length?data.files.map(f=>
   '<option value="'+esc(f.filename)+'">'+esc(f.filename)+' · '+(f.bytes/1048576).toFixed(1)+' MB</option>'
  ).join(''):'<option value="">Noch keine 3MF-Datei im Eingangsordner</option>';
  if(data.files.some(f=>f.filename===previous))select.value=previous;
  importButton.disabled=!data.files.length||masterBusy;
  status.textContent=data.files.length?data.files.length+' 3MF-Datei(en) verfügbar. Datei auswählen und übernehmen.':
   'Noch keine 3MF gefunden. Im Finder eine 3MF in den Eingangsordner kopieren und anschließend „Dateiliste aktualisieren“ wählen.';
  status.dataset.state=data.files.length?'success':'warning';
 }catch(error){
  masterShareInbox=[];
  select.innerHTML='<option value="">Dateiliste momentan nicht verfügbar</option>';
  status.textContent='Eingangsordner nicht erreichbar: '+error.message;
  status.dataset.state='error';
 }finally{refresh.disabled=false;}
}
async function importMasterFromShare(){
 if(masterBusy||!masterContext)return;
 const filename=$('master-share-file').value;
 const status=$('master-share-status');
 if(!masterShareInbox.some(f=>f.filename===filename)){
  status.textContent='Bitte zuerst eine 3MF aus dem Eingangsordner auswählen.';
  status.dataset.state='error';
  return;
 }
 let printers;
 try{printers=selectedUploadPrinterTargets();}
 catch(error){status.textContent=error.message;status.dataset.state='error';return;}
 const selected=selectedMasterTarget();
 const target={...selected,printer:printers.includes(selected.printer)?selected.printer:printers[0]};
 masterBusy=true;
 $('master-share-import').disabled=true;
 $('master-share-refresh').disabled=true;
 status.textContent='3MF wird direkt im Home Assistant geprüft und übernommen …';
 status.dataset.state='pending';
 let saved=false;
 try{
  const result=await masterUploadApi('master-share-import',{...target,filename},120000);
  if(!result.ok||!result.id)throw Error('Keine Bestätigung der lokalen Speicherung.');
  saved=true;
  let multiMessage='';
  try{multiMessage=await distributeMasterFile(result.id,printers,target.printer);}
  catch(copyError){multiMessage=' Weitere Druckerzuordnungen nicht abgeschlossen: '+copyError.message+'. Bitte nicht erneut importieren.';}
  printTools.files=[{id:result.id,...target,filename,bytes:result.bytes,created:Math.floor(Date.now()/1000)},...printTools.files.filter(f=>f.id!==result.id)];
  status.textContent='✓ '+filename+' übernommen. Die Quelldatei bleibt im Eingangsordner.'+multiMessage;
  status.dataset.state='success';
  window.markDruckplanerDialogSaved?.('master-editor');
  renderMasterFiles();renderCatalog();render();
  try{
   const tool=await masterUploadApi('print-tools?listing_id='+encodeURIComponent(target.listing_id),undefined,12000);
   if(!Array.isArray(tool.files))throw Error('Dateiliste unvollständig.');
   printTools.files=[...printTools.files.filter(f=>f.listing_id!==target.listing_id),...tool.files];
   printTools.component_links=[...(printTools.component_links||[]).filter(f=>f.listing_id!==target.listing_id),...(tool.component_links||[])];
   printTools.order_master_defaults=[...(printTools.order_master_defaults||[]).filter(f=>f.listing_id!==target.listing_id),...(tool.order_master_defaults||[])];
   renderMasterFiles();renderCatalog();render();
  }catch(error){
   console.warn('3MF gespeichert, Liste nicht aktualisiert:',error);
   status.textContent='✓ Datei sicher übernommen. Nur das Nachladen der Liste ist fehlgeschlagen. Nicht nochmals importieren.';
   status.dataset.state='warning';
  }
 }catch(error){
  status.textContent=saved?'✓ Datei übernommen. Anzeige konnte nicht aktualisiert werden.':
   'Übernahme nicht abgeschlossen: '+error.message;
  status.dataset.state=saved?'warning':'error';
 }finally{
  masterBusy=false;
  $('master-share-import').disabled=!masterShareInbox.length;
  $('master-share-refresh').disabled=false;
 }
}
async function copyMasterPath(){
 if(!masterContext)return;
 const path='\\\\homeassistant\\share\\print-pulse\\masterdateien\\'+masterContext.id+'\\'+$('master-printer').value.replace(/[^a-zA-Z0-9_-]/g,'-');
 try{await navigator.clipboard.writeText(path);flash('Netzwerkordner-Pfad kopiert. In Windows-Explorer einfügen.');}
 catch{window.prompt('Diesen Pfad im Windows-Explorer öffnen:',path);}
}
// Resolve the current catalog renderer at event time: components-ui.js
// overrides renderCatalog after this script runs to include preproduction controls.
$('catalog-search').addEventListener('input',()=>renderCatalog());
for(const box of ['products','catalog-rows'])$(box).addEventListener('click',event=>{
 const b=event.target.closest('[data-master-open]');if(b)openMasterEditor(b.dataset.masterOpen);
});
// A click on an unassigned printer immediately creates its independent
// assignment and opens that printer's 3MF time/gram editor.
$('master-files').addEventListener('change',async event=>{
 const checkbox=event.target.closest('input[data-master-share-file]');
 if(!checkbox||!checkbox.checked||masterBusy||!masterContext)return;
 const fileId=checkbox.dataset.masterShareFile,printer=checkbox.value;
 const source=printTools.files.find(f=>f.id===fileId&&!f.is_history);
 if(!source||source.listing_id!==masterContext.id||!masterPrinters.includes(printer))return;
 const status=checkbox.closest('.master-shared-printers')?.querySelector('[data-master-share-status]');
 masterBusy=true;checkbox.disabled=true;
 if(status){status.textContent=printer+' wird zugeordnet …';status.dataset.state='pending';}
 try{
  const result=await masterUploadApi('master-clone',{file_id:fileId,printers:[printer]},120000);
  if(!result.ok||!result.files?.some(f=>f.printer===printer))throw Error('Druckerzuordnung nicht bestätigt.');
  const next=await masterUploadApi('print-tools?listing_id='+encodeURIComponent(masterContext.id),undefined,12000);
  if(!Array.isArray(next.files)||!Array.isArray(next.profiles))throw Error('Zuordnung gespeichert, aber die Dateiliste konnte nicht geladen werden.');
  printTools.files=[...printTools.files.filter(f=>f.listing_id!==masterContext.id),...next.files];
  printTools.profiles=[...printTools.profiles.filter(p=>p.listing_id!==masterContext.id),...next.profiles];
  window.markDruckplanerDialogSaved?.('master-editor');
  $('master-printer').value=printer;
  masterSelectionChanged();
  renderCatalog();render();
  flash('3MF für '+printer+' zugeordnet. Jetzt Gramm und Druckzeit eintragen.');
 }catch(error){
  if(status){status.textContent=error.message;status.dataset.state='error';}
  checkbox.checked=false;checkbox.disabled=false;
  flash('3MF-Zuordnung: '+error.message,true);
 }finally{masterBusy=false;}
});
$('master-printer').addEventListener('change',masterSelectionChanged);
$('master-variant').addEventListener('change',masterSelectionChanged);
function markMasterColorsDirty(){
 refreshMasterPalettePreview();
 window.ppSyncMasterInsightForms?.();
 $('master-profile-status').textContent='Belegung geändert · bitte speichern.';
 $('master-profile-status').dataset.state='pending';
}
$('master-files').addEventListener('click',event=>{
 const b=event.target.closest('[data-master-color-edit]');if(!b)return;
 const id=b.dataset.masterColorEdit;
 masterColorEditFileId=masterColorEditFileId===id?null:id;
 renderMasterFiles();
});
// Assign recognized 3MF colors to a physical nozzle / toolhead.
// An unambiguous stock match can be used directly; otherwise open the
// existing searchable filament picker rather than guessing a material.
function masterOriginalStockMatch(row){
 const filaments=filamentData?.filaments||[];
 const unique=filter=>{const matches=filaments.filter(filter);return matches.length===1?matches[0]:null;};
 const id=Number(row?.filament_id);
 if(Number.isSafeInteger(id)&&id>0){
  const exact=unique(f=>Number(f.id)===id);if(exact)return exact;
 }
 const code=String(row?.code||'').trim().toLowerCase();
 if(code){
  const exact=unique(f=>[f.internal_code,f.manufacturer_code].some(x=>String(x||'').trim().toLowerCase()===code));
  if(exact)return exact;
 }
 const name=String(row?.name||'').trim().toLowerCase();
 if(name){
  const exact=unique(f=>String(f.color||'').trim().toLowerCase()===name);
  if(exact)return exact;
 }
 const hex=String(row?.color_hex||'').trim().toLowerCase();
 if(/^#[0-9a-f]{6}$/.test(hex))return unique(f=>String(f.color_hex||'').toLowerCase()===hex);
 return null;
}
function masterOriginalDestination(side){
 const printer=$('master-printer').value;
 if(printer==='Snapmaker U1'){
  const source=masterSources.findIndex(s=>s.type==='toolhead'&&s.side===side);
  return source<0?null:{source,slot:0};
 }
 const source=masterSources.findIndex(s=>(!isH2D(printer)||masterNozzleSide(s)===side)&&
  (s.slots||[]).some(fid=>!fid));
 if(source>=0)return {source,slot:masterSources[source].slots.findIndex(fid=>!fid)};
 if(masterSources.length>=12)return null;
 const type=isH2D(printer)&&side==='left'?'ams_ht':'ams';
 const label=(type==='ams_ht'?'AMS HT ':'AMS ')+(masterSources.filter(s=>s.type===type).length+1);
 masterSources.push({type,side:isH2D(printer)?side:'',label,slots:Array(type==='ams'?4:1).fill(null)});
 return {source:masterSources.length-1,slot:0};
}
$('master-files').addEventListener('click',event=>{
 const add=event.target.closest('[data-master-color-add]');
 const original=event.target.closest('[data-master-original-assign]');
 if(!add&&!original)return;
 const fileId=add?.dataset.masterColorAdd||original?.dataset.masterOriginalFile;
 const file=(printTools.files||[]).find(f=>String(f.id)===fileId);
 if(!file||file.listing_id!==selectedMasterTarget().listing_id||file.printer!==$('master-printer').value)return;
 masterColorEditFileId=file.id;
 const index=original?Number(original.dataset.masterOriginalAssign):-1;
 const row=index>=0?file.insights?.filaments?.[index]:null;
 const side=original?.dataset.masterOriginalSide||
  ($('master-printer').value==='Snapmaker U1'?'t0':isH2D($('master-printer').value)?'left':'unassigned');
 const dest=masterOriginalDestination(side);
 if(!dest){flash('Kein freier Filamentplatz. Bitte Quellenbelegung prüfen.',true);return;}
 const match=row?masterOriginalStockMatch(row):null;
 if(match){
  masterSources[dest.source].slots[dest.slot]=Number(match.id);
  markMasterColorsDirty();renderMasterFiles();
  flash('3MF-Farbe zugeordnet. Filamentbelegung noch speichern.');
 }else{
  renderMasterSources();renderMasterFiles();
  const suggested=String(row?.name||'');
  openMasterPicker(dest.source,dest.slot,/^(generic|pla|petg|abs|tpu)/i.test(suggested)?'':suggested);
 }
});

$('master-add').addEventListener('click',()=>{
 if($('master-printer').value==='Snapmaker U1')return;
 const type=$('master-source-type').value;
 if(masterSources.length>=12){flash('Maximal 12 Filamentquellen.',true);return;}
 const label=type==='ams'?'AMS ':type==='ams_ht'?'AMS HT ':'Externe Spule ';
 const side=isH2D($('master-printer').value)?$('master-source-side').value:'';
 masterSources.push({type,side,label:label+(masterSources.filter(s=>s.type===type).length+1),slots:Array(type==='ams'?4:1).fill(null)});
 renderMasterSources();markMasterColorsDirty();
});
$('master-sources').addEventListener('click',event=>{
 const slot=event.target.closest('[data-master-slot-open]');
 if(slot){openMasterPicker(Number(slot.dataset.masterSource),Number(slot.dataset.masterSlotOpen));return;}
 const clear=event.target.closest('[data-master-slot-clear]');
 if(clear){masterSources[Number(clear.dataset.masterSource)].slots[Number(clear.dataset.masterSlotClear)]=null;renderMasterSources();markMasterColorsDirty();return;}
 const b=event.target.closest('[data-master-remove]');if(!b)return;
 if($('master-printer').value==='Snapmaker U1')return;
 masterSources.splice(Number(b.dataset.masterRemove),1);
 for(const type of ['ams','ams_ht','external'])masterSources.filter(s=>s.type===type).forEach((s,i)=>s.label=(type==='ams'?'AMS ':type==='ams_ht'?'AMS HT ':'Externe Spule ')+(i+1));
 renderMasterSources();markMasterColorsDirty();
});
$('master-sources').addEventListener('change',event=>{
 const b=event.target.closest('[data-master-source-side]');if(!b)return;
 masterSources[Number(b.dataset.masterSourceSide)].side=b.value;markMasterColorsDirty();
});
$('master-filament-search').addEventListener('input',renderMasterPickerResults);
$('master-color-correction-hex').addEventListener('input',()=>{
 $('master-color-correction-value').textContent=$('master-color-correction-hex').value.toUpperCase();
});
$('master-color-correction-cancel').addEventListener('click',()=>{
 masterColorFixTarget=null;$('master-color-correction').hidden=true;
});
$('master-color-correction-save').addEventListener('click',async()=>{
 if(masterColorFixTarget===null)return;
 const id=masterColorFixTarget,hex=$('master-color-correction-hex').value;
 const button=$('master-color-correction-save');button.disabled=true;
 try{
  const result=await api('filament',{action:'color_hex',id,color_hex:hex});
  const updated=result?.filaments?.find(f=>Number(f.id)===id);
  if(!updated||updated.color_hex.toLowerCase()!==hex.toLowerCase())throw Error('Neue Farbe nicht bestätigt.');
  filamentData=result;
  (printTools.filaments_library||[]).filter(f=>Number(f.id)===id).forEach(f=>f.hex=updated.color_hex);
  (printTools.profiles||[]).forEach(p=>(p.colors||[]).filter(f=>Number(f.id)===id).forEach(f=>f.hex=updated.color_hex));
  masterColorFixTarget=null;$('master-color-correction').hidden=true;
  renderMasterPickerResults();renderMasterSources();refreshMasterPalettePreview();
  if(typeof renderCatalog==='function')renderCatalog();
  flash('Farbmuster für '+updated.color+' gespeichert.');
 }catch(err){flash('Farbmuster nicht gespeichert: '+err.message,true);}
 finally{button.disabled=false;}
});
$('master-filament-picker-overlay').addEventListener('click',event=>{
 if(event.target.id==='master-filament-picker-overlay'||event.target.closest('[data-master-picker-close]')){closeMasterPicker();return;}
 const fix=event.target.closest('[data-master-color-fix]');
 if(fix){
  const filament=masterFilament(fix.dataset.masterColorFix);
  if(!filament)return;
  masterColorFixTarget=Number(filament.id);
  $('master-color-correction-title').textContent='Farbmuster korrigieren: '+(filament.internal_code?filament.internal_code+' · ':'')+filament.color;
  $('master-color-correction-hex').value=masterSwatchHex(filament.color_hex);
  $('master-color-correction-value').textContent=$('master-color-correction-hex').value.toUpperCase();
  $('master-color-correction').hidden=false;
  return;
 }
 const chosen=event.target.closest('[data-master-pick]');
 if(!chosen||!masterPickerTarget)return;
 const {source,slot}=masterPickerTarget;
 masterSources[source].slots[slot]=chosen.dataset.masterPick?Number(chosen.dataset.masterPick):null;
 closeMasterPicker(false);
 renderMasterSources();
 markMasterColorsDirty();
 $('master-sources').querySelector('[data-master-source="'+source+'"][data-master-slot-open="'+slot+'"]')?.focus();
});
$('master-editor').addEventListener('keydown',event=>{
 if(event.key==='Escape'&&!$('master-filament-picker-overlay').hidden){
  event.preventDefault();event.stopPropagation();closeMasterPicker();
 }
},true);
$('master-editor').addEventListener('close',()=>closeMasterPicker(false));
$('master-save').addEventListener('click',saveMaster);
$('master-share-folder').addEventListener('click',copyMasterShareFolder);
$('master-share-refresh').addEventListener('click',refreshMasterShareInbox);
$('master-share-import').addEventListener('click',importMasterFromShare);
$('master-share-file').addEventListener('change',()=>{$('master-share-import').disabled=!$('master-share-file').value||masterBusy;});
$('master-upload').addEventListener('click',uploadMaster);
$('master-files').addEventListener('click',async event=>{
 const restore=event.target.closest('[data-master-restore]');
 if(restore){
  if(!window.confirm('Alte 3MF als neue aktuelle Version übernehmen? Die bisherige Version bleibt in der Historie erhalten.'))return;
  restore.disabled=true;
  try{
   await api('master-restore',{history_id:restore.dataset.masterRestore,current_id:restore.dataset.currentId});
   const tool=await api('print-tools?listing_id='+encodeURIComponent(masterContext.id));
   printTools.files=[...printTools.files.filter(f=>f.listing_id!==masterContext.id),...tool.files];
   renderMasterFiles();renderCatalog();render();
   flash('Frühere 3MF als neue Version wiederhergestellt. Druckerprofil prüfen.');
  }catch(err){flash(err.message,true);}
  finally{restore.disabled=false;}
  return;
 }
 const sync=event.target.closest('[data-master-sync]');
 if(sync){
  const payload={source_id:sync.dataset.masterSource,target_id:sync.dataset.masterSync};
  sync.disabled=true;
  try{
   const preview=await api('master-sync-settings',{...payload,action:'preview'});
   const entries=Object.entries(preview.changes||{});
   if(!entries.length){
    flash('Keine eindeutig kompatiblen geänderten Einstellungen gefunden. Bitte Projekt im Slicer prüfen.');
    return;
   }
   const labels={wall_loops:'Wandlinien',top_shell_layers:'Obere Schichten',
    bottom_shell_layers:'Untere Schichten',sparse_infill_density:'Infill'};
   const message=entries.map(([key,value])=>(labels[key]||key)+': '+value.old+' → '+value.new).join('\n');
   if(!window.confirm('Diese gemeinsamen Einstellungen von der H2D übernehmen?\n\n'+message+
    '\n\nDrucker- und Filamentprofile bleiben unverändert. Danach P1S im Slicer prüfen.'))return;
   const applied=await api('master-sync-settings',{...payload,action:'apply'});
   if(!applied.ok||!applied.applied)throw Error('Einstellungen konnten nicht übernommen werden.');
   const tool=await api('print-tools?listing_id='+encodeURIComponent(masterContext.id));
   printTools.files=[...printTools.files.filter(f=>f.listing_id!==masterContext.id),...tool.files];
   renderMasterFiles();renderCatalog();
   flash('Gemeinsame Einstellungen übernommen. Neue P1S-Dateiversion gespeichert. Bitte im Slicer prüfen und freigeben.');
  }catch(err){flash(err.message,true);}
  finally{sync.disabled=false;}
  return;
 }
 const verify=event.target.closest('[data-master-verify]');
 if(verify){
  const id=verify.dataset.masterVerify;
  if(!window.confirm('Hast du dieses Projekt im passenden Druckerprofil gesliced und die Druckeinstellungen kontrolliert?'))return;
  try{
   await api('master-verify',{file_id:id});
   const tool=await api('print-tools?listing_id='+encodeURIComponent(masterContext.id));
   printTools.files=[...printTools.files.filter(f=>f.listing_id!==masterContext.id),...tool.files];
   renderMasterFiles();renderCatalog();
   flash('Druckerprojekt als geprüft markiert.');
  }catch(err){flash(err.message,true);}
  return;
 }
 const remove=event.target.closest('[data-master-delete]');
 if(remove){deleteMasterFile(remove.dataset.masterDelete);return;}
 const link=event.target.closest('[data-master-slicer-file]');
 if(!link||!masterSlicerMac())return;
 const id=link.dataset.masterSlicerFile;
 if(!/^[a-f0-9]{24}$/.test(id)){event.preventDefault();flash('Ungültige Masterdatei-ID.',true);return;}
 // Open the immutable project directly from the mounted HA Samba /share.
 // No background download is triggered. macOS may require a one-time
 // share login; unavailable shares fall back to a local file picker.
 $('master-slicer-status').textContent='Die gespeicherte Projektdatei wird über das Home-Assistant-Netzlaufwerk geöffnet. Falls die Verbindung noch fehlt, richte einmalig die Samba-Freigabe ein.';
});
$('master-copy-path').addEventListener('click',copyMasterPath);
$('master-upload-input').addEventListener('change',()=>{masterUploadPending=null;$('master-upload-status').textContent='';$('master-upload-progress').hidden=true;});



// Printer monitor: all six monitored production printers, with explicit Shelly power-on only.
// full status details and persistent HA entity selection in the Drucker tab.
const monitorPrinters=['H2D No1','H2D No2','P1S Old','P1S New','Snapmaker U1','X2D'];
const monitorFields=[
 ['status','Druckstatus (erforderlich)'],['progress','Fortschritt (%)'],['remaining','Restzeit'],
 ['filename','Aktuelle Druckdatei'],['bed','Heizbett (°C)'],['nozzle','Düse (°C)'],
 ['nozzle_left','Düse links (H2D)'],['nozzle_right','Düse rechts (H2D)'],
 ['chamber','Bauraum (°C)'],['layer','Aktuelle Schicht'],['total_layers','Gesamtschichten'],
 ['stage','Druckphase'],['active_tray','Aktives AMS-Fach'],
 ['head0','Snapmaker Kopf T0'],['head1','Snapmaker Kopf T1'],
 ['head2','Snapmaker Kopf T2'],['head3','Snapmaker Kopf T3'],
 ['ams1','AMS Platz 1'],['ams2','AMS Platz 2'],['ams3','AMS Platz 3'],['ams4','AMS Platz 4']
];
const printerStateLabels={
 setup:'Nicht verbunden',offline:'Offline',printing:'Druckt',paused:'Pausiert',
 finished:'Fertig',idle:'Bereit',error:'Störung',preparing:'Vorbereitung',unknown:'Status unklar'
};
const printerFallback=()=>monitorPrinters.map(id=>({
 id,name:id==='Snapmaker U1'?id:'Bambu '+id,configured:false,state:'setup',
 progress:null,remaining_seconds:null,temps:{},layers:{},ams:[],filename:null
}));
function printerRows(){const reported=new Map((printerLive?.printers||[]).map(p=>[p.id,p]));return printerFallback().map(p=>reported.get(p.id)||p);}
function printerRemaining(seconds){
 if(seconds===null||seconds===undefined||!Number.isFinite(Number(seconds)))return 'Restzeit offen';
 const mins=Math.round(Number(seconds)/60);
 if(mins<60)return mins+' min';
 return Math.floor(mins/60)+' h '+String(mins%60).padStart(2,'0')+' min';
}
function printerGauge(p,compact=false){
 const progress=Number.isFinite(p.progress)?Math.max(0,Math.min(100,p.progress)):null;
 const tone=p.state==='error'?'var(--red)':p.state==='finished'?'var(--gold)':p.state==='printing'?'var(--green)':p.state==='paused'?'#bb914f':'#b6bcb6';
 const display=progress===null?'–':progress+'%';
 const fill=progress===null?0:progress;
 const klass=compact?'printer-gauge compact':'printer-gauge';
 return '<div class="'+klass+'" role="img" aria-label="'+esc(p.name+': '+(printerStateLabels[p.state]||'Unbekannt')+', '+(progress===null?'kein Fortschritt verfügbar':display))+'" style="--printer-progress:'+fill+'%;--printer-tone:'+tone+'"><span>'+esc(display)+'</span></div>';
}
function printerLine(label,value){
 return '<div class="printer-metric"><span>'+esc(label)+'</span><strong>'+esc(value===null||value===undefined||value===''?'–':String(value))+'</strong></div>';
}
function printerTemp(t){return Number.isFinite(t)?t.toLocaleString('de-DE',{maximumFractionDigits:1})+' °C':'–';}
const connectImages={'P1S Old':'p1s-old.png','P1S New':'p1s-new.png','H2D No1':'h2d.png','H2D No2':'h2d.png','Snapmaker U1':'u1.png','X2D':'x2d.png','A1':'a1.png'};
function renderConnectPower(reading){
 const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
 const chip=(value,unit,icon,estimated=false)=>{
  const available=valid(value);
  const tone=!available||value===0?'neutral':estimated?'estimate':'live';
  const display=available?(estimated?'≈ ':'')+value.toLocaleString('de-DE',{maximumFractionDigits:unit==='W'?1:3})+' '+unit:'– '+unit;
  const hint=!available?'Kein aktueller Messwert':estimated?'Berechneter Ersatzwert aus Watt / 230 V':'Direkt vom Shelly gemessen';
  return '<span class="pp-connect-power-chip '+tone+'" title="'+esc(hint)+'"><span aria-hidden="true">'+icon+'</span>'+esc(display)+'</span>';
 };
 return '<span class="pp-connect-power">'+chip(reading?.watts,'W','ϟ')+
  chip(reading?.amps,'A','⌁',reading?.amps_source==='calculated')+'</span>';
}
const ppPrinterStarting=new Map();
function renderConnectCard(p){
 const offline=['offline','setup','unknown'].includes(p.state);
 const connected=printerLive?.connected===true;
 if(!offline||((ppPrinterStarting.get(p.id)||0)<=Date.now()))ppPrinterStarting.delete(p.id);
 const starting=connected&&offline&&ppPrinterStarting.has(p.id);
 const canStart=connected&&offline&&p.switch_state==='off';
 const state=starting?'Startet …':connected&&offline&&p.switch_state==='on'?'Keine Verbindung':printerStateLabels[p.state]||'Status unklar';
 const powerUnavailable=connected&&offline&&p.switch_state!=='on'&&p.switch_state!=='off';
 const powerAlreadyOn=connected&&offline&&p.switch_state==='on'&&!starting;
 const powerAction=offline;
 const active=['printing','paused','preparing'].includes(p.state);
 const online=!['offline','setup','unknown'].includes(p.state);
 const progress=active&&Number.isFinite(p.progress)?Math.max(0,Math.min(100,p.progress)):null;
 const layers=p.layers||{};
 const layer=active&&layers.layer!=null&&layers.total_layers!=null?String(layers.layer)+'/'+String(layers.total_layers):'';
 const image=connectImages[p.id];
 const bed=online&&Number.isFinite(p.temps?.bed)?'Bett: '+printerTemp(p.temps.bed):'';
 return '<div class="pp-connect-tile'+(powerAction?' has-power-control':'')+'"><button type="button" class="pp-connect-card '+esc(p.state)+'" data-connect-printer="'+esc(p.id)+'" aria-label="'+esc(p.id+', '+state+', Details öffnen')+'">'+
 '<span class="pp-connect-picture"><svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="12" y="6" width="40" height="51" rx="3"/><rect x="17" y="12" width="30" height="35" rx="2"/><path d="M20 40h24M32 17v12m-5 0h10M20 51h9"/></svg>'+
 (image?'<img src="/local/print-pulse-farm/'+image+'" alt="" loading="lazy">':'')+'</span>'+
 '<span class="pp-connect-info"><strong>'+esc(p.id)+'</strong>'+
 (bed?'<small>'+esc(bed)+'</small>':'')+'<span class="pp-connect-state">'+esc(state)+'</span>'+
 (active?'<span class="pp-connect-meta"><span>'+esc(progress===null?'–':progress+'%')+'</span><span>'+esc(layer)+'</span><span>'+esc(printerRemaining(p.remaining_seconds))+'</span></span>'+
 (progress!==null?'<span class="pp-connect-track" role="progressbar" aria-label="Druckfortschritt" aria-valuenow="'+progress+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+progress+'%"></span></span>':'')+
 (p.filename?'<span class="pp-connect-file" title="'+esc(p.filename)+'">'+esc(p.filename)+'</span>':''):'')+'</span>'+renderConnectPower(p.power)+'</button>'+
 (powerAction?'<button type="button" class="pp-connect-start" data-printer-power-on="'+esc(p.id)+'" aria-label="'+esc(p.id+' einschalten')+'"'+(starting?' disabled aria-busy="true"':powerAlreadyOn?' disabled title="Shelly ist bereits eingeschaltet"':!connected?' disabled title="Home Assistant nicht erreichbar"':powerUnavailable?' data-power-config="true" title="Shelly-Zuordnung prüfen"':'')+'><span aria-hidden="true">'+(starting?'':'⏻')+'</span> '+(starting?'Startet …':powerAlreadyOn?'Shelly bereits an':!connected?'HA nicht erreichbar':powerUnavailable?'Shelly zuordnen':'Einschalten')+'</button>':'')+'</div>';
}

function renderFarmLoad(){
 const d=printerLive?.connected?printerLive.power_summary:null;
 const number=v=>typeof v==='number'&&Number.isFinite(v);
 const count=number(d?.device_count)?d.device_count:0;
 const fmt=(v,n)=>number(v)?v.toLocaleString('de-DE',{maximumFractionDigits:n}):'–';
 const bar=(label,value,unit,max,warn,red,detail,complete,forceRed=false)=>{
  const available=number(value),tone=forceRed?'critical':!available?'unknown':value>=red?'critical':value>=warn?'warning':complete?'normal':'unknown';
  const position=available?Math.max(0,Math.min(100,value/max*100)):0;
  const w=Math.min(100,warn/max*100),r=Math.min(100,red/max*100);
  return '<article class="pp-farm-meter '+tone+'"><div class="pp-farm-meter-head"><span>'+esc(label)+'</span><strong>'+esc(fmt(value,unit==='A'?2:1)+' '+unit)+'</strong></div>'+
   '<div class="pp-farm-meter-track" role="meter" aria-label="'+esc(label)+'" aria-valuemin="0" aria-valuemax="'+max+'"'+(available?' aria-valuenow="'+Math.max(0,Math.min(max,value))+'"':' aria-valuetext="Keine Messdaten"')+' style="--warn:'+w+'%;--red:'+r+'%">'+(available?'<i style="left:'+position+'%"></i>':'')+'</div>'+
   '<div class="pp-farm-meter-ticks"><span>0</span><span style="left:'+w+'%">'+esc(fmt(warn,0))+'</span><span style="left:'+r+'%">'+esc(fmt(red,0))+'</span><span>'+esc(max+' '+unit)+'</span></div><small>'+esc(detail)+'</small></article>';
 };
 const wattsWarn=number(d?.warning_w)?d.warning_w:2500,wattsRed=number(d?.critical_w)?d.critical_w:3200;
 const wattsMax=Math.max(3680,Math.ceil(wattsRed*1.18/100)*100);
 const ampCount=(d?.amps_real_count||0)+(d?.amps_estimated_count||0);
 const coverage=(n)=>count?n+'/'+count+' Messwerte':'Keine Messwerte';
 const detailW=coverage(d?.watts_measured||0);
 const detailA=coverage(ampCount)+(d?.amps_estimated_count?' · teilweise berechnet':'')+' · Summe der Geräte';
 const detailT=(d?.overheat?'Überhitzungsmeldung · ':'')+(d?.hottest?'Wärmster: '+d.hottest+' · ':'')+coverage(d?.temperature_count||0);
 updateHTML($('pp-farm-load'),bar('Gesamtleistung',d?.watts,'W',wattsMax,wattsWarn,wattsRed,detailW,count>0&&d.watts_measured===count)+bar('Stromstärke',d?.amps,'A',18,12,14,detailA,count>0&&ampCount===count&&!d?.amps_estimated_count)+bar('Shelly-Temperatur',d?.temperature,'°C',100,55,75,detailT,count>0&&d.temperature_count===count,!!d?.overheat)+'<p class="pp-farm-load-note">Alle aktiv zugeordneten Shellys · Stromsumme ist keine direkte Messung am Stromkreis. Fehlende Messwerte werden nicht als 0 gewertet.</p>');
}

function renderPrinterMonitor(){
 const rows=printerRows();
 renderFarmLoad();
 updateHTML($('printer-connect-grid'),rows.map(renderConnectCard).join(''));
 updateHTML($('printer-strip-row'),rows.map(p=>{
  const status=printerStateLabels[p.state]||'Unbekannt';
  const subtitle=p.state==='printing'||p.state==='paused'?printerRemaining(p.remaining_seconds):status;
  return '<button type="button" class="printer-mini '+esc(p.state)+'" data-printer-focus="'+esc(p.id)+'" aria-label="'+esc(p.name+', '+status)+
   '"><b class="printer-mini-name">'+esc(p.id)+'</b>'+printerGauge(p,true)+'<span class="printer-mini-state">'+esc(status)+'</span><small>'+esc(subtitle)+'</small></button>';
 }).join(''));
 const issue=printerLive?.error;
 $('printer-connection').textContent=printerLive?
  (printerLive.connected?'Verbindung zu Home Assistant aktiv · Statusabfrage alle 20 Sekunden':
   'Home Assistant nicht erreichbar: '+(issue||'Status unbekannt')+' · Es werden keine alten Werte angezeigt.') :
  'Druckerstatus wird geladen …';
 updateHTML($('printer-detail-grid'),rows.map(p=>{
  const state=printerStateLabels[p.state]||'Unbekannt';
  const active=p.state==='printing'||p.state==='paused'||p.state==='preparing';
  const temps=p.temps||{},layers=p.layers||{};
  const t=p.id==='Snapmaker U1'?
     [['Kopf T0',temps.head0],['Kopf T1',temps.head1],['Kopf T2',temps.head2],['Kopf T3',temps.head3],['Heizbett',temps.bed]]:
     [['Düse',temps.nozzle],['Düse links',temps.nozzle_left],['Düse rechts',temps.nozzle_right],['Heizbett',temps.bed],['Bauraum',temps.chamber]];
  const visible=t.filter(([key,v])=>v!==null&&v!==undefined||(p.id==='Snapmaker U1'&&key.includes('Kopf')));
  const slots=(p.ams||[]).filter(Boolean);
  return '<article class="printer-panel '+esc(p.state)+'" data-printer-panel="'+esc(p.id)+'">'+
   '<div class="printer-panel-head"><div><span class="eyebrow">'+(p.id==='Snapmaker U1'?'SNAPMAKER':'BAMBU LAB')+'</span><h3>'+esc(p.id)+'</h3></div>'+
   '<span class="printer-status-pill '+esc(p.state)+'">'+esc(state)+'</span></div>'+
   '<div class="printer-panel-top">'+printerGauge(p)+'<div class="printer-panel-main">'+
   '<b>'+esc(active?printerRemaining(p.remaining_seconds):p.state==='finished'?'Druck abgeschlossen':state)+'</b>'+
   '<span>'+esc(p.filename&&p.state!=='offline'?p.filename:p.configured?'Keine aktuelle Druckdatei':'Bitte Sensoren zuordnen')+'</span>'+
   (p.stage?'<small>Phase: '+esc(p.stage)+'</small>':'')+
   (p.active_tray?'<small>Aktives AMS: '+esc(p.active_tray)+'</small>':'')+'</div></div>'+
   '<div class="printer-metrics">'+
   printerLine('Schichten',layers.layer!=null&&layers.total_layers!=null?layers.layer+' / '+layers.total_layers:layers.layer!=null?layers.layer:'–')+
   visible.map(([label,value])=>printerLine(label,printerTemp(value))).join('')+
   '</div>'+
   (Object.keys(p.diagnostics||{}).length?'<details><summary>Geräte- und AMS-Zustände</summary>'+Object.entries(p.diagnostics).map(([label,value])=>printerLine(label,value==='on'?'Ja':value==='off'?'Nein':'–')).join('')+'</details>':'')+
   (slots.length?'<div class="printer-trays"><b>AMS-Belegung</b><div class="printer-tray-grid">'+slots.map((slot,i)=>
    '<span class="printer-tray">'+(slot.color?'<i class="printer-tray-swatch" style="background:'+esc(slot.color)+'"></i>':'')+
    '<small>'+(i+1)+' · '+esc(slot.name)+(slot.material?' · '+esc(slot.material):'')+'</small></span>').join('')+'</div></div>':'')+
   '<div class="printer-panel-footer"><button type="button" class="secondary small" data-printer-config="'+esc(p.id)+'">'+
   (p.configured?'Sensorzuordnung bearbeiten':'Sensoren zuordnen')+'</button>'+
   (p.state==='setup'?'<small>'+(p.id.startsWith('P1S')&&(printerLive?.candidates||[]).some(c=>c.model==='P1S')?'P1S einmal zuordnen':'Kein Druckstatus erkannt · HA-Integration prüfen')+'</small>':'')+'</div></article>';
 }).join(''));
 applySinglePrinterFilter();
 const extra=$('printer-no2-extra');
 if(extra){
  const card=$('printer-detail-grid').querySelector('[data-printer-panel="H2D No2"]');
  extra.innerHTML=card?card.outerHTML:'';
 }
}
async function loadPrinters(force=false){
 if(printerLoading||document.hidden)return;
 printerLoading=true;
 try{printerLive=await api('printers'+(force?'?refresh=1':''));renderPrinterMonitor();}
 catch(err){printerLive={connected:false,error:err.message,printers:printerRows().map(p=>({...p,state:p.configured?'offline':'setup',progress:null,remaining_seconds:null,power:null}))};renderPrinterMonitor();}
 finally{printerLoading=false;}
 if(typeof renderPriorityUI==='function'&&model)renderPriorityUI();
}
function printerAutofill(){
 if(!printerConfigId)return;
 let count=0;
 const fields=[...document.querySelectorAll('#printer-config-fields input[data-printer-field]')];
 const prefix=printerConfigId==='H2D No2'?/(?:h2d_no_?2|h2d no2|h2d_0948bb521500938)/i:printerConfigId==='H2D No1'?/^(?!.*(?:h2d_no_?2|h2d no2|h2d_0948bb521500938)).*h2d/i:printerConfigId==='A1 mini'?/(?:a1_mini|a1mini|a1 mini)/i:
  printerConfigId==='Snapmaker U1'?/(?:snapmaker|(?:^|_)u1(?:_|$))/i:
  printerConfigId==='P1S Old'?/(?:p1s.*old|p1s old)/i:
   printerConfigId==='P1S New'?/(?:p1s.*new|p1s new)/i:
   printerConfigId==='X2D'?/(?:^|[_.\s])x2d(?:$|[_.\s])/i:/(?:^|[_.\s])a1(?:$|[_.\s])/i;
 const aliases={
  status:['print_status','print_state'],progress:['print_progress','progress'],
  remaining:['remaining_time','time_remaining'],filename:['gcode_file','gcode_filename','filename','task_name'],
  nozzle:['nozzle_temperature','nozzle_temp'],nozzle_left:['left_nozzle_temperature','left_nozzle_temp'],
  nozzle_right:['right_nozzle_temperature','right_nozzle_temp'],bed:['bed_temperature','bed_temp'],
  chamber:['chamber_temperature','chamber_temp'],layer:['current_layer'],total_layers:['total_layer'],
  stage:['current_stage'],active_tray:['active_tray'],
  head0:['tool0_temperature','extruder_temperature','toolhead_0_temp'],
  head1:['tool1_temperature','extruder1_temperature','toolhead_1_temp'],
  head2:['tool2_temperature','extruder2_temperature','toolhead_2_temp'],
  head3:['tool3_temperature','extruder3_temperature','toolhead_3_temp'],
  ams1:['tray_1'],ams2:['tray_2'],ams3:['tray_3'],ams4:['tray_4']
 };
 for(const input of fields){
  if(input.value)continue;
  const endings=aliases[input.dataset.printerField]||[];
  const matches=printerEntities.filter(e=>prefix.test(e.id+' '+e.name) &&
    endings.some(term=>e.id.includes(term)||e.name.toLowerCase().replace(/\s+/g,'_').includes(term)));
  if(matches.length===1){input.value=matches[0].id;count++;}
 }
 $('printer-config-info').textContent=count?count+' passende Sensoren vorgeschlagen. Bitte Zuordnung prüfen.':
  'Keine eindeutigen Vorschläge. Bei zwei P1S bitte jeden Sensor manuell dem richtigen Gerät zuweisen.';
}

function availablePrinterCandidates(id){
 const model=id.startsWith('P1S')?'P1S':id;
 const used=new Set(Object.entries(printerLive?.bindings||{}).filter(([name,b])=>name!==id&&b?.status).map(([name,b])=>b.status));
 const configured=printerLive?.bindings?.[id]?.status;
 return (printerLive?.candidates||[]).filter(c=>c.model===model&&(!used.has(c.id)||c.id===configured));
}
function fillPrinterCandidate(candidate){
 if(!candidate)return;
 document.querySelectorAll('#printer-config-fields [data-printer-field]').forEach(input=>{
  input.value=candidate.entities?.[input.dataset.printerField]||'';
 });
 $('printer-config-info').textContent='Sensoren dieses Druckers übernommen. Jetzt auf „Zuordnung speichern“ klicken.';
}
function showPrinterCandidates(id,saved){
 const candidates=availablePrinterCandidates(id);
 const found=candidates.find(c=>c.id===saved.status);
 if(found){
  updateHTML($('printer-match'),'<div class="printer-match-ok"><strong>✓ Drucker erkannt</strong><span>'+esc(found.label)+'</span><small>Die Zuordnung ist gespeichert. Keine Sensoreingabe nötig.</small></div>');
  return;
 }
 if(!candidates.length){
  updateHTML($('printer-match'),'<div class="printer-match-warning"><strong>Kein Druckstatus-Sensor gefunden</strong><span>Home Assistant hat für '+esc(id)+' derzeit keinen erkennbaren Druckstatus. AMS-, Strom- oder Temperatur-Sensoren allein reichen nicht. Bitte die eigentliche Bambu-Lab- bzw. Snapmaker-U1-Integration in Home Assistant prüfen.</span></div>');
  return;
 }
 const isP1s=id.startsWith('P1S');
 const single=candidates.length===1&&!isP1s;
 updateHTML($('printer-match'),'<label class="printer-match-choice"><strong>'+(single?'Drucker gefunden':'Welches Gerät ist '+esc(id)+'?')+'</strong><select id="printer-device-choice"><option value="">Bitte auswählen …</option>'+
 candidates.map(c=>'<option value="'+esc(c.id)+'" '+(single?'selected':'')+'>'+esc(c.label+' · '+c.id)+'</option>').join('')+'</select><small>'+
 (isP1s?'Beide P1S müssen einmal anhand ihrer Gerätekennung Old/New zugeordnet werden.':'Die Sensoren dieses Druckers werden automatisch übernommen.')+
 '</small></label>');
 if(single)fillPrinterCandidate(candidates[0]);
}
$('printer-match').addEventListener('change',event=>{
 if(event.target.id!=='printer-device-choice')return;
 const c=availablePrinterCandidates(printerConfigId).find(c=>c.id===event.target.value);
 if(c)fillPrinterCandidate(c);
});

async function openPrinterConfig(id){
 if(!monitorPrinters.includes(id))return;
 printerConfigId=id;
 $('printer-config-title').textContent=id+' · HA-Sensoren';
 $('printer-config-dialog').showModal();
 const saved=printerLive?.bindings?.[id]||{};
 const relevant=monitorFields.filter(([field])=>id==='Snapmaker U1'?
  !['nozzle_left','nozzle_right','chamber'].includes(field):
  !['head0','head1','head2','head3'].includes(field));
 const quickFields=['status','progress','remaining','filename'];
 const fieldInput=([field,label])=>
  '<label>'+esc(label)+'<input type="text" spellcheck="false" autocomplete="off" maxlength="170" data-printer-field="'+esc(field)+'" list="printer-entity-options" placeholder="sensor.…" value="'+esc(saved[field]||'')+'"></label>';
 updateHTML($('printer-config-fields'),
  '<details class="printer-manual-fields"><summary>Manuelle Sensorzuordnung (nur bei Bedarf)</summary><div class="printer-config-quick">'+
  relevant.filter(([field])=>quickFields.includes(field)).map(fieldInput).join('')+
  '</div><details><summary>Weitere Sensoren (Temperaturen, AMS und Druckköpfe) – optional</summary>'+
  '<div class="printer-advanced-fields">'+relevant.filter(([field])=>!quickFields.includes(field)).map(fieldInput).join('')+'</div></details></details>');
 document.querySelectorAll('#printer-config-fields [data-printer-field]').forEach(input=>{input.value=saved[input.dataset.printerField]||'';});
 showPrinterCandidates(id,saved);
 $('printer-config-info').textContent='Die einzelnen Sensoren lassen sich bei Bedarf unter „Manuelle Sensorzuordnung“ anzeigen.';
 try{
  const response=await api('printer-entities');
  printerEntities=response.entities||[];
  updateHTML($('printer-entity-options'),printerEntities.map(e=>
   '<option value="'+esc(e.id)+'" label="'+esc(e.name)+'"></option>').join(''));
  if(!response.connected)$('printer-config-info').textContent=response.error||'Home Assistant ist nicht erreichbar.';
  else if(!saved.status&&!availablePrinterCandidates(id).length)$('printer-config-info').textContent='Kein passender Druckstatus gefunden. Prüfe die HA-Druckerintegration.';
 }catch(err){$('printer-config-info').textContent='Sensorliste nicht erreichbar: '+err.message;}
}
let printerFarmTimeout=null,printerFarmReady=false;
let ppFarmView='overview',ppSelectedPrinter=null,ppCameraChoice=null,ppCameraConfig=[],ppRegistry=[],ppPowerDevices=[],ppFarmRequest=0;
function ppFindHA(){
 let w=window;
 for(let i=0;i<8;i++){
  try{const el=w.document.querySelector('home-assistant');if(el?.hass?.states&&el.hass.connected!==false)return el;if(w.parent===w)break;w=w.parent;}catch{break;}
 }
 return null;
}
function ppNorm(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');}
function ppPrinterMatch(s){
 const n=ppNorm(s);
 if(!n)return null;
 if(/h2d(no|nr|number)?0?2/.test(n)||n.includes('h2dsecond'))return 'H2D No2';
 if(n.includes('p1snew')||n.includes('p1sneu'))return 'P1S New';
 if(n.includes('p1sold')||n.includes('p1salt'))return 'P1S Old';
 if(n.includes('snapmakeru1')||n==='u1'||n.includes('u1camera')||n.includes('camerau1')||n.includes('u1webcam'))return 'Snapmaker U1';
 if(n.includes('x2d'))return 'X2D';
 if(n.includes('a1mini'))return 'A1 mini';
 if(n.includes('h2d'))return 'H2D No1';
 if(n==='a1'||n.includes('bambua1')||n.includes('cameraa1')||n.includes('a1camera'))return 'A1';
 return null;
}
function ppCollectEntities(v,domain,out=new Set()){
 if(typeof v==='string'&&v.startsWith(domain+'.')&&/^[a-z_]+\.[a-z0-9_]+$/.test(v))out.add(v);
 else if(v&&typeof v==='object')for(const val of Object.values(v))ppCollectEntities(val,domain,out);
 return out;
}
function ppFindFarmConfig(config){
 const matches=[];
 function visit(v){if(!v||typeof v!=='object')return;if(['custom:print-pulse-farm','print-pulse-farm'].includes(v.type)&&!v.demo)matches.push(v);for(const child of Object.values(v))visit(child);}
 visit(config);
 return matches.length===1&&Array.isArray(matches[0].printers)?matches[0].printers:[];
}
function ppConfigPrinter(p){const a=ppPrinterMatch(p.name),b=ppPrinterMatch(p.id);if(a==='H2D No2'||b==='H2D No2')return 'H2D No2';return a&&b&&a!==b?null:a||b;}
function ppCameraRows(root){
 const states=root?.hass?.states||{};
 const assigned=new Map(),deviceGroups=new Map();
 const registryById=new Map(ppRegistry.map(e=>[e.entity_id,e]));
 for(const p of ppCameraConfig){
  const name=ppConfigPrinter(p);
  if(name)for(const domain of ['sensor','camera','light','switch'])for(const id of ppCollectEntities(p,domain)){
   const device=registryById.get(id)?.device_id;
   if(device){if(!deviceGroups.has(device))deviceGroups.set(device,name);else if(deviceGroups.get(device)!==name)deviceGroups.set(device,null);}
  }
  for(const id of ppCollectEntities(p,'camera')){
   if(!assigned.has(id))assigned.set(id,name);
   else if(assigned.get(id)!==name)assigned.set(id,null);
  }
 }
 const reg=new Map(ppRegistry.map(e=>[e.entity_id,e]));
 return Object.entries(states).filter(([id])=>id.startsWith('camera.')).map(([id,s])=>{
  const label=s.attributes?.friendly_name||id;
  const r=reg.get(id)||{};
  const group=assigned.has(id)?assigned.get(id):r.device_id&&deviceGroups.has(r.device_id)?deviceGroups.get(r.device_id):ppPrinterMatch(label)||ppPrinterMatch(id);
  const tapo=/tapo|c110|c200|c210|c220|c310|c320|c520/i.test(id+' '+label+' '+(r.platform||''));
  const printerIntegration=/bambu|snapmaker|moonraker/i.test(r.platform||'');
  return {id,label,group,tapo,related:assigned.has(id)||Boolean(group)||tapo||printerIntegration,state:s.state,picture:s.attributes?.entity_picture};
 }).filter(x=>x.related&&x.group!=='A1'&&x.group!=='A1 mini').sort((a,b)=>(a.group||'zz').localeCompare(b.group||'zz','de')||a.label.localeCompare(b.label,'de'));
}
function ppCameraPicture(camera){
 if(!camera.picture||['unavailable','unknown','off'].includes(camera.state))return '';
 try{const u=new URL(camera.picture,location.origin);if(u.origin!==location.origin||!u.pathname.startsWith('/api/camera_proxy/')||u.pathname!=='/api/camera_proxy/'+camera.id)return '';u.searchParams.set('_pp',String(Math.floor(Date.now()/15000)));return u.pathname+u.search;}catch{return '';}
}
function ppCameraCard(camera){
 const pic=ppCameraPicture(camera);
 const available=!['unavailable','unknown','off'].includes(camera.state);
 return '<article class="pp-camera-card"><div class="pp-camera-card-head"><strong>'+esc(camera.label)+'</strong><span class="'+(available?'pp-camera-ok':'pp-camera-off')+'">'+esc(available?'Verfügbar':camera.state==='off'?'Aus':'Nicht verfügbar')+'</span></div>'+
 '<small>'+esc((camera.group||'Nicht zugeordnet')+(camera.tapo?' · Tapo':''))+'</small>'+
 '<button type="button" class="pp-camera-preview" data-pp-camera="'+esc(camera.id)+'" aria-label="'+esc(camera.label+' öffnen')+'">'+
 '<span class="pp-camera-placeholder">Kamerabild nicht verfügbar</span>'+(pic?'<img loading="lazy" alt="'+esc(camera.label)+'" src="'+esc(pic)+'">':'')+
 '<span class="pp-camera-open">↗ Kamera öffnen</span></button></article>';
}
function ppRenderCameras(){
 const root=ppFindHA(),rows=ppCameraRows(root);
 if(ppFarmView==='security'){
  const groups=new Map();
  for(const camera of rows){const key=camera.group|| (camera.tapo?'Tapo · nicht zugeordnet':'Druckerkameras · nicht zugeordnet');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(camera);}
  $('pp-camera-grid').innerHTML=groups.size?[...groups].map(([key,list])=>'<section class="pp-camera-group"><h4>'+esc(key)+'</h4><div class="pp-camera-group-grid">'+list.map(ppCameraCard).join('')+'</div></section>').join(''):'<p class="hint">'+(root?'Keine passenden Kameraentitäten gefunden. Kamera in Home Assistant prüfen.':'Home-Assistant-Oberfläche nicht erreichbar. Bitte das Add-on über HA öffnen.')+'</p>';
 }
 if(ppFarmView==='single'){
  const matches=rows.filter(x=>x.group===ppSelectedPrinter);
  if(!matches.some(x=>x.id===ppCameraChoice))ppCameraChoice=matches[0]?.id||null;
  const chosen=matches.find(x=>x.id===ppCameraChoice);
  $('pp-single-camera').innerHTML=matches.length?'<div class="pp-camera-select">'+matches.map(x=>'<button type="button" class="secondary small" data-pp-camera-select="'+esc(x.id)+'" aria-pressed="'+String(x.id===ppCameraChoice)+'">'+esc(x.label)+(x.tapo?' · Tapo':'')+'</button>').join('')+'</div>'+ppCameraCard(chosen):'<p class="hint">Keine eindeutig zugeordnete Kamera. Weitere Kameras findest du unter Sicherheit.</p>';
  ppRenderExtras(root);
 }
}
function ppRenderExtras(root){
 const match=ppPowerDevices.filter(x=>ppPrinterMatch(x.name)===ppSelectedPrinter);
 const d=match.length===1?match[0]:null;
 const states=root?.hass?.states||{};
 const current=states[d?.configured_current_entity];
 const unit=current?.attributes?.unit_of_measurement;
 const actual=current&&['A','mA','a','ma'].includes(unit)&&current.state!==''&&Number.isFinite(Number(current.state))?Number(current.state)/(String(unit).toLowerCase()==='ma'?1000:1):null;
 const watt=Number.isFinite(d?.watts)?d.watts:null;
 const amps=actual!==null?actual:watt!==null?watt/230:null;
 const fmt=(n,digits)=>n===null?'–':n.toLocaleString('de-DE',{maximumFractionDigits:digits});
 const controls=new Set();
 for(const p of ppCameraConfig.filter(x=>ppConfigPrinter(x)===ppSelectedPrinter))for(const domain of ['light','switch'])for(const id of ppCollectEntities(p.controls||[],domain))controls.add(id);
 if(d?.switch_entity)controls.add(d.switch_entity);
 const buttons=[...controls].filter(id=>states[id]).map(id=>{
 const s=states[id];return '<button type="button" class="secondary small" data-pp-entity="'+esc(id)+'">'+esc(s.attributes?.friendly_name||id)+' · '+esc(s.state==='on'?'Ein':s.state==='off'?'Aus':'Unbekannt')+' ↗</button>';
 }).join('');
 $('pp-single-extras').innerHTML='<div class="pp-camera-card"><h4>Strom &amp; Geräte</h4><div class="pp-power-pair"><div><small>Leistung</small><strong>'+esc(fmt(watt,1))+' W</strong></div><div><small>Stromstärke'+(actual===null&&amps!==null?' (ca.)':'')+'</small><strong>'+esc(fmt(amps,2))+' A</strong></div></div><div class="pp-camera-select">'+buttons+'</div>'+(!buttons?'<p class="hint">Keine vorhandene Licht- oder Shelly-Steuerung eindeutig zugeordnet.</p>':'<p class="hint">Steuerung öffnet den vorhandenen HA-Dialog.</p>')+'</div>';
}
async function ppRefreshFarmData(){
 if(workspace!=='printers'||ppFarmView==='overview'||ppFarmView==='all'||document.hidden)return;
 const seq=++ppFarmRequest,root=ppFindHA();
 if(root?.hass?.callWS){
  const hass=root.hass;
  try{
   const panels=Object.entries(hass.panels||{}).filter(([,p])=>String(p.title||'').trim().toLowerCase()==='druckerfarm');
   if(panels.length===1){const [path,panel]=panels[0];const cfg=await hass.callWS({type:'lovelace/config',url_path:panel.url_path||path});if(seq===ppFarmRequest)ppCameraConfig=ppFindFarmConfig(cfg);}else if(seq===ppFarmRequest)ppCameraConfig=[];
  }catch{if(seq===ppFarmRequest)ppCameraConfig=[];}
  try{const r=await hass.callWS({type:'config/entity_registry/list'});if(seq===ppFarmRequest)ppRegistry=Array.isArray(r)?r:[];}catch{if(seq===ppFarmRequest)ppRegistry=[];}
 }
 if(ppFarmView==='single')try{const d=await api('power-monitor');if(seq===ppFarmRequest)ppPowerDevices=Array.isArray(d.devices)?d.devices:[];}catch{if(seq===ppFarmRequest)ppPowerDevices=[];}
 if(seq===ppFarmRequest&&workspace==='printers')ppRenderCameras();
}
function applySinglePrinterFilter(){
 for(const el of $('printer-detail-grid').querySelectorAll('[data-printer-panel]'))el.hidden=ppFarmView==='single'&&el.dataset.printerPanel!==ppSelectedPrinter;
}
function ppSetFarmView(view,id=null){
 if(view==='security')view='overview';
 ppFarmRequest++;ppFarmView=view;ppSelectedPrinter=id;ppCameraChoice=null;ppPowerDevices=[];
 resetPrinterFarm();
 $('printer-connect-grid').hidden=view!=='overview';
 $('pp-farm-load').hidden=view!=='overview';
 window.ppClimateView?.(workspace==='printers'&&view==='overview');
 $('printer-connection').hidden=view==='security';
 $('pp-farm-cameras').hidden=view!=='security';
 $('printer-details-area').hidden=!['single','all'].includes(view);
 $('pp-printer-single').hidden=view!=='single';
 $('pp-printer-title').textContent=id||'';
 $('pp-farm-printers').setAttribute('aria-pressed',String(view!=='security'));
 $('pp-farm-security').setAttribute('aria-pressed',String(view==='security'));
 $('printer-full-view').setAttribute('aria-expanded',String(view==='all'));
 $('printer-full-view').textContent=view==='all'?'Zur Übersicht':'Bisherige Detailansicht';
 $('printer-full-view').hidden=true;
 $('pp-camera-grid').innerHTML='';
 $('pp-single-camera').innerHTML='';
 $('pp-single-extras').innerHTML='';
 applySinglePrinterFilter();
 if(view==='all')syncPrinterFarm(true);
 if(view==='single'||view==='security'){ppRenderCameras();ppRefreshFarmData();}
}
function closePrinterDetails(){ppSetFarmView('overview');}
function openPrinterDetails(id){ppSetFarmView(id?'single':'all',id||null);}
$('printer-full-view').addEventListener('click',()=>ppFarmView==='all'?closePrinterDetails():openPrinterDetails());
$('pp-farm-printers').addEventListener('click',closePrinterDetails);
$('pp-farm-security').addEventListener('click',()=>ppSetFarmView('security'));
$('pp-printer-back').addEventListener('click',closePrinterDetails);
$('printer-connect-grid').addEventListener('click',async event=>{
 const start=event.target.closest('[data-printer-power-on]');
 if(start){
  const id=start.dataset.printerPowerOn;
  const row=printerRows().find(p=>p.id===id);
  if(start.dataset.powerConfig==='true'){showWorkspace('power');window.ppOpenPowerSettings?.();return;}
  if(!printerLive?.connected||!['offline','setup','unknown'].includes(row?.state)||row.switch_state!=='off'||ppPrinterStarting.has(id))return;
  ppPrinterStarting.set(id,Date.now()+90000);
  renderPrinterMonitor();
  try{
   await api('printer-power-on',{printer:id});
   flash(id+' wird eingeschaltet.');
  }catch(err){
   ppPrinterStarting.delete(id);
   flash(err.message,true);
  }
  renderPrinterMonitor();
  setTimeout(()=>loadPrinters(true),1000);
  return;
 }
 const card=event.target.closest('[data-connect-printer]');
 if(card)openPrinterDetails(card.dataset.connectPrinter);
});
$('printers-shell').addEventListener('click',event=>{
 const theme=event.target.closest('[data-farm-theme]');if(theme){selectThemeMode(theme.dataset.farmTheme);return;}
 const choice=event.target.closest('[data-pp-camera-select]');if(choice){ppCameraChoice=choice.dataset.ppCameraSelect;ppRenderCameras();return;}
 const btn=event.target.closest('[data-pp-camera],[data-pp-entity]');if(!btn)return;
 const id=btn.dataset.ppCamera||btn.dataset.ppEntity,root=ppFindHA();
 if(!root?.hass?.states?.[id]){flash('Entität nicht verfügbar.',true);return;}
 const view=root.ownerDocument.defaultView;
 root.dispatchEvent(new view.CustomEvent('hass-more-info',{detail:{entityId:id},bubbles:true,composed:true}));
});
$('printers-shell').addEventListener('error',event=>{if(event.target.matches?.('.pp-camera-preview img'))event.target.hidden=true;},true);
setInterval(ppRefreshFarmData,15000);
$('printer-connect-grid').addEventListener('error',event=>{
 if(event.target.tagName==='IMG')event.target.hidden=true;
},true);
function resetPrinterFarm(){
 clearTimeout(printerFarmTimeout);
 printerFarmReady=false;
 $('printer-farm-frame').hidden=true;
 $('printer-farm-frame').removeAttribute('src');
 $('printer-farm-area').hidden=true;
 $('printer-farm-toggle').hidden=true;
 $('printer-no2-extra').hidden=true;
 $('printer-farm-toggle').textContent='Sensorzuordnung / bisherige Ansicht';
 $('printer-monitor-fallback').hidden=false;
}
function printerFarmUnavailable(){
 resetPrinterFarm();
 $('printer-farm-area').hidden=false;
 $('printer-farm-status').hidden=false;
 $('printer-farm-status').textContent='HA-Druckerfarm nicht verfügbar. Bisherige Druckeransicht wird angezeigt.';
}
function syncPrinterFarm(active){
 if(!active){resetPrinterFarm();return;}
 if(window.parent===window||$('printer-farm-frame').hasAttribute('src'))return;
 $('printer-farm-area').hidden=false;
 $('printer-farm-status').hidden=false;
 $('printer-farm-status').textContent='Druckerfarm wird geladen …';
 $('printer-monitor-fallback').hidden=true;
 $('printer-farm-frame').src='printer-farm-frame.html?v=0.13.94';
 // A nonzero viewport is required for responsive card layout, even while loading.
 $('printer-farm-frame').hidden=false;
 $('printer-farm-frame').height='1';
 printerFarmTimeout=setTimeout(printerFarmUnavailable,12000);
}
window.addEventListener('message',event=>{
 const frame=$('printer-farm-frame');
 if(event.origin!==location.origin||event.source!==frame.contentWindow||workspace!=='printers'||!frame.hasAttribute('src'))return;
 const data=event.data;
 if(!data||data.kind!=='pp-printer-farm')return;
 if(data.status==='unavailable'){printerFarmUnavailable();return;}
 if(data.status!=='ready'&&data.status!=='height')return;
 if(!Number.isFinite(data.height)||data.height<1||data.height>50000)return;
 frame.height=String(Math.ceil(data.height));
 if(data.status==='ready'){
  clearTimeout(printerFarmTimeout);
  printerFarmReady=true;
  $('printer-farm-status').hidden=true;
  $('printer-farm-toggle').hidden=false;
  $('printer-no2-extra').hidden=Boolean(data.hasH2dNo2);
 }
});
$('printer-farm-toggle').addEventListener('click',()=>{
 if(!printerFarmReady)return;
 const fallback=$('printer-monitor-fallback');
 fallback.hidden=!fallback.hidden;
 $('printer-farm-toggle').textContent=fallback.hidden?'Sensorzuordnung / bisherige Ansicht':'Bisherige Ansicht ausblenden';
});
$('printer-strip-more').addEventListener('click',()=>showWorkspace('printers'));
$('printer-strip-row').addEventListener('click',event=>{
 const b=event.target.closest('[data-printer-focus]');
 if(b){showWorkspace('printers');openPrinterDetails(b.dataset.printerFocus);}
});
$('printers-shell').addEventListener('click',event=>{
 const b=event.target.closest('[data-printer-config]');if(b)openPrinterConfig(b.dataset.printerConfig);
});
$('printer-refresh').addEventListener('click',()=>{loadPrinters(true);ppRefreshFarmData();window.ppClimateRefresh?.();});
$('printer-suggest').addEventListener('click',printerAutofill);
$('printer-config-form').addEventListener('submit',async event=>{
 event.preventDefault();
 if(printerConfigBusy||!printerConfigId)return;
 printerConfigBusy=true;$('printer-config-save').disabled=true;
 const entities={};
 document.querySelectorAll('#printer-config-fields [data-printer-field]').forEach(input=>{entities[input.dataset.printerField]=input.value.trim();});
 if(!entities.status){flash('Kein Druckstatus-Sensor erkannt. Bitte zuerst die Druckerintegration in Home Assistant prüfen.',true);printerConfigBusy=false;$('printer-config-save').disabled=false;return;}
 try{
  await api('printer-config',{printer:printerConfigId,entities});
  $('printer-config-dialog').close();
  await loadPrinters(true);
  flash('Sensorzuordnung für '+printerConfigId+' gespeichert.');
 }catch(err){flash(err.message,true);}
 finally{printerConfigBusy=false;$('printer-config-save').disabled=false;}
});

$('pp-power-shell').after($('etsy-stock-banner'));

$('optional-stock-open').addEventListener('click',()=>{$('settings').close();showWorkspace('stock');});
$('optional-models-open').addEventListener('click',()=>{$('settings').close();showWorkspace('catalog');});
showWorkspace('test-management');
load(true);loadPrintTools();loadPrinters();setInterval(()=>{if(workspace!=='test-management')load(false);},15000);
setInterval(()=>{if(['printers','production','queue'].includes(workspace)&&!document.hidden)loadPrinters();},20000);
setInterval(refreshShippingDay,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){refreshShippingDay();if(workspace==='test-management')window.ppTestManagement?.enter();else load(false);if(themeMode==='auto')updateAutomaticTheme();}});

document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-price-correct]');if(!b)return;
 const dialog=document.getElementById('purchase-price-dialog'),form=document.getElementById('purchase-price-form');
 form.dataset.receipt=b.dataset.priceCorrect;form.dataset.old=b.dataset.priceOld;
 document.getElementById('purchase-price-value').value=(Number(b.dataset.priceOld)/100).toFixed(2).replace('.',',');
 document.getElementById('purchase-price-status').textContent='';dialog.showModal();
});
document.getElementById('purchase-price-form').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,button=document.getElementById('purchase-price-save'),status=document.getElementById('purchase-price-status');
 if(button.disabled)return;const raw=document.getElementById('purchase-price-value').value.trim().replace(',','.');
 if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(raw)){status.textContent='Bitte Gesamtpreis in Euro eingeben.';return;}
 button.disabled=true;
 try{
  await api('filament-price-correct',{receipt_id:Number(f.dataset.receipt),expected_total_cents:Number(f.dataset.old),total_price_cents:Math.round(Number(raw)*100)});
  document.getElementById('purchase-price-dialog').close();
  filamentData=await api('filaments');renderFilaments();window.ppFilamentStats?.refresh?.(true);await loadMaterialDetail();flash('Einkaufspreis korrigiert. Bestand unverändert.');
 }catch(ex){status.textContent=ex.message||'Korrektur fehlgeschlagen.';}finally{button.disabled=false;}
});


// Optional inventory bridge. No additional Etsy or Bambu calls.
let lagerSyncEnabled=false;
const lagerSyncButton=$('lager-sync-toggle');
async function loadLagerSync(){
 if(!lagerSyncButton)return;
 try{
  const result=await api('lager-sync');
  lagerSyncEnabled=result.enabled;
  lagerSyncButton.textContent=result.enabled?'Abgleich deaktivieren':'Abgleich aktivieren';
  $('lager-sync-message').textContent=result.enabled?(result.available?'Aktiv · letzter Export: '+new Date(result.modified*1000).toLocaleString('de-DE'):'Aktiv · Datei noch nicht vorhanden'):'Nicht aktiv';
 }catch(e){$('lager-sync-message').textContent=e.message;}
}
if(lagerSyncButton){
 $('audit-panel').addEventListener('toggle',()=>{if($('audit-panel').open)loadLagerSync();});
 lagerSyncButton.addEventListener('click',async()=>{
  lagerSyncButton.disabled=true;
  $('lager-sync-message').textContent='Synchronisationsdatei wird verarbeitet …';
  try{await api('lager-sync',{enabled:!lagerSyncEnabled});await loadLagerSync();}
  catch(e){$('lager-sync-message').textContent=e.message;}
  finally{lagerSyncButton.disabled=false;}
 });
}
