// Selection and activation are separate. Exploring a provider never opts in.
window.Narrator = (() => {
  const names={local:'本机',online:'浏览器在线',service:'自选服务'};
  const labels={Huihui:'慧慧',Kangkang:'康康',Yaoyao:'瑶瑶',Xiaoxiao:'晓晓',Yunxi:'云希',
    Yunyang:'云扬',Xiaoyi:'晓伊',Yunjian:'云健',Yunxia:'云夏',Xiaohan:'晓涵',Xiaomeng:'晓梦'};
  const samples=['晚风穿过街道，远处的灯一盏盏亮了起来。','早上好。今天上午十点半，我们有一次设计讨论。'];
  let source, draft, catalog, generation=0;
  function active(){
    const a=prefs.narrator;
    if(a?.allow===true&&['online','service'].includes(a.source))return a;
    return {source:'local',id:prefs.voice||''};
  }
  function describe(v){
    const token=Object.keys(labels).find(k=>v.name.includes(k));
    if(!token)return v.name.replace(/^Microsoft /,'');
    const kind=/natural|neural|自然|神经/i.test(v.name)?'自然音':'普通话';
    return labels[token]+' · '+kind+'  '+token;
  }
  function choices(){
    if(source==='service')return (catalog?.voices||[]).map(id=>({id,name:id}));
    return Voice.choices(source).map(v=>({id:v.voiceURI||v.name,name:describe(v),lang:v.lang}));
  }
  function selection(){
    const items=choices(), a=active();
    const available=items.find(v=>v.id===draft) || items.find(Voice.chinese) || items[0];
    // Preserve the saved selection while the voices or service catalogue load.
    if(available)draft=available.id;
    const id=source==='local'&&!items.some(v=>v.id===a.id)?items.find(Voice.chinese)?.id:a.id;
    const applied=source===a.source&&draft===id&&(source!=='service'||a.endpoint===catalog?.endpoint);
    return {items,available,applied};
  }
  function provenance(){
    if(source==='local')return '使用此设备上的声音。朗读文字留在本机。';
    if(source==='online')return '试听只发送示例。启用后，回答、简报和日程等朗读内容会发给浏览器的语音服务。';
    return `${esc(catalog.origin)} · ${esc(catalog.model)}<br>试听只发送示例。启用后，朗读内容会发给这项服务。试听和朗读可能产生费用。`;
  }
  function empty(){
    if(source==='service')return catalog?.error||(!catalog?'正在检查配置…':'尚未配置自选服务。可按使用说明连接兼容的语音服务。');
    if(source==='online')return '浏览器没有提供在线音色。'+(/Edg\//.test(navigator.userAgent)?'可检查网络或稍后刷新。':'可用「用 Edge 打开.cmd」查看是否有自然音。两种浏览器各自保存聊天和设置。');
    return '尚未发现本机音色。请检查系统语音包或刷新音色。';
  }
  function controls(){
    const {items,available,applied}=selection();
    const a=active();
    const nav=Object.entries(names).map(([id,label])=>`<button type="button" data-voice-source="${id}"
      aria-pressed="${source===id}">${label}${a.source===id?' <i aria-label="使用中"></i>':''}</button>`).join('');
    const picker=`<div class="narrator-tabs" role="group" aria-label="音色来源">${nav}
      <button type="button" data-voice-action="refresh" title="刷新音色" aria-label="刷新音色">${icon('refresh',15)}</button></div>`;
    const fallback=a.source==='local'||(source==='local'&&available)?'':
      '<button type="button" class="narrator-local" data-voice-action="local">停用在线与自选服务</button>';
    if(!available)return picker+`<div class="narrator-info">${esc(empty())}</div>${fallback}`;
    const options=items.map(v=>`<option value="${esc(v.id)}" ${draft===v.id?'selected':''}>${esc(v.name)}</option>`).join('');
    const sample=Stage.name()==='Selena'?samples[0]:samples[1];
    const apply=source==='local'?'使用本机音色':source==='online'?'启用在线音色':'启用自选服务';
    return picker+`<label class="narrator-select">音色<select id="narrator-voice">${options}</select></label>
      <div class="narrator-info">${provenance()}</div>
      <div class="narrator-sample">${sample}</div>
      <div class="narrator-actions">
        <button type="button" data-voice-action="sample">${playButton()}</button>
        ${applied?`<span>${icon('check',15)} 使用中</span>`:`<button type="button" data-voice-action="apply">${apply}</button>`}
      </div>${fallback}`;
  }
  function playButton(){
    return Voice.state==='speaking'?icon('stop',14)+' 停止朗读':icon('play',14)+' 试听';
  }
  function sync(force=false){
    const body=document.querySelector('#narrator-bank');
    if(!body)return;
    const old=body.querySelector('#narrator-voice');
    const ids=choices().map(v=>v.id);
    if(force||old?.length!==ids.length||[...old.options].some((v,i)=>v.value!==ids[i])){
      const focused=body.contains(document.activeElement)?document.activeElement:null;
      body.innerHTML=controls();
      if(focused){
        const next=[...body.querySelectorAll('button,select')].find(el=>
          el.id===focused.id&&el.dataset.voiceAction===focused.dataset.voiceAction&&
          el.dataset.voiceSource===focused.dataset.voiceSource);
        next?.focus({preventScroll:true});
      }
    }else{
      const play=body.querySelector('[data-voice-action="sample"]');
      if(play)play.innerHTML=playButton();
    }
  }
  async function discover(){
    const request=++generation;
    const value=await post('/api/narrator',{}).catch(()=>({error:'请先启动新版星环服务。'}));
    if(request!==generation)return;
    catalog=value;
    if(source==='service')sync(true);
  }
  function html(){
    const choice=active();
    source=choice.source;draft=choice.id;
    catalog=null;
    discover();
    return `<div class="stack">
      <div id="narrator-bank">${controls()}</div>
      <label class="row setting">语速<input data-pref="rate" type="range" value="${Number(prefs.rate)||1}" step=".1" min=".6" max="1.7"><output id="speed">${Number(prefs.rate)||1} ×</output></label>
      ${toggle('sound','语音播报',prefs.sound,'回答完成、日程到点或工作中断时播报。')}
      <p class="muted">${Voice.canListen?'语音输入由浏览器提供，可能使用在线识别。识别结束后自动发送。':'语音输入不可用，请用支持语音识别的浏览器打开。'}</p></div>`;
  }
  function choose(){
    const choice=active();
    draft=source===choice.source?choice.id:(source==='local'?prefs.voice:'');
    sync(true);
  }
  document.addEventListener('change',event=>{
    if(event.target.id!=='narrator-voice')return;
    Voice.stop();draft=event.target.value;sync(true);
  });
  document.addEventListener('click',event=>{
    const button=event.target.closest('#narrator-bank button');
    if(!button)return;
    const {voiceAction:action,voiceSource:tab}=button.dataset;
    if(action==='sample'&&Voice.state==='speaking'){Voice.stop();return}
    Voice.stop();
    if(tab){source=tab;choose();return}
    if(action==='refresh'){Voice.list();discover();sync(true);return}
    if(action==='local'){
      delete prefs.narrator;source='local';savePrefs();choose();
      return toast('已停用在线与自选服务。');
    }
    const {available}=selection();
    if(!available)return sync(true);
    const narrator=source==='local'?null:{source,id:draft,allow:true,endpoint:source==='service'?catalog.endpoint:undefined};
    if(action==='sample'){
      Stage.speech('voice');
      Voice.speak(Stage.name()==='Selena'?samples[0]:samples[1],{rate:prefs.rate,voice:draft,narrator});
    }else if(action==='apply'){
      if(source==='local')prefs.voice=draft;
      prefs.narrator=narrator;
      savePrefs();sync(true);toast('已启用'+available.name+'。');
    }
  });
  return {html,sync};
})();
