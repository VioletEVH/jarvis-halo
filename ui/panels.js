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
    settings:'sliders', profile:'profile', audio:'audio', modules:'grid', engine:'codex', initiative:'bell',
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
  // A single pass of light, then a still engraving. These curves are
  // illustrations, separate from the measured CPU and journal plots.
  function engraving(kind, rate = 1) {
    const sound = kind === 'sound';
    let strokes = '', stars = '', seed = 172;
    const random = () => ((seed = seed*16807 % 2147483647) / 2147483647);
    function trace(d,alpha,width=.65,ink='ray'){
      strokes += `<path d="${d}" opacity="${alpha}" stroke-width="${width}" stroke="url(#${ink})"/>`;
    }
    function star(x,y,r=1.5) {
      stars += `<circle cx="${x}" cy="${y}" r="${r*8}" fill="url(#flare)"/><circle cx="${x}" cy="${y}" r="${r}" fill="var(--cream)"/>`;
    }
    let spine;
    if(kind==='tree'){
      // A bundle of filaments separating from a single node.
      for(const [x,y,c] of [[302,18,12],[390,49,30],[435,12,-20],[492,37,-13],[555,84,23],[413,96,42],[348,76,12]]){
        for(let i=-7;i<=7;i++) {
          let k=i/7, a=c*(1-k*k*.62);
          const branch=`M-20 ${80+6*k} C78 ${6+6*k} 124 ${75+a} 214 61 C270 ${55-a-k*12} ${x-70} ${y+22*k} ${x} ${y}`;
          trace(branch, i===0?.82:.17-Math.abs(k)*.1);
          if(!i&&x===492)spine=branch;
        }
        trace(`M${x} ${y} Q${x+108} ${y-22} 670 ${y+c}`,.35,.6);
        star(x,y,1.1+random());
      }
      star(214,61,2.6);
    }else if(kind==='board'||kind==='weather'){
      // Light on the limb of a planet. The second arc stays below the sun.
      const center=kind==='board'?369:273;
      for(let i=-29;i<=20;i++){
        const t=i/30;
        const d=`M-60 ${160+30*t} Q${center-140} ${-10+24*t} 650 ${31-12*t}`;
        trace(d,!i?.95:.18*(1-Math.sqrt(Math.abs(t))),!i?1.2:.7);
        trace(`M30 ${36+i*1.4} Q${center-125} ${132-28*t} 635 ${-33+13*t}`,.088,.55,'silver');
        if(!i)spine=d;
      }
      const u=.685, v=1-u;
      const x=-60*v*v+2*v*u*(center-140)+650*u*u, y=160*v*v-20*v*u+31*u*u;
      stars+=`<ellipse cx="${x}" cy="${y}" rx="106" ry="30" transform="rotate(-8 ${x} ${y})" fill="url(#flare)"/>`;
      star(x,y,3.6);
      stars+=`<path stroke="var(--cream)" opacity=".68" stroke-width=".65" d="M${x} ${y-24}v47"/>`;
    }else if(sound){
      // The density of the weave follows the speed control.
      for(let i=-16;i<=16;i++){
        const k=i/16;
        let d='';
        for(let x=0;x<=600;x+=3){
          const t=x/600,carrier=(t-.5)*Math.PI*rate*8;
          const envelope=Math.sin(Math.PI*t)**2;
          const y=60+envelope*(41*Math.sin(carrier+k*1.4)+14*Math.cos(2*carrier+3*k));
          d+=(x?'L':'M')+x+' '+y.toFixed(2);
        }
        trace(d,!i?1:.34-Math.abs(k)*.24,!i?1.25:.76);
        if(!i)spine=d;
      }
    }else{
      // A thin wisp, used on the more compact, single-purpose tools.
      for(let i=-14;i<=14;i++){
        const t=i/14;
        const d=`M-5 93 C201 ${35+i*1.6} 202 ${118-10*t} 316 57 S510 ${27-i*2.7} 630 ${74+i*2}`;
        trace(d,!i?.82:.22-Math.abs(t)*.13);
        if(!i)spine=d;
      }
      star(316,57,1.9)
    }
    for(let i=0;i<105;i++){
      stars+=`<circle fill="var(--cream)" cx="${Math.trunc(random()*600)}" cy="${Math.trunc(random()*120)}" r="${(.2+random()*.72).toFixed(2)}" opacity="${(.2+random()*.62).toFixed(2)}"/>`;
    }
    return `<svg class="${sound?'soundprint':'skyprint'}" data-motif="${kind}" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="ray">
          <stop stop-color="var(--blue)" stop-opacity="0"/><stop offset=".28" stop-color="var(--blue)"/>
          <stop offset=".51" stop-color="var(--cream)"/><stop offset=".66" stop-color="var(--mint)"/>
          <stop offset=".91" stop-color="var(--blue)"/><stop offset="1" stop-color="var(--blue)" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="silver"><stop stop-color="var(--cream)" stop-opacity="0"/><stop offset=".58" stop-color="var(--cream)"/><stop offset="1" stop-color="var(--blue)" stop-opacity=".02"/></linearGradient>
        <radialGradient id="flare"><stop stop-color="white"/><stop offset=".16" stop-color="var(--glint)" stop-opacity=".8"/><stop offset=".44" stop-color="var(--blue)" stop-opacity=".21"/><stop offset="1" stop-color="var(--blue)" stop-opacity="0"/></radialGradient>
      </defs>
      <g fill="none" class="fibre">${strokes}<path class="spark-line" stroke="var(--cream)" d="${spine}"/></g>${stars}</svg>`;
  }

  function mountHead(page,title) {
    const sheet=title.closest('dialog'),head=title.parentNode;
    const dock=({settings:'right',modules:'left',engine:'left',audio:'left',hardware:'left',
      memory:'left',weather:'right',calendar:'right',apps:'right',initiative:'right'})[page];
    if(dock)sheet.dataset.dock=dock;
    else delete sheet.dataset.dock;
    const prev=head.querySelector('.skyprint');
    if(prev?.dataset.motif!==page){
      prev?.remove();
      if(['tree','board','weather','memory'].includes(page))
        head.insertAdjacentHTML('afterbegin',engraving(page));
    }
    if(marks[page]) title.prepend(glyph(marks[page],19));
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
  function profileForm(){
    const t=profileText;
    return `<form id="profile-form" method="dialog" autocomplete="off">
      <div class="profile-welcome">
        <svg viewBox="0 0 92 70" aria-hidden="true" fill="none" stroke-linecap="round">
          <defs><linearGradient id="profile-arc" x1="0" y1="1" x2="1" y2="0">
            <stop stop-color="var(--blue)"/><stop offset=".52" stop-color="var(--mint)"/><stop offset="1" stop-color="var(--cream)"/>
          </linearGradient></defs>
          <circle cx="46" cy="35" r="28" stroke="url(#profile-arc)" stroke-opacity=".32"/>
          <path d="M72 20C84 19 89 22 88 26C86 38 21 58 7 50Q-1 44 18 35" stroke="url(#profile-arc)" stroke-width="1.25"/>
          <path d="M34 36Q47 51 59 32M38 26v2m13-3v2" stroke="url(#profile-arc)" stroke-width="3"/>
          <circle cx="76" cy="35" r="2.7" fill="var(--cream)"/>
        </svg>
        <div><strong id="profile-preview" aria-live="polite"></strong><small>${t.privacy}</small></div>
      </div>
      <div class="profile-fields">
        <label><span>${t.name}</span><input name="name" maxlength="40" placeholder="${t.nameHint}"></label>
        <label class="profile-age"><span>${t.age}</span><input name="age" type="number" inputmode="numeric" min="0" max="150" step="1" placeholder="—"><small>${t.unit}</small></label>
      </div>
      <fieldset><legend>${t.titleField}</legend>
        ${Object.entries(t.honorifics).map(([key,label])=>`<label><input type="radio" name="honorific" value="${key}">${label}</label>`).join('')}
      </fieldset>
      <label><span>${t.hobbies}</span><input name="hobbies" maxlength="160" placeholder="${t.hobbiesHint}"></label>
      <label class="profile-history"><span>${t.experience}</span><textarea name="experience" rows="4" maxlength="3000" placeholder="${t.experienceHint}"></textarea></label>
      ${Station.profileTools()}
      <div class="profile-buttons">
        <button type="button" id="profile-clear">${icon('trash',16)}${t.clear}</button>
        <button class="primary" type="submit">${icon('check',16)}${t.save}</button>
      </div>
      <div class="profile-confirm" hidden>
        <span role="alert">${t.clearHint}</span>
        <button type="button" id="profile-cancel">${t.cancel}</button>
        <button type="button" id="profile-remove">${t.confirm}</button>
      </div>
    </form>`;
  }
  function preview(now=new Date()){
    const form=document.getElementById('profile-form');
    if(!form)return;
    const label=form.querySelector('#profile-preview');
    const message=welcome(now,honorific(form.elements.honorific.value));
    if(label.textContent!==message)label.textContent=message;
  }
  function editProfile(root){
    const form=root.querySelector('#profile-form');
    const fields=form.elements;
    for(const key of ['name','age','hobbies','experience']){
      fields[key].value=typeof profile[key]==='string'?profile[key]:'';
    }
    fields.honorific.value=profile.honorific==='ms'?'ms':'mr';
    preview();
    const confirm=form.querySelector('.profile-confirm');
    const actions=form.querySelector('.profile-buttons');
    function clearing(yes){
      actions.hidden=yes;
      confirm.hidden=!yes;
      form.querySelector(yes?'#profile-cancel':'#profile-clear').focus();
    }
    form.querySelector('#profile-clear').onclick=()=>clearing(true);
    form.querySelector('#profile-cancel').onclick=()=>clearing(false);
    form.querySelector('#profile-remove').onclick=()=>Station.writeProfile(null);
    form.oninput=()=>{
      form.dataset.edited='true';
      confirm.hidden=true;
      actions.hidden=false;
      preview();
    };
    form.onsubmit=e=>{
      e.preventDefault();
      if(!confirm.hidden)return;
      const next={};
      for(const [key,value] of new FormData(form))next[key]=value.trim();
      Station.writeProfile(next);
    };
  }
  function news(root) {
    const rows = root.querySelectorAll('.story');
    const total = root.querySelector('.row .muted');
    if (total) total.textContent = rows.length ? '共 '+rows.length+' 篇' : '暂无简报';
    const index = node('div','bulletins');
    root.querySelector('.row').after(index);
    rows.forEach((row,i) => {
      const num = node('i','pane-index',number(i+1));
      num.setAttribute('aria-hidden','true');
      row.prepend(num);
      row.append(glyph('open',16));
      index.append(row);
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
    const actions = article.querySelector('.actions');
    const copy = node('div','story-copy');
    copy.tabIndex = 0;
    copy.setAttribute('role','region');
    copy.setAttribute('aria-label','简报正文');
    copy.append(...article.querySelectorAll(':scope > h3, :scope > h4, :scope > p'));
    actions.before(copy);
    actions.querySelector('[data-do="discuss"]').after(Brief.saveButton(entry));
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
    root.querySelector('.stack').insertAdjacentHTML('afterbegin',engraving('sound',range.valueAsNumber));
    const position = () => {
      const ratio = (range.valueAsNumber-Number(range.min))/(Number(range.max)-Number(range.min));
      rail.style.setProperty('--rate',100*ratio+'%');
    };
    position();
    range.addEventListener('input',() => {
      position();
      root.querySelector('.soundprint').outerHTML = engraving('sound',range.valueAsNumber);
    });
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

  function initiative(root) {
    const arc=node('div','hours');
    arc.setAttribute('aria-hidden','true');
    for(let h=0;h<=24;h++){
      const tick=node('i',h>=9&&h<22?'day':'');
      if([0,9,22].includes(h))tick.append(node('span','',number(h)+':00'));
      arc.append(tick);
    }
    root.querySelector('h3').after(arc);
  }

  const decorate = {settings,profile:editProfile,news,story,report,tree,hardware,audio,weather,calendar,initiative};
  function enhance(page,root) {
    const title = document.getElementById('panelTitle');
    if (title) mountHead(page,title);
    root.querySelectorAll('input[type="checkbox"]').forEach(box=>box.setAttribute('role','switch'));
    if (Object.hasOwn(decorate,page)) decorate[page](root);
    root.querySelectorAll('.story-copy,.desk-copy[tabindex]').forEach(copy=>{
      const shade = ()=>{
        copy.style.setProperty('--fade-start',copy.scrollTop>2 ? '16px' : '0px');
        copy.style.setProperty('--fade-end',copy.scrollHeight-copy.clientHeight-copy.scrollTop>2 ? '20px' : '0px');
      };
      copy.addEventListener('scroll',shade,{passive:true});
      new ResizeObserver(shade).observe(copy);
    });
  }
  window.Panels = {enhance,profileForm,preview};
})();
