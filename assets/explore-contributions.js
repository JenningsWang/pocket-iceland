(() => {
  'use strict';
  const prefix = 'pocket-iceland-draft-v1:';
  const memory = new Map();
  const categories = {nature:['自然','Nature'],culture:['文化','Culture'],food:['饮食','Food'],activity:['活动','Activity'],services:['服务','Services']};
  const seasons = {spring:['春','Spring'],summer:['夏','Summer'],autumn:['秋','Autumn'],winter:['冬','Winter']};
  const sourceTypes = {official:['主管机构／公园','Authority / park'],operator:['场地或服务运营方','Site or service operator'],community:['社区或作者','Community or creator'],firsthand:['亲历观察','First-hand observation']};
  const rightsTypes = {original:['原创文字','Original writing'],permission:['另获授权的素材','Permission obtained'],link:['仅引用链接','Link only']};
  const label = (lang, pair) => pair[lang === 'en' ? 1 : 0];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const result = (ok, id, message) => ({ok, id, message});
  const token = () => window.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  const regions = () => window.ICELAND_ATLAS?.regions || [];
  const validId = id => typeof id === 'string' && /^draft-[a-zA-Z0-9_-]+$/.test(id);

  function stored(id) {
    try {
      const raw = window.localStorage.getItem(prefix + id);
      if (raw === null) return null;
      const row = JSON.parse(raw);
      if (row?.id !== id || typeof row.version !== 'string' || typeof row.updatedAt !== 'string' ||
          typeof row.name !== 'string' || typeof row.regionId !== 'string' || !Object.hasOwn(categories,row.category) ||
          !Array.isArray(row.seasons) || !row.seasons.every(season=>Object.hasOwn(seasons,season))) return undefined;
      return row;
    } catch { return undefined; }
  }
  function find(id) {
    return validId(id) ? memory.get(id)?.row || stored(id) : null;
  }
  function list() {
    const entries = new Map();
    try {
      const storage = window.localStorage;
      for (let i=0; i<storage.length; i++) {
        const key = storage.key(i);
        if (!key?.startsWith(prefix)) continue;
        const id = key.slice(prefix.length);
        if (!validId(id)) continue;
        const row = stored(id);
        if (row) entries.set(id, row);
      }
    } catch { /* In restricted file mode only this tab's drafts are available. */ }
    for (const [id, item] of memory) entries.set(id, item.row);
    return [...entries.values()].sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  function form(id, lang, originId) {
    const t = (zh,en) => label(lang,[zh,en]);
    const inventory = window.ICELAND_OFFICIAL_INVENTORY;
    const origin = !id && originId ? inventory?.records.find(r=>String(r.id)===originId) : null;
    const row = find(id) || (origin ? {name:origin.name,localName:origin.name,inventoryId:String(origin.id)} : {});
    if (id && !row.id) return '<p role="alert">'+t('找不到这份草稿。','This draft could not be found.')+'</p>';
    const select = (key, choices, empty) => '<select name="'+key+'" required><option value="">'+empty+'</option>'+
      choices.map(([value,name])=>'<option value="'+esc(value)+'"'+(row[key]===value?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select>';
    const pairs = choices => Object.entries(choices).map(([key,value]) => [key,label(lang,value)]);
    const input = (key,type,attributes='') => '<input name="'+key+'" type="'+type+'" value="'+esc(row[key])+'" '+attributes+'>';
    const area = (key,attributes='') => '<textarea name="'+key+'" '+attributes+'>'+esc(row[key])+'</textarea>';
    const regionChoices = regions().map(region=>[region.id,region.name?.[lang] || region[lang] || region.id]);
    return `<form class="ex-form" data-explore-draft-form data-draft-id="${esc(row.id)}" data-version="${esc(row.version)}" data-inventory-id="${esc(row.inventoryId)}">
      ${row.inventoryId ? '<p>'+t('旅游局名录编号','Tourist Board record')+' · '+esc(row.inventoryId)+'</p>' : ''}
      <p>${t('草稿保存在本机。保存后可导出 JSON，交给他人核对。','Drafts are saved on this device. After saving, export the JSON to share it for review.')}</p>
      <label>${t('地点名称','Place name')}${input('name','text','required maxlength="140"')}</label>
      <label>${t('当地名称（可选）','Local name (optional)')}${input('localName','text','maxlength="140"')}</label>
      <label>${t('区域','Region')}${select('regionId',regionChoices,t('选择区域','Choose a region'))}</label>
      <label>${t('类别','Category')}${select('category',pairs(categories),t('选择类别','Choose a category'))}</label>
      <label>${t('值得怎样停留','What makes this stop worthwhile')}${area('summary','required maxlength="2000"')}</label>
      <fieldset><legend>${t('适合的季节（可多选）','Seasons to consider (choose one or more)')}</legend>
        ${pairs(seasons).map(([key,name])=>'<label><input type="checkbox" name="seasons" value="'+key+'"'+(row.seasons?.includes(key)?' checked':'')+'> '+name+'</label>').join('')}
      </fieldset>
      <label>${t('季节依据或实地观察','Seasonal evidence or observation')}${area('evidence','required maxlength="1500"')}</label>
      <label>${t('依据来源类型','Evidence source')}${select('sourceType',pairs(sourceTypes),t('选择来源','Choose a source'))}</label>
      <label>${t('依据链接（亲历可填到访日期代替）','Evidence link (use a visit date for a first-hand account)')}${input('url','url','maxlength="2000" placeholder="https://…"')}</label>
      <label>${t('来源查阅日期（如有）','Date source was checked (if known)')}${input('sourceChecked','date')}</label>
      <label>${t('亲历到访日期','Date visited in person')}${input('visited','date')}</label>
      <label>${t('出发前要核对什么？信息不全可写待核实。','What should visitors check before going? Identify anything still unverified.')}${area('checks','required maxlength="1000"')}</label>
      <fieldset><legend>${t('入口位置（可选，纬度与经度一同填写）','Entrance location (optional; enter both coordinates)')}</legend>
        <label>${t('纬度','Latitude')}${input('lat','number','step="any" min="63" max="68"')}</label>
        <label>${t('经度','Longitude')}${input('lng','number','step="any" min="-25" max="-12"')}</label>
      </fieldset>
      <label>${t('署名或昵称','Credit or pen name')}${input('author','text','required maxlength="120"')}</label>
      <label>${t('文字与素材的使用方式','Rights to the text and materials')}${select('rights',pairs(rightsTypes),t('选择使用方式','Choose the permitted use'))}</label>
      <label>${t('署名或授权说明（使用他人素材时必填）','Attribution or permission details (required for third-party materials)')}${area('credit','maxlength="1000"')}</label>
      <button type="submit">${t('保存本机草稿','Save draft on this device')}</button>
    </form>`;
  }

  function handleSubmit(element, lang) {
    const t = (zh,en) => label(lang,[zh,en]);
    const data = new FormData(element);
    const text = key => String(data.get(key) || '').trim();
    const id = element.dataset.draftId || 'draft-'+token();
    const invalid = (zh,en) => result(false,id,t(zh,en));
    const version = element.dataset.version || null;
    if (!validId(id)) return invalid('草稿编号无效。','Invalid draft ID.');
    const row = {id};
    const inventoryId=element.dataset.inventoryId;
    if(inventoryId && window.ICELAND_OFFICIAL_INVENTORY?.records.some(r=>String(r.id)===inventoryId)) row.inventoryId=inventoryId;
    for (const [key,max] of Object.entries({name:140,localName:140,summary:2000,evidence:1500,checks:1000,author:120,credit:1000,url:2000})) {
      row[key] = text(key);
      if (row[key].length>max) return invalid('文字超出字段长度限制。','A field exceeds its length limit.');
    }
    if (!row.name || !row.summary || !row.evidence || !row.checks || !row.author)
      return invalid('请填写地点、看点、季节依据、出发前检查与署名。','Enter a place, description, seasonal evidence, pre-visit checks and credit.');
    row.regionId=text('regionId'); row.category=text('category');
    row.seasons=Object.keys(seasons).filter(key=>data.getAll('seasons').includes(key));
    row.sourceType=text('sourceType'); row.rights=text('rights');
    if (!regions().some(r=>r.id===row.regionId) || !Object.hasOwn(categories,row.category) || !row.seasons.length)
      return invalid('请选择区域、类别与至少一个季节。','Choose a region, category and at least one season.');
    if (!Object.hasOwn(sourceTypes,row.sourceType) || !Object.hasOwn(rightsTypes,row.rights))
      return invalid('请选择依据来源和使用方式。','Choose an evidence source and permitted use.');
    if (row.rights==='permission' && !row.credit) return invalid('请补充原作者、出处与授权范围。','Provide the author, original source and permission details.');
    if (row.url) {
      try {
        const url=new URL(row.url);
        if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw Error();
        row.url=url.href;
      } catch { return invalid('来源请填有效的 HTTP 或 HTTPS 网页。','Enter a valid HTTP or HTTPS source link.'); }
    }
    for (const key of ['visited','sourceChecked']) {
      row[key]=text(key);
      if (!row[key]) continue;
      const date=new Date(row[key]+'T12:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row[key]) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==row[key])
        return invalid('请检查到访或来源查阅日期。','Check the visit or source review date.');
    }
    if (row.sourceType==='firsthand' ? !row.visited : !row.url)
      return invalid('亲历观察请填写到访日期；其他来源请填写依据链接。','Add the visit date for a first-hand observation, or a link for a published source.');
    const lat=text('lat'),lng=text('lng');
    if ((lat==='')!==(lng==='')) return invalid('请同时填写纬度和经度，或都留空。','Enter both coordinates or leave both blank.');
    if (lat && (![Number(lat),Number(lng)].every(Number.isFinite) || Number(lat)<63 || Number(lat)>68 || Number(lng)<-25 || Number(lng)>-12))
      return invalid('请核对冰岛范围内的经纬度。','Check that the coordinates are in Iceland.');
    row.lat=lat ? Number(lat) : null; row.lng=lng ? Number(lng) : null;
    const pending=memory.get(id), disk=stored(id);
    const baseline=pending ? pending.baseline : version;
    if ((pending && version!==pending.row.version) || (disk!==undefined && (disk?.version || null)!==baseline))
      return invalid('这份草稿已在其他页面变动。请保留输入，重新打开最新版本后核对。','This draft changed elsewhere. Keep your input and review the current version.');
    row.version=token(); row.updatedAt=new Date().toISOString();
    element.dataset.draftId=id; element.dataset.version=row.version;
    if (disk!==undefined) {
      try {
        window.localStorage.setItem(prefix+id,JSON.stringify(row)); memory.delete(id);
        return result(true,id,t('草稿已保存到本机。','Draft saved on this device.'));
      } catch { /* Preserve the edit for export if storage is full or read-only. */ }
    }
    memory.set(id,{row,baseline});
    return result(true,id,t('浏览器暂时无法保存，草稿仅在本页内存中。请在关闭前导出 JSON。','Storage is unavailable. This draft is in memory; export JSON before closing.'));
  }

  function buttonAction(action, id, lang) {
    const t = (zh,en) => label(lang,[zh,en]);
    const row = find(id);
    if (action==='export') {
      const drafts=id ? (row?[row]:[]) : list();
      if (!drafts.length) return result(false,id,t('没有可导出的草稿。','No drafts to export.'));
      const payload={app:'iceland-atlas-place-drafts',version:1,exportedAt:new Date().toISOString(),drafts};
      try {
        const link=document.createElement('a');
        const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
        link.href=url; link.download='iceland-place-'+(id||'drafts')+'.json';
        document.body.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
        return result(true,id,t('已发起 JSON 下载。公开投稿前请核对署名和资料。','JSON download started. Review credits and details before a public submission.'));
      } catch { return result(false,id,t('浏览器未能发起下载，草稿仍保留。','The download could not start. Your draft is retained.')); }
    }
    if (action!=='delete' || !row) return result(false,id,t('找不到这份草稿。','Draft not found.'));
    if (!window.confirm(t('确定删除这份本机草稿？','Delete this draft from this device?'))) return result(false,id,t('已取消删除。','Deletion cancelled.'));
    const disk=stored(id), pending=memory.get(id);
    if (pending && disk!==undefined && (disk?.version || null)!==pending.baseline)
      return result(false,id,t('其他页面改过这份草稿。请先导出本页版本。','Another page changed this draft. Export this copy first.'));
    if (disk===undefined && (!pending || pending.baseline!==null))
      return result(false,id,t('浏览器暂时无法访问已保存的草稿。','Saved drafts are currently inaccessible.'));
    if (disk) {
      try {window.localStorage.removeItem(prefix+id);}
      catch {return result(false,id,t('删除失败，草稿仍保留。','Deletion failed. Your draft is retained.'));}
    }
    memory.delete(id);
    return result(true,id,t('已删除本机草稿。','Draft deleted.'));
  }
  window.ICELAND_CONTRIBUTIONS = Object.freeze({list,form,handleSubmit,buttonAction});
})();
