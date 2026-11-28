/* Iceland AA ledger core, 0.1.0. No network, payment API or external dependency. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IcelandAACore = factory();
})(typeof window === 'object' ? window : this, function () {
  'use strict';
  const VERSION = '0.1.0';
  const CURRENCIES = Object.freeze({EUR:2, ISK:0, CNY:2, USD:2, GBP:2});
  const CATEGORIES = ['lodging','car','fuel','food','activity','parking','shopping','other'];
  const MAX_MONEY = 100000000000; // Minor units per entry; reject unsafe totals too.
  const MAX_ENTRIES = 2000;
  const fail = (code) => { const e = new Error(code); e.code = code; throw e; };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  function id(prefix='id') {
    if (typeof crypto === 'object' && typeof crypto.randomUUID === 'function') return `${prefix}_${crypto.randomUUID()}`;
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,12)}`;
  }
  function text(v, max=200, required=false) {
    if (typeof v !== 'string' || v.length > max || (required && !v.trim())) fail('invalid_text');
    return v.trim();
  }
  function validId(v) { if(typeof v !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(v)) fail('invalid_id'); return v; }
  function scale(currency) { if(!own(CURRENCIES,currency)) fail('invalid_currency'); return CURRENCIES[currency]; }
  function decimal(v, digits=2, allowZero=false) {
    const s=String(v).trim();
    if(s.length>28 || !/^\d+(?:[.,]\d+)?$/.test(s)) fail('invalid_amount');
    const [a,b='']=s.replace(',','.').split('.');
    if(b.length>digits) fail('too_many_decimals');
    const n=BigInt(a)*10n**BigInt(digits) + BigInt((b+'0'.repeat(digits)).slice(0,digits)||'0');
    if(n>BigInt(MAX_MONEY) || (!allowZero && n===0n)) fail('invalid_amount');
    return Number(n);
  }
  function moneyString(minor,currency) {
    scale(currency);
    if(!Number.isSafeInteger(minor)) fail('invalid_amount');
    const negative=minor<0, n=Math.abs(minor), digits=scale(currency), p=10**digits;
    return (negative?'-':'')+Math.floor(n/p)+(digits?'.'+String(n%p).padStart(digits,'0'):'');
  }
  function toMinor(v,currency,allowZero=false) { return decimal(v,scale(currency),allowZero); }
  function date(v) {
    if(typeof v!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(v))fail('invalid_date');
    const d=new Date(v+'T12:00:00Z');
    if(!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==v)fail('invalid_date');
    return v;
  }
  function timestamp(v) { if(typeof v!=='string' || v.length>40 || !Number.isFinite(Date.parse(v)))fail('invalid_date');return v; }
  function roundedRatio(n,d) { if(d<=0n)fail('invalid_rate'); return (n*2n+d)/(d*2n); }
  function converted(amount,currency,base,fx) {
    const original=toMinor(amount,currency);
    scale(base);
    if(currency===base)return {minor:original,fx:{mode:'identity'}};
    if(!fx || !['charged','rate'].includes(fx.mode))fail('missing_fx');
    let result, normalized;
    if(fx.mode==='charged') {
      result=toMinor(fx.charged,base);
      normalized={mode:'charged',charged:moneyString(result,base)};
    } else {
      let r;
      try {r=decimal(fx.rate,8);} catch { fail('invalid_rate'); }
      const value=roundedRatio(BigInt(original)*BigInt(r)*10n**BigInt(scale(base)),10n**BigInt(scale(currency)+8));
      result=Number(value);
      if(!Number.isSafeInteger(result)||result<1||result>MAX_MONEY)fail('invalid_rate');
      normalized={mode:'rate'}; // Keep up to eight exact decimal places.
      normalized.rate=(Math.floor(r/1e8)+'.'+String(r%1e8).padStart(8,'0')).replace(/0+$/,'').replace(/\.$/,'');
    }
    return {minor:result,fx:normalized};
  }
  // Hamilton / largest-remainder apportionment. Ties follow split-row order.
  function allocate(total,mode,rows,base) {
    if(!Number.isSafeInteger(total)||total<1||total>MAX_MONEY)fail('invalid_amount');
    if(!['equal','weights','exact'].includes(mode)||!Array.isArray(rows)||!rows.length||rows.length>30)fail('invalid_split');
    const seen=new Set();
    for(const r of rows){validId(r.personId);if(seen.has(r.personId))fail('duplicate_id');seen.add(r.personId);}
    if(mode==='exact') {
      const amounts=rows.map(r=>toMinor(r.value,base,true));
      if(amounts.reduce((a,b)=>a+b,0)!==total)fail('split_total_mismatch');
      return rows.map((r,i)=>({personId:r.personId,minor:amounts[i]}));
    }
    const weights=rows.map(r=>mode==='equal'?1:decimal(r.value,4));
    const sum=weights.reduce((a,b)=>a+BigInt(b),0n), full=BigInt(total);
    const parts=weights.map((w,i)=>({i,q:Number(full*BigInt(w)/sum),rem:full*BigInt(w)%sum}));
    let remaining=total-parts.reduce((a,b)=>a+b.q,0);
    const sorted=[...parts].sort((a,b)=>a.rem===b.rem?a.i-b.i:a.rem>b.rem?-1:1);
    for(let i=0;i<remaining;i++)sorted[i].q++;
    return rows.map((r,i)=>({personId:r.personId,minor:parts[i].q}));
  }
  function normalizeExpense(raw,ledger) {
    const ids=new Set(ledger.people.map(p=>p.id));
    const e={id:validId(raw.id),type:raw.type,date:date(raw.date),title:text(raw.title,120,true),
      category:raw.category,day:raw.day||'',place:text(raw.place||'',160),notes:text(raw.notes||'',2000),
      payer:validId(raw.payer),currency:raw.currency,amount:'',fx:{},splitMode:raw.splitMode,split:[]};
    if(!['expense','refund'].includes(e.type)||!CATEGORIES.includes(e.category)||!ids.has(e.payer)||!/^$|^d[1-8]$/.test(e.day))fail('invalid_expense');
    e.amount=moneyString(toMinor(raw.amount,e.currency),e.currency);
    const c=converted(e.amount,e.currency,ledger.base,raw.fx);
    e.fx=c.fx;e.baseMinor=c.minor;
    if(!Array.isArray(raw.split))fail('invalid_split');
    e.split=raw.split.map(r=>({personId:validId(r.personId),...(e.splitMode==='equal'?{}:{value:String(r.value)})}));
    if(e.split.some(r=>!ids.has(r.personId)))fail('unknown_person');
    e.shares=allocate(e.baseMinor,e.splitMode,e.split,ledger.base);
    e.createdAt=timestamp(raw.createdAt);e.updatedAt=timestamp(raw.updatedAt);
    return e;
  }
  function normalizeSettlement(raw,ledger) {
    const ids=new Set(ledger.people.map(p=>p.id));
    const s={id:validId(raw.id),date:date(raw.date),from:validId(raw.from),to:validId(raw.to),
      amount:moneyString(toMinor(raw.amount,ledger.base),ledger.base),notes:text(raw.notes||'',2000),
      createdAt:timestamp(raw.createdAt),updatedAt:timestamp(raw.updatedAt)};
    if(s.from===s.to||!ids.has(s.from)||!ids.has(s.to))fail('invalid_transfer');
    s.minor=toMinor(s.amount,ledger.base); return s;
  }
  function newLedger(base='EUR') {
    scale(base);const now=new Date().toISOString();
    return {app:'iceland-aa',schemaVersion:1,ledgerId:id('ledger'),base,revision:0,createdAt:now,updatedAt:now,
      people:[],expenses:[],settlements:[],audit:[]};
  }
  function auditSnapshot(raw) {
    if(raw===null)return null;
    if(!raw || typeof raw!=='object' || Array.isArray(raw))fail('invalid_audit');
    const encoded=JSON.stringify(raw);
    if(encoded.length>30000)fail('invalid_audit');
    return JSON.parse(encoded); // Displayed as escaped text, never executable markup.
  }
  function validate(raw) {
    if(!raw||raw.app!=='iceland-aa'||raw.schemaVersion!==1)fail('unsupported_file');
    validId(raw.ledgerId);scale(raw.base);
    if(!Number.isSafeInteger(raw.revision)||raw.revision<0)fail('invalid_revision');
    const out={app:'iceland-aa',schemaVersion:1,ledgerId:raw.ledgerId,base:raw.base,revision:raw.revision,
      createdAt:timestamp(raw.createdAt),updatedAt:timestamp(raw.updatedAt),people:[],expenses:[],settlements:[],audit:[]};
    if(!Array.isArray(raw.people)||raw.people.length>30||!Array.isArray(raw.expenses)||raw.expenses.length>MAX_ENTRIES||
       !Array.isArray(raw.settlements)||raw.settlements.length>MAX_ENTRIES||!Array.isArray(raw.audit)||raw.audit.length>10000)fail('limit');
    const peopleIds=new Set(),names=new Set();
    for(const p of raw.people){const person={id:validId(p.id),name:text(p.name,50,true)};
      if(peopleIds.has(person.id)||names.has(person.name.toLocaleLowerCase()))fail('duplicate_person');
      peopleIds.add(person.id);names.add(person.name.toLocaleLowerCase());out.people.push(person);}
    const ids=new Set();
    for(const e of raw.expenses){const row=normalizeExpense(e,out);if(ids.has(row.id))fail('duplicate_id');ids.add(row.id);out.expenses.push(row);}
    for(const s of raw.settlements){const row=normalizeSettlement(s,out);if(ids.has(row.id))fail('duplicate_id');ids.add(row.id);out.settlements.push(row);}
    for(const a of raw.audit){
      if(!a||!['create','edit','delete','add-person','rename-person','remove-person','base-change'].includes(a.action)||
         !['expense','settlement','person','base'].includes(a.entity)||!Number.isSafeInteger(a.revision)||a.revision<1||a.revision>out.revision)fail('invalid_audit');
      out.audit.push({id:validId(a.id),at:timestamp(a.at),revision:a.revision,action:a.action,entity:a.entity,
        entityId:text(a.entityId,100,true),before:auditSnapshot(a.before),after:auditSnapshot(a.after)});
    }
    if(new Set(out.audit.map(a=>a.id)).size!==out.audit.length)fail('duplicate_id');
    if(out.audit.some((a,i)=>i&&a.revision<=out.audit[i-1].revision))fail('invalid_audit');
    balances(out);return out;
  }
  function balances(ledger) {
    const people=ledger.people.map(p=>({...p,paid:0,share:0,sent:0,received:0,balance:0}));
    const lookup=Object.fromEntries(people.map(p=>[p.id,p]));
    let gross=0,refunds=0;
    const categories=Object.fromEntries(CATEGORIES.map(k=>[k,0])), daily={};
    for(const e of ledger.expenses){const sign=e.type==='refund'?-1:1;
      lookup[e.payer].paid+=sign*e.baseMinor;
      for(const s of e.shares)lookup[s.personId].share+=sign*s.minor;
      if(sign>0)gross+=e.baseMinor;else refunds+=e.baseMinor;
      categories[e.category]+=sign*e.baseMinor;daily[e.day||'other']=(daily[e.day||'other']||0)+sign*e.baseMinor;
    }
    for(const s of ledger.settlements){lookup[s.from].sent+=s.minor;lookup[s.to].received+=s.minor;}
    for(const p of people){p.balance=p.paid-p.share+p.sent-p.received;
      if(![p.paid,p.share,p.sent,p.received,p.balance].every(Number.isSafeInteger))fail('limit');}
    if(!Number.isSafeInteger(gross)||!Number.isSafeInteger(refunds)||people.reduce((a,p)=>a+p.balance,0)!==0)fail('invariant');
    const debtors=people.filter(p=>p.balance<0).map(p=>({id:p.id,left:-p.balance})).sort((a,b)=>b.left-a.left||a.id.localeCompare(b.id));
    const creditors=people.filter(p=>p.balance>0).map(p=>({id:p.id,left:p.balance})).sort((a,b)=>b.left-a.left||a.id.localeCompare(b.id));
    const suggestions=[];let i=0,j=0;
    while(i<debtors.length&&j<creditors.length){const d=debtors[i],c=creditors[j],minor=Math.min(d.left,c.left);
      if(minor>0)suggestions.push({from:d.id,to:c.id,minor});d.left-=minor;c.left-=minor;if(!d.left)i++;if(!c.left)j++;}
    return {people,gross,refunds,total:gross-refunds,categories,daily,suggestions,outstanding:people.filter(p=>p.balance>0).reduce((n,p)=>n+p.balance,0)};
  }
  // Both inputs have passed validate(), which normalizes field order and amounts.
  function compareBackup(current, backup) {
    const sameLedger = current.ledgerId === backup.ledgerId;
    const differences = {localOnly: [], backupOnly: [], changed: []};
    const completeHistory = ledger => ledger.audit.length === ledger.revision &&
      ledger.audit.every((event, index) => event.revision === index + 1);
    const comparableHistory = sameLedger && completeHistory(current) && completeHistory(backup);
    let common = 0;
    if (comparableHistory) {
      while (common < Math.min(current.audit.length, backup.audit.length) &&
             current.audit[common].id === backup.audit[common].id &&
             JSON.stringify(current.audit[common]) === JSON.stringify(backup.audit[common])) common++;
    }
    const changedSince = ledger => new Set(ledger.audit.slice(common).map(event => event.entity + '/' + event.entityId));
    const localEdits = changedSince(current), backupEdits = changedSince(backup);
    for (const [collection, entity] of [['people', 'person'], ['expenses', 'expense'], ['settlements', 'settlement']]) {
      const backupRows = new Map(backup[collection].map(row => [row.id, row]));
      for (const local of current[collection]) {
        const incoming = sameLedger && backupRows.get(local.id);
        if (!incoming) {
          differences.localOnly.push({entity, local});
          continue;
        }
        backupRows.delete(local.id);
        const fields = Object.keys(local).filter(field => !['createdAt', 'updatedAt', 'baseMinor', 'minor', 'shares'].includes(field) &&
          JSON.stringify(local[field]) !== JSON.stringify(incoming[field]));
        if (fields.length) {
          const key = entity + '/' + local.id;
          differences.changed.push({entity, local, incoming, fields, bothEdited: comparableHistory && common > 0 && localEdits.has(key) && backupEdits.has(key)});
        }
      }
      for (const incoming of backupRows.values()) differences.backupOnly.push({entity, incoming});
    }
    let relation = 'unknown';
    if (!sameLedger) relation = 'other';
    else if (comparableHistory) {
      if (common < Math.min(current.revision, backup.revision)) relation = 'diverged';
      else if (backup.revision < current.revision) relation = 'older';
      else if (backup.revision > current.revision) relation = 'newer';
      else if (current.base === backup.base && Object.values(differences).every(group => !group.length)) relation = 'matching';
    }
    return {relation, ...differences};
  }
  function change(ledger,action,payload) {
    const l=validate(ledger),now=new Date().toISOString();let before=null,after=null,entity,entityId;
    if(action==='person:add'){
      const name=text(payload.name,50,true);if(l.people.some(p=>p.name.toLowerCase()===name.toLowerCase()))fail('duplicate_person');
      after={id:id('p'),name};l.people.push(after);entity='person';entityId=after.id;action='add-person';
    }else if(action==='person:rename'){
      const p=l.people.find(p=>p.id===payload.id);if(!p)fail('unknown_person');before=clone(p);p.name=text(payload.name,50,true);after=clone(p);
      entity='person';entityId=p.id;action='rename-person';
    }else if(action==='person:remove'){
      const p=l.people.find(p=>p.id===payload.id);if(!p)fail('unknown_person');
      if(l.expenses.some(e=>e.payer===p.id||e.split.some(s=>s.personId===p.id))||l.settlements.some(s=>s.from===p.id||s.to===p.id))fail('person_in_use');
      before=clone(p);l.people=l.people.filter(x=>x.id!==p.id);entity='person';entityId=p.id;action='remove-person';
    }else if(action==='base'){
      if(l.expenses.length||l.settlements.length||l.audit.some(a=>['expense','settlement'].includes(a.entity)))fail('base_locked');
      scale(payload.base);before={base:l.base};l.base=payload.base;after={base:l.base};entity='base';entityId='base';action='base-change';
    }else if(action==='expense:save'||action==='settlement:save'){
      entity=action.split(':')[0];const collection=entity==='expense'?'expenses':'settlements',found=l[collection].find(e=>e.id===payload.id);
      if(payload.id&&!found)fail('missing_entry');
      before=found?clone(found):null;entityId=found?.id||id(entity==='expense'?'e':'s');
      const row={...payload,id:entityId,createdAt:found?.createdAt||now,updatedAt:now};
      after=entity==='expense'?normalizeExpense(row,l):normalizeSettlement(row,l);
      if(found)l[collection][l[collection].findIndex(e=>e.id===entityId)]=after;else l[collection].push(after);
      action=found?'edit':'create';
    }else if(action==='expense:delete'||action==='settlement:delete'){
      entity=action.split(':')[0];const collection=entity==='expense'?'expenses':'settlements';
      before=l[collection].find(e=>e.id===payload.id);if(!before)fail('missing_entry');entityId=payload.id;
      l[collection]=l[collection].filter(e=>e.id!==payload.id);action='delete';
    }else fail('invalid_action');
    l.revision++;l.updatedAt=now;l.audit.push({id:id('a'),at:now,revision:l.revision,action,entity,entityId,before,after});
    return validate(l);
  }
  function csvCell(value,untrusted=true) {
    let s=String(value??'');
    if(untrusted && /^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  }
  function exportCSV(l,lang='zh') {
    l=validate(l);const en=lang==='en',name=id=>l.people.find(p=>p.id===id)?.name||id;
    const headings=en?['Type','Date','Day','Place','Title','Category','Paid by / From','Transfer to','Original amount','Currency','FX method','Manual FX rate','Net expense in '+l.base,'Transfer in '+l.base,'Notes']:
      ['类型','日期','行程日','地点','说明','分类','付款人／转出人','收款人','原币金额','原币','换算方式','手填汇率','净支出 '+l.base,'还款 '+l.base,'备注'];
    const rows=[headings.concat(l.people.map(p=>(en?'Share: ':'应摊: ')+p.name+' ('+l.base+')'))];
    for(const e of l.expenses){const sign=e.type==='refund'?-1:1;rows.push([
      e.type,e.date,e.day,e.place,e.title,e.category,name(e.payer),'',e.amount,e.currency,e.fx.mode,e.fx.rate||'',moneyString(sign*e.baseMinor,l.base),'',e.notes,
      ...l.people.map(p=>moneyString(sign*(e.shares.find(s=>s.personId===p.id)?.minor||0),l.base))]);}
    for(const s of l.settlements)rows.push(['settlement',s.date,'','',en?'Recorded repayment':'已记录还款','',name(s.from),name(s.to),s.amount,l.base,'identity','','',s.amount,s.notes,...l.people.map(()=> '')]);
    return '\ufeff'+rows.map(r=>r.map((v,i)=>csvCell(v,![8,11,12,13].includes(i)&&i<15)).join(',')).join('\r\n');
  }
  function demo() {
    let l=newLedger('EUR');
    for(const name of ['A','B','C'])l=change(l,'person:add',{name});
    const [a,b,c]=l.people.map(p=>p.id),all=[a,b,c].map(personId=>({personId}));
    const today=new Date().toISOString().slice(0,10);
    const base={date:today,day:'',currency:'EUR',fx:{mode:'identity'},splitMode:'equal',place:'',notes:'DEMO'};
    for(const x of [
      {title:'Shared groceries / 共用食材',category:'food',payer:a,amount:'300',split:all},
      {title:'Dinner for two / 两人晚餐',category:'food',payer:b,amount:'60',split:all.slice(0,2)},
      {title:'Fuel / 加油',category:'fuel',payer:c,amount:'90',split:all},
      {type:'refund',title:'Grocery refund / 食材退款',category:'food',payer:a,amount:'30',split:all}])l=change(l,'expense:save',{...base,type:'expense',...x});
    l=change(l,'settlement:save',{date:today,from:b,to:a,amount:'50',notes:'DEMO'});
    return l;
  }
  return Object.freeze({VERSION,CURRENCIES,CATEGORIES,MAX_ENTRIES,MAX_MONEY,id,clone,newLedger,decimal,toMinor,moneyString,converted,allocate,
    normalizeExpense,normalizeSettlement,validate,balances,compareBackup,change,csvCell,exportCSV,demo});
});
