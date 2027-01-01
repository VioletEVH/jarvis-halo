// Start JarvisHalo first; override the local port with JARVIS_TEST_PORT.
// Only static UI assets reach the server. All API fixtures are synthetic.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const port = Number(process.env.JARVIS_TEST_PORT || 18471);
assert(Number.isInteger(port) && port > 0 && port <= 65535, 'Invalid JARVIS_TEST_PORT');
const origin = 'http://127.0.0.1:' + port;
const agents = ['codex','claude','dsh'].map((id,i) => ({
  id, name:['Codex','Claude Code','DSH'][i], available:true, native:true, models:[id+'-demo']
}));
const skills = ['design','frontend-design', ...Array.from({length:50},(_,i)=>'sample-'+i), 'long-'+'x'.repeat(130)];
const branches = {
  skills:{skills}, plugins:{plugins:['reader','delayed']}, sessions:{items:['标题 A','标题 B']},
  prompt:{file:'AGENTS.md',text:'# 约定\n关键字在这里，另一个关键字在这里。',truncated:true}
};
const detail = key => ({
  title:key, source:key+'/README.md', facts:[{label:'版本',value:'1.2'}],
  sections:[...(key==='reader'?[{kind:'skills',title:'随附技能',items:['read-demo']}]:[]),
    {title:'说明',text:'<em id="fixture">只显示文本</em>\n\n'+'示例段落。'.repeat(600)+'文末标记'}]
});

(async()=>{
  const browser = await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
  const errors=[], requests=[];
  let retry=false, unblock;
  const gate = new Promise(resolve=>{unblock=resolve});
  try {
    const ctx = await browser.newContext({locale:'zh-CN',serviceWorkers:'block',reducedMotion:'reduce',
      viewport:{width:1440,height:850}});
    await ctx.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url());
      if(url.origin===origin){
        if(req.method()==='GET' && url.pathname.startsWith('/star05/'))return route.continue();
        switch(url.pathname){
          case '/api/status':return route.fulfill({json:{apps:[],cpu:20,memory:34}});
          case '/api/agents':return route.fulfill({json:{items:agents}});
          case '/api/profile':return route.fulfill({json:{exists:false,profile:{}}});
          case '/api/environment':return route.fulfill({json:branches[req.postDataJSON().section]});
          case '/api/environment/detail':{
            const body=req.postDataJSON();
            requests.push(body);
            if(body.key==='reader'&&!retry){retry=true;return route.fulfill({status:404,body:'unknown'})}
            if(body.key==='delayed')await gate;
            return route.fulfill({json:detail(body.key)});
          }
        }
      }
      errors.push('Unexpected request: '+url.pathname);
      return route.abort();
    });
    await ctx.addInitScript(()=>{
      const turns=[{id:'turn-1',q:'模拟标题',text:'模拟回答',status:'done',kind:'model',at:Date.now(),events:[]}];
      localStorage.setItem('jarvis-sessions',JSON.stringify([{id:'local-1',turns}]));
    });
    const p=await ctx.newPage();
    p.setDefaultTimeout(6000);
    p.on('pageerror',e=>errors.push(e.message));
    const loc=s=>p.locator(s), see=s=>loc(s).first().waitFor({state:'visible'});
    const act=(name,v)=>loc('[data-do="station:'+name+'"]'+(v==null?'':'[data-arg="'+v+'"]')).first().click();
    const key=k=>p.keyboard.press(k), search=loc('#dir-search');
    const branch=async name=>{await act('branch',name);await see(name==='prompt'?'.dir-document':'[data-leaf]')};
    const fit=async()=>{
      const overflow=await loc('#panel,#directory,.dir-main,.dir-bar,#dir-scroll,.dir-document').evaluateAll(
        els=>els.filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className));
      assert.deepEqual(overflow,[]);
    };

    await p.goto(origin+'/star05/index.html');
    await loc('#modules [data-do=tree]').click();
    await see('.dir-local [data-do=switch]');
    await key('/');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'dir-search');
    assert.equal(await loc('.dir-local [data-do=clear]').count(),1);
    await branch('skills');
    await search.fill('design');
    assert.equal(await loc('[data-leaf]:visible').count(),2);
    await key('ArrowDown');await key('ArrowDown');await key('Enter');await see('.dir-document');
    assert.deepEqual(requests.at(-1),{agent:'codex',section:'skills',key:'frontend-design'});
    assert.equal(await loc('#fixture').count(),0);
    await search.fill('文末标记');await see('mark.current');
    assert(await loc('#dir-scroll').evaluate(el=>el.scrollTop>0));
    await key('Escape');assert.equal(await search.inputValue(),'');
    await key('Escape');await see('[data-leaf]:visible');
    assert.equal(await search.inputValue(),'design');
    assert.equal(await p.evaluate(()=>document.activeElement.dataset.arg),'1');
    await search.fill('');await act('leaf',44);await see('.dir-document');
    await act('next');await see('.dir-document');
    assert.equal(await loc('.dir-document h3').textContent(),skills[45]);
    await key('ArrowLeft');await see('[data-leaf]');
    assert(await loc('#dir-scroll').evaluate(el=>el.scrollTop>0));

    await branch('prompt');await search.fill('关键字');
    assert.equal(await loc('mark').count(),2);
    await key('Enter');assert.match(await loc('.dir-count').textContent(),/2 \/ 2/);
    await branch('models');await act('inspect','claude');await act('leaf',0);await see('.dir-document');
    assert.deepEqual(requests.at(-1),{agent:'claude',section:'models',key:'claude-demo'});

    await branch('plugins');await act('leaf',0);await see('.dir-status button');
    assert.match(await loc('.dir-status:visible').textContent(),/不支持/);
    await loc('.dir-status button').click();await see('.dir-document');
    await act('attached','read-demo');await see('.dir-document');
    assert.deepEqual(requests.at(-1),{agent:'claude',section:'pluginSkill',key:'reader/read-demo'});
    await key('Escape');await see('.dir-attachment');
    assert.equal(await loc('.dir-document h3').textContent(),'reader');
    await loc('.dialoghead [data-do=back]').click();
    // Keep a request in flight until another branch explicitly cancels it.
    const pending=p.waitForRequest(r=>r.url().endsWith('/detail')&&r.postDataJSON().key==='delayed');
    await act('leaf',1);
    const request=await pending;
    const interrupted=p.waitForEvent('requestfailed',r=>r===request);
    await branch('sessions');unblock();await interrupted;
    assert.equal(await loc('[data-leaf]').count(),2);
    assert.equal(await loc('button[data-leaf],.dir-document').count(),0);

    await p.setViewportSize({width:320,height:690});
    await branch('skills');await fit();
    await act('leaf',skills.length-1);await see('.dir-document');await fit();
    await key('Escape');await see('[data-leaf]');
    assert.deepEqual(errors,[]);
    console.log('PASS: TREE navigation, search, client switch, retry, cancellation, title-only sessions, narrow layout');
  } finally {
    unblock();
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
