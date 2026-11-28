/* Reykjavík walk views, used by both the site and the single-file edition. */
(() => {
  'use strict';
  const walks = window.ICELAND_CITYWALK;
  const byStop = new Map(walks.stops.map(stop => [stop.id, stop]));
  const bySource = new Map(walks.sources.map(source => [source.id, source]));
  const transientVisits = new Map();
  const keyFor = (route, id) => `pocket-iceland-walk-v1:${route}:${id}`;

  function visited(route, id) {
    const key = keyFor(route, id);
    if (transientVisits.has(key)) return transientVisits.get(key);
    try { return localStorage.getItem(key) === '1'; }
    catch { return false; }
  }

  function toggle(routeId, id) {
    const route = walks.routes.find(item => item.id === routeId);
    if (!route?.stopIds.some(stop => (byStop.get(stop)?.placeId || stop) === id)) return false;
    const key = keyFor(routeId, id);
    const next = !visited(routeId, id);
    try {
      if (next) localStorage.setItem(key, '1');
      else localStorage.removeItem(key);
      transientVisits.delete(key);
      return true;
    } catch {
      transientVisits.set(key, next);
      return false;
    }
  }

  function walkingUrl(stop) {
    const destination = Number.isFinite(stop.lat) && Number.isFinite(stop.lng)
      ? `${stop.lat},${stop.lng}` : stop.address;
    const params = new URLSearchParams({api:'1', travelmode:'walking', destination});
    return 'https://www.google.com/maps/dir/?' + params;
  }

  function render({lang, params, escape, href, stopId, isSaved}) {
    const t = (zh, en) => lang === 'en' ? en : zh;
    const label = value => escape(value?.[lang] || value?.en || value?.zh || '');
    const minutes = range => range.join('–') + t(' 分钟',' min');
    const link = (url, text) => `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(text)} ↗</a>`;
    const routeLink = (route, options = {}) => escape(href('walks', {route:route.id, ...options}));
    const kinds = {
      independent:t('旅行作者','Travel writer'), official:t('城市与旅游局','City / tourism board'),
      operator:t('场馆与经营者','Venue / operator'), reference:t('定位参考','Map reference')
    };
    function sources(ids) {
      const items = ids.map(id => bySource.get(id)).filter(Boolean);
      return `<section class="ex-walk-sources"><h3>${t('路线依据','Route sources')}</h3>
        <p>${t('选点参考旅行作者的步行经验，地点以城市、场馆和经营者资料核对。以下顺序和时间是本攻略的规划估算。','Travel writers informed the choice of stops. City, venue and operator pages supplied the place details. The order and time budgets are our planning estimates.')}
        <small>${t('核对日期','Checked')} · <time datetime="${escape(walks.checked)}">${escape(walks.checked)}</time></small></p>
        <ul class="ex-sources">${items.map(s => `<li>${link(s.url, s.title)} <small>${escape(kinds[s.kind] || '')}</small></li>`).join('')}</ul></section>`;
    }
    const route = walks.routes.find(item => item.id === params.get('route'));
    if (!route) {
      const invalid = params.has('route');
      const budget = [90,180,300].find(value=>String(value)===params.get('minutes'));
      const matches = walks.routes.filter(r=>!budget || r.walkMinutes[0]+r.visitMinutes[0]<=budget);
      const budgetLink=(value,title)=>`<a href="${escape(href('walks',value?{minutes:value}:{}))}"${value===budget?' aria-current="true"':''}>${title}</a>`;
      return `<header class="ex-page-head"><div><h2 id="explore-title">${t('雷克雅未克城市漫步','Reykjavík city walks')}</h2>
        <p>${invalid ? t('这条路线已不在目录中，请从下列路线选择。','This route is unavailable. Choose one of the walks below.') :
        t('从海湾、博物馆或湖岸选一条。每条路线分别估算走路和停留时间。','Choose the waterfront, museums or a short morning by the pond. Walking and visiting times are listed separately.')}</p></div></header>
        <nav class="ex-actions" aria-label="${t('可用时间','Time available')}"><strong>${t('我有多久','Time available')}</strong>
          ${budgetLink(undefined,t('不限','Any'))}${budgetLink(90,t('90 分钟','90 min'))}${budgetLink(180,t('3 小时','3 hours'))}${budgetLink(300,t('5 小时','5 hours'))}</nav>
        <div class="ex-route-list">${matches.map(r => `<article class="ex-route" data-walk-route="${escape(r.id)}">
          <h3><a href="${routeLink(r)}">${label(r.name)}</a></h3><p>${label(r.summary)}</p>
          <p>${r.stopIds.length} ${t('站','stops')} · ${t('步行','Walk')} ${minutes(r.walkMinutes)} · ${t('停留','Visit')} ${minutes(r.visitMinutes)}</p>
          ${budget ? `<p>${r.walkMinutes[1]+r.visitMinutes[1]<=budget?t('按估计可走完，往返另计。','The full estimate fits, excluding transfers.'):t('按较短停留可走完，请参考路线中的删减建议。','Fits with shorter visits. See the suggested shortcuts.')}</p>` : ''}
          <div class="ex-actions"><a href="${routeLink(r)}">${t('打开路线','Open walk')}</a><a href="${routeLink(r,{view:'map'})}">${t('看地图','View map')}</a></div>
        </article>`).join('')}</div>`;
    }

    const stops = route.stopIds.map(id => byStop.get(id));
    const mapView = params.get('view') === 'map';
    const done = stops.filter(s => visited(route.id, stopId(s))).length;
    const nextStop = stops.find(s => !visited(route.id, stopId(s)));
    const categories = {architecture:t('建筑','Architecture'), museum:t('博物馆','Museum'), food:t('餐饮','Food'), public:t('公共空间','Public space')};
    const notes = [
      [t('怎么到起点','Getting to the start'), route.start],
      [t('结束后返程','Getting back'), route.finish],
      [t('如何缩短','Shorten the walk'), route.shorten],
      [t('出门前核对','Check before leaving'), route.check]
    ];
    return `<a class="ex-back" href="${escape(href('walks', {}))}">${t('← 所有城市漫步','← All city walks')}</a>
      <header class="ex-page-head"><div><h2 id="explore-title">${label(route.name)}</h2><p>${label(route.summary)}</p></div></header>
      <nav class="ex-actions" aria-label="${t('路线视图','Walk view')}">
        <a href="${routeLink(route)}" ${mapView ? '' : 'aria-current="page"'}>${t('路线站点','Stops')}</a>
        <a href="${routeLink(route,{view:'map'})}" ${mapView ? 'aria-current="page"' : ''}>${t('在地图上看','View on map')}</a>
        ${nextStop ? link(walkingUrl(nextStop), done ? t('步行导航到下一站','Walk to next stop') : t('步行导航到起点','Walk to the start')) : ''}
      </nav>
      ${mapView ? '<div data-ex-walk-map></div>' : ''}
      <section class="ex-route"><h3>${t('预留时间','Allow time')}</h3>
        <p><strong>${t('站间步行','Walking between stops')} · ${minutes(route.walkMinutes)}</strong>
          <br><strong>${t('参观及用餐停留','Visiting and eating')} · ${minutes(route.visitMinutes)}</strong></p>
        <p>${t('请另留往返起终点、排队和风雪中慢行的时间。','Allow extra time for reaching the start, returning from the finish, queues and slippery paths.')}</p>
        <details><summary>${t('起终点、缩短路线与出发前核对','Start, finish, shortcuts and pre-visit checks')}</summary>
        <dl>${notes.map(([title, text]) => `<dt><strong>${title}</strong></dt><dd>${label(text)}</dd>`).join('')}</dl></details></section>
      <h3>${t('沿途站点','Stops along the walk')}</h3>
      <p data-walk-progress>${t('本机已到访','Visited on this device')} · ${done} / ${stops.length}</p>
      ${nextStop ? `<a href="${routeLink(route,{place:stopId(nextStop)})}">${t('下一站','Next stop')} · ${label(nextStop.name)} →</a>` : `<p>${t('这条路线的所有站点都已到访。','You have visited every stop on this walk.')}</p>`}
      <ol class="ex-walk-stops">${stops.map(stop => {
        const id = stopId(stop), on = visited(route.id, id), saved = isSaved(id);
        const name = label(stop.name);
        return `<li data-walk-stop="${escape(id)}"><h4><a href="${routeLink(route,{place:id})}">${name}</a></h4>
          <small>${categories[stop.category]} · ${minutes(stop.minutes)}${saved ? t(' · 已加入想去',' · On your wishlist') : ''}</small>
          <p>${label(stop.summary)}</p>
          <div class="ex-actions"><button type="button" data-walk-visit data-route="${escape(route.id)}" data-stop="${escape(id)}"
            aria-pressed="${on}" aria-label="${on ? t('取消到访标记','Undo visited mark') : t('标记到访','Mark visited')} · ${name}">${on ? t('已到访','Visited') : t('标记到访','Mark visited')}</button>
            ${link(walkingUrl(stop), t('步行到这里','Walk here'))}</div></li>`;
      }).join('')}</ol>
      ${sources(route.sourceIds)}`;
  }

  window.ICELAND_WALKS_UI = {render, toggle};
})();
