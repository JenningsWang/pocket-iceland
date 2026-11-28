/* Veðurstofa Íslands station forecasts. Loading this script makes no requests. */
(() => {
  'use strict';
  // Station coordinates checked 2026-11-27 against https://api.vedur.is/weather/stations .
  // Station 571 is listed separately at https://en.vedur.is/weather/stations/?s=egflu .
  const stations = [
    ['1','Reykjavík','capital',64.128883,-21.908190],
    ['990','Keflavíkurflugvöllur','reykjanes',63.980240,-22.595261],
    ['1596','Þingvellir','south',64.280701,-21.087530],
    ['6300','Selfoss','south',63.935501,-20.970671],
    ['6315','Hella','south',63.825680,-20.365379],
    ['802','Vatnsskarðshólar','south',63.423599,-19.183029],
    ['6272','Kirkjubæjarklaustur – Stjórnarsandur','south',63.793049,-18.011950],
    ['6499','Skaftafell','south',64.014374,-16.972120],
    ['35315','Kvísker Vegagerðarstöð','south',63.959599,-16.424419],
    ['5544','Höfn í Hornafirði','south',64.269081,-15.213520],
    ['36519','Gullfoss','south',64.307671,-20.211901],
    ['31392','Hellisheiði','south',64.018784,-21.342381,true],
    ['31674','Hafnarfjall','west',64.475471,-21.960279],
    ['31948','Vatnaleið','west',64.909523,-22.864920,true],
    ['178','Stykkishólmur','west',65.074028,-22.733879],
    ['1938','Grundarfjörður','west',64.921303,-23.251270],
    ['1924','Ólafsvík','west',64.895683,-23.716240],
    ['2644','Ísafjörður Tungudalur','westfjords',66.060028,-23.184750],
    ['3471','Akureyri - Krossanesbraut','north',65.696121,-18.111320],
    ['571','Egilsstaðaflugvöllur','east',65.283000,-14.402500],
    ['6935','Hveravellir','highlands',64.866753,-19.562220]
  ].map(([id,name,regionId,lat,lng,routeReference=false]) => Object.freeze({id,name,regionId,lat,lng,routeReference}));
  Object.freeze(stations);
  const metadata = new Map(stations.map(station => [station.id,station]));
  const sourceUrl = 'https://en.vedur.is/weather/forecasts/areas/';
  const termsUrl = 'https://en.vedur.is/about-imo/the-web/conditions/';
  const endpoint = 'https://xmlweather.vedur.is/?op_w=xml&type=forec&lang=en&view=xml&ids=' +
    stations.map(station => station.id).join(';') + '&params=N;R;RMIN;F;FG;T;W';
  const cacheKey = 'pocket-iceland-imo-v1';
  const cacheDuration = 2 * 60 * 60 * 1000;
  let memory = null;

  function utc(text) {
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)) return null;
    const canonical = text.replace(' ','T') + '.000Z';
    const millis = Date.parse(canonical);
    return Number.isFinite(millis) && new Date(millis).toISOString() === canonical ? canonical : null;
  }

  function metric(value, min, max = Infinity) {
    const normalized = value.replace(',', '.');
    if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized)) return null;
    const number = Number(normalized);
    return Number.isFinite(number) && number >= min && number <= max ? number : null;
  }

  function parseForecast(input) {
    const doc = typeof input === 'string' ? new DOMParser().parseFromString(input,'application/xml') : input;
    const root = doc?.documentElement;
    if (root?.localName !== 'forecasts' || root.querySelector('parsererror, error')) throw new Error('Invalid IMO forecast XML');
    const byId = new Map();
    for (const station of root.children) {
      const id = station.getAttribute('id');
      if (station.localName !== 'station' || station.getAttribute('valid') !== '1' || !metadata.has(id)) continue;
      const text = (node, key) => node.querySelector(key)?.textContent.trim() || '';
      const analysisAt = utc(text(station,'atime'));
      if (!analysisAt) continue;
      const times = new Map();
      for (const row of station.querySelectorAll('forecast')) {
        const time = utc(text(row,'ftime'));
        if (!time) continue;
        const hour = {
          time, cloudPct:metric(text(row,'N'),0,100), precipMm:metric(text(row,'R'),0),
          // R is the accumulation over RMIN minutes ending at ftime.
          precipMinutes:metric(text(row,'RMIN'),1),
          windMs:metric(text(row,'F'),0), gustMs:metric(text(row,'FG'),0),
          tempC:metric(text(row,'T'),-100,70), symbol:text(row,'W') || null
        };
        if (hour.cloudPct !== null || hour.windMs !== null || hour.tempC !== null ||
            hour.precipMm !== null || hour.gustMs !== null || hour.symbol) times.set(time, hour);
      }
      if (times.size) byId.set(id,{
        ...metadata.get(id), analysisAt,
        // atime is the model analysis time. Station XML has no publication timestamp.
        issuedAt:null, hours:[...times.values()].sort((a,b) => a.time.localeCompare(b.time))
      });
    }
    if (!byId.size) throw new Error('No usable IMO station forecasts');
    return {stations:stations.map(s => byId.get(s.id)).filter(Boolean)};
  }

  function readCache() {
    try {
      const saved = JSON.parse(localStorage.getItem(cacheKey));
      const stamp = Date.parse(saved?.fetchedAt);
      if (Number.isFinite(stamp) && stamp <= Date.now() && typeof saved.xml === 'string' &&
          (!memory || stamp > Date.parse(memory.fetchedAt))) {
        memory = {...parseForecast(saved.xml),fetchedAt:saved.fetchedAt,downloadedAt:saved.fetchedAt};
      }
    } catch { /* Storage can be unavailable for a local file or contain interrupted data. */ }
    return memory ? {...memory,status:'cached'} : null;
  }

  async function fetchForecast({force = false, signal} = {}) {
    const previous = readCache();
    if (signal?.aborted) throw signal.reason || new DOMException('Aborted','AbortError');
    const age = previous && Date.now() - Date.parse(previous.fetchedAt);
    if (!force && previous && age >= 0 && age < cacheDuration) return previous;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort',abort,{once:true});
    const timeout = setTimeout(abort,15000);
    try {
      const response = await fetch(endpoint,{credentials:'omit',cache:'no-store',signal:controller.signal});
      if (!response.ok) throw new Error('IMO HTTP ' + response.status);
      const xml = await response.text();
      const payload = parseForecast(xml);
      const fetchedAt = new Date().toISOString();
      memory = {...payload,fetchedAt,downloadedAt:fetchedAt};
      try { localStorage.setItem(cacheKey,JSON.stringify({xml,fetchedAt})); } catch { /* Keep the in-memory copy. */ }
      return {...memory,status:'live'};
    } catch (error) {
      if (signal?.aborted) throw signal.reason || error;
      const latest = readCache();
      if (latest) return {...latest,status:'fallback'};
      throw error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort',abort);
    }
  }

  globalThis.ICELAND_WEATHER_DATA = Object.freeze({stations,sourceUrl,termsUrl,parseForecast,readCache,fetchForecast});
})();
