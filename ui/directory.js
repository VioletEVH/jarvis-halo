// TREE is a read-only view of a client. The only mutable branch is the
// browser's own conversation list, whose actions stay with app.js.
const Directory=(()=>{
  'use strict';
  const clients=['codex','claude','dsh'];
  const sections={
    local:['本地会话','history','此浏览器中的对话与草稿'],
    sessions:['原生记录','codex','本机索引，仅显示标题或短编号'],
    models:['模型','grid','客户端候选模型，实际可用性取决于账户'],
    skills:['技能','spark','本机技能目录'],
    plugins:['插件','bolt','已安装或缓存的插件'],
    prompt:['全局指令','file','客户端指令文件']
  };
  const detailBranches=['skills','models','plugins'];
  const action=(name,arg='')=>'type="button" data-do="station:'+name+'" data-arg="'+esc(arg)+'"';
  const tool=(name,sym,title,disabled=false)=>'<button '+action(name)+' class="dir-tool" title="'+title+
    '" aria-label="'+title+'" '+(disabled?'disabled':'')+'>'+icon(sym,17)+'</button>';
  const label=key=>sections[key][0];
  const visible=()=>page==='tree'&&document.getElementById('directory');
  const number=n=>String(n).padStart(2,'0');
  const clean=text=>String(text||'').toLocaleLowerCase().normalize('NFKC');
  const listOf=arr=>Array.isArray(arr)?arr.filter(v=>typeof v==='string'&&v.trim()):[];
  let client,branch,index,items,listing,detail,query,needle,pending,focus,scroller;
  let generation=0,plugin=null;
  const canBack=()=>index!==null&&index!==undefined;
  const reading=()=>canBack()||branch==='prompt';

  function open(agent){
    invalidate();
    client=agent;branch='local';index=null;listing={};detail=plugin=null;items=[];
    query=needle='';focus=null;scroller={navigation:0,list:0,article:0};
  }
  function invalidate(){
    generation++;
    pending?.abort();pending=null;
  }
  async function fetchDocument(isDetail){
    invalidate();
    const revision=generation;
    const controller=new AbortController();
    pending=controller;
    const timer=setTimeout(()=>controller.abort(),15000);
    const body={agent:client,section:branch};
    if(isDetail)body.key=items[index];
    if(plugin){
      body.section='pluginSkill';
      body.key+='/'+plugin.name;
    }
    if(isDetail)detail={loading:true};
    else listing={loading:true};
    refreshPanel();
    let data;
    try{
      const response=await req(isDetail?'/api/environment/detail':'/api/environment',body,controller.signal);
      const payload=await response.json().catch(()=>null);
      if(response.status===404||response.status===405||response.status===501){
        data={error:'旧版服务不支持读取这项内容。双击新版「启动 JarvisHalo.cmd」可立即打开备用窗口，旧窗口和草稿会保留。要延续原会话，请保存草稿、关闭旧窗口，约 5 分钟后重新启动。'};
      }else if(!response.ok||!payload||typeof payload!=='object'){
        data={error:payload?.error||'未能读取内容，请检查本机服务。'};
      }else if(!payload.error&&isDetail&&!payload.title&&!payload.description&&!payload.sections&&!payload.facts){
        data={error:'未收到详情，请确认已启动新版 JarvisHalo。'};
      }else data=payload;
    }catch{
      data={error:controller.signal.aborted?'读取超时，请稍后重试。':'无法连接本机服务，请稍后重试。'};
    }finally{clearTimeout(timer)}
    if(revision!==generation)return;
    pending=null;
    if(isDetail)detail=data;
    else listing=data;
    if(visible())refreshPanel();
  }
  function setBranch(key,agent=client){
    if(!Object.hasOwn(sections,key)||!clients.includes(agent))return;
    invalidate();
    client=agent;branch=key;index=null;listing={};detail=plugin=null;
    query=needle='';scroller.list=scroller.article=0;
    if(['local','models'].includes(key))refreshPanel();
    else return fetchDocument(false);
  }
  function show(i){
    if(!detailBranches.includes(branch)||!items[i])return;
    index=i;needle='';scroller.article=0;
    focus='article';
    return fetchDocument(true);
  }
  function openAttached(name){
    if(branch!=='plugins'||plugin||!detail?.sections?.some(s=>s.kind==='skills'&&listOf(s.items).includes(name)))return;
    plugin={name,detail,needle,scroll:visible().querySelector('#dir-scroll').scrollTop};
    focus='article';needle='';scroller.article=0;
    return fetchDocument(true);
  }
  function back(){
    if(!canBack())return false;
    invalidate();
    if(plugin){
      const {name,detail:parent,needle:prior,scroll}=plugin;
      detail=parent;needle=prior;plugin=null;scroller.article=scroll;
      refreshPanel();
      const buttons=visible().querySelectorAll('.dir-attachment');
      [...buttons].find(b=>b.dataset.arg===name)?.focus({preventScroll:true});
      return true;
    }
    focus='row:'+index;
    detail=null;index=null;needle='';
    refreshPanel();
    return true;
  }
  async function reload(load){
    if(canBack())return fetchDocument(true);
    if(branch==='models'||branch==='local'){
      const generationAtStart=generation;
      if(branch==='models'){listing={loading:true};refreshPanel()}
      await load();
      if(generationAtStart===generation&&visible()){listing={};refreshPanel()}
    }else return fetchDocument(false);
  }
  function nav(entry){
    const row=k=>'<button '+action('branch',k)+' aria-pressed="'+(branch===k)+'">'+
      icon(sections[k][1],16)+'<span>'+label(k)+'</span></button>';
    return '<nav class="dir-nav" aria-label="环境分支">'+
      '<div class="dir-nav-label">本机</div>'+row('local')+
      '<div class="dir-nav-label">客户端</div>'+
      clients.map(key=>{
        const c=entry(key),on=key===client;
        return '<button '+action('inspect',key)+' aria-expanded="'+on+'" class="dir-client" title="'+esc(c.name)+(c.available?'':' · 未检测到客户端')+'">'+
          icon(on?'down':'right',14)+'<span>'+esc(c.name)+'</span>'+(c.available?'':'<small>未检测到</small>')+'</button>'+
          (on?'<div class="dir-branches">'+Object.keys(sections).slice(1).map(row).join('')+'</div>':'');
      }).join('')+'</nav>';
  }
  function status(text,mode){
    const busy=mode==='loading',error=mode==='error';
    return '<div class="dir-status" role="status">'+icon(busy?'loader':error?'refresh':'search',23)+'<div>'+esc(text)+'</div>'+
      (error?'<button '+action('scan')+'>重新读取</button>':'')+'</div>';
  }
  function leaf(name,i){
    const numberText='<span class="dir-number">'+number(i+1)+'</span>';
    if(branch==='sessions')return '<div class="dir-row" data-leaf>'+numberText+'<span>'+esc(name)+'</span></div>';
    return '<button '+action('leaf',String(i))+' class="dir-row" data-leaf title="'+esc(name)+'">'+
      numberText+'<span>'+esc(name)+'</span>'+icon('right',15)+'</button>';
  }
  function listingHtml(localRows,catalogError){
    if(listing.loading)return status('正在读取'+label(branch)+'…','loading');
    if(listing.error||(branch==='models'&&catalogError))return status(listing.error||catalogError,'error');
    if(branch==='local'){
      const notice=info.service?.alternate?'<div class="dir-note">当前是备用窗口，浏览器内的会话和偏好与原窗口分开保存。请先保存旧窗口的草稿，等任务完成后关闭旧窗口和标签页，约 5 分钟后再次双击启动器即可回到原端口。</div>':'';
      return '<div class="dir-local">'+notice+localRows+'</div>';
    }
    if(!items.length)return status('未检测到可显示的'+label(branch)+'。');
    return '<div class="dir-rows'+(branch==='sessions'?' titles':'')+'">'+items.map(leaf).join('')+'</div>';
  }

  // Render only the typographic subset used by local Markdown. Text, file
  // names and command examples stay inert; no images or remote links load.
  function inline(text){
    return esc(text).replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>');
  }
  function manuscript(text){
    const parts=[];let fence=false,lines=[];
    for(const row of text.replace(/\r/g,'').split('\n')){
      if(/^\s*```/.test(row)){
        if(fence){parts.push('<pre>'+esc(lines.join('\n'))+'</pre>');lines=[]}
        fence=!fence;
      }else if(fence)lines.push(row);
      else if(/^#{1,6}\s+/.test(row))parts.push('<h5>'+inline(row.replace(/^#{1,6}\s+/,''))+'</h5>');
      else if(/^\s*[-*+]\s+/.test(row))parts.push('<div class="dir-bullet">'+inline(row.replace(/^\s*[-*+]\s+/,''))+'</div>');
      else if(row.trim())parts.push('<div class="dir-line">'+inline(row)+'</div>');
      else if(parts.length&&parts.at(-1)!=='<br>')parts.push('<br>');
    }
    if(lines.length)parts.push('<pre>'+esc(lines.join('\n'))+'</pre>');
    return parts.join('');
  }
  function articleHtml(){
    const data=canBack()?detail:listing;
    if(!data||data.loading)return status('正在读取'+(items[index]||label(branch))+'…','loading');
    if(data.error)return status(data.error,'error');
    if(branch==='prompt'){
      const file=data.file||'全局指令';
      if(!data.text?.trim())return status('未检测到可读的 '+file+'。');
      return '<div class="dir-document"><h3>'+esc(file)+'</h3><div class="dir-text">'+manuscript(data.text)+
        '</div>'+(data.truncated?'<div class="dir-cut">仅显示前 5 万字。</div>':'')+'</div>';
    }
    const facts=Array.isArray(data.facts)?data.facts.filter(f=>f?.label&&f.value!=null):[];
    const blocks=Array.isArray(data.sections)?data.sections.filter(s=>s?.text||s?.items?.length):[];
    return '<div class="dir-document"><h3>'+esc(data.title||items[index])+'</h3>'+
      (data.source?'<div class="dir-source">'+icon('file',14)+'<span>'+esc(data.source)+'</span></div>':'')+
      (data.description?'<div class="dir-summary">'+inline(data.description)+'</div>':'')+
      (facts.length?'<dl class="dir-facts">'+facts.map(f=>'<div><dt>'+esc(f.label)+'</dt><dd>'+esc(f.value)+'</dd></div>').join('')+'</dl>':'')+
      blocks.map(s=>(s.title?'<h4>'+esc(s.title)+'</h4>':'')+
        (s.text?'<div class="dir-text">'+manuscript(s.text)+'</div>':'')+
        (s.kind==='skills'&&branch==='plugins'&&!plugin?
          listOf(s.items).map(v=>'<button class="dir-attachment" '+action('attached',v)+'>'+icon('spark',15)+'<span>'+esc(v)+'</span>'+icon('right',15)+'</button>').join(''):
          s.items?.length?'<ul>'+listOf(s.items).map(v=>'<li>'+esc(v)+'</li>').join('')+'</ul>':'')).join('')+
      (!data.description&&!facts.length&&!blocks.length?'<div class="dir-cut">未提供更多说明。</div>':'')+
      (data.truncated?'<div class="dir-cut">内容较长，仅显示部分。</div>':'')+'</div>';
  }

  function filtered(){
    const q=clean(query).trim();
    return items.map((_,i)=>i).filter(i=>!q||clean(items[i]).includes(q));
  }
  function html(localRows,entry,catalogError){
    const root=visible();
    if(root&&!focus&&root.contains(document.activeElement)){
      const old=document.activeElement;
      if(old.id==='dir-search')focus={at:old.selectionStart};
      else if(old.id==='dir-scroll')focus='article';
    }
    if(!canBack())items=listOf(branch==='models'?entry(client).models:listing[branch]||listing.items);
    const title=label(branch),doc=reading(),rows=filtered(),pos=rows.indexOf(index);
    const pager=canBack()&&!plugin?'<div class="dir-pager">'+tool('prev','back','上一项',pos<=0)+
      '<span>'+number(pos+1)+' / '+number(rows.length)+'</span>'+tool('next','arrow','下一项',pos>=rows.length-1)+'</div>':'';
    const intro=plugin?items[index]:branch==='local'?'本机':entry(client).name;
    const search=doc?'查找正文':'搜索'+title;
    return '<div id="directory" data-section="'+branch+'" data-detail="'+canBack()+'">'+nav(entry)+
      '<div class="dir-main"><div class="dir-context"><div class="dir-title"><span>'+esc(intro)+'</span>'+icon('right',13)+'<strong>'+(plugin?'随附技能':title)+'</strong></div>'+
      pager+tool('scan','refresh','重新读取')+'</div>'+
      '<div class="dir-bar"><div class="dir-search">'+icon('search',16)+'<input id="dir-search" maxlength="100" autocomplete="off" spellcheck="false" aria-label="'+search+'" placeholder="'+search+'" value="'+esc(doc?needle:query)+'">'+
      '<button '+action('resetSearch')+' aria-label="清空搜索" hidden>'+icon('x',14)+'</button></div>'+
      '<div class="dir-count" aria-live="polite"></div>'+
      (doc?tool('matchPrev','up','上一个结果',true)+tool('matchNext','down','下一个结果',true):'')+'</div>'+
      (doc?'':'<div class="dir-note">'+esc(sections[branch][2])+'</div>')+
      '<div id="dir-scroll" tabindex="0" aria-label="'+(doc?'详情正文':title+'列表')+'">'+
      (doc?articleHtml():listingHtml(localRows,catalogError))+'<div id="dir-miss" hidden>'+status('没有匹配的条目。')+'</div></div></div></div>';
  }
  function refreshList(root){
    const input=root.querySelector('#dir-search'),q=clean(input.value.trim());
    root.querySelector('[data-do="station:resetSearch"]').hidden=!input.value;
    const count=root.querySelector('.dir-count');
    if(reading())return highlight(root,q);
    const rows=[...root.querySelectorAll('[data-leaf],.dir-local .setting')];
    let hits=0;
    rows.forEach((el,i)=>{
      const source=branch==='local'?el.querySelector('[data-do=switch]')?.textContent:items[i];
      el.hidden=!!q&&!clean(source).includes(q);
      if(!el.hidden)hits++;
    });
    count.textContent=rows.length?(q?hits+' / ':'')+rows.length+' 条':'';
    root.querySelector('#dir-miss').hidden=!rows.length||hits>0;
  }
  function highlight(root,q){
    const body=root.querySelector('.dir-document');
    if(body){
      body.querySelectorAll('mark').forEach(el=>el.replaceWith(el.textContent));
      body.normalize();
      if(q){
        const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);
        const nodes=[];
        let node;
        while((node=walker.nextNode()))nodes.push(node);
        const pattern=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu');
        let hits=0;
        for(const n of nodes){
          const text=n.data,frag=document.createDocumentFragment();
          let start=0;
          for(const m of text.matchAll(pattern)){
            const mark=document.createElement('mark');
            mark.textContent=m[0];frag.append(text.slice(start,m.index),mark);
            start=m.index+m[0].length;
            if(++hits>=500)break;
          }
          if(start){frag.append(text.slice(start));n.replaceWith(frag)}
          if(hits>=500)break;
        }
      }
    }
    showMatch(root,0);
  }
  function showMatch(root,direction){
    const marks=[...root.querySelectorAll('.dir-document mark')],n=marks.length;
    const selected=root.querySelector('mark.current');
    selected?.classList.remove('current');
    const pos=n?(direction?(marks.indexOf(selected)+direction+n)%n:0):0;
    if(n){
      marks[pos].classList.add('current');
      marks[pos].scrollIntoView({block:'nearest'});
    }
    root.querySelector('.dir-count').textContent=!needle?'':n?(pos+1)+' / '+n+(n===500?'+':''):'无匹配';
    root.querySelectorAll('.dir-bar .dir-tool').forEach(b=>b.disabled=n<2);
  }
  function clearQuery(root){
    const input=root.querySelector('#dir-search');
    input.value='';input.dispatchEvent(new Event('input'));input.focus();
  }
  function step(delta){
    const rows=filtered(),i=rows.indexOf(index);
    if(rows[i+delta]!=null)return show(rows[i+delta]);
  }
  function handle(actionName,v){
    const root=visible();
    if(!root)return;
    switch(actionName){
      case 'station:branch':return setBranch(v);
      case 'station:inspect':return setBranch(branch==='local'?'models':branch,v);
      case 'station:leaf':return show(Number(v));
      case 'station:attached':return openAttached(v);
      case 'station:prev':return step(-1);
      case 'station:next':return step(1);
      case 'station:resetSearch':return clearQuery(root);
      case 'station:matchPrev':return showMatch(root,-1);
      case 'station:matchNext':return showMatch(root,1);
    }
  }

  function navigate(event){
    if(event.isComposing||event.defaultPrevented)return;
    const root=visible(),el=event.target,k=event.key;
    const search=root.querySelector('#dir-search'),body=root.querySelector('#dir-scroll');
    if((k==='/'&&el!==search)||((event.ctrlKey||event.metaKey)&&k.toLowerCase()==='f')){
      event.preventDefault();search.select();return;
    }
    if(event.ctrlKey||event.metaKey||event.altKey)return;
    if(k==='Escape'&&el===search&&search.value){
      event.preventDefault();clearQuery(root);return;
    }
    const rows=[...root.querySelectorAll('button[data-leaf]:not([hidden]),.dir-local .setting:not([hidden]) [data-do=switch]')];
    const nav=[...root.querySelectorAll('.dir-nav button')];
    const move=target=>{
      if(!target)return;
      event.preventDefault();
      target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});
    };
    if(el===search){
      if(k==='Enter'&&reading()){event.preventDefault();showMatch(root,event.shiftKey?-1:1)}
      else if(k==='ArrowDown'||k==='Enter')move(rows[0]||body);
      return;
    }
    if(k==='ArrowLeft'&&canBack()){event.preventDefault();back();return}
    if(k==='ArrowRight'&&nav.includes(el))return move(search);
    if(k==='ArrowLeft'&&(rows.includes(el)||el===body))return move(root.querySelector('.dir-nav [aria-pressed=true]'));
    if(!rows.includes(el)&&!nav.includes(el))return;
    const group=rows.includes(el)?rows:nav;
    const pos=group.indexOf(el);
    if(k==='Home')move(group[0]);
    if(k==='End')move(group.at(-1));
    if(k==='ArrowUp')move(group[pos-1]||search);
    if(k==='ArrowDown')move(group[pos+1]);
    if(k==='ArrowRight'&&rows.includes(el)){event.preventDefault();el.click()}
  }
  function after(){
    const root=visible();if(!root)return;
    const nav=root.querySelector('.dir-nav'),body=root.querySelector('#dir-scroll');
    const search=root.querySelector('#dir-search'),key=reading()?'article':'list';
    refreshList(root);
    nav.scrollTop=scroller.navigation;
    body.scrollTop=scroller[key];
    nav.onscroll=()=>{if(root.isConnected)scroller.navigation=nav.scrollTop};
    body.onscroll=()=>{if(root.isConnected)scroller[key]=body.scrollTop};
    search.oninput=()=>{
      if(reading())needle=search.value;
      else query=search.value;
      body.scrollTop=0;refreshList(root);
    };
    if(focus==='article')body.focus({preventScroll:true});
    else if(typeof focus?.at==='number'){
      search.focus({preventScroll:true});search.setSelectionRange(focus.at,focus.at);
    }else if(focus?.startsWith('row:')){
      const row=body.querySelector('[data-leaf][data-arg="'+focus.slice(4)+'"]');
      row?.focus({preventScroll:true});row?.scrollIntoView({block:'nearest'});
    }
    focus=null;
  }
  // Successive Escape presses may produce non-cancelable native dialog
  // cancel events. Handle navigation before that default action occurs.
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||!visible()||!canBack())return;
    event.preventDefault();
    if(!event.repeat)back();
  });
  function close(){
    invalidate();
    client=branch=index=listing=detail=plugin=focus=null;
    query=needle='';items=[];
  }
  return {open,html,handle,canBack,back,after,reload,close,navigate};
})();
