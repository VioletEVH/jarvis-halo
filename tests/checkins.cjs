const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const base='http://127.0.0.1:'+(process.env.JARVIS_TEST_PORT||18471);
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:855},reducedMotion:'reduce'}),errors=[],calls=[];
  const agents=[{id:'codex',name:'Codex',available:true,models:['alpha','beta'],default:'alpha'},
    {id:'claude',name:'Claude Code',available:true,models:['opus','sonnet'],default:'sonnet'}];
  p.setDefaultTimeout(8000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url()),path=u.pathname;
    if(u.origin!==base)return r.abort();
    if(path.startsWith('/star05/'))return r.continue();
    if(path==='/api/ask'){
      calls.push(req.postDataJSON());
      return r.fulfill({body:'{"delta":"收到。"}\n{"done":true}\n'});
    }
    const data={'/api/agents':{items:agents},'/api/profile':{exists:false},'/api/status':{apps:[]},'/api/news':[]};
    return r.fulfill({json:data[path]||{}});
  });
  await p.clock.install({time:new Date(2027,0,7,11,0)});
  await p.goto(base+'/star05/index.html');
  await p.waitForFunction(()=>Station.online());
  const click=sel=>p.locator(sel).first().click(),act=name=>click('[data-do="'+name+'"]:visible');
  const close=()=>p.keyboard.press('Escape');
  const send=async q=>{await p.fill('#input',q);await click('#send');await p.waitForFunction(q=>latest()?.q===q&&latest().status==='done',q)};
  await act('initiative');
  const enabled=p.locator('[data-pref=boardPulse]');
  assert(!await enabled.isChecked());
  await enabled.check();
  assert.equal(await p.inputValue('#board-minutes'),'5');
  await close();
  const greeting=()=>p.innerText('#greet'),first=await greeting();
  await p.clock.fastForward(298000);assert.equal(await greeting(),first);
  await p.clock.fastForward(3000);
  const next=await greeting();assert.notEqual(next,first);
  assert.equal(await p.evaluate(()=>session().length),0);
  await p.fill('#input','别打断我');
  await p.clock.fastForward(300000);assert.equal(await greeting(),next);
  await p.fill('#input','');await act('initiative');
  await p.fill('#board-minutes','7');await p.locator('#board-minutes').blur();
  await close();await p.reload();await p.waitForFunction(()=>Station.online());
  await p.evaluate(()=>{prefs.sound=true;window.read=[];Voice.speak=t=>{window.read.push(t);return false}});
  await p.clock.fastForward(410000);
  assert.deepEqual(await p.evaluate(()=>window.read),[]);
  await p.clock.fastForward(12000);
  assert.deepEqual(await p.evaluate(()=>window.read),[await greeting()]);
  await p.evaluate(()=>{prefs.sound=false});
  await act('initiative');await enabled.uncheck();await act('board:pulse');
  const manual=await greeting();await p.clock.fastForward(430000);
  assert.equal(await greeting(),manual);assert.equal(calls.length,0);
  await send('第一次提问');
  await click('#engine');await click('#fleet [data-arg=Selena]');
  await act('engine');await click('[data-do="station:agent"][data-arg=claude]');
  await p.selectOption('#agent-model','opus');await close();
  await send('第二次提问');await send('现在几点');
  assert.equal(calls.length,2);
  await act('new');await click('#engine');await click('#fleet [data-arg=Jarvis]');
  await act('engine');await click('[data-do="station:agent"][data-arg=codex]');
  await p.selectOption('#agent-model','beta');await close();await send('另一段对话');
  await act('tree');
  const row=p.locator('.dir-local [data-do=switch]').filter({hasText:'第一次提问'});
  assert.match(await row.innerText(),/Selena[\s\S]*CLAUDE \/ opus/);
  await row.click();await close();
  const route=()=>p.evaluate(()=>[Stage.name(),Station.id(),Station.display()]);
  assert.deepEqual(await route(),['Selena','claude','opus']);
  await send('回到上次使用的模型');
  assert.deepEqual([calls.at(-1).assistant,calls.at(-1).agent,calls.at(-1).model],['Selena','claude','opus']);
  await act('report');await p.locator('.turn summary').last().click();
  await p.locator('[data-do=useTurn]').last().click();
  assert.deepEqual(await route(),['Jarvis','codex','alpha']);
  assert.deepEqual(errors,[]);
  console.log('PASS: board timer, skipped draft, saved custom interval, speech, session route, next request and per-turn restore');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
