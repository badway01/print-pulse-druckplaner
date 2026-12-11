const assert=require('node:assert/strict');
const {setInfo,demand,makePlan}=require('../print_pulse_druckplaner/web/test-management.js');
const id='a'.repeat(24);
assert.equal(setInfo({variant:'Setgröße: 2er-Set · Buchfarbe: Grün'}).size,2);
assert.equal(setInfo({variant:'Setgröße: 3er-Set'}).size,3);
assert.equal(setInfo({variant:'Setgröße: nach Wunsch'}).error,'Setgröße nicht eindeutig');
const p={id:'1',title:'Schneemann',components:[{id:'b',units:1}]};
const line={listing_id:'1',item_id:'v',transaction_id:'t',quantity:2,remaining:2,variant:'Setgröße: 3er-Set · Buchfarbe: Grün',components_enabled:true,components:[{id:'b',name:'Buch',label:'Grün',property_name:'Buchfarbe',required:2,kind:'demand'}]};
const s={products:[p],orders:[{id:'o',ship_by:100,items:[line]}]};
let d=demand(s);assert.equal(d.groups[0].qty,6);
line.components[0].quantity_property='Setgröße';line.components[0].required=6;d=demand(s);assert.equal(d.groups[0].qty,6);
assert.equal(demand(s,{parts:{b:'once'}}).groups[0].qty,2);
const tools={files:[{id,printer:'P1S New',listing_id:'1',variant_id:'v',insights:{batch_units:3,time_seconds:1800,filaments:[{name:'PLA Grün',grams:5}]}}],component_links:[{component_id:'b',printer:'P1S New',variant_id:'v',file_id:id}]};
const plan=makePlan(d.groups,[{id:'P1S New',state:'idle'},{id:'H2D',state:'offline'}],tools,{});
assert.equal(plan.rows[0].job.qty,3);assert.equal(plan.rows[1].job,null);assert.equal(plan.left.get(d.groups[0].key),3);
assert.equal(makePlan(d.groups,[{id:'P1S New',state:'printing',remaining_seconds:null}],tools,{}).rows[0].job,null);
assert.equal(makePlan(d.groups,[{id:'P1S New',state:'idle'}],tools,{disabled:{'P1S New':true}}).rows[0].job,null);
const done={[d.rows[0].id]:{qty:3}};assert.equal(demand(s,{},done).groups[0].qty,3);assert.equal(line.remaining,2);
const active={'H2D':{key:d.groups[0].key,qty:3,allocations:[{id:d.rows[0].id,qty:3}]}};
assert.equal(makePlan(d.groups,[{id:'P1S New',state:'idle'},{id:'H2D',state:'printing',remaining_seconds:100}],tools,{},active).left.get(d.groups[0].key),0);

assert.equal(require('../print_pulse_druckplaner/web/test-management.js').colorName('1. Weiß'),'weiss');
assert.equal(require('../print_pulse_druckplaner/web/test-management.js').colorName('5. Schwarz'),'schwarz');
assert.notEqual(require('../print_pulse_druckplaner/web/test-management.js').colorName('5. Schwarz'),require('../print_pulse_druckplaner/web/test-management.js').colorName('1. Weiß'));

const {orderPositions}=require('../print_pulse_druckplaner/web/test-management.js');
const positions=[{id:'one'},{id:'two'},{id:'three'},{id:'four'}];
assert.deepEqual(orderPositions(positions),{first:[positions[0]],extra:[],remaining:3});
assert.deepEqual(orderPositions(positions,true),{first:[positions[0]],extra:positions.slice(1),remaining:3});
assert.deepEqual(orderPositions(positions.slice(0,1)),{first:[positions[0]],extra:[],remaining:0});
assert.equal(positions.length,4);
const multi={products:[p],orders:[{id:'multi',items:positions.map(x=>({...line,transaction_id:x.id}))}]};
assert.equal(demand(multi).groups[0].qty,24);

