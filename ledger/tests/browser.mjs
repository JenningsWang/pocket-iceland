import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import core from '../src/core.js';

// Exercise the public UI with the browser supplied by the project's test runner.
export async function checkLedger(browser,atlasUrl) {
  const atlas=new URL(atlasUrl), standalone=new URL('iceland-aa-ledger.html',atlas);
  atlas.searchParams.set('lang','en');
  atlas.hash='atlas';
  const offline=atlas.protocol==='file:';
  const context=await browser.newContext({offline,viewport:{width:offline?360:1280,height:844}});
  const errors=[],unexpected=[];
  const allowed=new Set([atlas.pathname,standalone.pathname]);
  try {
    await context.route(/^https?:/,route=>{
      const target=new URL(route.request().url());
      if (!offline && target.origin===atlas.origin && allowed.has(target.pathname)) return route.continue();
      unexpected.push(target.href);return route.abort();
    });
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    await page.clock.setFixedTime(new Date('2031-03-14T15:10:00Z'));
    await page.goto(atlas.href);
    const trigger=page.locator('[data-aa-open]'), dialog=page.locator('#iceland-aa-ledger-host dialog');
    const tab=view=>dialog.locator('[data-aa-action="tab"][data-view="'+view+'"]');
    const action=key=>dialog.locator('[data-aa-action="'+key+'"]');
    const storageKey='pocket-iceland-aa-v1';
    await trigger.click();
    await dialog.locator('#aa-add-person').waitFor();
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),storageKey),null);
    await action('demo').click();
    await action('exit-demo').click();
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),storageKey),null,'Demo must not populate the reader’s ledger');
    for (const name of ['Traveller A','Traveller B']) {
      const form=dialog.locator('#aa-add-person');
      await form.locator('[name="name"]').fill(name);
      await form.locator('[type="submit"]').click();
      await dialog.locator('[data-aa-rename] [value="'+name+'"]').waitFor();
    }
    await tab('summary').click();
    await action('new-expense').first().click();
    await dialog.locator('#aa-title-input').fill('Shared lunch');
    await dialog.locator('#aa-amount').fill('12.34');
    assert.equal(await dialog.locator('#aa-date').inputValue(),'2031-03-14');
    assert.equal(await dialog.locator('#aa-place').inputValue(),'');
    if (offline) {
      await action('language').click();
      await page.locator('html[lang="zh-CN"]').waitFor({state:'attached'});
      assert.equal(await dialog.locator('#aa-title-input').inputValue(),'Shared lunch');
      await action('language').click();
      await page.locator('html[lang="en"]').waitFor({state:'attached'});
      assert.equal(await dialog.locator('#aa-amount').inputValue(),'12.34');
    }
    await dialog.locator('#aa-expense-form [type="submit"]').click();
    await dialog.locator('.entry',{hasText:'Shared lunch'}).waitFor();
    await dialog.locator('[data-aa-filter="day"]').selectOption('2031-03-14');
    await tab('people').click();
    const nextReceipt=page.waitForEvent('download');
    await dialog.locator('.backup-controls [data-aa-action="export-json"]').click();
    const backup=await readFile(await (await nextReceipt).path());
    const saved=core.validate(JSON.parse(backup.toString('utf8')));
    assert.deepEqual(saved.people.map(person=>person.name),['Traveller A','Traveller B']);
    assert.deepEqual(saved.expenses[0].shares.map(share=>share.minor),[617,617]);
    const nextFile=page.waitForEvent('download');
    await dialog.locator('[data-aa-offline]').click();
    const download=await nextFile;
    assert.equal(download.suggestedFilename(),'iceland-aa-ledger.html');
    const contents=await readFile(await download.path(),'utf8');
    if (offline) assert.equal(contents,await readFile(fileURLToPath(standalone),'utf8'),'The independently downloaded offline app must match the published file');
    assert.ok(contents.includes(storageKey));
    assert.ok(!contents.includes(saved.ledgerId),'The application download included local account data');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.equal(new URL(page.url()).hash,atlas.hash);
    await page.reload();
    await trigger.click();
    await tab('entries').click();
    await dialog.locator('.entry',{hasText:'Shared lunch'}).waitFor();
    standalone.searchParams.set('lang','en');
    await page.goto(standalone.href);
    await dialog.waitFor();
    if (offline) {
      // File storage varies by browser. Restore into a deliberately empty store.
      await page.evaluate(key=>localStorage.removeItem(key),storageKey);
      await page.reload();
      await dialog.locator('#aa-add-person').waitFor();
      await dialog.locator('#aa-import-file').setInputFiles({name:'public-example.json',mimeType:'application/json',buffer:backup});
      await action('confirm-import').waitFor();
      page.once('dialog',notice=>notice.accept());
      await action('confirm-import').click();
    }
    await tab('entries').click();
    await dialog.locator('.entry',{hasText:'Shared lunch'}).waitFor();
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  } finally {await context.close();}
}
