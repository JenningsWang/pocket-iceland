'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const C=require('../src/core.js');const UI=require('../src/ui.js');
function seed(base='EUR',n=3){let l=C.newLedger(base);for(let i=0;i<n;i++)l=C.change(l,'person:add',{name:'Person '+(i+1)});return l;}
function expense(l,patch={}){return {type:'expense',date:'2031-03-08',day:'',title:'Shared lunch',category:'food',place:'Café',notes:'',payer:l.people[0].id,amount:'100.00',currency:'EUR',fx:{mode:'identity'},splitMode:'equal',split:l.people.map(p=>({personId:p.id})),...patch};}
const throwsCode=(fn,code)=>assert.throws(fn,e=>e.code===code);
test('equal split preserves every cent, with deterministic remainder order',()=>{const s=C.allocate(10000,'equal',[{personId:'a'},{personId:'b'},{personId:'c'}],'EUR');assert.deepEqual(s.map(x=>x.minor),[3334,3333,3333]);});
test('small amounts can assign zero to some participants without losing a cent',()=>{assert.deepEqual(C.allocate(1,'equal',[{personId:'a'},{personId:'b'},{personId:'c'}],'EUR').map(s=>s.minor),[1,0,0]);});
test('weighted splits, including fractional weights',()=>{assert.deepEqual(C.allocate(10000,'weights',[{personId:'a',value:'2'},{personId:'b',value:'1'},{personId:'c',value:'1'}],'EUR').map(s=>s.minor),[5000,2500,2500]);assert.deepEqual(C.allocate(100,'weights',[{personId:'a',value:'0.5'},{personId:'b',value:'1.5'}],'EUR').map(s=>s.minor),[25,75]);});
test('exact shares must total the full base amount',()=>{assert.deepEqual(C.allocate(123,'exact',[{personId:'a',value:'0'},{personId:'b',value:'1.23'}],'EUR').map(s=>s.minor),[0,123]);throwsCode(()=>C.allocate(123,'exact',[{personId:'a',value:'1'}],'EUR'),'split_total_mismatch');});
test('original amounts and manual FX use exact integer arithmetic',()=>{assert.equal(C.converted('15000','ISK','EUR',{mode:'rate',rate:'0.0068'}).minor,10200);assert.equal(C.converted('0.05','USD','EUR',{mode:'rate',rate:'0.5'}).minor,3);assert.equal(C.converted('0,10','USD','EUR',{mode:'rate',rate:'0,95'}).minor,10);});
test('actual card charges bypass any invented market rate',()=>{assert.deepEqual(C.converted('15000','ISK','EUR',{mode:'charged',charged:'103.47'}),{minor:10347,fx:{mode:'charged',charged:'103.47'}});throwsCode(()=>C.converted('15000','ISK','EUR',null),'missing_fx');});
test('invalid and over-precision values are rejected',()=>{for(const a of ['-1','NaN','Infinity','1e3','1,234.50','0',''])throwsCode(()=>C.toMinor(a,'EUR'),'invalid_amount');throwsCode(()=>C.toMinor('1.001','EUR'),'too_many_decimals');throwsCode(()=>C.toMinor('150.5','ISK'),'too_many_decimals');throwsCode(()=>C.converted('10','USD','EUR',{mode:'rate',rate:'0'}),'invalid_rate');});
test('payer can be outside the consumer group',()=>{let l=seed();const [a,b,c]=l.people;l=C.change(l,'expense:save',expense(l,{amount:'60',split:[{personId:b.id},{personId:c.id}]}));assert.deepEqual(C.balances(l).people.map(p=>p.balance),[6000,-3000,-3000]);});
test('refund reverses cost allocation instead of being counted as a repayment',()=>{let l=seed();l=C.change(l,'expense:save',expense(l,{amount:'90'}));l=C.change(l,'expense:save',expense(l,{type:'refund',amount:'30'}));const b=C.balances(l);assert.equal(b.total,6000);assert.deepEqual(b.people.map(p=>p.balance),[4000,-2000,-2000]);assert.equal(l.settlements.length,0);});
test('partial repayments reduce balances but leave trip spending unchanged',()=>{const l=C.demo(),b=C.balances(l);assert.equal(b.total,42000);assert.equal(b.outstanding,7000);assert.deepEqual(b.people.map(p=>p.balance),[7000,-4000,-3000]);assert.equal(b.suggestions.reduce((n,s)=>n+s.minor,0),7000);});
test('recording all suggested repayments clears balances',()=>{let l=C.demo();const total=C.balances(l).total;for(const s of C.balances(l).suggestions)l=C.change(l,'settlement:save',{from:s.from,to:s.to,date:'2031-03-11',amount:C.moneyString(s.minor,l.base),notes:''});assert.deepEqual(C.balances(l).people.map(p=>p.balance),[0,0,0]);assert.equal(C.balances(l).total,total);});
test('same-person and unknown-person transfers are rejected',()=>{let l=seed();const a=l.people[0].id;throwsCode(()=>C.change(l,'settlement:save',{from:a,to:a,date:'2031-03-10',amount:'2',notes:''}),'invalid_transfer');throwsCode(()=>C.change(l,'settlement:save',{from:a,to:'unknown',date:'2031-03-10',amount:'2',notes:''}),'invalid_transfer');});
test('editing and deleting entries preserves before/after snapshots',()=>{let l=seed();l=C.change(l,'expense:save',expense(l));const old=C.clone(l),eid=l.expenses[0].id;l=C.change(l,'expense:save',{...l.expenses[0],amount:'120'});assert.equal(l.audit.at(-1).before.amount,'100.00');assert.equal(l.audit.at(-1).after.amount,'120.00');assert.equal(old.expenses[0].amount,'100.00');l=C.change(l,'expense:delete',{id:eid});assert.equal(l.expenses.length,0);assert.equal(l.audit.at(-1).before.amount,'120.00');assert.equal(l.audit.at(-1).after,null);assert.equal(C.balances(l).total,0);});
test('new people are not silently added to existing expenses',()=>{let l=seed();l=C.change(l,'expense:save',expense(l,{amount:'90'}));l=C.change(l,'person:add',{name:'New companion'});assert.equal(l.expenses[0].shares.length,3);assert.equal(C.balances(l).people[3].share,0);});
test('rename preserves ID and balances, removal of referenced person blocked',()=>{let l=seed();const a=l.people[0].id;l=C.change(l,'expense:save',expense(l));const balance=C.balances(l).people[0].balance;l=C.change(l,'person:rename',{id:a,name:'Renamed'});assert.equal(l.people[0].id,a);assert.equal(C.balances(l).people[0].balance,balance);throwsCode(()=>C.change(l,'person:remove',{id:a}),'person_in_use');});
test('base currency locks once monetary history exists, even after deletion',()=>{let l=seed();l=C.change(l,'base',{base:'CNY'});assert.equal(l.base,'CNY');l=C.change(l,'expense:save',expense(l,{currency:'CNY'}));const id=l.expenses[0].id;l=C.change(l,'expense:delete',{id});throwsCode(()=>C.change(l,'base',{base:'EUR'}),'base_locked');});
test('invalid dates, duplicate persons and unknown schema fail closed',()=>{let l=seed();throwsCode(()=>C.change(l,'expense:save',expense(l,{date:'2031-02-30'})),'invalid_date');throwsCode(()=>C.change(l,'person:add',{name:'person 1'}),'duplicate_person');throwsCode(()=>C.validate({schemaVersion:99}),'unsupported_file');});
test('JSON round-trip retains records and ledger identity',()=>{const l=C.demo(),r=C.validate(JSON.parse(JSON.stringify(l)));assert.deepEqual(r,l);});
test('import recomputes derived shares and balances rather than trusting injected totals',()=>{const l=C.demo();l.expenses[0].baseMinor=1;l.expenses[0].shares[0].minor=1;const r=C.validate(l);assert.equal(r.expenses[0].baseMinor,30000);assert.equal(C.balances(r).total,42000);});
test('CSV neutralizes formula-like user text and retains leading zeros in text',()=>{assert.equal(C.csvCell('=HYPERLINK("x")'),'"\'=HYPERLINK(""x"")"');assert.equal(C.csvCell(' +SUM(A1:A4)'),'"\' +SUM(A1:A4)"');const l=C.demo();l.expenses[0].title='=1+1';assert(C.exportCSV(l).includes('"\'=1+1"'));assert(C.exportCSV(l).startsWith('\ufeff'));});
test('randomized apportionments and all-settle invariants',()=>{let s=1234567;const rnd=n=>{s=(s*16807)%2147483647;return s%n;};for(let k=0;k<600;k++){const n=2+rnd(10),total=1+rnd(5000000),rows=Array.from({length:n},(_,i)=>({personId:'p'+i,value:String(1+rnd(100))}));for(const mode of ['equal','weights']){const parts=C.allocate(total,mode,rows,'EUR');assert.equal(parts.reduce((a,b)=>a+b.minor,0),total);assert(parts.every(p=>Number.isSafeInteger(p.minor)&&p.minor>=0));}
 let l=seed('EUR',n);for(let j=0;j<4;j++){const subset=l.people.filter(()=>rnd(3)!==0);if(!subset.length)subset.push(l.people[0]);l=C.change(l,'expense:save',expense(l,{amount:C.moneyString(1+rnd(100000),'EUR'),payer:l.people[rnd(n)].id,split:subset.map(p=>({personId:p.id}))}));}
 const b=C.balances(l);assert.equal(b.people.reduce((a,p)=>a+p.balance,0),0);assert(b.suggestions.length<=n-1);for(const t of b.suggestions)l=C.change(l,'settlement:save',{from:t.from,to:t.to,amount:C.moneyString(t.minor,'EUR'),date:'2031-03-12',notes:''});assert(C.balances(l).people.every(p=>p.balance===0));}});