const {salesCandidates,addSalesJobs}=require('../print_pulse_druckplaner/web/test-management.js');
const history={products:[{id:'1',title:'Katze',state:'active',items:[{id:'v',enabled:1,label:'Farbe: Grün',sold24h:2,sold3:5,sold7:7,sold30:20}]}]};
const historyTools={files:tools.files};
const hist=salesCandidates(history,historyTools,[],{},{});assert.equal(hist.length,1);assert.equal(hist[0].sale.h,2);
const hp=makePlan([],[{id:'P1S New',state:'idle'},{id:'H2D',state:'offline'}],historyTools,{});
addSalesJobs(hp,history,historyTools,[],{}, {},{});assert.equal(hp.rows[0].job.forecast,true);assert.equal(hp.rows[0].job.qty,3);assert.equal(hp.rows[1].job,null);
assert.equal(salesCandidates(history,historyTools,[{listingId:'1',qty:1}],{},{}).length,0);
assert.equal(salesCandidates(history,historyTools,[],{},{[hist[0].key]:true}).length,0);
assert.equal(salesCandidates({products:[{...history.products[0],made_to_order:true}]},historyTools,[],{},{}).length,0);

const {simplePlan,cloudKey,validCloudLink}=require('../print_pulse_druckplaner/web/test-management.js');
const free=[{id:'X2D',state:'printing',remaining_seconds:200},{id:'P1S New',state:'idle'},{id:'H2D',state:'offline'}];
const sp=simplePlan(history,[],free,{});
assert.equal(sp.rows[0].job.title,'Katze');
assert.equal(sp.rows[0].job.qty,4);
assert.equal(sp.rows[0].job.cloud,'');
assert.equal(sp.rows[1].job,null);
assert.equal(sp.rows[2].job,null);
const k=sp.rows[0].job.cloudKey;
const url='https://www.icloud.com/iclouddrive/abc_123#Katze';
assert.equal(validCloudLink(url),true);
assert.equal(validCloudLink('https://www.icloud.com.evil.example/iclouddrive/abc'),false);
assert.equal(validCloudLink('javascript:alert(1)'),false);
assert.equal(simplePlan(history,[],free,{}, {}, {}, {}, {[k]:url}).rows[0].job.cloud,url);
assert.equal(simplePlan(history,[],free,{}, {}, {[sp.rows[0].job.key]:true}).rows[0].job,null);
assert.equal(simplePlan(history,[],free,{}, {}, {}, {X2D:[sp.rows[0].job.key]}).rows[0].job,null);
const off=simplePlan(history,[],[{id:'X2D',state:'offline'},{id:'H2D No1',state:'unknown'}],{});
assert.equal(off.rows.filter(r=>r.job).length,1);
assert.equal(off.rows[0].job.title,'Katze');
const offUrgent=simplePlan(history,d.groups,[{id:'P1S New',state:'offline'}],{});
assert.equal(offUrgent.rows[0].job.forecast,false);
assert.equal(offUrgent.rows[0].job.qty,6);
assert.equal(simplePlan(history,[],[{id:'X2D',state:'offline'}],{}, {disabled:{X2D:true}}).rows[0].job,null);
const urgent=simplePlan(history,d.groups,[{id:'P1S New',state:'idle'}],{});
assert.equal(urgent.rows[0].job.forecast,false);
assert.equal(urgent.rows[0].job.qty,6);

const {cloudScopeKey,resolveCloudLink,cloudVariants,parseCloudKey}=require('../print_pulse_druckplaner/web/test-management.js');
const cg={listingId:'1',partId:'b',color:'5. Schwarz',variants:new Set(['v'])};
const shared=cloudScopeKey('1','b','*','P1S'),specific=cloudScopeKey('1','b','schwarz','P1S New');
const url2='https://www.icloud.com/iclouddrive/xyz123#Test';
assert.equal(resolveCloudLink(cg,'P1S Old',{[shared]:url}).url,url);
assert.equal(resolveCloudLink(cg,'P1S New',{[shared]:url,[specific]:url2}).url,url2);
assert.equal(resolveCloudLink(cg,'X2D',{[shared]:url}).url,'');
assert.equal(resolveCloudLink({...cg,partId:'c'},'P1S Old',{[shared]:url}).url,'');
assert.equal(parseCloudKey(shared).variant,'*');
assert.deepEqual(cloudVariants({components:[{id:'b',property_name:'Buchfarbe'}],items:[{id:'v',label:'Buchfarbe: 5. Schwarz'},{id:'v2',label:'Buchfarbe: 1. Weiß'}]},'b'),[{id:'schwarz',label:'5. Schwarz'},{id:'weiss',label:'1. Weiß'}]);

