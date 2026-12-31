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
    items = articles;
    if (!items.length) return '<span class="muted">暂无简报</span>';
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
    const body = item.body?.length ? item.body : [item.summary];
    return `<article class="brief-reader" aria-label="简报正文">
      ${story(item)}${meta(item)}<b aria-live="polite">${text(item.title)}</b></button>
      <div class="brief-copy" role="region" aria-label="正文，左右方向键切换简报" tabindex="0" data-id="${text(item.id)}" data-brief-focus="body">${body.map(p=>'<p>'+text(p)+'</p>').join('')}</div>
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
  window.Brief = {render, controls, handle, restore, select};
})();
