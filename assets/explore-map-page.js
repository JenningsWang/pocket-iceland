/* The island map shares the catalogue's place IDs, seasonal assessments and detail views. */
(() => {
  'use strict';
  let map, view, selectionKey, weatherPanel, weatherOrigin;

  function unmount() {
    weatherPanel?.destroy();
    weatherPanel=null;
    map?.destroy();
    map=null;
    selectionKey='';
  }

  function render({body,lang,params,points,records,lookup,detail,inventory,href,change,t,esc,label,regionName,shortSeason,hasCoords}) {
    const fresh=!map;
    if (fresh) {
      body.innerHTML=`<div class="pm-page">
        <header class="pm-header"><div class="pm-heading"><h1 id="explore-title">${t('冰岛四季地图','Iceland Four-Season Map')}</h1></div>
        <nav class="pm-seasons" aria-label="${t('指南季节','Field guide season')}"></nav></header>
        <div class="pm-workspace"><section class="pm-canvas" aria-label="${t('冰岛地图','Map of Iceland')}">
        <div id="pm-map" aria-label="${t('可缩放的冰岛地点地图','Zoomable map of Icelandic places')}"></div>
        <div class="pm-map-tools"><button type="button" data-pm-weather aria-controls="pm-weather-panel">${t('天气选方向','Weather outlook')}</button><button type="button" data-pm-reset>${t('全岛视野','Fit Iceland')}</button></div></section>
        <aside class="pm-panel" data-pm-places-panel aria-label="${t('地点与图层','Places and layers')}"></aside>
        <aside class="pm-panel" id="pm-weather-panel" data-pm-weather-host aria-label="${t('天气选方向','Weather outlook')}" hidden></aside></div></div>`;
      body.querySelector('[data-pm-reset]').addEventListener('click',()=>map?.reset());
      body.closest('#explore-dialog').scrollTop=0;
    }
    const selection=params.has('place')?{type:'place',id:params.get('place')}:params.has('entry')?{type:'entry',id:params.get('entry')}:null;
    const layers=params.get('layers') || 'all';
    const guidesOn=layers==='all' || layers==='guides', surveyOn=layers==='all' || layers==='survey';
    const guides=points.filter(hasCoords), survey=records.filter(hasCoords);
    const visibleGuides=guidesOn?guides:[], visibleRecords=surveyOn?survey:[];
    const selectedRow=selection?.type==='place'?lookup.get(selection.id):selection?records.find(row=>row.id===selection.id):null;
    const displayed=selectedRow && (selection.type==='place'?visibleGuides:visibleRecords).some(row=>row.id===selection.id);
    const panel=body.querySelector('[data-pm-places-panel]');
    const focusLayer=document.activeElement?.dataset.pmLayer;
    const season=params.get('season') || '';
    const seasons=['','spring','summer','autumn','winter'];
    body.querySelector('.pm-seasons').innerHTML=seasons.map(s=>
      `<a href="${esc(change({season:s,access:'',place:'',entry:''}))}"${season===s?' aria-current="true"':''}>${s?shortSeason(s):t('全部季节','All seasons')}</a>`).join('');
    const nf=new Intl.NumberFormat(lang);
    const layer=(key,on,title,count)=>`<label class="pm-layer"><input type="checkbox" data-pm-layer="${key}" ${on?'checked':''}>
      <span class="pm-swatch pm-swatch-${key}" aria-hidden="true"></span><span>${title}</span><strong>${nf.format(count)}</strong></label>`;
    const unmapped=points.filter(p=>!hasCoords(p));
    const pending=guidesOn && unmapped.length?`<details class="pm-unmapped"><summary>${t('待定位指南','Guides awaiting coordinates')} · ${unmapped.length}</summary>
      <ul>${unmapped.map(p=>`<li><a href="${esc(href('atlas',{place:p.id}))}">${esc(label(p.name))}</a></li>`).join('')}</ul></details>`:'';
    const legend=`<fieldset class="pm-legend"><legend>${t('地图图层','Map layers')}</legend>
      ${layer('guides',guidesOn,t('精选指南','Field guides'),guides.length)}
      ${layer('survey',surveyOn,t('旅游局调查点','Tourist Board survey'),survey.length)}
      <p>${season?t('季节筛选仅用于精选指南。调查点保留原调查的准入记录。','Season filters apply to field guides. Survey records retain their original access classifications.'):t('数字表示聚合的标记数，点开可放大或选择地点。调查点保留原调查的准入记录。','Numbers count map markers. Select a group to zoom in or choose a place. Survey records show their original access classifications.')}</p>${pending}</fieldset>`;
    const filters=['q','region','category','access','source','saved'].filter(k=>params.has(k));
    const filterNote=filters.length?`<p>${t('正在显示点位查询的筛选结果。','Showing filtered place-finder results.')} <a href="#map">${t('清除筛选','Clear filters')}</a></p>`:'';
    if (selection) {
      const close=`<a class="pm-clear" href="${esc(change({place:'',entry:''}))}">${t('取消选中','Clear selection')}</a>`;
      const content=selectedRow?(selection.type==='place'?detail(selectedRow,true):inventory(selection.id)):
        `<p>${t('未找到这个地点，请重新查询。','This place is unavailable. Try the place finder.')}</p>`;
      const missing=selectedRow && !displayed?`<p role="status">${hasCoords(selectedRow)?t('当前筛选或图层未显示此点。','The current filters or layers hide this place.'):t('该地点暂无已核实的地图坐标。','This place has no verified map coordinates.')}</p>`:'';
      panel.innerHTML=`<section class="pm-selection" data-pm-selection="${esc(selection.id)}"><div class="pm-panel-head"><span class="pm-eyebrow">${selection.type==='place'?t('地点指南','Field guide'):t('旅游局调查记录','Tourist Board survey record')}</span>${close}</div>
        ${missing}${content}</section>${filterNote}${legend}`;
    } else {
      const featured=['skogafoss','hafnarholmi','godafoss','hallgrimskirkja'];
      const preferred=featured.map(id=>visibleGuides.find(p=>p.id===id)).filter(Boolean);
      const picks=[...new Set([...preferred,...visibleGuides])].slice(0,4);
      const list=picks.map(p=>`<li><a href="${esc(change({place:p.id,entry:''}))}"><strong>${esc(label(p.name))}</strong><small>${esc([p.localName!==label(p.name) && p.localName,regionName(p.regionId)].filter(Boolean).join(' · '))}</small></a></li>`).join('');
      panel.innerHTML=`${legend}${filterNote}${list?`<div class="pm-panel-body"><h2>${t('在地图上探索','Explore on the map')}</h2><ul class="pm-list">${list}</ul></div>`:''}
        ${!visibleGuides.length && !visibleRecords.length?`<p role="status">${t('当前没有可显示的标记。可切换图层、季节或打开点位查询。','No markers are visible. Change layers or season, or open the place finder.')}</p>`:''}`;
    }
    const credits = document.createElement('button');
    credits.type = 'button';
    credits.className = 'pm-credits';
    credits.textContent = t('来源与许可','Sources and licenses');
    credits.addEventListener('click', () => document.querySelector('#pocket-credits').showModal());
    panel.append(credits);
    for (const input of panel.querySelectorAll('[data-pm-layer]')) {
      input.addEventListener('change',()=>{
        const guides=panel.querySelector('[data-pm-layer="guides"]').checked;
        const survey=panel.querySelector('[data-pm-layer="survey"]').checked;
        const next=guides && survey?'':guides?'guides':survey?'survey':'none';
        location.hash=change({layers:next,place:guides?params.get('place'):'',entry:survey?params.get('entry'):''});
      });
    }
    if (focusLayer) panel.querySelector(`[data-pm-layer="${focusLayer}"]`)?.focus({preventScroll:true});
    const state={points:visibleGuides,records:visibleRecords,selected:displayed?selection:null};
    if (fresh) map=window.ICELAND_PUBLIC_MAP.mount(body.querySelector('#pm-map'),{lang,...state,view,
      fitResults:layers==='guides' && (filters.length>0 || !!season),
      onSelect:(type,id)=>{
        const next=new URLSearchParams(location.hash.split('?')[1]);
        next.delete('place');next.delete('entry');next.delete('weather');next.set(type,id);
        location.hash=href('map',next);
      },
      onView:current=>{view=current;}
    });
    else map.update(state);
    const key=selection?selection.type+':'+selection.id:'';
    const weatherOpen=params.get('weather')==='1';
    const host=body.querySelector('[data-pm-weather-host]'), toggle=body.querySelector('[data-pm-weather]');
    toggle.setAttribute('aria-expanded',String(weatherOpen));
    toggle.onclick=()=>{location.hash=change({weather:weatherOpen?'':'1'});};
    panel.hidden=weatherOpen;
    host.hidden=!weatherOpen;
    if (weatherPanel && (!weatherOpen || weatherOrigin!==key)) {
      weatherPanel.destroy();
      weatherPanel=null;
      map.locateWeather(null);
    }
    if (weatherOpen && !weatherPanel) {
      weatherOrigin=key;
      weatherPanel=window.ICELAND_WEATHER_PANEL.attach(host,{lang,
        center:hasCoords(selectedRow || {})?{name:label(selectedRow.name),lat:selectedRow.lat,lng:selectedRow.lng}:null,
        onClose:()=>{
          toggle.click();
          toggle.focus({preventScroll:true});
          if (matchMedia('(max-width:800px)').matches) toggle.scrollIntoView({block:'nearest'});
        },
        onLocate:station=>{
          map.locateWeather(station);
          if (matchMedia('(max-width:800px)').matches) body.closest('#explore-dialog').scrollTop=0;
        }});
      host.querySelector('#wx-title')?.focus({preventScroll:true});
      if (matchMedia('(max-width:800px)').matches) host.scrollIntoView({block:'start'});
    }
    if (!weatherOpen && key!==selectionKey) {
      panel.scrollTop=0;
      if (key && !fresh) {
        const title=panel.querySelector('#pm-place-title');
        if (title) {title.tabIndex=-1;title.focus({preventScroll:true});}
        if (matchMedia('(max-width:800px)').matches) panel.querySelector('.pm-panel-head')?.scrollIntoView({block:'nearest'});
      }
      if (!key && selectionKey && !fresh && matchMedia('(max-width:800px)').matches) body.closest('#explore-dialog').scrollTop=0;
    }
    selectionKey=key;
  }
  window.ICELAND_MAP_PAGE={render,unmount,getView:()=>view,setView:value=>{view=value;}};
})();
