import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {bundleLedger} from '../ledger/bundle.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replace(/\r\n?/g, '\n');
const json = path => JSON.parse(read('data/' + path));
const globals = {
  ICELAND_ATLAS: {...json('catalog.json'), points:json('places.json')},
  ICELAND_CITYWALK: json('citywalk.json'),
  ICELAND_OFFICIAL_INVENTORY: json('inventory.json'),
  ICELAND_GEO: {land:json('land.geojson'), roads:json('roads.geojson')}
};

function script(contents, filename) {
  new Script(contents, {filename});
  return '<script>\n' + contents.replace(/<\/script/gi, '<\\/script') + '\n</script>';
}

function fill(template, marker, content) {
  if (template.split(marker).length !== 2) throw new Error('Expected one template marker ' + marker);
  return template.replace(marker, () => content);
}

const icon = read('assets/favicon.svg').trim();
const styleSheets = ['explore.css','public-map.css','public-map-cartography.css','weather-panel.css'];
const leafletCss = read('assets/vendor/leaflet.css').replace(/url\(images\/[^)]+\)/g, 'none');
const styles = [
  '<link rel="icon" href="data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64') + '">',
  '<style>\n' + leafletCss + '\n</style>',
  ...styleSheets.map(file => '<style>\n' + read('assets/' + file) + '\n</style>')
].join('\n');

const license = read('assets/vendor/leaflet-LICENSE.txt');
const leaflet = read('assets/vendor/leaflet.js').replace(/^\/\/# sourceMappingURL=.*$/gm, '');
const sources = ['explore-contributions.js','explore-walks.js','explore-inventory.js','public-map.js',
  'weather-data.js','weather-plan.js','weather-panel.js','explore-map-page.js','explore.js'];
const data = Object.entries(globals).map(([key, value]) =>
  'window.' + key + '=' + JSON.stringify(value).replace(/</g, '\\u003c') + ';').join('\n');
const ledger = script(bundleLedger(), 'ledger.js');
const runtime = [
  script('/*\n' + license + '\n*/\n' + leaflet, 'leaflet.js'),
  script(data, 'data.js'),
  ...sources.map(file => script(read('assets/' + file), file)),
  ledger
].join('\n');

let atlas = fill(read('atlas.html'), '<!-- public-styles -->', styles);
atlas = fill(atlas, '<!-- public-runtime -->', runtime);
const notices = [read('THIRD_PARTY.md'), read('LICENSE'), read('assets/vendor/leaflet-LICENSE.txt'), read('ledger/LICENSE')].join('\n\n');
atlas = fill(atlas, '<!-- license-notices -->', notices.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
atlas = fill(atlas, '<!-- pocket-icon -->', icon.replace('<svg ', '<svg width="34" height="34" aria-hidden="true" focusable="false" '));
mkdirSync(new URL('dist/', root), {recursive:true});
writeFileSync(new URL('dist/index.html', root), atlas);
writeFileSync(new URL('dist/iceland-aa-ledger.html', root), fill(read('ledger/standalone.html'), '<!-- standalone-ledger -->', ledger));
console.log('Built dist/index.html and dist/iceland-aa-ledger.html');
