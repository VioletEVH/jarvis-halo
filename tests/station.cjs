// Never forward a model, profile, client, native history, or device request.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const port=Number(process.env.JARVIS_TEST_PORT||18471);
assert(Number.isInteger(port)&&port>0&&port<=65535,'Invalid JARVIS_TEST_PORT');
const origin='http://127.0.0.1:'+port,url=origin+'/star05/index.html';
const ids=['codex','claude','dsh'],agents=[
  ['Codex',['test-gpt-a','test-gpt-b']], ['Claude Code',['sonnet','opus']], ['DSH',['deepseek-flash','deepseek-v4-pro']]
].map(([name,models],i)=>({name,models,id:ids[i],default:models[0],available:true,native:true,note:'合成目录'}));
const result={checks:[],issues:[],requests:[],errors:[],agents:0,profiles:[],cancels:[],blocked:[]};
const asks=[],links=new Map();
const doc={revision:'r1',notes:'模拟人设补充。'.repeat(420),exists:true,profile:{name:'模拟小北',honorific:'ms',age:'25',hobbies:'试验镜头',experience:'虚构经历'}};
const oldTurn='4e277150-a001-4609-b033-c7d7fdc48f61',sid='df907edb-6c4d-40f4-bff2-b479d491f96c';
const parse=p=>JSON.parse(p.slice(p.indexOf('\n')+1));
function mockAsk(b){
  const full=parse(b.prompt),short=parse(b.followup),q=full.question;
  const attempts=asks.filter(x=>x.full.question===q).length;
  const key=[b.agent,b.model,b.session].join('/'),parent=links.get(key);
  const native=!!b.session;
  const resumed=!!(parent&&native&&b.parent&&b.parent===parent.id&&!b.renew);
  const thread=native?(resumed?parent.thread:'fixture-'+(asks.length+1)):'';
  const header={resumed,native};
  const packets=[header,{stage:'模拟处理中'}];
  if(native)packets.push({thread});
  const meta={...b,full,short,thread,resumed};
  asks.push(meta);
  result.requests.push([q.slice(0,14),b.agent,b.model,native,resumed,b.renew,full.history.length]);
  if(q==='并发拒绝'&&!attempts)return {status:409,json:{error:'已有请求正在处理，请稍后重试。',retry:true}};
  if(q==='断开响应'&&!attempts)return {status:200,contentType:'application/x-ndjson',body:JSON.stringify(header)+'\n'};
  const reject=(q==='故障恢复'&&!attempts)||q==='一直故障'||q==='部分错误';
  const gate=q==='手动停止';
  if(gate||q==='部分错误')packets.push({delta:'一半文字'});
  if(reject)packets.push({error:'模拟上游故障',retry:true});
  else if(!gate){
    packets.push({delta:'回答：'},{delta:q.slice(0,22)},{usage:{input:q==='接近上限'?850:88,output:26,window:1000}});
    if(native)links.set(key,{thread,id:b.id});
  }
  if(!gate)packets.push({done:true});
  return {status:200,contentType:'application/x-ndjson',headers:{'X-Star-Mock':'1'},body:JSON.stringify({gate,packets})};
}
let step='boot';
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--disable-background-networking']});
  try{
    const ctx=await browser.newContext({locale:'zh-CN',permissions:[],serviceWorkers:'block',reducedMotion:'reduce',viewport:{width:1500,height:850}});
    await ctx.route('**/*',async route=>{
      const r=route.request(),u=new URL(r.url());
      if(u.origin===origin&&r.method()==='GET'&&u.pathname.startsWith('/star05/'))return route.continue();
      if(u.origin===origin&&r.method()==='GET'&&u.pathname==='/api/status')return route.fulfill({json:{apps:[],cpu:20,memory:30,codex:true}});
      if(u.origin===origin&&r.method()==='POST'){
        const b=r.postDataJSON();
        if(u.pathname==='/api/ask')return route.fulfill(mockAsk(b));
        if(u.pathname==='/api/cancel'){result.cancels.push(b.id);return route.fulfill({json:{ok:true}})}
        if(u.pathname==='/api/agents'){result.agents++;return route.fulfill({json:{items:agents}})}
        if(u.pathname==='/api/profile'){
          result.profiles.push(b.action);
          if(b.action==='save'){
            if(b.revision!==doc.revision)return route.fulfill({json:{error:'校验失败'}});
            doc.profile=b.profile;doc.revision+='s';
          }
          return route.fulfill({json:doc});
        }
        if(u.pathname==='/api/environment')return route.fulfill({json:{items:['模拟分支 '+b.agent]}});
      }
      result.blocked.push(r.method()+' '+u.pathname);
      return route.abort();
    });
    if(ctx.routeWebSocket)await ctx.routeWebSocket('**/*',ws=>ws.close());
    await ctx.addInitScript(({sid,oldTurn})=>{
      if(!localStorage.getItem('jarvis-sessions')){
        const item={q:'星环的珠光弧面配色怎么搭？',text:'参考旧文：转折点留一束偏冷的薄荷色。',id:oldTurn,agent:'codex',model:'test-gpt-a',at:Date.now()-3000,end:Date.now(),events:[],status:'done',kind:'model'};
        localStorage.setItem('jarvis-sessions',JSON.stringify([{id:sid,turns:[]},{id:'7fe36f46-7006-408f-9085-027c0e3923b9',turns:[item,{...item,id:'redacted',q:'星环的珠光弧面配色：机密',text:'敏感不召回'}]}]));
        localStorage.setItem('jarvis-desk-v1',JSON.stringify({memories:[{id:'m1',share:false,text:'禁止带入'}, {id:'m2',share:true,text:'只有已选记忆'}]}));
      }
      const original=window.fetch.bind(window);
      window.fetch=async(...args)=>{
        const res=await original(...args);
        if(!res.headers.has('X-Star-Mock'))return res;
        const {packets,gate}=await res.json();
        const stream=new ReadableStream({start(controller){
          const bytes=new TextEncoder().encode(packets.map(o=>JSON.stringify(o)+'\n').join(''));
          const split=bytes.findIndex(n=>n>191)+1;
          controller.enqueue(bytes.slice(0,split));controller.enqueue(bytes.slice(split));
          if(gate)args[1].signal.addEventListener('abort',()=>controller.error(new DOMException('stop','AbortError')));
          else controller.close();
        }});
        return new Response(stream,{headers:{'Content-Type':'application/x-ndjson'}});
      };
      window.SpeechRecognition=window.webkitSpeechRecognition=undefined;
      if(window.speechSynthesis)window.speechSynthesis.speak=()=>{};
    },{sid,oldTurn});

    const p=await ctx.newPage();p.setDefaultTimeout(5500);
    p.on('pageerror',e=>result.errors.push({step,error:e.stack}));
    const l=s=>p.locator(s).first(),click=s=>l(s).click(),close=()=>click('[data-do="close"]');
    const show=s=>l(s).waitFor({state:'visible'});
    const engine=async()=>{await click('#modules [data-do=engine]');await show('#agent-model')};
    const choose=k=>click('#inside [data-do="station:agent"][data-arg="'+k+'"]');
    const model=k=>l('#agent-model').selectOption(k);
    const pref=k=>l('[data-pref="'+k+'"]');
    const lastTurn=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('jarvis-sessions'))[0].turns.at(-1));
    const start=async q=>{await l('#input').fill(q);await click('#send')};
    const complete=async q=>{
      await p.waitForFunction(q=>{
        const last=JSON.parse(localStorage.getItem('jarvis-sessions'))[0]?.turns.at(-1);
        return last&&last.q===q&&last.status!=='running';
      },q);
      return lastTurn();
    };
    const ask=async q=>{await start(q);return complete(q)};
    const check=async(name,fn)=>{step=name;try{await fn();result.checks.push(name)}catch(e){result.issues.push([step,e.message]);console.error(step,e.message);if(await l('#panel').isVisible())await close()}};
    const profile=async on=>{
      await click('#board .hello');await show('#profile-form');
      assert.equal(await l('[name=name]').inputValue(),'模拟小北');
      await l('#profile-share').setChecked(on);
      await click('#profile-form [type=submit]');
      await l('#panel').waitFor({state:'hidden'});
    };
    const report=async()=>{await click('#log h2 [data-do=report]');await show('.turn');return l('.turn').innerText()};
    const ask1='继续讨论星环的珠光弧面配色';
    await p.goto(url);await show('#modules [data-do=engine]');
    await check('三客户端及模型偏好',async()=>{
      await engine();
      assert.equal(await pref('recall').isChecked(),false);
      assert.equal(await pref('native').isChecked(),true);
      assert.equal(await pref('autoretry').isChecked(),false);
      for(const [idx,chosen] of ['test-gpt-b','opus','deepseek-v4-pro'].entries()){
        await choose(ids[idx]);await model(chosen);
        assert.equal(await l('#agent-model').inputValue(),chosen);
      }
      await choose('codex');assert.equal(await l('#agent-model').inputValue(),'test-gpt-b');
      await close();
    });
    await check('默认不召回或发送人设，选择性记忆和新原生会话',async()=>{
      const turn=await ask(ask1),a=asks.at(-1);
      assert.equal(turn.status,'done');assert.equal(a.agent,'codex');assert.equal(a.model,'test-gpt-b');
      assert.equal(a.session,sid);assert.equal(a.parent,'');assert.equal(a.renew,false);
      assert.equal(a.full.userProfile,undefined);assert.equal(a.full.recalled,undefined);assert.equal(a.full.selectedNotes,'只有已选记忆');
      assert.deepEqual(a.full.history,[]);assert.equal(a.short.history,undefined);
      assert.equal(a.thread,turn.thread);assert.equal(turn.link,a.id);
      assert.deepEqual(turn.events.map(x=>x.text),['正在连接 Codex','新建原生会话','模拟处理中','正在回答','回答完成']);
    });
    await check('召回、资料补充上限、原生续接、工作汇报来源',async()=>{
      await engine();await pref('recall').check();await pref('autoretry').check();await close();await profile(true);
      const turn=await ask('星环的珠光弧面配色如何调整'),a=asks.at(-1);
      assert.equal(a.parent,asks.at(-2).id);
      assert(a.resumed&&turn.resumed&&turn.count===0);
      assert.equal(a.full.history.length,1);assert.equal(a.short.history,undefined);
      assert.equal(a.short.userProfile.name,'模拟小北');assert.equal(a.short.userProfile.notes.length,1800);
      assert.equal(a.short.recalled.length,1);assert.match(a.short.recalled[0].answer,/参考旧文/);
      assert(!a.prompt.includes('敏感不召回'));assert.deepEqual(turn.recall,[oldTurn]);
      const text=await report();
      for(const token of ['CODEX / test-gpt-b','续接原生会话','使用人设','参考问答','回想 1 段相关问答',a.thread,'输入 88','输出 26'])assert(text.includes(token),token+' 不在工作汇报：'+text);
      await click('.turn[open] [data-do=trace]');await show('[data-page=trace]');
      assert.match(await l('#inside').innerText(),/参考旧文/);await click('[data-do=back]');await show('[data-page=report]');await close();
    });
    await check('手工附件、切换助手保留草稿，切换模型保持附件',async()=>{
      await profile(false);
      const q='星环的珠光弧面配色——手动附件';
      await l('#input').fill(q);
      await l('#file').setInputFiles({name:'mock.md',mimeType:'text/markdown',buffer:Buffer.from('模拟附件文字 ONLY')});
      await show('#fileLabel');await click('#engine');await click('#fleet [data-do=choose][data-arg="Selena"]');
      await show('body[data-helper=Selena]');assert.equal(await l('#input').inputValue(),q);
      await engine();await choose('claude');assert.equal(await l('#agent-model').inputValue(),'opus');await close();
      assert.match(await l('#fileLabel').innerText(),/mock\.md/);assert.equal(await l('#input').inputValue(),q);
      await click('#send');const turn=await complete(q),a=asks.at(-1);
      assert.equal(a.assistant,'Selena');assert.equal(a.agent,'claude');assert.equal(a.model,'opus');
      assert.equal(a.parent,'');assert.equal(a.full.userProfile,undefined);assert.equal(a.full.recalled,undefined);
      assert.deepEqual(a.full.material,{name:'mock.md',text:'模拟附件文字 ONLY'});
      assert.deepEqual(a.short.material,a.full.material);
      assert.equal(turn.file,'mock.md');assert(!(await p.evaluate(()=>localStorage.getItem('jarvis-sessions'))).includes('模拟附件文字 ONLY'));
    });
    await check('临时模式使用明文历史，默认不带上轮原始附件',async()=>{
      await engine();await choose('dsh');await pref('native').uncheck();await close();
      const turn=await ask('临时测试'),a=asks.at(-1);
      assert.equal(a.agent,'dsh');assert.equal(a.model,'deepseek-v4-pro');assert.equal(a.session,'');assert.equal(a.parent,'');
      assert.equal(a.full.history.length,3);assert(!a.prompt.includes('模拟附件文字 ONLY'));assert.equal(turn.native,false);
      const text=await report();assert.match(text,/临时问答/);assert.match(text,/带入 3 轮/);await close();
    });

    await check('故障后换原生线程重试一次，续接成功的新线程',async()=>{
      await engine();await choose('codex');await pref('native').check();await close();
      const first=await ask('恢复前成功');
      const count=asks.length,turn=await ask('故障恢复'),retry=asks.at(-1),failed=asks.at(-2);
      assert.equal(asks.length,count+2);assert.equal(failed.resumed,true);
      assert.equal(failed.parent,first.link);assert.equal(retry.renew,true);assert.notEqual(retry.id,failed.id);
      assert.notEqual(first.thread,retry.thread);assert.equal(retry.session,sid);
      assert.equal(turn.link,retry.id);assert.equal(turn.status,'done');assert.equal(turn.thread,retry.thread);
      assert(turn.events.map(e=>e.text).includes('连接中断，准备重新请求'));
      const next=await ask('接近上限');assert(next.resumed);assert.equal(asks.at(-1).parent,retry.id);
      const over=await ask('接近上限后自动开启新线程');assert(over.warning);assert.equal(asks.at(-1).renew,true);assert(!over.resumed);
    });
    await check('二次故障止于一次重试',async()=>{
      const count=asks.length,t=await ask('一直故障');
      assert.equal(t.status,'failed');assert.equal(asks.length,count+2);assert(t.retry);
    });
    await check('已有部分正文不自动重试',async()=>{
      const count=asks.length,t=await ask('部分错误');assert.equal(asks.length,count+1);assert.equal(t.text,'一半文字');assert.equal(t.status,'failed');
    });
    await check('手动停止携带原请求编号、保留部分正文',async()=>{
      const count=asks.length;await start('手动停止');
      await p.waitForFunction(()=>document.querySelector('#answer')?.textContent==='一半文字');
      await engine();assert(await l('#agent-model').isDisabled());await close();
      await click('#send');const t=await complete('手动停止');assert.equal(t.status,'stopped');assert.equal(t.text,'一半文字');
      assert.equal(asks.length,count+1);assert.equal(result.cancels.at(-1),asks.at(-1).id);
    });
    for(const q of ['并发拒绝','断开响应']){
      await check('自动恢复：'+q,async()=>{
        const count=asks.length,t=await ask(q);
        assert.equal(asks.length,count+2,'实际 '+(asks.length-count)+' 次，状态 '+t.status+'，可重试 '+t.retry+'，错误 '+t.error);
        assert.equal(t.status,'done');assert.equal(asks.at(-1).renew,true);
      });
    }
    await check('主动问候不会续接或跨会话召回',async()=>{
      const count=asks.length;await click('.tools [data-do=initiative]');await click('[data-do=greet]');
      await p.waitForFunction(()=>JSON.parse(localStorage.getItem('jarvis-sessions'))[0]?.turns.at(-1)?.greeting);
      assert.equal(asks.length,count+1);const a=asks.at(-1);
      assert.equal(a.session,'');assert.equal(a.full.recalled,undefined);assert.equal(a.full.history.length,0);
    });
    await check('重载后保持模型、客户端、身份和回想偏好',async()=>{
      await p.reload();await show('body[data-helper=Selena]');await engine();
      await l('#agent-model option[value="test-gpt-b"]').waitFor({state:'attached'});
      assert.equal(await l('#agent-model').inputValue(),'test-gpt-b');assert(await pref('recall').isChecked());
      await choose('dsh');assert.equal(await l('#agent-model').inputValue(),'deepseek-v4-pro');await close();
    });
    await check('客户端可用模型变化后，所见模型与实际发出的模型一致',async()=>{
      await engine();await choose('codex');
      assert.equal(await l('#agent-model').inputValue(),'test-gpt-b');
      agents[0].models=['test-gpt-a'];
      await click('[data-do="station:scan"]');
      await l('#agent-model option[value="test-gpt-b"]').waitFor({state:'detached'});
      const shown=await l('#agent-model').inputValue();
      await close();await ask('模型目录已更新');
      assert.equal(asks.at(-1).model,shown,'选择器显示 '+(shown||'默认模型')+'，请求却使用 '+asks.at(-1).model);
    });
  }finally{
    await browser.close();
  }
  console.log(result.checks, result.issues, result.errors);
  if(result.issues.length||result.errors.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
