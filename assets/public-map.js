(() => {
  'use strict';

  const island = [[63.25, -24.65], [66.6, -13.4]];
  // Broad landscape names give way to town names as the reader zooms in.
  const labels = [
    [66.03, -22.65, '西峡湾', 'Westfjords', 'region', 0, 8.25],
    [65.83, -18.55, '北部', 'North Iceland', 'region', 0, 7.5],
    [65.05, -14.7, '东峡湾', 'Eastfjords', 'region', 0, 8.25],
    [64.83, -18.63, '中央高地', 'Central Highlands', 'region', 0, 9.25],
    [64.42, -16.85, '瓦特纳冰川', 'Vatnajökull', 'region', 0, 9.75],
    [63.86, -19.84, '南部', 'South Iceland', 'region', 0, 7.5],
    [64.87, -23.05, '斯奈山半岛', 'Snæfellsnes', 'region', 6.25, 9.25],
    [65.44, -24.58, '丹麦海峡', 'Denmark Strait', 'sea', 0, 7.5],
    [63.43, -17.9, '北大西洋', 'North Atlantic', 'sea', 0, 7.75],
    [64.1466, -21.9426, '雷克雅未克', 'Reykjavík', 'town', 0, 17],
    [65.6839, -18.1105, '阿克雷里', 'Akureyri', 'town', 5.5, 17],
    [66.0755, -23.124, '伊萨菲厄泽', 'Ísafjörður', 'town', 6.25, 17],
    [65.2669, -14.3948, '埃伊尔斯塔济', 'Egilsstaðir', 'town', 6.75, 17],
    [64.2539, -15.2082, '赫本', 'Höfn', 'town', 6.25, 17],
    [63.4186, -19.006, '维克', 'Vík', 'town', 6.5, 17],
    [64.111, -21.908, '科帕沃于尔', 'Kópavogur', 'town', 10, 17],
    [63.9998, -22.5542, '凯夫拉维克', 'Keflavík', 'town', 7.75, 17],
    [63.933, -20.997, '塞尔福斯', 'Selfoss', 'town', 7.75, 17],
    [64.54, -21.92, '博尔加内斯', 'Borgarnes', 'town', 7.75, 17],
    [66.045, -17.34, '胡萨维克', 'Húsavík', 'town', 7.75, 17],
    [65.263, -14.008, '塞济斯菲厄泽', 'Seyðisfjörður', 'town', 8.25, 17],
    [65.073, -22.73, '斯蒂基斯霍尔米', 'Stykkishólmur', 'town', 7.75, 17]
  ];

  function located(row) {
    return row && Number.isFinite(row.lat) && Math.abs(row.lat) <= 85 &&
      Number.isFinite(row.lng) && Math.abs(row.lng) <= 180;
  }

  function span(text, className) {
    const element = document.createElement('span');
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function mount(element, options) {
    const L = window.L, geo = window.ICELAND_GEO;
    const en = options.lang === 'en', t = (zh, english) => en ? english : zh;
    element.classList.add('pm-cartography');
    const map = L.map(element, {
      minZoom:3, maxZoom:17, zoomSnap:.25, zoomDelta:1,
      zoomControl:false, zoomAnimation:false, markerZoomAnimation:false
    });
    L.control.zoom({
      zoomInTitle:t('放大地图', 'Zoom in'), zoomOutTitle:t('缩小地图', 'Zoom out')
    }).addTo(map);
    L.control.scale({imperial:false, maxWidth:76}).addTo(map);
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('<a href="https://www.naturalearthdata.com/">Natural Earth</a> · <a href="https://www.vegagerdin.is/">Vegagerðin · Vegir · 2026-10-26</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>');

    L.geoJSON(geo.land, {interactive:false, style:{
      color:'#859d8e', weight:1.2, fillColor:'#edf0dc', fillOpacity:1
    }}).addTo(map);
    L.geoJSON(geo.roads, {interactive:false, style(feature) {
      const kind = feature.properties.kind;
      if (kind === 'ring') return {color:'#b18351', weight:2.1, opacity:.92};
      if (kind === 'highland') return {color:'#9a926a', weight:1.3, dashArray:'4 4'};
      return {color:'#b9a98c', weight:1.35};
    }}).addTo(map);

    const labelPane = map.createPane('pmGeographicLabels');
    labelPane.style.zIndex = '430';
    labelPane.style.pointerEvents = 'none';
    const captions = L.layerGroup().addTo(map), markers = L.layerGroup().addTo(map);
    const captionLayers = labels.map(([lat, lng, zh, english, kind, min, max]) => {
      const title = span(t(zh, english), 'pm-geo-caption pm-geo-' + kind);
      const icon = L.divIcon({className:'pm-label-anchor', html:title, iconSize:[0, 0]});
      const marker = L.marker([lat, lng], {
        icon, pane:'pmGeographicLabels', interactive:false, keyboard:false, alt:''
      });
      return {marker, min, max};
    });

    let places = [], entries = [], all = [], selected = options.selected || null;
    let mapClick = null, destroyed = false, picker = null;
    let followIsland = false, resizing = false, creditsSurvey = false;
    const surveyCredit = '<a href="https://www.ferdamalastofa.is/is/gogn/landupplysingar-kortagogn/">Byggt á gögnum frá Ferðamálastofu.</a>';
    const keyOf = item => item ? item.type + ':' + item.id : '';

    function replaceRows(points, records) {
      if (points) places = points.filter(located).map(row => ({
        type:'place', id:row.id, lat:row.lat, lng:row.lng,
        name:typeof row.name === 'string' ? row.name : row.name?.[en ? 'en' : 'zh'] || row.localName || String(row.id)
      }));
      if (records) entries = records.filter(located).map(row => ({
        type:'entry', id:row.id, lat:row.lat, lng:row.lng, name:row.name || String(row.id)
      }));
      all = [...places, ...entries];
      if (creditsSurvey !== !!entries.length) {
        creditsSurvey = !!entries.length;
        if (creditsSurvey) map.attributionControl.addAttribution(surveyCredit);
        else map.attributionControl.removeAttribution(surveyCredit);
      }
      element.dataset.pmPlaces = String(places.length);
      element.dataset.pmEntries = String(entries.length);
    }

    function pick(item) {
      mapClick = keyOf(item);
      if (picker) map.closePopup(picker);
      options.onSelect?.(item.type, item.id);
    }

    function drawMarker(coords, icon, title, onClick, zIndex = 0) {
      const marker = L.marker(coords, {icon, title, alt:title, zIndexOffset:zIndex}).addTo(markers);
      marker.bindTooltip(span(title), {direction:'top', offset:[0, -9]});
      const node = marker.getElement();
      node.setAttribute('aria-label', title);
      marker.on('click', onClick);
      // Leaflet's keyboard handler activates markers on Enter.
      node.addEventListener('keydown', event => {
        if (event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        onClick();
      });
      return node;
    }

    function single(item, active) {
      const icon = L.divIcon({
        className:'pm-point-icon pm-' + item.type + (active ? ' pm-current' : ''),
        html:span('', 'pm-point-glyph'), iconSize:[28, 28], iconAnchor:[14, 14]
      });
      const node = drawMarker([item.lat, item.lng], icon, item.name, () => pick(item), active ? 3000 : 100);
      node.setAttribute('data-pm-' + item.type, item.id);
      if (active) node.setAttribute('aria-current', 'true');
    }

    function openGroup(group, coords) {
      const bounds = L.latLngBounds(group.map(item => [item.lat, item.lng]));
      const samePosition = bounds.getSouthWest().equals(bounds.getNorthEast());
      if (!samePosition && map.getZoom() < map.getMaxZoom()) {
        const zoom = Math.min(map.getMaxZoom(), Math.max(map.getZoom() + 1, map.getBoundsZoom(bounds, false, L.point(90, 90))));
        map.setView(bounds.getCenter(), zoom, {animate:false});
        element.focus({preventScroll:true});
        return;
      }
      const list = document.createElement('div');
      list.className = 'pm-coincident-list';
      list.append(span(t('选择地点', 'Choose a place'), 'pm-coincident-title'));
      for (const item of group) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pm-coincident-option pm-' + item.type;
        button.setAttribute('data-pm-' + item.type, item.id);
        button.append(span('', 'pm-list-glyph'), span(item.name));
        button.addEventListener('click', () => pick(item));
        list.append(button);
      }
      picker = L.popup({className:'pm-picker', maxWidth:235, offset:[0, -10], autoPanPadding:[24, 24]})
        .setLatLng(coords).setContent(list).openOn(map);
      list.querySelector('button').focus({preventScroll:true});
    }

    function cluster(group, coords, offset) {
      const count = group.length;
      const featured = group.reduce((n, item) => n + Number(item.type === 'place'), 0);
      const kind = !featured ? 'entry' : featured === count ? 'place' : 'mixed';
      const size = count < 10 ? 27 : count < 100 ? 32 : 38;
      const title = en
        ? count + ' places (' + featured + ' featured, ' + (count - featured) + ' inventory)'
        : count + ' 个地点（精选 ' + featured + '，调查名录 ' + (count - featured) + '）';
      const icon = L.divIcon({className:'pm-cluster-icon pm-cluster-' + kind,
        html:span(String(count)), iconSize:[size, size], iconAnchor:[size / 2 - offset, size / 2]});
      const node = drawMarker(coords, icon, title, () => openGroup(group, coords));
      node.setAttribute('data-pm-cluster', count);
    }

    function render() {
      const zoom = map.getZoom(), size = map.getSize();
      element.dataset.pmZoom = String(zoom);
      for (const {marker, min, max} of captionLayers) {
        if (zoom >= min && zoom <= max) {
          if (!captions.hasLayer(marker)) captions.addLayer(marker);
        } else if (captions.hasLayer(marker)) captions.removeLayer(marker);
      }
      markers.clearLayers();
      // Project to a fixed world grid so dragging doesn't change local membership.
      const cell = zoom < 7 ? 96 : zoom < 8 ? 76 : zoom < 9 ? 60 : 40;
      const groups = new Map(), viewport = map.getPixelBounds();
      const selectedKey = keyOf(selected);
      for (const item of all) {
        const pixel = map.project([item.lat, item.lng], zoom);
        const x = pixel.x - viewport.min.x, y = pixel.y - viewport.min.y;
        if (x < -cell || x > size.x + cell || y < -cell || y > size.y + cell) continue;
        const key = Math.floor(pixel.x / cell) + ',' + Math.floor(pixel.y / cell);
        let group = groups.get(key);
        if (!group) {
          group = {items:[], x:0, y:0, active:null};
          groups.set(key, group);
        }
        group.items.push(item);
        group.x += pixel.x;
        group.y += pixel.y;
        if (keyOf(item) === selectedKey) group.active = item;
      }
      for (const group of groups.values()) {
        const count = group.items.length;
        if (count === 1) {
          single(group.items[0], !!group.active);
          continue;
        }
        const center = L.point(group.x / count, group.y / count);
        // Leave both targets reachable when a chosen place shares a cluster.
        const distance = group.active && center.distanceTo(map.project([group.active.lat, group.active.lng], zoom));
        cluster(group.items, map.unproject(center, zoom), group.active && distance < 26 ? 28 : 0);
        if (group.active) single(group.active, true);
      }
    }

    function reset() {
      if (picker) map.closePopup(picker);
      const size = map.getSize();
      const padding = Math.max(12, Math.min(38, Math.round(Math.min(size.x, size.y) * .065)));
      map.fitBounds(island, {padding:[padding, padding], animate:false});
      followIsland = true;
    }

    function focus(item) {
      const zoom = Math.max(map.getZoom() || 0, 10);
      map.setView([item.lat, item.lng], zoom, {animate:false});
    }

    function update(next) {
      if (destroyed) return;
      const previous = keyOf(selected);
      if (next.points || next.records) replaceRows(next.points, next.records);
      if ('selected' in next) selected = next.selected;
      if (picker) map.closePopup(picker);
      const current = keyOf(selected);
      if (current && current !== previous && current !== mapClick) {
        const item = all.find(candidate => keyOf(candidate) === current);
        if (item) focus(item);
      }
      mapClick = null;
      render();
    }

    function reportView() {
      render();
      const center = map.getCenter();
      options.onView?.({lat:center.lat, lng:center.lng, zoom:map.getZoom()});
    }
    map.on('popupclose', () => { picker = null; });
    replaceRows(options.points, options.records);
    const initial = selected && all.find(item => keyOf(item) === keyOf(selected));
    if (initial) focus(initial);
    else if (!selected && options.fitResults && all.length) {
      map.fitBounds(L.latLngBounds(all.map(item => [item.lat, item.lng])), {
        padding:[32, 32], maxZoom:11, animate:false
      });
    }
    else if (located(options.view) && Number.isFinite(options.view.zoom)) {
      map.setView([options.view.lat, options.view.lng], options.view.zoom, {animate:false});
    } else reset();
    // Initial setView fires moveend before Leaflet attaches pending layer groups.
    reportView();
    map.on('moveend', () => {
      if (!resizing) followIsland = false;
      reportView();
    });

    let width = element.clientWidth, height = element.clientHeight;
    const observer = new ResizeObserver(() => {
      if (destroyed || !element.clientWidth || !element.clientHeight ||
          width === element.clientWidth && height === element.clientHeight) return;
      width = element.clientWidth;
      height = element.clientHeight;
      resizing = true;
      map.invalidateSize({animate:false});
      if (followIsland) reset();
      resizing = false;
    });
    observer.observe(element);
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      observer.disconnect();
      map.off('moveend');
      map.remove();
      element.classList.remove('pm-cartography');
      for (const key of ['pmZoom', 'pmPlaces', 'pmEntries']) delete element.dataset[key];
    }
    let weatherMarker;
    function locateWeather(station) {
      weatherMarker?.remove();
      weatherMarker=null;
      if (!located(station)) return;
      const name=station.name?.[en?'en':'zh'] || station.name;
      const title=t('气象站','Forecast station')+' · '+name;
      const icon=L.divIcon({className:'pm-weather-marker',html:span('☁'),iconSize:[32,32],iconAnchor:[16,16]});
      weatherMarker=L.marker([station.lat,station.lng],{icon,title,alt:title,zIndexOffset:5000}).addTo(map);
      weatherMarker.getElement().dataset.pmWeatherStation=station.id;
      weatherMarker.bindTooltip(span(title),{permanent:true,direction:'bottom',offset:[0,12]});
      map.setView([station.lat,station.lng],9,{animate:false});
    }
    return {update,reset,destroy,locateWeather};
  }

  window.ICELAND_PUBLIC_MAP = {mount};
})();
