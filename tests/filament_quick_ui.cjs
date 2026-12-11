'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  const base='http://127.0.0.1:8099';
  const create=await page.request.post(base+'/api/filament',{data:{
   action:'save',id:null,brand:'Bambu Lab',material:'PLA Basic',
   color:'GLD Testfarbe',color_hex:'#ddffee',
   stock_qty:2,open_qty:0,internal_code:'',manufacturer_code:'',
   notes:'',purchase_url:'',price:'10,00'
  }});
  assert.equal(create.status(),200,await create.text());
  const all=await create.json();
  const target=all.filaments.find(f=>f.color==='GLD Testfarbe');
  assert(target?.id);
  await page.goto(base+'/');
  await page.locator('[data-workspace="filament"]').click();
  await page.locator('#filament-rows [data-filament-rolls="'+target.id+'"]').click();
  assert.equal(await page.locator('#filament-rolls').isVisible(),true);
  assert.equal(await page.locator('#filament-rolls-full').textContent(),'2');
  await page.locator('#filament-roll-add').click();
  assert.equal(await page.locator('#filament-quick-dialog').isVisible(),true);
  assert.equal(await page.locator('#filament-quick-id').inputValue(),String(target.id));
  await page.locator('#filament-quick-quantity').fill('3');
  await page.locator('#filament-quick-price').fill('42,00');
  assert((await page.locator('#filament-quick-preview').textContent()).includes('12,40'));
  assert((await page.locator('#filament-quick-preview').textContent()).includes('14,00'));
  await page.locator('#filament-quick-save').click();
  await page.locator('#quick-done').waitFor({state:'visible'});
  assert.equal(await page.locator('#quick-feedback').getAttribute('data-state'),'success');
  await page.locator('#quick-done').click();
  await page.locator('#filament-quick-dialog').waitFor({state:'hidden'});
  await page.locator('#filament-rolls').waitFor({state:'visible'});
  assert.equal(await page.locator('#filament-rolls-full').textContent(),'5');
  assert.equal(await page.locator('#pp-purchase-shell').isVisible(),false,
   'old purchase/receipt workflow must not be visible');
  await page.locator('#filament-rolls [data-close="filament-rolls"]').click();
  await page.locator('#filament-quick-top').click();
  await page.locator('#quick-color-toggle').click();
  await page.locator('[data-quick-color="'+target.id+'"]').click();
  await page.locator('#filament-quick-quantity').fill('1');
  await page.locator('#filament-quick-price').fill('10,00');
  assert((await page.locator('#filament-quick-preview').textContent()).includes('12,00'));
  await page.locator('#filament-quick-save').click();
  await page.locator('#quick-done').waitFor({state:'visible'});
  assert.equal(await page.locator('#quick-feedback').getAttribute('data-state'),'success');
  await page.locator('#quick-done').click();
  await page.locator('#filament-quick-dialog').waitFor({state:'hidden'});
  const current=await page.request.get(base+'/api/filaments').then(r=>r.json());
  const spool=current.filaments.find(f=>f.id===target.id);
  assert.equal(spool.stock_qty,6);
  assert.equal(spool.price_cents,1200);
  assert.equal(spool.gl_d_active,1);
  await page.locator('#filament-quick-top').click();
  await page.locator('#quick-color-toggle').click();
  await page.locator('[data-quick-color="'+target.id+'"]').click();
  await page.locator('#quick-purchase-options > summary').click();
  await page.locator('.material-mail-import > summary').click();
  await page.locator('.material-mail-import > details > summary').click();
  await page.locator('#mail-import-text').fill(JSON.stringify({vendor:'Bambu Lab',reference:'UI-PARTIAL',ordered_on:'2026-01-01',lines:[{brand:'Bambu Lab',material:'PLA Basic',color:'GLD Testfarbe',quantity:4,grams:1000,paid_cents:3602}]}));
  await page.locator('#mail-import-button').click();
  await page.waitForFunction(()=>document.getElementById('mail-import-status').textContent.includes('1 Positionen'));
  await page.locator('#mail-offer-panel').waitFor({state:'visible'});
  await page.waitForFunction(()=>document.getElementById('filament-quick-price').value==='9,01');
  await page.locator('#filament-quick-quantity').fill('2');
  assert.equal(await page.locator('#filament-quick-price').inputValue(),'18,01');
  await page.locator('#filament-quick-save').click();
  await page.locator('#quick-done').waitFor({state:'visible'});
  assert.equal(await page.locator('#quick-feedback').getAttribute('data-state'),'success');
  await page.locator('#quick-done').click();
  await page.locator('#filament-quick-dialog').waitFor({state:'hidden'});
  const offers=await page.request.post(base+'/api/filament-mail-offers',{data:{id:target.id}}).then(r=>r.json());
  assert.equal(offers.offers[0].received,2);
  await page.locator('[data-material-detail="'+target.id+'"]').click();
  await page.locator('#material-detail-content').getByText('Einkaufshistorie', {exact:false}).waitFor();
  assert((await page.locator('#material-detail-content').textContent()).includes('Bambu Lab'));
  await page.locator('[data-close="material-detail-dialog"]').click();

  await page.locator('#filament-quick-top').click();
  await page.locator('#quick-source details summary').first().click();
  await page.locator('#material-scan-code').fill('ZIRO-UI-PLA');
  await page.locator('#material-scan-find').click();
  await page.locator('#quick-unknown').waitFor({state:'visible'});
  await page.locator('#quick-create-scanned').click();
  assert.equal(await page.locator('#quick-barcode-confirm').isVisible(),true);
  await page.locator('#quick-new-color').fill('UI Neue Farbe');
  await page.locator('#quick-new-brand').fill('ZIRO');
  await page.locator('#quick-qty-plus').click();
  assert.equal(await page.locator('#filament-quick-quantity').inputValue(),'2');
  await page.locator('#filament-quick-price').fill('22,10');
  assert.equal(await page.locator('#filament-editor').isVisible(),false);
  await page.locator('#filament-quick-save').click();
  await page.locator('#quick-done').waitFor({state:'visible'});
  assert.equal(await page.locator('#quick-feedback').getAttribute('data-state'),'success');
  await page.locator('#quick-done').click();
  await page.locator('#filament-quick-dialog').waitFor({state:'hidden'});
  const data2=await page.request.get(base+'/api/filaments').then(r=>r.json());
  const newColor=data2.filaments.find(f=>f.color==='UI Neue Farbe');
  assert.equal(newColor.stock_qty,2);
  assert(newColor.barcodes.includes('ZIRO-UI-PLA'));
  const scanned=await page.request.post(base+'/api/filament-barcode',{data:{code:'ZIRO-UI-PLA'}}).then(r=>r.json());
  assert.equal(scanned.filament_id,newColor.id);
  await page.locator('#filament-add').click();
  assert.equal(await page.locator('#quick-new-product').isVisible(),true);
  assert.equal(await page.locator('#filament-quick-quantity').inputValue(),'1');
  await page.locator('#filament-quick-close').click();
  assert(/^I-\d+$/.test(newColor.internal_code));
  await page.locator('[data-filament-category="internal"]').click();
  await page.locator('[data-filament-line="'+newColor.id+'"]').waitFor();
  assert.equal(await page.locator('[data-filament-line="'+target.id+'"]').count(),0);
  assert.equal(await page.locator('#filament-statistics').isVisible(),false);
  await page.locator('[data-filament-category="catalog"]').click();
  assert.equal(await page.locator('[data-filament-line="'+newColor.id+'"]').count(),0);
  await page.locator('[data-filament-line="'+target.id+'"]').waitFor();
  await page.locator('[data-filament-category="all"]').click();
  assert.equal(await page.locator('#material-full').isVisible(),true);
  assert.equal(await page.locator('#bambu-history').isVisible(),false);
  assert.equal(await page.locator('#filament-forecast').isVisible(),false);
  await page.screenshot({path:'/tmp/lager-material-mobile.png',fullPage:false});
  await page.setViewportSize({width:1280,height:900});
  await page.screenshot({path:'/tmp/lager-material-desktop.png',fullPage:false});
  await page.locator('[data-filament-view="stats"]').click();
  await page.locator('#filament-stats-tiles .filament-stats-tile').first().waitFor();
  assert.equal(await page.locator('#filament-rows').isVisible(),false);
  await page.screenshot({path:'/tmp/lager-material-statistik.png',fullPage:false});
  await page.locator('[data-filament-view="cart"]').click();
  assert.equal(await page.locator('#filament-forecast').isVisible(),true);
  assert.equal(await page.locator('#filament-statistics').isVisible(),false);
  await page.locator('[data-filament-view="connections"]').click();
  assert.equal(await page.locator('#bambu-history').isVisible(),true);
  assert.equal(await page.locator('#filament-rows').isVisible(),false);
  await page.locator('[data-filament-view="colors"]').click();

  // Invoice UX: show history first, keep feedback in the visible footer
  // even when editing the last field of a long document.
  const fp='f'.repeat(64), fixture={fingerprint:fp,revision:0,vendor:'Testhändler',reference:'UI-RECHNUNG',order_reference:'',ordered_on:'2026-01-01',items:Array.from({length:5},(_,i)=>({sku:'TEST-'+i,description:'Testposition '+i,brand:'Testhändler',material:'PLA',color:'Grau',manufacturer_code:'',grams:1000,quantity:1,gross_cents:900,filament_id:null,skip:false})),warnings:[],extracted_text:''};
  let saved=false,failSave=true;
  await page.route('**/api/filament-invoice-overview',r=>r.fulfill({json:{aliases:[],imports:[],documents:[{fingerprint:fp,revision:saved?1:0,vendor:'Testhändler',reference:'UI-RECHNUNG',ordered_on:'2026-01-01',positions:5,relevant_positions:5,assigned:0,open:5,created:Date.UTC(2026,0,1)/1000,updated:Date.UTC(2026,0,1)/1000}]}}));
  await page.route('**/api/filament-invoice-document?*',r=>r.fulfill({json:{...fixture,revision:saved?1:0}}));
  await page.route('**/api/filament-invoice-save',async r=>{
   await new Promise(resolve=>setTimeout(resolve,300));
   if(failSave)return r.fulfill({status:400,json:{error:'Testfehler beim Speichern'}});
   saved=true;return r.fulfill({json:{...r.request().postDataJSON(),revision:1,extracted_text:''}});
  });
  await page.setViewportSize({width:390,height:844});
  await page.locator('#invoice-import-open').click();
  await page.locator('#invoice-list [data-invoice-document]').waitFor();
  assert.equal(await page.locator('#invoice-review').isVisible(),false);
  assert((await page.locator('#invoice-list').textContent()).includes('Bestelldaten noch nicht bestätigt'));
  await page.locator('#invoice-list [data-invoice-document]').click();
  await page.locator('#invoice-review .invoice-line').last().waitFor();
  await page.locator('#invoice-review .invoice-line').last().locator('input').first().fill('Geänderte Testposition');
  assert.equal(await page.locator('#invoice-status').getAttribute('data-state'),'warning');
  await page.locator('#invoice-book').click();
  await page.waitForFunction(()=>document.getElementById('invoice-status').dataset.state==='busy');
  await page.waitForFunction(()=>document.getElementById('invoice-status').dataset.state==='error');
  assert((await page.locator('#invoice-status').textContent()).includes('Testfehler'));
  assert(await page.locator('#invoice-status').evaluate(n=>{const b=n.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight;}));
  failSave=false;
  await page.locator('#invoice-book').click();
  await page.waitForFunction(()=>document.getElementById('invoice-status').dataset.state==='success');
  assert((await page.locator('#invoice-status').textContent()).includes('Keine Rollen eingebucht'));
  await page.locator('#invoice-done').click();
  await page.waitForFunction(()=>document.querySelector('#invoice-list [data-invoice-document]')?.textContent.includes('Zuletzt gespeichert'));
  assert((await page.locator('#invoice-list').textContent()).includes('5 Positionen noch offen'));
  await page.locator('#invoice-close').click();
  await page.unroute('**/api/filament-invoice-overview');
  await page.unroute('**/api/filament-invoice-document?*');
  await page.unroute('**/api/filament-invoice-save');
  await page.setViewportSize({width:1280,height:900});

  await page.evaluate(()=>showWorkspace('production'));
  const cardCheck=await page.evaluate(()=>{
   if(!model.orders?.length)return null;
   const sample=model.orders[0],template=document.createElement('div');
   template.innerHTML=orderCard(sample);
   const card=template.querySelector('.order-card');
   return {
    headerText:card.querySelector('.order-card-customer-strip')?.textContent||'',
    totalTiles:card.querySelectorAll('.simple-order-tile').length,
    products:sample.items.length,
    itemTitle:orderShortProductTitle(sample.items[0].title),
    productInHeader:card.querySelector('.order-card-customer-strip')?.textContent.includes(orderShortProductTitle(sample.items[0].title)),
     thumbnailCount:card.querySelectorAll('.simple-order-tile .simple-tile-image').length,
     hasDuplicatePanel:!!card.querySelector('.pp-order-overview')
   };
  });
  if(cardCheck){
   assert(cardCheck.headerText.includes('KUNDE'),'separate compact customer header is visible');
    assert.equal(cardCheck.hasDuplicatePanel,false,'dashboard must not render duplicate header card');
   assert.equal(cardCheck.totalTiles,cardCheck.products);
    assert.equal(cardCheck.thumbnailCount,cardCheck.products,'exactly one thumbnail per ordered item');
   assert.equal(cardCheck.productInHeader,false,'first ordered product must only appear in its one product tile');
  }
  assert.deepEqual(errors,[]);
  console.log('FILAMENT QUICK / GLD / DASHBOARD UI PASS: mobile, direct receipt, real average, no duplicate order title');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
