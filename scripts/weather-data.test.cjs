const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

const script = readFileSync(join(__dirname,'../assets/weather-data.js'),'utf8');
const analysisTime = '2026-11-27 06:00:00';
const validTime = '2026-11-27 12:00:00';

// The adapter accepts a DOM Document. Browser regressions exercise the native
// DOMParser with XML strings; these fixtures isolate data and cache semantics.
function forecastRow(fields) {
  return {querySelector(key) {
    return key in fields ? {textContent:fields[key]} : null;
  }};
}
function station(id, rows, valid = '1', atime = analysisTime) {
  return {
    localName:'station',
    getAttribute:key => ({id,valid})[key],
    querySelector:key => key === 'atime' ? {textContent:atime} : null,
    querySelectorAll:key => key === 'forecast' ? rows.map(forecastRow) : []
  };
}
function documentFor(stations) {
  return {documentElement:{localName:'forecasts',children:stations,querySelector:() => null}};
}

function browser({storage = new Map(), response, networkError} = {}) {
  const doc = response || documentFor([station('1',[{ftime:validTime,N:'0',R:'0',F:'3'}])]);
  let calls = 0;
  let now = Date.parse('2026-11-27T10:00:00Z');
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const context = vm.createContext({
    Date:Clock,AbortController,DOMException,setTimeout,clearTimeout,
    DOMParser:class {parseFromString(xml) { return xml === 'fixture' ? doc : {documentElement:null}; }},
    localStorage:{getItem:k => storage.get(k) || null,setItem:(k,v) => storage.set(k,v)},
    fetch:async (url,opts) => {
      calls++;
      assert.equal(new URL(url).origin,'https://xmlweather.vedur.is');
      assert.equal(opts.credentials,'omit');
      assert.equal(opts.cache,'no-store');
      if (networkError) throw networkError;
      return {ok:true,text:async () => 'fixture'};
    }
  });
  vm.runInContext(script,context);
  return {data:context.ICELAND_WEATHER_DATA,calls:() => calls,advance:ms => { now += ms; }};
}

test('parses forecast and model time as UTC, preserves zeros and skips missing stations', () => {
  const {data} = browser();
  const snapshot = data.parseForecast(documentFor([
    station('1',[
      {ftime:validTime,N:'0',R:'0,0',RMIN:'180',T:'-2,5',F:'4',W:'Clear sky'},
      {ftime:'2026-11-27 11:00:00',N:'105',R:'',FG:'7.2',F:'-999',T:'-999'},
      {ftime:'2026-02-30 11:00:00',N:'20'}
    ]),
    station('990',[{ftime:validTime,F:'1'}],'0'),
    station('99999',[{ftime:validTime,F:'1'}]),
    station('5544',[{ftime:validTime,F:'1'}],'1','')
  ]));
  assert.equal(snapshot.stations.length,1);
  const s = snapshot.stations[0];
  assert.equal(s.name,'Reykjavík');
  assert.equal(s.lat,64.128883);
  assert.equal(s.analysisAt,'2026-11-27T06:00:00.000Z');
  assert.equal(s.issuedAt,null);
  assert.equal(s.hours.length,2);
  assert.equal(s.hours[0].gustMs,7.2);
  for (const key of ['windMs','cloudPct','precipMm','precipMinutes','tempC','symbol']) assert.equal(s.hours[0][key],null);
  assert.deepEqual({...s.hours[1]},{
    time:'2026-11-27T12:00:00.000Z',cloudPct:0,precipMm:0,precipMinutes:180,tempC:-2.5,
    windMs:4,gustMs:null,symbol:'Clear sky'
  });
});

test('rejects observation data, empty results and unusable rows', () => {
  const {data} = browser();
  assert.throws(() => data.parseForecast({documentElement:{localName:'observations'}}));
  assert.throws(() => data.parseForecast(documentFor([station('1',[{ftime:validTime,R:''}])])));
});

test('caches only after a successful fetch and retains original dates when offline', async () => {
  const storage = new Map();
  const online = browser({storage});
  assert.equal(online.data.readCache(),null);
  assert.equal(online.calls(),0);
  const live = await online.data.fetchForecast();
  assert.equal(live.status,'live');
  assert.equal(live.downloadedAt,live.fetchedAt);
  assert.equal((await online.data.fetchForecast()).status,'cached');
  assert.equal(online.calls(),1);
  const offline = browser({storage,networkError:new Error('offline')});
  assert.equal(offline.data.readCache().fetchedAt,live.fetchedAt);
  assert.equal(offline.calls(),0);
  offline.advance(3 * 3600000);
  const fallback = await offline.data.fetchForecast();
  assert.equal(fallback.status,'fallback');
  assert.equal(fallback.stations[0].analysisAt,live.stations[0].analysisAt);
  assert.equal(fallback.fetchedAt,live.fetchedAt);
  assert.equal(offline.calls(),1);
  await assert.rejects(() => offline.data.fetchForecast({force:true,signal:AbortSignal.abort()}),{name:'AbortError'});
  assert.equal(offline.calls(),1);
});

test('failed or broken responses do not become successful snapshots', async () => {
  const storage = new Map();
  const empty = browser({storage,response:documentFor([])});
  await assert.rejects(() => empty.data.fetchForecast(),/No usable/);
  assert.equal(empty.data.readCache(),null);
  assert.equal(storage.size,0);
  await assert.rejects(() => browser({networkError:new Error('offline')}).data.fetchForecast(),/offline/);
});
