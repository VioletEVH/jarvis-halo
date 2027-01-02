/* Manual, offline desk journal. A spoken or running task only masks the
   current line; it is never copied into history or submitted to an agent. */
(() => {
  'use strict';
  const kinds={
    time:['时间问候','按本机时间、节日和节气问候'],
    care:['关心','留一句适合这个时刻的提醒'],
    review:['会话回顾','从本对话的主题里挑一个问题，只填入草稿'],
    news:['AI 简报','翻看已载入的标题，点开读简报'],
    notes:['随想','在科学、日常、情话和科幻之间漫游']
  };
  const types=Object.keys(kinds), cap=80;
  // Hong Kong Observatory, civil dates, UTC+8. For each year: two term
  // days per month, followed by the seven lunar holidays below as MMDD.
  // https://www.hko.gov.hk/en/gts/time/calendar/text/files/T2027e.txt
  const calendar={
    2024: ['062004190520041905200521062207220722082307220621','0209 0210 0224 0610 0810 0917 1011'],
    2025: ['052003180520042005210521072207230723082307220721','0128 0129 0212 0531 0829 1006 1029'],
    2026: ['052004180520052005210521072307230723082307220722','0216 0217 0303 0619 0819 0925 1018'],
    2027: ['052004190621052006210621072308230823082307220722','0205 0206 0220 0609 0808 0915 1008'],
    2028: ['062004190520041905200521062207220722082307220621','0125 0126 0209 0528 0826 1003 1026'],
    2029: ['052003180520042005210521072207230723082307220721','0212 0213 0227 0616 0816 0922 1016'],
    2030: ['052004180520052005210521072307230723082307220722','0202 0203 0217 0605 0805 0912 1005'],
    2031: ['052004190621052006210621072308230823082307220722','0122 0123 0206 0624 0824 1001 1024'],
    2032: ['062004190520041905200521062207220722082307220621','0210 0211 0225 0612 0812 0919 1012'],
    2033: ['052003180520042005210521072207230723082307220721','0130 0131 0214 0601 0801 0908 1001'],
    2034: ['052004180520052005210521072307230723082307220722','0218 0219 0305 0620 0820 0927 1020'],
    2035: ['052004190621052005210621072307230823082307220722','0207 0208 0222 0610 0810 0916 1009'],
    2036: ['062004190520041905200521062207220722082307220621','0127 0128 0211 0530 0828 1004 1027'],
    2037: ['052003180520042005210521072207230723082307220721','0214 0215 0301 0618 0817 0924 1017'],
    2038: ['052004180520052005210521072307230723082307220722','0203 0204 0218 0607 0807 0913 1007'],
  };
  const terms='小寒 大寒 立春 雨水 惊蛰 春分 清明 谷雨 立夏 小满 芒种 夏至 小暑 大暑 立秋 处暑 白露 秋分 寒露 霜降 立冬 小雪 大雪 冬至'.split(' ');
  const festivals=['除夕，团圆安好','春节快乐','元宵节快乐','端午安康','七夕快乐','中秋快乐','重阳安好'];
  const fixed={'0101':'元旦快乐','0214':'情人节快乐','0308':'妇女节快乐','0501':'劳动节快乐','0601':'儿童节快乐','1001':'国庆快乐','1231':'今夜跨年'};
  function greeting(now){
    const m=now.getMonth(),d=pad(now.getDate()),key=pad(m+1)+d;
    const [days='',dates='']=calendar[now.getFullYear()]||[];
    const lunar=festivals[dates.split(' ').indexOf(key)];
    const i=m*2+(Number(d)>15?1:0);
    const term=days.slice(2*i,2*i+2)===d?terms[i]:'';
    const holiday=lunar||fixed[key];
    let text=welcome(now);
    if(holiday)text+=' '+holiday+'。';
    if(term)text+=' 今日'+term+'。';
    return {kind:'time',text};
  }
  function care(now){
    const h=now.getHours(),title=honorific();
    const text=h<5?'注意休息，'+title+'。':
      h<8?'早饭想吃点什么，'+title+'？':
      h<11?'喝口水吧，'+title+'。':
      h<14?'午饭别对着屏幕吃，'+title+'。':
      h<17?'看看窗外最远的地方吧，'+title+'。':
      h<19?'起来走两步吧，'+title+'。':
      h<22?'今晚想留点时间给自己吗，'+title+'？':
      '早点休息，'+title+'。';
    return {kind:'care',text};
  }

  // Only fixed topic labels can leave this function. Never copy a user's
  // words, attachments, answers, or conversation identifiers to the journal.
  const prompts={
    art:[/界面|交互|排版|配色|动效|设计|审美|\bUI\b/i,'把刚才的设计做成黑白版，试试？','请帮我设计一个黑白对照实验，验证界面去掉颜色后哪些层级仍然清楚。'],
    code:[/编程|代码|函数|调试|算法|python|javascript|typescript|rust\b/i,'要用一道小练习检验刚聊的代码吗？','请围绕刚才的编程主题出一道五分钟小练习，先给输入和预期结果，等我写完再点评。'],
    study:[/学习|复习|课程|教材|考试|听懂|知识点|数学|英语|物理|背单词/,'刚聊到的知识，要试一道题吗？','请围绕我们刚才讨论的知识点出一道题。先等我回答，再指出思路里的遗漏。'],
    story:[/小说|人物|故事|写作|情节|剧本|结尾/,'给刚才的故事换个结局，怎么样？','请为刚才的故事构思两种结局，各用一个动作收尾，不直接点明人物感受。'],
    ai:[/人工智能|模型|智能体|助手|神经网络|agent|\bAI\b|AGI/i,'要给这个 AI 想法找个反例吗？','请把刚才的 AI 构想放进一个具体场景，找出它最可能失败的一步，再给我一个可以验证的办法。'],
    idea:[/计划|目标|进度|工作|安排|项目|方案/,'一起找出今天能完成的第一步？','请把刚才的计划缩成今天能完成的一个行动，说明从哪里开始，做到什么程度就可以停。'],
    recap:[/./,'上一轮里，有没有值得追问的细节？','请回看上一轮对话，找出一个还没有得到回答的关键问题，说明为什么值得继续。'],
    fresh:[null,'有件一直想学的事吗？一起拆成三步？','我想学一件新事。先问我具体想学什么、能用多少时间，再帮我列三步练习。']
  };
  function review(){
    const turns=session().slice(-10).reverse().filter(r=>r.status==='done'&&r.kind==='model'&&!r.file&&!r.greeting&&r.q);
    for(const r of turns){
      const topic=Object.keys(prompts).find(k=>k!=='recap'&&prompts[k][0]?.test(r.q.slice(0,500)));
      if(topic)return {kind:'review',topic,text:prompts[topic][1]};
    }
    const topic=turns.length?'recap':'fresh';
    return {kind:'review',topic,text:prompts[topic][1]};
  }
  const lines=[
    ['科幻','如果梦也能备份，你会先找哪一晚？'],
    ['天文','月光，是太阳借月亮寄来的一封信。'],
    ['情话','我想你了。没什么特别的理由。'],
    ['设计','把界面调成黑白，哪一行先被看见？'],
    ['数学','把一条纸带扭半圈再粘合，试着沿边走一圈。'],
    ['声音','关掉音乐，最远的声音从哪里来？'],
    ['科幻','给一艘百年后才到站的飞船留句话吧。'],
    ['日常','给今天拍张照，只拍一束光。'],
    ['写作','写一场重逢，只用两个人的手。'],
    ['情话','现在很想牵你的手。就现在。'],
    ['游戏','把今天做成游戏，存档点会放在哪里？'],
    ['色彩','看看身边最白的东西，它偏蓝还是偏黄？'],
    ['科幻','如果一颗星球只剩一台收音机，你会播什么？'],
    ['日常','想起一个老朋友时，你先听见他哪句口头禅？'],
    ['建筑','从窗户望出去，找一扇和你正对的窗。'],
    ['电影','把今天剪成一场戏，你想从哪个镜头开场？']
  ];
  let noteBag=[],articleBag=[];
  function draw(pool,bag){
    if(!bag.length)bag.push(...pool);
    return bag.splice(Math.floor(Math.random()*bag.length),1)[0];
  }
  function make(kind,now){
    if(kind==='time')return greeting(now);
    if(kind==='care')return care(now);
    if(kind==='review')return review();
    if(kind==='news'){
      const pool=articles.filter(a=>a&&a.id&&a.title);
      if(!pool.length)return {kind,text:'还没有载入简报。'};
      if(articleBag.some(a=>!pool.includes(a)))articleBag=[];
      const item=draw(pool,articleBag);
      return {kind,story:item.id,text:String(item.title).slice(0,240),label:[item.date,item.source].filter(Boolean).join(' · ')};
    }
    const [label,text]=draw(lines,noteBag);
    return {kind:'notes',label,text};
  }

  let root, label, extra, controls, meter, order, archive, current, replay, full;
  let trail=[],panelRows=[],cursor=0,mask='',lastPaint='',lastMoment='',savedOn='';
  const home=()=>replay||current;
  const day=ms=>{const d=new Date(ms);return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')};
  const stamp=ms=>day(ms).slice(5).replace('-','/')+' '+time(ms);
  const valid=item=>item&&types.includes(item.kind)&&typeof item.text==='string'&&
      item.text.length<=280&&Number.isFinite(item.at)&&Math.abs(item.at)<8640000000000000;
  function record(now){
    if(current.kind==='news'&&!current.story)return;
    const top=archive[0];
    if(top&&top.text===current.text&&top.kind===current.kind&&day(top.at)===day(now))return;
    const {kind,text,label,story}=current;
    archive.unshift({kind,text,label,story,at:+now});
    archive.length=Math.min(archive.length,cap);
    save('board-history',archive);
  }
  let pulseTimer,readLine;
  let started=false,welcoming=false,waitingForVoice=false;
  function stopWelcome(){
    started=true;
    waitingForVoice=false;
    if(welcoming)Voice.stop();
  }
  function endWelcome(){welcoming=false}
  function speakWelcome(){
    if(!prefs.welcomeVoice||task||Voice.state!=='idle'||document.hidden||Stage.active())return;
    const options=Narrator.options();
    if(options.narrator?.source!=='service'&&!Voice.list().length){
      waitingForVoice=true;
      setTimeout(()=>{waitingForVoice=false},4000);
      return;
    }
    welcoming=true;
    if(current.kind==='time'&&!replay)readLine(false);
    else{
      Stage.speech('voice');
      Voice.speak(I18n.board(greeting(new Date()).text,I18n.speech),{...options,pretranslated:true});
    }
    if(Voice.state!=='speaking')welcoming=false;
  }
  function voicesReady(){
    if(!waitingForVoice||!Voice.list().length)return;
    waitingForVoice=false;
    if(!input.value&&!$panel.open)speakWelcome();
  }
  function startup(){
    if(started)return;
    started=true;
    if(!input.value&&!$panel.open&&!replay)speakWelcome();
  }
  function introduce(){
    stopWelcome();
    const now=new Date();
    replay=null;
    current={kind:'time',text:honorific()+'，'+Stage.label(Stage.name())+'为您服务。'};
    trail=[current];cursor=0;
    record(now);
    savedOn=day(now)+current.text;
    paint(1);
    speakWelcome();
  }
  function schedule(){
    clearInterval(pulseTimer);
    if(!prefs.boardPulse)return;
    const minutes=intervalMinutes();
    pulseTimer=setInterval(()=>{
      if(document.hidden||!zoneVisible()||$panel.open||Stage.active()||task||Voice.state!=='idle'
        ||input.value||attach||Composer.busy()||replay||!full.hidden||Date.now()-lastTouch<3000)return;
      pulse();
    },minutes*60000);
  }
  const zoneVisible=()=>root.getClientRects().length>0&&!document.body.classList.contains('solo');
  const intervalMinutes=()=>Number.isInteger(prefs.boardMinutes)&&prefs.boardMinutes>=1&&prefs.boardMinutes<=1440?prefs.boardMinutes:5;
  function pulse(){
    const now=new Date();
    let next=make('notes',now);
    if(next.text===home().text)next=make('notes',now);
    replay=null;
    current=next;
    trail=[current];cursor=0;
    record(now);
    paint(1);
    if(prefs.boardReadAloud)readLine(false);
  }
  function pulseSettings(){
    return `<div class="pulse-head"><h3>看板短句</h3>
      <input type="checkbox" aria-label="定时切换看板短句" data-pref="boardPulse" ${prefs.boardPulse?'checked':''}></div>
      <div class="row pulse-options">
        <label>每 <input type="number" id="board-minutes" data-pref="boardMinutes" min="1" max="1440" step="1"
          aria-label="短句间隔（分钟）" required value="${intervalMinutes()}"> 分钟</label>
        ${btn('board:pulse','现在来一句','spark')}
      </div><p class="muted">从本地随想中选一句，不开新对话。窗口隐藏或忙碌时跳过。</p>
      ${toggle('boardReadAloud','朗读看板短句',prefs.boardReadAloud,'用当前助手的声音朗读，与回答播报分开设置。')}`;
  }
  function init(){
    if(root)return;
    root=$('#board');
    if(!root)return;
    const saved=read('board-order',[]);
    order=Array.isArray(saved)&&saved.length===types.length&&types.every(k=>saved.includes(k))?saved:[...types];
    const rows=read('board-history',[]);
    archive=Array.isArray(rows)?rows.filter(valid).slice(0,cap):[];
    const smile=root.querySelector('.hello');
    label=$('#greet');
    smile.setAttribute('aria-label',smile.title);
    root.setAttribute('role','group');
    root.setAttribute('aria-label','看板语言');
    label.setAttribute('role','button');
    label.tabIndex=0;
    label.setAttribute('aria-atomic','true');
    const words=document.createElement('div');
    words.className='board-words';
    words.append(smile,label);
    root.append(words);
    // Two mirrored notches flank a five-position dial. The history hand
    // breaks the same arc, with a dot to distinguish it from “refresh”.
    const mark=path=>'<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
    const arrow=mark('<path d="M14.7 5.3 7 12l7.7 6.7M19 8.4l-4.2 3.6 4.2 3.6" class="board-tail"/>');
    const clockMark=mark('<path d="M3.3 9a9 9 0 1 1 .5 7.2M3.3 4.7v4.5h4.5M12 7v5l3 2"/><circle fill="currentColor" stroke="none" cx="3.2" cy="12.8" r="1.2"/>');
    const control=(id,title,glyph)=>'<button type="button" data-do="board:'+id+'" aria-label="'+title+'" title="'+title+'">'+glyph+'</button>';
    controls=document.createElement('div');
    controls.className='board-controls';
    controls.innerHTML=control('prev','上一条',arrow)+'<span id="board-meter" aria-hidden="true"></span>'+
        control('next','下一条',arrow)+control('history','看板历史与顺序',clockMark);
    controls.lastElementChild.setAttribute('aria-haspopup','dialog');
    meter=controls.querySelector('#board-meter');
    extra=document.createElement('div');
    extra.id='board-actions';
    full=document.createElement('div');
    full.id='board-full';
    full.className='board-full';
    full.tabIndex=0;
    full.hidden=true;
    root.append(controls,extra,full);
    const collapse=()=>{
      full.hidden=true;
      label.setAttribute('aria-expanded','false');
    };
    function fit(){
      const clipped=label.scrollWidth>label.clientWidth+1;
      if(clipped){
        label.tabIndex=0;
        label.setAttribute('role','button');
        label.setAttribute('aria-controls',full.id);
        label.setAttribute('aria-expanded',String(!full.hidden));
        label.title=root.hasAttribute('data-reading')?I18n.t('停止朗读'):I18n.t('朗读')+' · '+I18n.t('展开全文');
      }else{
        full.hidden=true;
        for(const k of ['aria-expanded','aria-controls'])label.removeAttribute(k);
        label.title=I18n.t(root.hasAttribute('data-reading')?'停止朗读':'朗读');
      }
    }
    function toggle(expand=true){
      if(root.hasAttribute('data-reading')){Voice.stop();collapse();return}
      if(mask||task||Voice.state!=='idle')return;
      if(expand&&label.hasAttribute('aria-controls')){
        full.textContent=label.textContent;full.hidden=false;full.scrollTop=0;
        label.setAttribute('aria-expanded','true');
      }
      root.toggleAttribute('data-reading',true);
      Stage.speech('voice');
      const item=home();
      const spoken=item.story?label.textContent:I18n.board(item.text,I18n.speech);
      if(!Voice.speak(spoken,{...Narrator.options(),pretranslated:!item.story}))root.removeAttribute('data-reading');
      fit();
    }
    readLine=toggle;
    schedule();
    new ResizeObserver(fit).observe(label);
    label.addEventListener('click',toggle);
    label.addEventListener('keydown',e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}
    });
    document.addEventListener('pointerdown',e=>{
      if(!full.hidden&&!full.contains(e.target)&&e.target!==label)collapse();
    });
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!full.hidden){e.preventDefault();collapse();label.focus()}
    },true);
    label.addEventListener('linechange',()=>{collapse();fit()});
    root.addEventListener('keydown',e=>{
      if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||Stage.active())return;
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();
        controls.querySelector('[data-do="board:'+(e.key==='ArrowLeft'?'prev':'next')+'"]').click();
      }
    });
  }
  function actions(item){
    const button=(id,text,sym='')=>btn('board:'+id,text,sym,'','');
    if(replay)return '<small>回看　'+stamp(item.at)+'</small>'+button('live','回到现在','clock');
    if(item.kind==='review')return button('accept','同意，填入草稿','check')+button('skip','略过','x');
    if(item.kind==='news')return '<small>'+esc(item.label)+'</small>'+button('read',item.story?'读这篇':'查看简报','book');
    return '';
  }
  function paint(direction=0){
    const item=home();
    const text=mask?I18n.t(mask):item.story?item.text:I18n.board(item.text);
    const key=[text,item.kind,item.label,item.story,replay?.at,mask,order.join()].join('|');
    if(key===lastPaint)return;
    lastPaint=key;
    root.dataset.kind=mask?'busy':item.kind;
    label.textContent=text;
    label.setAttribute('aria-disabled',String(!!mask));
    label.dataset.description=mask?'':kinds[item.kind][0]+(item.label?' · '+item.label:'');
    const i=order.indexOf(item.kind);
    meter.innerHTML=order.map((kind,j)=>'<i'+(i===j?' class="on"':'')+'></i>').join('');
    meter.title=(i+1)+' / '+order.length+' · '+kinds[item.kind][0];
    controls.querySelectorAll('button').forEach(b=>b.disabled=!!mask);
    extra.innerHTML=mask?'':actions(item);
    extra.hidden=!extra.childElementCount;
    label.dispatchEvent(new Event('linechange'));
    if(direction&&!prefs.paused&&prefs.palette!=='mono'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      label.getAnimations().forEach(a=>a.cancel());
      label.animate([{opacity:.35},{opacity:1}],{duration:165,easing:'ease-out'});
    }
  }
  function refresh(now=new Date(),transientText=''){
    if(!root)return;
    if(Voice.state!=='speaking'&&root.hasAttribute('data-reading')){root.removeAttribute('data-reading');lastPaint=''}
    mask=root.hasAttribute('data-reading')?'':transientText;
    if(!mask&&current&&root.hasAttribute('data-reading'))return;
    if(mask&&current){paint();return}
    const moment=day(now)+'/'+now.getHours()+'/'+honorific();
    if(!current){
      current=make(order[0],now);
      trail=[current];
    }else if(current.kind==='news'&&!current.story&&articles.length){
      current=trail[cursor]=make('news',now);
      if(!mask&&!replay)record(now);
    }else if(moment!==lastMoment&&['time','care'].includes(current.kind)){
      current=trail[cursor]=make(current.kind,now);
    }
    if(!mask&&!replay&&(!lastMoment||moment!==lastMoment&&(current.kind==='time'||current.kind==='care'))){
      const id=day(now)+current.text;
      if(id!==savedOn){record(now);savedOn=id}
    }
    if(!mask)lastMoment=moment;
    paint();
  }
  function move(direction){
    const now=new Date();
    const index=order.indexOf(home().kind);
    const kind=order[(index+direction+order.length)%order.length];
    if(replay){trail=[replay];cursor=0;replay=null}
    cursor+=direction;
    if(cursor<0){trail.unshift(null);cursor=0}
    if(!trail[cursor]||kind==='time'||kind==='care'||kind==='review')trail[cursor]=make(kind,now);
    current=trail[cursor];
    if(trail.length>cap){
      if(cursor===0)trail.pop();
      else{trail.shift();cursor--}
    }
    record(now);
    savedOn=day(now)+current.text;
    paint(direction);
  }

  function accept(){
    if(replay||current.kind!=='review')return;
    if(input.value||attach)return toast('已有草稿或附件，先处理它们再填入。');
    const live=review();
    if(current.topic!==live.topic){
      current=trail[cursor]=live;
      record(new Date());
      paint();
      return toast('会话内容变了，请先看一下新问题。');
    }
    input.value=prompts[current.topic][2];
    input.dispatchEvent(new Event('input',{bubbles:true}));
    tab('home');
    input.focus();
    toast('已填入草稿。按 Enter 才会发送。');
  }
  // Project the day's real timestamps onto a shallow arc, midnight to midnight.
  function dayArc(rows){
    const dots=rows.map(row=>{
      const d=new Date(row.at), p=(d.getHours()*60+d.getMinutes())/1440;
      const x=(4+p*198).toFixed(2), y=(26-56*p*(1-p)).toFixed(2);
      return `<circle cx="${x}" cy="${y}" r="1.6"/>`;
    });
    const ticks=Array.from({length:25},(_,i)=>{
      const p=i/24,x=(4+198*p).toFixed(2),y=(29-56*p*(1-p)).toFixed(2);
      return `M${x} ${y}v${i%6===0?4:1.3}`;
    });
    return `<svg class="journal-arc" viewBox="0 0 206 36" aria-hidden="true">
      <title>从 0 时到 24 时，光点标出当天的 ${rows.length} 条记录</title>
      <path d="M4 26Q103 -2 202 26" fill="none" stroke="currentColor" stroke-opacity=".62" stroke-width=".8"/>
      <path d="${ticks.join('')}" stroke="currentColor" fill="none" stroke-width=".8"/>
      <g>${dots.join('')}</g>
    </svg>`;
  }
  function journalDate(date,rows){
    const now=new Date(),today=day(now);
    now.setDate(now.getDate()-1);
    const when=date===today?'今天':date===day(now)?'昨天':'';
    const weekday=new Date(rows[0].at).toLocaleDateString(I18n.tag,{weekday:'short'});
    return `<h3 class="journal-day">
      <time datetime="${date}">${date.slice(5).replace('-','/')}</time>
      <i class="journal-point" aria-hidden="true"></i>
      <span>${when||date.slice(0,4)+' 年'}<em>${weekday}</em></span>
      ${dayArc(rows)}
    </h3>`;
  }
  function journalRows(){
    // Keep display indices stable when a new hour starts while browsing.
    panelRows=archive.slice();
    if(!panelRows.length)return `<div class="journal-empty">
      <svg viewBox="0 0 240 96" aria-hidden="true" fill="none">
        <g transform="rotate(-14 120 48)" stroke="currentColor" stroke-width=".8">
          <ellipse cx="120" cy="48" rx="106" ry="23" opacity=".5"/>
          <path d="M15 48C10 18 153 10 211 36S132 83 56 63" opacity=".23"/>
          <path d="M54 66Q87 75 152 70" stroke="var(--journal-ice)"/>
          <circle cx="152" cy="70" r="2.25" fill="var(--journal-ice)" stroke="none"/>
        </g>
        <path d="M119 33Q120 47 132 48Q120 49 119 63Q118 49 106 48Q118 47 119 33Z" fill="var(--journal-ice)"/>
      </svg>
      <strong>还没有看板历史</strong>
      <small>下次翻页时，这里会记下那一句。</small>
    </div>`;
    const days=[];
    panelRows.forEach((row,index)=>{
      const date=day(row.at);
      if(days.at(-1)?.date!==date)days.push({date,rows:[],start:index});
      days.at(-1).rows.push(row);
    });
    return `<div class="journal-pages${panelRows.length===1?' journal-single':''}">${days.map(({date,rows,start})=>
      `<div class="journal-cluster">${journalDate(date,rows)}${rows.map((row,i)=>
        `<button type="button" data-do="board:show" data-arg="${start+i}" class="journal-line"
            title="在看板上回看"${replay===row?' aria-current="true"':''}>
          <time datetime="${new Date(row.at).toISOString()}">${time(row.at)}</time>
          <i class="journal-point" aria-hidden="true"></i>
          <span class="journal-body"><small>${kinds[row.kind][0]}${row.label?`<em>${esc(row.label)}</em>`:''}</small>
          <span data-original>${esc(row.story?row.text:I18n.board(row.text))}</span></span>${icon('arrow',16)}
        </button>`).join('')}</div>`).join('')}</div>`;
  }
  function html(){
    const editing=arg==='order',clearing=arg==='clear';
    const toggle=(mode,title,n)=>`<button type="button" data-do="board:${mode}" aria-pressed="${editing===(mode==='order')}">
      ${title}<span>${pad(n)}</span></button>`;
    const nav=`<div class="journal-nav" role="group" aria-label="看板语言视图">
      ${toggle('list','历史',archive.length)}${toggle('order','顺序',order.length)}</div>`;
    if(editing){
      const arrow=(d,i)=>`<button type="button" data-do="board:${d<0?'up':'down'}" data-arg="${order[i]}"
        aria-label="${d<0?'上移':'下移'}${kinds[order[i]][0]}" ${!order[i+d]?'disabled':''}>${icon('down',17)}</button>`;
      return nav+`<ol class="journal-order">${order.map((k,i)=>
        `<li><span class="journal-rank">${pad(i+1)}</span><i class="journal-point" aria-hidden="true"></i>
          <div class="journal-body"><strong>${kinds[k][0]}</strong><small>${kinds[k][1]}</small></div>
          ${arrow(-1,i)}${arrow(1,i)}</li>`).join('')}</ol>
        <div class="journal-foot"><small>下次启动从第一项开始</small>
          ${btn('board:reset','恢复默认顺序','refresh','','')}</div>`;
    }
    const tools=clearing?'<span role="alert">清空看板历史？</span>'+btn('board:list','取消','','','')+btn('board:erase','确认清空','','',''):
        '<small>本机保留最近 '+cap+' 条</small>'+btn('board:clear','清空历史','trash','','');
    return nav+journalRows()+(archive.length?`<div class="journal-foot">${tools}</div>`:'');
  }

  function handle(action,value,button){
    if(root.hasAttribute('data-reading'))Voice.stop();
    if(mask||task||Voice.state!=='idle')return toast('等本轮回答或语音结束后再看吧。');
    switch(action){
      case 'board:pulse':
        closePanel();tab('home');pulse();schedule();break;
      case 'board:prev':return move(-1);
      case 'board:next':return move(1);
      case 'board:history':return panel('board');
      case 'board:show':
        if(!panelRows[value])return;
        replay=panelRows[value];
        closePanel();tab('home');paint(1);break;
      case 'board:live':replay=null;paint(-1);break;
      case 'board:skip':
        move(1);
        controls.querySelector('[data-do="board:next"]').focus({preventScroll:true});break;
      case 'board:accept':return accept();
      case 'board:read':
        if(current.kind!=='news')return;
        if(current.story&&articles.some(a=>a.id===current.story))return panel('story',current.story);
        return panel('news');
      case 'board:list':case 'board:clear':case 'board:order':
        arg=action.slice(6);refreshPanel();
        if(arg==='clear')$('#inside .journal-foot [data-do="board:list"]').focus();
        else $('#inside .journal-nav [aria-pressed=true]')?.focus();
        break;
      case 'board:up':case 'board:down':case 'board:reset':{
        if(action==='board:reset')order=[...types];
        else{
          const i=order.indexOf(value),j=i+(action==='board:down'?1:-1);
          if(!order[i]||!order[j])return;
          [order[i],order[j]]=[order[j],order[i]];
        }
        trail=[current];cursor=0;
        save('board-order',order);
        paint();refreshPanel();
        if(value&&types.includes(value))$('#inside [data-arg="'+value+'"]:not(:disabled)')?.focus();
        break;
      }
      case 'board:erase':
        if(arg!=='clear')return;
        archive=[];panelRows=[];replay=null;trail=[current];cursor=0;arg='';
        save('board-history',archive);
        paint();refreshPanel();
        $('#inside .journal-nav button')?.focus();break;
    }
  }
  function forget(ids){
    const removed=row=>row?.kind==='news'&&ids.has(row.story);
    articleBag=[];
    archive=archive.filter(row=>!removed(row));
    save('board-history',archive);
    if(removed(replay))replay=null;
    trail=trail.map(row=>removed(row)?null:row);
    if(removed(current))current=trail[cursor]=make('news',new Date());
    paint();
  }
  window.Board={forget,init,refresh,html,handle,pulseSettings,schedule,intervalMinutes,
    startup,introduce,voicesReady,stopWelcome,endWelcome};
})();
