const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

const context = {window:{}};
vm.runInNewContext(readFileSync(join(__dirname,'../assets/weather-plan.js'),'utf8'),context);
const {compare,times} = context.window.ICELAND_WEATHER_PLAN;
const now = Date.parse('2026-11-27T11:45:00Z');
const time = '2026-11-27T13:00:00.000Z';
const origin = {lat:64.1289,lng:-21.9082};
const hour = {time,cloudPct:50,windMs:9.9,gustMs:null,precipMm:0.1,symbol:'Partly cloudy'};
const station = {id:'city',...origin,analysisAt:'2026-11-27T06:00:00Z',hours:[hour]};
const rows = stations => compare({stations,origin,time,radiusKm:75,now});
const classify = changes => rows([{...station,hours:[{...hour,...changes}]}])[0].status;

test('sunny candidates respect cloud, wind and rain boundaries and missing observations',() => {
  assert.equal(classify({}),'candidate');
  assert.equal(classify({windMs:10}),'wind');
  assert.equal(classify({gustMs:15}),'wind');
  assert.equal(classify({precipMm:0.2}),'wet');
  assert.equal(classify({cloudPct:51}),'cloudy');
  assert.equal(classify({cloudPct:null}),'missing');
  assert.equal(classify({precipMm:null}),'missing');
  assert.equal(classify({symbol:'Light snow'}),'adverse');
});

test('compares stations at the same hour and separates stale and highland forecasts',() => {
  const clearer = {...station,id:'east',lng:-21.5,hours:[{...hour,cloudPct:20}]};
  const result = rows([station,clearer,{...station,lng:-15},
    {...station,id:'old',analysisAt:'2026-11-26T18:00:00Z'},
    {...station,id:'high',regionId:'highlands'},
    {...station,id:'later',hours:[{...hour,time:'2026-11-27T14:00:00Z'}]}]);
  assert.deepEqual(Array.from(result,r => [r.station.id,r.status]),[
    ['east','candidate'],['city','candidate'],['old','stale'],['high','reference'],['later','missing']
  ]);
  assert.equal(result[0].bearing,'E');
  assert.equal(result[1].bearing,'HERE');
});

test('uses daylight at the destination and limits selectable times to the next 48 hours',() => {
  const night = '2026-11-27T23:00:00.000Z';
  const result = compare({stations:[{...station,hours:[{...hour,time:night}]}],origin,
    time:night,radiusKm:75,now});
  assert.equal(result[0].status,'dark');
  const end = new Date(now + 48 * 3600000).toISOString();
  const series = [{hours:[end,night,time,time,new Date(now-1).toISOString(),
    new Date(Date.parse(end)+1).toISOString()].map(time => ({time}))}];
  assert.deepEqual(Array.from(times(series,now)),[time,night,end]);
});