test('both languages render every view and keep transaction data identical',()=>{const l=C.demo(),before=JSON.stringify(l);for(const language of ['zh','en']){for(const view of ['summary','entries','repayments','people','history','form','transfer-form','import-preview']){const html=UI.render(l,{view,draft:UI.newDraft(l),transfer:{from:l.people[0].id,to:l.people[1].id,amount:'10',date:'2031-03-09',notes:''},incoming:l},language);assert(html.includes('id="aa-title"'));assert(html.includes('id="aa-body"'));assert(!html.includes('undefined'));assert(!html.includes('NaN'));} }assert.equal(JSON.stringify(l),before);});
test('user-entered HTML and quotes are escaped in rendered views',()=>{let l=seed();l=C.change(l,'person:rename',{id:l.people[0].id,name:'<img src=x onerror=alert(1)>'});l=C.change(l,'expense:save',expense(l,{title:'<script>alert(1)</script>',notes:'" onclick="alert(1)'}));const html=UI.render(l,{view:'entries'},'zh');assert(!html.includes('<script>alert'));assert(!html.includes('<img src=x'));assert(html.includes('&lt;script&gt;'));});
test('summary, currency metadata and exact amounts are consistent for ISK base',()=>{let l=seed('ISK');l=C.change(l,'expense:save',expense(l,{currency:'EUR',amount:'100',fx:{mode:'rate',rate:'150'}}));assert.equal(l.expenses[0].baseMinor,15000);assert.deepEqual(l.expenses[0].shares.map(s=>s.minor),[5000,5000,5000]);});
test('oversized files, too many people and unsafe values are rejected',()=>{let l=seed();l.people=Array.from({length:31},(_,i)=>({id:'p'+i,name:'N'+i}));throwsCode(()=>C.validate(l),'limit');throwsCode(()=>C.toMinor('99999999999999999999999999','EUR'),'invalid_amount');});
test('split duplicate identifiers rejected and zero weights rejected',()=>{throwsCode(()=>C.allocate(5,'equal',[{personId:'a'},{personId:'a'}],'EUR'),'duplicate_id');throwsCode(()=>C.allocate(5,'weights',[{personId:'a',value:'0'}],'EUR'),'invalid_amount');});
test('chronological audit revisions must be increasing',()=>{const l=C.demo();l.audit[1].revision=l.audit[0].revision;throwsCode(()=>C.validate(l),'invalid_audit');});

