// Both collections select stable IDs. The visible slice and ordering can
// change after a refresh; never resolve a destructive action by row number.
window.Shelf=(()=>{
  'use strict';
  function create({size,all,drop,download,dateScope}){
    let index=0,multi=false,confirming=null,scope='';
    const checked=new Set();
    const last=()=>Math.max(0,Math.ceil(all().length/size)-1);
    const visible=()=>all().slice(index*size,(index+1)*size);
    function reset(first=false){
      if(first)index=0;
      confirming=null;
      multi=false;
      checked.clear();
    }
    function reconcile(){
      const ids=new Set(all().map(row=>row.id));
      for(const id of checked)if(!ids.has(id))checked.delete(id);
      if(confirming?.some(id=>!ids.has(id)))confirming=null;
      index=Math.min(index,last());
      if(!ids.size)reset(true);
    }
    function control(key,label,symbol='',id='',disabled=false){
      const name=esc(label);
      return '<button type="button" data-do="shelf:'+key+'" data-arg="'+esc(id)+'"'+
        (disabled?' disabled':'')+' title="'+name+'" aria-label="'+name+'">'+
        (symbol?icon(symbol,16):name)+'</button>';
    }
    function actions(id=''){
      const disabled=!id&&!checked.size;
      return '<span class="shelf-actions">'+
        control('download','下载 Markdown','download',id,disabled)+
        control('remove','删除','trash',id,disabled)+'</span>';
    }
    function picker(id,body,cls){
      const on=checked.has(id);
      return '<button type="button" class="'+cls+' shelf-pick" data-do="shelf:pick" data-arg="'+esc(id)+
        '" aria-pressed="'+on+'"><i aria-hidden="true">'+icon(on?'check':'circle',16)+'</i>'+body+'</button>';
    }
    function toolbar(summary,extras,locked){
      if(confirming){
        const first=all().find(row=>row.id===confirming[0]);
        const preview=scope?'<span>'+esc(scope)+'</span>':confirming.length===1?'<span class="shelf-target" translate="no">'+
          esc((first.title||first.text||'').slice(0,60))+'</span>':'';
        return '<div class="shelf-bar asking"><span role="alert">将删除 '+confirming.length+' 项</span>'+preview+
          control('cancel','取消')+control('confirm','确认删除')+'</div>';
      }
      const nav=locked||last()===0?'':'<div class="shelf-pager">'+
        control('prev','上一页','right','',index===0)+
        '<span aria-live="polite">'+(index+1)+' <i>/</i> '+(last()+1)+'</span>'+
        control('next','下一页','right','',index===last())+'</div>';
      const tools=multi?
        '<span class="shelf-count" aria-live="polite">已选 '+checked.size+'</span>'+
          control('page',visible().every(r=>checked.has(r.id))?'取消本页':'全选本页')+actions()+control('multi','完成'):
        '<span class="shelf-count">'+summary+'</span>'+extras+
          (all().length?control('multi','多选','','',locked):'');
      return '<div class="shelf-bar">'+tools+nav+'</div>';
    }
    function render({summary,extras='',editing='',cls,row}){
      reconcile();
      if(editing)index=Math.max(0,Math.floor(all().findIndex(item=>item.id===editing)/size));
      return toolbar(summary,extras,!!editing)+'<div class="'+cls+'"'+(confirming?' inert':'')+'>'+
        visible().map((item,i)=>row(item,index*size+i)).join('')+'</div>';
    }
    function exit(){
      if(confirming)confirming=null;
      else if(multi)reset();
      else return false;
      refreshPanel();
      return true;
    }
    async function handle(action,id,button){
      reconcile();
      if(confirming&&action!=='confirm'&&action!=='cancel')return;
      let toTop=false;
      switch(action){
        case 'multi':
          if(multi)reset();else multi=true;
          toTop=true;break;
        case 'prev':case 'next':
          index=Math.min(last(),Math.max(0,index+(action==='next'?1:-1)));
          toTop=true;break;
        case 'pick':
          if(checked.has(id))checked.delete(id);else checked.add(id);
          break;
        case 'page':{
          const slice=visible(),remove=slice.every(item=>checked.has(item.id));
          for(const item of slice)if(remove)checked.delete(item.id);else checked.add(item.id);
          break;
        }
        case 'dates':
          scope=dateScope?.();
          if(!scope||multi||!all().length)return;
          confirming=all().map(item=>item.id);
          break;
        case 'download':case 'remove':{
          scope='';
          const chosen=all().filter(item=>multi?checked.has(item.id):item.id===id);
          if(!chosen.length)return;
          if(action==='download'){
            button.disabled=true;
            try{await download(chosen)}
            catch{toast('文件未保存，请检查目录或写入权限。')}
            finally{button.disabled=false}
            return;
          }
          confirming=chosen.map(item=>item.id);
          break;
        }
        case 'cancel':case 'confirm':
          if(!confirming)return;
          if(action==='confirm'){
            if(!drop(new Set(confirming)))return;
            reset();toTop=true;
          }else confirming=null;
          break;
        default:return;
      }
      refreshPanel();
      if(toTop)inside.scrollTop=0;
      if(confirming)inside.querySelector('[data-do="shelf:cancel"]')?.focus({preventScroll:true});
    }
    return {render,handle,actions,picker,reset,exit,get multi(){return multi},get asking(){return !!confirming}};
  }
  async function saveMarkdown(suggestedName,data,id='jarvis-brief'){
    const toast = window.bridge.toast;
    if (typeof window.showSaveFilePicker === 'function') {
      let file;
      try {
        file = await window.showSaveFilePicker({id, suggestedName,
          types:[{description:'Markdown',accept:{'text/markdown':['.md']}}]});
      } catch (e) {
        if (e.name === 'AbortError') return;
        if (!['SecurityError','NotSupportedError'].includes(e.name)) return toast('无法打开另存窗口，请再试一次。');
      }
      if (file) {
        const writer = await file.createWritable();
        try {
          await writer.write(data);
          await writer.close();
        } catch (error) {
          await writer.abort().catch(()=>{});
          throw error;
        }
        return toast('已保存到 '+file.name);
      }
    }
    const link = document.createElement('a');
    link.download = suggestedName;
    link.href = URL.createObjectURL(new Blob([data],{type:'text/markdown;charset=utf-8'}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    toast('已发起 Markdown 下载，保存位置由浏览器设置决定。');
  }
  return {create,saveMarkdown};
})();
