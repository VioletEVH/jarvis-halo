// Each cue is driven by a visible task. The atlas uses the same geometry but
// never invokes a tool, the microphone, or a model.
const Stage=(()=>{
'use strict';
const poses=[
 ['idle','流光','待机时自由舒展，轻点本体切换星轨。'],
 ['focus','星轨','等待普通模型回答时收束，完成后恢复。'],
 ['listen','听潮','开启麦克风，进入聆听状态。'],
 ['voice','声纹','朗读对话回答或试听语音时起伏。'],
 ['read','展页','朗读 AI 简报，或带着附件向助手提问。'],
 ['orbit','巡星','刷新简报，或询问时间、日程、系统状态。'],
 ['helix','双螺旋','普通对话收到第一段回答，开始逐字显示。'],
 ['bloom','绽放','回答完成或换好助手时短暂绽开。'],
 ['alert','回响','日程到点、回答失败或被手动停止。']
];
let scene='',index=0,previewReturn='',voiceCue='voice',flash='',timer;
const name=()=>prefs.assistant==='Selena'?'Selena':'Jarvis';
const label=id=>id==='Selena'?'赛琳娜':'贾维斯';
function notice(key,ms=2400){
 clearTimeout(timer);flash=key;
 timer=setTimeout(()=>{flash='';art()},ms);
 art()
}
function speech(key){voiceCue=key}
function cue(){
 if(scene==='atlas')return poses[index][0];
 if(Voice.state==='listening')return 'listen';
 if(Voice.state==='speaking')return voiceCue;
 if(task)return task.material?'read':task.streaming?'helix':'focus';
 if(fetching)return 'orbit';
 return flash||(prefs.form?'focus':'idle')
}
function render(){
 const id=name(),key=cue(),isFleet=scene==='fleet',isAtlas=scene==='atlas';
 document.body.dataset.scene=scene;
 document.body.dataset.paused=String(prefs.paused);
 document.body.dataset.helper=id;
 $('#fleet').hidden=!isFleet;
 $('#atlas').hidden=!isAtlas;
 $('#exitStage').hidden=!scene;
 $('#exitStage').ariaLabel=isFleet?'退出助手选择':'退出形态图鉴';
 $('#engine').setAttribute('aria-expanded',String(isFleet));
 $('#engine').ariaLabel='切换助手，当前 '+label(id);
 $('#engine').innerHTML=icon('orbit',17)+label(id)+icon(isFleet?'up':'down',13);
 $('.brand strong').textContent=id.toUpperCase();
 document.title=label(id)+' · 星环 05';
 $('#mobile [data-do=home]').textContent=label(id);
 input.placeholder='和'+label(id)+' 说点什么…';
 for(const b of all('#fleet [data-do=choose]')){
  const on=b.dataset.arg===id;
  b.setAttribute('aria-pressed',String(on));
  b.querySelector('small').textContent=label(b.dataset.arg)+(on?' · 当前助手':'')
 }
 const [,poseName,help]=poses.find(p=>p[0]===key);
 $('#form').innerHTML=icon('orbit',16)+poseName;
 if(isAtlas){
  $('#atlas b').textContent=pad(index+1)+'  /  '+pad(poses.length)+'　'+poseName;
  $('#atlas small').textContent=help;
 }
 return {scene,helper:id,pose:key}
}
function show(next){
 scene=next;
 if(next)tab('home');
 art();
 const target=next==='fleet'?'#fleet [aria-pressed=true]':next==='atlas'?'#atlas [data-do=nextPose]':'#engine';
 $(target)?.focus({preventScroll:true})
}
function close(){
 show(scene==='atlas'?previewReturn:'')
}
function step(n){
 index=(index+n+poses.length)%poses.length;art()
}
function handle(action,val){
 switch(action){
  case 'assistants':
   if(task||Voice.state!=='idle'){toast('等本轮问答或语音结束后再切换助手。');return true}
   show(scene==='fleet'?'':'fleet');return true;
  case 'choose':
   if(task||Voice.state!=='idle'){toast('请先结束当前问答或语音。');return true}
   if(!['Jarvis','Selena'].includes(val))return true;
   if(val===name()){show('');return true}
   prefs.assistant=val;savePrefs();
   show('');notice('bloom',2000);return true;
  case 'gallery':
   if(task||Voice.state!=='idle'){toast('本轮结束后再预览形态。');return true}
   previewReturn=scene==='fleet'?scene:'';index=0;show('atlas');return true;
  case 'exitStage':close();return true;
  case 'previousPose':step(-1);return true;
  case 'nextPose':step(1);return true;
  case 'form':
   if(scene==='atlas'){step(1);return true}
   if(scene==='fleet'){close();return true}
   if(!task&&Voice.state==='idle'){clearTimeout(timer);flash=''}
   break;
  case 'home':case 'right':case 'left':case 'solo':case 'new':case 'mic':case 'readBrief':
   if(scene)show('');break;
 }
 return false
}
function keydown(e){
 if(!scene)return false;
 if(e.key==='Escape'){e.preventDefault();close();return true}
 if(e.target.matches('textarea,input,select')||e.target.closest('aside'))return false;
 if(!e.key.startsWith('Arrow'))return false;
 e.preventDefault();
 if(scene==='atlas')step(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1);
 else{
  const buttons=all('#fleet .satellite');
  const i=Math.max(0,buttons.indexOf(document.activeElement));
  buttons[i^(['ArrowLeft','ArrowRight'].includes(e.key)?1:2)].focus({preventScroll:true})
 }
 return true
}
return {name,label,notice,render,handle,keydown,speech,active:()=>!!scene,reset:()=>{scene='';clearTimeout(timer);flash=''}};
})();
