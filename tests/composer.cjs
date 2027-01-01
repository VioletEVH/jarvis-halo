// Static local UI only. Test the real send flow without a model or personal data.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+(process.env.JARVIS_TEST_PORT||18471);
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  try{
    const p=await browser.newPage(),calls=[],errors=[];
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>{
      const url=new URL(r.request().url()),path=url.pathname;
      if(url.origin!==base)return r.abort();
      if(path.startsWith('/star05/'))return r.continue();
      if(path==='/api/status')return r.fulfill({json:{apps:[],communications:{}}});
      if(path==='/api/profile')return r.fulfill({json:{exists:false}});
      if(path==='/api/agents')return r.fulfill({json:{items:['codex','dsh'].map(id=>({
        id,name:id,native:true,models:[],available:true,images:id==='codex'
      }))}});
      if(path==='/api/ask'){
        calls.push(r.request().postDataJSON());
        return r.fulfill({body:'{"delta":"模拟回复"}\n{"done":true}\n'});
      }
      errors.push(path);return r.abort();
    });
    await p.goto(base+'/star05/index.html',{waitUntil:'networkidle'});
    const next=()=>p.click('[data-do="board:next"]');
    const box=sel=>p.locator(sel).first().boundingBox();
    const measure=async()=>[await box('#sky'),await box('#board .hello'),await box('#composer')];
    const title='很长的模拟标题用来验证控件固定和完整阅读。'.repeat(7);
    await p.evaluate(title=>{articles=[{id:'one',title,date:'2027-01-01',source:'合成样例',body:['示例']}]},title);
    for(const [width,height] of [[1504,868],[1024,705],[390,740],[320,590],[650,320]]){
      await p.setViewportSize({width,height});
      const initial=await measure(),start=(await box('.board-controls')).x;
      for(let i=1;i<=5;i++){
        await next();
        assert.deepEqual(await measure(),initial);
        const c=await box('.board-controls');
        assert(Math.abs(c.x-start)<1);
        if(await p.isVisible('#pause')){
          const pause=await box('#pause svg'),history=await box('[data-do="board:history"] svg');
          assert(Math.abs(pause.x+pause.width-history.x-history.width)<1);
        }
        if(i===2)assert(await p.isVisible('[data-do="board:accept"]'));
        if(i===3){
          await p.click('#greet');
          assert.equal(await p.innerText('#board-full'),title);
          await p.keyboard.press('Escape');
          assert(!(await p.isVisible('#board-full')));
        }
      }
    }
    await p.setViewportSize({width:1440,height:810});
    const sky=await box('#sky');
    await p.click('[data-do=attach]');await p.keyboard.press('Escape');
    assert(!await p.isVisible('#attach-menu'));
    const png=await p.locator('#board').screenshot();
    const file={name:'示意图.png',mimeType:'image/png',buffer:png};
    await p.locator('#file').setInputFiles([{name:'说明.md',mimeType:'text/markdown',buffer:Buffer.from('测试附件独有内容')},file]);
    await p.waitForSelector('#fileLabel img');
    await p.click('[data-do=fileView][data-arg="0"]');
    assert.equal(await p.innerText('#file-preview pre'),'测试附件独有内容');
    await p.keyboard.press('Escape');
    await p.click('[data-do=removeFile][data-arg="1"]');
    await p.evaluate(encoded=>{
      const clip=new DataTransfer();
      const bytes=Uint8Array.from(atob(encoded),s=>s.charCodeAt(0));
      clip.items.add(new File([bytes],'粘贴.png',{type:'image/png'}));
      document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:clip,bubbles:true}));
    },png.toString('base64'));
    await p.waitForSelector('#fileLabel img');
    await p.click('[data-do=fileView][data-arg="1"]');
    assert(await p.locator('#file-preview img').evaluate(im=>im.naturalWidth>0));
    await p.keyboard.press('Escape');
    const prompt='说明文字。\n'.repeat(100);
    await p.fill('#input',prompt);
    assert(await p.locator('#input').evaluate(el=>el.clientHeight<=124&&el.scrollHeight>el.clientHeight));
    assert.deepEqual(await box('#sky'),sky);
    await p.evaluate(()=>prefs.agent='dsh');
    await p.click('#send');
    assert.equal(calls.length,0);
    assert.equal(await p.inputValue('#input'),prompt);
    assert.equal(await p.locator('#fileLabel [role=listitem]').count(),2);
    await p.evaluate(()=>prefs.agent='codex');
    await p.click('#send');
    await p.waitForFunction(()=>latest()?.status==='done');
    assert.equal(calls.length,1);
    assert.match(calls[0].images[0],/^data:image\/png;base64,/);
    for(const text of [calls[0].prompt,calls[0].followup]){
      assert.match(text,/测试附件独有内容/);
      assert(!text.includes('data:image'));
    }
    const history=await p.evaluate(()=>localStorage.getItem('jarvis-sessions'));
    assert(!/测试附件独有内容|data:image/.test(history));
    assert(history.includes('粘贴.png'));
    assert.deepEqual(errors,[]);
    console.log('PASS: anchored stage, expanding titles, long prompt, mixed files, paste, preview, model switch, storage');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
