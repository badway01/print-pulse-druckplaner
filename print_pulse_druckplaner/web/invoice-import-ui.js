'use strict';
(() => {
 const $=id=>document.getElementById(id),dlg=$('invoice-import-dialog');
 if(!dlg)return;
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;};
 const money=c=>(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
 const library=()=> (filamentData?.filaments||[]).slice().sort((a,b)=>(a.color+' '+a.internal_code).localeCompare(b.color+' '+b.internal_code,'de',{numeric:true}));
 let invoice=null,busy=false;
 const status=t=>$('invoice-status').textContent=t;
 const setBusy=v=>{busy=v;$('invoice-book').disabled=v;$('invoice-file').disabled=v;$('invoice-close').disabled=v;};
 function picker(value,change,extra=true){
  const wrap=el('div',null,'invoice-picker'),search=el('input'),select=el('select'),swatch=el('span',null,'invoice-swatch');
  search.type='search';search.placeholder='Farbe, Nummer oder Material suchen';
  select.setAttribute('aria-label','Internes Filamentsortiment');
  function options(){
   const q=search.value.toLowerCase(),prev=select.value||String(value??'');
   select.replaceChildren(new Option('Farbe auswählen …',''));
   for(const f of library())if([f.color,f.internal_code,f.material,f.brand,f.manufacturer_code].join(' ').toLowerCase().includes(q)||String(f.id)===prev)
    select.add(new Option([f.internal_code,f.color,f.material,f.brand].filter(Boolean).join(' · '),String(f.id)));
   if(extra){select.add(new Option('+ Neue Farbe anlegen','new'));select.add(new Option('Position überspringen','skip'));}
   select.value=prev;paint();
  }
  function paint(){const f=library().find(f=>String(f.id)===select.value);swatch.style.backgroundColor=f?.color_hex||'transparent';}
  select.addEventListener('change',()=>{paint();change(select.value);});search.addEventListener('input',options);
  wrap.append(search,swatch,select);options();return wrap;
 }
 function review(){
  const target=$('invoice-review');target.replaceChildren();if(!invoice)return;
  target.append(el('h3',invoice.reference),el('p',invoice.ordered_on+' · '+invoice.items.length+' Filamentpositionen','hint'));
  if(invoice.excluded.length)target.append(el('p','Zubehör / ausgeschlossene SKU: '+invoice.excluded.join(', '),'hint'));
  for(const item of invoice.items){
   const card=el('section',null,'invoice-line');
   card.append(el('strong',item.material+' · '+item.color),el('small',item.sku+' · '+item.manufacturer_code+' · '+item.grams+' g','hint'));
   const fields=el('div',null,'invoice-fields'),qty=el('input'),price=el('input');
   qty.type='number';qty.min='1';qty.max='500';qty.step='1';qty.value=item.quantity;
   price.inputMode='decimal';price.value=(item.gross_cents/100).toFixed(2).replace('.',',');
   const ql=el('label','Rollen'),pl=el('label','Positionspreis (€)');ql.append(qty);pl.append(price);fields.append(ql,pl);card.append(fields);
   qty.oninput=()=>{item.quantity=Number(qty.value);totals();};
   price.oninput=()=>{const v=price.value.trim().replace(',','.');item.gross_cents=/^\d{1,7}(?:\.\d{1,2})?$/.test(v)?Math.round(Number(v)*100):null;totals();};
   const note=el('p',item.learned?'Erlernte Zuordnung':item.filament_id?'Vorschlag gefunden':'Zuordnung erforderlich','hint');
   const newForm=el('div',null,'invoice-fields');newForm.hidden=true;
   const name=el('input'),code=el('input'),hex=el('input');name.value=item.color;code.placeholder='Automatisch';hex.type='color';hex.value='#808080';
   for(const [label,input] of [['Interner Name',name],['Interne Nummer',code],['Farbmuster',hex]]){const l=el('label',label);l.append(input);newForm.append(l);}
   item.new_product={color:name.value,internal_code:'',color_hex:hex.value};
   for(const input of [name,code,hex])input.addEventListener('input',()=>{item.new_product={color:name.value,internal_code:code.value,color_hex:hex.value};totals();});
   card.append(note,picker(item.filament_id,v=>{item.filament_id=/^\d+$/.test(v)?Number(v):null;item.new=v==='new';item.skip=v==='skip';newForm.hidden=!item.new;note.textContent=item.skip?'Wird übersprungen':item.new?'Neue interne Farbe':item.filament_id?'Zuordnung wird beim Buchen gelernt':'Zuordnung erforderlich';totals();}),newForm);target.append(card);
  }
  const check=el('input');check.type='checkbox';check.id='invoice-confirm-received';const label=el('label',' Alle gewählten Rollen sind tatsächlich angekommen.');label.prepend(check);check.addEventListener('change',totals);
  const total=el('p','','invoice-total');total.id='invoice-total';
  target.append(el('p','Positionspreise und zusätzliche Rechnungsrabatte bitte mit der PDF vergleichen. Übersprungene Positionen werden nicht nachträglich importiert.','hint'),label,total);totals();
 }
 function totals(){
  const button=$('invoice-book'),check=$('invoice-confirm-received');if(!invoice||!check){button.hidden=true;return;}
  const active=invoice.items.filter(x=>!x.skip),valid=active.length&&active.every(x=>(x.filament_id||x.new&&x.new_product.color.trim())&&Number.isInteger(x.quantity)&&x.quantity>=1&&x.quantity<=500&&Number.isInteger(x.gross_cents)&&x.gross_cents>=0);
  $('invoice-total').textContent=active.reduce((a,x)=>a+(Number.isInteger(x.quantity)?x.quantity:0),0)+' Rollen · '+money(active.reduce((a,x)=>a+(x.gross_cents||0),0));
  button.hidden=false;button.disabled=busy||!valid||!check.checked;
 }
 async function history(){
  const out=$('invoice-history-content');out.replaceChildren(el('p','Wird geladen …'));
  try{
   const data=await api('filament-invoice-overview');out.replaceChildren(el('h3','Erlernte Zuordnungen'));
   if(!data.aliases.length)out.append(el('p','Noch keine Zuordnungen.','hint'));
   for(const a of data.aliases){
    const row=el('section',null,'invoice-line');row.append(el('strong',a.material+' · '+a.color),el('small',a.sku,'hint'));
    let fid=a.filament_id;row.append(picker(fid,v=>{fid=Number(v)||null;},false));
    const save=el('button','Zuordnung speichern','secondary'),remove=el('button','Verknüpfung löschen','text-button');
    save.type=remove.type='button';
    save.onclick=async()=>{if(!fid)return;try{await api('filament-invoice-alias',{source_key:a.source_key,filament_id:fid});await history();status('Zuordnung geändert. Frühere Buchungen bleiben unverändert.');}catch(e){status(e.message);}};
    remove.onclick=async()=>{if(!confirm('Diese erlernte Zuordnung löschen?'))return;try{await api('filament-invoice-alias',{source_key:a.source_key,filament_id:null});await history();}catch(e){status(e.message);}};
    row.append(save,remove);out.append(row);
   }
   out.append(el('h3','Importierte Rechnungen'));
   if(!data.imports.length)out.append(el('p','Noch keine Rechnungen eingebucht.','hint'));
   for(const r of data.imports)out.append(el('p',r.ordered_on+' · '+r.reference+' · '+r.booked+' Rollen · '+money(r.total_cents)));
  }catch(e){out.replaceChildren(el('p',e.message||'Historie nicht verfügbar.'));}
 }
 async function open(settings=false){
  if(busy)return;invoice=null;$('invoice-review').replaceChildren();$('invoice-book').hidden=true;$('invoice-file').value='';status('');
  $('invoice-history').open=settings;
  if(!dlg.open)dlg.showModal();
  try{filamentData=await api('filaments');if(settings)await history();}catch(e){status(e.message);}
 }
 $('invoice-import-open').addEventListener('click',()=>open());
 $('invoice-settings').addEventListener('click',()=>open(true));
 $('invoice-close').addEventListener('click',()=>{if(!busy)dlg.close();});
 dlg.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 $('invoice-history').addEventListener('toggle',()=>{if($('invoice-history').open)history();});
 $('invoice-file').addEventListener('change',async e=>{
  const file=e.target.files?.[0];if(!file||busy)return;invoice=null;$('invoice-review').replaceChildren();$('invoice-book').hidden=true;
  if(file.size>12*1024*1024){status('PDF darf maximal 12 MB groß sein.');return;}
  setBusy(true);status('Rechnung wird lokal gelesen …');
  try{const response=await fetch('api/filament-invoice-pdf?batch=1',{method:'POST',headers:{'Content-Type':'application/pdf'},body:file,credentials:'same-origin'});
   const result=await response.json();if(!response.ok)throw Error(result.error||'PDF nicht lesbar.');invoice=result;review();status('Positionen erkannt. Bitte Zuordnungen prüfen.');
  }catch(e){status(e.message||'Rechnung konnte nicht gelesen werden.');}
  finally{setBusy(false);totals();e.target.value='';}
 });
 $('invoice-book').addEventListener('click',async()=>{
  if(busy||!invoice||!$('invoice-confirm-received')?.checked)return;
  setBusy(true);status('Rollen werden eingebucht …');
  try{const result=await api('filament-invoice-book',{...invoice,received:true});invoice=null;$('invoice-review').replaceChildren();$('invoice-book').hidden=true;
   status(result.booked+' Rollen eingebucht · '+money(result.total_cents));
   filamentData=await api('filaments');renderFilaments();window.ppFilamentStats?.refresh?.(true);if($('invoice-history').open)await history();
  }catch(e){status(e.message||'Buchung fehlgeschlagen.');}
  finally{setBusy(false);totals();}
 });
})();
