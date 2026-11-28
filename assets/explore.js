/* Four-season catalogue and discovery views. All public data ships with the guide. */
(() => {
  'use strict';
  const lang = window.ICELAND_LANG;


  const t = (zh, en) => lang === 'en' ? en : zh;
  const label = value => typeof value === 'string' ? value : value?.[lang] || value?.en || value?.zh || '';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  function safeUrl(value) {
    try {const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : '';} catch {return '';}
  }
  function link(url, text) {
    const href = safeUrl(url);
    return href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>` : '';
  }
  const dialog = document.querySelector('#explore-dialog');
  const body = document.querySelector('#explore-body');
  const msg = document.querySelector('#explore-feedback');
  const atlas = window.ICELAND_ATLAS, walks = window.ICELAND_CITYWALK;
  const seasons = ['spring','summer','autumn','winter'];
  const labels = {
    waterfall:t('瀑布','Waterfalls'), coast:t('海岸与岛屿','Coast & islands'), geothermal:t('温泉与地热','Hot springs & geothermal'),
    hike:t('徒步','Walking & hiking'), glacier:t('冰川','Glaciers'), culture:t('历史与文化','History & culture'),
    nature:t('自然景观','Nature'), activity:t('体验活动','Activities'), services:t('城镇与交通','Towns & transport'),
    architecture:t('建筑','Architecture'), museum:t('博物馆','Museums'), food:t('餐饮','Food & drink'), public:t('街区与公共空间','Streets & public spaces'),
    sight:t('景点','Sights'), experience:t('体验','Experiences'), town:t('城镇','Towns'), airport:t('机场','Airports')
  };
  const sourceKinds = {official:t('官方资料','Official'), operator:t('场馆／运营方','Venue / operator'), independent:t('作者攻略','Independent guide'),reference:t('参考资料','Reference')};
  const sourceFilters = {official:t('有官方资料','Official source'),operator:t('有运营方资料','Venue / operator'),community:t('有旅行者笔记','Traveller notes'),draft:t('我的待核投稿','My pending places')};
  const regionName = id => label(atlas.regions.find(r => r.id === id)?.name) || id;
  const seasonName = id => label(atlas.seasonLabels[id]) || id;
  const shortSeason = id => ({spring:t('春','Spring'),summer:t('夏','Summer'),autumn:t('秋','Autumn'),winter:t('冬','Winter')})[id];
  const statusName = id => label(atlas.statusLabels[id]) || id;
  const hasCoords = p => Number.isFinite(p.lat) && Number.isFinite(p.lng);
  const stopId = stop => stop.placeId || stop.id;
  const normalized = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/þ/g,'th').replace(/ð/g,'d').replace(/æ/g,'ae');
  const unknown = () => Object.fromEntries(seasons.map(s => [s, {status:'unknown'}]));
  function href(mode, values = {}) {
    const params = new URLSearchParams(values);
    for (const [k,v] of [...params]) if (!v) params.delete(k);
    const query = params.toString();
    return '#' + mode + (query ? '?' + query : '');
  }
  let mode = 'atlas', params = new URLSearchParams(), map, feedbackTimer;
  let lastMapHash='#map', lastQueryHash='';
  let publicPoints, points = [], index = new Map();
  const langContextKey='pocket-iceland-language-context';
  const stateKey = 'pocket-iceland-saved-v1';
  let memorySaved = new Set();
  let savedInMemory = false;
  function readSaved() {
    if (savedInMemory) return memorySaved;
    try {const value = JSON.parse(localStorage.getItem(stateKey) || '[]'); if (Array.isArray(value)) memorySaved = new Set(value.filter(x => typeof x === 'string'));} catch {}
    return memorySaved;
  }
  function toggleSave(id) {
    const ids = readSaved();
    if (ids.has(id)) ids.delete(id); else ids.add(id);
    try {localStorage.setItem(stateKey,JSON.stringify([...ids]));savedInMemory=false;return true;} catch {savedInMemory=true;return false;}
  }
  function notify(text) {
    clearTimeout(feedbackTimer);
    msg.textContent = text || '';
    if (text) feedbackTimer = setTimeout(() => {msg.textContent='';}, 4200);
  }
  function preparePoints() {
    readSaved();
    if (!publicPoints) {
      const merged = new Map(atlas.points.map(p => [p.id, {...p, category:p.category || p.kind}]));
      const refs = new Map(walks.sources.map(s => [s.id,s]));
      for (const stop of walks.stops) {
        const id = stopId(stop), old = merged.get(id);
        const sources = (stop.sourceIds || []).map(k => refs.get(k)).filter(Boolean).map(s => ({...s,checked:walks.checked}));
        const access = {...(old?.seasons || unknown())};
        const evidence = refs.get(stop.yearRoundSourceId);
        if (evidence) for (const s of seasons) {
          if (access[s]?.status !== 'unknown') continue;
          access[s] = {status:'usual',note:stop.check,url:evidence.url,checked:walks.checked};
        }
        merged.set(id, {...old,id,cityStop:stop,localName:stop.localName,name:stop.name,summary:stop.summary,
          regionId:'capital',category:stop.category,lat:stop.lat ?? old?.lat,lng:stop.lng ?? old?.lng,
          seasons:access, sources:[...(old?.sources || []),...sources],discoveries:old?.discoveries || []});
      }
      publicPoints = [...merged.values()];
    }
    const drafts = window.ICELAND_CONTRIBUTIONS.list().map(d => ({
      ...d,draft:true,proposed:d.seasons,seasons:unknown(),sources:d.url?[{url:d.url,title:t('投稿附带的来源','Contributor’s reference'),kind:'reference'}]:[],discoveries:[]
    }));
    points = [...publicPoints,...drafts];
    index = new Map(points.map(p => [p.id,p]));
  }
  function change(changes, target = mode) {
    const next = new URLSearchParams(params);
    for (const [k,v] of Object.entries(changes)) if (v) next.set(k,v); else next.delete(k);
    return href(target,next);
  }
  const a = (url, text, cls='') => `<a class="${esc(cls)}" href="${esc(url)}">${esc(text)}</a>`;
  const activeLink = (url,text,active) => `<a href="${esc(url)}"${active?' aria-current="true"':''}>${esc(text)}</a>`;
  const opt = (value,text,selected) => `<option value="${esc(value)}"${value===selected?' selected':''}>${esc(text)}</option>`;
  const status = (p,s) => p.seasons[s]?.status || 'unknown';
  function badge(code,compact=false) {
    const short={usual:t('常规','Usual'),conditional:t('有条件','Conditional'),guided:t('须向导','Guided'),closed:t('不适用','Unavailable'),unknown:t('待核','Unknown')};
    return `<span class="ex-status ex-${esc(code)}" title="${esc(statusName(code))}">${esc(compact?short[code]:statusName(code))}</span>`;
  }
  function isCommunity(p) {return p.discoveries?.length || p.sources?.some(s => s.kind==='independent');}
  function sourceSummary(p) {
    if(p.draft) return t('本机待核','Local draft');
    const kinds=new Set(p.sources.map(s=>s.kind));
    const base=kinds.has('official')?sourceKinds.official:kinds.has('operator')?sourceKinds.operator:sourceKinds.reference;
    return isCommunity(p)?base+' · '+t('旅行者笔记','Traveller notes'):base;
  }
  function matchPoints() {
    const q = normalized(params.get('q')).trim(), season = params.get('season'), access = params.get('access') || 'possible';
    const region = params.get('region'), category=params.get('category'), source=params.get('source'), saved=readSaved();
    const result = points.filter(p => {
      if (region && p.regionId!==region || category && p.category!==category || params.get('saved')==='1' && !saved.has(p.id)) return false;
      if (source==='draft' && !p.draft || source==='community' && !isCommunity(p)) return false;
      if (['official','operator'].includes(source) && !p.sources?.some(s => s.kind===source)) return false;
      if (seasons.includes(season)) {
        const code=status(p,season);
        if (access==='possible' && !['usual','conditional','guided'].includes(code)) return false;
        if (!['possible','all'].includes(access) && code!==access) return false;
      }
      const haystack=[label(p.name),p.name?.zh,p.name?.en,p.localName,regionName(p.regionId),labels[p.category]].join(' ');
      return !q || normalized(haystack).includes(q);
    });
    const compare=(p,b) => label(p.name).localeCompare(label(b.name),lang==='en'?'en':'zh-CN');
    return result.sort((p,b) => params.get('sort')==='region' ? regionName(p.regionId).localeCompare(regionName(b.regionId),lang) || compare(p,b) : compare(p,b));
  }
  function saveButton(id, compact=false) {
    const on=memorySaved.has(id), title=on?t('取消想去','Remove from wishlist'):t('加入想去','Save to wishlist');
    return `<button class="ex-save" type="button" data-ex-save="${esc(id)}" aria-pressed="${on}" aria-label="${esc(title+' · '+label(index.get(id)?.name))}" title="${esc(title)}">${on?'★':'☆'}${compact?'':' '+(on?t('已想去','Saved'):t('想去','Save'))}</button>`;
  }
  function seasonLinks() {
    const selected=params.get('season') || '';
    return `<div class="ex-seasons" role="group" aria-label="${t('季节','Season')}">
      ${activeLink(change({season:'',access:''}),t('全部季节','All seasons'),!selected)}
      ${seasons.map(s=>activeLink(change({season:s,access:''}),shortSeason(s),s===selected)).join('')}</div>`;
  }
  function filtersHtml() {
    const selected=params.get('season') || '', categories = [...new Set(points.map(p=>p.category))];
    const select=(key,name,first,opts) => `<label>${esc(name)}<select data-ex-filter="${key}">${opt('',first,params.get(key)||'')}${opts.map(([v,text])=>opt(v,text,params.get(key)||'')).join('')}</select></label>`;
    return `${seasonLinks()}
      <div class="ex-filters">
        <label class="ex-search">${t('搜索','Search')}<input type="search" id="ex-search" value="${esc(params.get('q'))}" placeholder="${t('搜索地名、兴趣或调查编号','Place, interest or survey ID')}"></label>
        ${select('region',t('地区','Region'),t('全岛','All regions'),atlas.regions.map(r=>[r.id,label(r.name)]))}
        ${select('category',t('兴趣','Interest'),t('全部类型','All interests'),categories.map(id=>[id,labels[id]||id]))}
        ${select('source',t('资料来源','Source'),t('所有来源','All sources'),Object.entries(sourceFilters))}
        ${selected?select('access',t('季节状态','Season status'),t('有出行依据','Documented options'),[['all',t('含待核与关闭','Include unknown & closed')],...Object.keys(atlas.statusLabels).map(k=>[k,statusName(k)])]):''}
      </div>`;
  }
  function tableHtml(rows) {
    if (!rows.length) return `<div class="ex-empty">${t('没有符合这些条件的点位。','No places match these filters.')} ${a('#atlas',t('查看全部点位','See all places'))}</div>`;
    return `<table class="ex-table"><thead><tr><th scope="col">${t('点位','Place')}</th><th scope="col">${t('地区／类型','Region / interest')}</th>${seasons.map(s=>`<th scope="col" title="${esc(seasonName(s))}">${esc(shortSeason(s))}</th>`).join('')}<th scope="col">${t('想去','Save')}</th></tr></thead>
      <tbody>${rows.map(p=>`<tr data-ex-row="${esc(p.id)}"><th scope="row">${a(change({place:p.id}),label(p.name),'ex-place-name')}
      <small>${esc([p.localName!==label(p.name) && p.localName,sourceSummary(p)].filter(Boolean).join(' · '))}</small></th>
      <td class="ex-region">${esc(regionName(p.regionId))}<small>${esc(labels[p.category]||p.category)}</small></td>
      ${seasons.map(s=>`<td class="ex-season-cell" data-season-label="${esc(shortSeason(s))}">${badge(status(p,s),true)}</td>`).join('')}
      <td class="ex-star-cell">${saveButton(p.id,true)}</td></tr>`).join('')}</tbody></table>`;
  }
  function resultSection() {
    const rows=matchPoints(), mapLink=change({layers:'guides'},'map');
    return `<div class="ex-results-bar"><strong role="status">${rows.length} ${t('个点位','places')}</strong>
      <label class="ex-sort">${t('排序','Sort')} <select data-ex-filter="sort">${opt('',t('名称','Name'),params.get('sort')||'')}${opt('region',t('地区','Region'),params.get('sort'))}</select></label>
      <div class="ex-switch">${activeLink(change({view:''}),t('表格','Table'),true)}${activeLink(mapLink,t('地图','Map'),false)}</div>
      <button type="button" data-ex-random ${rows.length?'':'disabled'}>${t('随选一处','Pick a place')}</button>
      <button type="button" data-ex-export ${rows.length?'':'disabled'}>${t('导出当前清单 CSV','Export list as CSV')}</button></div>
      ${tableHtml(rows)}`;
  }
  function atlasActions() {
    return activeLink(change({saved:params.get('saved')==='1'?'':'1'}),t('我的想去','My wishlist')+' · '+[...readSaved()].filter(id=>index.has(id)).length,params.get('saved')==='1')+a(change({add:'new'}),t('＋ 贡献点位','＋ Contribute a place'));
  }
  function atlasPage() {
    const inventoryCount=window.ICELAND_OFFICIAL_INVENTORY?.records?.length;
    return `<header class="ex-page-head"><div><h2 id="explore-title">${t('全冰岛四季点位表','Iceland through the seasons')}</h2><p>${t('按季节、地区和兴趣找点位。季节状态用于规划；出发前请核对道路和场馆。','Browse by season, region and interest. Check roads and venues again before you travel.')}</p></div>
      <div class="ex-actions">${atlasActions()}</div></header>
      <nav class="ex-collections" aria-label="${t('选择点位资料库','Place collections')}"><strong>${t('游玩指南','Field guides')} · ${publicPoints.length}</strong>
        ${a('#inventory',t('冰岛旅游局全国名录','Icelandic Tourist Board inventory')+(inventoryCount?' · '+inventoryCount.toLocaleString(lang):'')+' →')}
      </nav>
      ${filtersHtml()}<div id="ex-inventory-preview">${window.ICELAND_INVENTORY_UI.preview({lang,escape:esc,href},params.get('q'))}</div>
      <section id="ex-results">${resultSection()}</section>`;
  }
  function mapContainer(rows) {
    const count=rows.filter(hasCoords).length;
    return `<div class="ex-map-note">${count}/${rows.length} ${t('个点位有坐标。未定位的点仍可在清单中阅读。','places have coordinates. Unmapped places remain in the list.')}</div>
      ${count?`<div id="ex-map" aria-label="${t('点位示意地图','Place location map')}"></div>`:''}`;
  }
  function drawMap(rows) {
    const target=body.querySelector('#ex-map'), geo=window.ICELAND_GEO;
    if (!target || !geo) return;
    const located=rows.filter(hasCoords);
    if (!located.length) return;
    map=L.map(target,{minZoom:4,maxZoom:17,zoomSnap:.25,scrollWheelZoom:false});
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('<a href="https://www.naturalearthdata.com/">Natural Earth</a> · <a href="https://www.vegagerdin.is/">Vegagerðin · Vegir · 2026-10-26</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>');
    L.geoJSON(geo.land,{interactive:false,style:{color:'#94b6a8',weight:1.3,fillColor:'#edf2e2',fillOpacity:1}}).addTo(map);
    L.geoJSON(geo.roads,{interactive:false,style:{color:'#b4bea7',weight:1.3}}).addTo(map);
    for (const p of located) {
      const name=label(p.name), ordinal=mode==='walks'?String(rows.indexOf(p)+1):'';
      const icon=L.divIcon({className:'ex-pin',html:ordinal||'●',iconSize:ordinal?[26,26]:[18,18],iconAnchor:ordinal?[13,13]:[9,9]});
      const marker=L.marker([p.lat,p.lng],{icon,title:name,alt:name}).addTo(map);
      const tooltip=document.createElement('span');tooltip.textContent=name;
      marker.bindTooltip(tooltip).on('click',()=>{location.hash=change({place:p.id});});
      marker.getElement()?.setAttribute('aria-label',name);
    }
    map.fitBounds(L.latLngBounds(located.map(p=>[p.lat,p.lng])),{padding:[32,32],maxZoom:mode==='walks'?15:12,animate:false});
  }
  function destroyMap() {if(map) {map.remove();map=null;}}
  function exportList() {
    const header=[t('编号','ID'),t('名称','Name'),t('当地名称','Local name'),t('地区','Region'),t('类别','Interest'),
      ...seasons.map(seasonName),t('资料类型','Source type'),t('来源','Source')];
    const rows=matchPoints().map(p=>[p.id,label(p.name),p.localName,regionName(p.regionId),labels[p.category],
      ...seasons.map(s=>statusName(status(p,s))),sourceSummary(p),p.sources[0]?.url]);
    const cell=value=>{
      let text=String(value??'');
      if (/^\s*[=+@-]/.test(text)) text="'"+text;
      return '"'+text.replace(/"/g,'""')+'"';
    };
    const csv=[header,...rows].map(row=>row.map(cell).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
    const download=document.createElement('a');
    download.href=url;download.download='iceland-places-'+lang+'.csv';download.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function directions(p) {
    const destination=hasCoords(p)?p.lat+','+p.lng:[p.localName || label(p.name),p.cityStop?.address,'Iceland'].filter(Boolean).join(', ');
    const url=new URL(p.cityStop?'https://www.google.com/maps/dir/':'https://www.google.com/maps/search/');
    url.searchParams.set('api','1');url.searchParams.set(p.cityStop?'destination':'query',destination);
    if(p.cityStop) url.searchParams.set('travelmode','walking');
    return url.href;
  }
  function detail(p,onMap=false) {
    const stop=p.cityStop;
    const back=onMap?'':a(change({place:''}),mode==='walks'?t('← 返回这条漫步路线','← Back to this walk'):t('← 返回筛选结果','← Back to results'),'ex-back');
    const headingId=onMap?'pm-place-title':'explore-title';
    const locate=!onMap && hasCoords(p)?`<a data-pm-locate href="${esc(href('map',{place:p.id,season:params.get('season')||'',access:params.get('access')||''}))}">${t('在全岛地图定位','Locate on island map')}</a>`:'';
    if(p.draft) return `${back}<header class="ex-page-head"><div><small>${t('本机待核投稿','Local contribution · pending review')}</small><h2 id="${headingId}">${esc(label(p.name))}</h2>
      <p>${esc(p.localName)} · ${esc(regionName(p.regionId))}</p></div>${saveButton(p.id)}</header>
      <p>${esc(p.summary)}</p><h3>${t('季节与实地依据','Seasonal evidence')}</h3><p>${(p.proposed||[]).map(seasonName).map(esc).join(' / ') || t('待核','Unverified')}</p><p>${esc(p.evidence)}</p>
      <h3>${t('出发前核对','Check before visiting')}</h3><p>${esc(p.checks)}</p>
      ${p.inventoryId?a(href('inventory',{entry:p.inventoryId}),t('原始旅游局名录记录','Original Tourist Board record')):''}
      ${p.author?`<p>${esc([p.author,p.visited].filter(Boolean).join(' · '))}</p>`:''}${p.url?link(p.url,t('投稿来源','Submitted source')):''}
      <div class="ex-actions">${locate}${a(href('atlas',{add:p.id}),t('编辑','Edit'))}<button data-ex-draft-action="export" data-id="${esc(p.id)}">${t('导出 JSON','Export JSON')}</button><button data-ex-draft-action="delete" data-id="${esc(p.id)}">${t('删除草稿','Delete draft')}</button></div>`;
    const refs=new Map();
    for(const s of p.sources || []) if(safeUrl(s.url)) refs.set(s.url,s);
    const visit=p.visit;
    const routes=stop?walks.routes.filter(r=>r.stopIds.includes(stop.id)):[];
    return `${back}<header class="ex-page-head"><div><small>${esc(regionName(p.regionId))} · ${esc(labels[p.category]||p.category)}</small><h2 id="${headingId}">${esc(label(p.name))}</h2>
      ${p.localName!==label(p.name)?`<p>${esc(p.localName)}</p>`:''}</div>${saveButton(p.id)}</header>
      <div class="ex-detail"><section><p class="ex-lead">${esc(label(p.summary))}</p>
      ${stop?`<p>${esc(stop.address)} · ${esc(stop.minutes.join('–'))} ${t('分钟建议停留','min suggested visit')}</p><p>${esc(label(stop.check))}</p>`:''}
      ${visit?`<h3>${t('现场观察','In the field')}</h3><p>${esc(label(visit))}</p>`:''}
      ${p.discoveries?.length?`<h3>${t('旅行者的现场笔记','Traveller field notes')}</h3>${p.discoveries.map(d=>`<blockquote>${esc(label(d.note))}<footer>${link(d.url,d.author)}</footer></blockquote>`).join('')}`:''}
      <div class="ex-actions">${locate}${link(directions(p),stop?t('步行导航','Walking directions'):t('在 Google 地图查看','Open in Google Maps'))}

      ${routes.map(r=>a(href('walks',{route:r.id}),label(r.name))).join('')}</div>
      <h3>${t('资料与出处','Sources')}</h3><ul class="ex-sources">${[...refs.values()].map(s=>`<li>${link(s.url,label(s.title)||new URL(s.url).hostname)} <small>${esc([sourceKinds[s.kind],s.checked].filter(Boolean).join(' · '))}</small></li>`).join('')}</ul></section>
      <aside class="ex-season-notes"><h3>${t('四季到访条件','Seasonal access')}</h3>${seasons.map(s=>{const item=p.seasons[s]||{};return `<section><strong>${esc(seasonName(s))}</strong> ${badge(status(p,s))}
        <p>${esc(label(item.note)||t('暂无该季已核实的条件。','Access for this season has not been verified.'))}</p>${item.url?link(item.url,t('季节依据','Season source')):''}${item.checked?` <small>${t('核对','Checked')} · <time datetime="${esc(item.checked)}">${esc(item.checked)}</time></small>`:''}</section>`;}).join('')}
      <div class="ex-actions">${link('https://umferdin.is/en',t('当天路况','Road conditions'))} ${link('https://safetravel.is/',t('旅行警报','Travel alerts'))}</div></aside></div>`;
  }
  function currentWalkRows() {
    const r=walks.routes.find(r=>r.id===params.get('route'));
    if (!r) return [];
    return r.stopIds.map(id=>walks.stops.find(s=>s.id===id)).filter(Boolean).map(s=>index.get(stopId(s))).filter(Boolean);
  }
  function render(scroll=true) {
    preparePoints();
    destroyMap();
    const place=params.get('place'), edit=params.get('add');
    const inventoryContext={lang,params,escape:esc,href,points:publicPoints};
    if(mode==='map') {
      window.ICELAND_MAP_PAGE.render({body,lang,params,points:matchPoints().filter(p=>!p.draft || p.id===place || params.has('source') || params.has('saved')),
        records:window.ICELAND_OFFICIAL_INVENTORY?.records || [],lookup:index,detail,
        inventory:id=>window.ICELAND_INVENTORY_UI.detailOnMap(inventoryContext,id),href,change,t,esc,label,regionName,shortSeason,hasCoords});
      return;
    }
    window.ICELAND_MAP_PAGE.unmount();
    if(mode==='inventory') body.innerHTML=window.ICELAND_INVENTORY_UI.render(inventoryContext);
    else if(edit && mode==='atlas') body.innerHTML=a(change({add:''}),t('← 返回目录','← Back to the atlas'),'ex-back')+
      `<h2 id="explore-title">${t('贡献一个点位','Contribute a place')}</h2>`+window.ICELAND_CONTRIBUTIONS.form(edit==='new'?null:edit,lang,params.get('from'));
    else if(place && index.has(place)) body.innerHTML=detail(index.get(place));
    else if(place) body.innerHTML=`<h2 id="explore-title">${t('此点位不在当前目录','Place unavailable in this catalogue')}</h2>${a(change({place:''}),t('返回清单','Back to the list'))}`;
    else if(mode==='walks') {
      body.innerHTML=window.ICELAND_WALKS_UI.render({lang,params,escape:esc,href,stopId,isSaved:id=>readSaved().has(id)});
      if(params.get('view')==='map' && currentWalkRows().length) {
        const slot=body.querySelector('[data-ex-walk-map]') || body;
        slot.insertAdjacentHTML('beforeend',mapContainer(currentWalkRows()));
        drawMap(currentWalkRows());
      }
    } else {
      body.innerHTML=atlasPage();
    }
    if(!body.querySelector('#explore-title')) body.querySelector('h2,h1')?.setAttribute('id','explore-title');
    if(scroll) {dialog.scrollTop=0;body.focus({preventScroll:true});}
  }
  function updateFilter(key,value) {
    if(value) params.set(key,value); else params.delete(key);
    history.replaceState(history.state,'',href(mode,params));
    body.querySelector('.ex-seasons').outerHTML=seasonLinks();
    body.querySelector('.ex-page-head .ex-actions').innerHTML=atlasActions();
    if(key==='q') body.querySelector('#ex-inventory-preview').innerHTML=window.ICELAND_INVENTORY_UI.preview({lang,escape:esc,href},value);
    body.querySelector('#ex-results').innerHTML=resultSection();
  }
  body.addEventListener('input',e=>{if(e.target.id==='ex-search') updateFilter('q',e.target.value);});
  body.addEventListener('change',e=>{if(e.target.dataset.exFilter) updateFilter(e.target.dataset.exFilter,e.target.value);});
  function leave() {location.hash=mode==='map'?change({entry:'',place:''}):lastMapHash;}
  function changeLanguage() {
    const next=lang==='en'?'zh':'en', url=new URL(location.href), form=body.querySelector('[data-explore-draft-form]');
    url.searchParams.set('lang',next);
    const data={lang:next,hash:url.hash,path:url.pathname,lastMapHash,lastQueryHash,view:window.ICELAND_MAP_PAGE.getView(),
      fields:form?[...new FormData(form).entries()]:null};
    try {sessionStorage.setItem(langContextKey,JSON.stringify(data));}
    catch {
      if(form) {notify(t('请先保存草稿，再切换语言。','Save your draft before switching languages.'));return;}
    }
    location.replace(url.href);
  }
  function restoreLanguageContext() {
    let saved;
    try {
      saved=JSON.parse(sessionStorage.getItem(langContextKey));
      sessionStorage.removeItem(langContextKey);
    } catch {return;}
    if(saved?.lang!==lang || saved.hash!==location.hash || saved.path!==location.pathname) return;

    if(/^#map(?:\?|$)/.test(saved.lastMapHash)) lastMapHash=saved.lastMapHash;
    if(/^#(?:atlas|inventory)(?:\?|$)/.test(saved.lastQueryHash)) lastQueryHash=saved.lastQueryHash;
    window.ICELAND_MAP_PAGE.setView(saved.view);
    return saved.fields;
  }
  function restoreForm(entries) {
    const form=body.querySelector('[data-explore-draft-form]');
    if(!form || !Array.isArray(entries)) return;
    const fields=new URLSearchParams(entries);
    for(const el of form.elements) {
      if(!el.name) continue;
      if(el.type==='checkbox') el.checked=fields.getAll(el.name).includes(el.value);
      else if(fields.has(el.name)) el.value=fields.get(el.name);
    }
  }

  dialog.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b) return;
    if(b.hasAttribute('data-ex-lang')) return changeLanguage();
    if(b.dataset.exSave) {
      const persisted=toggleSave(b.dataset.exSave), scroll=dialog.scrollTop;
      render(false);dialog.scrollTop=scroll;
      [...body.querySelectorAll('[data-ex-save]')].find(el=>el.dataset.exSave===b.dataset.exSave)?.focus({preventScroll:true});
      if(!persisted)notify(t('想去清单仅保存在当前页面。','Your wishlist is available for this session only.'));
    } else if(b.hasAttribute('data-ex-random')) {
      const rows=matchPoints();if(rows.length)location.hash=change({place:rows[Math.floor(Math.random()*rows.length)].id});
    } else if(b.hasAttribute('data-ex-export')) {
      exportList();
    } else if(b.hasAttribute('data-walk-visit')) {
      const persisted=window.ICELAND_WALKS_UI.toggle(b.dataset.route,b.dataset.stop);
      const top=dialog.scrollTop;render(false);dialog.scrollTop=top;
      [...body.querySelectorAll('[data-walk-visit]')].find(el=>el.dataset.stop===b.dataset.stop)?.focus({preventScroll:true});
      if(!persisted)notify(t('漫步进度仅保存在当前页面。','Walk progress is available for this session only.'));
    } else if(b.dataset.exDraftAction) {
      const result=window.ICELAND_CONTRIBUTIONS.buttonAction(b.dataset.exDraftAction,b.dataset.id,lang);
      if(result.ok && b.dataset.exDraftAction==='delete') {
        if(readSaved().has(b.dataset.id)) toggleSave(b.dataset.id);
        location.hash=change({place:''});
      }
      notify(result.message);
    }
  });
  body.addEventListener('submit',e=>{
    if(!e.target.matches('[data-explore-draft-form]'))return;
    e.preventDefault();
    const result=window.ICELAND_CONTRIBUTIONS.handleSubmit(e.target,lang);
    if(result.ok) location.hash=href('atlas',{place:result.id});
    notify(result.message);
  });
  window.ICELAND_EXPLORE={
    route(hash,oldUrl) {
      const [path,query='']=hash.split('?');
      if(!['map','atlas','walks','inventory'].includes(path)) return false;
      mode=path;params=new URLSearchParams(query);
      if(mode==='atlas' && params.get('view')==='map' && !params.has('add')) {
        mode='map';
        params.delete('view');
        params.set('layers','guides');
        history.replaceState(history.state,'',href(mode,params));
      }
      const entries=restoreLanguageContext();
      if(mode==='map') {
        lastMapHash=href('map',params);
        const old=oldUrl && new URL(oldUrl).hash;
        if(old && /^#(?:atlas|inventory)(?:\?|$)/.test(old)) {
          const [collection,query='']=old.slice(1).split('?'), filters=new URLSearchParams(query);
          for(const k of ['place','entry','add','from']) filters.delete(k);
          lastQueryHash=href(collection,filters);
        } else if(old && /^#map(?:\?|$)/.test(old) &&
            new URLSearchParams(old.split('?')[1]).get('season')!==params.get('season')) {
          lastQueryHash='';
        }
      }
      const queryFilters=new URLSearchParams(params);
      for(const key of ['layers','place','entry','weather']) queryFilters.delete(key);
      for(const tab of dialog.querySelectorAll('[data-ex-mode]')) {
        if(tab.dataset.exMode===(mode==='inventory'?'atlas':mode))tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');
        if(tab.dataset.exMode==='map') tab.setAttribute('href',mode==='map'?'#map':lastMapHash);
        if(tab.dataset.exMode==='atlas') tab.setAttribute('href',mode==='map'?(lastQueryHash || href('atlas',queryFilters)):'#atlas');
      }
      render();restoreForm(entries);return true;
    }
  };
  function openPublicView(event) {
    let hash=location.hash.slice(1);
    if(!/^(?:map|atlas|inventory|walks)(?:\?|$)/.test(hash)) {
      hash='map';
      history.replaceState(history.state,'','#map');
    }
    window.ICELAND_EXPLORE.route(hash,event?.oldURL);
  }
  window.addEventListener('hashchange',openPublicView);
  window.addEventListener('keydown',event=>{
    if(event.key==='Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) leave();
  });
  openPublicView();
})();
