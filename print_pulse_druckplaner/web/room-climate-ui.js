'use strict';
// Local display orientation, not a reconstruction of Panda firmware categories.
// Instantaneous readings are not a health/safety assessment.
function ppClimateRating(key,value,unit){
 const unknown={level:'unknown',label:'Keine Bewertung'};
 if(typeof value!=='number'||!Number.isFinite(value))return unknown;
 const u=String(unit||'').trim().toLowerCase().replace(/μ/g,'µ').replace(/³/g,'3').replace(/\s/g,'');
 const expected={aqi:['','aqi','index'],co2:['ppm'],temper:['°c','c'],humidity:['%'],pm2_5:['µg/m3','ug/m3'],pm10:['µg/m3','ug/m3'],etvoc:['mg/m3'],ch2o:['mg/m3']};
 if(!expected[key]?.includes(u))return unknown;
 if((key!=='temper'&&value<0)||(key==='humidity'&&value>100))return unknown;
 const good={level:'good',label:'Gut'},warn={level:'warning',label:'Warnung'},bad={level:'bad',label:'Schlecht'};
 if(key==='temper'||key==='humidity'){
  const [low,high,outerLow,outerHigh]=key==='temper'?[18,25,15,30]:[40,60,30,70];
  if(value>=low&&value<=high)return good;
  const level=value<outerLow||value>outerHigh?'bad':'warning';
  const reason=key==='temper'?(value<low?'Zu kühl':'Zu warm'):(value<low?'Zu trocken':'Zu feucht');
  return {level,label:(level==='bad'?'Schlecht':'Warnung')+' · '+reason};
 }
 if(key==='ch2o')return value<0.05?good:value<0.1?warn:bad;
 if(key==='etvoc')return value<0.3?good:value<0.95?warn:bad;
 const limits={aqi:[50,100],co2:[1000,2000],pm2_5:[10,15],pm10:[15,45]}[key];
 return limits?(value<=limits[0]?good:value<=limits[1]?warn:bad):unknown;
}
(function(){
 const host=document.getElementById('pp-climate-shell');
 if(!host)return;
 const el=id=>document.getElementById(id);
 const grid=el('pp-climate-grid'),status=el('pp-climate-status'),chart=el('pp-climate-chart'),summary=el('pp-climate-history-summary');
 const fields=[
  ['aqi','Luftqualitätsindex','AQI',0],['co2','CO₂','ppm',0],
  ['temper','Temperatur','°C',1],['humidity','Luftfeuchtigkeit','%',1],
  ['pm2_5','Feinstaub PM2,5','µg/m³',1],['pm10','Feinstaub PM10','µg/m³',1],
  ['etvoc','eTVOC','mg/m³',3],['ch2o','Formaldehyd','mg/m³',3]
 ];
 const format=(value,digits)=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('de-DE',{maximumFractionDigits:digits}):'–';
 const localTime=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?d.toLocaleString('de-DE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'unbekannt';};
 const cards=new Map(),details=el('pp-climate-details');
 let active=false,selected='aqi',days=1,livePending=false,historySequence=0,timer=null,liveSequence=0,latest={};
 for(const [key,label,unit,digits] of fields){
  const button=document.createElement('button');
  button.type='button';button.className='pp-climate-card';button.dataset.sensor=key;
  const name=document.createElement('span');name.className='pp-climate-name';name.textContent=label;
  const reading=document.createElement('strong');reading.textContent='–';
  const unitNode=document.createElement('small');unitNode.textContent=unit;
  const valueRow=document.createElement('div');valueRow.className='pp-climate-value';valueRow.append(reading,unitNode);
  const note=document.createElement('span');note.className='pp-climate-note';note.textContent='Keine Messdaten';
  const rating=document.createElement('span');rating.className='pp-climate-rating';rating.textContent='Keine Bewertung';
  button.dataset.rating='unknown';
  button.append(name,valueRow,rating,note);grid.append(button);
  cards.set(key,{button,reading,unitNode,note,rating,unit,digits});
  button.addEventListener('click',()=>{selected=key;updateSelection();if(!details.open)details.open=true;else loadHistory();});
 }
 function updateSelection(){
  for(const [key,card] of cards)card.button.setAttribute('aria-pressed',String(key===selected));
  for(const b of el('pp-climate-period').querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.days)===days));
  el('pp-climate-history-title').textContent=fields.find(f=>f[0]===selected)[1];
 }
 function display(data){
  latest=data.sensors||{};
  let count=0;
  for(const [key,card] of cards){
   const item=latest[key]||{};
   const ok=item.status==='available'&&typeof item.value==='number'&&Number.isFinite(item.value);
   if(ok)count++;
   card.reading.textContent=ok?format(item.value,card.digits):'–';
   card.unitNode.textContent=item.unit||card.unit;
   card.button.dataset.available=String(ok);
   const rating=ppClimateRating(key,ok?item.value:null,item.unit);
   card.button.dataset.rating=rating.level;
   card.rating.textContent=rating.label;
   card.note.textContent=ok?'HA-Meldung: '+(item.updated?localTime(item.updated):'unbekannt'):
     item.status==='ambiguous'?'Mehrere passende Sensoren':item.status==='unavailable'?'Nicht verfügbar':'Sensor nicht gefunden';
  }
  status.textContent=count+' von 8 Sensoren verfügbar · Abfrage '+localTime(data.fetched_at);
 }
 async function refreshLive(){
  if(!active||document.hidden||livePending)return;
  livePending=true;const seq=++liveSequence;
  try{const data=await api('room-climate');if(active&&seq===liveSequence)display(data);}
  catch{if(active&&seq===liveSequence){display({});status.textContent='Keine Verbindung zu Home Assistant. Es werden keine alten Werte als live angezeigt.';}}
  finally{livePending=false;if(active&&seq!==liveSequence)refreshLive();}
 }
 function plot(data){
  chart.replaceChildren();summary.textContent='';
  const points=Array.isArray(data.points)?data.points:[];
  if(!points.some(p=>typeof p[1]==='number'&&Number.isFinite(p[1]))){chart.textContent='Für diesen Zeitraum sind keine Messdaten verfügbar.';return;}
  const lo=Number(data.min),hi=Number(data.max),pad=hi===lo?Math.max(Math.abs(lo)*.05,.001):0;
  const bottom=lo-pad,top=hi+pad,start=Number(data.start),end=Number(data.end);
  if(!Number.isFinite(bottom)||!Number.isFinite(top)||!Number.isFinite(start)||!(end>start))return;
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 600 200');svg.setAttribute('role','img');svg.setAttribute('aria-label','Aufgezeichneter Messwertverlauf');
  const x=t=>16+568*Math.max(0,Math.min(1,(t-start)/(end-start)));
  const y=v=>184-168*(v-bottom)/(top-bottom);
  for(const fraction of [0,.5,1]){
   const line=document.createElementNS(ns,'line'),yy=16+168*fraction;
   for(const [k,v] of Object.entries({x1:16,x2:584,y1:yy,y2:yy,stroke:'currentColor',opacity:'.15'}))line.setAttribute(k,String(v));
   svg.append(line);
  }
  let d='',open=false;
  for(const point of points){
   if(typeof point[1]!=='number'||!Number.isFinite(point[1])||!Number.isFinite(point[0])){open=false;continue;}
   const xx=x(point[0]),yy=y(point[1]);
   d+=(open?' L ':' M ')+xx.toFixed(2)+' '+yy.toFixed(2);
   if(!open){const dot=document.createElementNS(ns,'circle');dot.setAttribute('cx',String(xx));dot.setAttribute('cy',String(yy));dot.setAttribute('r','2');dot.setAttribute('fill','currentColor');svg.append(dot);}
   open=true;
  }
  const path=document.createElementNS(ns,'path');path.setAttribute('d',d.trim());path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','2');path.setAttribute('stroke-linejoin','round');svg.append(path);chart.append(svg);
  const meta=cards.get(selected),unit=latest[selected]?.unit||meta.unit;
  summary.textContent='Minimum '+format(data.min,meta.digits)+' '+unit+' · Maximum '+format(data.max,meta.digits)+' '+unit+' · '+data.samples.toLocaleString('de-DE')+' aufgezeichnete Werte';
  const axis=document.createElement('div');axis.className='pp-climate-axis';for(const stamp of [start,end]){const span=document.createElement('span');span.textContent=localTime(stamp*1000);axis.append(span);}chart.append(axis);
 }
 async function loadHistory(){
  if(!active||!details.open)return;
  const seq=++historySequence,key=selected,period=days;
  chart.textContent='Verlauf wird geladen …';summary.textContent='';
  try{
   const data=await api('room-climate-history?sensor='+encodeURIComponent(key)+'&days='+period);
   if(active&&seq===historySequence)plot(data);
  }catch{if(active&&seq===historySequence)chart.textContent='Verlauf nicht verfügbar. Bitte HA-Recorder prüfen oder kürzeren Zeitraum wählen.';}
 }
 for(const button of el('pp-climate-period').querySelectorAll('button'))button.addEventListener('click',()=>{days=Number(button.dataset.days);updateSelection();loadHistory();});
 window.ppClimateRefresh=()=>{refreshLive();loadHistory();};
 el('pp-climate-refresh').addEventListener('click',window.ppClimateRefresh);
 details.addEventListener('toggle',()=>{if(details.open)loadHistory();else historySequence++;});
 document.addEventListener('visibilitychange',()=>{if(active&&!document.hidden)refreshLive();});
 window.ppClimateView=function(show){
  host.hidden=!show;active=show;
  if(timer!==null){clearInterval(timer);timer=null;}
  if(!show){liveSequence++;historySequence++;return;}
  updateSelection();refreshLive();loadHistory();timer=setInterval(refreshLive,15000);
 };
 updateSelection();
 window.ppClimateView(typeof workspace!=='undefined'&&workspace==='printers'&&ppFarmView==='overview');
})();