test('import shows different entries even at the same revision and same record count',()=>{
  const base=C.demo();
  const local=C.change(base,'expense:save',expense(base,{title:'Fuel A',amount:'18'}));
  const incoming=C.change(base,'expense:save',expense(base,{title:'Dinner B',amount:'54'}));
  const diff=C.compareBackup(local,incoming);
  assert.equal(diff.relation,'diverged');
  assert.deepEqual(diff.localOnly.map(x=>x.local.title),['Fuel A']);
  assert.deepEqual(diff.backupOnly.map(x=>x.incoming.title),['Dinner B']);
  for(const lang of ['zh','en']){
    const html=UI.render(local,{view:'import-preview',incoming},lang);
    for(const value of ['Fuel A','Dinner B','438.00','474.00','36.00'])assert.ok(html.includes(value));
  }
  assert.equal(C.compareBackup(local,base).relation,'older');
  assert.equal(C.compareBackup(base,local).relation,'newer');
  assert.equal(C.compareBackup(local,C.validate(C.clone(local))).relation,'matching');
  const other=C.clone(incoming);other.ledgerId='separate';
  const unrelated=C.compareBackup(local,other);
  assert.equal(unrelated.relation,'other');
  assert.equal(unrelated.localOnly.length,local.people.length+local.expenses.length+local.settlements.length);
});

