'use strict';
(() => {
 const $=id=>document.getElementById(id),dlg=$('invoice-import-dialog');
 if(!dlg)return;
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;};
 const money=c=>c==null?'–':(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
 const library=()=> (filamentData?.filaments||[]).slice().sort((a,b)=>(a.color+' '+a.internal_code).localeCompare(b.color+' '+b.internal_code,'de',{numeric:true}));
 let invoice=null,busy=false;
 const status=t=>$('invoice-status').textContent=t;
 const setBusy=v=>{busy=v;$('invoice-book').disabled=v;$('invoice-file').disabled=v;$('invoice-close').disabled=v;};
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
  });
  l.append(input);parent.append(l);return input;
 }
 function review(){
  const target=$('invoice-review');target.replaceChildren();if(!invoice){$('invoice-book').hidden=true;return;}
  target.append(el('h3','Rechnung gespeichert · keine Lagerbuchung'),el('p','Unbekannte Felder dürfen leer bleiben. Bestätigte Positionen dienen später als Preisvorschlag.','hint'));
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
   const hex=el('input');hex.type='color';hex.value=item.new_product.color_hex;hex.oninput=()=>item.new_product.color_hex=hex.value;const hl=el('label','Farbmuster');hl.append(hex);newForm.append(hl);
   if(!locked)card.append(picker(item.skip?'skip':item.new?'new':item.filament_id,v=>{
    item.filament_id=/^\d+$/.test(v)?Number(v):null;item.new=v==='new';item.skip=v==='skip';newForm.hidden=!item.new;
    note.textContent=item.skip?'Zubehör / ignoriert':item.new?'Neue interne Farbe':item.filament_id?'Zuordnung wird beim Speichern gelernt':'Zuordnung offen';
   }),newForm);
   target.append(card);
  }
  const add=el('button','+ Position ergänzen','secondary');add.type='button';add.onclick=()=>{
   if(invoice.items.length>=100){status('Maximal 100 Positionen.');return;}
   invoice.items.push({sku:'',description:'',brand:invoice.vendor||'',material:'',color:'',manufacturer_code:'',grams:null,quantity:null,gross_cents:null,filament_id:null,skip:false});review();
  };target.append(add);
  const raw=el('details');raw.append(el('summary','Ausgelesenen PDF-Text anzeigen'));const pre=el('pre',invoice.extracted_text||'Kein lesbarer PDF-Text.');pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';raw.append(pre);target.append(raw);
  $('invoice-book').hidden=false;$('invoice-book').disabled=busy;
 }
 async function history(){
  const out=$('invoice-history-content');out.replaceChildren(el('p','Wird geladen …'));
  try{
   const data=await api('filament-invoice-overview');out.replaceChildren(el('h3','Gespeicherte Rechnungen'));
   if(!data.documents?.length)out.append(el('p','Noch keine Rechnungen gespeichert.','hint'));
   for(const d of data.documents||[]){
    const row=el('section',null,'invoice-line');row.append(el('strong',[d.vendor,d.reference,d.ordered_on].filter(Boolean).join(' · ')||'Rechnung ohne erkannte Daten'),el('small',d.positions+' Positionen · '+d.open+' offen','hint'));
    const edit=el('button','Öffnen / bearbeiten','secondary');edit.type='button';edit.onclick=async()=>{if(busy)return;setBusy(true);try{invoice=await api('filament-invoice-document?fingerprint='+encodeURIComponent(d.fingerprint));review();status('Rechnung geöffnet. Keine Lagerbuchung.');$('invoice-history').open=false;}catch(e){status(e.message);}finally{setBusy(false);}};row.append(edit);out.append(row);
   }
   out.append(el('h3','Erlernte Zuordnungen'));
   if(!data.aliases.length)out.append(el('p','Noch keine Zuordnungen.','hint'));
   for(const a of data.aliases){
    const row=el('section',null,'invoice-line');row.append(el('strong',[a.material,a.color].filter(Boolean).join(' · ')||a.sku),el('small',a.sku,'hint'));
    let fid=a.filament_id;row.append(picker(fid,v=>{fid=Number(v)||null;},false));
    const save=el('button','Zuordnung speichern','secondary'),remove=el('button','Verknüpfung löschen','text-button');save.type=remove.type='button';
    save.onclick=async()=>{if(!fid)return;try{await api('filament-invoice-alias',{source_key:a.source_key,filament_id:fid});await history();status('Zuordnung geändert. Frühere Buchungen bleiben unverändert.');}catch(e){status(e.message);}};
    remove.onclick=async()=>{if(!confirm('Diese erlernte Zuordnung löschen?'))return;try{await api('filament-invoice-alias',{source_key:a.source_key,filament_id:null});await history();}catch(e){status(e.message);}};
    row.append(save,remove);out.append(row);
   }
   if(data.imports.length){out.append(el('h3','Frühere Wareneingänge (Altversion)'));for(const r of data.imports)out.append(el('p',r.ordered_on+' · '+r.reference+' · '+r.booked+' Rollen · '+money(r.total_cents)));}
  }catch(e){out.replaceChildren(el('p',e.message||'Historie nicht verfügbar.'));}
 }
 async function open(settings=false){
  if(busy)return;invoice=null;review();$('invoice-file').value='';status('');$('invoice-history').open=settings;
  if(!dlg.open)dlg.showModal();
  try{filamentData=await api('filaments');if(settings)await history();}catch(e){status(e.message);}
 }
 $('invoice-import-open').addEventListener('click',()=>open());
 $('invoice-settings').addEventListener('click',()=>open(true));
 $('invoice-close').addEventListener('click',()=>{if(!busy)dlg.close();});
 dlg.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 $('invoice-history').addEventListener('toggle',()=>{if($('invoice-history').open)history();});
 $('invoice-file').addEventListener('change',async e=>{
  const file=e.target.files?.[0];if(!file||busy)return;invoice=null;review();
  if(file.size>12*1024*1024){status('Import fehlgeschlagen: PDF darf maximal 12 MB groß sein.');return;}
  setBusy(true);status('Rechnung wird lokal gelesen und gespeichert …');
  try{const response=await fetch('api/filament-invoice-pdf?batch=1',{method:'POST',headers:{'Content-Type':'application/pdf'},body:file,credentials:'same-origin'});
   const result=await response.json();if(!response.ok)throw Error(result.error||'PDF nicht lesbar.');invoice=result;review();
   status('PDF erfolgreich importiert und gespeichert. '+invoice.items.length+' Positionen erkannt. Keine Rollen eingebucht.');
  }catch(e){status('Import fehlgeschlagen: '+(e.message||'Datei nicht lesbar.'));}
  finally{setBusy(false);e.target.value='';}
 });
 $('invoice-book').addEventListener('click',async()=>{
  if(busy||!invoice)return;
  setBusy(true);status('Rechnungsdaten werden gespeichert …');
  try{
   const {extracted_text,...payload}=invoice;
   invoice=await api('filament-invoice-save',payload);
   status('Rechnung gespeichert. '+invoice.items.filter(x=>x.offer_id).length+' Preisvorschläge verfügbar. Keine Rollen eingebucht.');
   filamentData=await api('filaments');renderFilaments();review();if($('invoice-history').open)await history();
  }catch(e){status('Änderungen nicht gespeichert: '+(e.message||'Unbekannter Fehler'));}
  finally{setBusy(false);}
 });
})();
