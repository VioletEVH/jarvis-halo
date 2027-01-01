// Agent selection and the local inventory share a catalogue. The dashboard
// never needs an account file; prompt and thread names load only on demand.
const Station=(()=>{
 'use strict';
 const ids=['codex','claude','dsh'];
 const sections={local:'星环会话',sessions:'原生记录',models:'模型',skills:'技能',plugins:'插件',prompt:'全局指令'};
 let catalog=[],catalogError='',pane='local',treeAgent='',inventory={},generation=0;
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
 const online=()=>entry().available;
 async function load(){
  try{
   const result=await post('/api/agents',{});
   if(!result.items?.length)throw Error();
   catalog=result.items;catalogError=''
  }catch{catalogError='暂时无法读取客户端，请确认星环 05 服务正在运行。'}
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
  <div class="agent-legend"><h3>${esc(c.name)}</h3>${ib('station:scan','refresh','重新检测客户端')}</div>
  <p class="muted">${esc(catalogError||(!online()?'未检测到此客户端。':c.note))}</p>
  <label class="model-picker">模型<select id="agent-model" ${task||!online()?'disabled':''}>
   <option value="">默认${c.default?' · '+esc(c.default):''}</option>
   ${c.models.map(k=>`<option value="${esc(k)}" ${model()===k?'selected':''}>${esc(k)}</option>`).join('')}</select></label>
  <div class="station-split">会话与记忆</div>
  ${toggle('native','保留原生会话',native(),'同一段对话在客户端里继续。关闭后使用临时问答，星环仍保留记录。')}
  ${toggle('recall','回想其他会话',prefs.recall,'从本机其他问答中挑选至多三段相关文字，随问题发给当前模型。')}
  ${toggle('autoretry','故障后换新会话重试',prefs.autoretry,'仅在可恢复且还没有正文时尝试一次，可能产生额外用量。')}
  ${line('tree','tree','查看环境树','技能、插件、全局指令和会话')}
  <div class="muted">使用本机客户端的配置和额度。星环内仅支持文字问答。</div></div>`
 }
 async function scan(section,agent){
  const version=++generation;
  inventory={loading:true};
  const response=await post('/api/environment',{agent,section}).catch(()=>null);
  if(version!==generation||treeAgent!==agent||pane!==section)return;
  inventory=response||{error:'当前无法连接本机服务。'};
  if(page==='tree')refreshPanel()
 }
 function branch(section,key){
  pane=section;treeAgent=key;
  if(section!=='local'&&section!=='models')scan(section,key);
  else inventory={};
 }
 function tree(localRows){
  const c=entry(treeAgent);
  const branchNav=Object.entries(sections).map(([k,n])=>`<button data-do="station:branch" data-arg="${k}" aria-pressed="${pane===k}">
  ${icon(({local:'history',sessions:'codex',models:'grid',skills:'spark',plugins:'bolt',prompt:'file'})[k],16)}${n}</button>`).join('');
  let content='';
  if(pane==='local')content=localRows;
  else if(inventory.loading)content='<p class="muted">正在读取…</p>';
  else if(inventory.error)content=`<p class="muted">${esc(inventory.error)}</p>`;
  else if(pane==='prompt')content=`<div class="tree-count">${esc(inventory.file)}</div><pre>${esc(inventory.text||'未检测到可读的全局指令文件。')}${inventory.truncated?'\n… 只显示前 5 万字':''}</pre>`;
  else{
   const items=pane==='models'?c.models:inventory[pane]||inventory.items||[];
   const note={sessions:'本机索引 · 仅列标题或短编号',models:'本机候选 · 账户权限以实际调用为准',plugins:'本机安装或缓存目录',skills:'本机技能目录'}[pane];
   content=`<div class="tree-count">${note}<b>${items.length}</b></div>`;
   content+=items.length?`<ol class="tree-leaves">${items.map((s,i)=>`<li><i>${pad(i+1)}</i><span>${esc(s)}</span></li>`).join('')}</ol>`:'<p class="muted">未检测到可显示的条目。</p>'
  }
  return `<div class="tree-top">${tabs(treeAgent,'inspect')}${ib('station:scan','refresh','重新读取')}</div>
  <div class="grove"><nav aria-label="环境分支"><b>${esc(c.name)}</b>${branchNav}</nav>
  <section aria-label="${sections[pane]}">${content}</section></div>`
 }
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
   case 'station:scan':
    if(page==='tree')branch(pane,treeAgent);
    return load();
   case 'station:agent':return select(v);
   case 'station:inspect':branch(pane==='local'?'models':pane,v);refreshPanel();break;
   case 'station:branch':branch(v,treeAgent);refreshPanel();break
  }
 }
 function sharedProfile(){
  if(!prefs.shareProfile||!profileDoc?.exists)return;
  return {...profile,honorific:honorific(),notes:profileDoc.notes?.slice(0,1800)}
 }
 return {id,model,entry,display,native,online,load,readProfile,writeProfile,profileTools,sharedProfile,engine,tree,
  openTree:()=>branch('local',id()),handle:handleAction};
})();
