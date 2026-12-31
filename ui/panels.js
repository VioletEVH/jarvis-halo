// Add the instruments that belong to each dialog. Keep the original controls
// and text nodes: app.js still owns navigation, streaming and all commands.
(() => {
  'use strict';

  const number = n => String(n).padStart(2,'0');
  const node = (tag, style, text) => {
    const el = document.createElement(tag);
    if (style) el.className = style;
    if (text != null) el.textContent = text;
    return el;
  };
  const glyph = (name, size=18) => {
    const box = node('span','pane-icon');
    box.innerHTML = window.icon(name,size);
    box.setAttribute('aria-hidden','true');
    return box;
  };
  const marks = {
    settings:'sliders', audio:'audio', modules:'grid', engine:'codex', initiative:'bell',
    tree:'tree', memory:'memory', hardware:'chip', calendar:'calendar', weather:'cloud',
    apps:'monitor', report:'history', answer:'codex', news:'news', story:'book', clear:'trash'
  };

  // Intentional colour samples even in root-only mode. Each is drawn from
  // two curves with a shared turning point rather than a coloured surface.
  const films = {
    pearl:['#356afa','#46eed6','#fffdf7','#aaceff',0],
    amethyst:['#6538f9','#b796ff','#fff6ff','#fb5ac1',1],
    lunar:['#4b69ff','#b4bbff','#f9fbff','#54efff',2],
    mono:['#737373','#cdcdcd','#fff','#888',3]
  };
  function sample(key) {
    const [a,b,c,d,k] = films[key] || films.mono;
    const twists = [[16,5,-11,-2],[10,17,-23,-8],[-4,-22,15,6],[-12,9,12,-10]][k];
    let strands = '';
    for (let i=0; i<=24; i++) {
      const f = (i-12)/12;
      const [s,t,u,v] = twists;
      const path = 'M-4 '+(27+s*.4+f*4)+' C31 '+(27+s+14*f)+' 43 '+(27+t+8*f)+
        ' 71 '+(27+f*1.45)+' S121 '+(27+u-16*f)+' 149 '+(27+v-f*4);
      strands += '<path d="'+path+'" opacity="'+(i%12===0 ? .93 : .32-f*f*.19)+'"/>';
    }
    const id = 'panel-ribbon-'+k;
    return '<svg viewBox="0 0 145 54" preserveAspectRatio="none" aria-hidden="true">'+
      '<linearGradient id="'+id+'"><stop stop-color="'+a+'" stop-opacity=".05"/>'+
      '<stop offset=".22" stop-color="'+a+'"/><stop offset=".41" stop-color="'+b+'"/>'+
      '<stop offset=".51" stop-color="'+c+'"/><stop offset=".76" stop-color="'+d+'"/>'+
      '<stop offset="1" stop-color="'+d+'" stop-opacity=".04"/></linearGradient>'+
      '<g fill="none" stroke="url(#'+id+')" stroke-width=".75">'+strands+'</g></svg>';
  }
  function settings(root) {
    root.querySelectorAll('.choice').forEach(button => {
      button.querySelector('i').innerHTML = sample(button.dataset.arg);
      const label = node('span','pane-choice-text');
      label.append(button.lastChild, glyph('check',14));
      button.append(label);
    });
    const links = node('div','pane-links');
    root.querySelectorAll('.single').forEach(button => links.append(button));
    root.querySelector('.stack').append(links);
  }
  function news(root) {
    const rows = root.querySelectorAll('.story');
    const total = root.querySelector('.row .muted');
    if (total) total.textContent = rows.length ? '共 '+rows.length+' 篇' : '暂无简报';
    rows.forEach((row,i) => {
      const num = node('i','pane-index',number(i+1));
      num.setAttribute('aria-hidden','true');
      row.prepend(num);
      row.append(glyph('open',16));
    });
  }
  function story(root) {
    const article = root.querySelector('article');
    if (!article || typeof selectedArticle === 'undefined' || !selectedArticle) return;
    const entry = selectedArticle;
    const meta = article.querySelector(':scope > .muted');
    const index = articles.findIndex(item => item.id === entry.id);
    const page = node('div','pane-folio');
    const labels = node('span','pane-byline');
    labels.append(node('b','',entry.category),node('span','',entry.source),node('time','',entry.date));
    page.append(labels);
    meta.replaceWith(page);
    if (index < 0) return;
    const nav = node('div','pane-pager');
    const direction = (delta, label) => {
      const button = node('button');
      button.type = 'button';
      button.disabled = !articles[index+delta];
      button.setAttribute('aria-label',label);
      button.title = label;
      button.append(glyph(delta < 0 ? 'back' : 'arrow',16));
      button.addEventListener('click',() => {
        const row = articles.findIndex(item => item.id === entry.id);
        if (row < 0 || !articles[row+delta]) return;
        window.panel('story',articles[row+delta].id,false);
        const next = root.querySelectorAll('.pane-pager button');
        const preferred = next[delta<0 ? 0 : 1];
        (preferred?.disabled ? next[delta<0 ? 1 : 0] : preferred)?.focus({preventScroll:true});
      });
      return button;
    };
    const position = node('span','',number(index+1)+' / '+number(articles.length));
    position.setAttribute('aria-live','polite');
    nav.append(direction(-1,'上一篇'),position,direction(1,'下一篇'));
    page.append(nav);
  }

  function report(root) {
    const turns = session().slice().reverse();
    if (!turns.length) {
      const launch = node('div','pane-launch');
      document.querySelectorAll('#events .logline').forEach(button => {
        const row = node('div','');
        row.append(node('time','',button.querySelector('time')?.textContent),
          node('span','',button.querySelector('span')?.textContent));
        launch.append(row);
      });
      if (launch.childElementCount) root.querySelector('.stack')?.replaceWith(launch);
    }
    root.querySelectorAll('.turn').forEach((detail,index) => {
      const turn = turns[index];
      const heading = detail.querySelector('summary');
      const text = node('span','pane-query',heading.lastChild.textContent.trim());
      heading.lastChild.replaceWith(text);
      heading.append(glyph('down',16));
      if (!turn) return;
      detail.dataset.status = turn.status;
      const events = detail.querySelector('p.muted:last-of-type');
      if (!events || !turn.events?.length) return;
      const trace = node('ol','pane-trace');
      turn.events.forEach(event => {
        const row = node('li');
        const d = new Date(event.at);
        const when = Number.isFinite(d.getTime()) ? [d.getHours(),d.getMinutes(),d.getSeconds()].map(number).join(':') : '';
        row.append(node('time','',when),node('span','',event.text));
        trace.append(row);
      });
      events.replaceWith(trace);
    });
  }
  function tree(root) {
    root.querySelectorAll('[data-do="switch"]').forEach(button => {
      if (button.dataset.arg === contact.id) button.setAttribute('aria-current','true');
    });
  }
  function hardware(root) {
    // Reuse the measured traces, including gaps when samples are missing.
    const chart = document.querySelector('#meter .meter-plot');
    const legend = document.querySelector('#meter .meter-legend');
    if (!chart || !legend) return;
    const figure = node('figure','pane-graph');
    const axis = node('div','pane-scale');
    for (const label of ['100','50','0']) axis.append(node('span','',label));
    const header = legend.cloneNode(true);
    header.append(node('small','muted','最近 '+metrics.length+' 次采样'));
    figure.append(header,chart.cloneNode(true),axis);
    const group = root.querySelector('.stack');
    if (group.firstElementChild.textContent.startsWith('处理器')) group.firstElementChild.remove();
    group.prepend(figure);
  }
  function audio(root) {
    const range = root.querySelector('[data-pref="rate"]');
    if (!range) return;
    const ticks = node('span','pane-sound');
    ticks.setAttribute('aria-hidden','true');
    for (let i=0; i<=11; i++) ticks.append(node('i'));
    const rail = node('span','pane-range');
    range.replaceWith(rail);
    rail.append(range,ticks);
    const position = () => {
      const ratio = (range.valueAsNumber-Number(range.min))/(Number(range.max)-Number(range.min));
      rail.style.setProperty('--rate',100*ratio+'%');
    };
    position();
    range.addEventListener('input',position);
  }
  function weather(root) {
    const days = Array.from(root.querySelectorAll('.desk-day'));
    const values = days.map(row => row.lastElementChild.textContent.match(/-?\d+(?:\.\d+)?/g)?.map(Number));
    if (!days.length || values.some(pair => pair?.length !== 2)) return;
    const min = Math.min(...values.flat()), max = Math.max(...values.flat());
    const pos = n => max === min ? 50 : (n-min)*100/(max-min);
    days.forEach((row,i) => {
      const band = node('span','pane-temperature');
      const marker = node('i');
      const [low,high] = values[i];
      marker.style.left = pos(low)+'%';
      marker.style.right = 100-pos(high)+'%';
      band.append(marker);
      row.lastElementChild.before(band);
    });
  }
  function calendar(root) {
    const field = root.querySelector('#desk-date');
    if (!field) return;
    const days = node('div','pane-week');
    const buttons = [];
    for (let i=0; i<7; i++) {
      const date = new Date();
      date.setDate(date.getDate()+i);
      const day = [date.getFullYear(),number(date.getMonth()+1),number(date.getDate())].join('-');
      const button = node('button');
      button.type = 'button';
      button.value = day;
      button.setAttribute('aria-label',day);
      button.append(node('small','',i ? '周'+'日一二三四五六'[date.getDay()] : '今天'),
        node('span','',number(date.getDate())));
      button.addEventListener('click',() => {
        field.value = day;
        field.dispatchEvent(new Event('input',{bubbles:true}));
        field.dispatchEvent(new Event('change',{bubbles:true}));
      });
      buttons.push(button);
      days.append(button);
    }
    const select = () => buttons.forEach(b => b.setAttribute('aria-pressed',b.value === field.value));
    select();
    field.addEventListener('input',select);
    root.querySelector('.desk').prepend(days);
  }

  const decorate = {settings,news,story,report,tree,hardware,audio,weather,calendar};
  function enhance(page,root) {
    const title = document.getElementById('panelTitle');
    if (title && marks[page]) title.prepend(glyph(marks[page],19));
    root.querySelectorAll('input[type="checkbox"]').forEach(box=>box.setAttribute('role','switch'));
    if (Object.hasOwn(decorate,page)) decorate[page](root);
  }
  window.Panels = {enhance};
})();
