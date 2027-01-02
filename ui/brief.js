(() => {
  'use strict';
  const key = 'jarvis-brief-view';
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  let list = saved?.list === true;
  let current = typeof saved?.id === 'string' ? saved.id : '';
  let items = [], focus = '', resize;
  const positions = new Map();
  if (current && saved?.top > 0) positions.set(current, saved.top);
  const find = selector => document.querySelector('#group-news ' + selector);
  const text = value => window.bridge.esc(value ?? '');
  const listIcon = '<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 5.5h1m4.5 0H21M3 12h1m4.5 0H21M3 18.5h1m4.5 0H21"/></svg>';

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({list,id:current,top:positions.get(current) || 0}));
    } catch { /* Keep the current reading position in memory. */ }
  }
  // The export follows the article that was opened, even if a refresh arrives
  // while the system file dialog is still open. Content stays on this device.
  function reading(entry){
    return Array.isArray(entry.reading) ? entry.reading.filter(p=>typeof p==='string'&&p.trim()) : [];
  }
  function paragraphs(entry){
    const body = entry.body?.length ? entry.body : [entry.summary];
    const extra = reading(entry);
    const html = lines => lines.map(p=>'<p>'+text(p)+'</p>').join('');
    return html(body)+(extra.length?'<h4 class="brief-kicker">简报读记</h4>'+html(extra):'');
  }
  function transcript(entry){
    const extra=reading(entry);
    return [entry.title,...entry.body,...(extra.length?['简报读记。',...extra]:[])].join('\n');
  }
  function markdown(entry) {
    const plain = raw => String(raw || '').trim().replace(/\s+/g,' ')
      .replace(/[\\\x60*_[\]<>~|]/g,'\\$&').replace(/^([#>+\-])/,'\\$1');
    const parts = ['# '+plain(entry.title)];
    const details = [entry.source,entry.date,entry.category].filter(Boolean).map(plain);
    if (/^https?:\/\/[^\s<>\\]+$/i.test(entry.url)) details.push('[查看原文](<'+entry.url+'>)');
    if (details.length) parts.push(details.join(' · '));
    const body = (entry.body || []).map(plain).filter(Boolean);
    const abstract = plain(entry.summary);
    if (abstract && !body.join(' ').includes(abstract.replace(/…$/,''))) parts.push('> '+abstract);
    const extra=reading(entry);
    return [...parts,...body,...(extra.length?['## 简报读记',...extra.map(plain)]:[])].join('\n\n')+'\n';
  }
  async function saveArticle(entry) {
    const name = Array.from(entry.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim())
      .slice(0,56).join('').replace(/[ .]+$/,'');
    const day = /^\d{4}-\d\d-\d\d$/.test(entry.date) ? entry.date : 'JarvisHalo';
    const suggestedName = day+' '+(name || 'AI 简报')+'.md';
    const data = markdown(entry);
    return Shelf.saveMarkdown(suggestedName,data);
  }
  function saveButton(entry,compact=false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = compact ? 'brief-save' : 'plain brief-save';
    button.title = '另存为 Markdown 文件';
    button.setAttribute('aria-label','另存为 MD');
    if (compact) button.dataset.briefFocus = 'save';
    button.innerHTML = icon('download',17);
    if (!compact) button.append('另存为 MD');
    button.addEventListener('click',async ()=>{
      button.disabled = true;
      try { await saveArticle(entry); }
      catch { window.bridge.toast('文件未保存，请检查目录或写入权限。'); }
      finally { button.disabled = false; }
    });
    return button;
  }
  let dateFilter='',from='',to='';
  const dated=a=>/^\d{4}-\d{2}-\d{2}$/.test(a.date);
  const dates=()=>[...new Set(articles.filter(dated).map(a=>a.date))].sort().reverse();
  const localDay=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
  function resetDates(){
    dateFilter=from=to='';
    shelf.reset(true);
  }
  function filtered(){
    if(!dateFilter||dateFilter==='all')return articles;
    if(dateFilter==='range')return articles.filter(a=>dated(a)&&from&&to&&a.date>=from&&a.date<=to);
    return articles.filter(a=>a.date===dateFilter);
  }
  function dateScope(){
    if(dateFilter==='all'||!dateFilter)return '';
    return dateFilter==='range'?from+' — '+to:dateFilter;
  }
  const shelf=Shelf.create({
    size:7,all:filtered,dateScope,
    drop(ids){
      if(!removeNews(ids))return false;
      if(!filtered().length)resetDates();
      return true;
    },
    download(rows){
      if(rows.length===1)return saveArticle(rows[0]);
      const day=new Date().toLocaleDateString('sv-SE');
      return Shelf.saveMarkdown(day+' JarvisHalo Briefs ('+rows.length+').md',
        rows.map(markdown).join('\n---\n\n'));
    }
  });
  document.addEventListener('change',({target:el})=>{
    if(page!=='news'||!el.matches('#brief-date,#brief-from,#brief-to'))return;
    if(el.id==='brief-date'){
      if(el.value==='range')from=to=dateFilter==='all'?dates()[0]:dateFilter;
      dateFilter=el.value;
    }else if(el.id==='brief-from')from=el.value;
    else to=el.value;
    shelf.reset(true);
    refreshPanel();
    inside.scrollTop=0;
    document.getElementById(el.id)?.focus({preventScroll:true});
  });
  function library(){
    const days=dates(),now=new Date(),today=localDay(now);
    now.setDate(now.getDate()-1);
    const yesterday=localDay(now);
    if(!dateFilter||(!['range','all'].includes(dateFilter)&&!days.includes(dateFilter))){
      dateFilter=days.find(d=>d<=today)||days[0]||'';
      shelf.reset(true);
    }
    const range=dateFilter==='range',rows=filtered();
    const option=(value,label)=>'<option value="'+value+'" '+(value===dateFilter?'selected':'')+'>'+label+'</option>';
    const selector=days.length?`<span class="brief-dates">
      <select id="brief-date" aria-label="简报日期">
        ${days.map(d=>option(d,(d===today?'今天　':d===yesterday?'昨天　':'')+d)).join('')}
        ${option('range','日期范围')}${option('all','全部日期')}
      </select>
      ${range?`<span class="brief-period"><input type="date" id="brief-from" aria-label="开始日期" value="${from}">
        <span>至</span><input type="date" id="brief-to" aria-label="结束日期" value="${to}"></span>`:''}
      ${dateScope()&&rows.length?btn('shelf:dates',range?'删除范围内简报':'删除当日简报','trash'):''}
    </span>`:'';
    const empty=range&&from&&to&&from>to?'开始日期不能晚于结束日期。':'暂无简报';
    return shelf.render({
      summary:selector+'<span aria-live="polite">'+(rows.length?'共 '+rows.length+' 篇':empty)+'</span>',
      extras:btn('refresh',fetching?'刷新中…':'刷新简报','refresh'),
      cls:'bulletins',
      row(a,i){
        const meta='<span>'+text(a.source)+'　'+text(a.date?.replaceAll('-','.'))+'</span>';
        const body=meta+'<b>'+text(a.title)+'</b><span>'+text(a.summary)+'</span>';
        const number='<i class="pane-index" aria-hidden="true">'+String(i+1).padStart(2,'0')+'</i>';
        return '<div class="bulletin">'+(shelf.multi?shelf.picker(a.id,body,'story'):
          story(a)+number+body+'</button>'+shelf.actions(a.id))+'</div>';
      }
    })+'<p class="muted">优先读本机近期 Horizon 日报。没有可用日报时，从公开订阅中筛选 AI 消息，内容为源站摘录。</p>';
  }
  function controls() {
    const label = list ? '切换到正文' : '切换到列表';
    return `<button type="button" data-do="brief:view" data-brief-focus="view" title="${label}" aria-label="${label}">${list ? icon('book',17) : listIcon}</button>`;
  }
  function story(a) {
    return `<button type="button" class="story" data-do="story" data-arg="${text(a.id)}" title="${text(a.title)}" data-brief-focus="story-${text(a.id)}">`;
  }
  function meta(a) {
    const date = String(a.date || '').replaceAll('-','.');
    return `<span class="brief-meta"><span title="${text(a.source)}">${text(a.source)}</span><time datetime="${text(a.date)}">${text(date)}</time></span>`;
  }
  function turn(dir,label) {
    return `<button type="button" data-do="brief:${dir}" data-brief-focus="${dir}" title="${label}" aria-label="${label}" ${items.length < 2 ? 'disabled' : ''}>${icon('right',17)}</button>`;
  }
  function render(articles) {
    resize?.disconnect();
    const before = find('.brief-copy');
    if (before?.clientHeight) positions.set(before.dataset.id,before.scrollTop);
    focus = document.activeElement?.closest('#group-news') ? document.activeElement.dataset.briefFocus || '' : '';
    if(current&&items.length&&!articles.some(a=>a.id===current)){
      const index=items.findIndex(a=>a.id===current);
      current=articles[Math.min(Math.max(index,0),articles.length-1)]?.id||'';
      save();
    }
    items = articles;
    if (!items.length) {
      positions.clear();
      return '<span class="muted">暂无简报</span>';
    }
    const index = Math.max(0, items.findIndex(a => a.id === current));
    const item = items[index];
    current = item.id;
    for (const id of positions.keys()) {
      if (!items.some(a => a.id === id)) positions.delete(id);
    }
    const all = `<button type="button" class="more" data-do="news" data-brief-focus="all">全部 ${items.length} 条 ${icon('right',14)}</button>`;
    if (list) {
      return `<div class="brief-list">${items.slice(0,3).map(a =>
        story(a) + meta(a) + '<b>' + text(a.title) + '</b></button>').join('')}${all}</div>`;
    }
    return `<article class="brief-reader" aria-label="简报正文">
      ${story(item)}${meta(item)}<b aria-live="polite">${text(item.title)}</b></button>
      <div class="brief-copy" role="region" aria-label="正文，左右方向键切换简报" tabindex="0" data-id="${text(item.id)}" data-brief-focus="body">${paragraphs(item)}</div>
      <div class="brief-foot">${all}<div>
        ${turn('prev','上一篇')}<span aria-live="polite">${index+1} <i>/</i> ${items.length}</span>${turn('next','下一篇')}
      </div></div>
    </article>`;
  }
  function select(id) {
    if (current === id || !items.some(a => a.id === id)) return false;
    current = id;
    save();
    return !list;
  }
  function handle(action) {
    if (action === 'brief:view') list = !list;
    else if (items.length && (action === 'brief:prev' || action === 'brief:next')) {
      const i = items.findIndex(a => a.id === current);
      current = items[(i + (action === 'brief:next' ? 1 : -1) + items.length) % items.length].id;
    }
    save();
  }
  function restore() {
    const node = find('.brief-copy');
    if (node) {
      const id = node.dataset.id;
      const shade = () => {
        node.classList.toggle('more-above',node.scrollTop > 2);
        node.classList.toggle('more-below',node.scrollHeight - node.clientHeight - node.scrollTop > 2);
      };
      const setPosition = () => {
        if (!node.clientHeight) return;
        node.scrollTop = positions.get(id) || 0;
        shade();
      };
      // A narrow screen can initially hide the entire information column.
      setPosition();
      resize = new ResizeObserver(setPosition);
      resize.observe(node);
      node.addEventListener('scroll',() => {
        if (node.clientHeight) {positions.set(id,node.scrollTop);shade()}
      },{passive:true});
      node.addEventListener('scrollend',save);
      const reader = node.closest('.brief-reader');
      const article = items.find(a => a.id === id);
      if (article && !reader.querySelector('.brief-save')) {
        reader.querySelector('.brief-foot .more').after(saveButton(article,true));
      }
      reader.addEventListener('keydown',e => {
        if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.isComposing) return;
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        reader.querySelector(e.key === 'ArrowRight' ? '[data-do="brief:next"]' : '[data-do="brief:prev"]').click();
      });
    }
    if (focus) {
      const target = find('[data-brief-focus="' + CSS.escape(focus) + '"]');
      (target || node)?.focus({preventScroll:true});
      focus = '';
    }
  }
  window.addEventListener('pagehide',save);
  window.Brief = {shelf, library, filtered, resetDates, render, controls, handle, restore, select, saveButton, paragraphs, transcript};
})();
