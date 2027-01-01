// Translate only app copy; retain the original for instant language switching.
window.I18n=(()=>{
  const locales={zh:'中文',en:'English',ja:'日本語',ko:'한국어'};
  const tags={zh:'zh-CN',en:'en-US',ja:'ja-JP',ko:'ko-KR'};
  const lang=()=>Object.hasOwn(tags,prefs.language)?prefs.language:'zh';
  const speech=()=>Object.hasOwn(tags,prefs.speechLanguage)?prefs.speechLanguage:lang();
  const tag=code=>tags[code];
  function t(raw,code=lang()){
    if(!raw||code==='zh'||!/\p{Script=Han}/u.test(raw))return raw;
    const ix={en:0,ja:1,ko:2}[code];
    const get=k=>window.HaloCopy[k]?.[ix];
    if(get(raw))return get(raw);
    if(/^(?:周|星期)[日一二三四五六]$/.test(raw))
      return new Date(2023,0,1+'日一二三四五六'.indexOf(raw.at(-1))).toLocaleDateString(tag(code),{weekday:'short'});
    const phrase=part=>get(part)??part.replace(/[\u3400-\u9fff]+/gu,x=>get(x)??x);
    return raw.replace(/[\u3400-\u9fff][\u3400-\u9fff，、。？；：！「」…（）]*/gu,part=>{
      if(get(part))return get(part);
      const key=part.replace(/[。？！…，：；、」]+$/u,'');
      const copy=phrase(key);
      if(copy===key)return part;
      const tail=part.slice(key.length);
      return copy+(code==='ja'?tail:tail.replaceAll('。','. ').replaceAll('？','? ').replaceAll('，',', ').replaceAll('：',': ').replaceAll('！','! '));
    });
  }
  function board(raw,code=lang()){
    if(code==='zh')return raw;
    const hit=raw.match(/^(.*?)[，、](先生|女士)([。？])(.*)$/u);
    if(!hit)return t(raw,code).trim();
    const salutation=hit[2]==='女士'?'ma’am':'sir';
    const lead=t(hit[1],code);
    const pause=code==='en'?', '+salutation:'';
    const mark=hit[3]==='？'?(code==='ja'?'？':'?'):(code==='ja'?'。':'.');
    return (lead+pause+mark+' '+t(hit[4],code)).trim();
  }
  const options=(value,follow)=>Object.entries(follow?{'auto':t('跟随界面'),...locales}:locales).map(
    ([id,name])=>'<option value="'+id+'" '+(id===value?'selected':'')+'>'+name+'</option>').join('');
  function settings(){
    return '<div class="language-settings"><label>界面语言<select id="ui-language">'+options(lang())+
      '</select></label><label>播报语言<select id="speech-language">'+options(prefs.speechLanguage||'auto',true)+
      '</select></label>'+(speech()!==lang()?'<small>仅改变声音，保留屏幕上的原文。</small>':'')+'</div>';
  }
  const original=new WeakMap();
  const ignore='[translate=no],textarea,pre,code,.copytext,#answer,.desk-copy,.story,.brief-copy,.story-copy,#greet,#board-full,.dir-detail-body,.profile-link>span,.pane-query,.trace-back button,#panel[data-page=answer] h3,#panel[data-page=trace] h3,article .big,.file-name,.journal-body [data-original]';
  const attrs=['placeholder','aria-label','title','alt'];
  function apply(node,key,raw){
    const store=original.get(node)||{};
    const previous=store[key];
    const source=previous?.value===raw?previous.source:raw;
    if(!source||!/\p{Script=Han}/u.test(source))return;
    const value=t(source);
    store[key]={source,value};
    original.set(node,store);
    if(value!==raw){
      if(key==='text')node.data=value;
      else node.setAttribute(key,value);
    }
  }
  function scan(node){
    if(node.nodeType===3){
      if(node.parentElement&&!node.parentElement.closest(ignore))apply(node,'text',node.data);
      return;
    }
    if(node.nodeType!==1||node.matches('style,script,svg')||node.closest('[translate=no]'))return;
    for(const k of attrs)if(node.hasAttribute(k))apply(node,k,node.getAttribute(k));
    if(!node.matches(ignore))for(const n of node.childNodes)scan(n);
  }
  function init(){
    const title=document.querySelector('title');
    const originalTitle=title.textContent;
    const setTitle=()=>{title.textContent=originalTitle.replace('星环',({zh:'星环',en:'Halo',ja:'星環',ko:'헤일로'})[lang()])};
    setTitle();
    document.documentElement.lang=tag(lang());
    scan(document.body);
    new MutationObserver(changes=>{
      for(const c of changes){
        if(!c.target.isConnected)continue;
        if(c.type==='attributes'&&!c.target.closest('[translate=no]'))apply(c.target,c.attributeName,c.target.getAttribute(c.attributeName));
        else if(c.type==='characterData')scan(c.target);
        else for(const n of c.addedNodes)if(n.isConnected)scan(n);
      }
    }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:attrs,characterData:true});
    document.addEventListener('change',e=>{
      const id=e.target.id;
      if(!['ui-language','speech-language'].includes(id))return;
      Voice.stop();
      prefs[id==='ui-language'?'language':'speechLanguage']=e.target.value;
      savePrefs();
      document.documentElement.lang=tag(lang());
      if(id==='ui-language'){setTitle();clock();art();log();feed();}
      refreshPanel();
      scan(document.body);
      document.getElementById(id)?.focus({preventScroll:true});
    });
  }
  return {init,t,settings,board,get lang(){return lang()},get speech(){return speech()},
    get tag(){return tag(lang())},get response(){return locales[lang()]}};
})();
