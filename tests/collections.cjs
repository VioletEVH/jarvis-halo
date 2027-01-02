// Static UI only: no personal data, speech service, files or external feeds.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const port=Number(process.env.JARVIS_TEST_PORT||18471);
assert(Number.isInteger(port)&&port>0&&port<=65535);
const origin='http://127.0.0.1:'+port;
const news=Array.from({length:9},(_,i)=>({
  id:'item'+i,title:'测试简报 '+i,date:'2027-01-01',source:'测试日报',category:'AI',
  url:'https://example.org/'+i,summary:'摘要 '+i,body:['完整正文 '+i],reading:['读记尾标'+i]
}));
const memories=Array.from({length:7},(_,i)=>({
  id:'item'+i,text:'记忆正文。'.repeat(28)+'\n记忆尾标'+i,share:i%2===0
}));
const ids=items=>items.map(item=>item.id);
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  try{
    const p=await browser.newPage({locale:'zh-CN',serviceWorkers:'block',reducedMotion:'reduce'});
    p.setDefaultTimeout(6000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('download',()=>errors.push('Unexpected download outside the simulated file picker'));
    await p.route('**/*',r=>{
      const url=new URL(r.request().url()),path=url.pathname;
      if(url.origin===origin){
        if(path==='/star05/brief.json')return r.fulfill({json:news});
        if(path==='/api/news')return r.fulfill({json:[{...news[0],id:'brief-renumbered'},...news.slice(1)]});
        if(path.startsWith('/star05/')&&r.request().method()==='GET')return r.continue();
        if(path==='/api/status')return r.fulfill({json:{apps:[]}});
        if(path==='/api/profile')return r.fulfill({json:{exists:false,profile:{}}});
        if(path==='/api/agents')return r.fulfill({json:{items:[{id:'codex',name:'Codex',models:[],available:true}]}});
      }
      errors.push('Unexpected request: '+path);return r.abort();
    });
    await p.addInitScript(({news,memories})=>{
      if(!sessionStorage.getItem('seeded')){
        localStorage.setItem('jarvis-news',JSON.stringify(news));
        localStorage.setItem('jarvis-desk-v1',JSON.stringify({memories}));
        sessionStorage.setItem('seeded','1');
      }
      window.files=[];
      window.showSaveFilePicker=async({suggestedName:name})=>{
        let data='';
        return {name,createWritable:async()=>({
          write:async value=>{data+=typeof value==='string'?value:await value.text()},
          close:async()=>files.push({name,data})
        })};
      };
    },{news,memories});
    await p.goto(origin+'/star05/index.html');
    const button=(action,id)=>p.locator('#inside [data-do="shelf:'+action+'"]'+(id?'[data-arg="'+id+'"]':''));
    const click=(action,id)=>button(action,id).click();
    const visible=()=>button('remove').evaluateAll(nodes=>nodes.map(b=>b.dataset.arg));
    const shared=()=>p.evaluate(()=>Desk.getMemory());
    const stored=kind=>p.evaluate(kind=>kind==='news'?JSON.parse(localStorage.getItem('jarvis-news')):
      JSON.parse(localStorage.getItem('jarvis-desk-v1')).memories,kind);
    const download=async(kind,expected,id)=>{
      await click('download',id);
      await p.waitForFunction(()=>files.length);
      const files=await p.evaluate(()=>window.files.splice(0));
      assert.equal(files.length,1);
      assert.match(files[0].name,/\.md$/i);
      const prefix=kind==='news'?'读记':'记忆';
      const markers=files[0].data.match(/(读记|记忆)尾标\d+/g)||[];
      assert.deepEqual(markers.sort(),expected.map(i=>prefix+'尾标'+i).sort());
      if(kind==='news')for(const i of expected)assert(files[0].data.includes('完整正文 '+i));
    };
    for(const [kind,items,size] of [['news',news,7],['memory',memories,5]]){
      const open=()=>p.locator(kind==='news'?'#group-news .more':'#modules [data-do=memory]').click();
      await open();
      assert.deepEqual(await visible(),ids(items.slice(0,size)));
      await download(kind,[1],'item1');
      await click('remove','item1');await click('cancel');
      assert.deepEqual(await stored(kind),items);
      await click('multi');await click('pick','item0');await click('next');
      await click('page');await click('prev');
      assert.equal(await button('pick','item0').getAttribute('aria-pressed'),'true');
      await click('next');
      await download(kind,[0,size,size+1]);
      await click('remove');await click('cancel');
      assert.deepEqual(await stored(kind),items);
      await click('remove');await click('confirm');
      const remaining=items.slice(1,size);
      assert.deepEqual(await visible(),ids(remaining),'Deleting the last page must return to a populated page');
      if(kind==='memory')assert.equal(await shared(),remaining.filter(m=>m.share).map(m=>m.text).join('\n'));
      await click('remove','item1');await click('confirm');
      const kept=remaining.slice(1);
      assert.deepEqual(await stored(kind),kept);
      await p.reload();await open();
      assert.deepEqual(await visible(),ids(kept));
      if(kind==='news'){
        const refreshed=p.waitForResponse(origin+'/api/news');
        await p.click('#inside [data-do=refresh]');await refreshed;
        await p.waitForFunction(()=>!fetching);
        assert.deepEqual(await visible(),ids(kept),'Refresh must exclude deleted IDs');
      }else{
        assert.equal(await shared(),kept.filter(m=>m.share).map(m=>m.text).join('\n'));
        await p.fill('#desk-note','尚未保存的草稿');
      }
      await click('multi');await click('page');await click('remove');
      await p.keyboard.press('Escape');
      assert.deepEqual(await stored(kind),kept);
      await click('remove');await click('confirm');
      assert.deepEqual(await stored(kind),[]);
      if(kind==='memory'){
        assert.equal(await shared(),'');
        assert.equal(await p.inputValue('#desk-note'),'尚未保存的草稿');
      }else{
        const loaded=p.waitForResponse(origin+'/star05/brief.json');
        await p.reload();await loaded;
        await p.click('#group-news h2 button');
        assert.deepEqual(await visible(),[],'An empty list must not repopulate from the starter feed');
        await p.click('#inside [data-do=refresh]');
        await p.waitForFunction(()=>!fetching);
        assert.deepEqual(await visible(),[],'A deleted starter article must stay deleted under its live ID');
      }
      await p.click('#panel [data-do=close]');
    }
    // Local calendar, a missing day, and multiple pages on one date.
    await p.clock.install({time:new Date(2027,0,5,12)});
    const dated=[...news,...['2027-01-03','2027-01-04','2027-01-05','2027-01-05'].map((date,i)=>
      ({...news[0],date,id:'date'+i,url:'https://example.org/date'+i}))];
    await p.evaluate(rows=>{
      localStorage.removeItem('jarvis-news-deleted');
      localStorage.setItem('jarvis-news',JSON.stringify(rows));
    },dated);
    await p.reload();
    const openNews=()=>p.click('#group-news .more');
    await openNews();
    assert.deepEqual(await visible(),['date2','date3']);
    await p.click('.bulletin .story[data-arg=date2]');
    assert.match(await p.innerText('.pane-pager'),/01 \/ 02/);
    await p.click('[data-do=back]');
    const removeDates=()=>p.click('[data-do="shelf:dates"]');
    await removeDates();await click('cancel');
    assert.equal((await stored('news')).length,13);
    await removeDates();await click('confirm');
    assert.deepEqual(await visible(),['date1']);
    await p.selectOption('#brief-date','all');
    assert.equal((await visible()).length,7);
    await p.selectOption('#brief-date','range');
    await p.fill('#brief-to','2027-01-01');
    assert.equal(await p.locator('[data-do="shelf:dates"]').count(),0);
    await p.fill('#brief-from','2027-01-01');
    await p.fill('#brief-to','2027-01-03');
    await removeDates();
    const prompt=await p.innerText('.shelf-bar.asking');
    for(const part of ['2027-01-01','2027-01-03','10'])assert(prompt.includes(part));
    await click('confirm');
    assert.deepEqual(ids(await stored('news')),['date1']);
    await p.reload();await openNews();
    assert.deepEqual(await visible(),['date1']);
    await p.setViewportSize({width:360,height:680});
    await p.selectOption('#brief-date','range');
    assert(await p.locator('#inside').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.deepEqual(errors,[]);
    console.log('PASS: collections, cross-page selection, Markdown, cancel, delete, page fallback, refresh and shared notes');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