const profilePlan=simplePlan(history,[],free,{}, {}, {}, {}, {[k]:url},{[k]:{slicer:'orca',units:6,minutes:180}});
assert.equal(profilePlan.rows[0].job.qty,6);
assert.equal(profilePlan.rows[0].job.seconds,10800);
assert.equal(profilePlan.rows[0].job.slicer,'orca');
assert.equal(profilePlan.rows[0].job.estimated,false);


const {centralPlan,plannerCoverage,plannerAllocations}=require('../print_pulse_druckplaner/web/test-management.js');
assert.equal(plannerCoverage([{qty:3,baseline:5}],5),3);
assert.equal(plannerCoverage([{qty:3,baseline:5}],3),1);
const central=centralPlan(history,d,historyTools,[]);
assert.equal(central.urgent[0].qty,6);
assert.equal(central.urgent[0].rows[0].baseline,6);
const allocation=plannerAllocations(central.urgent[0],3);
assert.equal(allocation[0].qty,3);
const half=centralPlan(history,d,historyTools,[{allocations:allocation}]);
assert.equal(half.urgent[0].qty,3);
assert.equal(half.covered,3);
assert.equal(centralPlan(history,d,historyTools,[{allocations:plannerAllocations(central.urgent[0],6)}]).urgent.length,0);


const {modelPeriod,sortModels}=require('../print_pulse_druckplaner/web/test-management.js');
const library={models:{a:{last:20,periods:{all:{success:8},'7':{success:1}}},b:{last:30,periods:{all:{success:5},'7':{success:3}}}}};
const models=[{id:'a',title:'Zebra'},{id:'b',title:'Affe'},{id:'c',title:'Bär'}];
assert.deepEqual(sortModels(models,library,'all','popular').map(p=>p.id),['a','b','c']);
assert.deepEqual(sortModels(models,library,'7','popular').map(p=>p.id),['b','a','c']);
assert.deepEqual(sortModels(models,library,'all','abc').map(p=>p.id),['b','c','a']);
assert.equal(modelPeriod(library,'c','all').success,0);


{
 const {haveAmount,matchingCloudFiles}=require('../print_pulse_druckplaner/web/test-management.js');
 assert.deepEqual(haveAmount(5,''),{qty:5,observed_qty:null});
 assert.deepEqual(haveAmount(5,'3'),{qty:3,observed_qty:3});
 assert.deepEqual(haveAmount(5,'12'),{qty:5,observed_qty:12});
 const testGroup={listingId:'1',partId:'',color:'Braun',variants:new Set(['v'])};
 const testUrl='https://www.icloud.com/iclouddrive/example';
 const testK1=cloudScopeKey('1','','v','P1S'),testK2=cloudScopeKey('1','','v','A1');
 const found=matchingCloudFiles(testGroup,{[testK1]:testUrl,[testK2]:testUrl},['P1S Old','P1S New','A1']);
 assert.equal(found.length,1);
 assert.deepEqual(found[0].printers,['P1S Old','P1S New','A1']);
}

const {cloudFilePrinter,cloudFileName}=require('../print_pulse_druckplaner/web/test-management.js');
const sample='https://www.icloud.com/iclouddrive/Example#';
assert.equal(cloudFilePrinter(sample+'Example_P1S'),'P1S');
assert.equal(cloudFilePrinter(sample+'Example_H2D.3mf'),'H2D');
assert.equal(cloudFilePrinter(sample+'Example%20X2D'),'X2D');
assert.equal(cloudFilePrinter(sample+'Example_U1'),'Snapmaker U1');
assert.equal(cloudFilePrinter(sample+'Example_A1_mini'),'A1 mini');
assert.equal(cloudFilePrinter(sample+'Example_P1S_old'),'');
assert.equal(cloudFileName(sample+'Example%20P1S'),'Example P1S');

assert.equal(cloudFilePrinter(sample+'ExampleX2D'),'X2D');

{
 const {groupShippingCards}=require('../print_pulse_druckplaner/web/test-management.js');
 const rows=[{due:1,key:'a'},{due:1,key:'b'},{due:2,key:'c'}];
 const grouped=groupShippingCards(rows,String);
 assert.deepEqual(grouped.map(x=>x.groups.length),[2,1]);
 assert.deepEqual(grouped.flatMap(x=>x.groups),rows);
 const variantGroup={listingId:'1',partId:'b',color:'Weiß',variants:new Set(['v'])};
 const wrong=cloudScopeKey('1','b','schwarz','P1S');
 assert.equal(require('../print_pulse_druckplaner/web/test-management.js').matchingCloudFiles(variantGroup,{[wrong]:url},['P1S Old']).length,0);
}

