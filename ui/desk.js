(() => {
  'use strict';
  const key = 'jarvis-desk-v1', hour = 3600000;
  const pad = n => String(n).padStart(2, '0');
  const dateKey = (d = new Date()) => [d.getFullYear(), pad(d.getMonth()+1), pad(d.getDate())].join('-');
  const timeOf = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
  const labelDate = value => {
    const d = new Date(value + 'T12:00'), tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate()+1);
    if (value === dateKey()) return '今天';
    if (value === dateKey(tomorrow)) return '明天';
    if(I18n.lang!=='zh')return d.toLocaleDateString(I18n.tag,{year:d.getFullYear()===new Date().getFullYear()?undefined:'numeric',month:'short',day:'numeric'});
    return (d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + ' 年 ') +
      (d.getMonth()+1) + ' 月 ' + d.getDate() + ' 日';
  };
  const esc = value => window.bridge.esc(String(value)).replaceAll('"', '&quot;');
  const id = () => crypto.randomUUID();
  const field = name => document.getElementById('desk-' + name);
  const input = (name, fallback) => draft[name] ?? fallback;
  const on = yes => yes ? 'checked' : '';
  const notice = text => window.bridge.toast(text);
  const redraw = () => window.bridge.redraw();
  const draft = {};
  const noteLimit = 30000, expanded = new Set();
  let editing = '';
  let lastDay = dateKey(), busy = false, weatherError = '', refreshing = false, attached = false;
  let tasks = [], memories = [], weather = null, city = '';
  let alerts = true, interval = 0, nextCheck = 0, readAloud = false;
  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(key) || '{}');
      tasks = Array.isArray(data.tasks) ? data.tasks : [];
      memories = Array.isArray(data.memories) ? data.memories : [];
      weather = data.weather || null;
      city = data.city || '';
      alerts = data.alerts !== false;
      interval = [1, 3, 6].includes(data.interval) ? data.interval : 0;
      nextCheck = Number(data.nextCheck) || Date.now()+interval*hour;
      readAloud = data.readAloud === true;
    } catch { /* Browsers with disabled storage retain changes for this tab. */ }
  }
  function save(nextMemories = memories) {
    try {
      localStorage.setItem(key, JSON.stringify({tasks, memories:nextMemories, city, weather, alerts, interval, nextCheck, readAloud}));
      memories = nextMemories;
      return true;
    } catch {
      notice(nextMemories === memories ? '浏览器没有保存这次更改，关闭页面后可能丢失。' : '记忆未保存，请检查浏览器的本地存储空间。');
      return false;
    }
  }
  load();

  const today = () => tasks.filter(t => t.date === dateKey());
  const getTasks = () => today().map(t => (t.time || '全天') + ' ' + t.text + (t.done ? '（已完成）' : '')).join('\n');
  const getMemory = () => memories.filter(m => m.share === true).map(m => m.text).join('\n');
  const remove = (kind, uid) => `<button type="button" class="desk-delete" data-do="desk:remove-${kind}" data-arg="${esc(uid)}" aria-label="删除${kind === 'task' ? '安排' : '记忆'}" title="删除">${icon('trash',16)}</button>`;
  const toggle = (name, value, label, hint) => `<label class="row setting desk-toggle"><span>${label}<small class="muted">${hint}</small></span><input type="checkbox" id="desk-${name}" ${on(value)}></label>`;
  const button = (action, text, cls = 'plain', attrs = '') => `<button type="button" class="${cls}" data-do="desk:${action}" ${attrs}>${text}</button>`;

  function calendar() {
    const section = (title, rows) => rows.length ? `<div class="desk-group"><div class="muted">${title} · ${rows.length}</div>${rows.map(t =>
      `<div class="row setting desk-item"><button type="button" class="desk-task" data-do="desk:done" data-arg="${esc(t.id)}" aria-pressed="${t.done}" title="${t.done ? '取消完成' : '标为完成'}">${icon(t.done ? 'check' : 'circle',18)}<span><small class="muted">${labelDate(t.date)}　${esc(t.time || '全天')}</small><span translate="no">${esc(t.text)}</span></span></button>${remove('task',t.id)}</div>`
    ).join('')}</div>` : '';
    const pending = tasks.filter(t => !t.done);
    return `<div class="stack desk">
      <input id="desk-task" type="text" maxlength="180" placeholder="要做什么？" autocomplete="off" aria-label="安排内容" value="${esc(input('task',''))}">
      <div class="row desk-fields">
        <input id="desk-date" type="date" aria-label="安排日期" value="${esc(input('date',dateKey()))}" min="${dateKey()}" max="9999-12-31">
        <input id="desk-time" type="time" title="可选，不填为全天" aria-label="时间，可不填" value="${esc(input('time',''))}">
        ${button('add-task','添加安排','primary')}
      </div>
      <span class="muted">不填时间即为全天。${alerts ? '指定时间后，工作台运行时会提醒。' : '到点提醒已关闭。'}</span>
      ${section('已过期',pending.filter(t => t.date < dateKey()))}
      ${section('今天',pending.filter(t => t.date === dateKey()))}
      ${section('接下来',pending.filter(t => t.date > dateKey()))}
      ${section('已完成',tasks.filter(t => t.done).reverse())}
    </div>`;
  }
  // Use an extract, not a generated summary: private notes need no model call.
  function excerpt(text) {
    const line = text.replace(/\s+/g,' ');
    if (line.length <= 90 && text.split('\n').length <= 3) return text;
    const start = line.slice(0,86);
    const stop = Math.max(...['。','！','？','；','. '].map(mark=>start.lastIndexOf(mark)));
    const cut = stop >= 22 ? stop+1 : start.search(/[,，;；\s][^,，;；\s]{0,16}$/);
    const lead = start.slice(0,cut > 20 ? cut : start.length).replace(/[\ud800-\udbff]$/,'').trim();
    return lead+(lead.length < line.length ? '…' : '');
  }
  function editor(name,text) {
    const edit = name === 'edit';
    return '<textarea id="desk-'+name+'" rows="'+(edit?6:3)+'" placeholder="记下偏好、近况，或希望助手了解的事…" aria-label="'+
      (edit?'编辑记忆':'记忆内容')+'" aria-describedby="desk-'+name+'-count">'+esc(text)+'</textarea>';
  }
  function counter(name,text) {
    return '<span class="muted desk-count" id="desk-'+name+'-count">'+text.length+' / '+noteLimit+'</span>';
  }
  const shelf=Shelf.create({
    size:5,all:()=>memories,
    drop(ids){
      if(!save(memories.filter(item=>!ids.has(item.id))))return false;
      for(const id of ids)expanded.delete(id);
      modules();
      return true;
    },
    download(rows){
      const data=rows.map(item=>item.text).join('\n\n---\n\n')+'\n';
      return Shelf.saveMarkdown(dateKey()+' JarvisHalo Memory ('+rows.length+').md',data,'jarvis-memory');
    }
  });
  function memoryRow(item) {
    if(shelf.multi)return shelf.picker(item.id,'<span class="desk-copy">'+esc(excerpt(item.text))+'</span>','desk-pick');
    const uid = esc(item.id), attr = 'data-arg="'+uid+'"';
    if (editing === item.id) {
      return '<div class="setting desk-note">'+editor('edit',draft.edit)+
        '<div class="row">'+counter('edit',draft.edit)+button('cancel-edit','取消','plain',attr)+
        button('update-note','保存修改','primary',attr)+'</div></div>';
    }
    const sample = excerpt(item.text), open = expanded.has(item.id);
    const fold = sample === item.text ? '' : button('fold-note',open?'收起':'展开全文 · '+item.text.length+' 字',
      'plain desk-fold',attr+' aria-expanded="'+open+'" aria-controls="note-'+uid+'"');
    return '<div class="setting desk-note">'+
      '<div id="note-'+uid+'" class="desk-copy"'+(open?' tabindex="0" role="region" aria-label="记忆全文"':'')+'>'+
      esc(open?item.text:sample)+'</div>'+fold+
      '<div class="row"><label class="muted"><input type="checkbox" data-desk-share="'+uid+'" '+on(item.share)+'>带入对话</label>'+
      (editing?'':button('edit-note','编辑','plain',attr)+shelf.actions(item.id))+'</div></div>';
  }
  function memory() {
    const text = input('note','');
    const list=shelf.render({
      summary:memories.length+' 条记忆 · '+memories.filter(m=>m.share).length+' 条带入对话',
      cls:'shelf-notes',editing,row:memoryRow
    });
    const compose=shelf.multi||editing?'':'<div class="stack desk-compose"'+(shelf.asking?' inert':'')+'>'+
      '<div class="muted">保存在本机。勾选「带入对话」后，每次发送消息都会附上这条记忆的全文。</div>'+
      editor('note',text)+'<div class="row">'+counter('note',text)+button('add-note','保存记忆','primary')+'</div></div>';
    return '<div class="stack desk">'+compose+list+'</div>';
  }
  function forecast() {
    const w = weather;
    const same = w && input('city',city).trim() === city;
    return `<div class="stack desk">
      <div class="row desk-fields">
        <input type="text" id="desk-city" placeholder="输入城市名称" aria-label="城市名称" autocomplete="off" maxlength="60" value="${esc(input('city',city))}" ${busy ? 'disabled' : ''}>
        ${button('query',busy ? '查询中…' : same ? '刷新' : '查询','primary',busy ? 'disabled' : '')}
      </div>
      ${weatherError ? `<div class="desk-error" role="alert">${esc(weatherError)}</div>` : ''}
      ${w ? `<div class="row desk-temp"><span><strong>${esc(w.temperature)}°</strong> ${esc(w.condition)}<small class="muted">湿度 ${esc(w.humidity)}%</small></span><span>${esc(w.city)}<small class="muted">${esc([w.region,w.country].filter(Boolean).join(' · '))}</small></span></div>
        ${w.daily.map(d => `<div class="row setting desk-day"><span>${esc(d.date.slice(5).replace('-', '/'))}</span><span>${esc(d.condition)}</span><span>${esc(d.min)}°　${esc(d.max)}°</span></div>`).join('')}
        <div class="muted">${esc(w.time.replace('T',' '))} · ${esc(w.timezone)} · ℃</div>`
        : '<div class="muted">指定城市，查看当地气温、湿度和三日预报。</div>'}
      <div class="row"><a class="muted" href="https://open-meteo.com/" rel="noopener noreferrer" target="_blank">Open-Meteo ${icon('open',13)}</a>${w ? button('clear-city','清除城市','plain',busy ? 'disabled' : '') : ''}</div>
    </div>`;
  }
  function initiative() {
    const next = new Date(nextCheck);
    return `<div class="stack desk">
      ${toggle('alerts', alerts, '日程提醒','只提醒设了时间且尚未完成的安排。')}
      <label class="row setting desk-toggle"><span>自动更新简报<small class="muted">${interval ? '下次检查：' + labelDate(dateKey(next)) + ' ' + timeOf(next) : '当前仅在手动刷新时更新。'}</small></span>
        <select id="desk-interval" aria-label="自动更新简报频率">${[0,1,3,6].map(n => `<option value="${n}" ${interval===n?'selected':''}>${n ? '每 ' + n + ' 小时' : '关闭'}</option>`).join('')}</select>
      </label>
      ${toggle('aloud', readAloud, '朗读新消息','自动更新有新内容时，按语音偏好播报第一条标题。')}
      <div class="muted">工作台打开时生效。关闭窗口后会暂停检查。</div>
    </div>`;
  }
  function html(page) {
    return ({calendar,memory,weather:forecast,initiative})[page]?.() || '';
  }
  function summary(page) {
    let content = '';
    if (page === 'calendar') {
      const rows = today(), pending = rows.filter(t => !t.done);
      content = pending.slice(0,2).map(t => `<span class="desk-line"><time>${esc(t.time || '全天')}</time><span translate="no">${esc(t.text)}</span></span>`).join('') ||
        `<span class="row muted">${rows.length ? '今天的安排已完成' : '今天还没有安排'}${icon('plus',16)}</span>`;
      if (pending.length > 2) content += '<span class="muted">还有 ' + (pending.length-2) + ' 项</span>';
    } else if (page === 'weather') {
      content = weather ? `<span class="row desk-line"><span>${esc(weather.city)}　${esc(weather.condition)}</span><b>${esc(weather.temperature)}°C</b></span><span class="muted">湿度 ${esc(weather.humidity)}% · ${esc(weather.time.slice(5).replace('T',' '))}</span>`
        : `<span class="row muted">设置城市${icon('plus',16)}</span>`;
    } else if (page === 'memory') {
      content = `<span class="muted">${memories.length} 条记忆 · ${memories.filter(m => m.share).length} 条带入对话</span>`;
    } else if (page === 'initiative') {
      content = `<span class="muted">${interval ? '每 ' + interval + ' 小时检查简报' : '自动更新已关闭'}</span>`;
    } else return '';
    return `<button type="button" class="desk-summary" data-do="${page}">${content}</button>`;
  }
  async function query() {
    if (busy) return;
    const name = field('city')?.value.trim();
    if (!name) return notice('请输入城市名称。');
    weatherError = '';
    busy = true;
    draft.city = name;
    redraw();
    try {
      const reply = await window.bridge.post('/api/weather',{city:name});
      if (reply.error) weatherError = reply.error;
      else {
        weather = reply;
        city = name;
        delete draft.city;
        save();
      }
    } catch { weatherError = '天气查询失败，请检查网络后重试。'; }
    busy = false;
    redraw();
  }
  function handle(action,arg) {
    let focus;
    if (action === 'desk:add-task') {
      const text = field('task').value.trim(), date = field('date').value, time = field('time').value;
      if (!text) return notice('请输入安排内容。');
      if (!date || !field('date').checkValidity()) return notice('请选择今天或以后的日期。');
      if (!field('time').checkValidity()) return notice('请填写完整时间，或清空时间。');
      if (time && new Date(date+'T'+time).getTime()+60000 <= Date.now()) return notice('这个时间已过，请改选稍后的时间。');
      tasks.push({id:id(), text, date, time, done:false, notified:false});
      tasks.sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time));
      delete draft.task; delete draft.time;
      focus = 'task';
    } else if (action === 'desk:done') {
      const item = tasks.find(t => t.id === arg);
      if (item) item.done = !item.done;
    } else if (action === 'desk:remove-task') tasks = tasks.filter(t => t.id !== arg);
    else if (action === 'desk:fold-note') {
      if (expanded.has(arg)) expanded.delete(arg); else expanded.add(arg);
      return redraw();
    } else if (action === 'desk:edit-note') {
      if (editing) return field('edit')?.focus();
      const item = memories.find(m => m.id === arg);
      if (!item) return;
      editing = arg;
      draft.edit = item.text;
      redraw();
      return field('edit')?.focus();
    } else if (action === 'desk:add-note' || action === 'desk:update-note') {
      const update = action === 'desk:update-note';
      const text = field(update ? 'edit' : 'note').value.trim();
      if (!text) return notice('请输入记忆内容。');
      if (text.length > noteLimit) return notice('每条记忆最多 3 万字，请拆成几条保存。');
      if (update) {
        if (arg !== editing || !memories.some(m=>m.id === arg)) return;
        if (!save(memories.map(m=>m.id === arg ? {...m,text} : m))) return;
        expanded.delete(arg);
        editing = '';
        delete draft.edit;
      } else {
        if (!save([{id:id(), text, share:false},...memories])) return;
        shelf.reset(true);
        delete draft.note;
      }
      redraw();
      if (!update) field('note')?.focus();
      return;
    } else if (action === 'desk:cancel-edit') {
      editing = '';
      delete draft.edit;
      return redraw();
    }
    else if (action === 'desk:query') return query();
    else if (action === 'desk:clear-city') {
      weather = null; city = ''; weatherError = ''; delete draft.city;
    } else return;
    save();
    redraw();
    if (focus) field(focus)?.focus();
  }
  async function tick() {
    const now = Date.now(), day = dateKey();
    const due = tasks.filter(t => {
      if (t.done || !t.time || t.notified) return false;
      const age = now - new Date(t.date+'T'+t.time).getTime();
      return age >= 0 && age < 5 * 60000;
    });
    if (day !== lastDay) {
      lastDay = day;
      if (draft.date && draft.date < day) delete draft.date;
      redraw();
    }
    if (due.length) {
      due.forEach(t => { t.notified = true; });
      save();
      if (alerts) window.bridge.ping('日程提醒：' + due.map(t => t.text).join('；'));
    }
    if (!interval || refreshing || now < nextCheck) return;
    refreshing = true;
    nextCheck = now + interval*hour;
    save();
    try {
      const fresh = await window.bridge.news({automatic:true});
      if (interval && fresh?.length) {
        const text = '有 ' + fresh.length + ' 条新消息。' + fresh[0].title;
        if (readAloud) window.bridge.ping(text);
        else notice(text);
      }
    } catch { notice('简报暂时无法更新，已保留上一次的内容。'); }
    finally { refreshing = false; redraw(); }
  }
  function attach() {
    if (attached) return;
    attached = true;
    document.addEventListener('input',({target:t}) => {
      if (!/^desk-(task|date|time|note|edit|city)$/.test(t.id)) return;
      draft[t.id.slice(5)] = t.value;
      if (t.id === 'desk-note' || t.id === 'desk-edit') {
        const count = document.getElementById(t.id+'-count');
        count.textContent = t.value.length+' / '+noteLimit;
        count.classList.toggle('desk-error',t.value.length > noteLimit);
      }
      if (t.id === 'desk-city') {
        const submit = document.querySelector('[data-do="desk:query"]');
        if (submit && !busy) submit.textContent = weather && t.value.trim() === city ? '刷新' : '查询';
      }
    });
    document.addEventListener('change',({target:t}) => {
      if (t.dataset.deskShare) {
        if (!save(memories.map(m=>m.id === t.dataset.deskShare ? {...m,share:t.checked} : m))) {
          t.checked = !t.checked;
          return;
        }
        redraw();
        document.querySelector('[data-desk-share="'+CSS.escape(t.dataset.deskShare)+'"]')?.focus({preventScroll:true});
        return;
      } else if (t.id === 'desk-alerts') alerts = t.checked;
      else if (t.id === 'desk-aloud') readAloud = t.checked;
      else if (t.id === 'desk-interval') {
        interval = Number(t.value);
        nextCheck = interval ? Date.now()+interval*hour : 0;
      } else return;
      save(); redraw();
      if (t.id) document.getElementById(t.id)?.focus();
    });
    document.addEventListener('keydown',e => {
      if (e.key !== 'Enter' || e.isComposing || e.repeat) return;
      if (e.target.id === 'desk-city') { e.preventDefault(); query(); }
      if (e.target.id === 'desk-task') { e.preventDefault(); handle('desk:add-task'); }
      if (e.target.id === 'desk-note' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); handle('desk:add-note'); }
      if (e.target.id === 'desk-edit' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); handle('desk:update-note',editing); }
    });
    window.addEventListener('storage',e => {
      if (e.key !== key) return;
      load();
      if (editing && !memories.some(m=>m.id === editing)) {
        draft.note = [draft.note,draft.edit].filter(Boolean).join('\n\n');
        editing = '';
        delete draft.edit;
      }
      redraw();
    });
  }
  window.Desk = {shelf, html, handle, summary, getMemory, getTasks, tick, attach, memoryCount:()=>memories.length};
})();
