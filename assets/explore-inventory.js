/* Offline browser for Ferðamálastofa's survey of potential visitor sites. */
(() => {
  'use strict';
  const pageSize = 30;
  const officialPage = 'https://www.ferdamalastofa.is/is/gogn/landupplysingar-kortagogn/ahugaverdir-vidkomustadir';
  const downloadPage = 'https://geo.alta.is/fms/saekja_gogn.html';
  const credit = 'Byggt á gögnum frá Ferðamálastofu.';
  // Source survey ID -> curated place ID. Only add manually reviewed identities.
  // Names repeat in the source and a site's coordinates may represent a whole area.
  const reviewed = new Map([
    ['H3PK581GE4','skogafoss'],   // Skógafoss, Rangárþing eystra, falls pin within 25 m (not the separate trail).
    ['BAF5ZPCG84','godafoss'],    // Goðafoss in Þingeyjarsveit, within 65 m; other Goðafoss records are unrelated.
    ['EYCRAUHMX7','hraunfossar'], // Hraunfossar, Borgarbyggð, within 155 m; Barnafoss is a different source record.
    ['5Z42LMHJDV','hafnarholmi']  // Puffin colony by Borgarfjörður eystri harbour, within 110 m of the DMO pin.
  ]);
  // The Icelandic keys remain visible and match the source's category tokens exactly.
  const categoryNames = {
    'jöklar':['冰川','Glaciers'], 'fjörur':['海岸','Shores'], 'fuglar':['鸟类','Birds'], 'vitar':['灯塔','Lighthouses'],
    'jarðminjar':['地质遗产','Geological heritage'], 'kirkjur':['教堂','Churches'], 'náttúrulaugar':['天然浴池','Natural pools'],
    'hellar':['洞穴','Caves'], 'drangar':['岩柱','Rock stacks'], 'fossar':['瀑布','Waterfalls'], 'sögur og sagnir':['故事与传说','Stories and legends'],
    'gróður':['植被','Vegetation'], 'hraun':['熔岩地','Lava fields'], 'gil og gljúfur':['峡谷','Gorges and canyons'],
    'fornminjar':['考古遗迹','Archaeological remains'], 'berjaland':['野生浆果地','Berry grounds'], 'sjaldgæfar jurtir':['珍稀植物','Rare plants'],
    'útsýni':['观景点','Viewpoints'], 'þekktar gönguleiðir':['徒步路线','Walking routes'], 'byggingalist':['建筑','Architecture'],
    'byggingarlist':['建筑','Architecture'], 'dýralíf':['动物','Wildlife'], 'virkjanir':['发电站','Power stations'],
    'eldstöðvar':['火山地貌','Volcanic sites'], 'selir':['海豹','Seals'], 'skógar':['森林','Forests'],
    'réttir':['分羊圈','Livestock sorting pens'], 'stuðlar':['柱状节理','Rock columns'], 'vörður':['石堆路标','Cairns'],
    'refir':['狐狸','Foxes'], 'minnismerki':['纪念物','Monuments'], 'hvalir':['鲸类','Whales'], 'kirkjugarðar':['墓园','Cemeteries'],
    'útilist':['户外艺术','Outdoor art'], 'jarðhiti':['地热','Geothermal sites'], 'hreindýr':['驯鹿','Reindeer'],
    'skrúðgarðar':['观赏花园','Ornamental gardens'], 'jökullón':['冰湖','Glacial lagoons'], 'jarðmyndanir':['地质构造','Geological formations'],
    'hringsjá':['全景方位图','Panoramic orientation tables'], 'friðlýstar fornminjar':['受保护的考古遗迹','Protected archaeological remains']
  };
  const tokens = row => (row.category || '').split(',').map(s=>s.trim()).filter(Boolean);
  const collator = new Intl.Collator('is', {numeric:true});
  const normalize = value => String(value ?? '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'').replace(/þ/g,'th').replace(/ð/g,'d').replace(/æ/g,'ae').trim();
  let cached, active;

  function indexFor(data) {
    if (cached?.data === data) return cached;
    const sorted = [...data.records].sort((left,right) => collator.compare(left.name,right.name) || collator.compare(left.id,right.id));
    const unique = key => [...new Set(sorted.map(record => record[key]).filter(Boolean))].sort(collator.compare);
    const categories=[...new Set(sorted.flatMap(tokens))].sort(collator.compare);
    cached = {data, sorted, regions:unique('region'), categories, byId:new Map(sorted.map(row => [row.id,row])),
      search:new Map(sorted.map(row => [row.id,normalize([row.name,row.region,row.category,row.id,...tokens(row).flatMap(tag=>categoryNames[tag] || [])].join(' '))]))};
    return cached;
  }
  function texts(lang) {
    const t = (zh,en) => lang === 'en' ? en : zh;
    return {t, access:{
      unrestricted:t('调查未记载需地主许可','No landowner permission recorded as required'),
      permission:t('须获地主许可','Landowner permission required'),
      seasonal:t('有季节或时段限制','Season or time restrictions'),
      prohibited:t('调查标为禁止进入','Entry prohibited in survey'),
      unknown:t('原调查未说明','Unspecified in survey')
    }};
  }
  function route(ctx, changes) {
    const params = new URLSearchParams(ctx.params);
    for (const [key,value] of Object.entries(changes)) {
      if (value) params.set(key,value); else params.delete(key);
    }
    return ctx.href('inventory',params);
  }
  function link(ctx, url, label) {
    try {
      const parsed = new URL(url);
      if (!['http:','https:'].includes(parsed.protocol)) return '';
      return `<a href="${ctx.escape(parsed.href)}" target="_blank" rel="noopener noreferrer">${ctx.escape(label)} ↗</a>`;
    } catch { return ''; }
  }
  function sourceInfo(ctx,data) {
    const {t} = texts(ctx.lang);
    const links = [
      link(ctx,data?.sourcePage || officialPage,t('旅游局项目说明','Tourist Board project')),
      link(ctx,data?.downloadPage || downloadPage,t('官方数据下载','Official data downloads')),
      link(ctx,data?.termsUrl || downloadPage,t('使用条款','Reuse terms')),
      data?.fieldGuide && link(ctx,data.fieldGuide,t('调查字段说明（PDF）','Survey field definitions (PDF)'))
    ].filter(Boolean);
    return `<footer class="ex-inventory-credit"><p lang="is">${ctx.escape(credit)}</p><div class="ex-actions">${links.join(' ')}</div></footer>`;
  }
  function matchingGuide(points,row) {
    const id=reviewed.get(row.id);
    if (!id) return null;
    const guide=points?.find(point=>!point.draft && point.id===id);
    if (!guide || normalize(guide.localName)!==normalize(row.name)) return null;
    // Re-imports must still match the independently located curated pin (within 200 m).
    const dx=(row.lng-guide.lng)*111320*Math.cos(row.lat*Math.PI/180);
    const dy=(row.lat-guide.lat)*111320;
    return Math.hypot(dx,dy)<=200 ? guide : null;
  }
  function matchingRecords(idx,params) {
    const terms = normalize(params.get('q')).split(/\s+/).filter(Boolean);
    const region=params.get('region'), category=params.get('category'), permission=params.get('access');
    return idx.sorted.filter(row => (!region || row.region===region) && (!category || tokens(row).includes(category))
      && (!permission || row.access===permission) && terms.every(term => idx.search.get(row.id).includes(term)));
  }
  function preview(ctx,q) {
    if (!q?.trim()) return '';
    const {t,access}=texts(ctx.lang), esc=ctx.escape;
    const data=window.ICELAND_OFFICIAL_INVENTORY;
    if (!data?.records?.length) return `<p data-inventory-preview>${t('本地官方名录暂不可用。','The local official inventory is unavailable.')} ${link(ctx,officialPage,t('查阅旅游局原资料','Browse the Tourist Board source'))}</p>`;
    const rows=matchingRecords(indexFor(data),new URLSearchParams({q}));
    const entries=rows.slice(0,3).map(row=>`<li><a data-preview-entry="${esc(row.id)}" href="${esc(ctx.href('inventory',{q,entry:row.id}))}" lang="is">${esc(row.name)}</a>
      · <span lang="is">${esc(row.region || '—')}</span> · ${esc(access[row.access] || access.unknown)}</li>`).join('');
    return `<section data-inventory-preview><h3 data-preview-count="${rows.length}">${t('旅游局原始调查记录','Tourist Board survey records')} · ${rows.length}</h3>
      ${rows.length ? `<p>${t('以下按关键词检索全国调查；每条显示原准入记录，逐季可访性待核。','These nationwide keyword matches show access as recorded in the survey. Seasonal access remains unverified.')}</p>
      <ul class="ex-sources">${entries}</ul><div class="ex-actions"><a data-all-inventory-results href="${esc(ctx.href('inventory',{q}))}">${t('查看全部匹配的原始记录','View all matching survey records')} (${rows.length}) →</a></div><small lang="is">${esc(credit)}</small>`
      : `<p>${t('官方名录中没有匹配这个关键词的记录。','The official inventory has no records matching this keyword.')}</p>`}</section>`;
  }
  function list(ctx,idx) {
    const {t,access} = texts(ctx.lang);
    const {params,escape:esc} = ctx;
    const matches=matchingRecords(idx,params);
    if (!matches.length) return `<div class="ex-empty" role="status">${t('没有符合条件的源记录。','No source records match.')} <a href="#inventory">${t('清除筛选','Clear filters')}</a></div>`;
    const totalPages=Math.ceil(matches.length/pageSize);
    const requested=Number(params.get('page'));
    const page=Math.min(totalPages, Number.isSafeInteger(requested) && requested>0 ? requested : 1);
    const offset=(page-1)*pageSize, visible=matches.slice(offset,offset+pageSize);
    const pageLink=(number,title) => `<a href="${esc(route(ctx,{page:number===1 ? '' : number}))}">${title}</a>`;
    const pager = `<nav class="ex-actions" aria-label="${t('名录分页','Inventory pages')}">
      ${page>1 ? pageLink(page-1,t('上一页','Previous page')) : ''}
      <label>${t('页码','Page')} <select data-inventory-page>${Array.from({length:totalPages},(_,i)=>`<option value="${i+1}"${i+1===page?' selected':''}>${i+1} / ${totalPages}</option>`).join('')}</select></label>
      ${page<totalPages ? pageLink(page+1,t('下一页','Next page')) : ''}</nav>`;
    const rows=visible.map(row => `<tr data-inventory-row="${esc(row.id)}"><th scope="row"><a class="ex-place-name" href="${esc(route(ctx,{entry:row.id}))}" lang="is">${esc(row.name)}</a></th>
      <td class="ex-region ex-season-cell" data-season-label="${t('调查时市镇','Survey municipality')}"><span lang="is">${esc(row.region || '—')}</span></td>
      <td class="ex-region ex-season-cell" data-season-label="${t('原始类别','Source category')}"><span lang="is">${esc(row.category || '—')}</span></td>
      <td class="ex-region ex-season-cell" data-season-label="${t('调查准入记录','Survey access record')}">${esc(access[row.access] || access.unknown)}</td></tr>`).join('');
    return `<div class="ex-results-bar"><strong role="status" data-inventory-count="${matches.length}">${t('匹配记录','Matching records')} · ${matches.length} <small>(${offset+1}–${offset+visible.length})</small></strong></div>
      ${pager}<table class="ex-table"><thead><tr><th scope="col">${t('原始点名','Source place name')}</th><th scope="col">${t('调查时市镇','Survey municipality')}</th>
      <th scope="col">${t('原始类别','Source category')}</th><th scope="col">${t('调查准入记录','Survey access record')}</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
  function filters(ctx,idx) {
    const {t,access}=texts(ctx.lang), {params,escape:esc}=ctx;
    const select=(key,title,choices) => `<label>${title}<select data-inventory-filter="${key}"><option value="">${t('全部','All')}</option>${choices.map(([value,name]) =>
      `<option value="${esc(value)}"${params.get(key)===value?' selected':''}>${esc(name)}</option>`).join('')}</select></label>`;
    return `<form class="ex-filters" data-inventory-form><label class="ex-search">${t('搜索原始名称、市镇、类别或编号','Search source names, municipalities, categories or IDs')}
      <input type="search" data-inventory-search value="${esc(params.get('q') || '')}" autocomplete="off"></label>
      ${select('region',t('调查时市镇','Survey municipality'),idx.regions.map(id=>[id,id]))}
      ${select('category',t('原始类别','Source category'),idx.categories.map(id=>[id,categoryNames[id]?`${categoryNames[id][ctx.lang==='en'?1:0]} · ${id}`:id]))}
      ${select('access',t('调查准入记录','Survey access record'),Object.entries(access))}
      </form>`;
  }
  function detail(ctx,idx,id) {
    const {t,access}=texts(ctx.lang), esc=ctx.escape;
    const back=ctx.onMap?'':`<a class="ex-back" href="${esc(route(ctx,{entry:''}))}">← ${t('返回名录结果','Back to inventory results')}</a>`;
    const row=idx.byId.get(id);
    if (!row) return back+`<h2 id="explore-title">${t('当前快照未收录这个编号','Record missing from this snapshot')}</h2>`;
    const place=matchingGuide(ctx.points,row);
    const recordUrl=new URL(idx.data.sourceUrl);
    recordUrl.searchParams.set('maxFeatures','1');
    recordUrl.searchParams.set('CQL_FILTER',"audkenni='"+row.id.replace(/'/g,"''")+"'");
    const located = Number.isFinite(row.lat) && Number.isFinite(row.lng);
    const coordinates = located ? `${row.lat}, ${row.lng}` : t('源记录未提供','Not in the source record');
    const field=(label,value) => `<p><strong>${label}</strong><br>${esc(value)}</p>`;
    const notice = row.access==='prohibited' ? t('原调查记为禁止进入。请遵守管理方公告。','The survey marks entry as prohibited. Observe the manager’s current notices.')
      : row.access==='permission' ? t('原调查要求事先取得地主许可。','The survey calls for advance landowner permission.')
      : t('参观前核对地主、管理方与保护区的最新规定。','Check current landowner, site and conservation rules before visiting.');
    return `${back}<header class="ex-page-head"><div><small>${t('冰岛旅游局调查编号','Icelandic Tourist Board survey ID')} · ${esc(row.id)}</small><h2 id="${ctx.onMap?'pm-place-title':'explore-title'}" lang="is">${esc(row.name)}</h2></div></header>
      ${ctx.onMap?`<p class="pm-access"><strong>${esc(access[row.access] || access.unknown)}</strong></p>`:''}
      <div class="ex-detail"><section>${field(t('调查时市镇','Municipality at survey time'),row.region || '—')}${field(t('原始类别','Source category'),row.category || '—')}
      ${field(t('原始位置（纬度、经度）','Survey position (latitude, longitude)'),coordinates)}
      <p>${t('坐标可指向整片区域，不能据此判断入口或停车位置。','The survey point may represent an area. Confirm the entrance or parking separately.')}</p>
      <div class="ex-actions">${!ctx.onMap && located?`<a data-pm-locate href="${esc(ctx.href('map',{entry:row.id}))}">${t('在全岛地图定位','Locate on island map')}</a>`:''}${link(ctx,recordUrl.href,t('查看这条官方源记录','Open this official source record'))}
      ${place?`<a href="${esc(ctx.href('atlas',{place:place.id}))}">${t('阅读对应精选指南','Read the matching curated guide')}</a>`:''}
      ${row.access==='unrestricted'?`<a data-inventory-contribute href="${esc(ctx.href('atlas',{add:'new',from:row.id}))}">${t('补充游玩资料','Contribute visiting notes')}</a>`:''}</div></section>
      <aside class="ex-season-notes">${field(t('调查准入记录','Survey access record'),access[row.access] || access.unknown)}
      <p>${notice}</p><h3>${t('春、夏、秋、冬','Spring, summer, autumn and winter')}</h3>
      <p>${t('该名录未按这四季核验参观条件。','This inventory does not verify visiting conditions for the four individual seasons.')}</p></aside></div>
      ${sourceInfo(ctx,idx.data)}`;
  }

  function render(ctx) {
    const {t}=texts(ctx.lang), data=window.ICELAND_OFFICIAL_INVENTORY;
    active = ctx;
    if (!Array.isArray(data?.records) || !data.records.length) {
      return `<h2 id="explore-title">${t('冰岛旅游局全国名录','Icelandic Tourist Board inventory')}</h2><p>${t('本地快照暂不可用，可直接查阅官方项目与数据。','The local snapshot is unavailable. Browse the official project or download the source data.')}</p>${sourceInfo(ctx,data)}`;
    }
    const idx=indexFor(data);
    if (ctx.params.has('entry')) return detail(ctx,idx,ctx.params.get('entry'));
    return `<header class="ex-page-head"><div><h2 id="explore-title">${t('冰岛旅游局全国名录','Icelandic Tourist Board inventory')}</h2>
      <p>${t('这份规划调查记录潜在旅游点，保留原始冰岛语地名、市镇与类别。收录本身不代表已有游记或对外开放。','This planning survey records potential visitor sites using the original Icelandic names, municipalities and categories. Inclusion does not document a visit or public access.')}</p>
      <small>${t('本地快照','Local snapshot')} · ${ctx.escape(data.checked)} · ${idx.sorted.length} ${t('条原始记录','source records')}</small></div></header>
      ${filters(ctx,idx)}<section data-inventory-results>${list(ctx,idx)}</section>${sourceInfo(ctx,data)}`;
  }
  function update(key,value) {
    const results=document.querySelector('#explore-body [data-inventory-results]');
    if (!active || !results) return;
    const params=new URLSearchParams(active.params);
    if (value) params.set(key,value); else params.delete(key);
    params.delete('page');
    const url=active.href('inventory',params);
    history.replaceState(history.state,'',url);
    active={...active,params};
    results.innerHTML=list(active,indexFor(window.ICELAND_OFFICIAL_INVENTORY));
  }
  document.addEventListener('input',event=>{
    if (event.target.matches('[data-inventory-search]') && !event.isComposing) update('q',event.target.value);
  });
  document.addEventListener('compositionend',event=>{
    if (event.target.matches('[data-inventory-search]')) update('q',event.target.value);
  });
  document.addEventListener('change',event=>{
    if (event.target.matches('[data-inventory-filter]')) update(event.target.dataset.inventoryFilter,event.target.value);
    if (active && event.target.matches('[data-inventory-page]')) location.hash=route(active,{page:event.target.value==='1'?'':event.target.value});
  });
  document.addEventListener('submit',event=>{
    if (event.target.matches('[data-inventory-form]')) {
      event.preventDefault();
      update('q',event.target.querySelector('[data-inventory-search]').value);
    }
  });
  window.ICELAND_INVENTORY_UI={render,preview,detailOnMap:(ctx,id)=>detail({...ctx,onMap:true},indexFor(window.ICELAND_OFFICIAL_INVENTORY),id)};
})();
