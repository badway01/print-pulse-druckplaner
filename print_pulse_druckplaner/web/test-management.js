'use strict';
/* Order-first production manager. Shared planner ledger; no direct printer start or Etsy stock mutation. */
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
 for(const o of (snapshot?.orders||[]).slice().sort((a,b)=>(a.ship_by||Infinity)-(b.ship_by||Infinity)||(a.created||0)-(b.created||0))){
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
    const r={key,id,orderId:String(o.id),listingId:String(l.listing_id),variantId:String(l.item_id||''),partId:String(part?.id||''),title:part?.name||p?.title||l.title,product:p?.title||l.title,image:l.image||p?.image||'',color:String(color||''),due:Number(o.ship_by)||Infinity,created:Number(o.created)||0,qty:Math.max(0,need-testDone),total,running,testDone,warning:warning||''};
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
function salesCandidates(snapshot,tools,groups,active,ignored={},loose=false){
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
     if(!color&&!assigned&&!loose&&!links.some(l=>String(l.component_id)===String(part.id)&&String(l.variant_id||'')===variant))continue;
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
    if(!available.length&&!loose)continue;
    const opts=[...new Set(available.map(f=>f.printer))].flatMap(printer=>options(g,printer,{...tools,files:available})).filter(o=>!o.requiresColorCheck);
    if(!opts.length&&!loose)continue;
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


function recommendationKey(g){
 return JSON.stringify([String(g.listingId),String(g.partId||''),g.partId?colorName(g.color):String([...g.variants][0]||'')]);
}
function cloudKey(g,printer){return JSON.stringify([recommendationKey(g),printer]);}
function validCloudLink(value){
 // Only Apple iCloud Drive share links; never a script URL or unrelated host.
 return /^https:\/\/(?:www\.)?icloud\.com\/iclouddrive\/[A-Za-z0-9_-]+(?:[?#][^\s<>"\\]*)?$/i.test(String(value||''))&&String(value).length<=2048;
}

function cloudFileName(url){
 try{const u=new URL(url);return decodeURIComponent(u.hash.slice(1)).trim();}catch{return '';}
}
function cloudFilePrinter(url){
 const name=cloudFileName(url).replace(/\.(?:3mf|gcode)$/i,'');
 const match=name.match(/(A1[\s_-]*mini|P1S|H2D|X2D|U1|A1)$/i);
 if(!match)return '';
 const suffix=match[1].replace(/[\s_-]/g,'').toUpperCase();
 return suffix==='A1MINI'?'A1 mini':suffix==='U1'?'Snapmaker U1':suffix;
}
function cloudScopeKey(listing,part,variant,printer){return JSON.stringify([JSON.stringify([String(listing),String(part),String(variant)]),String(printer)]);}
function parseCloudKey(key){
 try{const [group,printer]=JSON.parse(key),[listing,part,variant]=JSON.parse(group);if([listing,part,variant,printer].every(v=>typeof v==='string'))return {listing,part,variant,printer};}catch{}
 return null;
}
function resolveCloudLink(g,printer,links){
 const exact=cloudKey(g,printer),q=parseCloudKey(exact);
 const family=['P1S Old','P1S New'].includes(printer)?'P1S':null;
 const keys=[exact,...(family?[cloudScopeKey(q.listing,q.part,q.variant,family)]:[]),cloudScopeKey(q.listing,q.part,'*',printer),...(family?[cloudScopeKey(q.listing,q.part,'*',family)]:[])];
 for(const key of keys)if(validCloudLink(links?.[key]))return {key,url:links[key]};
 return {key:exact,url:''};
}
function cloudVariants(product,partId){
 const items=product?.items||[],part=product?.components?.find(p=>String(p.id)===partId);
 if(!partId)return items.map(i=>({id:String(i.id),label:i.label||'Standard'}));
 if(!part)return [];
 const values=new Map();
 const fixed=String(part.color||String(part.name||'').match(/[-–]\s*(weiß|weiss|schwarz|beige|gold|rot|blau|grün|gruen|silber)$/i)?.[1]||'');
 const assigned=String(part.effective_variant_id||part.variant_id||'');
 for(const item of items){
  if(assigned&&assigned!==String(item.id))continue;
  const mapped=part.property_name?fields({variant:item.label}).find(x=>compact(x.name)===compact(part.property_name))?.value:'';
  if(part.property_name&&!mapped)continue;
  if(mapped&&fixed&&colorName(mapped)!==colorName(fixed))continue;
  const label=mapped||fixed||'Standard',id=colorName(mapped||fixed);
  values.set(id,{id,label});
 }
 if(!values.size&&fixed)values.set(colorName(fixed),{id:colorName(fixed),label:fixed});
 if(!values.size&&!part.property_name)values.set('',{id:'',label:'Standard'});
 return [...values.values()];
}

function simplePlan(snapshot,groups,printers,tools,rules={},ignored={},alternatives={},cloudLinks={},cloudProfiles={}){
 const byKey=new Map();
 for(const h of salesCandidates(snapshot,tools,[],{}, {},true)){
  byKey.set(recommendationKey(h),{...h,key:recommendationKey(h),qty:0,due:Infinity,forecast:true});
 }
 // Open order needs override sales forecasts. Unknown color/mapping stays unplanned.
 for(const g of groups){
  if(g.warning||!g.qty)continue;
  const key=recommendationKey(g),old=byKey.get(key);
  if(old&&!old.forecast){old.qty+=g.qty;old.due=Math.min(old.due,g.due);for(const v of g.variants)old.variants.add(v);continue;}
  byKey.set(key,{...g,key,sale:old?.sale||null,qty:g.qty,forecast:false,candidates:[],variants:new Set(g.variants)});
 }
 const out=printers.map(printer=>({printer,job:null}));
 const eligible=p=>!rules.disabled?.[p.id];
 const availability=p=>['idle','finished'].includes(p.state)?0:['printing','preparing','paused'].includes(p.state)?1:2;
 const candidates=[...byKey.values()].filter(g=>!ignored[g.key]);
 const choices=[];
 for(const row of out){
  const p=row.printer;if(!eligible(p))continue;
  for(const g of candidates){
   if(alternatives[p.id]?.includes(g.key))continue;
   const opts=options(g,p.id,tools).filter(x=>!x.requiresColorCheck);
   const resolved=resolveCloudLink(g,p.id,cloudLinks),ck=cloudKey(g,p.id),cloud=resolved.url;
   const fixed=rules.preferred?.[g.partId||g.listingId];
   const role=norm(g.title);
   const knownFamily=/laterne/.test(role)?/^P1S/.test(p.id):/katze/.test(role)?/^(H2D|X2D)/.test(p.id):null;
   // Explicitly known printer families cannot be silently overridden by a guess.
   if(fixed&&p.id!==fixed&&!cloud&&!opts.length)continue;
   if(!fixed&&knownFamily===false&&!cloud&&!opts.length)continue;
   const verified=!!(cloud||opts.length||fixed===p.id||knownFamily===true);
   const amount=g.forecast?Math.max(1,Math.min(50,Math.ceil(salesRank(g.sale)*2))):g.qty;
   const exact=opts.find(o=>o.batch===amount);
   const opt=exact||opts.slice().sort((a,b)=>Math.abs(a.batch-amount)-Math.abs(b.batch-amount)||a.seconds-b.seconds)[0];
   const profile=cloud?cloudProfiles[resolved.key]||{}:{};
   const plate=Number.isSafeInteger(profile.units)&&profile.units>0?profile.units:null;
   const qty=g.forecast?(plate||opt?.batch||amount):amount;
   choices.push({row,g,cloud,ck,sourceKey:resolved.key,profile,plate,verified,qty,opt:opt&&opt.batch===qty?opt:null,
    pref:fixed===p.id?0:knownFamily===true?1:verified?2:3,
    rank:g.sale?salesRank(g.sale):0,availability:availability(p),finish:Number.isFinite(p.remaining_seconds)?p.remaining_seconds:0});
  }
 }
 choices.sort((a,b)=>Number(a.g.forecast)-Number(b.g.forecast)||(!a.g.forecast?a.g.due-b.g.due:0)||Number(b.verified)-Number(a.verified)||b.rank-a.rank||a.pref-b.pref||a.availability-b.availability||a.finish-b.finish);
 const used=new Set();
 for(const x of choices){
  if(x.row.job||used.has(x.g.key))continue;
  used.add(x.g.key);
  x.row.job={...x.g,qty:x.qty,cloud:x.cloud,cloudKey:x.ck,cloudSourceKey:x.sourceKey,verified:x.verified,seconds:x.plate===x.qty&&Number.isSafeInteger(x.profile.minutes)&&x.profile.minutes>0?x.profile.minutes*60:x.opt?.seconds??null,cost:x.opt?.cost??null,estimated:x.g.forecast&&!x.opt&&!x.plate,plate:x.plate,slicer:x.profile.slicer||'',localFile:x.opt?.f||null};
 }
 return {rows:out,candidates};
}


function plannerCoverage(allocations,raw){
 const total=allocations.reduce((n,a)=>n+N(a.qty),0);
 const baseline=Math.max(raw,...allocations.map(a=>N(a.baseline)));
 return Math.max(0,total-Math.max(0,baseline-raw));
}
function allocationTransaction(row){
 try{const id=JSON.parse(row.id);return JSON.stringify(id.slice(0,2));}catch{return row.id;}
}
function mergeEquivalentGroups(groups,pairs=[]){
 const out=new Map(groups.map(g=>[g.key,g]));
 for(const pair of pairs||[]){
  const a=out.get(pair.left_key),b=out.get(pair.right_key);
  const aOK=!a||colorName(a.color)===pair.left_color,bOK=!b||colorName(b.color)===pair.right_color;
  if(!aOK||!bOK)continue;
  const meta={equivalence:pair};
  if(a&&b){
   // Two components on the same Etsy position may both be necessary.
   // Never silently deduplicate them or allocate one physical unit twice.
   const positions=new Set(a.rows.map(allocationTransaction));
   if(b.rows.some(r=>positions.has(allocationTransaction(r))))continue;
   const rows=[...a.rows,...b.rows].sort((x,y)=>x.due-y.due);
   out.set(a.key,{...a,...meta,title:pair.label,product:pair.label,color:a.color||b.color,
    qty:a.qty+b.qty,raw:a.raw+b.raw,covered:a.covered+b.covered,due:Math.min(a.due,b.due),rows,
    equivalentSources:[a,b]});
   out.delete(b.key);
  }else if(a||b){
   const g=a||b;
   out.set(g.key,{...g,...meta});
  }
 }
 return [...out.values()].sort((a,b)=>a.due-b.due||a.title.localeCompare(b.title,'de'));
}
function firstOpenCreated(g){return Math.min(...g.rows.filter(r=>r.qty>0&&r.due===g.due).map(r=>r.created||0));}
function centralPlan(snapshot,data,tools,queue,ignored={},equivalences=[]){
 const byKey=new Map();
 for(const group of data.groups){
  if(group.warning||!group.qty)continue;
  const key=recommendationKey(group);
  let g=byKey.get(key);
  if(!g){g={...group,key,qty:0,raw:0,covered:0,rows:[],variants:new Set(),forecast:false};byKey.set(key,g);}
  for(const v of group.variants)g.variants.add(v);
  for(const r of group.rows){
   const allocations=queue.flatMap(q=>q.allocations||[]).filter(a=>a.id===r.id);
   const covered=Math.min(r.qty,plannerCoverage(allocations,r.qty));
   g.rows.push({...r,baseline:r.qty,qty:r.qty-covered});g.raw+=r.qty;g.covered+=covered;g.qty+=r.qty-covered;
  }
  g.due=Math.min(g.due,group.due);
 }
 const urgent=mergeEquivalentGroups([...byKey.values()].filter(g=>g.qty>0),equivalences)
  .map(g=>({...g,due:Math.min(...g.rows.filter(r=>r.qty>0).map(r=>r.due)),rows:g.rows.slice().sort((a,b)=>a.due-b.due||(a.created||0)-(b.created||0))}))
  .sort((a,b)=>a.due-b.due||firstOpenCreated(a)-firstOpenCreated(b)||b.qty-a.qty||a.title.localeCompare(b.title,'de'));
 const forecast=salesCandidates(snapshot,tools,data.groups,{}, {},true).map(g=>({...g,key:recommendationKey(g),forecast:true,qty:Math.max(1,Math.min(50,Math.ceil(salesRank(g.sale)*2))),rows:[]}))
  .map(g=>({...g,qty:Math.max(0,g.qty-queue.filter(q=>q.group_key===g.key&&q.state==='have'&&!(q.allocations||[]).length&&q.ended>Date.now()/1000-86400).reduce((n,q)=>n+N(q.qty),0))}))
  .filter(g=>g.qty>0&&!ignored[g.key]&&!queue.some(q=>q.group_key===g.key&&(q.state==='active'||(!(q.allocations||[]).length&&q.state==='finished'&&q.ended>Date.now()/1000-86400))))
  .sort((a,b)=>salesRank(b.sale)-salesRank(a.sale));
 return {urgent,forecast,covered:[...byKey.values()].reduce((n,g)=>n+g.covered,0)};
}
function plannerAllocations(g,qty){
 let left=qty;const out=[];
 for(const r of g.rows||[]){const take=Math.min(left,r.qty);if(take>0){out.push({id:r.id,qty:take,baseline:r.baseline});left-=take;}}
 if(!g.forecast&&left)throw Error('Bedarf wurde geändert.');
 return out;
}



function matchingCloudFiles(g,links,printers){
 const found=new Map();
 for(const printer of printers){
  const link=resolveCloudLink(g,printer,links);
  if(!link.url)continue;
  if(!found.has(link.url))found.set(link.url,{url:link.url,printers:[],keys:[]});
  const item=found.get(link.url);
  item.printers.push(printer);
  if(!item.keys.includes(link.key))item.keys.push(link.key);
 }
 return [...found.values()];
}
// Group adjacent shipping days without changing the existing priority order.
function groupShippingCards(groups,labelFor){
 const days=[];
 for(const g of groups){
  const label=labelFor(g.due),last=days[days.length-1];
  if(!last||last.label!==label)days.push({label,groups:[g]});
  else last.groups.push(g);
 }
 return days;
}
function haveAmount(needed,input){
 const count=input==null||String(input).trim()===''?null:Number(input);
 if(!Number.isSafeInteger(needed)||needed<1)throw Error('Kein offener Bedarf.');
 if(count!==null&&(!Number.isSafeInteger(count)||count<1||count>100000))throw Error('Bitte eine gültige vorhandene Stückzahl eingeben.');
 return {qty:Math.min(1000,count===null?needed:Math.min(needed,count)),observed_qty:count};
}

function modelPeriod(library,id,period){
 return library?.models?.[String(id)]?.periods?.[period]||{success:0,failed:0,units:0,seconds:0,grams:0,weighed:0,printers:{},last:0,name_matched:0};
}
function sortModels(products,library,period,sort){
 const abc=(a,b)=>String(a.title).localeCompare(String(b.title),'de');
 return products.slice().sort((a,b)=>{
  if(sort==='abc')return abc(a,b);
  const x=modelPeriod(library,a.id,period),y=modelPeriod(library,b.id,period);
  const recent=(y.last||0)-(x.last||0);
  if(sort==='recent')return recent||y.success-x.success||abc(a,b);
  return y.success-x.success||recent||abc(a,b);
 });
}

function orderPositions(lines,expanded=false){return {first:lines.slice(0,1),extra:expanded?lines.slice(1):[],remaining:Math.max(0,lines.length-1)};}
if(typeof module!=='undefined'&&module.exports){module.exports={mergeEquivalentGroups,groupShippingCards,cloudFileName,cloudFilePrinter,matchingCloudFiles,haveAmount,modelPeriod,sortModels,centralPlan,plannerCoverage,plannerAllocations,setInfo,demand,options,makePlan,colorName,orderPositions,salesNumbers,salesRank,salesCandidates,addSalesJobs,simplePlan,recommendationKey,cloudKey,validCloudLink,cloudScopeKey,parseCloudKey,resolveCloudLink,cloudVariants};return;}
const $t=id=>document.getElementById(id);
let search='',orderFilter='all',orderSort='ship';
let ignoredSales={};
let alternatives={};
let production=null,selection=null,writeBusy=false,productionEpoch=0,showForecast=false,showHistory=false,showCovered=false,historySearch='';
const haveDrafts=new Map();
let pmFeedback='',pmFeedbackError=false;
let cloudStore=null,cloudProfiles=null,cloudProducts=[],cloudEditing=null,cloudBusy=false,cloudEpoch=0;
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
function colorDot(v){const colors={'weiss':'#faf9f2','schwarz':'#25282c','braun':'#94633c','grun':'#44996b','gold':'#c6a04b','rot':'#c84c4c','beige':'#d7c3a0','eisblaupastell':'#aed5ea','graublau':'#758da8','blau':'#407cbd','rosa':'#dfa8b8','mintgrunpastell':'#b9d9c5','grau':'#999999','olivgrun':'#737c44','hellgrunpastell':'#b8d5a0'};const x=colors[colorName(v)];return x?'<span class="tm-color-dot" style="background:'+x+'"></span>':'';}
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


function managerPrinters(){
 const byPrinter=new Map((live?.printers||[]).map(p=>[p.id,p]));
 return [...printerFallback().map(p=>byPrinter.get(p.id)||p),{id:'A1',state:'unknown',extra:true},{id:'A1 mini',state:'unknown',extra:true}];
}
function groupLabel(g){
 const title=shortTitle(g.title||'').replace(/[-–]\s*$/,'').trim(),color=displayColor(g.color);
 return title+(color&&!colorName(title).endsWith(colorName(color))?' '+color:'');
}
function candidateByKey(key){return [...(lastPlan?.urgent||[]),...(lastPlan?.forecast||[])].find(g=>g.key===key);}
function groupFiles(g){
 const links=cloudStore||snapshot?.production_cloud_links||{},printers=[...managerPrinters().map(p=>p.id),'P1S'];
 const sources=g.equivalentSources||[g],found=new Map();
 if(g.equivalence&&sources.length===1){
  const pair=g.equivalence,other=g.key===pair.left_key?pair.right_key:pair.left_key;
  const [listingId,partId,variant]=JSON.parse(other);
  sources.push({listingId,partId,color:partId?variant:'',variants:new Set([variant])});
 }
 for(const source of sources)for(const f of matchingCloudFiles(source,links,printers)){
  if(!found.has(f.url))found.set(f.url,{url:f.url,printers:[],keys:[]});
  const row=found.get(f.url);row.printers=[...new Set([...row.printers,...f.printers])];row.keys=[...new Set([...row.keys,...f.keys])];
 }
 return [...found.values()];
}
function equivalentCandidates(g){
 const used=new Set((production?.equivalences||[]).flatMap(p=>[p.left_key,p.right_key]));
 const tx=new Set(g.rows.map(allocationTransaction));
 return (lastPlan?.urgent||[]).filter(x=>x.key!==g.key&&!used.has(x.key)&&!x.rows.some(r=>tx.has(allocationTransaction(r)))&&(!colorName(x.color)||!colorName(g.color)||colorName(x.color)===colorName(g.color)));
}
function openEquivalence(key){
 const g=candidateByKey(key);if(!g||g.forecast)return;
 const candidates=equivalentCandidates(g);
 modal('Gleiches Druckmodell verknüpfen','<p><b>'+esc(groupLabel(g))+'</b></p><p class="hint">Nur identische physische Teile derselben Größe, Farbe und desselben Materials verknüpfen. Bei fehlender Farbangabe musst du die Übereinstimmung selbst prüfen. Die Bestellungen bleiben getrennt.</p>'+
 (candidates.length?'<div class="pm-equivalence-list">'+candidates.map(x=>'<button type="button" class="secondary" data-pm-link-target="'+esc(x.key)+'" data-source="'+esc(g.key)+'">'+esc(groupLabel(x))+' · '+x.qty+' offen</button>').join('')+'</div>':'<p class="hint">Kein anderer passender offener Bedarf. Teile derselben Bestellposition werden nicht automatisch zusammengelegt.</p>'));
}
function confirmEquivalence(source,target){
 const a=candidateByKey(source),b=candidateByKey(target);
 if(!a||!b||!equivalentCandidates(a).some(x=>x.key===target))return;
 modal('Verknüpfung bestätigen','<p>'+esc(groupLabel(a))+' + '+esc(groupLabel(b))+'</p>'+
 '<label>Gemeinsamer Modellname<input id="pm-equivalence-label" maxlength="160" value="'+esc(b.title)+'"></label>'+
 '<label class="pm-equivalence-check"><input type="checkbox" id="pm-equivalence-confirm"> Beide Ausführungen sind physisch identisch, einschließlich Größe, Farbe und Material.</label>'+
 '<p class="hint">'+(a.qty+b.qty)+' Teile bleiben benötigt. Kein Druckauftrag und keine Lagerbuchung werden gelöscht.</p>'+
 '<button type="button" class="tm-open" data-pm-link-save="'+esc(target)+'" data-source="'+esc(source)+'">Verknüpfen und speichern</button>');
}
function filePrinterLabel(files){
 const names=[...new Set(files.flatMap(f=>f.printers))];
 const family=names.includes('P1S Old')&&names.includes('P1S New');
 return [...new Set(names.map(p=>family&&['P1S Old','P1S New','P1S'].includes(p)?'P1S':p))].join(' · ');
}
function managerFileAction(g,files){
 if(files.length===1)return '<a class="pm-file-primary" href="'+esc(files[0].url)+'" target="_blank" rel="noopener noreferrer" title="Druckdatei in iCloud öffnen">↓ Datei öffnen</a>';
 if(files.length>1)return '<button type="button" class="pm-file-primary" data-pm-file="'+esc(g.key)+'">↓ '+files.length+' Dateien öffnen</button>';
 return '<button type="button" class="pm-file-primary pm-file-missing" data-pm-add-file="'+esc(g.key)+'">+ Dateilink hinzufügen</button>';
}
function managerMore(key){
 const g=candidateByKey(key);if(!g)return;
 const disabled=!production||errors['production-manager']?' disabled':'';
 modal(g.product||groupLabel(g),'<p>'+g.qty+' Stück '+(g.forecast?'empfohlen':'noch offen')+'</p>'+
 '<div class="tm-simple-job"><button type="button" class="secondary" data-pm-have-count="'+esc(key)+'"'+disabled+'>Vorhandene Menge eintragen (optional)</button>'+
 '<button type="button" class="secondary" data-pm-file="'+esc(key)+'">Druckdateien verwalten</button>'+(!g.forecast?'<button type="button" class="secondary" data-pm-details="'+esc(key)+'">Bestellungen ansehen</button>':'')+
 (!g.forecast?(g.equivalence?'<button type="button" class="secondary" data-pm-unlink="'+esc(g.equivalence.left_key)+'">Modellverknüpfung lösen</button>':'<button type="button" class="secondary" data-pm-link-model="'+esc(key)+'"'+disabled+'>Gleiches Druckmodell verknüpfen</button>'):'')+
 '<button type="button" class="secondary" data-pm-pick="'+esc(key)+'"'+disabled+'>Druckstart manuell melden</button></div>'+
 '<p class="hint">Das Öffnen einer Datei startet keinen Druck und reserviert keine Stückzahl.</p>');
}
function shippingTone(d){
 if(!Number.isFinite(d))return 'unknown';
 const n=calendarDaysUntil(d);
 return n<=0?'urgent':n===1?'tomorrow':n===2?'next':'later';
}
function renderShippingCards(groups){
 if(!groups.length)return '';
 return '<div class="pm-sheet"><div class="pm-sheet-head"><span>Modell / Farbe</span><span>Bedarf</span><span>Vorhanden melden</span><span>Zu drucken</span><span></span></div>'+groups.map(managerCard).join('')+'</div>';
}
function nextPlate(g){
 const profiles=cloudProfiles||snapshot?.production_cloud_profiles||{},links=cloudStore||snapshot?.production_cloud_links||{},choices=[];
 if(!g.qty)return null;
 const learned=production?.learned?.[g.key]||{};
 for(const p of managerPrinters().filter(p=>!p.extra&&!settings.disabled?.[p.id])){
  for(const source of g.equivalentSources||[g]){
   const link=resolveCloudLink(source,p.id,links),profile=link.url?profiles[link.key]||{}:{};
   const add=units=>{if(N(units))choices.push({printer:p.id,units:N(units),ready:['idle','finished'].includes(p.state),success:N(learned[p.id]?.success)});};
   add(profile.units);
   for(const option of options(source,p.id,tools||{}).filter(x=>!x.requiresColorCheck))add(option.batch);
  }
 }
 choices.sort((a,b)=>Number(b.ready)-Number(a.ready)||Number(b.units===g.qty)-Number(a.units===g.qty)||b.success-a.success||Math.min(b.units,g.qty)-Math.min(a.units,g.qty)||Math.abs(a.units-g.qty)-Math.abs(b.units-g.qty));
 const best=choices[0];return best?{...best,first:Math.min(g.qty,best.units),plates:Math.ceil(g.qty/best.units)}:null;
}
function plateText(g,remaining){
 if(!remaining)return '';
 const p=nextPlate({...g,qty:remaining});
 return p?'Platte: '+p.first+' / '+p.units+' · '+p.printer+(p.plates>1?' · '+p.plates+' Platten':'')+(p.first<p.units?' · anpassen':''):'Plattengröße offen';
}
function showGroupFiles(key){
 const g=candidateByKey(key);if(!g)return;
 const files=groupFiles(g);
 const local=managerPrinters().flatMap(p=>options(g,p.id,tools||{}).filter(x=>!x.requiresColorCheck).map(x=>({p,x})));
 modal(groupLabel(g),'<p class="hint">Druckdatei frei auswählen. Die Auswahl reserviert keinen Auftrag und startet keinen Druck.</p>'+
 (files.map(f=>'<div class="pp-model-file"><b>'+esc(f.printers.join(' / '))+'</b><a class="tm-open" target="_blank" rel="noopener noreferrer" href="'+esc(f.url)+'">iCloud-Datei öffnen ↗</a></div>').join('')||'<p class="hint">Noch kein passender iCloud-Link hinterlegt.</p>')+
 local.map(({p,x})=>'<div class="pp-model-file"><b>'+esc(p.id+' · '+x.f.filename)+'</b>'+openLink({f:x.f},p.id)+'</div>').join('')+
 '<button type="button" class="secondary" data-pm-add-file="'+esc(key)+'">iCloud-Link hinterlegen</button>');
}
function confirmHave(g,input,b){
 try{
  const amount=haveAmount(g.qty,input);
  managerWrite({action:'have',key:g.key,label:groupLabel(g),qty:amount.qty,observed_qty:amount.observed_qty,forecast:g.forecast,allocations:plannerAllocations(g,amount.qty)},b,()=>{haveDrafts.delete(g.key);pmFeedback=amount.qty+' × '+groupLabel(g)+' als vorhanden bestätigt.';pmFeedbackError=false;});
 }catch(e){flash(e.message,true);}
}
function managerCard(g){
 const name=groupLabel(g),color=displayColor(g.color),files=groupFiles(g);
 const disabled=!production||errors['production-manager']||writeBusy?' disabled':'';
 let title=shortTitle(g.title||'').replace(/[-–]\s*$/,'').trim();
 if(color){const split=title.match(/^(.*?)\s*[-–]\s*([^–-]+)$/);if(split&&colorName(split[2])===colorName(color))title=split[1].trim();}
 const draft=Math.min(g.qty,N(haveDrafts.get(g.key))),remaining=g.qty-draft;
 const tone=g.forecast?'forecast':shippingTone(g.due);
 const orderCount=new Set(g.rows.filter(r=>r.qty>0).map(r=>r.orderId)).size;
 const detail=g.forecast?'Verkaufstrend':deadline(g.due)+' · '+orderCount+(orderCount===1?' Auftrag':' Aufträge');
 const key=esc(g.key);
 const stock=g.forecast?'<button type="button" class="pm-quiet" data-pm-have="'+key+'"'+disabled+'>Genug da</button>':
 '<div class="pm-stock-controls"><div class="pm-stepper"><button type="button" data-pm-step="-1" data-key="'+key+'" aria-label="Ein Stück weniger vorhanden"'+(draft===0?' disabled':disabled)+'>−</button><input type="number" min="0" max="'+g.qty+'" step="1" inputmode="numeric" aria-label="Vorhandene Stückzahl für '+esc(name)+'" data-pm-count="'+key+'" value="'+draft+'"'+disabled+'><button type="button" data-pm-step="1" data-key="'+key+'" aria-label="Ein Stück mehr vorhanden"'+(draft>=g.qty?' disabled':disabled)+'>+</button></div><div class="pm-stock-actions"><button type="button" class="pm-quiet" data-pm-all="'+key+'"'+disabled+'>Alle</button><button type="button" class="pm-confirm" data-pm-inline-save="'+key+'"'+(!draft?' disabled':disabled)+'>Bestätigen</button></div></div>';
 return '<article class="pm-sheet-row" data-tone="'+tone+'"><div class="pm-model-cell"><strong title="'+esc(name)+'">'+esc(title)+'</strong><span class="pm-color">'+(color?colorDot(color)+esc(color):'Standard')+'</span><small class="pm-due">'+esc(detail)+'</small></div>'+
 '<div class="pm-need-cell"><strong>'+N(g.raw||g.qty)+'</strong>'+(g.covered?'<small>'+g.covered+' abgedeckt</small>':'')+'</div>'+
 stock+'<div class="pm-print-cell"><strong class="'+(!remaining?'pm-zero':'')+'">'+remaining+'<small> ×</small></strong><small class="pm-preview"'+(!draft?' hidden':'')+'>nach Bestätigung</small><small class="pm-capacity">'+esc(plateText(g,remaining))+'</small></div>'+
 '<div class="pm-row-actions"><button type="button" class="pm-prepare" data-pm-pick="'+key+'"'+(draft?' disabled':disabled)+'>Druck vorbereiten</button>'+
 (files.length===1?'<a class="pm-quiet" href="'+esc(files[0].url)+'" target="_blank" rel="noopener noreferrer">Datei öffnen ↗</a>':'')+
 (g.forecast?'<button type="button" class="pm-quiet" data-pm-skip="'+key+'">Heute nicht</button>':'')+
 '<button type="button" class="pm-quiet pm-row-more" data-pm-more="'+key+'" aria-label="Weitere Aktionen für '+esc(name)+'">⋯</button></div></article>';
}
function render(){
 if(workspace!=='test-management'||$t('tm-dialog')?.open||document.activeElement?.dataset?.pmCount!==undefined)return;
 if(!snapshot){updateHTML($t('tm-content'),'<p class="hint">'+esc(errors.status||'Verkaufsdaten werden geladen …')+'</p>');return;}
 const data=demand(snapshot,settings,{});lastDemand=data;
 const queue=production?.queue||[];
 const ignored=Object.fromEntries(Object.entries(ignoredSales).filter(([,day])=>day===salesDay()));
 lastPlan=centralPlan(snapshot,data,tools||{},queue,ignored,production?.equivalences||[]);
 const fresh=Boolean(!errors.status&&snapshot.authorized&&snapshot.last_sync&&Date.now()/1000-Number(snapshot.last_sync)<3600&&!snapshot.sync?.error);
 const active=queue.filter(q=>q.state==='active'),closed=queue.filter(q=>q.state!=='active');
 const statusLine='<div class="pm-overview"><div><small>Offene Aufträge</small><strong>'+data.orders.length+'</strong></div><div><small>Zu drucken</small><strong>'+lastPlan.urgent.reduce((n,g)=>n+g.qty,0)+'</strong></div><div><small>In Produktion</small><strong>'+active.reduce((n,q)=>n+q.qty,0)+'</strong></div></div><div class="tm-compact-status"><span>● Etsy '+(fresh?'aktuell':'Abgleich prüfen')+'</span><span>6 Farmdrucker + 2 Zusatzdrucker</span><span>'+lastPlan.urgent.reduce((n,g)=>n+g.qty,0)+' Teile offen</span><span>'+active.reduce((n,q)=>n+q.qty,0)+' in Produktion</span></div>';
 const queueCard=q=>'<article class="tm-printer tm-simple-card"><div class="tm-simple-head"><b>'+esc(q.printer||'Vorhanden')+'</b><small>'+esc(q.state==='active'?'Gestartet gemeldet':q.state==='have'?'Vorhanden':q.cloud_job?'Cloud bestätigt':'Fertig gemeldet')+'</small></div><div class="tm-simple-job"><strong>'+q.qty+' × '+esc(q.label)+'</strong>'+(q.observed_qty!=null?'<small>'+q.observed_qty+' tatsächlich vorhanden gemeldet</small>':'')+'<div class="tm-simple-actions">'+(q.state==='active'?'<button type="button" data-pm-finish="'+q.id+'">Erfolgreich fertig</button>':'')+'<button type="button" data-pm-cancel="'+q.id+'">'+(q.state==='active'?'Abbruch / zurück in Bedarf':'Rückgängig')+'</button></div></div></article>';
 const review=data.reviews.length?'<details><summary>'+data.reviews.length+' unklare Bestellpositionen</summary>'+data.reviews.map(r=>'<p><b>'+esc(r.title)+'</b> · '+esc(r.message)+' <button type="button" class="secondary small" data-pm-order="'+esc(r.orderId)+'">Ansehen</button></p>').join('')+'</details>':'';
 const history=(production?.history_error?'<p class="tm-caution">'+esc(production.history_error)+'</p>':'')+'<div class="tm-compact-status"><span>● Bambu Cloud '+(production?.connected?'verbunden':'nicht verbunden')+'</span><span>'+(production?.unmapped||0)+' unbekannte Druckprofile</span></div>'+(production?.sync?.checked?'<p class="hint">Letzter Abruf: '+esc(new Date(production.sync.checked*1000).toLocaleString('de-DE'))+(production.sync.error?' · '+esc(production.sync.error):'')+(production.sync.limited?' · Cloud-Historie möglicherweise unvollständig':'')+'</p>':'')+'<div class="tm-simple-actions"><button type="button" data-pm-history>Historie &amp; Zuordnung'+(showHistory?' schließen':' öffnen')+'</button><button type="button" data-pm-sync>Cloud abgleichen</button></div>';
 const hist=showHistory?'<div class="tm-simple-job"><label>Druckprofil suchen<input id="pm-history-search" type="search" value="'+esc(historySearch)+'"></label>'+historyCards()+'</div>':'';
 updateHTML($t('tm-content'),statusLine+(!production||errors['production-manager']?'<p class="tm-caution">'+esc(errors['production-manager']||'Gemeinsamer Produktionsstand wird geladen …')+'</p>':'')+
  '<div role="status" class="pm-feedback '+(pmFeedbackError?'is-error':'')+'"'+(!pmFeedback?' hidden':'')+'>'+esc(pmFeedback)+'</div><h3>Nächste Druckplatten</h3><p class="pm-sheet-hint">Gleiche Druckteile und Farben zusammengefasst. Frühester offener Versand zuerst. Vorhandene Teile eintragen und bestätigen.</p>'+(renderShippingCards(lastPlan.urgent)||'<p class="hint">Kein eindeutig zugeordneter offener Bedarf.</p>')+review+
  '<h3>In Produktion ('+active.length+')</h3><div class="tm-printer-grid">'+(active.map(queueCard).join('')||'<p class="hint">Keine bestätigten Produktionsaufträge.</p>')+'</div>'+
  '<button class="secondary" type="button" data-pm-covered>Abgedeckt / fertig ('+closed.length+') '+(showCovered?'ausblenden':'anzeigen')+'</button>'+(showCovered?'<div class="tm-printer-grid">'+closed.slice().reverse().slice(0,50).map(queueCard).join('')+'</div>':'')+
  '<button class="secondary" type="button" data-pm-forecast>Nachproduktion ('+lastPlan.forecast.length+') '+(showForecast?'ausblenden':'anzeigen')+'</button>'+(showForecast?renderShippingCards(lastPlan.forecast):'')+
  '<h3>Druckhistorie &amp; Lernen</h3>'+history+hist+'<p class="tm-footnote">Die Produktionsliste ist ein gemeinsamer Planungsstand. Sie bucht weder Lagerbestand noch Etsy-Status um. Ein Druck wird erst nach deinem Startsignal reserviert. Unklare Cloud-Treffer bleiben manuell zu bestätigen.</p>');
}
function historyCards(){
 const q=norm(historySearch);
 return (production?.history||[]).filter(h=>h.success&&(!q||norm(h.title+' '+h.cloud_printer).includes(q))).slice(0,50).map(h=>{
  const m=h.mapping;
  return '<article class="tm-printer tm-simple-card"><div class="tm-simple-head"><b>'+esc(h.title)+'</b><small>'+esc(h.cloud_printer)+'</small></div><div class="tm-simple-job"><p>'+h.success+' erfolgreiche Drucke · '+esc(fmtTime(h.seconds/h.success))+' Ø · '+(h.grams/h.success).toLocaleString('de-DE',{maximumFractionDigits:1})+' g Ø</p><small>'+esc(JSON.parse(h.signature).map(x=>x.join(' ')).join(' · ')||'Keine eindeutigen Farbdaten')+'</small><p>'+esc(m?(m.kind==='business'?'Geschäftlich · '+m.printer+' · '+m.units+' Stück/Platte':m.kind==='private'?'Privat':'Testdruck'):'Noch nicht zugeordnet')+'</p><button class="secondary" type="button" data-pm-map="'+esc(h.id)+'">'+(m?'Zuordnung ändern':'Einmalig zuordnen')+'</button></div></article>';
 }).join('')||'<p class="hint">Keine passenden erfolgreichen Cloud-Drucke.</p>';
}
function picker(key){
 const g=candidateByKey(key);if(!g||!production||errors['production-manager'])return;
 const learned=production.learned?.[key]||{},links=cloudStore||snapshot.production_cloud_links||{},profiles=cloudProfiles||snapshot.production_cloud_profiles||{};
 const rows=managerPrinters().map(p=>{
  const link=resolveCloudLink(g,p.id,links),profile=profiles[link.key]||{},opts=options(g,p.id,tools||{}).filter(x=>!x.requiresColorCheck);
  const known=learned[p.id],local=opts.sort((a,b)=>Math.abs(a.batch-g.qty)-Math.abs(b.batch-g.qty))[0];
  return {p,link,profile,known,local};
 }).sort((a,b)=>Number(!!a.p.extra)-Number(!!b.p.extra)||Number(!!(b.link.url||b.local))-Number(!!(a.link.url||a.local))||(b.known?.success||0)-(a.known?.success||0)||Number(!['idle','finished'].includes(a.p.state))-Number(!['idle','finished'].includes(b.p.state)));
 selection={g,rows};
 const card=x=>'<button type="button" class="secondary" data-pm-printer="'+esc(x.p.id)+'"><b>'+esc(x.p.id)+'</b> · '+esc(x.p.extra?'Zusatzdrucker · Status nicht überwacht':printerStateLabels[x.p.state]||'Status unklar')+(x.known?' · '+x.known.success+' erfolgreiche Drucke':'')+(x.link.url||x.local?' · 3MF vorhanden':'')+'</button>';
 modal(groupLabel(g),'<p>'+g.qty+' Stück '+(g.forecast?'empfohlen':'noch offen')+'. Du entscheidest, welcher Drucker geeignet ist.</p><h3>Druckerfarm</h3><div class="tm-simple-job">'+rows.filter(x=>!x.p.extra).map(card).join('')+'</div><details><summary>Zusatzdrucker in der Wohnung (2)</summary><div class="tm-simple-job">'+rows.filter(x=>x.p.extra).map(card).join('')+'</div></details><div id="pm-selected"></div>');
}
function choosePrinter(id){
 const x=selection?.rows.find(r=>r.p.id===id);if(!x)return;
 selection.chosen=x;
 const g=selection.g,amount=Math.min(g.qty,N(x.profile.units)||N(x.local?.batch)||g.qty);
 const available=production.queue.some(q=>q.state==='active'&&q.printer===id);
 const file=x.link.url?'<a class="tm-open" target="_blank" rel="noopener noreferrer" href="'+esc(x.link.url)+'">3MF in iCloud öffnen ↗</a>':x.local?openLink({f:x.local.f},id):'<p class="hint">Keine passende 3MF hinterlegt. Druckdatei im Slicer selbst öffnen oder in Modelle hinterlegen.</p>';
 $t('pm-selected').innerHTML='<div class="tm-simple-job"><h3>'+esc(id)+'</h3>'+file+(x.profile.units&&x.profile.units!==amount?'<p class="tm-caution">Hinterlegte Platte: '+x.profile.units+' Stück. Stückzahl im Slicer kontrollieren.</p>':'')+'<label>Tatsächlich gestartete Stückzahl<input id="pm-qty" type="number" min="1" max="'+Math.min(g.qty,1000)+'" value="'+amount+'"></label><p class="hint">Erst nach dem Start am Drucker bestätigen. Das Tool startet den Druck nicht selbst.</p><button class="tm-open" type="button" data-pm-reserve'+(available?' disabled':'')+'>Druck gestartet</button>'+(available?'<p class="tm-caution">Für diesen Drucker läuft schon ein bestätigter Auftrag.</p>':'')+'</div>';
}
async function managerWrite(payload,button,onSaved){
 if(writeBusy||!production||errors['production-manager'])return;
 writeBusy=true;productionEpoch++;if(button)button.disabled=true;
 if(payload.action==='have'){pmFeedback='Vorhandene Menge wird gespeichert …';pmFeedbackError=false;const el=$t('tm-content').querySelector('.pm-feedback');if(el){el.hidden=false;el.textContent=pmFeedback;el.classList.remove('is-error');}}
 try{production=await api('production-manager',payload);productionEpoch++;delete errors['production-manager'];if(onSaved)onSaved();if($t('tm-dialog').open)$t('tm-dialog').close();flash('Produktionsstand gespeichert.');}
 catch(e){if(payload.action==='have'){pmFeedback='Speichern fehlgeschlagen: '+String(e.message||e);pmFeedbackError=true;}flash(String(e.message||e),true);}
 finally{writeBusy=false;if(button)button.disabled=false;render();}
}
function mappingChoices(){
 const out=new Map();
 for(const p of snapshot.products||[]){
  const lid=String(p.id);
  if(p.components_enabled){for(const part of p.components||[])for(const v of cloudVariants(p,String(part.id)))out.set(JSON.stringify([lid,String(part.id),v.id]),shortTitle(p.title)+' · '+part.name+' · '+v.label);}
  else for(const i of p.items||[])out.set(JSON.stringify([lid,'',String(i.id)]),shortTitle(p.title)+' · '+(i.label||'Standard'));
 }
 for(const g of [...(lastPlan?.urgent||[]),...(lastPlan?.forecast||[])])if(!out.has(g.key))out.set(g.key,groupLabel(g));
 return [...out].sort((a,b)=>a[1].localeCompare(b[1],'de'));
}
function mapHistory(id){
 const h=production?.history.find(x=>x.id===id);if(!h)return;
 const m=h.mapping,choices=mappingChoices(),opt=(v,l,s)=>'<option value="'+esc(v)+'"'+(v===s?' selected':'')+'>'+esc(l)+'</option>';
 modal('Druckprofil zuordnen','<p><b>'+esc(h.title)+'</b> · '+esc(h.cloud_printer)+'</p><p class="hint">Gilt für identische Cloud-Dateinamen, Cloud-Drucker und gemeldete Farb-/Materialkombinationen. Nur bestätigen, wenn die Plattengröße gleich bleibt.</p><label>Druckart<select id="pm-kind">'+[['business','Print &amp; Pulse'],['private','Privat'],['test','Testdruck']].map(([v,l])=>opt(v,l,m?.kind||'business')).join('')+'</select></label><label>Produkt / Bauteil<select id="pm-model">'+opt('','Bitte auswählen','')+choices.map(([v,l])=>opt(v,l,m?.group_key)).join('')+'</select></label><label>Tatsächlicher Drucker<select id="pm-map-printer">'+opt('','Bitte auswählen','')+managerPrinters().map(p=>opt(p.id,p.id,m?.printer||(norm(p.id)===norm(h.cloud_printer)?p.id:''))).join('')+'</select></label><label>Stück je Druckplatte<input type="number" id="pm-map-units" min="1" max="1000" value="'+(m?.units||'')+'"></label><button class="tm-open" type="button" data-pm-map-save="'+esc(id)+'">Zuordnung speichern</button>');
}

async function refresh(full=true){
 if(refreshing||document.hidden||workspace!=='test-management')return;refreshing=true;
 const endpoints=full||!tools?['production-manager','status','printers','print-tools']:['production-manager','status','printers'];
 const btn=$t('tm-refresh');btn.disabled=true;
 try{
  for(const key of endpoints){
   if(workspace!=='test-management'||document.hidden)break;
   try{
   const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),25000);
   const startedCloudEpoch=cloudEpoch,startedProductionEpoch=productionEpoch;
   let x;try{x=await api(key,undefined,controller.signal);}finally{clearTimeout(timeout);}
   if(key==='status'){if(!Array.isArray(x.orders)||!Array.isArray(x.products))throw Error('Bestelldaten unvollständig');snapshot=x;if(startedCloudEpoch===cloudEpoch&&!cloudBusy&&!$t('pp-cloud-dialog').open){cloudStore=x.production_cloud_links||{};cloudProfiles=x.production_cloud_profiles||{};}}
   if(key==='printers'){if(!Array.isArray(x.printers))throw Error('Druckerdaten unvollständig');live=x;}
   if(key==='print-tools'){if(!Array.isArray(x.files))throw Error('Masterdaten unvollständig');tools=x;}
   if(key==='production-manager'&&!writeBusy&&startedProductionEpoch===productionEpoch){if(!Array.isArray(x.queue))throw Error('Produktionsstand unvollständig.');production=x;}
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

$t('tm-refresh').addEventListener('click',()=>refresh(true));
function openCloudEditor(printer){
 const j=lastPlan?.rows.find(x=>x.printer.id===printer)?.job;if(!j)return;
 modal('3MF-Datei · '+printer,'<p>'+esc(j.title+' '+displayColor(j.color))+'</p><p class="hint">Freigabelink der passenden iCloud-Drive-Datei. Der Link wird zentral im Druckertool gespeichert.</p><label>iCloud-Link<input id="tm-cloud-url" type="url" maxlength="2048" placeholder="https://www.icloud.com/iclouddrive/…" value="'+esc(j.cloud||'')+'"></label><p class="hint">Dies speichert einen Link für genau diese Farbe und diesen Drucker. Gemeinsame Links kannst du in der zentralen Dateiverwaltung ändern. Leer lassen entfernt nur die spezifische Zuordnung.</p><button class="tm-open" type="button" data-tm-save-cloud="'+esc(printer)+'">Speichern</button>');
}
async function saveCloud(printer,button){
 const j=lastPlan?.rows.find(x=>x.printer.id===printer)?.job;if(!j)return;
 const url=$t('tm-cloud-url').value.trim();
 if(url&&!validCloudLink(url)){flash('Bitte einen gültigen iCloud-Drive-Freigabelink einfügen.',true);return;}
 button.disabled=true;
 try{
  const result=await api('production-cloud-link',{key:j.cloudKey,url});
  applyCloudResult(result);
  $t('tm-dialog').close();render();flash('Dateilink gespeichert.');
 }catch(e){flash(String(e.message||e),true);}finally{button.disabled=false;}
}
function handleClick(e){
 const b=e.target.closest('button');if(!b)return;

 if(b.dataset.pmLinkModel!==undefined){openEquivalence(b.dataset.pmLinkModel);return;}
 if(b.dataset.pmLinkTarget!==undefined){confirmEquivalence(b.dataset.source,b.dataset.pmLinkTarget);return;}
 if(b.dataset.pmLinkSave!==undefined){
  const a=candidateByKey(b.dataset.source),x=candidateByKey(b.dataset.pmLinkSave);
  if(!a||!x||!equivalentCandidates(a).some(g=>g.key===x.key)||!$t('pm-equivalence-confirm')?.checked){flash('Bitte identische Ausführungen bestätigen.',true);return;}
  managerWrite({action:'link-model',left_key:a.key,right_key:x.key,left_color:colorName(a.color),right_color:colorName(x.color),label:$t('pm-equivalence-label').value,confirmed:true},b);return;
 }
 if(b.dataset.pmUnlink!==undefined){if(confirm('Verknüpfung lösen? Bestellungen und bisherige Produktionsbestätigungen bleiben erhalten.'))managerWrite({action:'unlink-model',left_key:b.dataset.pmUnlink},b);return;}
 if(b.dataset.pmStep!==undefined||b.dataset.pmAll!==undefined){
  const key=b.dataset.pmAll??b.dataset.key,g=candidateByKey(key);if(!g||writeBusy)return;
  const value=b.dataset.pmAll!==undefined?g.qty:Math.max(0,Math.min(g.qty,N(haveDrafts.get(key))+Number(b.dataset.pmStep)));
  haveDrafts.set(key,value);render();return;
 }
 if(b.dataset.pmInlineSave!==undefined){
  const g=candidateByKey(b.dataset.pmInlineSave);if(!g||writeBusy)return;
  const amount=Math.min(g.qty,N(haveDrafts.get(g.key)));if(amount)confirmHave(g,amount,b);return;
 }
 if(b.dataset.pmMore!==undefined){managerMore(b.dataset.pmMore);return;}
 if(b.dataset.pmPick!==undefined){picker(b.dataset.pmPick);return;}
 if(b.dataset.pmPrinter!==undefined){choosePrinter(b.dataset.pmPrinter);return;}
 if(b.dataset.pmReserve!==undefined){
  const g=selection?.g,x=selection?.chosen,qty=Number($t('pm-qty')?.value);
  if(!g||!x||!Number.isSafeInteger(qty)||qty<1||qty>Math.min(g.qty,1000)){flash('Bitte passende Stückzahl eingeben.',true);return;}
  managerWrite({action:'reserve',key:g.key,label:groupLabel(g),printer:x.p.id,qty,forecast:g.forecast,allocations:plannerAllocations(g,qty)},b);return;
 }
 if(b.dataset.pmFile!==undefined){showGroupFiles(b.dataset.pmFile);return;}
 if(b.dataset.pmAddFile!==undefined){
  const g=candidateByKey(b.dataset.pmAddFile);if(g){$t('tm-dialog').close();openCloudManager({listing:g.listingId,part:g.partId,variant:g.partId?colorName(g.color):String([...g.variants][0]||'')});}return;
 }
 if(b.dataset.pmHave!==undefined){
  const g=candidateByKey(b.dataset.pmHave);if(g)confirmHave(g,null,b);return;
 }
 if(b.dataset.pmHaveCount!==undefined){
  const g=candidateByKey(b.dataset.pmHaveCount);if(!g)return;
  modal('Vorhandene Teile','<p>'+esc(groupLabel(g))+' · '+g.qty+' benötigt</p><label>Tatsächlich vorhanden (freiwillig)<input type="number" id="pm-have-qty" min="1" max="100000" placeholder="Optional, z. B. 12"></label><p class="hint">Leer lassen = genug für den Bedarf. Weniger als benötigt = Rest bleibt offen. Überschuss wird als Information gespeichert, nicht als Lagerbuchung.</p><button class="tm-open" type="button" data-pm-have-save="'+esc(g.key)+'">Bestätigen</button>');return;
 }
 if(b.dataset.pmHaveSave!==undefined){
  const g=candidateByKey(b.dataset.pmHaveSave);if(g)confirmHave(g,$t('pm-have-qty')?.value,b);return;
 }
 if(b.dataset.pmSkip!==undefined){ignoredSales[b.dataset.pmSkip]=salesDay();save();render();return;}
 if(b.dataset.pmDetails!==undefined){const g=candidateByKey(b.dataset.pmDetails);if(g)modal(g.product||groupLabel(g),g.rows.map(r=>'<p>'+r.qty+' offen · Bestellung #'+esc(r.orderId)+' <button type="button" class="secondary small" data-pm-order="'+esc(r.orderId)+'">Ansehen</button></p>').join(''));return;}
 if(b.dataset.pmOrder!==undefined){inspectOrder(b.dataset.pmOrder);return;}
 if(b.dataset.pmFinish!==undefined){managerWrite({action:'finish',id:Number(b.dataset.pmFinish)},b);return;}
 if(b.dataset.pmCancel!==undefined){if(confirm('Diese Zuordnung aufheben und den Bedarf wieder freigeben?'))managerWrite({action:'cancel',id:Number(b.dataset.pmCancel)},b);return;}
 if(b.dataset.pmForecast!==undefined){showForecast=!showForecast;render();return;}
 if(b.dataset.pmCovered!==undefined){showCovered=!showCovered;render();return;}
 if(b.dataset.pmHistory!==undefined){showHistory=!showHistory;render();return;}
 if(b.dataset.pmMap!==undefined){mapHistory(b.dataset.pmMap);return;}
 if(b.dataset.pmMapSave!==undefined){
  const kind=$t('pm-kind').value,units=Number($t('pm-map-units').value),key=$t('pm-model').value,printer=$t('pm-map-printer').value;
  if(kind==='business'&&(!key||!printer||!Number.isSafeInteger(units)||units<1||units>1000)){flash('Produkt, Drucker und Stückzahl auswählen.',true);return;}
  managerWrite({action:'map',job_id:b.dataset.pmMapSave,kind,key,printer,units},b);return;
 }
 if(b.dataset.pmSync!==undefined){
  if(!production?.connected){showWorkspace('filament');flash('Bitte Bambu Cloud in der Filament-Historie verbinden.');return;}
  b.disabled=true;api('bambu-history',{action:'sync'}).then(x=>{flash(x.message,!x.ok);return refresh(true);}).catch(e=>flash(e.message,true)).finally(()=>{b.disabled=false;});return;
 }

 if(b.dataset.tmCloud!==undefined){openCloudEditor(b.dataset.tmCloud);return;}
 if(b.dataset.tmSaveCloud!==undefined){saveCloud(b.dataset.tmSaveCloud,b);return;}
 const pid=b.dataset.tmEnough??b.dataset.tmOther;
 if(pid!==undefined){
  const j=lastPlan?.rows.find(x=>x.printer.id===pid)?.job;if(!j)return;
  if(b.dataset.tmEnough!==undefined){ignoredSales[j.key]=salesDay();save();}
  else alternatives[pid]=[...(alternatives[pid]||[]),j.key];
  render();return;
 }
 if(b.dataset.tmAgain!==undefined){delete alternatives[b.dataset.tmAgain];render();return;}
 if(b.id==='tm-top-rules'){
  modal('Druckmanager · Einstellungen','<p>Offene Aufträge zuerst, danach Verkaufstrends. Druckdateien kommen direkt aus der Modellbibliothek. Ein Druckstart kann bei Bedarf unter Weitere Aktionen gemeldet werden.</p><p>Die Cloud-Historie wird regelmäßig lokal gespeichert. Zuordnungen gelten für exakt bestätigte Druckprofile. Keine automatische Druckerstartfreigabe.</p><button type="button" class="secondary" id="tm-clear-suggestions">Empfehlungen zurücksetzen</button><button type="button" class="secondary" id="tm-cloud-manager">iCloud-Dateien verwalten</button><button type="button" class="secondary" id="tm-models">Modelle verwalten</button>');return;
 }
 if(b.id==='tm-clear-suggestions'){ignoredSales={};alternatives={};save();$t('tm-dialog').close();render();return;}
 if(b.id==='tm-cloud-manager'){$t('tm-dialog').close();openCloudManager();return;}
 if(b.id==='tm-models'){$t('tm-dialog').close();showWorkspace('catalog');return;}
}
$t('tm-content').addEventListener('click',handleClick);
$t('tm-content').addEventListener('input',e=>{
 const key=e.target.dataset.pmCount;if(key===undefined)return;const g=candidateByKey(key);if(!g||writeBusy)return;
 const draft=Math.min(g.qty,N(e.target.value)),remaining=g.qty-draft,row=e.target.closest('.pm-sheet-row');
 haveDrafts.set(key,draft);
 row.querySelector('[data-pm-inline-save]').disabled=!draft;
 row.querySelector('[data-pm-step="-1"]').disabled=!draft;
 row.querySelector('[data-pm-step="1"]').disabled=draft>=g.qty;
 row.querySelector('[data-pm-pick]').disabled=!!draft;
 const qty=row.querySelector('.pm-print-cell strong');qty.firstChild.textContent=remaining;qty.classList.toggle('pm-zero',!remaining);
 row.querySelector('.pm-preview').hidden=!draft;row.querySelector('.pm-capacity').textContent=plateText(g,remaining);
});
$t('tm-content').addEventListener('change',e=>{if(e.target.dataset.pmCount!==undefined){e.target.value=N(haveDrafts.get(e.target.dataset.pmCount));return;}if(e.target.id==='pm-history-search'){historySearch=e.target.value;render();}});
$t('tm-dialog').addEventListener('click',handleClick);
$t('tm-top-rules').addEventListener('click',handleClick);
$t('tm-dialog-close').addEventListener('click',()=>$t('tm-dialog').close());
$t('tm-dialog').addEventListener('close',render);

const cloudPrinters=[['P1S','P1S Old + New'],['P1S Old','P1S Old'],['P1S New','P1S New'],['H2D No1','H2D No1'],['H2D No2','H2D No2'],['X2D','X2D'],['Snapmaker U1','Snapmaker U1'],['A1','A1 (Wohnung)'],['A1 mini','A1 Mini (Wohnung)']];
const cloudSelect=(id,rows,value)=>{$t(id).innerHTML=rows.map(([v,label])=>'<option value="'+esc(v)+'"'+(String(v)===String(value)?' selected':'')+'>'+esc(label)+'</option>').join('');};
const cloudProduct=id=>cloudProducts.find(p=>String(p.id)===String(id));
function cloudLabel(key){
 const q=parseCloudKey(key);if(!q)return 'Unbekannte Zuordnung';
 const p=cloudProduct(q.listing),part=p?.components?.find(x=>String(x.id)===q.part);
 const variant=q.variant==='*'?'Alle Farben/Varianten':cloudVariants(p,q.part).find(x=>x.id===q.variant)?.label||q.variant||'Standard';
 return {title:p?shortTitle(p.title):'Produkt '+q.listing,part:part?.name||(q.part?'Bauteil '+q.part:'Komplettes Modell'),variant,printer:cloudPrinters.find(x=>x[0]===q.printer)?.[1]||q.printer};
}
function applyCloudResult(result){
 cloudEpoch++;
 cloudStore={...(result.links||cloudStore||snapshot?.production_cloud_links||model?.production_cloud_links||{})};
 if(result.url)cloudStore[result.key]=result.url;else delete cloudStore[result.key];
 cloudProfiles={...(result.profiles||cloudProfiles||{})};
 if(snapshot)snapshot.production_cloud_links={...cloudStore};
 if(model){model.production_cloud_links={...cloudStore};model.production_cloud_profiles={...cloudProfiles};}
 if(snapshot)snapshot.production_cloud_profiles={...cloudProfiles};
 renderModels();
}
function showCloudList(){
 const q=norm($t('pp-cloud-search').value),entries=Object.entries(cloudStore||{}).filter(([k,v])=>validCloudLink(v)&&parseCloudKey(k)).map(([key,url])=>({key,url,...cloudLabel(key)})).sort((a,b)=>a.title.localeCompare(b.title,'de')||a.part.localeCompare(b.part,'de')||a.printer.localeCompare(b.printer,'de'));
 const rows=entries.filter(x=>!q||norm([x.title,x.part,x.variant,x.printer].join(' ')).includes(q));
 $t('pp-cloud-count').textContent=entries.length+' gespeichert';
 $t('pp-cloud-list').innerHTML=rows.map(x=>'<article class="pp-cloud-row"><div><b>'+esc(x.title)+'</b><small>'+esc(x.part)+' · '+esc(x.variant)+'</small><small>'+esc(x.printer)+'</small></div><div class="pp-cloud-row-actions"><a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">Öffnen ↗</a><button type="button" class="secondary small" data-cloud-edit="'+esc(x.key)+'">Bearbeiten</button><button type="button" class="secondary small pp-cloud-delete" data-cloud-delete="'+esc(x.key)+'" aria-label="Dateilink löschen">Löschen</button></div></article>').join('')||'<p class="hint">'+(entries.length?'Keine passenden Links.':'Noch keine iCloud-Dateien hinterlegt.')+'</p>';
}
function fillCloudParts(wanted='',variant='*'){
 const p=cloudProduct($t('pp-cloud-product').value);
 const parts=p?.components_enabled?(p.components||[]).map(x=>[String(x.id),x.name]):[['','Komplettes Modell']];
 if(wanted&&!parts.some(x=>x[0]===wanted))parts.push([wanted,'Bauteil '+wanted+' (ältere Zuordnung)']);
 cloudSelect('pp-cloud-part',parts,wanted);
 fillCloudVariants(variant);
}
function fillCloudVariants(wanted='*'){
 const p=cloudProduct($t('pp-cloud-product').value),part=$t('pp-cloud-part').value;
 const rows=cloudVariants(p,part).map(x=>[x.id,x.label]);
 rows.unshift(['*','Alle Farben/Varianten (gemeinsame Datei)']);
 if(!rows.some(x=>x[0]===wanted))rows.push([wanted,wanted||'Standard']);
 cloudSelect('pp-cloud-variant',rows,wanted);
}
function setCloudForm(key=null){
 const q=key?parseCloudKey(key):null;
 cloudEditing=key;
 const products=cloudProducts.slice().sort((a,b)=>String(a.title).localeCompare(String(b.title),'de')).map(p=>[String(p.id),shortTitle(p.title)]);
 if(q&&!products.some(x=>x[0]===q.listing))products.push([q.listing,'Produkt '+q.listing+' (ältere Zuordnung)']);
 cloudSelect('pp-cloud-product',products,q?.listing||'');
 fillCloudParts(q?.part||'',q?.variant??'*');
 const printers=cloudPrinters.slice();
 if(q&&!printers.some(x=>x[0]===q.printer))printers.push([q.printer,q.printer+' (ältere Zuordnung)']);
 cloudSelect('pp-cloud-printer',printers,q?.printer||'P1S');
 const profile=key?cloudProfiles?.[key]||{}:{};
 $t('pp-cloud-slicer').value=profile.slicer||'';
 $t('pp-cloud-units').value=profile.units??'';
 $t('pp-cloud-minutes').value=profile.minutes??'';
 $t('pp-cloud-url').value=key?cloudStore?.[key]||'':'';
 $t('pp-cloud-form-title').textContent=key?'Dateilink bearbeiten':'Neue Datei hinterlegen';
 // Existing scope stays fixed while editing: no accidental copy or orphan.
 for(const id of ['pp-cloud-product','pp-cloud-part','pp-cloud-variant','pp-cloud-printer'])$t(id).disabled=!!key;
 $t('pp-cloud-save').disabled=!products.length;
 $t('pp-cloud-new').hidden=!key;
 $t('pp-cloud-printer').closest('label').hidden=false;
 if(!key)for(const opt of $t('pp-cloud-printer').options)opt.selected=false;
 $t('pp-cloud-detection').textContent=key?'Bestehende Zuordnung bleibt beim Bearbeiten erhalten.':'Drucker wird anhand des Dateinamens erkannt.';
 $t('pp-cloud-detection').classList.remove('detected');
 $t('pp-cloud-options').open=!!key;
}
function updateCloudDetection(){
 const url=$t('pp-cloud-url').value.trim(),detected=validCloudLink(url)?cloudFilePrinter(url):'';
 const label=$t('pp-cloud-detection'),name=cloudFileName(url);
 if(cloudEditing){label.textContent='Bestehende Zuordnung bleibt beim Bearbeiten erhalten.';return;}
 label.textContent=detected?'✓ '+(detected==='H2D'?'H2D No1 + No2':detected==='P1S'?'P1S Old + New':detected)+' erkannt · '+name:url?'Drucker nicht erkannt – bitte auswählen.':'Drucker wird anhand des Dateinamens erkannt.';
 label.classList.toggle('detected',!!detected);
 if(!cloudEditing){
  const wanted=detected==='H2D'?['H2D No1','H2D No2']:detected?[detected]:[];
  for(const opt of $t('pp-cloud-printer').options)opt.selected=wanted.includes(opt.value);
  $t('pp-cloud-printer').closest('label').hidden=!!detected;
 }
}
function cloudMessage(msg,error=false){const el=$t('pp-cloud-message');el.textContent=msg;el.classList.toggle('warning',error);}
async function openCloudManager(preselected=null){
 if($t('settings').open)$t('settings').close();
 const dialog=$t('pp-cloud-dialog');
 dialog.classList.toggle('pp-cloud-quick',!!preselected?.listing&&!preselected?.key);
 if(!dialog.open)dialog.showModal();
 $t('pp-cloud-search').value='';$t('pp-cloud-save').disabled=true;
 cloudMessage('Dateilinks werden geladen …');
 try{
  const fresh=await api('production-cloud-links');
  cloudStore=fresh.links||{};cloudProfiles=fresh.profiles||{};cloudEpoch++;
  // Reuse the already loaded product catalogue; no dependence on current recommendations.
  cloudProducts=(model?.products||snapshot?.products||[]);
  if(!cloudProducts.length){const x=await api('status');cloudProducts=x.products||[];}
  if(!dialog.open)return;
  showCloudList();setCloudForm(typeof preselected==='object'&&preselected?.key?preselected.key:null);
  if(typeof preselected==='object'&&preselected?.listing&&!preselected.key){$t('pp-cloud-product').value=preselected.listing;fillCloudParts(preselected.part||'',preselected.variant??'*');}
  cloudMessage('');renderModels();if(dialog.classList.contains('pp-cloud-quick'))$t('pp-cloud-url').focus();
 }catch(e){cloudMessage(String(e.message||e),true);}
}
async function cloudWrite(key,url,profile=null,keys=null){
 if(cloudBusy)return false;
 cloudBusy=true;$t('pp-cloud-save').disabled=true;
 try{
  const result=await api('production-cloud-link',{key,url,...(keys?{keys}:{}),...(profile?{profile}:{})});applyCloudResult(result);
  showCloudList();setCloudForm();cloudMessage(url?'Dateilink gespeichert.':'Dateilink gelöscht.');render();refreshModelLibrary();return true;
 }catch(e){cloudMessage(String(e.message||e),true);return false;}finally{cloudBusy=false;$t('pp-cloud-save').disabled=false;}
}
$t('pp-cloud-open').addEventListener('click',openCloudManager);
$t('pp-cloud-close').addEventListener('click',()=>$t('pp-cloud-dialog').close());
$t('pp-cloud-search').addEventListener('input',showCloudList);
$t('pp-cloud-product').addEventListener('change',()=>fillCloudParts());
$t('pp-cloud-part').addEventListener('change',()=>fillCloudVariants());
$t('pp-cloud-new').addEventListener('click',()=>setCloudForm());
$t('pp-cloud-url').addEventListener('input',updateCloudDetection);
$t('pp-cloud-form').addEventListener('submit',async e=>{
 e.preventDefault();if(cloudBusy)return;
 const url=$t('pp-cloud-url').value.trim(),listing=$t('pp-cloud-product').value,part=$t('pp-cloud-part').value,variant=$t('pp-cloud-variant').value,printer=$t('pp-cloud-printer').value;
 if(!listing||!printer||!$t('pp-cloud-part').options.length||!validCloudLink(url)){cloudMessage('Bitte Modell, Drucker und gültigen iCloud-Drive-Link auswählen.',true);return;}
 const printers=[...$t('pp-cloud-printer').selectedOptions].map(x=>x.value);
 const keys=cloudEditing?[cloudEditing]:printers.map(p=>cloudScopeKey(listing,part,variant,p));
 const key=keys[0];
 const number=id=>$t(id).value===''?null:Number($t(id).value);
 const profile={slicer:$t('pp-cloud-slicer').value,units:number('pp-cloud-units'),minutes:number('pp-cloud-minutes')};
 if(!cloudEditing&&keys.some(k=>cloudStore?.[k]&&cloudStore[k]!==url)&&!confirm('Vorhandene Links für diese Zuordnung ersetzen?'))return;
 if(!cloudEditing&&(variant==='*'||printers.includes('P1S')||printers.length>1)&&!confirm('Ist diese Datei für alle ausgewählten Varianten und Drucker geeignet? Die Farben und Plattengröße vor dem Druck im Slicer kontrollieren.'))return;
 const quick=$t('pp-cloud-dialog').classList.contains('pp-cloud-quick');
 if(await cloudWrite(key,url,profile,keys)&&quick)$t('pp-cloud-dialog').close();
});
$t('pp-cloud-list').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||cloudBusy)return;
 if(b.dataset.cloudEdit!==undefined){setCloudForm(b.dataset.cloudEdit);$t('pp-cloud-url').focus();return;}
 if(b.dataset.cloudDelete!==undefined&&confirm('Diesen Dateilink entfernen? Die Datei in iCloud bleibt erhalten.'))cloudWrite(b.dataset.cloudDelete,'');
});
$t('pp-cloud-dialog').addEventListener('close',render);


const slicerLabel=(s,p)=>({bambu:'Bambu Studio',orca:'OrcaSlicer',snapmaker:'Snapmaker Orca'})[s]||(p==='Snapmaker U1'?'Snapmaker Orca':'Bambu Studio');
let modelLibrary=null,modelLibraryError='',modelLibraryBusy=false,modelLibraryEpoch=0,noteContext=null,noteBusy=false;
const expandedModels=new Set();
let detailModel=null;
const modelDetailDialog=$t('pp-model-detail-dialog');
const noteCategories={proven:'Bewährt',problem:'Problem',improvement:'Verbesserung',general:'Allgemein'};
function renderModels(){
 if(workspace!=='models')return;
 const products=model?.products||cloudProducts||[];
 if(!products.length){updateHTML($t('pp-model-grid'),'<p class="hint">Noch keine Produkte geladen.</p>');return;}
 const links=cloudStore||model?.production_cloud_links||{};
 const profiles=cloudProfiles||model?.production_cloud_profiles||{};
 const q=norm($t('pp-model-search').value),period=$t('pp-model-period').value,sort=$t('pp-model-sort').value;
 const files=(printTools?.files||[]).filter(f=>!f.is_history&&/^[a-f0-9]{24}$/.test(f.id));
 const entries=Object.entries(links).filter(([k,v])=>validCloudLink(v)&&parseCloudKey(k));
 cloudProducts=products;
 const rows=sortModels(products.filter(p=>p.state==='active'||entries.some(([k])=>parseCloudKey(k).listing===String(p.id))||modelLibrary?.models?.[String(p.id)]||modelLibrary?.notes?.[String(p.id)]).filter(p=>!q||norm(p.title).includes(q)),modelLibrary,period,sort);
 const max=Math.max(1,...rows.map(p=>modelPeriod(modelLibrary,p.id,period).success));
 let detailHtml='';
 $t('pp-model-history-status').textContent=modelLibraryError?'Historie: '+modelLibraryError:!modelLibrary?'Druckhistorie wird geladen …':modelLibrary.unmapped+' erfolgreiche Cloud-Drucke noch nicht zugeordnet · '+(modelLibrary.sync?.checked?'Abgleich '+new Date(modelLibrary.sync.checked*1000).toLocaleString('de-DE'):'Noch kein Cloud-Abgleich')+(modelLibrary.sync?.error?' · '+modelLibrary.sync.error:'')+(modelLibrary.sync?.limited?' · Import möglicherweise unvollständig':'')+(modelLibrary.auto_matched?' · '+modelLibrary.auto_matched+' per Dateilink erkannt':'')+(modelLibrary.name_matched?' · '+modelLibrary.name_matched+' per Modell-/Dateiname erkannt (nicht bestätigt)':'');
 $t('pp-model-count').textContent=rows.length+' Modelle';
 updateHTML($t('pp-model-grid'),rows.map(p=>{
  const id=String(p.id),image=thumbnail(p.image),s=modelPeriod(modelLibrary,id,period),notes=modelLibrary?.notes?.[id]||[];
  const printerRows=Object.entries(s.printers).sort((a,b)=>b[1].success-a[1].success||a[0].localeCompare(b[0],'de')).map(([name,v])=>'<div class="pp-model-printer"><span>'+esc(name)+'</span><b>'+v.success+' Drucke</b></div>').join('');
  const noteRows=notes.map(n=>'<article class="pp-model-note" data-category="'+esc(n.category)+'"><div><b>'+esc(noteCategories[n.category]||'Allgemein')+'</b><small>'+esc([n.printer,new Date(n.updated*1000).toLocaleDateString('de-DE')].filter(Boolean).join(' · '))+'</small></div><p>'+esc(n.text)+'</p><div class="pp-model-actions"><button type="button" class="secondary small" data-model-note-edit="'+n.id+'" data-listing="'+esc(id)+'">Bearbeiten</button><button type="button" class="secondary small" data-model-note-delete="'+n.id+'" data-listing="'+esc(id)+'">Löschen</button></div></article>').join('');
  const metrics='<div class="pp-model-metrics"><div><b>'+s.success+'</b><small>Erfolgreiche Drucke</small></div><div><b>'+s.units+'</b><small>Stück laut Profil</small></div><div><b>'+esc(s.success?fmtTime(s.seconds/s.success):'–')+'</b><small>Ø Druckzeit</small></div><div><b>'+esc(s.weighed?(s.grams/s.weighed).toLocaleString('de-DE',{maximumFractionDigits:1})+' g':'–')+'</b><small>Ø Filament</small></div></div>';
  const own=entries.filter(([k])=>parseCloudKey(k).listing===id);
  const local=files.filter(f=>String(f.listing_id)===id);
  const cloudRows=own.map(([key,url])=>{
   const info=cloudLabel(key),profile=profiles[key]||{},scope=parseCloudKey(key);
   const desc=[info.printer,info.variant,slicerLabel(profile.slicer,scope.printer),profile.units?profile.units+' Stück/Platte':'',profile.minutes?fmtTime(profile.minutes*60):''].filter(Boolean).join(' · ');
   return '<div class="pp-model-file"><div><b>'+esc(cloudFileName(url)||info.part)+'</b><small>'+esc(desc)+'</small></div><div class="pp-model-actions"><a class="pp-model-link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">↓ Datei öffnen</a><button type="button" class="secondary small" data-model-edit="'+esc(key)+'">Bearbeiten</button></div></div>';
  }).join('');
  const localRows=local.map(f=>'<div class="pp-model-file"><div><b>'+esc(f.filename)+'</b><small>'+esc(f.printer||'')+'</small></div><div class="pp-model-actions">'+(masterSlicerMac()?['bambu','orca','snapmaker'].map(s=>'<a class="pp-model-link" href="'+esc(masterSlicerUrl(f,s))+'">'+esc(slicerLabel(s,f.printer))+' ↗</a>').join(''):'<a class="pp-model-link" href="api/master-download?id='+esc(f.id)+'" download>3MF herunterladen</a>')+'</div></div>').join('');
  const learnedRows=(modelLibrary?.material_profiles?.[id]||[]).map(r=>{
   const part=(p.components||[]).find(x=>String(x.id)===r.part_id);
   return '<div class="pp-model-file"><div><b>'+esc(part?.name||'Gesamtes Modell')+' · '+esc(r.printer)+'</b><small>'+esc(r.grams.map(m=>m.color+' '+m.grams.toLocaleString('de-DE',{maximumFractionDigits:2})+' g').join(' · '))+'</small><small>'+r.prints+' erfolgreiche Drucke · '+r.units+' Stück laut Profil</small></div><b>'+r.grams_per_unit.toLocaleString('de-DE',{maximumFractionDigits:2})+' g/Stk.</b></div>';
  }).join('');
  const details='<div class="pp-model-detail">'+metrics+'<h4>Erlernter Materialbedarf</h4>'+(learnedRows||'<p class="hint">Noch keine eindeutigen Drucke mit Stückzahl und vollständiger Materialzuordnung.</p>')+'<p class="hint">Durchschnitt aus erfolgreichen Cloud-Drucken mit bestätigter Plattengröße. Slicerwerte, keine Waagenmessung.</p>'+'<h4>Druckerfahrungen</h4>'+(printerRows||'<p class="hint">Noch keine eindeutige Cloud-Zuordnung.</p>')+'<p class="hint">'+s.failed+' eindeutig zugeordnete Abbrüche. Stückzahlen nur bei bestätigtem Profil.</p><h4>Druckdateien</h4>'+(cloudRows||'<p class="hint">Noch kein iCloud-Link.</p>')+(local.length?'<details><summary>Gespeicherte 3MF-Dateien ('+local.length+')</summary>'+localRows+'</details>':'')+'<button type="button" class="secondary pp-model-add-file" data-model-add="'+esc(id)+'">+ Weitere Datei hinzufügen</button><h4>Erfahrungsnotizen</h4>'+(noteRows||'<p class="hint">Noch keine Notizen.</p>')+'<button type="button" class="secondary pp-model-add-file" data-model-note-add="'+esc(id)+'">+ Anmerkung hinzufügen</button></div>';
  if(detailModel===id){$t('pp-model-detail-title').textContent=shortTitle(p.title);detailHtml=details;}
  const distinct=[...new Map(own.map(([k,u])=>[u,k])).entries()];
  const printerLabels=[...new Set(own.map(([k])=>parseCloudKey(k).printer))].map(x=>x.startsWith('H2D')?'H2D':x.startsWith('P1S')?'P1S':x);
  const primary=distinct.length===1?'<a class="pp-model-primary" href="'+esc(distinct[0][0])+'" target="_blank" rel="noopener noreferrer">↓ Datei öffnen</a>':distinct.length>1?'<button type="button" class="pp-model-primary" data-model-open="'+esc(id)+'">↓ '+distinct.length+' Dateien öffnen</button>':'<button type="button" class="pp-model-primary pp-model-empty" data-model-add="'+esc(id)+'">+ Datei hinzufügen</button>';
  return '<article class="pp-model-card">'+(image?'<img class="pp-model-image" src="'+esc(image)+'" alt="'+esc(shortTitle(p.title))+'" loading="lazy">':'<div class="pp-model-image pp-model-placeholder">3MF</div>')+'<div class="pp-model-body"><h3 title="'+esc(p.title)+'">'+esc(shortTitle(p.title))+'</h3><div class="pp-model-popularity"><b>'+(modelLibrary?(s.success?s.success+' erfolgreiche Drucke':'Keine zugeordneten Drucke'):'Druckzahlen werden geladen')+'</b>'+(s.name_matched?'<small class="hint" title="Namensbasierte Zuordnung, noch nicht bestätigt">'+s.name_matched+' per Name erkannt</small>':'')+'<div class="pp-model-bar"><span style="width:'+Math.round(s.success/max*100)+'%"></span></div></div><p class="pp-model-file-status">'+esc(distinct.length?[...new Set(printerLabels)].join(' · '):'Keine iCloud-Datei')+'</p><div class="pp-model-quick-actions">'+primary+'<button type="button" class="secondary pp-model-more" data-model-open="'+esc(id)+'" aria-label="Details und Dateien" title="Details und Dateien">⋯</button></div></div></article>';

 }).join('')||'<p class="hint">Keine passenden Modelle.</p>');
 if(detailModel!==null&&detailHtml)updateHTML($t('pp-model-detail-content'),detailHtml);
}
async function refreshModelLibrary(){
 if(modelLibraryBusy||noteBusy)return;
 modelLibraryBusy=true;const epoch=modelLibraryEpoch;
 try{const data=await api('model-library');if(epoch===modelLibraryEpoch){modelLibrary=data;modelLibraryError='';}}
 catch(e){if(epoch===modelLibraryEpoch)modelLibraryError=String(e.message||e);}
 finally{modelLibraryBusy=false;renderModels();}
}
async function enterModels(){
 renderModels();refreshModelLibrary();
 const epoch=cloudEpoch;
 try{
  const fresh=await api('production-cloud-links');
  if(epoch!==cloudEpoch||cloudBusy)return;
  cloudStore=fresh.links||{};cloudProfiles=fresh.profiles||{};cloudEpoch++;
  renderModels();
 }catch(e){if(workspace==='models')flash('iCloud-Dateilinks: '+String(e.message||e),true);}
}
$t('pp-model-search').addEventListener('input',renderModels);
function setModelFilter(key,value,persist=true){
 const choices={period:['all','30','7'],sort:['popular','recent','abc']};
 if(!choices[key]?.includes(value))return;
 $t('pp-model-'+key).value=value;
 document.querySelectorAll('[data-model-filter="'+key+'"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===value)));
 if(persist)try{localStorage.setItem('pp-model-'+key,value);}catch{}
 renderModels();
}
for(const key of ['period','sort']){
 let value=$t('pp-model-'+key).value;
 try{value=localStorage.getItem('pp-model-'+key)||value;}catch{}
 setModelFilter(key,value,false);
}
document.querySelectorAll('[data-model-filter]').forEach(b=>b.addEventListener('click',()=>setModelFilter(b.dataset.modelFilter,b.dataset.value)));
$t('pp-model-period').addEventListener('change',()=>setModelFilter('period',$t('pp-model-period').value));
$t('pp-model-sort').addEventListener('change',()=>setModelFilter('sort',$t('pp-model-sort').value));
$t('pp-model-refresh').addEventListener('click',async ()=>{
 const b=$t('pp-model-refresh'),status=$t('pp-model-sync-result');
 if(b.disabled)return;b.disabled=true;b.textContent='↻ Abgleich läuft …';status.textContent='Cloud-Historie wird aktualisiert.';
 const before=modelLibrary;
 const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),45000);
 try{
  const result=await api('bambu-history',{action:'sync'},ctl.signal);
  if(result.ok===false)throw Error(result.message||'Cloud-Abgleich nicht abgeschlossen.');
  const epoch=++modelLibraryEpoch;
  const fresh=await api('model-library',undefined,ctl.signal);
  if(epoch===modelLibraryEpoch){modelLibrary=fresh;modelLibraryError='';}
  const total=d=>Object.values(d?.models||{}).reduce((n,m)=>n+(m.periods?.all?.success||0),0);
  status.textContent='Abgleich abgeschlossen · '+total(fresh)+' zugeordnete Drucke'+(before?' · '+(total(fresh)-total(before)>=0?'+':'')+(total(fresh)-total(before))+' Änderung':'')+' · '+fresh.unmapped+' noch offen.';
  renderModels();
 }catch(e){status.textContent=e.name==='AbortError'?'Keine rechtzeitige Bestätigung. Erneut abgleichen.':String(e.message||e);flash(status.textContent,true);}
 finally{clearTimeout(timeout);b.disabled=false;b.textContent='↻ Historie abgleichen';}
});
$t('pp-model-history-link').addEventListener('click',()=>{showHistory=true;showWorkspace('test-management');});
$t('pp-model-grid').addEventListener('toggle',e=>{
 const id=e.target.dataset?.modelDetail;if(id===undefined)return;
 if(e.target.open)expandedModels.add(id);else expandedModels.delete(id);
},true);
function openModelNote(listing,id=null){
 const p=cloudProducts.find(x=>String(x.id)===listing);
 if(!p)return;
 const existing=id==null?null:(modelLibrary?.notes?.[listing]||[]).find(x=>x.id===id);
 if(id!=null&&!existing)return;
 noteContext={listing,id};
 $t('pp-model-note-title').textContent=(existing?'Notiz bearbeiten · ':'Druckerfahrung · ')+shortTitle(p.title);
 $t('pp-model-note-category').value=existing?.category||'general';
 cloudSelect('pp-model-note-printer',[['','Alle / ohne Drucker'],...managerPrinters().map(x=>[x.id,x.id])],existing?.printer||'');
 $t('pp-model-note-text').value=existing?.text||'';
 $t('pp-model-note-message').textContent='';
 $t('pp-model-note-dialog').showModal();
}
async function writeModelNote(payload){
 if(noteBusy)return;
 noteBusy=true;modelLibraryEpoch++;$t('pp-model-note-save').disabled=true;
 try{
  modelLibrary=await api('model-library',payload);modelLibraryEpoch++;modelLibraryError='';
  if($t('pp-model-note-dialog').open)$t('pp-model-note-dialog').close();
  expandedModels.add(payload.listing_id);renderModels();flash('Erfahrungsnotiz gespeichert.');
 }catch(e){if($t('pp-model-note-dialog').open)$t('pp-model-note-message').textContent=String(e.message||e);else flash(String(e.message||e),true);}
 finally{noteBusy=false;$t('pp-model-note-save').disabled=false;}
}
$t('pp-model-note-close').addEventListener('click',()=>{if(!noteBusy)$t('pp-model-note-dialog').close();});
$t('pp-model-note-form').addEventListener('submit',e=>{
 e.preventDefault();if(!noteContext||noteBusy)return;
 const body=$t('pp-model-note-text').value.trim();if(!body)return;
 writeModelNote({action:noteContext.id==null?'add':'edit',listing_id:noteContext.listing,id:noteContext.id,
 category:$t('pp-model-note-category').value,printer:$t('pp-model-note-printer').value,text:body});
});
$t('pp-model-add').addEventListener('click',()=>openCloudManager());
$t('pp-model-advanced').addEventListener('click',()=>showWorkspace('catalog'));
function modelAction(e){
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.modelOpen!==undefined){detailModel=b.dataset.modelOpen;renderModels();if(!modelDetailDialog.open)modelDetailDialog.showModal();return;}
 if(b.dataset.modelNoteAdd!==undefined){openModelNote(b.dataset.modelNoteAdd);return;}
 if(b.dataset.modelNoteEdit!==undefined){openModelNote(b.dataset.listing,Number(b.dataset.modelNoteEdit));return;}
 if(b.dataset.modelNoteDelete!==undefined){if(confirm('Diese Erfahrungsnotiz löschen?'))writeModelNote({action:'delete',listing_id:b.dataset.listing,id:Number(b.dataset.modelNoteDelete)});return;}
 if(b.dataset.modelAdd!==undefined)openCloudManager({listing:b.dataset.modelAdd});
 if(b.dataset.modelEdit!==undefined)openCloudManager({key:b.dataset.modelEdit});
}
$t('pp-model-grid').addEventListener('click',modelAction);
modelDetailDialog.addEventListener('click',modelAction);
$t('pp-model-detail-close').addEventListener('click',()=>modelDetailDialog.close());
modelDetailDialog.addEventListener('close',()=>{detailModel=null;});

window.ppTestManagement={enter,render,openCloudManager,enterModels,renderModels};
if(workspace==='test-management')enter();
setInterval(()=>{if(workspace==='test-management'&&!document.hidden)refresh(false);},20000);
setInterval(()=>{if(workspace==='models'&&!document.hidden&&!$t('pp-model-note-dialog').open)refreshModelLibrary();},60000);
})();
