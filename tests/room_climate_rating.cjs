'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context=vm.createContext({document:{getElementById:()=>null}});
vm.runInContext(fs.readFileSync('print_pulse_druckplaner/web/room-climate-ui.js','utf8'),context);
const rate=context.ppClimateRating;
for(const [key,value,unit,level] of [
 ['aqi',13,null,'good'],['aqi',51,'AQI','warning'],['aqi',101,'AQI','bad'],
 ['co2',422,'ppm','good'],['co2',1001,'ppm','warning'],['co2',2001,'ppm','bad'],
 ['temper',18.7,'°C','good'],['temper',16,'°C','warning'],['temper',31,'°C','bad'],
 ['humidity',36.2,'%','warning'],['humidity',50,'%','good'],['humidity',75,'%','bad'],
 ['pm2_5',9,'µg/m³','good'],['pm2_5',12,'µg/m³','warning'],['pm2_5',16,'µg/m³','bad'],
 ['pm10',12,'μg/m³','good'],['pm10',25,'µg/m³','warning'],['pm10',46,'µg/m³','bad'],
 ['etvoc',0.1,'mg/m³','good'],['etvoc',0.3,'mg/m³','warning'],['etvoc',0.95,'mg/m³','bad'],
 ['ch2o',0.011,'mg/m³','good'],['ch2o',0.05,'mg/m³','warning'],['ch2o',0.1,'mg/m³','bad'],
 ['co2',null,'ppm','unknown'],['co2',1,'mg/m³','unknown'],['humidity',101,'%','unknown'],['pm10',-1,'µg/m³','unknown']
])assert.equal(rate(key,value,unit).level,level,key+' '+value+' '+unit);
assert.match(rate('humidity',36.2,'%').label,/Zu trocken/);
console.log('Room climate rating: all checks passed');
