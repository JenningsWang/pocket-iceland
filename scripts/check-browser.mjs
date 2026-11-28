import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {checkLedger} from '../ledger/tests/browser.mjs';

const atlas = new URL('../dist/index.html', import.meta.url);
const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || 'chrome'});

async function checkAtlas() {
  const context = await browser.newContext({viewport:{width:320,height:800}, offline:true});
  const page = await context.newPage(), errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {if (/^https?:/.test(request.url())) requests.push(request.url());});
  try {
    await page.goto(atlas.href + '?lang=en');
    const map = page.locator('#pm-map');
    await map.locator('.leaflet-marker-icon').first().waitFor();
    const counts = await page.evaluate(() => ({
      places:new Set([...ICELAND_ATLAS.points.map(p => p.id), ...ICELAND_CITYWALK.stops.map(p => p.placeId || p.id)]).size,
      entries:ICELAND_OFFICIAL_INVENTORY.records.length
    }));
    assert.equal(await map.getAttribute('data-pm-places'), String(counts.places));
    assert.equal(await map.getAttribute('data-pm-entries'), String(counts.entries));
    const checkWidth = async () => assert.equal(await page.locator('#explore-dialog').evaluate(el => el.scrollWidth), page.viewportSize().width);
    await checkWidth();
    await page.locator('.pm-credits').click();
    await page.locator('#pocket-credits[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[data-pm-weather]').click();
    await page.locator('[data-wx-state="idle"]').waitFor();
    assert.deepEqual(requests, []);
    await page.locator('[data-wx-refresh]').click();
    await page.locator('[data-wx-state="error"]').waitFor();
    assert.equal(requests.length, 1);
    assert.equal(new URL(requests[0]).hostname, 'xmlweather.vedur.is');
    await page.locator('[data-wx-close]').click();
    await page.locator('[data-ex-mode="atlas"]').click();
    await page.locator('#ex-search').fill('skogafoss');
    await page.locator('[data-ex-row="skogafoss"]').waitFor();
    await page.locator('[data-ex-save="skogafoss"]').click();
    assert.equal(await page.locator('[data-ex-save="skogafoss"]').getAttribute('aria-pressed'), 'true');
    const csv = page.waitForEvent('download');
    await page.locator('[data-ex-export]').click();
    assert.match(await readFile(await (await csv).path(), 'utf8'), /skogafoss/);
    await page.locator('[data-ex-row="skogafoss"] .ex-place-name').click();
    await page.locator('[data-pm-locate]').click();
    await page.locator('[data-pm-selection="skogafoss"]').waitFor();
    await page.locator('[data-ex-lang]').click();
    await page.locator('html[lang="zh-CN"]').waitFor({state:'attached'});
    await page.locator('[data-pm-selection="skogafoss"]').waitFor();
    await page.setViewportSize({width:390,height:800});
    assert.equal(await page.title(), '掌上冰岛计划'); await checkWidth();

    await page.locator('[data-ex-mode="walks"]').click();
    await page.locator('[data-walk-route] .ex-actions a').first().click();
    const visited = page.locator('[data-walk-visit]').first();
    await visited.click();
    await page.reload();
    assert.equal(await visited.getAttribute('aria-pressed'), 'true');
    await page.locator('a[href*="view=map"]').first().click();
    await page.locator('#ex-map .ex-pin').first().waitFor();

    await page.locator('[data-ex-mode="atlas"]').click();
    await page.locator('.ex-collections a[href="#inventory"]').click();
    const input = page.locator('[data-inventory-search]');
    const record = await page.evaluate(() => ICELAND_OFFICIAL_INVENTORY.records.find(r => r.access === 'unrestricted').id);
    await input.fill(record);
    await page.locator('[data-inventory-row] .ex-place-name').first().click();
    await page.locator('[data-inventory-contribute]').click();
    const form = page.locator('[data-explore-draft-form]');
    for (const [key,value] of Object.entries({name:'Example local stop', summary:'Example visit', evidence:'Field observation', checks:'Check opening hours.', author:'Example traveller', visited:'2026-10-01'})) {
      await form.locator('[name="' + key + '"]').fill(value);
    }
    for (const [key,value] of Object.entries({regionId:'capital',category:'culture',sourceType:'firsthand',rights:'original'})) {
      await form.locator('[name="' + key + '"]').selectOption(value);
    }
    await form.locator('[name="seasons"][value="autumn"]').check();
    await form.locator('[type="submit"]').click();
    const button = page.locator('[data-ex-draft-action="export"]');
    await button.waitFor();
    await page.reload();
    const draft = page.waitForEvent('download');
    await button.click();
    const data = JSON.parse(await readFile(await (await draft).path(), 'utf8'));
    assert.equal(data.drafts[0].name, 'Example local stop');
    assert.equal(data.drafts[0].inventoryId, record);
    assert.equal(requests.length, 1);
    assert.deepEqual(errors, []);
  } finally {await context.close();}
}

async function checkWeather() {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date('2031-06-20T10:00:00Z'));
    const fixture = '<forecasts><station id="1" valid="1"><atime>2031-06-20 06:00:00</atime><forecast><ftime>2031-06-20 12:00:00</ftime><N>5</N><R>0</R><F>3</F><FG>5</FG><T>12</T><W>Clear sky</W></forecast></station></forecasts>';
    let calls = 0;
    await context.route(/^https?:/, route => {
      assert.equal(new URL(route.request().url()).hostname, 'xmlweather.vedur.is');
      calls++;
      return route.fulfill({contentType:'application/xml', body:fixture, headers:{'Access-Control-Allow-Origin':'*'}});
    });
    await page.goto(atlas.href + '?lang=en#map?weather=1');
    await page.locator('[data-wx-state="idle"]').waitFor();
    assert.equal(calls, 0);
    await page.locator('[data-wx-refresh]').click();
    await page.locator('[data-wx-state="live"]').waitFor();
    await page.locator('[data-wx-row="1"][data-wx-status="candidate"]').waitFor();
    assert.equal(calls, 1);
    await page.reload();
    await page.locator('[data-wx-state="cached"]').waitFor();
    assert.equal(calls, 1);
  } finally {await context.close();}
}

try {
  await checkAtlas();
  await checkWeather();
  await checkLedger(browser, atlas.href);
  console.log('Browser checks passed for the offline atlas, language, station forecasts, draft exports and standalone ledger.');
} finally {await browser.close();}
