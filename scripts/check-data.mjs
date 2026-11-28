import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = file => JSON.parse(readFileSync(new URL('../data/' + file, import.meta.url), 'utf8'));
const catalog = read('catalog.json'), places = read('places.json'), walks = read('citywalk.json'), inventory = read('inventory.json');
const seasons = ['spring','summer','autumn','winter'];

function text(value, label) {
  assert.ok(typeof value === 'string' && value.trim(), label + ' needs text');
}
function bilingual(value, label) {
  for (const lang of ['zh','en']) text(value?.[lang], label + '.' + lang);
}
function date(value, label) {
  assert.match(value || '', /^\d{4}-\d{2}-\d{2}$/, label);
  assert.equal(new Date(value + 'T12:00Z').toISOString().slice(0,10), value, label);
}
function url(value, label) {
  const u = new URL(value);
  assert.ok(u.protocol === 'https:' && !u.username && !u.password, label + ' needs a public HTTPS source');
}
function ids(rows, label) {
  assert.ok(Array.isArray(rows) && rows.length, label);
  const found = new Set();
  for (const row of rows) {
    text(row.id, label + ' ID');
    assert.ok(!found.has(row.id), 'Duplicate ' + label + ' ID ' + row.id);
    found.add(row.id);
  }
  return found;
}
function coordinates(lng, lat, label) {
  assert.ok(Number.isFinite(lat) && lat >= 63 && lat <= 68 && Number.isFinite(lng) && lng >= -25 && lng <= -12, label + ' needs Icelandic coordinates');
}
function source(s) {
  url(s.url, 'Source ' + s.id);
  if (typeof s.title === 'string') text(s.title, s.url);
  else bilingual(s.title, s.url);
  text(s.kind, s.url);
  if (s.checked) date(s.checked, s.url);
}
function minutes(range, label) {
  assert.ok(range?.length === 2 && range.every(n => Number.isInteger(n) && n >= 0) && range[1] >= range[0], label);
}

date(catalog.checked, 'Catalogue review date');
const regionIds = ids(catalog.regions, 'region');
for (const region of catalog.regions) {bilingual(region.name, region.id); url(region.url, region.id);}
for (const season of seasons) bilingual(catalog.seasonLabels[season], season);
for (const [id, name] of Object.entries(catalog.statusLabels)) bilingual(name, id);
catalog.sources.forEach(source);
const placeIds = ids(places, 'place');
for (const p of places) {
  bilingual(p.name, p.id); bilingual(p.summary, p.id); text(p.localName, p.id);
  if (p.visit) bilingual(p.visit, p.id);
  assert.ok(regionIds.has(p.regionId), p.id + ' region');
  if (p.lat != null || p.lng != null) coordinates(p.lng, p.lat, p.id);
  assert.ok(p.sources.length, p.id + ' needs provenance');
  p.sources.forEach(source);
  for (const season of seasons) {
    const item = p.seasons[season], label = p.id + ' ' + season;
    assert.ok(item && Object.hasOwn(catalog.statusLabels, item.status), label);
    bilingual(item.note, label);
    if (item.status !== 'unknown' || item.url || item.checked) {url(item.url, label); date(item.checked, label);}
  }
  for (const d of p.discoveries || []) {
    text(d.author, p.id); bilingual(d.note, p.id); url(d.url, p.id); date(d.checked, p.id);
  }
}

date(walks.checked, 'Citywalk review date');
const sourceIds = ids(walks.sources, 'walking source'), stopIds = ids(walks.stops, 'walking stop');
walks.sources.forEach(source);
ids(walks.routes, 'walking route');
for (const row of [...walks.stops, ...walks.routes]) {
  for (const key of ['name','summary','check']) bilingual(row[key], row.id);
  assert.ok(row.sourceIds.length && row.sourceIds.every(key => sourceIds.has(key)), row.id + ' source references');
}
for (const stop of walks.stops) {
  coordinates(stop.lng, stop.lat, stop.id); minutes(stop.minutes, stop.id);
  if (stop.placeId) assert.ok(placeIds.has(stop.placeId), stop.id + ' links to a missing place');
  if (stop.yearRoundSourceId) assert.ok(stop.sourceIds.includes(stop.yearRoundSourceId), stop.id + ' year-round source');
}
for (const route of walks.routes) {
  assert.ok(route.stopIds.length >= 2 && route.stopIds.every(id => stopIds.has(id)), route.id + ' stop references');
  for (const key of ['start','finish','shorten']) bilingual(route[key], route.id + ' ' + key);
  minutes(route.walkMinutes, route.id); minutes(route.visitMinutes, route.id);
}

date(inventory.checked, 'Tourist Board inventory date');
for (const key of ['sourceUrl','sourcePage','downloadPage','termsUrl','fieldGuide']) url(inventory[key], key);
assert.equal(inventory.attribution, 'Byggt á gögnum frá Ferðamálastofu.');
ids(inventory.records, 'survey record');
assert.equal(inventory.stats.unique, inventory.records.length, 'Published inventory totals');
const accessStatuses = new Set(['unrestricted','seasonal','permission','prohibited','unknown']);
for (const row of inventory.records) {
  coordinates(row.lng, row.lat, row.id);
  for (const key of ['name','region','category']) text(row[key], row.id);
  assert.ok(accessStatuses.has(row.access), row.id + ' access classification');
}

for (const layer of ['land','roads']) {
  const collection = read(layer + '.geojson');
  assert.equal(collection.type, 'FeatureCollection'); assert.ok(collection.features.length);
  for (const feature of collection.features) {
    assert.equal(feature.type, 'Feature');
    text(feature.properties.source, layer + ' provenance');
    const {type, coordinates:coords} = feature.geometry;
    const permitted = layer === 'land' ? ['Polygon','MultiPolygon'] : ['LineString','MultiLineString'];
    assert.ok(permitted.includes(type), layer + ' unexpected geometry ' + type);
    const lines = type === 'MultiPolygon' ? coords.flat() : type === 'LineString' ? [coords] : coords;
    assert.ok(lines.length);
    for (const line of lines) {
      assert.ok(line.length >= (layer === 'land' ? 4 : 2), layer + ' incomplete geometry');
      if (layer === 'land') assert.deepEqual(line[0], line.at(-1), 'Unclosed land polygon');
      for (const [lng, lat] of line) coordinates(lng, lat, layer);
    }
  }
}
const mapIds = new Set([...placeIds, ...walks.stops.map(stop => stop.placeId || stop.id)]);
console.log(`Validated ${places.length} guides, ${walks.stops.length} stops (${mapIds.size} distinct places), ${walks.routes.length} walks, ${inventory.records.length} survey records and both GeoJSON layers.`);
