'use strict';
/* Simple new-roll intake: no old purchase/order/receipt workflow. */
(() => {
 const $=id=>document.getElementById(id);
 const dlg=$('filament-quick-dialog'),form=$('filament-quick-form');
 if(!dlg||!form)return;
 const filaments=()=>filamentData?.filaments||[];
 let submitting=false,requestKey='',resumeNewColor=false,returnToRoll=null,scanCode='',scanReader=null,scanGeneration=0,scanLibrary=null,scanBusy=false,scanExpectedId=null;

 let mailOffers=[],mailSelected=null,mailGeneration=0,gmailGeneration=0,gmailBusy=false;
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
 function viewError(message){
  const notice=$('filament-quick-error');
  notice.textContent=message||'';
  notice.hidden=!message;
 }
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
  if(!options.length){
   chooser.add(new Option('Noch keine Farbe angelegt',''));
  }else for(const f of options){
   const name=[f.brand,f.material,f.color,
    f.internal_code?'Intern '+f.internal_code:'',f.manufacturer_code?'#'+f.manufacturer_code:''].filter(Boolean).join(' · ');
   chooser.add(new Option(name,String(f.id)));
  }
  if(options.some(f=>f.id===selected))chooser.value=String(selected);
 }
 function chosenVendor(){
  const value=$('filament-quick-vendor').value;
  return value==='Andere'?$('filament-quick-vendor-other').value.trim():value;
 }
 function showVendor(){ $('filament-quick-vendor-other-wrap').hidden=$('filament-quick-vendor').value!=='Andere'; }
 function preview(){
  applyMailPrice();
  const f=current();
  const amount=Number($('filament-quick-quantity').value);
  const cents=euroCents($('filament-quick-price').value);
  const box=$('filament-quick-preview');
  if(!f){box.textContent='Lege zuerst eine Farbe an.';return;}
  const old=f.stock_qty||0;
  const priceText=f.price_cents==null?'noch kein Preis hinterlegt':money(f.price_cents);
  let html='<strong>Aktuell: '+old+' volle Rollen · Preisbasis '+priceText+'</strong>';
  if(Number.isInteger(amount)&&amount>=1&&amount<=500&&Number.isInteger(cents)&&cents>=0){
   const weight=f.price_cents==null?0:old;
   const newPrice=Math.floor((weight*(f.price_cents||0)+cents+(weight+amount)/2)/(weight+amount));
   html+='<span>Preis je Rolle: <b>'+money(Math.round(cents/amount))+'</b></span>';
   html+='<span>Nach Eingang: <b>'+(old+amount)+' volle Rollen</b> · GLD <b>'+money(newPrice)+'</b> je Rolle</span>';
   if(old&&!weight)html+='<small>Achtung: Für die bisherigen Rollen fehlt eine Preisbasis. Der GLD startet nur mit dem neuen Einkaufspreis.</small>';
  }else html+='<span>Stückzahl und tatsächlichen Gesamtpreis eintragen.</span>';
  box.innerHTML=html;
 }
 function open(preferredId=null){
  resetMailOffers();scanCode='';scanExpectedId=null;stopScan();$('material-scan-status').textContent='';
  if($('filament-rolls')?.open){
   returnToRoll=Number($('filament-rolls').dataset.filamentId);
   $('filament-rolls').close();
  }else returnToRoll=null;
  refillOptions(preferredId);
  form.reset();showVendor();$('material-invoice-status').textContent='';clearInvoicePreview();$('material-gmail-status').textContent='';gmailGeneration++;
  $('filament-quick-quantity').value='1';
  $('filament-quick-price').value='';
  if(preferredId!=null)$('filament-quick-id').value=String(preferredId);
  regenerateKey();
  viewError('');
  preview();
  if(!dlg.open)dlg.showModal();
  // Load the bundled scanner while the user is positioning the camera.
  loadScanner().catch(()=>{});
  refreshMailOffers();if(preferredId!=null)searchMaterialGmail(false);
  if(preferredId!=null)$('filament-quick-quantity').focus();
  else $('filament-quick-id').focus();
 }
 function close(){
  if(submitting)return;
  gmailGeneration++;clearInvoicePreview();stopScan();dlg.close();viewError('');
 }
 $('filament-quick-close').addEventListener('click',close);
 $('filament-quick-top').addEventListener('click',()=>open());
 $('filament-roll-add').addEventListener('click',()=>{
  open(Number($('filament-rolls').dataset.filamentId));
 });
 for(const name of ['filament-quick-id','filament-quick-quantity','filament-quick-price']){
  $(name).addEventListener(name==='filament-quick-id'?'change':'input',()=>{if(name==='filament-quick-id'&&scanExpectedId!=null&&Number($(name).value)!==scanExpectedId){scanCode='';scanExpectedId=null;scanStatus('Andere Farbe ausgewählt. Barcode-Zuordnung aufgehoben.');}if(name==='filament-quick-id')refreshMailOffers();preview();});
 }
 $('filament-quick-new-color').addEventListener('click',()=>{
  if(submitting)return;
  resumeNewColor=true;
  stopScan();dlg.close();
  if($('filament-rolls')?.open)$('filament-rolls').close();
  openFilamentEditor(null);
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(submitting)return;
  const f=current();
  if(!f){viewError('Bitte zuerst eine Filamentfarbe auswählen oder neu anlegen.');return;}
  const qty=Number($('filament-quick-quantity').value);
  if(mailSelected&&qty>mailSelected.quantity-mailSelected.received){viewError('Mehr Rollen als in dieser Bestellung offen.');return;}
  const price=euroCents($('filament-quick-price').value);
  if(!Number.isInteger(qty)||qty<1||qty>500){viewError('Bitte 1 bis 500 neue Rollen eingeben.');return;}
  if(!Number.isInteger(price)||price<0||price>500000*qty){
   viewError('Gesamtpreis bitte in Euro eingeben, z. B. 39,90.');return;
  }
  submitting=true;viewError('');
  const btn=$('filament-quick-save'),label=btn.textContent;
  btn.disabled=true;btn.textContent='Rollen werden eingebucht …';
  try{
   const booked=await api('filament-quick-book',{
    filament_id:f.id,quantity:qty,total_price_cents:price,vendor:chosenVendor(),request_key:requestKey,...(scanCode?{barcode:scanCode}:{}),...(mailSelected?{mail_line_id:mailSelected.id,mail_expected_received:mailSelected.received}:{})
   });
   filamentData=await api('filaments');
   renderFilaments();
   window.ppFilamentStats?.refresh?.(true);
   if(!booked||booked.stock_qty!==f.stock_qty+qty){
    // Idempotent retry may have already booked after a connection interruption.
    // Reload exact stock; never rebook with a new key just for display.
    const after=filaments().find(x=>x.id===f.id);
    if(!booked?.replayed&&after?.stock_qty!==f.stock_qty+qty)
     throw Error('Bestand wurde nicht eindeutig bestätigt. Bitte aktualisieren und prüfen.');
   }
   stopScan();dlg.close();
   if(typeof flash==='function'){
    flash(qty+' neue '+(qty===1?'Rolle':'Rollen')+' eingebucht · GLD '+money(booked.gld_cents));
   }
   if(returnToRoll!=null)openFilamentRolls(returnToRoll);
   returnToRoll=null;
   regenerateKey();
  }catch(ex){viewError(ex.message||'Buchung fehlgeschlagen. Bitte erneut versuchen.');}
  finally{submitting=false;btn.disabled=false;btn.textContent=label;}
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
 async function gmailStatus(){
  try{
   const status=await api('filament-gmail-status');
   $('material-gmail-configured').textContent=status.configured.length?'Verbunden: '+status.configured.map(s=>'Konto '+s).join(', '):'Noch kein Konto verbunden.';
   $('material-gmail-open').textContent=status.configured.length?'Gmail-Konten':'Gmail verbinden';
   return status.configured;
  }catch{return [];}
 }
 $('material-gmail-open').addEventListener('click',()=>{$('material-gmail-form').reset();$('material-gmail-config-status').textContent='';gmailStatus();$('material-gmail-dialog').showModal();});
 $('material-gmail-form').addEventListener('submit',async e=>{
  e.preventDefault();const button=$('material-gmail-save'),status=$('material-gmail-config-status');
  if(button.disabled)return;
  if(!window.isSecureContext){status.textContent='Bitte Home Assistant über eine sichere HTTPS-Verbindung öffnen, bevor du OAuth-Zugangsdaten eingibst.';return;}
  button.disabled=true;status.textContent='Google-Freigabe wird geprüft …';
  try{
   await api('filament-gmail-settings',{action:'save',slot:$('material-gmail-slot').value,client_id:$('material-gmail-client').value.trim(),client_secret:$('material-gmail-secret').value.trim(),refresh_token:$('material-gmail-refresh').value.trim()});
   $('material-gmail-client').value='';$('material-gmail-secret').value='';$('material-gmail-refresh').value='';status.textContent='Konto verbunden. Nur Lesezugriff.';
   await gmailStatus();
  }catch(e){status.textContent=e.message||'Verbindung fehlgeschlagen.';}finally{button.disabled=false;}
 });
 $('material-gmail-delete').addEventListener('click',async()=>{
  const status=$('material-gmail-config-status');
  try{await api('filament-gmail-settings',{action:'delete',slot:$('material-gmail-slot').value});status.textContent='Lokale Verbindung entfernt. Importierte Bestellungen bleiben erhalten.';gmailStatus();}
  catch(e){status.textContent=e.message||'Verbindung konnte nicht entfernt werden.';}
 });
 $('material-gmail-dialog').addEventListener('close',()=>{$('material-gmail-client').value='';$('material-gmail-secret').value='';$('material-gmail-refresh').value='';});
 async function searchMaterialGmail(force){
  const f=current(),gen=++gmailGeneration,status=$('material-gmail-status');
  if(!f){if(force)status.textContent='Bitte zuerst ein Filament auswählen.';return;}
  if(gmailBusy){status.textContent='Eine Gmail-Suche läuft bereits.';return;}
  gmailBusy=true;
  try{
   const configured=await gmailStatus();
   if(gen!==gmailGeneration||!dlg.open)return;
   if(!configured.length){if(force)status.textContent='Gmail ist noch nicht verbunden. Alternativ Bestelldaten importieren.';return;}
   status.textContent='Gmail-Bestellungen werden geprüft …';
   const result=await api('filament-gmail-sync',{id:f.id,force:!!force});
   if(gen!==gmailGeneration||!dlg.open||current()?.id!==f.id)return;
   if(result.busy){status.textContent='Eine andere Gmail-Suche läuft bereits.';return;}
   status.textContent=(result.cached?'Letzte Suche: ':'Gmail: ')+result.imported+' neue Positionen · '+result.review+' nicht eindeutig'+(result.errors?' · '+result.errors+' Konto-Verbindungsfehler':'')+'. Bestand unverändert.';
   if(!mailSelected)await refreshMailOffers();
  }catch(e){if(gen===gmailGeneration)status.textContent=e.message||'Gmail-Suche nicht verfügbar.';}
  finally{gmailBusy=false;}
 }
 $('material-gmail-search').addEventListener('click',()=>searchMaterialGmail(true));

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
  scanBusy=true;stopScan();scanCode='';scanExpectedId=null;
  scanStatus('Barcode gelesen. Filament wird zugeordnet …');viewError('');
  try{
   const result=await api('filament-barcode',{code});
   if(!dlg.open)return;
   scanCode=result.code;
   $('material-scan-code').value=result.code;
   if(result.filament_id){
    scanExpectedId=result.filament_id;
    refillOptions(result.filament_id);
    $('filament-quick-id').value=String(result.filament_id);
    scanStatus('Erkannt: '+(current()?.color||'Filament')+' · Barcode wird bei Buchung gespeichert.');
    refreshMailOffers();searchMaterialGmail(false);preview();$('filament-quick-quantity').focus();
   }else if(result.product){
    scanStatus('Neues Filament erkannt. Bitte Farbe prüfen und speichern.');
    resumeNewColor=true;dlg.close();openFilamentEditor(null);
    const f=$('filament-form'),p=result.product;
    for(const k of ['brand','material','color','manufacturer_code','purchase_url','color_hex','spool_g']){
     if(p[k]!=null&&f.elements[k]&&(k!=='purchase_url'||p[k].includes('?variant=')))f.elements[k].value=p[k];
    }
    f.elements.color_type.value='internal';updateProductionType();updateFilamentDuplicate();
   }else if(result.code.startsWith('PP-FILAMENT:')){
    scanCode='';scanStatus('Dieses Etikett gehört zu keinem vorhandenen Filament.');
   }else{
    $('filament-quick-id').value='';resetMailOffers();
    scanStatus('Unbekannter Barcode. Bitte vorhandene Farbe auswählen oder neue Farbe anlegen. Die Zuordnung wird beim Einbuchen gespeichert.');
    preview();
   }
  }catch(e){scanStatus(e.message||'Barcode nicht erkannt.');}
  finally{scanBusy=false;}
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
 dlg.addEventListener('close',stopScan);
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