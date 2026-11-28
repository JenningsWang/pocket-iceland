/* Bilingual, isolated UI for the Iceland AA ledger. All personal data stays local. */
(function(root,factory){
  'use strict';
  const api=factory(typeof module==='object'&&module.exports?require('./core.js'):root.IcelandAACore,
    root.PocketIcelandLedgerTemplate,root.document?.currentScript?.textContent);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.IcelandAA=api;if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',()=>api.mount(root));else api.mount(root);}
})(typeof window==='object'?window:this,function(C,offlineTemplate,runtimeSource){
  'use strict';
  const KEY='pocket-iceland-aa-v1',DRAFT_KEY=KEY+'-draft';
  const CAT={lodging:['住宿','Accommodation'],car:['租车','Car rental'],fuel:['加油','Fuel'],food:['餐饮','Food'],activity:['门票／活动','Tickets / activities'],parking:['停车／过路','Parking / tolls'],shopping:['购物','Shopping'],other:['其他','Other']};
  const ERR={
    invalid_text:['请填写有效的名称或说明，且不要超过字数限制。','Enter valid text within the length limit.'],invalid_id:['记录编号不合法。','Invalid record ID.'],
    invalid_currency:['币种不受支持。','Unsupported currency.'],invalid_amount:['请输入正数金额，不使用千位分隔符。','Enter a positive amount without thousands separators.'],
    too_many_decimals:['金额或份额的小数位过多。ISK 金额用整数，其余金额最多两位小数。','Too many decimal places. Use whole ISK amounts; other amounts allow two decimal places.'],
    invalid_rate:['请输入有效的正数汇率，或改填实际扣款金额。','Enter a valid positive rate, or use the actual charged amount.'],missing_fx:['请填写本位币实际扣款额或手动汇率。','Enter the actual base-currency charge or a manual exchange rate.'],
    invalid_split:['请至少选一名分摊人，并填有效份额。','Select at least one participant and enter valid shares.'],duplicate_id:['存在重复的记录编号。','Duplicate record IDs.'],
    split_total_mismatch:['各人的指定金额之和必须等于本位币总额。','Exact shares must add up to the base-currency total.'],invalid_expense:['支出内容不完整或有误。','The expense is incomplete or invalid.'],
    unknown_person:['找不到相关成员。','A referenced participant is missing.'],invalid_date:['日期无效。','Invalid date.'],invalid_transfer:['还款人与收款人必须是两名不同成员。','Select two different participants for the repayment.'],
    unsupported_file:['这不是兼容的 AA 账本 JSON 文件。','This is not a compatible AA ledger JSON file.'],invalid_revision:['账本版本信息无效。','Invalid ledger revision.'],
    limit:['金额、条目数或历史记录超过本版支持范围。','Amount, record or history limit exceeded.'],duplicate_person:['成员名字不能重复。','Participant names must be unique.'],
    invalid_audit:['修改记录格式不合法。','Invalid change history.'],invariant:['结算校验失败：余额未平衡。','Settlement check failed: balances do not sum to zero.'],
    person_in_use:['此成员已关联费用或还款，不能删除；可改名。','This participant is used by a record and cannot be removed; you can rename them.'],
    base_locked:['已有费用或还款历史，本位币已锁定，避免重新解释旧金额。','The base currency is locked once transaction history exists.'],
    missing_entry:['记录不存在；请重新载入账本。','Record not found. Reload the ledger.'],invalid_action:['不支持的操作。','Unsupported operation.']
  };
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const tx=(lang,zh,en)=>lang==='en'?en:zh;
  const tr=(lang,pair)=>pair[lang==='en'?1:0];
  const err=(lang,error)=>tr(lang,ERR[error?.code||error?.message]||['无法完成，请检查输入或文件格式。','Unable to complete. Check the inputs or file format.']);
  const fmt=(n,base,lang)=>new Intl.NumberFormat(lang==='en'?'en-GB':'zh-CN',{minimumFractionDigits:C.CURRENCIES[base],maximumFractionDigits:C.CURRENCIES[base]}).format(n/10**C.CURRENCIES[base]);
  const money=(n,l,lang)=>`${l.base} ${fmt(n,l.base,lang)}`;
  const btn=(label,action,cls='',attrs='')=>`<button type="button" class="btn ${cls}" data-aa-action="${action}" ${attrs}>${label}</button>`;
  const option=(value,label,selected)=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(label)}</option>`;
  const name=(l,pid)=>l.people.find(p=>p.id===pid)?.name||'—';
  const who=(l,pid)=>`<span class="person"><span class="avatar" aria-hidden="true">${esc(name(l,pid).slice(0,1))}</span><span>${esc(name(l,pid))}</span></span>`;
  const dateToday=()=>new Date().toISOString().slice(0,10); // Iceland trip dates use UTC.
  function dayLabel(day,lang){return day?day.toUpperCase():tx(lang,'全程／预付款','Trip-wide / advance');}
  function newDraft(l,context={}) {
    return {type:'expense',date:dateToday(),day:context.day||'',
      title:context.title||'',category:context.category||'other',place:context.place||'',payer:l.people[0]?.id||'',amount:'',currency:l.base,
      fx:{mode:'charged',charged:'',rate:''},splitMode:'equal',split:l.people.map(p=>({personId:p.id,value:'1'})),notes:''};
  }
  const locked=l=>l.expenses.length||l.settlements.length||l.audit.some(a=>['expense','settlement'].includes(a.entity));
  function toolbar(title,subtitle,lang,action=true){return `<div class="toolbar"><div><h2>${title}</h2><p class="subtitle">${subtitle}</p></div>${action?btn(tx(lang,'＋ 记一笔','＋ Add expense'),'new-expense','primary'):''}</div>`;}
  function metrics(l,lang){const b=C.balances(l);return `<div class="metrics">
    <div class="metric"><small>${tx(lang,'旅行净支出','Net trip spending')}</small><b>${fmt(b.total,l.base,lang)}</b><span>${l.base} · ${tx(lang,'支出减退款，不含还款','Expenses less refunds; repayments excluded')}</span></div>
    <div class="metric"><small>${tx(lang,'累计支出','Gross expenses')}</small><b>${fmt(b.gross,l.base,lang)}</b><span>${l.base} · ${l.expenses.filter(e=>e.type==='expense').length} ${tx(lang,'笔','records')}</span></div>
    <div class="metric"><small>${tx(lang,'已退款','Refunds received')}</small><b>${fmt(b.refunds,l.base,lang)}</b><span>${l.base} · ${tx(lang,'冲减对应分摊','Reduces the assigned shares')}</span></div>
    <div class="metric emphasis"><small>${tx(lang,'当前待结清','Still to settle')}</small><b>${fmt(b.outstanding,l.base,lang)}</b><span>${l.base} · ${tx(lang,'已扣除记入的还款','Recorded repayments already included')}</span></div></div>`;}
  function onboarding(l,lang){return `<section class="card empty hero-empty"><div class="logo" aria-hidden="true">AA</div>
    <h2>${tx(lang,'添加同行成员','Add your travel companions')}</h2><p style="margin-top:13px">${tx(lang,'先添加同行的人。每笔消费可以选择付款人和实际参与分摊的人，最后自动计算谁该转给谁。','Add your travel companions first. Choose who paid and who shared each expense, then see who owes whom.')}</p>
    <form id="aa-add-person" class="onboard"><input name="name" aria-label="${tx(lang,'成员称呼','Participant name')}" maxlength="50" placeholder="${tx(lang,'填写一位同行人的称呼','Enter one companion’s name')}" required autocomplete="off"><button class="btn primary" type="submit">${tx(lang,'添加成员','Add participant')}</button></form>
    <div class="actions" style="justify-content:center;margin-top:20px">${btn(tx(lang,'看看计算示例（不保存）','Explore a demo (not saved)'),'demo','teal')}${btn(tx(lang,'导入已有账本','Import a ledger'),'import')}</div>
    <div class="notice" style="text-align:left;max-width:600px;margin:25px auto 0">${tx(lang,'默认以 EUR 结算，记账前可以更改。只在当前设备保存；分享网站链接不会分享账目。','Settlement currency defaults to EUR and can be changed before your first entry. Records stay on this device; sharing the site link does not share the ledger.')}</div></section>`;}
  function summary(l,u,lang){const b=C.balances(l);return toolbar(tx(lang,'这趟旅行，账目一目了然','Your trip, clearly accounted for'),tx(lang,'付款、消费分摊和还款分开计算。正数应收回，负数应补付。','Payments, consumption shares and repayments are separate. Positive balances receive; negative balances pay.'),lang)+metrics(l,lang)+`<div class="grid"><div><section class="card"><div class="section-head"><h3>${tx(lang,'每个人的账','Everyone’s balance')}</h3><small>${l.base}</small></div>
    <div class="table-wrap"><table><thead><tr><th>${tx(lang,'成员','Person')}</th><th class="num">${tx(lang,'净垫付','Net paid')}</th><th class="num">${tx(lang,'应分摊','Share')}</th><th class="num">${tx(lang,'当前余额','Balance')}</th></tr></thead><tbody>${b.people.map(p=>`<tr><td>${who(l,p.id)}</td><td class="num">${fmt(p.paid,l.base,lang)}</td><td class="num">${fmt(p.share,l.base,lang)}</td><td class="num ${p.balance>0?'positive':p.balance<0?'negative':''}"><b>${p.balance>0?'+':''}${fmt(p.balance,l.base,lang)}</b><br><small>${p.balance>0?tx(lang,'应收回','To receive'):p.balance<0?tx(lang,'应补付','To pay'):tx(lang,'已平','Balanced')}</small></td></tr>`).join('')}</tbody></table></div>
    <p class="muted" style="margin-top:13px">${tx(lang,'余额＝净垫付－应分摊＋已转出还款－已收到还款。','Balance = net paid − assigned share + repayments sent − repayments received.')}</p></section>
    <section class="card"><div class="section-head"><h3>${tx(lang,'花在哪里','Spending by category')}</h3><small>${tx(lang,'已扣退款','After refunds')}</small></div>${C.CATEGORIES.filter(k=>b.categories[k]!==0).map(k=>`<div class="bar-row"><div class="bar-label"><span>${tr(lang,CAT[k])}</span><b>${money(b.categories[k],l,lang)}</b></div><div class="bar-track"><i style="width:${Math.max(0,b.categories[k])/Math.max(1,...Object.values(b.categories).map(Math.abs))*100}%"></i></div></div>`).join('')||`<p class="muted">${tx(lang,'记下第一笔费用后，这里会显示分类汇总。','Record your first expense to see category totals.')}</p>`}</section></div>
    <div><section class="card"><div class="section-head"><h3>${tx(lang,'建议怎样结清','Suggested repayments')}</h3><span class="pill">${b.suggestions.length} ${tx(lang,'笔','transfers')}</span></div>${b.suggestions.length?b.suggestions.map((s,i)=>`<div class="transfer"><div class="who"><strong>${esc(name(l,s.from))}</strong> → <strong>${esc(name(l,s.to))}</strong><small>${tx(lang,'先实际转账，再记入账本','Transfer the money first, then record it')}</small></div><div style="text-align:right"><div class="sum">${money(s.minor,l,lang)}</div>${btn(tx(lang,'记录还款','Record payment'),'suggest-transfer','teal',`data-index="${i}"`)}</div></div>`).join(''):`<div class="empty"><h3>✓</h3><p>${tx(lang,'当前没有需要结清的金额。','There is nothing outstanding at the moment.')}</p></div>`}<div class="notice warn">${tx(lang,'这里只给结算建议，不会操作银行或自动转钱。转账记录必须对应已经发生的付款。','Suggestions do not move money or access a bank. Record only repayments that have actually happened.')}</div></section>
    <section class="card"><h3>${tx(lang,'备份与交接','Backup and handover')}</h3><p class="muted" style="margin:10px 0 14px">${tx(lang,'建议一人维护主账本。导出 JSON 可交给同伴查看；导入会替换，不会自动合并。','Keep one master ledger. Export JSON to share a copy; importing replaces records rather than merging them.')}</p><div class="backup-controls">${btn(tx(lang,'导出 JSON','Export JSON'),'export-json')}${btn(tx(lang,'导入','Import'),'import')}${btn(tx(lang,'明细 CSV','Details CSV'),'export-csv')}</div></section></div></div>`;}
  function entries(l,u,lang){
    const dates=[...new Set(l.expenses.map(e=>e.date))].sort();
    let rows=l.expenses.filter(e=>(!u.dayFilter||e.date===u.dayFilter)&&(!u.categoryFilter||e.category===u.categoryFilter));
    if(u.query){const q=u.query.toLocaleLowerCase();rows=rows.filter(e=>[e.title,e.place,e.notes,name(l,e.payer)].join(' ').toLocaleLowerCase().includes(q));}
    rows=[...rows].sort((a,b)=>b.date.localeCompare(a.date)||b.updatedAt.localeCompare(a.updatedAt));
    const total=rows.reduce((s,e)=>s+(e.type==='refund'?-1:1)*e.baseMinor,0);
    return toolbar(tx(lang,'逐笔费用','Expense records'),tx(lang,'退款单独记为退款；成员之间的转账请记在“还款”中。','Record refunds as refunds. Use the Repayments section for money transferred between members.'),lang)+
      `<div class="filters"><label>${tx(lang,'日期','Day')}<select data-aa-filter="day">${option('',tx(lang,'全部行程','All days'),u.dayFilter)}${dates.map(d=>option(d,d,u.dayFilter)).join('')}</select></label><label>${tx(lang,'分类','Category')}<select data-aa-filter="category">${option('',tx(lang,'全部分类','All categories'),u.categoryFilter)}${C.CATEGORIES.map(k=>option(k,tr(lang,CAT[k]),u.categoryFilter)).join('')}</select></label><input id="aa-search" type="search" value="${esc(u.query||'')}" maxlength="100" placeholder="${tx(lang,'搜索说明、付款人或地点','Search title, payer or place')}" aria-label="${tx(lang,'搜索费用','Search expenses')}"></div>
      <div class="section-head"><small>${rows.length} ${tx(lang,'笔记录','records')}</small><strong>${tx(lang,'筛选合计：','Filtered net: ')}${money(total,l,lang)}</strong></div>
      <div class="list">${rows.map(e=>`<article class="entry"><div class="entry-main"><strong>${e.type==='refund'?'<span class="pill rust">'+tx(lang,'退款','Refund')+'</span> ':''}${esc(e.title)}</strong><small>${esc(e.date)} · ${tr(lang,CAT[e.category])}${e.day?' · '+e.day.toUpperCase():''}${e.place?' · '+esc(e.place):''}</small>
      <small>${esc(name(l,e.payer))} ${e.type==='refund'?tx(lang,'收到退款','received refund'):tx(lang,'付款','paid')} · ${e.split.length} ${tx(lang,'人分摊','participants')}${e.notes?' · '+esc(e.notes):''}</small></div><div class="entry-value"><b class="${e.type==='refund'?'positive':''}">${e.type==='refund'?'−':''}${money(e.baseMinor,l,lang)}</b><small>${esc(e.amount)} ${e.currency}${e.currency!==l.base?' · '+(e.fx.mode==='charged'?tx(lang,'按扣款额','actual charge'):tx(lang,'手填汇率','manual rate')):''}</small><div class="entry-actions"><button class="text-btn" data-aa-action="edit-expense" data-id="${e.id}">${tx(lang,'查看／修改','View / edit')}</button><button class="text-btn danger" data-aa-action="delete-expense" data-id="${e.id}">${tx(lang,'删除','Delete')}</button></div></div></article>`).join('')||`<section class="card empty"><h3>${tx(lang,'还没有匹配的费用','No matching expenses')}</h3><p>${tx(lang,'从酒店、租车或第一顿饭开始记。','Start with a hotel, car rental or your first meal.')}</p>${btn(tx(lang,'记第一笔','Add an expense'),'new-expense','primary')}</section>`}</div>`;
  }
  function repayments(l,u,lang){return toolbar(tx(lang,'真实发生的还款','Recorded repayments'),tx(lang,'这些记录会减少待结清余额，但不会增加旅行支出。','These records reduce outstanding balances; they do not increase trip spending.'),lang,false)+
    `<div class="actions" style="margin-bottom:18px">${btn(tx(lang,'＋ 记录已还款','＋ Record a repayment'),'new-transfer','primary')}</div><div class="list">${[...l.settlements].sort((a,b)=>b.date.localeCompare(a.date)).map(s=>`<article class="entry"><div class="entry-main"><strong>${esc(name(l,s.from))} → ${esc(name(l,s.to))}</strong><small>${s.date}${s.notes?' · '+esc(s.notes):''}</small></div><div class="entry-value"><b>${money(s.minor,l,lang)}</b><div class="entry-actions"><button class="text-btn" data-aa-action="edit-transfer" data-id="${s.id}">${tx(lang,'修改','Edit')}</button><button class="text-btn danger" data-aa-action="delete-transfer" data-id="${s.id}">${tx(lang,'删除','Delete')}</button></div></div></article>`).join('')||`<section class="card empty"><h3>${tx(lang,'尚未记录成员之间的还款','No repayments recorded')}</h3><p>${tx(lang,'结算建议不等于已付款；完成转账后再记入。','A suggested transfer is not a payment. Record it after money has actually changed hands.')}</p></section>`}</div>`;}
  function offlineDownload(u,lang){
    const label=tx(lang,'下载离线账本','Download offline ledger');
    return u.fileMode ? btn(label,'download-offline','','data-aa-offline') : `<a class="btn" data-aa-offline href="iceland-aa-ledger.html" download>${label}</a>`;
  }
  function people(l,u,lang){return toolbar(tx(lang,'同行人与结算设置','People and settlement settings'),tx(lang,'不预设人数或姓名。新增成员不会被自动加入以前的消费。','No names or group size are assumed. New participants are not added to existing expenses.'),lang,false)+`<div class="grid"><section class="card"><h3>${tx(lang,'成员','Participants')} <small>${l.people.length}/30</small></h3>
    ${l.people.map(p=>`<form class="people-row" data-aa-rename="${p.id}"><span class="avatar">${esc(p.name.slice(0,1))}</span><input name="name" value="${esc(p.name)}" maxlength="50" required aria-label="${tx(lang,'修改姓名','Rename')} ${esc(p.name)}"><button class="btn" type="submit">${tx(lang,'保存','Save')}</button><button class="text-btn danger" type="button" data-aa-action="remove-person" data-id="${p.id}">${tx(lang,'移除','Remove')}</button></form>`).join('')}
    <form id="aa-add-person" class="onboard" style="margin-top:20px"><input name="name" maxlength="50" required aria-label="${tx(lang,'新成员姓名','New participant name')}" placeholder="${tx(lang,'新成员称呼','New companion’s name')}"><button type="submit" class="btn primary">${tx(lang,'添加','Add')}</button></form><p class="muted" style="margin-top:12px">${tx(lang,'有关联账目的成员不能移除，但可改名；账目始终用稳定编号关联。','Participants referenced by records cannot be removed, but can be renamed. Entries use stable IDs.')}</p></section>
    <div><section class="card"><h3>${tx(lang,'统一结算币种','Settlement currency')}</h3><form id="aa-base-form" style="margin-top:14px"><div class="field"><label for="aa-base">${tx(lang,'本位币','Base currency')}</label><select id="aa-base" name="base" ${locked(l)?'disabled':''}>${Object.keys(C.CURRENCIES).map(c=>option(c,c,l.base)).join('')}</select></div>${!locked(l)?`<button type="submit" class="btn" style="margin-top:10px">${tx(lang,'保存币种','Save currency')}</button>`:''}</form><p class="muted" style="margin-top:12px">${locked(l)?tx(lang,'已有交易历史，本位币已锁定，防止旧金额被错误解释。','Transactions exist, so the base currency is locked to protect historic amounts.'):tx(lang,'记第一笔账前可以更改。每笔外币消费保留自己的换算依据。','Choose before the first transaction. Each foreign-currency entry keeps its own conversion basis.')}</p></section>
    <section class="card"><h3>${tx(lang,'隐私与设备','Privacy and devices')}</h3><ul class="rules"><li>${tx(lang,'费用只保存在当前浏览器，不上传 GitHub；这不是加密保险库。','Records stay in this browser and are not uploaded to GitHub. This is not an encrypted vault.')}</li><li>${tx(lang,'清除浏览器数据、使用隐私模式或更换设备可能丢失本地记录，请导出备份。','Clearing browser data, private browsing or changing devices may lose local records. Export backups.')}</li><li>${tx(lang,'分享网址不会同步账本。没有多人实时编辑，也不合并多个副本。','Sharing a URL does not sync the ledger. There is no real-time collaboration or copy merging.')}</li><li>${tx(lang,'不需要银行卡、验证码或转账权限。','No bank-card details, verification codes or transfer permissions are needed.')}</li></ul><div class="backup-controls">${btn(tx(lang,'导出 JSON','Export JSON'),'export-json')}${btn(tx(lang,'导入账本','Import ledger'),'import')}${btn(tx(lang,'CSV 明细','CSV details'),'export-csv')}${u.inAtlas?offlineDownload(u,lang):''}</div></section></div></div>`;}
  function history(l,u,lang){const actions={create:['新增','Created'],edit:['修改','Edited'],delete:['删除','Deleted'],'add-person':['添加成员','Added participant'],'rename-person':['成员改名','Renamed participant'],'remove-person':['移除成员','Removed participant'],'base-change':['更改本位币','Changed base currency']};
    return toolbar(tx(lang,'每次修改，都有记录','A record of each change'),tx(lang,'这是本设备账本的修改记录，不是 GitHub 提交历史。导出 JSON 会包含这些记录；它们不是防篡改审计。','This is the local ledger history, not GitHub commit history. JSON exports include it; it is not a tamper-proof audit.'),lang,false)+
      `<div class="section-head"><span class="pill">${tx(lang,'账本修订','Ledger revision')} r${l.revision}</span><small>${l.audit.length} ${tx(lang,'项变更','changes')}</small></div>${[...l.audit].reverse().map(a=>`<details class="audit"><summary><strong>r${a.revision} · ${tr(lang,actions[a.action])}</strong> · ${esc(a.after?.title||a.before?.title||a.after?.name||a.before?.name||a.entity)}<br><small>${esc(a.at.replace('T',' ').slice(0,19))} UTC</small></summary><div class="compare"><div><small>${tx(lang,'修改前','Before')}</small><pre>${esc(JSON.stringify(a.before,null,2))}</pre></div><div><small>${tx(lang,'修改后','After')}</small><pre>${esc(JSON.stringify(a.after,null,2))}</pre></div></div></details>`).join('')||`<div class="card empty"><p>${tx(lang,'添加成员或第一笔费用后，会在这里出现记录。','Changes will appear after you add a participant or an entry.')}</p></div>`}`;
  }
  function preview(l,d,lang){try{const n=C.normalizeExpense({...d,id:d.id||'preview',createdAt:d.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()},l);
    return `<small>${tx(lang,'本位币总额','Base-currency total')}</small><div class="preview-amount">${d.type==='refund'?'−':''}${money(n.baseMinor,l,lang)}</div><h3>${tx(lang,'本笔分摊','This entry’s shares')}</h3><ul>${n.shares.map(s=>`<li><span>${esc(name(l,s.personId))}</span><strong>${d.type==='refund'?'−':''}${money(s.minor,l,lang)}</strong></li>`).join('')}</ul><p class="muted">${tx(lang,'尾差按最大余数分配，同余时按名单顺序分配；分摊之和等于总额。','Rounding uses largest remainders; ties follow list order. Shares always add up to the total.')}</p>`;
    }catch(e){return `<small>${tx(lang,'分摊预览','Split preview')}</small><div class="preview-amount">${l.base} —</div><p class="muted">${tx(lang,'填写说明、金额、换算信息和参与人后，这里会显示每人分摊额。','Complete the title, amount, conversion and participants to preview shares.')}</p><div class="notice warn">${err(lang,e)}</div>`;}}
  function expenseForm(l,u,lang){const d=u.draft||newDraft(l);return toolbar(d.id?tx(lang,'查看与修改这笔账','Review and edit this entry'):tx(lang,'记下一笔费用','Add an expense'),tx(lang,'付款人不一定参与消费。只勾选实际分摊的人。','The payer need not be a consumer. Select only those sharing the cost.'),lang,false)+
    `<form id="aa-expense-form"><div class="form-grid"><section class="card"><div class="fields">
    <div class="field"><label for="aa-type">${tx(lang,'类型','Entry type')}</label><select id="aa-type" name="type">${option('expense',tx(lang,'支出／垫付','Expense / advance'),d.type)}${option('refund',tx(lang,'退款（减少支出）','Refund (reduces spending)'),d.type)}</select></div>
    <div class="field"><label for="aa-date">${tx(lang,'付款日期','Payment date')}</label><input id="aa-date" type="date" name="date" value="${esc(d.date)}" required></div>
    <div class="field full"><label for="aa-title-input">${tx(lang,'消费说明','Description')}</label><input id="aa-title-input" name="title" maxlength="120" required value="${esc(d.title)}" placeholder="${tx(lang,'例如 同行午餐','e.g. lunch together')}"></div>
    <div class="field"><label for="aa-category">${tx(lang,'分类','Category')}</label><select id="aa-category" name="category">${C.CATEGORIES.map(k=>option(k,tr(lang,CAT[k]),d.category)).join('')}</select></div>
    <div class="field full"><label for="aa-place">${tx(lang,'地点（可选）','Place (optional)')}</label><input id="aa-place" name="place" maxlength="160" value="${esc(d.place)}"></div>
    <div class="field"><label for="aa-amount">${tx(lang,'原币金额（正数）','Original amount (positive)')}</label><input id="aa-amount" name="amount" inputmode="decimal" maxlength="24" value="${esc(d.amount)}" required placeholder="0${d.currency==='ISK'?'':'.00'}"><small>${tx(lang,'不用千位分隔符；ISK 整数，其余最多两位小数。','No thousands separators. Whole ISK, otherwise two decimal places.')}</small></div>
    <div class="field"><label for="aa-currency">${tx(lang,'支付币种','Paid currency')}</label><select id="aa-currency" name="currency">${Object.keys(C.CURRENCIES).map(c=>option(c,c,d.currency)).join('')}</select></div>
    ${d.currency!==l.base?`<div class="field full"><label for="aa-fxmode">${tx(lang,'换算到','Convert to')} ${l.base}</label><select id="aa-fxmode" name="fxMode">${option('charged',tx(lang,'填写银行卡实际扣款额（优先）','Actual card charge (preferred)'),d.fx?.mode==='rate'?'rate':'charged')}${option('rate',tx(lang,'使用手动汇率','Use a manual exchange rate'),d.fx?.mode)}</select></div>
    ${d.fx?.mode==='rate'?`<div class="field full"><label for="aa-rate">1 ${d.currency} = ? ${l.base}</label><input id="aa-rate" name="rate" inputmode="decimal" maxlength="24" value="${esc(d.fx.rate||'')}" required><small>${tx(lang,'不自动抓取汇率；最多八位小数。本笔会保留该汇率，不影响旧账。','No live rate feed. Up to eight decimals. This rate is saved for this entry only.')}</small></div>`:
    `<div class="field full"><label for="aa-charged">${tx(lang,'实际扣款总额','Actual total charged')} (${l.base})</label><input id="aa-charged" name="charged" inputmode="decimal" maxlength="24" value="${esc(d.fx?.charged||'')}" required><small>${tx(lang,'使用你们约定的实付金额；退款时填写实际退回的本位币金额。','Use the agreed actual charge; for a refund, use the amount actually refunded in the base currency.')}</small></div>`}`:''}
    <div class="field full"><label for="aa-payer">${d.type==='refund'?tx(lang,'退款退给谁','Who received the refund'):tx(lang,'谁先付款','Who paid')}</label><select id="aa-payer" name="payer">${l.people.map(p=>option(p.id,p.name,d.payer)).join('')}</select></div>
    <div class="field full"><label for="aa-mode">${tx(lang,'怎样分摊','How to split')}</label><select id="aa-mode" name="splitMode">${option('equal',tx(lang,'选中成员均摊','Split equally among selected people'),d.splitMode)}${option('weights',tx(lang,'按份额／比例','By shares / ratio'),d.splitMode)}${option('exact',tx(lang,'每人指定本位币金额','Exact amount per person in base currency'),d.splitMode)}</select></div></div>
    <div class="split-head"><h3>${tx(lang,'参与分摊的人','Who shares the cost')}</h3><div><button type="button" class="text-btn" data-aa-action="all-split">${tx(lang,'全选','Select all')}</button><button type="button" class="text-btn" data-aa-action="none-split">${tx(lang,'清空','Clear')}</button></div></div>
    ${l.people.map(p=>{const row=d.split.find(s=>s.personId===p.id);return `<div class="split-row"><label><input type="checkbox" name="participant" value="${p.id}" ${row?'checked':''}>${esc(p.name)}</label>${d.splitMode==='equal'?`<span class="unit">${tx(lang,'均摊','Equal')}</span>`:`<input type="text" name="share_${p.id}" aria-label="${esc(p.name)} ${d.splitMode==='exact'?l.base:tx(lang,'份额','shares')}" inputmode="decimal" value="${esc(row?.value||(d.splitMode==='weights'?'1':''))}" ${row?'':'disabled'} placeholder="${d.splitMode==='exact'?l.base:'1'}">`}</div>`;}).join('')}
    ${d.splitMode==='weights'?`<small>${tx(lang,'例如 2、1、1 表示承担 50%、25%、25%。','For example, 2, 1, 1 means 50%, 25%, 25%.')}</small>`:d.splitMode==='exact'?`<small>${tx(lang,'全部按','All exact shares use')} ${l.base}${tx(lang,' 填写，之和须等于本位币总额。',' and must equal the base-currency total.')}</small>`:''}
    <div class="field" style="margin-top:20px"><label for="aa-notes">${tx(lang,'备注／凭证说明','Notes / receipt reference')}</label><textarea id="aa-notes" name="notes" maxlength="2000">${esc(d.notes)}</textarea></div><div class="error-msg" id="aa-form-error" role="alert"></div><div class="form-footer">${btn(tx(lang,'取消','Cancel'),'cancel-form')}<button type="submit" class="btn primary" ${u.conflict||u.corrupt?'disabled':''}>${tx(lang,'保存这笔账','Save entry')}</button></div></section>
    <aside class="card preview"><div id="aa-live-preview" aria-live="polite">${preview(l,d,lang)}</div><div class="notice">${d.type==='refund'?tx(lang,'退款按选中的人冲减支出，不是成员之间的还款。通常应沿用原消费的受益人和分摊比例。','A refund reduces the selected people’s costs. It is not a repayment between members. Normally use the original beneficiaries and split.'):tx(lang,'“付款人”与“分摊人”独立。有人只垫钱、没有消费，也可以正确结算。','Payer and beneficiaries are independent. Someone can advance money without sharing the cost.')}</div></aside></div></form>`;}
  function transferForm(l,u,lang){const d=u.transfer;return toolbar(tx(lang,'记录已经发生的还款','Record an actual repayment'),tx(lang,'此操作只记录账目，不会发起转账。','This only records the ledger entry. It does not initiate a transfer.'),lang,false)+`<form id="aa-transfer-form" class="card" style="max-width:740px"><div class="fields">
    <div class="field"><label for="aa-from">${tx(lang,'谁转出','From')}</label><select id="aa-from" name="from">${l.people.map(p=>option(p.id,p.name,d.from)).join('')}</select></div><div class="field"><label for="aa-to">${tx(lang,'谁收到','To')}</label><select id="aa-to" name="to">${l.people.map(p=>option(p.id,p.name,d.to)).join('')}</select></div>
    <div class="field"><label for="aa-transfer-amount">${tx(lang,'结算金额','Settlement amount')} (${l.base})</label><input id="aa-transfer-amount" inputmode="decimal" name="amount" value="${esc(d.amount)}" required></div>
    <div class="field"><label for="aa-transfer-date">${tx(lang,'实际转账日期','Actual payment date')}</label><input id="aa-transfer-date" type="date" name="date" value="${esc(d.date)}" required></div>
    <div class="field full"><label for="aa-transfer-notes">${tx(lang,'备注（跨币种还款可说明实际金额）','Notes (including currency details, if relevant)')}</label><textarea id="aa-transfer-notes" name="notes" maxlength="2000">${esc(d.notes||'')}</textarea><small>${tx(lang,'还款统一用本位币记录；若实际转了其他币种，请按双方认可的本位币金额填写并备注。','Record repayments in the base currency. If money moved in another currency, use the mutually agreed base value and explain in notes.')}</small></div></div>
    <label class="checkbox-line"><input type="checkbox" name="confirmed" required ${d.confirmed?'checked':''}>${tx(lang,'我确认这笔钱已经实际转给对方，不只是计划转账。','I confirm this money has already been paid, not merely planned.')}</label><div id="aa-form-error" class="error-msg" role="alert"></div><div class="form-footer">${btn(tx(lang,'取消','Cancel'),'cancel-form')}<button class="btn primary" type="submit" ${u.conflict||u.corrupt?'disabled':''}>${tx(lang,'记录还款','Record repayment')}</button></div></form>`;}
  function importPreview(l,u,lang) {
    const n=u.incoming, diff=C.compareBackup(l,n), t=(z,e)=>tx(lang,z,e);
    const relations={
      other:t('备份来自另一个账本。导入会用它替换本机账本。','This backup belongs to a different ledger and will replace this device’s ledger.'),
      older:t('这是本机账本的旧版本。替换后将回到该版本。','This is an older version of this ledger. Replacing will roll back to that version.'),
      newer:t('这是同一账本的后续版本。','This backup continues this ledger’s history.'),
      matching:t('两份账本的成员、费用、还款和修订记录一致。','Participants, expenses, repayments and revision history match.'),
      diverged:t('同一账本的两个副本有各自的修改。请核对两边的明细。','These copies of the same ledger have separate changes. Review both sets of records.'),
      unknown:t('账本编号相同。现有历史不足以确认版本先后，请核对记录差异。','The ledger IDs match. The available history cannot establish ancestry. Review the record differences.')
    };
    const localNet=C.balances(l).total, incomingNet=C.balances(n).total;
    const metrics=[
      [t('修订版本','Revision'),'r'+l.revision,'r'+n.revision],
      [t('净支出','Net spending'),money(localNet,l,lang),money(incomingNet,n,lang)],
      [t('成员','People'),l.people.length,n.people.length],
      [t('费用／退款','Expenses / refunds'),l.expenses.length,n.expenses.length],
      [t('还款','Repayments'),l.settlements.length,n.settlements.length]
    ];
    const labels={name:t('姓名','Name'),type:t('类型','Type'),date:t('日期','Date'),title:t('说明','Title'),
      category:t('分类','Category'),day:t('行程日','Trip day'),place:t('地点','Place'),notes:t('备注','Notes'),
      payer:t('付款人','Payer'),currency:t('原币','Currency'),amount:t('金额','Amount'),fx:t('换算方式','Conversion'),
      splitMode:t('分摊方式','Split mode'),split:t('分摊成员／份额','Participants / shares'),from:t('转出人','From'),to:t('收款人','To')};
    function describe(entity,row,ledger) {
      if(entity==='person')return t('成员','Participant')+' · '+row.name;
      if(entity==='settlement')return [row.date,name(ledger,row.from)+' → '+name(ledger,row.to),ledger.base+' '+row.amount].join(' · ');
      return [row.date,row.title,(row.type==='refund'?'−':'')+row.currency+' '+row.amount].join(' · ');
    }
    function fieldValue(row,key,ledger) {
      const value=row[key];
      if(['payer','from','to'].includes(key))return name(ledger,value);
      if(key==='split')return value.map(s=>{
        const person=name(ledger,s.personId);
        if(row.splitMode==='exact')return person+' '+ledger.base+' '+s.value;
        if(row.splitMode==='weights')return person+' × '+s.value;
        return person;
      }).join(', ');
      if(key==='fx')return value.mode==='identity'?ledger.base:value.mode==='charged'?t('实扣 ','Charged ')+ledger.base+' '+value.charged:'1 '+row.currency+' = '+value.rate+' '+ledger.base;
      if(key==='category')return tr(lang,CAT[value]);
      if(key==='day')return dayLabel(value,lang);
      if(key==='type')return value==='refund'?t('退款','Refund'):t('支出','Expense');
      if(key==='splitMode')return {equal:t('均摊','Equal'),weights:t('权重','Weights'),exact:t('指定金额','Exact amounts')}[value];
      return value||'—';
    }
    function group(label,items,renderItem) {
      if(!items.length)return '';
      return `<details class="audit"><summary>${esc(label)} (${items.length})</summary><ul class="import-records">${items.map(item=>'<li>'+renderItem(item)+'</li>').join('')}</ul></details>`;
    }
    const groups=[
      group(t('仅本机有，替换后会移除','Only on this device · removed by replacement'),diff.localOnly,item=>esc(describe(item.entity,item.local,l))),
      group(t('仅备份有，替换后会加入','Only in backup · added by replacement'),diff.backupOnly,item=>esc(describe(item.entity,item.incoming,n))),
      group(t('同一编号、内容不同','Same ID, different contents'),diff.changed,item=>{
        const detail=item.fields.map(key=>`<li><b>${esc(labels[key])}</b> · ${esc(fieldValue(item.local,key,l))} → ${esc(fieldValue(item.incoming,key,n))}</li>`).join('');
        return esc(describe(item.entity,item.local,l))+(item.bothEdited?' · '+t('两个副本都改过','Edited in both copies'):'')+`<ul>${detail}</ul>`;
      })
    ].join('');
    const delta=incomingNet-localNet;
    const netChange=l.base===n.base?t('替换后净支出变化','Net spending change')+' · '+(delta>0?'+':'')+money(delta,l,lang):t('两份账本的本位币不同，应分别核对金额。','The settlement currencies differ. Compare the amounts in their respective currencies.');
    return toolbar(t('确认导入的账本','Review the imported ledger'),t('请核对整本替换后的变化。','Review what replacing this ledger will change.'),lang,false)+
      `<section class="card"><div class="notice ${['older','diverged','unknown','other'].includes(diff.relation)?'warn':''}">${relations[diff.relation]}</div>
      <div class="table-wrap"><table><thead><tr><th></th><th>${t('当前账本','Current')}</th><th>${t('将导入','Incoming')}</th></tr></thead><tbody>${metrics.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')}</tbody></table></div>
      <p class="import-net">${esc(netChange)}</p>${groups}<div class="notice warn">${t('替换前会尝试下载本页账本。请保管旧副本，方便恢复。','A download of this tab’s ledger will be attempted before replacement. Keep the old copy for recovery.')}</div>
      <div class="form-footer">${btn(t('取消','Cancel'),'cancel-import')}${btn(t('备份当前并替换','Back up current & replace'),'confirm-import','primary')}</div></section>`;
  }
  function render(l,u,lang){
    const t=(z,e)=>tx(lang,z,e);let content;
    if(u.view==='form')content=expenseForm(l,u,lang);
    else if(u.view==='transfer-form')content=transferForm(l,u,lang);
    else if(u.view==='import-preview'&&u.incoming)content=importPreview(l,u,lang);
    else if(!l.people.length&&u.view!=='people'&&u.view!=='history')content=onboarding(l,lang);
    else content=({summary,entries,repayments,people,history}[u.view]||summary)(l,u,lang);
    return `<div class="shell"><header class="head"><div class="brand"><span class="logo" aria-hidden="true">AA</span><div><span class="eyebrow">ICELAND / SHARED EXPENSES</span><h1 id="aa-title">${t('旅行 AA 账本','Trip expense ledger')}</h1></div></div><div class="head-actions">${btn(t('导出备份','Export backup'),'export-json','backup-trigger')}${btn(lang==='en'?'中文':'English','language','teal lang-btn')}${u.standalone?'':btn('×','close','icon',`aria-label="${t('关闭账本','Close ledger')}"`)}</div></header>
    <nav class="tabs" aria-label="${t('账本分类','Ledger sections')}">${[['summary','总览','Overview'],['entries','明细','Expenses'],['repayments','还款','Repayments'],['people','成员／设置','People / settings'],['history','修改记录','History']].map(([key,z,e])=>`<button class="tab" data-aa-action="tab" data-view="${key}" ${key===u.view?'aria-current="page"':''}>${t(z,e)}</button>`).join('')}</nav>
    <main class="body" id="aa-body">${u.demo?`<div class="notice warn">${t('演示模式：以下姓名、金额均为虚构示例，不会写入或覆盖个人账本。','DEMO: names and amounts below are fictional. Changes do not overwrite your personal ledger.')} ${btn(t('退出示例','Exit demo'),'exit-demo')}</div>`:''}
    ${u.corrupt?`<div class="notice error">${t('发现无法读取的本地账本，已阻止覆盖。请先导出原始数据，再导入有效备份。','The saved ledger could not be read. Overwriting is blocked. Export the raw data, then import a valid backup.')} ${btn(t('保存原始数据','Save raw data'),'export-raw')}${btn(t('导入备份','Import backup'),'import')}</div>`:''}
    ${u.conflict?`<div class="notice error">${t('另一标签页修改了账本。为避免覆盖，当前编辑暂不能保存。请导出本页备份，然后重新载入。','Another tab changed the ledger. Saving is paused to prevent overwriting. Export this copy, then reload.')} ${btn(t('导出本页','Export this copy'),'export-json')}${btn(t('重新载入','Reload'),'reload')}</div>`:''}
    ${u.memoryOnly?`<div class="notice warn">${t('浏览器未允许持久保存，当前修改只在内存中；关闭或刷新前务必导出 JSON。','Persistent storage is unavailable. Changes are in memory only. Export JSON before closing or refreshing.')}</div>`:''}
    ${u.fileMode?`<div class="notice standalone-tip">${t('本地 HTML 的保存方式因浏览器而异。请定期导出 JSON，勿把本地文件存储视为可靠备份。','Storage for local HTML files varies by browser. Export JSON regularly; local-file storage is not a reliable backup.')}</div>`:''}${content}</main>
    <footer class="privacy"><span>${t('仅本设备 · 无自动转账 · 无多人实时同步','On this device only · no money transfers · no real-time sync')}</span><span class="rev">v${C.VERSION} · r${l.revision} · ${l.base}</span></footer><div class="toast" id="aa-toast" role="status" hidden></div><input id="aa-import-file" type="file" accept="application/json,.json" hidden></div>`;
  }
  function mount(w){
    if(api.mounted||!w.document||!C)return;api.mounted=true;
    const doc=w.document,standalone=doc.documentElement.hasAttribute('data-aa-standalone');
    const host=doc.createElement('div');host.id='iceland-aa-ledger-host';const shadow=host.attachShadow({mode:'open'});
    const style=doc.createElement('style');style.textContent=w.ICELAND_AA_STYLES||'';shadow.append(style);
    const dialog=doc.createElement('dialog');dialog.setAttribute('aria-labelledby','aa-title');shadow.append(dialog);doc.body.append(host);
    let lang=doc.documentElement.lang.toLowerCase().startsWith('en')?'en':'zh',l=C.newLedger(),savedRaw=null,rawCorrupt='',demoOriginal=null,timer;
    const u={view:'summary',draft:null,transfer:null,query:'',dayFilter:'',categoryFilter:'',demo:false,conflict:false,corrupt:false,memoryOnly:false,standalone,inAtlas:!standalone,fileMode:w.location.protocol==='file:'};
    const q=s=>shadow.querySelector(s),qs=s=>[...shadow.querySelectorAll(s)],t=(z,e)=>tx(lang,z,e);
    // null means known empty; undefined means we could not inspect this origin.
    function storageGet(){try{return w.localStorage.getItem(KEY);}catch{u.memoryOnly=true;return undefined;}}
    function load(){
      const raw=storageGet();savedRaw=raw;u.corrupt=false;rawCorrupt='';
      if(raw){try{l=C.validate(JSON.parse(raw));}catch{u.corrupt=true;rawCorrupt=raw;l=C.newLedger();}}
      else l=C.newLedger();
    }
    load();
    function setOpenURL(open){if(standalone)return;try{const url=new URL(w.location.href);open?url.searchParams.set('ledger','1'):url.searchParams.delete('ledger');w.history.replaceState(w.history.state,'',url);}catch{}}
    function draw(scroll=false){const top=q('#aa-body')?.scrollTop||0;dialog.innerHTML=render(l,u,lang);if(!scroll)q('#aa-body').scrollTop=top;}
    function say(message){const node=q('#aa-toast');if(!node)return;w.clearTimeout(timer);node.textContent=message;node.hidden=false;timer=w.setTimeout(()=>node.hidden=true,5000);}
    function showError(error){const node=q('#aa-form-error');if(node)node.textContent=err(lang,error);else say(err(lang,error));}
    function capture(){
      const f=q('#aa-expense-form');
      if(f){const data=new FormData(f),d=u.draft||newDraft(l);u.draft={...d,type:data.get('type'),date:data.get('date'),title:data.get('title'),category:data.get('category'),day:data.get('day') ?? d.day ?? '',place:data.get('place'),amount:data.get('amount'),currency:data.get('currency'),payer:data.get('payer'),splitMode:data.get('splitMode'),notes:data.get('notes'),
        fx:{mode:data.get('fxMode')||'identity',charged:data.get('charged')||'',rate:data.get('rate')||''},
        split:data.getAll('participant').map(personId=>({personId,...(data.get('splitMode')==='equal'?{}:{value:data.get('share_'+personId)||''})}))};}
      const tf=q('#aa-transfer-form');if(tf){const data=new FormData(tf);u.transfer={...u.transfer,...Object.fromEntries(data),confirmed:data.has('confirmed')};}
    }
    function remember(){
      try{w.sessionStorage.setItem(DRAFT_KEY,JSON.stringify({ledgerId:u.demo?demoOriginal?.ledgerId:l.ledgerId,revision:u.demo?demoOriginal?.revision:l.revision,view:u.view,draft:u.draft,transfer:u.transfer,demo:u.demo,demoLedger:u.demo?l:null}));return true;}catch{return false;}
    }
    function forget(){try{w.sessionStorage.removeItem(DRAFT_KEY);}catch{}u.draft=null;u.transfer=null;}
    function download(filename,data,type='application/json'){
      const blob=new Blob([data],{type}),url=URL.createObjectURL(blob),a=doc.createElement('a');a.href=url;a.download=filename;doc.body.append(a);a.click();a.remove();w.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function exportJSON(prefix='iceland-aa'){
      download(`${prefix}-r${l.revision}-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify(l,null,2));
    }
    function persist(next,beforeWrite) {
      const current=storageGet();
      // Even after a quota failure, the last observed disk snapshot is our baseline.
      // With no initial read, only a currently empty slot is safe to claim.
      if(u.conflict || (current!==undefined && current!==(savedRaw??null))){
        u.conflict=true;draw();say(t('其他标签页的修改已保留。请先导出本页，再重新载入。','Changes from the other tab were preserved. Export this copy, then reload.'));
        return false;
      }
      beforeWrite?.();
      if(current===undefined)return true;
      const encoded=JSON.stringify(next);
      try{w.localStorage.setItem(KEY,encoded);savedRaw=encoded;u.memoryOnly=false;}
      catch{u.memoryOnly=true;}
      return true;
    }
    async function lockedWork(fn){if(w.navigator.locks?.request)return w.navigator.locks.request(KEY,fn);return fn();}
    async function commit(action,payload,after){
      if(u.busy)return;u.busy=true;
      try{await lockedWork(()=>{
        if(!u.demo&&u.corrupt){say(t('原账本读取失败，不能覆盖。请导出原始数据并导入备份。','The saved ledger is unreadable. Export raw data and import a backup.'));return;}
        const next=C.change(l,action,payload);
        if(!u.demo&&!persist(next))return;
        l=next;after?.();draw();say(u.demo?t('示例已更新，未写入个人账本。','Demo updated; personal records unchanged.'):u.memoryOnly?t('仅保存在内存，请立即导出备份。','Saved in memory only. Export a backup now.'):t('账目已保存在本设备。','Saved on this device.'));
      });}catch(error){showError(error);}finally{u.busy=false;}
    }
    function abandonDraft(){if(['form','transfer-form'].includes(u.view))return w.confirm(t('离开将放弃尚未保存的表单内容。继续吗？','Leave and discard the unsaved form?'));return true;}
    function navigate(view){if(!abandonDraft())return;forget();u.view=view;draw(true);}
    function open(context={}){
      lang=doc.documentElement.lang.toLowerCase().startsWith('en')?'en':'zh';
      if(!dialog.open){const current=storageGet();if(!u.demo&&!u.corrupt&&!u.memoryOnly&&current!==savedRaw){if(u.draft||u.transfer)u.conflict=true;else load();}}
      if(context.newEntry){if(u.draft||u.transfer){if(!w.confirm(t('替换当前尚未保存的表单？','Replace the current unsaved form?')))return;}
        if(l.people.length){u.draft=newDraft(l,context);u.view='form';}else{u.view='people';}}
      draw();if(!dialog.open)dialog.showModal();setOpenURL(true);
    }
    api.open=open;api.close=()=>dialog.close();
    function startExpense(entry){if(!l.people.length){u.view='people';draw(true);say(t('请先添加成员。','Add participants first.'));return;}
      u.draft=entry?C.clone(entry):newDraft(l);u.transfer=null;u.view='form';draw(true);}
    function startTransfer(entry){if(l.people.length<2){u.view='people';draw(true);say(t('还款至少需要两名成员。','Repayments need at least two participants.'));return;}
      u.transfer=entry?C.clone(entry):{from:l.people[0].id,to:l.people[1].id,amount:'',date:dateToday(),notes:'',confirmed:false};u.draft=null;u.view='transfer-form';draw(true);}
    async function chooseLanguage(){capture();const ok=remember(),siteToggle=!standalone && doc.querySelector('[data-ex-lang]');
      if(siteToggle&&!u.memoryOnly&&(!u.demo||savedRaw)&&(!(u.draft||u.transfer)||ok)){siteToggle.click();return;}
      lang=lang==='zh'?'en':'zh';if(standalone){doc.documentElement.lang=lang==='en'?'en':'zh-CN';try{const url=new URL(w.location.href);url.searchParams.set('lang',lang);w.history.replaceState(w.history.state,'',url);}catch{};}
      draw();
    }
    shadow.addEventListener('click',async e=>{
      const b=e.target.closest('[data-aa-action]');if(!b)return;const a=b.dataset.aaAction;
      if(a==='close'){capture();remember();dialog.close();return;}
      if(a==='language')return chooseLanguage();
      if(a==='tab')return navigate(b.dataset.view);
      if(a==='download-offline'){
        // Reconstruct the distributed file from the static template and the original
        // script element. Live form fields and localStorage never enter this copy.
        const html=offlineTemplate.replace('<!-- standalone-ledger -->',()=>'<script>'+runtimeSource+'</'+'script>');
        download('iceland-aa-ledger.html',html,'text/html;charset=utf-8');return;
      }
      if(a==='export-json'){capture();exportJSON();say(t('已发起备份下载。未保存的表单不包含在备份中。','Backup download started. Unsaved form edits are not included.'));return;}
      if(a==='export-csv'){download(`iceland-aa-details-${l.base}.csv`,C.exportCSV(l,lang),'text/csv;charset=utf-8');return;}
      if(a==='import'){if(u.demo){say(t('请先退出示例，再导入个人账本。','Exit the demo before importing a personal ledger.'));return;}if(!abandonDraft())return;q('#aa-import-file').click();return;}
      if(a==='export-raw'){download('iceland-aa-recovery-raw.json',rawCorrupt||savedRaw||'{}');return;}
      if(a==='reload'){
        if(!w.confirm(t('重新载入会放弃本页未保存或仅在内存中的内容。确认已备份后继续。','Reload discards unsaved or memory-only work in this tab. Continue only after backing it up.')))return;
        u.demo=false;demoOriginal=null;u.memoryOnly=false;load();u.conflict=false;forget();u.view='summary';draw();return;
      }
      if(a==='demo'){if(!abandonDraft())return;if(!u.demo)demoOriginal=C.clone(l);l=C.demo();u.demo=true;u.view='summary';forget();draw(true);return;}
      if(a==='exit-demo'){if(!abandonDraft())return;l=demoOriginal||C.newLedger();u.demo=false;demoOriginal=null;forget();u.view='summary';draw(true);return;}
      if(a==='new-expense')return startExpense();
      if(a==='edit-expense')return startExpense(l.expenses.find(x=>x.id===b.dataset.id));
      if(a==='new-transfer')return startTransfer();
      if(a==='edit-transfer'){const s=l.settlements.find(s=>s.id===b.dataset.id);return startTransfer({...s,confirmed:true});}
      if(a==='suggest-transfer'){const s=C.balances(l).suggestions[Number(b.dataset.index)];if(s)startTransfer({from:s.from,to:s.to,amount:C.moneyString(s.minor,l.base),date:dateToday(),notes:'',confirmed:false});return;}
      if(a==='all-split'||a==='none-split'){qs('input[name=participant]').forEach(x=>{x.checked=a==='all-split';const n=q(`[name="share_${x.value}"]`);if(n)n.disabled=!x.checked;});capture();q('#aa-live-preview').innerHTML=preview(l,u.draft,lang);remember();return;}
      if(a==='cancel-form'){if(!abandonDraft())return;const was=u.view;forget();u.view=was==='form'?'entries':'repayments';draw(true);return;}
      if(a==='delete-expense'||a==='delete-transfer'){
        const entity=a==='delete-expense'?'expense':'settlement';if(!w.confirm(t('删除后会重新计算余额，修改前的内容仍保留在本账本历史中。确定删除？','Deleting recalculates balances. The old content remains in this ledger’s history. Delete?')))return;
        return commit(entity+':delete',{id:b.dataset.id});
      }
      if(a==='remove-person'){if(w.confirm(t('确定移除此成员？已有相关费用或还款的成员不能删除。','Remove this participant? Participants used by transactions cannot be deleted.')))return commit('person:remove',{id:b.dataset.id});return;}
      if(a==='cancel-import'){u.incoming=null;u.view='people';draw();return;}
      if(a==='confirm-import'){
        if(!u.incoming||u.demo)return;
        if(!w.confirm(t('确认替换当前账本？不会自动合并两个账本。','Replace the current ledger? The two ledgers will not be merged.')))return;
        await lockedWork(()=>{
          const incoming=C.validate(u.incoming);
          if(!persist(incoming,()=>{if(u.corrupt)download('iceland-aa-recovery-raw.json',rawCorrupt);else exportJSON('iceland-aa-before-import');}))return;
          l=incoming;u.corrupt=false;u.conflict=false;u.demo=false;demoOriginal=null;u.incoming=null;forget();u.view='summary';draw(true);
          say(u.memoryOnly?t('已导入内存。关闭前请导出本页账本。','Imported into memory. Export this copy before closing.'):t('已导入。请保留旧账本备份。','Imported. Keep the previous-ledger backup.'));
        });return;
      }
    });
    shadow.addEventListener('input',e=>{
      if(e.target.closest('#aa-expense-form')){capture();const p=q('#aa-live-preview');if(p)p.innerHTML=preview(l,u.draft,lang);remember();}
      if(e.target.closest('#aa-transfer-form')){capture();remember();}
      if(e.target.id==='aa-search'){
        const position=e.target.selectionStart;u.query=e.target.value;draw();const input=q('#aa-search');input.focus();try{input.setSelectionRange(position,position);}catch{}
      }
    });
    shadow.addEventListener('change',async e=>{
      const el=e.target;
      if(el.dataset.aaFilter){u[el.dataset.aaFilter==='day'?'dayFilter':'categoryFilter']=el.value;draw();return;}
      if(el.closest('#aa-expense-form')){
        if(el.name==='participant'){const input=q(`[name="share_${el.value}"]`);if(input)input.disabled=!el.checked;}
        capture();
        if(['type','currency','fxMode','splitMode'].includes(el.name)){
          if(el.name==='currency')u.draft.fx={mode:el.value===l.base?'identity':'charged',charged:'',rate:''};
          if(el.name==='splitMode')u.draft.split=u.draft.split.map(x=>({personId:x.personId,...(el.value==='equal'?{}:{value:el.value==='weights'?'1':''})}));
          draw();
        }else {const p=q('#aa-live-preview');if(p)p.innerHTML=preview(l,u.draft,lang);}
        remember();return;
      }
      if(el.id==='aa-import-file'){
        const file=el.files?.[0];if(!file)return;
        try{if(file.size>10*1024*1024)throw new Error('limit');const incoming=C.validate(JSON.parse(await file.text()));u.incoming=incoming;forget();u.view='import-preview';draw(true);}catch(error){showError(error);}el.value='';
      }
    });
    shadow.addEventListener('submit',async e=>{
      e.preventDefault();const f=e.target,data=new FormData(f);
      if(f.id==='aa-add-person')return commit('person:add',{name:data.get('name')},()=>{u.view='people';});
      if(f.dataset.aaRename)return commit('person:rename',{id:f.dataset.aaRename,name:data.get('name')});
      if(f.id==='aa-base-form')return commit('base',{base:data.get('base')});
      if(f.id==='aa-expense-form'){capture();const draft=C.clone(u.draft);return commit('expense:save',draft,()=>{forget();u.view='entries';});}
      if(f.id==='aa-transfer-form'){
        capture();if(!data.has('confirmed')){say(t('请确认钱已经实际转出。','Confirm the payment has actually happened.'));return;}
        try{
          const amount=C.toMinor(u.transfer.amount,l.base),balance=C.balances(l),from=balance.people.find(p=>p.id===u.transfer.from),to=balance.people.find(p=>p.id===u.transfer.to);
          if(!u.transfer.id&&(amount>Math.max(0,-(from?.balance||0))||amount>Math.max(0,to?.balance||0))){
            if(!w.confirm(t('这笔还款超出当前建议额度，可能产生新的反向余额。确定记录这笔已发生的转账？','This exceeds the current suggested repayment and may create a reversed balance. Record the actual transfer anyway?')))return;
          }
          const payload=C.clone(u.transfer);return commit('settlement:save',payload,()=>{forget();u.view='repayments';});
        }catch(error){showError(error);}
      }
    });
    dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
    dialog.addEventListener('cancel',e=>{capture();remember();if(standalone)e.preventDefault();});
    dialog.addEventListener('close',()=>setOpenURL(false));
    w.addEventListener('pagehide',()=>{if(dialog.open){capture();remember();}});
    w.addEventListener('beforeunload',e=>{if(u.memoryOnly&&l.revision>0&&!u.demo){e.preventDefault();e.returnValue='';}});
    w.addEventListener('storage',e=>{if(e.key===KEY&&e.newValue!==savedRaw){capture();u.conflict=true;if(dialog.open)draw();}});
    if(!standalone){
      doc.querySelector('[data-aa-open]')?.addEventListener('click',()=>open());
      new MutationObserver(()=>{const next=doc.documentElement.lang.startsWith('en')?'en':'zh';if(next!==lang){capture();lang=next;if(dialog.open)draw();}}).observe(doc.documentElement,{attributes:true,attributeFilter:['lang']});
    }
    try{
      const raw=w.sessionStorage.getItem(DRAFT_KEY);
      if(raw&&raw.length<500000){const data=JSON.parse(raw);
        if(data.ledgerId===l.ledgerId&&data.revision===l.revision){
          if(data.demo&&data.demoLedger){demoOriginal=C.clone(l);l=C.validate(data.demoLedger);u.demo=true;}
          if(data.draft&&typeof data.draft==='object'){u.draft=data.draft;u.view='form';}
          else if(data.transfer&&typeof data.transfer==='object'){u.transfer=data.transfer;u.view='transfer-form';}
          else if(['summary','entries','repayments','people','history'].includes(data.view))u.view=data.view;
        }
      }
    }catch{}
    if(standalone||new URLSearchParams(w.location.search).get('ledger')==='1')open();
  }
  const api={version:C.VERSION,render,preview,newDraft,mount,dayLabel};return api;
});
