import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';

// The same local bundle serves both the atlas dialog and the standalone file.
export function bundleLedger() {
  const read=name=>readFileSync(new URL(name,import.meta.url),'utf8').replace(/\r\n?/g,'\n');
  const bundle=[
    '/*\n'+read('LICENSE')+'\n*/',
    read('src/core.js'),
    'window.PocketIcelandLedgerTemplate='+JSON.stringify(read('standalone.html')).replace(/</g,'\\u003c')+';',
    'window.ICELAND_AA_STYLES='+JSON.stringify(read('src/aa.css'))+';',
    read('src/ui.js')
  ].join('\n');
  new Script(bundle,{filename:'pocket-iceland-aa.js'});
  return bundle;
}