{
 const lib={models:{a:{periods:{all:{success:4,last:30},'7':{success:0,last:0}}},b:{periods:{all:{success:3,last:20},'7':{success:1,last:20}}}}};
 assert.deepEqual(sortModels(models,lib,'all','recent').map(p=>p.id),['a','b','c']);
 assert.deepEqual(sortModels(models,lib,'7','recent').map(p=>p.id),['b','c','a']);
}

{
 const {mergeEquivalentGroups,plannerAllocations}=require('../print_pulse_druckplaner/web/test-management.js');
 const a={key:'a',title:'Schale',color:'Beige',qty:1,raw:1,covered:0,due:1,rows:[{id:'["o1","t1","a","beige"]',qty:1,baseline:1,due:1}]};
 const b={key:'b',title:'Halter',color:'',qty:1,raw:1,covered:0,due:2,rows:[{id:'["o2","t2","",""]',qty:1,baseline:1,due:2}]};
 const pair={left_key:'a',right_key:'b',left_color:'beige',right_color:'',label:'Scrunchie-Schale'};
 const result=mergeEquivalentGroups([a,b],[pair]);
 assert.equal(result.length,1);assert.equal(result[0].qty,2);
 assert.equal(result[0].due,1);assert.equal(plannerAllocations(result[0],2).length,2);
 assert.equal(mergeEquivalentGroups([a,{...b,color:'Schwarz'}],[pair]).length,2);
 assert.equal(mergeEquivalentGroups([a,{...b,rows:[{id:'["o1","t1","b",""]'}]}],[pair]).length,2);
 assert.equal(mergeEquivalentGroups([b],[pair])[0].equivalence.label,pair.label);
 assert.equal(a.qty,1);
}

{
 const cat={id:'cat-example',title:'Katze',components:[{id:'body',units:1},{id:'lamp',units:1}]};
 const ghost={id:'ghost-example',title:'Lesender Geist',components:[{id:'ghost',units:1},{id:'book',units:1}]};
 const card={id:'card-example',title:'Arschkarte'};
 const part=(id,name,label)=>({id,name,label,kind:'demand',required:1});
 const order=(id,due,listing,variant,components,color='')=>({id,ship_by:due,created:due,items:[{listing_id:listing,item_id:listing+'-variant',transaction_id:id+'-line',quantity:1,remaining:1,variant,color,components_enabled:!!components,components:components||[]}]});
 const s={products:[cat,ghost,card],orders:[
  order('1',100,cat.id,'Katzenfarbe: Weiß · Laternenfarbe: Beige',[part('body','Katze','Weiß'),part('lamp','Laterne','Beige')]),
  order('2',200,ghost.id,'Setgröße: 2er-Set · Buchfarbe: Bordeaux',[part('ghost','Geist','Weiß'),part('book','Buch','Bordeaux')]),
  order('3',300,card.id,'Farbe: Schwarz',null,'Schwarz'),
  order('4',400,cat.id,'Katzenfarbe: Schwarz · Laternenfarbe: Beige',[part('body','Katze','Schwarz'),part('lamp','Laterne','Beige')])
 ]};
 const plan=centralPlan(s,demand(s),{},[]);
 const lamp=plan.urgent.find(g=>g.partId==='lamp');
 assert.equal(lamp.qty,2);assert.equal(lamp.due,100);
 assert.equal(plan.urgent.find(g=>g.partId==='book').qty,2);
 assert.equal(plan.urgent.find(g=>g.partId==='ghost').qty,2);
 assert.equal(plan.urgent.filter(g=>g.partId==='body').length,2);
 assert.equal(plan.urgent.find(g=>g.listingId===card.id).qty,1);
 const half=centralPlan(s,demand(s),{},[{allocations:plannerAllocations(lamp,1)}]);
 assert.equal(half.urgent.find(g=>g.partId==='lamp').qty,1);
 assert.equal(half.urgent.find(g=>g.partId==='lamp').due,400);
}
