// Only static assets are loaded from the server. No personal data, model, or audio device.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const base='http://127.0.0.1:'+(process.env.JARVIS_TEST_PORT||18471);
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  try{
    const p=await browser.newPage({reducedMotion:'reduce'}),errors=[],spoken=[],translated=[];
    p.setDefaultTimeout(6000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{
      if(!localStorage.getItem('jarvis-prefs'))localStorage.setItem('jarvis-prefs',JSON.stringify({
        rate:.8,narrator:{source:'service',id:'Jarvis',allow:true,endpoint:'zipvoice-local-v1'}
      }));
      window.Audio=class {async play(){} pause(){} removeAttribute(){} };
    });
    await p.route('**/*',r=>{
      const a=r.request(),u=new URL(a.url()),path=u.pathname;
      if(u.origin!==base)return r.abort();
      if(path.startsWith('/star05/'))return r.continue();
      if(path==='/api/narrate'){
        spoken.push(a.postDataJSON());
        return r.fulfill({contentType:'audio/mpeg',body:'sample'});
      }
      if(path==='/api/speech-translation'){
        translated.push(a.postDataJSON());
        return r.fulfill({json:{lines:[translated.length===1?'Your meeting starts at three.':'未翻译的原句。']}});
      }
      const data={'/api/agents':{items:[{id:'codex',native:true,available:true,models:['test']}]},
        '/api/narrator':{offline:true,voices:['Jarvis','Selena','alternate'],endpoint:'zipvoice-local-v1'},
        '/api/profile':{exists:false,profile:{}},'/api/status':{apps:[]},'/api/news':[]};
      return r.fulfill({json:data[path]||{}});
    });
    await p.goto(base+'/star05/index.html');
    const open=()=>p.locator('[data-do="settings"]:visible').first().click();
    const close=()=>p.keyboard.press('Escape');
    const set=(id,value)=>p.selectOption('#'+id+'-language',value);
    const speak=async()=>{
      const req=p.waitForRequest('**/api/narrate');
      await p.click('#greet');await req;
      await p.click('#greet');
      assert.equal(await p.evaluate(()=>Voice.state),'idle');
    };
    await open();await set('speech','en');await close();
    await p.reload();
    const greeting=await p.innerText('#greet');
    assert.match(greeting,/先生/);
    await speak();
    assert.equal(spoken[0].lang,'en');assert.match(spoken[0].text,/sir/i);
    assert.equal(await p.innerText('#greet'),greeting);
    assert.match(await p.evaluate(()=>contextFor('天气',null,false).prompt),/默认用中文回答/);
    const submit=p.waitForRequest('**/api/narrate');
    await p.evaluate(()=>say('会议三点开始。'));await submit;
    await p.evaluate(()=>Voice.stop());
    assert.deepEqual(translated,[{lines:[{lang:'zh',text:'会议三点开始。'}],target:'en'}]);
    assert.equal(spoken.at(-1).text,'Your meeting starts at three.');
    const before=spoken.length;
    await p.evaluate(()=>say('未翻译的原句。'));
    await p.waitForFunction(()=>Voice.state==='idle');
    assert.equal(spoken.length,before,'Do not read untranslated text in the wrong language');
    await p.fill('#input','草稿 · AUDIO');
    for(const lang of ['en','ja','ko','zh']){
      await open();await set('ui',lang);await set('speech','auto');await close();
      assert.equal(await p.evaluate(()=>I18n.speech),lang);
      assert.equal(await p.inputValue('#input'),'草稿 · AUDIO');
      assert.match(await p.innerText('#modules'),/AUDIO/);
      await speak();assert.equal(spoken.at(-1).lang,lang);
    }
    assert.equal(await p.innerText('#greet'),greeting);
    const choose=async helper=>{
      await p.click('#engine');
      await p.click('#fleet [data-do=choose][data-arg='+helper+']');
    };
    const audio=async()=>{
      await p.click('#voiceInfo');
      await p.waitForSelector('#narrator-voice');
      return p.inputValue('#narrator-voice');
    };
    await choose('Selena');
    assert.equal(await audio(),'Selena');
    await p.locator('[data-pref=rate]').press('End');
    await p.locator('[data-pref=rate]').press('ArrowLeft');
    await p.selectOption('#narrator-voice','alternate');
    await close();
    await speak();
    assert.equal(spoken.at(-1).voice,'Selena','preview selection must not switch the saved voice');
    assert.equal(await audio(),'Selena');
    await p.selectOption('#narrator-voice','alternate');
    await p.click('[data-voice-action=apply]');
    await close();
    await choose('Jarvis');await speak();
    assert.equal(spoken.at(-1).voice,'Jarvis');assert.equal(spoken.at(-1).rate,.8);
    await choose('Selena');await p.reload();await speak();
    assert.equal(spoken.at(-1).voice,'alternate');assert.equal(spoken.at(-1).rate,1.6);
    assert.equal(await audio(),'alternate');
    await p.selectOption('#narrator-voice','Selena');
    await p.click('[data-voice-action=apply]');await close();
    await choose('Jarvis');await speak();
    assert.equal(spoken.at(-1).voice,'Jarvis');
    assert.deepEqual(errors,[]);
    console.log('PASS: independent speech, per-assistant voice and speed, board toggle, translation, four locales, draft');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
