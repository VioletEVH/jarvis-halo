// Start JarvisHalo first. Only static assets use the loopback server; API requests use fixtures.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const port=Number(process.env.JARVIS_TEST_PORT || 18471);
assert(Number.isInteger(port)&&port>0&&port<=65535);
const origin='http://127.0.0.1:'+port;
const sample={title:'当个人助手记得你跨越季节的观察和意图',date:'2026-12-20',source:'Horizon · 个人助手研究',category:'智能助手',url:'https://example.org/article?q=1&b=2',summary:'每条记录都可以回到原文中查看。'};
const batch=[
  {...sample,id:'one',body:['只读这一句。']},
  {...sample,id:'two',title:'AI / 研究 <工作台>：用 * 原文 | 解读日程变化',body:['【测试用标题】'.repeat(8), ...Array.from({length:40},(_,i)=>i+' · 这一段用于检验来源、翻页与长文排版。'.repeat(6)), '文末 <img> [插图](a)']}
];
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
  const problems=[];
  try{
    const ctx=await browser.newContext({locale:'zh-CN',serviceWorkers:'block',reducedMotion:'reduce',viewport:{width:1440,height:850}});
    await ctx.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url());
      if(url.origin===origin){
        if(req.method()==='GET'&&url.pathname.startsWith('/star05/'))return route.continue();
        switch(url.pathname){
          case '/api/status':return route.fulfill({json:{apps:[],cpu:20,memory:34}});
          case '/api/agents':return route.fulfill({json:{items:[{id:'codex',name:'Codex',available:true,native:true,models:['test']}]}});
          case '/api/profile':return route.fulfill({json:{exists:false,profile:{}}});
          case '/api/news':return route.fulfill({json:batch});
        }
      }
      problems.push('Unexpected request: '+url.pathname);
      return route.abort();
    });
    await ctx.addInitScript(entries=>{
      if(!localStorage.getItem('jarvis-news'))localStorage.setItem('jarvis-news',JSON.stringify(entries));
    },batch);
    const p=await ctx.newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>problems.push(e.message));
    const el=s=>p.locator(s),click=s=>el(s).first().click(),act=s=>click('[data-do="'+s+'"]');
    await p.goto(origin+'/star05/index.html');

    const desk=action=>act('desk:'+action);
    const box=selector=>el(selector).boundingBox();
    const view=(width,height)=>p.setViewportSize({width,height});
    const fit=async selector=>assert.deepEqual(await el(selector).evaluateAll(nodes=>
      nodes.filter(n=>n.clientWidth+2<n.scrollWidth).map(n=>n.id||n.className)),[]);
    const moveToEnd=async selector=>{
      const result=await el(selector).evaluate(n=>{n.scrollTop=n.scrollHeight;return n.scrollTop});
      assert(result>50,selector+' must scroll');
    };
    const story='.story-copy';
    const next=()=>click('.pane-pager [aria-label="下一篇"]');
    const prev=()=>click('.pane-pager [aria-label="上一篇"]');
    const save=()=>click('#inside .brief-save');
    let downloads=0;
    p.on('download',()=>downloads++);
    const short=(await box('.brief-reader')).height;
    await act('brief:next');
    assert.equal((await box('.brief-reader')).height,short);
    await moveToEnd('.brief-copy');
    await click('.brief-reader .story');
    for(const [w,h] of [[1440,850],[320,540],[680,360]]){
      await view(w,h);
      await el(story).waitFor();
      const panel=await box('#panel'), foot=await box('.actions');
      await moveToEnd(story);
      assert.deepEqual(await box('.actions'),foot);
      await fit('#panel,#inside,.story-copy,.pane-folio,.actions');
      await prev();
      assert.equal(await el(story).evaluate(n=>n.scrollTop),0);
      assert.deepEqual(await box('#panel'),panel);
      assert.deepEqual(await box('.actions'),foot);
      await next();
      assert.equal(await el(story).evaluate(n=>n.scrollTop),0);
    }
    await view(1440,850);
    await p.evaluate(()=>{
      window.showSaveFilePicker=async opts=>{
        window._opts=opts;
        return {name:'样例.md',createWritable:async()=>({
          write:async text=>{window._md=text},close:async()=>{window._closed=true}
        })};
      };
    });
    await save();
    const file=await p.evaluate(()=>[window._opts.suggestedName,window._md,window._closed]);
    assert.equal(file[2],true);
    assert.match(file[0],/^2026-12-20 .+\.md$/);
    assert.doesNotMatch(file[0],/[<>:"/\\|?*]/);
    assert.match(file[1],/Horizon · 个人助手研究/);
    assert(file[1].includes(sample.url)&&file[1].includes('文末 \\<img\\>'));
    await p.evaluate(()=>window.showSaveFilePicker=async()=>{throw new DOMException('cancel','AbortError')});
    await save();
    await p.evaluate(()=>window.showSaveFilePicker=async()=>({createWritable:async()=>{throw new Error('disk full')}}));
    await save();
    await el('#note').filter({hasText:'文件未保存'}).waitFor();
    assert.equal(downloads,0);
    await act('close');
    await p.evaluate(()=>window.showSaveFilePicker=undefined);
    const [download]=await Promise.all([p.waitForEvent('download'),click('#group-news .brief-save')]);
    assert.equal(download.suggestedFilename(),file[0]);
    assert.equal(await require('node:fs/promises').readFile(await download.path(),'utf8'),file[1]);
    assert.equal(downloads,1);

    const memory=()=>click('#modules [data-do=memory]');
    const note=el('#desk-note'), edit=el('#desk-edit');
    const full=()=>p.evaluate(()=>Desk.getMemory());
    const msg='这一段保留换行，含有 <b id="fixture">普通文本</b>。\n'+'A'.repeat(22000)+'\n完整结尾';
    await memory();
    await note.fill(msg);
    await note.press('Control+Enter');
    assert.equal(await full(),'');
    assert((await el('.desk-copy').textContent()).length<100);
    await desk('fold-note');
    assert.equal(await el('.desk-copy').textContent(),msg);
    assert.equal(await el('#fixture').count(),0);
    await moveToEnd('.desk-copy');
    await desk('fold-note');
    await click('[data-desk-share]');
    assert.equal(await full(),msg);
    await note.fill('未提交的新建草稿');
    await desk('edit-note');
    assert.equal(await edit.inputValue(),msg);
    await edit.fill('这次修改会取消');
    await desk('cancel-edit');
    assert.equal(await full(),msg);
    assert.equal(await note.inputValue(),'未提交的新建草稿');
    await desk('edit-note');
    await edit.fill(msg+'，新增内容');
    await edit.press('Control+Enter');
    assert.equal(await note.inputValue(),'未提交的新建草稿');
    assert.equal(await full(),msg+'，新增内容');
    await note.fill('项'.repeat(30001));
    await desk('add-note');
    assert.equal(await el('.desk-note').count(),1);
    assert.equal((await note.inputValue()).length,30001);
    await p.reload();
    await memory();
    assert.equal(await full(),msg+'，新增内容');
    await view(320,540);
    await desk('fold-note');
    await fit('#panel,#inside,.desk-note,.desk-copy,.desk-note .row');
    await desk('edit-note');
    await fit('#panel,#inside,.desk-note,.desk-note .row');
    await desk('cancel-edit');
    await act('shelf:remove');
    await act('shelf:confirm');
    assert.equal(await full(),'');
    assert.equal(await el('.desk-note').count(),0);
    console.log('Reading, Markdown export and local memory checks passed.');
    assert.deepEqual(problems,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
