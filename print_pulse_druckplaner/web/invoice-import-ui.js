'use strict';
(() => {
 const $=id=>document.getElementById(id),dlg=$('invoice-import-dialog');
 if(!dlg)return;
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;};
 const money=c=>c==null?'–':(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
 const library=()=> (filamentData?.filaments||[]).slice().sort((a,b)=>(a.color+' '+a.internal_code).localeCompare(b.color+' '+b.internal_code,'de',{numeric:true}));
 let invoice=null,busy=false,dirty=false,view='list',saveConfirmed=false;
 const status=(t,state='idle')=>{
  $('invoice-status').dataset.state=state;$('invoice-status-text').textContent=t;
  $('invoice-status-icon').textContent=({success:'✓',error:'!',warning:'!',busy:'',idle:'ⓘ'})[state]||'';
 };
 const setBusy=v=>{
  busy=v;dlg.dataset.invoiceBusy=String(v);
  for(const id of ['invoice-book','invoice-file','invoice-close','invoice-back','invoice-done'])$(id).disabled=v;
  $('invoice-scroll').inert=v;
  $('invoice-book').textContent=v&&view==='edit'?'Bitte warten …':'Rechnung speichern';
 };
 function markDirty(){
  if(view!=='edit'||busy)return;
  dirty=true;saveConfirmed=false;dlg.dataset.invoiceDirty='true';$('invoice-done').hidden=true;
  status('Ungespeicherte Änderungen.','warning');
 }
 function clean(){dirty=false;dlg.dataset.invoiceDirty='false';}
 function mayLeave(){return !busy&&(!dirty||window.confirm('Ungespeicherte Änderungen verwerfen? Die Original-PDF bleibt erhalten.'));}
 function showView(next){
  view=next;$('invoice-start').hidden=next!=='list';$('invoice-review').hidden=next!=='edit';
  $('invoice-title').textContent=next==='list'?'Rechnungen':'Rechnung bearbeiten';
  $('invoice-back').hidden=next!=='edit';$('invoice-book').hidden=next!=='edit';
  $('invoice-done').hidden=next!=='edit'||!saveConfirmed;
  $('invoice-scroll').scrollTop=0;
 }
 const timestamp=n=>n?new Date(n*1000).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'}):'';
 function invoiceSummary(d){
  const row=el('button',null,'invoice-summary');row.type='button';
  row.dataset.invoiceDocument=d.fingerprint;
  const head=el('div',null,'invoice-summary-head'),identity=el('div',null,'invoice-summary-identity');
  identity.append(el('strong',d.vendor||'Unbekannter Händler'),el('small',d.reference||'Keine Rechnungsnummer','hint'));
  head.append(identity,el('span','›','invoice-arrow'));row.append(head);
  const meta=[d.ordered_on?'Rechnung '+d.ordered_on.split('-').reverse().join('.'):'',d.created?'Importiert '+timestamp(d.created):''].filter(Boolean).join(' · ');
  row.append(el('small',meta,'hint'));
  row.append(el('span','✓ PDF gespeichert','invoice-state-success'));
  const all=d.relevant_positions??d.positions,assigned=d.assigned??0,open=d.open??0;
  let state='warning',label='';
  if(!d.positions)label='Keine Position erkannt · manuell ergänzen';
  else if(!d.revision)label='Bestelldaten noch nicht bestätigt';
  else if(!all){label='Keine Filamentpositionen';state='idle';}
  else if(open){label=open+' Position'+(open===1?'':'en')+' noch offen';}
  else{label='Alle Filamentpositionen bestätigt';state='success';}
  row.append(el('span',label,'invoice-state-'+state));
  if(all>0){
   const progress=el('progress');progress.max=all;progress.value=assigned;progress.setAttribute('aria-label','Farbzuordnungen');
   row.append(el('small',assigned+' von '+all+' Farben zugeordnet','hint'),progress);
  }
  if(d.revision&&d.updated)row.append(el('small','Zuletzt gespeichert: '+timestamp(d.updated),'hint'));
  row.onclick=()=>openDocument(d.fingerprint);return row;
 }
 async function loadList(){
  const out=$('invoice-list');out.replaceChildren(el('p','Rechnungen werden geladen …','hint'));
  const data=await api('filament-invoice-overview');
  out.replaceChildren(el('h3','Rechnungshistorie'));
  if(!data.documents?.length)out.append(el('p','Noch keine Rechnungen gespeichert.','hint'));
  for(const d of data.documents||[])out.append(invoiceSummary(d));
  return data;
 }
 async function overview(message='',state='idle'){
  if(!mayLeave())return;
  invoice=null;clean();saveConfirmed=false;showView('list');setBusy(true);
  status('Rechnungen werden geladen …','busy');
  try{await loadList();status(message||'Alle gespeicherten Rechnungen werden angezeigt.',message?state:'idle');}
  catch(e){$('invoice-list').replaceChildren(el('p','Rechnungshistorie nicht verfügbar.','hint'));status(e.message||'Rechnungen konnten nicht geladen werden.','error');}
  finally{setBusy(false);}
 }
 async function openDocument(fingerprint){
  if(!mayLeave())return;
  setBusy(true);status('Rechnung wird geöffnet …','busy');
  try{
   invoice=await api('filament-invoice-document?fingerprint='+encodeURIComponent(fingerprint));
   clean();saveConfirmed=invoice.revision>0;showView('edit');review();
   status(invoice.revision?'Rechnungsdaten gespeichert. Keine Lagerbuchung.':'PDF gespeichert. Bestelldaten noch nicht bestätigt.',invoice.revision?'success':'warning');
  }catch(e){status(e.message||'Rechnung konnte nicht geöffnet werden.','error');}
  finally{setBusy(false);}
 }
 function picker(value,change,extra=true){
  const wrap=el('div',null,'invoice-picker'),search=el('input'),select=el('select'),swatch=el('span',null,'invoice-swatch');
  search.type='search';search.placeholder='Farbe, Nummer oder Material suchen';select.setAttribute('aria-label','Internes Filamentsortiment');
  let chosen=String(value??'');
  function options(){
   const q=search.value.toLowerCase();select.replaceChildren(new Option('Zuordnung offen',''));
   for(const f of library())if([f.color,f.internal_code,f.material,f.brand,f.manufacturer_code].join(' ').toLowerCase().includes(q)||String(f.id)===chosen)
    select.add(new Option([f.internal_code,f.color,f.material,f.brand].filter(Boolean).join(' · '),String(f.id)));
   if(extra){select.add(new Option('+ Neue Farbe anlegen','new'));select.add(new Option('Zubehör / ignorieren','skip'));}
   select.value=chosen;paint();
  }
  function paint(){const f=library().find(f=>String(f.id)===select.value);swatch.style.backgroundColor=f?.color_hex||'transparent';}
  select.addEventListener('change',()=>{chosen=select.value;paint();change(chosen);});search.addEventListener('input',options);
  wrap.append(search,swatch,select);options();return wrap;
 }
 function field(parent,label,obj,key,kind='text',limit=100,locked=false){
  const l=el('label',label),input=el('input');input.type=kind==='date'?'date':kind==='int'?'number':'text';
  if(kind==='int'){input.min='1';input.step='1';input.inputMode='numeric';}
  else if(kind==='money')input.inputMode='decimal';
  else if(kind!=='date')input.maxLength=limit;
  input.value=obj[key]==null?'':kind==='money'?(obj[key]/100).toFixed(2).replace('.',','):obj[key];
  input.disabled=locked;input.addEventListener('input',()=>{
   const v=input.value.trim().replace(',','.');
   if(kind==='money')obj[key]=/^\d{1,7}(?:\.\d{1,2})?$/.test(v)?Math.round(Number(v)*100):null;
   else if(kind==='int')obj[key]=/^\d+$/.test(v)&&Number(v)>0?Number(v):null;
   else obj[key]=input.value;
   markDirty();
  });
  l.append(input);parent.append(l);return input;
 }
 function review(){
  const target=$('invoice-review');target.replaceChildren();if(!invoice){$('invoice-book').hidden=true;return;}
  target.append(el('p','✓ Original-PDF gespeichert','invoice-state-success'),el('p','Unbekannte Felder dürfen leer bleiben. Bestätigte Positionen dienen später als Preisvorschlag. Keine Lagerbuchung.','hint'));
  const original=el('a','Original-PDF herunterladen','secondary');original.href='api/filament-invoice-original?fingerprint='+encodeURIComponent(invoice.fingerprint);original.target='_blank';original.rel='noopener';target.append(original);
  for(const w of invoice.warnings||[])target.append(el('p',w,'hint'));
  const info=el('div',null,'invoice-fields');
  field(info,'Händler',invoice,'vendor');field(info,'Rechnungsnummer',invoice,'reference');field(info,'Bestellnummer',invoice,'order_reference');field(info,'Datum',invoice,'ordered_on','date');target.append(info);
  if(!invoice.items.length)target.append(el('p','Keine Position erkannt. Du kannst sie unten ergänzen.','hint'));
  for(const item of invoice.items){
   const card=el('section',null,'invoice-line'),locked=!!item.received;
   card.append(el('strong',item.description||[item.material,item.color].filter(Boolean).join(' · ')||'Unbekannte Position'));
   const fields=el('div',null,'invoice-fields');
   field(fields,'Artikelbezeichnung',item,'description','text',180);field(fields,'SKU',item,'sku','text',100);field(fields,'Hersteller',item,'brand','text',70);
   field(fields,'Material',item,'material','text',45);field(fields,'Farbe',item,'color','text',70);field(fields,'Farbcode',item,'manufacturer_code','text',24);
   field(fields,'Gramm pro Rolle',item,'grams','int',100,locked);field(fields,'Bestellte Rollen',item,'quantity','int',100,locked);field(fields,'Positionspreis (€)',item,'gross_cents','money',100,locked);card.append(fields);
   const note=el('p',locked?item.received+' Rollen bereits separat erhalten':item.skip?'Zubehör / ignoriert':item.offer_id?'Preisvorschlag verfügbar':item.learned?'Erlernte Zuordnung':item.filament_id?'Vorschlag gefunden':'Zuordnung offen','hint');
   card.append(note);
   const newForm=el('div',null,'invoice-fields');newForm.hidden=!item.new;
   item.new_product=item.new_product||{color:item.color||'',internal_code:'',color_hex:'#808080'};
   field(newForm,'Interner Name',item.new_product,'color','text',70);field(newForm,'Interne Nummer (optional)',item.new_product,'internal_code','text',24);
   const hex=el('input');hex.type='color';hex.value=item.new_product.color_hex;hex.oninput=()=>{item.new_product.color_hex=hex.value;markDirty();};const hl=el('label','Farbmuster');hl.append(hex);newForm.append(hl);
   if(!locked)card.append(picker(item.skip?'skip':item.new?'new':item.filament_id,v=>{
    item.filament_id=/^\d+$/.test(v)?Number(v):null;item.new=v==='new';item.skip=v==='skip';newForm.hidden=!item.new;
    note.textContent=item.skip?'Zubehör / ignoriert':item.new?'Neue interne Farbe':item.filament_id?'Zuordnung wird beim Speichern gelernt':'Zuordnung offen';markDirty();
   }),newForm);
   target.append(card);
  }
  const add=el('button','+ Position ergänzen','secondary');add.type='button';add.onclick=()=>{
   if(invoice.items.length>=100){status('Maximal 100 Positionen.','error');return;}
   invoice.items.push({sku:'',description:'',brand:invoice.vendor||'',material:'',color:'',manufacturer_code:'',grams:null,quantity:null,gross_cents:null,filament_id:null,skip:false});markDirty();const scroll=$('invoice-scroll').scrollTop;review();$('invoice-scroll').scrollTop=scroll;
  };target.append(add);
  const raw=el('details');raw.append(el('summary','Ausgelesenen PDF-Text anzeigen'));const pre=el('pre',invoice.extracted_text||'Kein lesbarer PDF-Text.');pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';raw.append(pre);target.append(raw);
  $('invoice-book').hidden=false;$('invoice-book').disabled=busy;$('invoice-done').hidden=!saveConfirmed;
 }
 async function history(){
  const out=$('invoice-history-content');out.replaceChildren(el('p','Wird geladen …'));
  try{
   const data=await api('filament-invoice-overview');out.replaceChildren();
   out.append(el('h3','Erlernte Zuordnungen'));
   if(!data.aliases.length)out.append(el('p','Noch keine Zuordnungen.','hint'));
   for(const a of data.aliases){
    const row=el('section',null,'invoice-line');row.append(el('strong',[a.material,a.color].filter(Boolean).join(' · ')||a.sku),el('small',a.sku,'hint'));
    let fid=a.filament_id;row.append(picker(fid,v=>{fid=Number(v)||null;},false));
    const save=el('button','Zuordnung speichern','secondary'),remove=el('button','Verknüpfung löschen','text-button');save.type=remove.type='button';
    save.onclick=async()=>{if(!fid)return;try{await api('filament-invoice-alias',{source_key:a.source_key,filament_id:fid});await history();status('Zuordnung geändert. Frühere Buchungen bleiben unverändert.','success');}catch(e){status(e.message,'error');}};
    remove.onclick=async()=>{if(!confirm('Diese erlernte Zuordnung löschen?'))return;try{await api('filament-invoice-alias',{source_key:a.source_key,filament_id:null});await history();status('Verknüpfung gelöscht.','success');}catch(e){status(e.message,'error');}};
    row.append(save,remove);out.append(row);
   }
   if(data.imports.length){out.append(el('h3','Frühere Wareneingänge (Altversion)'));for(const r of data.imports)out.append(el('p',r.ordered_on+' · '+r.reference+' · '+r.booked+' Rollen · '+money(r.total_cents)));}
  }catch(e){out.replaceChildren(el('p',e.message||'Historie nicht verfügbar.'));}
 }
 async function open(settings=false){
  if(busy)return;invoice=null;clean();saveConfirmed=false;showView('list');$('invoice-file').value='';
  if(!dlg.open)dlg.showModal();
  $('invoice-history').open=settings;
  setBusy(true);status('Rechnungen werden geladen …','busy');
  try{
   await loadList();status('Alle gespeicherten Rechnungen werden angezeigt.');
   try{filamentData=await api('filaments');}catch{status('Rechnungen geladen. Farbsortiment derzeit nicht erreichbar.','warning');}
   if(settings)await history();
  }catch(e){status(e.message||'Rechnungshistorie nicht verfügbar.','error');}
  finally{setBusy(false);}
 }
 $('invoice-import-open').addEventListener('click',()=>open());
 $('invoice-settings').addEventListener('click',()=>open(true));
 $('invoice-back').addEventListener('click',()=>overview());
 $('invoice-done').addEventListener('click',()=>overview('Rechnungsdaten gespeichert. Keine Rollen eingebucht.','success'));
 $('invoice-close').addEventListener('click',()=>{if(mayLeave())dlg.close();});
 $('invoice-history').addEventListener('toggle',()=>{if($('invoice-history').open)history();});
 $('invoice-file').addEventListener('change',async e=>{
  const file=e.target.files?.[0];if(!file||busy)return;
  if(file.size>12*1024*1024){status('Import fehlgeschlagen: PDF darf maximal 12 MB groß sein.','error');e.target.value='';return;}
  setBusy(true);status('Rechnung wird lokal gelesen und gespeichert …','busy');
  try{
   const response=await fetch('api/filament-invoice-pdf?batch=1',{method:'POST',headers:{'Content-Type':'application/pdf'},body:file,credentials:'same-origin'});
   const result=await response.json();if(!response.ok)throw Error(result.error||'PDF nicht lesbar.');
   invoice=result;clean();saveConfirmed=invoice.revision>0;showView('edit');review();
   status('PDF erfolgreich importiert und gespeichert. '+invoice.items.length+' Positionen erkannt. Keine Rollen eingebucht.','success');
  }catch(e){status('Import fehlgeschlagen: '+(e.message||'Datei nicht lesbar.'),'error');}
  finally{setBusy(false);e.target.value='';}
 });
 $('invoice-book').addEventListener('click',async()=>{
  if(busy||!invoice)return;
  setBusy(true);status('Rechnungsdaten werden gespeichert …','busy');
  try{
   const {extracted_text,...payload}=invoice;
   invoice=await api('filament-invoice-save',payload);
  }catch(e){
   status('Änderungen nicht bestätigt: '+(e.message||'Unbekannter Fehler')+'. Original-PDF bleibt gespeichert.','error');
   setBusy(false);return;
  }
  // The write has been confirmed. A failed secondary refresh must not
  // turn a successful save into a misleading failure message.
  clean();saveConfirmed=true;
  const openCount=invoice.items.filter(x=>!x.skip&&!x.offer_id).length;
  const offers=invoice.items.filter(x=>x.offer_id).length;
  const scroll=$('invoice-scroll').scrollTop;
  review();$('invoice-scroll').scrollTop=scroll;
  status('Rechnung gespeichert. '+offers+' Preisvorschläge, '+openCount+' offen. Keine Rollen eingebucht.','success');
  setBusy(false);
  try{filamentData=await api('filaments');renderFilaments();}catch{/* confirmed save remains successful */}
 });
})();
