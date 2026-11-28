/* The comparison panel reads saved forecasts on open and downloads only on request. */
(() => {
  'use strict';
  const maxCacheAge = 2 * 60 * 60 * 1000;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[char]);
  const conditions = {
    'clear sky':'晴', 'clear':'晴', 'sunny':'晴', 'mostly sunny':'大部晴朗', 'mostly clear':'大部晴朗',
    'fair':'晴间少云', 'light cloud':'少云', 'partly cloudy':'局部多云',
    'cloudy':'多云', 'overcast':'阴', 'mist':'薄雾', 'fog':'雾', 'freezing fog':'冻雾',
    'drizzle':'毛毛雨', 'light rain':'小雨', 'rain':'雨', 'heavy rain':'大雨', 'rain showers':'阵雨',
    'light rain showers':'小阵雨', 'heavy rain showers':'强阵雨', 'sleet':'雨夹雪', 'light sleet':'小雨夹雪',
    'heavy sleet':'强雨夹雪', 'sleet showers':'阵性雨夹雪', 'snow':'雪', 'light snow':'小雪',
    'heavy snow':'大雪', 'snow showers':'阵雪', 'light snow showers':'小阵雪', 'heavy snow showers':'强阵雪',
    'thunderstorm':'雷暴', 'thunderstorms':'雷暴', 'freezing rain':'冻雨', 'hail':'冰雹'
  };

  function attach(host, {lang = 'zh', center, onLocate, onClose} = {}) {
    const data = window.ICELAND_WEATHER_DATA, plan = window.ICELAND_WEATHER_PLAN;
    const english = lang === 'en', t = (zh, en) => english ? en : zh;
    const local = value => typeof value === 'string' ? value : value?.[english ? 'en' : 'zh'] || value?.en || value?.zh || '';
    const clock = new Intl.DateTimeFormat(english ? 'en-GB' : 'zh-CN', {
      timeZone:'UTC', year:'numeric', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
    });
    const number = new Intl.NumberFormat(english ? 'en-GB' : 'zh-CN', {maximumFractionDigits:1});
    const date = value => Number.isFinite(Date.parse(value)) ? clock.format(new Date(value)) : t('未知','Unknown');
    const timestamp = value => Number.isFinite(Date.parse(value))
      ? '<time datetime="' + escape(value) + '">' + escape(date(value)) + '</time>' : escape(t('未知','Unknown'));
    const regionNames = new Map((window.ICELAND_ATLAS?.regions || []).map(region => [region.id, local(region.name)]));
    const stations = data.stations;
    const defaultOrigin = stations.find(station => /^reykjav[ií]k$/i.test(local(station.name))) || stations[0];
    const hasCenter = Number.isFinite(center?.lat) && Number.isFinite(center?.lng);
    const controller = new AbortController();
    let bundle = data.readCache(), busy = false, failed = false, selectedTime = '', available = [], manualTime = false;
    let rows = [], expiryTimer;
    const directions = {
      HERE:t('当地','Local'), N:t('北','N'), NE:t('东北','NE'), E:t('东','E'), SE:t('东南','SE'),
      S:t('南','S'), SW:t('西南','SW'), W:t('西','W'), NW:t('西北','NW')
    };
    const reasons = {
      stale:t('模型起报时间已过期或待核','Old or unverified model run'),
      missing:t('该时段预报不完整','Incomplete forecast for this time'),
      dark:t('该时段太阳在地平线下','Sun below the horizon'),
      wind:t('风速或阵风偏强','Strong wind or gusts'), wet:t('有明显降水','Precipitation forecast'),
      cloudy:t('云量偏多','Too much cloud'), adverse:t('预报有不利天气','Adverse weather forecast'),
      expired:t('已过期的保存预报','Expired saved forecast')
    };
    const opts = (value, text) => '<option value="' + escape(value) + '">' + escape(text) + '</option>';
    const external = (url, title) => '<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">' + escape(title) + ' ↗</a>';
    const label = station => local(station.name) || String(station.id);

    host.innerHTML = `<section class="wx-panel" aria-labelledby="wx-title">
      <header class="wx-head"><h2 id="wx-title" tabindex="-1">${t('天气选方向','Compare the weather')}</h2>
      ${onClose ? '<button type="button" class="wx-close" data-wx-close>' + t('返回地图','Back to map') + '</button>' : ''}</header>
      <p class="wx-intro">${t('比较出发地附近各站的同一时段预报，寻找白天风小、少雨、云较少的方向。','Compare nearby stations at the same hour to find daylight with lighter wind, little rain and less cloud.')}</p>
      <div class="wx-controls"><label data-wx-origin-field>${t('出发地','Starting point')}<select data-wx-origin>
      ${hasCenter ? opts('@center', t('参考地点','Reference place') + ' · ' + (local(center.name) || center.lat.toFixed(3) + ', ' + center.lng.toFixed(3))) : ''}
      ${stations.map(station => opts(station.id, label(station))).join('')}</select></label>
      <label data-wx-radius-field>${t('直线半径','Straight-line radius')}<select data-wx-radius>
      ${[75,150,250].map(km => opts(km, km + ' km')).join('')}</select></label>
      <label class="wx-time">${t('预报时刻 · 冰岛时间（UTC）','Forecast time · Iceland (UTC)')}<select data-wx-time disabled></select></label></div>
      <button class="wx-refresh" type="button" data-wx-refresh></button>
      <p class="wx-status" data-wx-status-message role="status" aria-live="polite"></p>
      <section class="wx-check"><h3>${t('出发前核对','Before setting out')}</h3>
      <p>${t('请按实际道路核对车程，并查看气象局当前预警。','Check driving times for the actual route and read current Met Office warnings.')}</p>
      <nav aria-label="${t('官方预警与路况','Official warnings and roads')}">
      ${external('https://en.vedur.is/alerts', t('气象局预警','Weather warnings'))}
      ${external('https://umferdin.is/en', t('道路通行情况','Road conditions'))}</nav></section>
      <div class="wx-results" data-wx-results></div>
      <footer class="wx-sources">
      <small>${external(data.sourceUrl, 'Veðurstofa Íslands · ' + t('气象局预报','Icelandic Met Office forecasts'))}
      · ${external(data.termsUrl, t('使用条款','Terms of use'))}</small></footer></section>`;
    const get = selector => host.querySelector(selector);
    const origin = get('[data-wx-origin]'), radius = get('[data-wx-radius]'), when = get('[data-wx-time]');
    const refresh = get('[data-wx-refresh]'), message = get('[data-wx-status-message]'), results = get('[data-wx-results]');
    origin.value = hasCenter ? '@center' : String(defaultOrigin?.id ?? '');
    radius.value = '150';

    function condition(hour) {
      const symbol = typeof hour?.symbol === 'string' ? hour.symbol.trim() : '';
      return symbol && !english ? conditions[symbol.toLowerCase()] || symbol : symbol;
    }
    function precipitationTitle(hour) {
      const minutes = hour?.precipMinutes;
      if (Number.isFinite(minutes) && minutes > 0) {
        const period = minutes % 60 === 0 ? (minutes / 60) + t('小时',' h') : minutes + t('分钟',' min');
        return t('前' + period + '降水','Precipitation · prior ' + period);
      }
      return t('降水','Precipitation');
    }
    const metric = (title, value, unit) => '<div><dt>' + escape(title) + '</dt><dd>' +
      (Number.isFinite(value) ? escape(number.format(value) + unit) : escape(t('未提供','No data'))) + '</dd></div>';
    const locate = station => onLocate ? '<button class="wx-locate" type="button" data-wx-locate="' + escape(station.id) +
      '" aria-label="' + escape(t('在地图定位','Locate on map') + ' · ' + label(station)) + '">' + t('定位','Locate') + '</button>' : '';
    function observation(row, expired) {
      const {station, hour, status, bearing, distanceKm} = row;
      const highland = station.regionId === 'highlands';
      const pass = station.routeReference === true;
      const reason = expired ? 'expired' : (highland || pass) && status === 'candidate' ? 'reference' : status;
      const place = [directions[bearing], Number.isFinite(distanceKm) && Math.round(distanceKm) + ' km', regionNames.get(station.regionId)].filter(Boolean);
      return `<li class="wx-observation" data-wx-row="${escape(station.id)}" data-wx-status="${escape(reason)}">
        <div class="wx-place"><div><small>${escape(place.join(' · '))}</small><h4>${escape(label(station))}</h4></div>
        ${locate(station)}</div>
        <p class="wx-condition">${escape(condition(hour) || t('天气现象未提供','Weather description unavailable'))}</p>
        <dl class="wx-metrics">${metric(t('云量','Cloud cover'), hour?.cloudPct, '%')}
          ${metric(precipitationTitle(hour), hour?.precipMm, ' mm')}
          ${metric(t('风速','Wind'), hour?.windMs, ' m/s')}
          ${metric(t('阵风','Gusts'), hour?.gustMs, ' m/s')}</dl>
        ${['candidate','reference'].includes(reason) ? '' : '<p class="wx-reason">' + escape(reasons[reason] || reasons.missing) + '</p>'}
        ${highland ? '<p class="wx-highland">' + t('高地气象参考站。高地道路会季节性关闭，请单独核对沿途道路的开放情况。','Highland weather reference only. Highland roads close seasonally. Check access along the entire route.') + '</p>' : ''}
        ${pass ? '<p class="wx-highland">' + t('山口气象参考站，用于查看经过该山口时的天气。','Mountain-pass weather reference for travel through the pass.') + '</p>' : ''}
        <small class="wx-analysis">${t('模型起报','Model run')} · ${timestamp(station.analysisAt)} UTC</small></li>`;
    }

    function render() {
      const now = Date.now();
      const downloaded = bundle?.downloadedAt || bundle?.fetchedAt;
      const age = now - Date.parse(downloaded);
      const expired = !!bundle && (!Number.isFinite(age) || age > maxCacheAge || age < -60000);
      refresh.disabled = busy;
      refresh.textContent = busy ? t('正在查询…','Checking…') : bundle ? t('刷新预报','Refresh forecast') : t('查询预报','Get forecast');
      let note = '';
      if (busy) note = t('正在向冰岛气象局查询。','Requesting forecasts from the Icelandic Met Office.');
      else if (failed || bundle?.status === 'fallback') note = t('本次更新失败。','The update failed.');
      if (bundle) {
        const state = expired ? t('保存的预报已过期，仅供回看。','The saved forecast has expired and is shown for reference.') :
          bundle.status === 'live' && !busy && !failed ? t('已从冰岛气象局取得预报。','Forecast received from the Icelandic Met Office.') :
          t('正在使用已保存的预报。','Showing a saved forecast.');
        note += ' ' + state + ' ' + t('下载于','Downloaded') + ' ' + timestamp(downloaded) + ' UTC.';
        if (bundle.stations.length < stations.length) {
          note += ' ' + t('返回预报的站数','Stations reporting') + ' ' + bundle.stations.length + '/' + stations.length + '.';
        }
      } else if (!busy) note += failed ? t(' 暂无保存的数据。联网后可重试。',' No saved forecast is available. Reconnect and try again.') :
        t('点击查询时连接冰岛气象局。','Select Get forecast to connect to the Icelandic Met Office.');
      const tone = failed || bundle?.status === 'fallback' || expired ? 'warning' : 'normal';
      if (message.innerHTML !== note.trim()) message.innerHTML = note.trim();
      message.dataset.tone = tone;
      let state = bundle?.status || 'idle';
      if (failed) state = bundle ? 'fallback' : 'error';
      if (expired) state = 'expired';
      if (busy) state = 'loading';
      message.dataset.wxState = state;
      const series = bundle?.stations || [];
      available = series.length ? plan.times(series, now) : [];
      if (!available.length && expired) {
        const last = series.flatMap(station => station.hours || []).map(hour => hour.time)
          .filter(time => Number.isFinite(Date.parse(time))).sort().at(-1);
        if (last) available = [last];
      }
      if (!available.includes(selectedTime)) manualTime = false;
      if (!manualTime) selectedTime = available[0] || '';
      const options = available.length ? available.map(time => opts(time, date(time))).join('') :
        opts('', bundle ? t('没有可选时刻','No times available') : t('查询后可选时刻','Available after loading'));
      if (when.innerHTML !== options) when.innerHTML = options;
      when.disabled = !available.length;
      when.value = selectedTime;
      const departure = origin.value === '@center' ? center : stations.find(station => String(station.id) === origin.value);
      rows = series.length && selectedTime && departure ? plan.compare({
        stations:series, origin:departure, time:selectedTime, radiusKm:Number(radius.value), now
      }) : [];
      clearTimeout(expiryTimer);
      if (!bundle) { results.replaceChildren(); return; }
      // A panel left open should lose its recommendations when its data age out.
      const boundaries = [Date.parse(downloaded) + maxCacheAge + 1, Date.parse(selectedTime) + 1,
        ...series.map(station => Date.parse(station.analysisAt) + plan.limits.maxModelHours * 3600000 + 1)]
        .filter(boundary => Number.isFinite(boundary) && boundary > now);
      if (boundaries.length) expiryTimer = setTimeout(render, Math.min(...boundaries) - now);
      const candidates = expired ? [] : rows.filter(row => row.status === 'candidate' && row.station.regionId !== 'highlands' && !row.station.routeReference);
      const others = rows.filter(row => !candidates.includes(row));
      let summary;
      if (expired) summary = t('当前不提供方向建议。刷新后可重新比较。','Refresh the forecast to compare directions again.');
      else if (!selectedTime) summary = t('气象局数据中没有未来 48 小时的可用时刻。','There are no available forecast times in the next 48 hours.');
      else if (!rows.length) summary = t('所选半径内没有返回预报的站点。可以切换出发地或半径。','No station in this radius returned a forecast. Change the starting point or radius.');
      else if (rows.every(row => row.status === 'stale')) summary = t('这些站的模型起报时间已过期或待核。请刷新，或稍后再查。','The stations have old or unverified model runs. Refresh or check again later.');
      else if (rows.every(row => row.station.regionId === 'highlands')) summary = t('这个范围内只有高地气象参考站。','This radius contains only highland weather reference stations.');
      else if (rows.every(row => row.station.regionId === 'highlands' || row.station.routeReference)) summary = t('这个范围仅有山口或高地气象参考站。','This radius contains only mountain-pass or highland weather reference stations.');
      else if (!candidates.length) summary = rows.every(row => row.status === 'dark')
        ? t('这些站此刻都处于夜间。请另选白天时刻。','All stations are in darkness at this hour. Choose a daylight time.')
        : t('这个时刻没有符合条件的白天站点。查看各站原因，或换个时刻。','No daylight stations meet the criteria at this time. Check the reasons below or choose another time.');
      else summary = t('符合白天、风、雨和云量条件的站点','Stations meeting the daylight, wind, rain and cloud criteria') + ' · ' + candidates.length;
      const list = entries => '<ul class="wx-list">' + entries.map(row => observation(row, expired)).join('') + '</ul>';
      const expanded = get('.wx-other')?.open;
      const otherList = !others.length ? '' : !candidates.length ? list(others) :
        '<details class="wx-other"' + (expanded ? ' open' : '') + '><summary>' +
        escape(t('查看其他站点','Other stations') + ' · ' + others.length) + '</summary>' + list(others) + '</details>';
      results.innerHTML = `<h3>${t('方向比较','Direction comparison')}</h3><p class="wx-summary">${escape(summary)}</p>
        ${candidates.length ? list(candidates) : ''}${otherList}
        <details class="wx-method"><summary>${t('如何比较','How places are compared')}</summary>
        <p>${t('地图先筛选白天的近邻站点，再按预报云量从少到多排列；云量相同时，较近的在前。','The atlas ranks daylight candidates by forecast cloud cover, then by distance when cloud cover is equal.')}</p>
        <p>${t('云量','Cloud cover')} ≤ ${plan.limits.cloudPct}% · ${t('风速','Wind')} &lt; ${plan.limits.windMs} m/s ·
        ${t('已提供的阵风','Gusts when reported')} &lt; ${plan.limits.gustMs} m/s ·
        ${t('预报累计降水（官方 R 值）','Accumulated precipitation (R)')} ≤ ${plan.limits.precipMm} mm.</p></details>`;
    }

    async function load() {
      if (busy) return;
      busy = true; failed = false; render();
      try {
        const updated = await data.fetchForecast({force:true, signal:controller.signal});
        if (!controller.signal.aborted) bundle = updated;
      } catch {
        if (!controller.signal.aborted) failed = true;
      } finally {
        busy = false;
        if (!controller.signal.aborted) render();
      }
    }
    const eventOptions = {signal:controller.signal};
    refresh.addEventListener('click', load, eventOptions);
    origin.addEventListener('change', render, eventOptions);
    radius.addEventListener('change', render, eventOptions);
    when.addEventListener('change', () => {selectedTime = when.value; manualTime = true; render();}, eventOptions);
    host.addEventListener('click', event => {
      const target = event.target.closest('[data-wx-locate]');
      const station = target && stations.find(item => String(item.id) === target.dataset.wxLocate);
      if (station) onLocate?.(station);
    }, eventOptions);
    get('[data-wx-close]')?.addEventListener('click', onClose, eventOptions);
    document.addEventListener('visibilitychange', () => {if (!document.hidden) render();}, eventOptions);
    render();
    return {destroy() {clearTimeout(expiryTimer); controller.abort(); host.replaceChildren();}};
  }
  window.ICELAND_WEATHER_PANEL = {attach};
})();
