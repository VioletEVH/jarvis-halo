// Agent selection and the local inventory share a catalogue. The dashboard
// never needs an account file; prompt and thread names load only on demand.
const Station=(()=>{
 'use strict';
 const ids=['codex','claude','dsh'];
 let catalog=[],catalogError='';
 let profileDoc=null;
 const id=()=>ids.includes(prefs.agent)?prefs.agent:'codex';
 const entry=(key=id())=>catalog.find(x=>x.id===key)||
   {id:key,name:key==='claude'?'Claude Code':key==='dsh'?'DSH':'Codex',models:[],available:key==='codex'&&!!info.codex,default:'',note:''};
 const model=()=>{
  const saved=prefs.models?.[id()];
  return entry().models.includes(saved)?saved:''
 };
 const native=()=>prefs.native!==false&&!!entry().native;
 const display=()=>model()||entry().default||'默认模型';
 function snapshot(){
  return {assistant:Stage.name(),agent:id(),model:model(),modelName:model()||entry().default||''}
 }
 function restore(turn){
  if(!turn)return;
  const changed=['Jarvis','Selena'].includes(turn.assistant)&&turn.assistant!==Stage.name();
  if(changed)prefs.assistant=turn.assistant;
  let warning='';
  if(ids.includes(turn.agent)){
   const agent=turn.agent,client=entry(agent);
   const original=turn.model||turn.modelName||'';
   let selected=turn.model||'';
   if(catalog.length){
    if(original&&original!==client.default&&!selected)selected=original;
    if(selected&&!client.models.includes(selected)){
     selected='';
     warning='原模型已不可用，已切换到该客户端的默认模型。'
    }
    if(!client.available)warning='原客户端不可用，请在左侧选择其他客户端。'
   }
   prefs.agent=agent;
   prefs.models={...prefs.models,[agent]:selected};
  }
  savePrefs();
  if(changed)Board.introduce();
  return warning
 }
 const online=()=>entry().available;
 async function load(){
  try{
   const result=await post('/api/agents',{});
   if(!result.items?.length)throw Error();
   catalog=result.items;catalogError=''
  }catch{catalogError='暂时无法读取客户端，请确认 JarvisHalo 服务正在运行。'}
  modules();if(['engine','tree'].includes(page))refreshPanel()
 }
 async function readProfile(manual=false){
  const doc=await post('/api/profile',{action:'read'}).catch(()=>null);
  if(!doc||doc.error){if(manual)toast(doc?.error||'暂时无法读取人设文件。');return false}
  profileDoc=doc;
  if(doc.exists||manual)profile=doc.profile;
  refreshGreeting();
  if(manual){refreshPanel();toast('已重新读取全局人设。')}
  else if(page==='profile'&&!$('#profile-form')?.dataset.edited)refreshPanel();
  return true
 }
 async function writeProfile(next){
  const share=$('#profile-share')?.checked&&!!next;
  const doc=await post('/api/profile',{action:next?'save':'clear',revision:profileDoc?.revision??'',profile:next}).catch(()=>null);
  if(!doc||doc.error){toast(doc?.error||'人设文件未写入，请检查本机服务。');return}
  profileDoc=doc;profile=doc.profile;
  prefs.shareProfile=share;savePrefs();
  try{localStorage.removeItem('jarvis-profile')}catch{}
  if(page==='profile')handle('back');
  refreshGreeting();toast(next?profileText.saved:profileText.cleared)
 }
 function profileTools(){
  return `<div class="persona-tools"><span>全局人设.md</span>
  ${btn('station:open','打开文件','open')}${btn('station:read','重新读取','refresh')}</div>
  <label class="share-persona"><input id="profile-share" type="checkbox" ${prefs.shareProfile?'checked':''}>
  <span>在模型问答中使用人设<small>随问题发送至当前客户端，包括文件末尾的自由补充。${profileDoc?.notes?.length>1800?'补充内容仅取前 1800 字。':''}</small></span></label>`
 }
 function tabs(key,act){
  return '<div class="agent-line">'+ids.map(k=>`<button data-do="station:${act}" data-arg="${k}" aria-pressed="${k===key}" ${act==='agent'&&(!entry(k).available||task)?'disabled':''}>
   <i class="${entry(k).available?'lit':''}"></i>${k.toUpperCase()}</button>`).join('')+'</div>'
 }
 function engine(){
  const c=entry();
  return `<div class="station">
  ${tabs(id(),'agent')}
  <div class="agent-legend"><h3>${esc(c.name)}</h3><span>${online()?'已安装':'未检测到'}</span>${ib('station:scan','refresh','重新检测客户端')}</div>
  <p class="muted">${esc(catalogError||(!online()?'未检测到此客户端。':c.note))}</p>
  <label class="model-picker">模型<select id="agent-model" ${task||!online()?'disabled':''}>
   <option value="">默认${c.default?' · '+esc(c.default):''}</option>
   ${c.models.map(k=>`<option value="${esc(k)}" ${model()===k?'selected':''}>${esc(k)}</option>`).join('')}</select></label>
  <div class="station-split">会话与记忆</div>
  ${toggle('native','保留原生会话',native(),'关闭后使用临时问答，本地仍保留记录。')}
  ${toggle('recall','回想其他会话',prefs.recall,'从本机其他问答选取至多三段，随问题发给模型。')}
  ${toggle('autoretry','故障后换新会话重试',prefs.autoretry,'仅在可恢复且还没有正文时尝试一次，可能产生额外用量。')}
  ${line('tree','tree','查看环境树','模型详情、技能正文、插件说明与全局指令')}
  <div class="muted">使用本机客户端的配置和额度。${c.images?'选用视觉模型后，可以随问题发送图片。':'当前连接仅支持文字和文档。'}</div></div>`
 }
 function tree(localRows){return Directory.html(localRows,entry,catalogError)}
 function select(key){
  if(task)return toast('请等当前问答结束再切换。');
  if(!entry(key).available)return toast('未检测到此客户端。');
  prefs.agent=key;savePrefs();art();refreshPanel()
 }
 document.addEventListener('change',ev=>{
  if(ev.target.id!=='agent-model'||task)return;
  prefs.models={...prefs.models,[id()]:ev.target.value};
  savePrefs();modules()
 });
 async function handleAction(action,v){
  switch(action){
   case 'station:open':{
    const response=await post('/api/profile',{action:'open'});
    if(response.error)toast(response.error);break
   }
   case 'station:read':return readProfile(true);
   case 'station:scan':return page==='tree'?Directory.reload(load):load();
   case 'station:agent':return select(v);
   default:if(page==='tree')return Directory.handle(action,v)
  }
 }
 function sharedProfile(){
  if(!prefs.shareProfile||!profileDoc?.exists)return;
  return {...profile,honorific:honorific(),notes:profileDoc.notes?.slice(0,1800)}
 }
 return {id,model,entry,display,snapshot,restore,native,online,load,readProfile,writeProfile,profileTools,sharedProfile,engine,tree,
  openTree:()=>Directory.open(id()),treeCanBack:Directory.canBack,treeBack:Directory.back,
  afterTree:Directory.after,closeTree:Directory.close,treeKeys:Directory.navigate,handle:handleAction};
})();