test('only verified two-sided edits are marked, and note and repayment changes are visible',()=>{
  const base=C.demo(), row=base.expenses[0];
  const local=C.change(base,'expense:save',{...row,notes:'<my notes>'});
  let incoming=C.change(base,'expense:save',{...row,notes:'Other notes'});
  incoming=C.change(incoming,'settlement:save',{...incoming.settlements[0],amount:'40'});
  const diff=C.compareBackup(local,incoming);
  assert.deepEqual(diff.changed.map(({entity,fields,bothEdited})=>[entity,fields,bothEdited]),[
    ['expense',['notes'],true],['settlement',['amount'],false]
  ]);
  const html=UI.render(local,{view:'import-preview',incoming},'en');
  for(const value of ['&lt;my notes&gt;','Other notes','50.00 → 40.00'])assert.ok(html.includes(value));
  const incomplete=C.clone(incoming);incomplete.audit=[];
  const unknown=C.compareBackup(local,C.validate(incomplete));
  assert.equal(unknown.relation,'unknown');
  assert.ok(unknown.changed.every(change=>!change.bothEdited));
});

test('storage recovery checks the disk snapshot before saving or importing and keeps the memory copy exportable',async()=>{
  const initial=C.demo(), listeners={}, downloads=[];
  let disk=JSON.stringify(initial), writesFail=true;
  const shadow={
    append(){}, addEventListener(type,handler){listeners[type]=handler;},
    querySelector(selector){return ['#aa-body','#aa-toast'].includes(selector)?{}:null;}
  };
  const dialog={setAttribute(){},addEventListener(){},showModal(){this.open=true;}};
  const doc={
    documentElement:{hasAttribute(){return true;},lang:'en'},body:{append(){}},
    createElement(tag){
      if(tag==='dialog')return dialog;
      if(tag==='a')return {click(){downloads.push({name:this.download,url:this.href});},remove(){}};
      return {attachShadow(){return shadow;}};
    }
  };
  const browser={document:doc,location:{protocol:'https:',search:''},navigator:{},
    localStorage:{getItem(){return disk;},setItem(key,value){if(writesFail)throw Error('quota');disk=value;}},
    sessionStorage:{getItem(){return null;},removeItem(){}},confirm(){return true;},
    setTimeout(){},clearTimeout(){},addEventListener(){}};
  UI.mount(browser);
  const click=(aaAction,id)=>listeners.click({target:{closest:()=>({dataset:{aaAction,id}})}});

  await click('delete-expense',initial.expenses[0].id);
  assert.ok(dialog.innerHTML.includes('Changes are in memory only'));
  assert.equal(JSON.parse(disk).expenses.length,4);
  writesFail=false;
  await click('delete-expense',initial.expenses[1].id);
  assert.equal(JSON.parse(disk).expenses.length,2);

  writesFail=true;
  await click('delete-expense',initial.expenses[2].id);
  const otherTab=C.change(JSON.parse(disk),'person:add',{name:'Other tab'});
  disk=JSON.stringify(otherTab);writesFail=false;
  const file={size:100,text:async()=>JSON.stringify(initial)};
  await listeners.change({target:{id:'aa-import-file',files:[file],dataset:{},closest:()=>null}});
  await click('confirm-import');
  assert.ok(dialog.innerHTML.includes('Another tab changed the ledger'));
  assert.equal(downloads.length,0);
  await click('delete-expense',initial.expenses[3].id);
  assert.deepEqual(JSON.parse(disk),otherTab);
  await click('export-json');
  const download=downloads[0];
  try{
    const blob=require('node:buffer').resolveObjectURL(download.url);
    const exported=JSON.parse(await blob.text());
    assert.deepEqual(exported.expenses.map(row=>row.id),[initial.expenses[3].id]);
    assert.equal(exported.people.length,initial.people.length);
  }finally{URL.revokeObjectURL(download.url);}
});
