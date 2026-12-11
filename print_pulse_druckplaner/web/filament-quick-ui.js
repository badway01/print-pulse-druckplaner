'use strict';
/* Simple new-roll intake: no old purchase/order/receipt workflow. */
(() => {
 const $=id=>document.getElementById(id);
 const dlg=$('filament-quick-dialog'),form=$('filament-quick-form');
 if(!dlg||!form)return;
 const filaments=()=>filamentData?.filaments||[];
 let submitting=false,requestKey='',resumeNewColor=false,returnToRoll=null,scanCode='',scanReader=null,scanGeneration=0,scanLibrary=null,scanBusy=false,scanExpectedId=null;

 let mailOffers=[],mailSelected=null,mailGeneration=0,newProduct=false,completed=false,session=0;
 const money=c=>c==null?'Preis unbekannt':(c/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
 function euroCents(raw){
  const value=String(raw||'').trim().replace(/€/g,'').replace(/\s/g,'');
  if(!value)return null;
  const v=value.includes(',')?value.replace(/\./g,'').replace(',','.'):value;
  if(!/^\d{1,5}(?:\.\d{1,2})?$/.test(v))return NaN;
  const [whole,fraction='']=v.split('.');
  return Number(whole)*100+Number(fraction.padEnd(2,'0'));
 }
 function current(){
  return filaments().find(f=>f.id===Number($('filament-quick-id').value));
 }
 function feedback(message,state='idle'){
  $('quick-feedback').dataset.state=state;$('quick-feedback-text').textContent=message;
  $('quick-feedback-icon').textContent=({success:'✓',error:'!',warning:'!',busy:'',idle:'ⓘ'})[state]||'';
 }
 function viewError(message){
  const notice=$('filament-quick-error');
  notice.textContent=message||'';notice.hidden=true;
  if(message)feedback(message,'error');
 }
 function busyState(value){
  submitting=value;dlg.dataset.quickBusy=String(value);
  $('quick-scroll').inert=value||completed;
  $('filament-quick-save').disabled=value||completed;
  $('filament-quick-close').disabled=value;
 }
 function sourceMode(){
  $('quick-source').hidden=newProduct;
  $('quick-new-product').hidden=!newProduct;
  $('filament-quick-title').textContent=newProduct?'Neue Rolle erfassen':'Rollen erfassen';
  const notice=$('quick-barcode-confirm');notice.hidden=!scanCode;
  notice.textContent=scanCode?'✓ Barcode übernommen · '+scanCode:'';
  $('quick-receipt').hidden=!newProduct&&!current();
 }
 function stepQuantity(delta){
  const input=$('filament-quick-quantity'),old=Number(input.value)||1;
  input.value=String(Math.max(1,Math.min(500,old+delta)));
  input.dispatchEvent(new Event('input',{bubbles:true}));
 }
 $('quick-qty-minus').onclick=()=>stepQuantity(-1);
 $('quick-qty-plus').onclick=()=>stepQuantity(1);
 function regenerateKey(){
  requestKey=(crypto.randomUUID?crypto.randomUUID().replace(/-/g,''):
   Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''));
 }
 function refillOptions(preferredId){
  const selected=preferredId??Number($('filament-quick-id').value);
  const options=filaments().slice().sort((a,b)=>
   (a.brand+' '+a.material+' '+a.color).localeCompare(b.brand+' '+b.material+' '+b.color,'de'));
  const chooser=$('filament-quick-id');
  chooser.replaceChildren();
  chooser.add(new Option('Farbe auswählen',''));
  for(const f of options)chooser.add(new Option([f.color,f.internal_code,f.material,f.brand].filter(Boolean).join(' · '),String(f.id)));
  if(options.some(f=>f.id===selected))chooser.value=String(selected);
 }
 function chosenProduct(){
  return {color:$('quick-new-color').value.trim(),brand:$('quick-new-brand').value.trim(),material:$('quick-new-material').value.trim(),color_hex:$('quick-new-hex').value,manufacturer_code:$('quick-new-code').value.trim(),spool_g:Number($('quick-new-grams').value)};
 }
 function closeColorList(){
  $('quick-color-list-panel').hidden=true;$('quick-color-toggle').setAttribute('aria-expanded','false');
 }
 function productMode(product=null){
  newProduct=product!==null;
  $('quick-new-product').hidden=!newProduct;
  if(newProduct){
   $('filament-quick-id').value='';
   $('quick-new-color').value=product.color||'';
   $('quick-new-brand').value=product.brand||'';
   $('quick-new-material').value=product.material||'PLA';
   $('quick-new-hex').value=/^#[0-9a-f]{6}$/i.test(product.color_hex||'')?product.color_hex:'#808080';
   $('quick-new-code').value=product.manufacturer_code||'';
   $('quick-new-grams').value=product.spool_g||1000;
   $('quick-new-number').textContent=filamentData?.next_internal_code||'Automatisch';
  }
  closeColorList();resetMailOffers();syncColorPicker();sourceMode();preview();
 }
 function syncColorPicker(){
  const f=current(),btn=$('quick-color-toggle');
  btn.textContent=newProduct?'Neue Farbe · intern':f?[f.color,f.internal_code,f.material].filter(Boolean).join(' · '):'Farbe auswählen';
 }
 function renderColorList(){
  const q=$('quick-color-search').value.trim().toLocaleLowerCase('de');
  const box=$('quick-color-list');box.replaceChildren();
  const colors=filaments().filter(f=>[f.color,f.brand,f.material,f.internal_code,f.manufacturer_code].join(' ').toLocaleLowerCase('de').includes(q)).sort((a,b)=>a.color.localeCompare(b.color,'de'));
  for(const f of colors){
   const b=document.createElement('button');b.type='button';b.className='quick-color-option';b.dataset.quickColor=String(f.id);
   const dot=document.createElementNS('http://www.w3.org/2000/svg','svg');dot.setAttribute('class','quick-color-dot');dot.setAttribute('viewBox','0 0 32 32');const circle=document.createElementNS('http://www.w3.org/2000/svg','circle');circle.setAttribute('cx','16');circle.setAttribute('cy','16');circle.setAttribute('r','15');circle.setAttribute('fill',/^#[0-9a-f]{6}$/i.test(f.color_hex||'')?f.color_hex:'#808080');dot.append(circle);
   const name=document.createElement('span'),title=document.createElement('strong'),meta=document.createElement('small');
   title.textContent=[f.color,f.internal_code].filter(Boolean).join(' · ');meta.textContent=f.brand+' · '+f.material;
   name.append(title,meta);b.append(dot,name);
   b.addEventListener('click',()=>{$('filament-quick-id').value=String(f.id);newProduct=false;$('quick-new-product').hidden=true;closeColorList();$('filament-quick-id').dispatchEvent(new Event('change'));});
   box.append(b);
  }
  if(!colors.length)box.textContent='Keine passende Farbe.';
 }
 $('quick-color-toggle').addEventListener('click',()=>{
  const panel=$('quick-color-list-panel');if(!panel.hidden){closeColorList();return;}
  panel.hidden=false;$('quick-color-toggle').setAttribute('aria-expanded','true');$('quick-color-search').value='';renderColorList();$('quick-color-search').focus();
 });
 $('quick-color-search').addEventListener('input',renderColorList);
 for(const id of ['quick-new-color','quick-new-brand','quick-new-material','quick-new-hex','quick-new-code','quick-new-grams'])$(id).addEventListener('input',preview);
 function chosenVendor(){
  const value=$('filament-quick-vendor').value;
  return value==='Andere'?$('filament-quick-vendor-other').value.trim():value;
 }
 function showVendor(){ $('filament-quick-vendor-other-wrap').hidden=$('filament-quick-vendor').value!=='Andere'; }
 function preview(){
  applyMailPrice();
  const f=newProduct?{stock_qty:0,price_cents:null}:current();
  syncColorPicker();
  const amount=Number($('filament-quick-quantity').value);
  const cents=euroCents($('filament-quick-price').value);
  const box=$('filament-quick-preview');sourceMode();
  $('quick-qty-minus').disabled=amount<=1;$('quick-qty-plus').disabled=amount>=500;
  const save=$('filament-quick-save');
  if(!submitting&&!completed)save.textContent=(newProduct?'Farbe anlegen & ':'')+(Number.isInteger(amount)&&amount>0?amount+' '+(amount===1?'Rolle':'Rollen'):'Rollen')+' einbuchen';
  if(!f){box.textContent='';$('quick-current-stock').textContent='Aktueller Bestand: –';save.disabled=true;return;}
  if(!submitting&&!completed)save.disabled=false;
  const old=f.stock_qty||0;
  $('quick-current-stock').textContent='Aktueller Bestand: '+old+' '+(old===1?'Rolle':'Rollen');
  let html='';
  if(Number.isInteger(amount)&&amount>=1&&amount<=500&&Number.isInteger(cents)&&cents>=0){
   const weight=f.price_cents==null?0:old;
   const newPrice=Math.floor((weight*(f.price_cents||0)+cents+(weight+amount)/2)/(weight+amount));
   html+='<span>Neuer Lagerbestand <b>'+(old+amount)+' volle Rollen</b></span>';
   html+='<span>Preis je Rolle <b>'+money(Math.round(cents/amount))+'</b></span>';
   html+='<span>GLD je Rolle <b>'+money(newPrice)+'</b></span>';
   if(old&&!weight)html+='<small>Achtung: Für die bisherigen Rollen fehlt eine Preisbasis. Der GLD startet nur mit dem neuen Einkaufspreis.</small>';
  }else html+='<span>Stückzahl und tatsächlichen Gesamtpreis eintragen.</span>';
  box.innerHTML=html;
 }
 function open(preferredId=null){
  session++;scanBusy=false;completed=false;busyState(false);
  $('quick-done').hidden=true;$('quick-next').hidden=true;$('filament-quick-save').hidden=false;
  $('quick-unknown').hidden=true;$('quick-new-more').open=false;
  resetMailOffers();scanCode='';scanExpectedId=null;stopScan();$('material-scan-status').textContent='';
  if($('filament-rolls')?.open){
   returnToRoll=Number($('filament-rolls').dataset.filamentId);
   $('filament-rolls').close();
  }else returnToRoll=null;
  refillOptions(preferredId);
  form.reset();showVendor();$('material-invoice-status').textContent='';clearInvoicePreview();
  $('filament-quick-quantity').value='1';
  $('filament-quick-price').value='';
  $('filament-quick-id').value=preferredId!=null?String(preferredId):'';
  newProduct=false;$('quick-new-product').hidden=true;closeColorList();$('quick-purchase-options').open=false;
  regenerateKey();
  viewError('');feedback('Farbe, Anzahl und Gesamtpreis eingeben.');
  preview();
  if(!dlg.open)dlg.showModal();
  $('quick-scroll').scrollTop=0;
  // Load the bundled scanner while the user is positioning the camera.
  loadScanner().catch(()=>{});
  refreshMailOffers();
  if(preferredId!=null)$('filament-quick-quantity').focus();
  else $('material-scan-start').focus();
 }
 function close(){
  if(submitting)return;
  const resume=completed?returnToRoll:null;returnToRoll=null;
  session++;scanBusy=false;clearInvoicePreview();stopScan();dlg.close();viewError('');
  if(resume!=null)openFilamentRolls(resume);
 }
 function openNew(){
  open();productMode({});feedback('Neue Farbe, Anzahl und Gesamtpreis eingeben.');
  $('quick-new-brand').focus();
 }
 $('quick-done').onclick=close;
 $('quick-next').onclick=()=>open();
 $('quick-change-source').onclick=()=>{
  newProduct=false;resetMailOffers();$('filament-quick-id').value='';
  $('filament-quick-price').value='';sourceMode();preview();
  $('quick-unknown').hidden=!scanCode||scanExpectedId!=null;
  feedback('Barcode scannen oder eine Farbe auswählen.');
 };
 $('quick-assign-existing').onclick=()=>{
  $('quick-unknown').hidden=true;
  $('quick-color-toggle').click();
 };
 $('quick-create-scanned').onclick=()=>$('filament-quick-new-color').click();
 $('quick-catalog-only').onclick=()=>{
  if(submitting)return;
  close();openFilamentEditor(null);
 };
 $('filament-quick-close').addEventListener('click',close);
 $('filament-quick-top').addEventListener('click',()=>open());
 $('filament-add').addEventListener('click',openNew);
 $('filament-roll-add').addEventListener('click',()=>{
  open(Number($('filament-rolls').dataset.filamentId));
 });
 for(const name of ['filament-quick-id','filament-quick-quantity','filament-quick-price']){
  $(name).addEventListener(name==='filament-quick-id'?'change':'input',()=>{if(name==='filament-quick-id'&&scanExpectedId!=null&&Number($(name).value)!==scanExpectedId){scanCode='';scanExpectedId=null;scanStatus('Andere Farbe ausgewählt. Barcode-Zuordnung aufgehoben.');}if(name==='filament-quick-id'){newProduct=false;$('quick-new-product').hidden=true;$('quick-unknown').hidden=true;$('filament-quick-price').value='';refreshMailOffers();feedback(scanCode?'Barcode zugeordnet. Wird beim Einbuchen gespeichert.':'Anzahl und Gesamtpreis eingeben.',scanCode?'success':'idle');}preview();});
 }
 $('filament-quick-new-color').addEventListener('click',()=>{
  if(submitting)return;
  stopScan();if(scanExpectedId!=null){scanCode='';scanExpectedId=null;}$('filament-quick-price').value='';
  $('quick-unknown').hidden=true;productMode({});feedback(scanCode?'Barcode übernommen. Neue Farbe und Wareneingang ergänzen.':'Neue Farbe und Wareneingang ergänzen.');$('quick-new-brand').focus();
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(submitting||completed)return;
  const f=current(),product=newProduct?chosenProduct():null;
  if(!f&&!product){viewError('Bitte zuerst eine Filamentfarbe auswählen oder neu anlegen.');return;}
  if(product&&(!product.color||!product.brand||!product.material||!Number.isInteger(product.spool_g)||product.spool_g<1)){viewError('Bitte Farbe, Hersteller und Material angeben.');return;}
  const qty=Number($('filament-quick-quantity').value);
  if(mailSelected&&qty>mailSelected.quantity-mailSelected.received){viewError('Mehr Rollen als in dieser Bestellung offen.');return;}
  const price=euroCents($('filament-quick-price').value);
  if(!Number.isInteger(qty)||qty<1||qty>500){viewError('Bitte 1 bis 500 neue Rollen eingeben.');return;}
  if(!Number.isInteger(price)||price<0||price>500000*qty){
   viewError('Gesamtpreis bitte in Euro eingeben, z. B. 39,90.');return;
  }
  viewError('');busyState(true);feedback('Rollen werden eingebucht …','busy');
  const btn=$('filament-quick-save');btn.textContent='Wird eingebucht …';
  let booked;
  try{
   booked=await api('filament-quick-book',{
    ...(product?{new_filament:product}:{filament_id:f.id}),quantity:qty,total_price_cents:price,vendor:chosenVendor(),request_key:requestKey,...(scanCode?{barcode:scanCode}:{}),...(mailSelected?{mail_line_id:mailSelected.id,mail_expected_received:mailSelected.received}:{})
   });
   if(!booked||!Number.isInteger(booked.stock_qty)||!Number.isInteger(booked.filament_id))throw Error('Buchung nicht eindeutig bestätigt. Bitte mit derselben Buchungskennung erneut versuchen.');
  }catch(ex){
   busyState(false);preview();viewError(ex.message||'Buchung nicht bestätigt. Bitte erneut versuchen.');return;
  }
  // The committed response is authoritative, even if a subsequent refresh fails.
  completed=true;stopScan();
  $('filament-quick-title').textContent='Wareneingang gespeichert';
  $('filament-quick-save').hidden=true;$('quick-done').hidden=false;$('quick-next').hidden=false;
  feedback(qty+' '+(qty===1?'Rolle':'Rollen')+' eingebucht. Neuer Bestand: '+booked.stock_qty+' volle Rollen · GLD '+money(booked.gld_cents)+(scanCode?' · Barcode gespeichert.':'.'),'success');
  busyState(false);
  try{
   filamentData=await api('filaments');
   if(product&&filamentCategory==='catalog')filamentCategory='internal';
   renderFilaments();window.ppFilamentStats?.refresh?.(true);
  }catch{/* confirmed write remains successful */}

 });


 function resetMailOffers(){
  mailGeneration++;mailOffers=[];mailSelected=null;
  $('mail-offer-panel').hidden=true;$('mail-offer-select').replaceChildren();
  $('mail-offer-status').textContent='';$('filament-quick-price').readOnly=false;
 }
 function applyMailPrice(){
  const price=$('filament-quick-price');
  price.readOnly=!!mailSelected;
  if(mailSelected){const vendor=$('filament-quick-vendor');vendor.value=[...vendor.options].some(o=>o.value===mailSelected.vendor)?mailSelected.vendor:'Andere';if(vendor.value==='Andere')$('filament-quick-vendor-other').value=mailSelected.vendor;showVendor();}
  if(!mailSelected)return;
  const n=Number($('filament-quick-quantity').value),line=mailSelected,remaining=line.quantity-line.received;
  if(!Number.isInteger(n)||n<1||n>remaining){price.value='';$('mail-offer-status').textContent=remaining+' Rollen offen. Bitte Menge anpassen.';return;}
  const rounded=q=>Math.floor((line.paid_cents*q+Math.floor(line.quantity/2))/line.quantity);
  price.value=((rounded(line.received+n)-rounded(line.received))/100).toFixed(2).replace('.',',');
  $('mail-offer-status').textContent=line.received+' von '+line.quantity+' Rollen bereits erhalten · '+remaining+' offen · Preis aus Bestellung';
 }
 async function refreshMailOffers(){
  const old=mailSelected;resetMailOffers();
  if(old)$('filament-quick-price').value='';
  const f=current(),generation=mailGeneration;
  if(!f)return;
  try{
   const result=await api('filament-mail-offers',{id:f.id});
   if(generation!==mailGeneration||!dlg.open||current()?.id!==f.id)return;
   mailOffers=result.offers||[];
   if(!mailOffers.length)return;
   const select=$('mail-offer-select');
   select.add(new Option('Manuell ohne Bestellabgleich',''));
   for(const o of mailOffers)select.add(new Option(o.vendor+' · '+o.ordered_on+' · '+(o.quantity-o.received)+' offen · '+money(o.paid_cents)+' gesamt',String(o.id)));
   $('mail-offer-panel').hidden=false;
   if(mailOffers.length===1&&!$('filament-quick-price').value){select.value=String(mailOffers[0].id);mailSelected=mailOffers[0];}
   else $('mail-offer-status').textContent='Passende offene Bestellpositionen vorhanden. Bitte auswählen.';
   preview();
  }catch(e){if(generation===mailGeneration)$('mail-offer-status').textContent='Bestellabgleich nicht verfügbar.';}
 }
 $('mail-offer-select').addEventListener('change',()=>{
  const selected=Number($('mail-offer-select').value);
  mailSelected=mailOffers.find(o=>o.id===selected)||null;
  if(!mailSelected){$('filament-quick-price').value='';$('mail-offer-status').textContent='Manuelle Buchung ohne Bestellabgleich.';}
  preview();
 });
 $('filament-quick-vendor').addEventListener('change',()=>{
  showVendor();
  if(mailSelected&&chosenVendor()!==mailSelected.vendor){
   mailSelected=null;$('mail-offer-select').value='';$('filament-quick-price').value='';preview();
  }
 });
 $('material-invoice-save').addEventListener('click',async()=>{
  const b=$('material-invoice-save'),status=$('material-invoice-status'),f=current();
  if(!f){status.textContent='Bitte zuerst die Filamentfarbe auswählen.';return;}
  const vendor=chosenVendor(),reference=$('material-invoice-reference').value.trim(),ordered_on=$('material-invoice-date').value;
  const quantity=Number($('material-invoice-qty').value),paid_cents=euroCents($('material-invoice-price').value);
  if(!vendor||!reference||!ordered_on||!Number.isInteger(quantity)||quantity<1||quantity>500||!Number.isInteger(paid_cents)||paid_cents<0){status.textContent='Händler, Bestellnummer, Datum, Menge und bestätigten Positionspreis eingeben.';return;}
  b.disabled=true;
  try{
   const result=await api('filament-mail-import',{action:'position',vendor,reference,ordered_on,filament_id:f.id,quantity,paid_cents});
   status.textContent=result.duplicate?'Position bereits vorhanden.':'Bestellposition übernommen. Bestand unverändert.';
   $('filament-quick-price').value='';await refreshMailOffers();
   const match=mailOffers.find(o=>o.vendor===vendor&&o.reference===reference);
   if(match){$('mail-offer-select').value=String(match.id);mailSelected=match;preview();}
  }catch(e){status.textContent=e.message||'Bestellposition nicht übernommen.';}
  finally{b.disabled=false;}
 });
 $('mail-import-button').addEventListener('click',async()=>{
  const button=$('mail-import-button'),status=$('mail-import-status');
  if(button.disabled)return;button.disabled=true;
  try{
   const data=JSON.parse($('mail-import-text').value);
   const orders=Array.isArray(data)?data:[data];
   if(!orders.length||orders.length>30)throw Error('Bitte 1 bis 30 Bestellungen importieren.');
   let count=0,duplicates=0;
   for(const order of orders){const result=await api('filament-mail-import',order);count+=result.imported||0;if(result.duplicate)duplicates++;}
   status.textContent=count+' Positionen übernommen · '+duplicates+' bereits vorhanden. Bestand unverändert.';
   $('mail-import-text').value='';refreshMailOffers();
  }catch(e){status.textContent='Import: '+(e.message||'Ungültige Daten')+'. Bereits übernommene Bestellungen bleiben erhalten.';}
  finally{button.disabled=false;}
 });


 function clearInvoicePreview(){
  $('material-invoice-extract').textContent='';$('material-invoice-extract').hidden=true;
  $('material-invoice-image').removeAttribute('src');$('material-invoice-image').hidden=true;
  $('material-invoice-file-status').textContent='';
 }
 $('material-invoice-file').addEventListener('change',async e=>{
  const file=e.target.files?.[0];clearInvoicePreview();e.target.value='';if(!file)return;
  const status=$('material-invoice-file-status');
  try{
   if(file.size>12*1024*1024)throw Error('Datei darf maximal 12 MB groß sein.');
   if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){
    status.textContent='PDF wird lokal gelesen …';
    const response=await fetch('api/filament-invoice-pdf',{method:'POST',headers:{'Content-Type':'application/pdf'},body:file,credentials:'same-origin'});
    const result=await response.json();if(!response.ok)throw Error(result.error||'PDF nicht lesbar.');
    if(!dlg.open)return;
    $('material-invoice-extract').textContent=result.text;$('material-invoice-extract').hidden=false;
    // Prefill only an unambiguous Amazon reference; never guess the item price.
    const refs=[...new Set(result.text.match(/\b\d{3}-\d{7}-\d{7}\b/g)||[])];
    if(refs.length===1){$('material-invoice-reference').value=refs[0];$('filament-quick-vendor').value='Amazon';showVendor();}
    status.textContent='PDF-Text gelesen. Bitte Menge und tatsächlichen Positionspreis bestätigen.';
   }else if(file.type.startsWith('image/')){
    const fr=new FileReader();fr.onload=()=>{if(!dlg.open)return;$('material-invoice-image').src=fr.result;$('material-invoice-image').hidden=false;};
    fr.readAsDataURL(file);status.textContent='Screenshot wird angezeigt. Bitte die Positionsdaten aus der Übersicht bestätigen.';
   }else throw Error('Bitte PDF oder Bild auswählen.');
  }catch(e){status.textContent=e.message||'Datei nicht lesbar.';}
 });
 function scanStatus(message){$('material-scan-status').textContent=message;}
 function stopScan(){
  scanGeneration++;
  try{scanReader?.reset();}catch{}
  scanReader=null;
  const video=$('material-scan-video');
  if(video.srcObject){for(const track of video.srcObject.getTracks())track.stop();video.srcObject=null;}
  video.hidden=true;$('material-scan-stop').hidden=true;
 }
 function loadScanner(){
  if(window.ZXing)return Promise.resolve(window.ZXing);
  if(!scanLibrary)scanLibrary=new Promise((resolve,reject)=>{
   const script=document.createElement('script');script.src='zxing-local.js';
   script.onload=()=>window.ZXing?resolve(window.ZXing):reject(Error('Scanner nicht verfügbar.'));
   script.onerror=()=>reject(Error('Scanner nicht verfügbar. Barcode bitte manuell eingeben.'));
   document.head.append(script);
  }).catch(e=>{scanLibrary=null;throw e;});
  return scanLibrary;
 }
 async function recognize(code){
  if(scanBusy||submitting||!dlg.open)return;
  scanBusy=true;const scanSession=session;stopScan();scanCode='';scanExpectedId=null;$('quick-unknown').hidden=true;
  resetMailOffers();$('filament-quick-price').value='';
  scanStatus('Barcode gelesen. Filament wird zugeordnet …');viewError('');feedback('Barcode wird geprüft …','busy');
  try{
   const result=await api('filament-barcode',{code});
   if(!dlg.open||session!==scanSession)return;
   scanCode=result.code;
   $('material-scan-code').value=result.code;
   if(result.filament_id){
    newProduct=false;$('quick-new-product').hidden=true;closeColorList();
    scanExpectedId=result.filament_id;
    refillOptions(result.filament_id);
    $('filament-quick-id').value=String(result.filament_id);
    scanStatus('Erkannt: '+(current()?.color||'Filament')+' · Barcode wird bei Buchung gespeichert.');feedback('Farbe erkannt. Anzahl und Gesamtpreis bestätigen.','success');
    refreshMailOffers();preview();$('filament-quick-quantity').focus();
   }else if(result.product){
    productMode(result.product);
    scanStatus('Neue Farbe erkannt. Anzahl und Gesamtpreis eingeben. Die Farbe wird beim Einbuchen automatisch angelegt.');feedback('Barcode übernommen. Anzahl und Gesamtpreis eingeben.','success');
    $('filament-quick-quantity').focus();
   }else if(result.code.startsWith('PP-FILAMENT:')){
    scanCode='';scanStatus('Dieses Etikett gehört zu keinem vorhandenen Filament.');feedback('Dieses Etikett gehört zu keiner vorhandenen Farbe.','error');
   }else{
    newProduct=false;$('quick-new-product').hidden=true;$('filament-quick-id').value='';resetMailOffers();
    scanStatus('Barcode erfolgreich gelesen.');$('quick-unknown').hidden=false;
    feedback('Unbekannter Barcode. Bitte Zuordnung oder Neuanlage wählen.','warning');preview();
    $('quick-unknown').scrollIntoView({block:'nearest'});
   }
  }catch(e){if(session===scanSession){scanStatus(e.message||'Barcode nicht erkannt.');feedback(e.message||'Barcode nicht erkannt.','error');}}
  finally{if(session===scanSession)scanBusy=false;}
 }
 $('material-scan-find').addEventListener('click',()=>recognize($('material-scan-code').value));
 $('material-scan-code').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();recognize(e.currentTarget.value);}});
 $('material-scan-stop').addEventListener('click',stopScan);
 $('material-scan-start').addEventListener('click',async()=>{
  stopScan();const generation=scanGeneration;
  if(!navigator.mediaDevices?.getUserMedia){scanStatus('Live-Kamera nicht freigegeben. Bitte Foto aufnehmen oder EAN eingeben.');return;}
  try{
   const ZX=await loadScanner();if(generation!==scanGeneration||!dlg.open)return;
   const video=$('material-scan-video');video.hidden=false;$('material-scan-stop').hidden=false;
   scanReader=new ZX.BrowserMultiFormatReader();
   scanStatus('Barcode vor die Kamera halten.');
   await scanReader.decodeFromConstraints({video:{facingMode:{ideal:'environment'}},audio:false},video,(result)=>{
    if(result&&generation===scanGeneration)recognize(result.getText());
   });
  }catch(e){if(generation===scanGeneration){stopScan();scanStatus('Live-Kamera nicht verfügbar. Bitte Foto aufnehmen oder EAN eingeben.');}}
 });
 $('material-scan-photo').addEventListener('change',async e=>{
  const file=e.target.files?.[0];e.target.value='';if(!file)return;
  stopScan();const generation=scanGeneration;scanStatus('Foto wird lokal ausgewertet …');
  try{
   if(file.size>20000000)throw Error('Foto zu groß.');
   const img=new Image(),reader=new FileReader();
   const loaded=loadScanner();
   const data=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=data;});
   const ZX=await loaded;
   if(generation!==scanGeneration||!dlg.open)return;
   const decoder=new ZX.BrowserMultiFormatReader();
   let result;
   // Full-resolution phone photos can be unnecessarily expensive for ZXing.
   // First try a smaller image, then fall back to the original for tiny codes.
   if(Math.max(img.naturalWidth,img.naturalHeight)>1800){
    const scale=1800/Math.max(img.naturalWidth,img.naturalHeight);
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    const small=new Image();
    await new Promise((resolve,reject)=>{small.onload=resolve;small.onerror=reject;small.src=canvas.toDataURL('image/jpeg',.92);});
    try{result=await decoder.decodeFromImageElement(small);}catch{}
   }
   if(!result&&generation===scanGeneration&&dlg.open){
    scanStatus('Barcode wird im Originalfoto gesucht …');
    result=await new ZX.BrowserMultiFormatReader().decodeFromImageElement(img);
   }
   if(result&&generation===scanGeneration)await recognize(result.getText());
  }catch(e){if(generation===scanGeneration)scanStatus('Kein lesbarer Barcode. Bitte näher fotografieren oder EAN manuell eingeben.');}
 });
 dlg.addEventListener('close',()=>{session++;scanBusy=false;stopScan();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopScan();});

 // If the user creates a new colour inside the existing catalog editor,
 // reopen the direct-booking dialog with that colour already selected.
 window.ppFilamentQuick={
  open,
  resumeAfterColor(id){
   if(!resumeNewColor)return;
   resumeNewColor=false;
   const previousScan=scanCode;
   open(id);scanCode=previousScan;scanExpectedId=scanCode?id:null;
   if(scanCode)$('material-scan-status').textContent='Barcode wird bei Buchung gespeichert.';
  }
 };
})();