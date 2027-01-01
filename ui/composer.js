// Drafts retain source material only in this tab. Only metadata is saved with a turn.
const Composer=(()=>{
  'use strict';
  const maxFiles=6, MiB=1024*1024;
  const docs='.pdf,.docx,.xlsx,.md,.txt,.csv,.tsv,.json,.jsonl,.yaml,.yml,.html,.xml,.css,.js,.ts,.tsx,.jsx,.py,.log,.sql,.toml,.cpp,.h,.c,.java,.rs,.go,.sh,.vue,.srt';
  const photos='image/png,image/jpeg,image/webp';
  let menu,preview,files,tray,form,opener,reading=false;
  function list(value=attach){return value ? (Array.isArray(value)?value:[value]) : []}
  function set(value){
    const items=list(value);
    attach=items.length ? items : null;
    tray.hidden=!attach;
    tray.replaceChildren();
    items.forEach((item,i)=>{
      const el=document.createElement('div');
      el.setAttribute('role','listitem');
      const text=esc(item.name);
      const mark=item.url?'<img src="'+item.url+'" alt="">':icon('file',21);
      const size=item.url?item.size:item.text.length.toLocaleString()+' 字';
      el.innerHTML='<button type="button" data-do="fileView" data-arg="'+i+'" title="预览 '+text+'">'+mark+
        '<span>'+text+'<small>'+esc(size)+'</small></span></button>'+
        '<button type="button" data-do="removeFile" data-arg="'+i+'" aria-label="移除 '+text+'">'+icon('x',14)+'</button>';
      tray.append(el);
    });
    if(attach)tray.scrollLeft=tray.scrollWidth;
  }
  function check(items){
    if(items.length>maxFiles)throw Error('一次最多添加 6 份文件或图片。');
    if(items.reduce((n,f)=>n+(f.text?.length||0),0)>40000)throw Error('附件正文合计最多 4 万字，请分批添加。');
    if(items.reduce((n,f)=>n+(f.bytes||0),0)>8*MiB)throw Error('处理后的图片合计超过 8 MiB，请分批添加。');
  }
  function append(item){
    const items=[...list(),item];
    try{check(items)}catch(e){toast(e.message);return false}
    set(items);return true;
  }
  function show(i){
    const item=list()[i];if(!item)return;
    preview.innerHTML='<header>'+icon(item.url?'photo':'file',18)+'<strong>'+esc(item.name)+'</strong>'+
       '<button type="button" aria-label="关闭预览">'+icon('x',19)+'</button></header>'+
       (item.url?'<img alt="图片预览" src="'+item.url+'">':'<pre tabindex="0">'+esc(item.text)+'</pre>');
    preview.showModal();
    preview.querySelector('button').onclick=()=>preview.close();
  }
  function readURL(file){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(Error('文件无法读取。'));
      reader.readAsDataURL(file);
    });
  }
  async function picture(file){
    const bitmap=await createImageBitmap(file).catch(()=>null);
    if(!bitmap)throw Error('无法解码这张图片，请换一张 PNG、JPG 或 WebP。');
    const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
    // Preserve lossless screenshots when possible. Drop metadata and bound the request size.
    const encode=(type,quality)=>new Promise(resolve=>canvas.toBlob(resolve,type,quality));
    let blob=await encode(file.type==='image/jpeg'?'image/jpeg':'image/png',.94);
    if(!blob||blob.size>3*MiB)blob=await encode('image/webp',.9);
    if(!blob||blob.size>4*MiB)throw Error('图片过大，请缩小尺寸。');
    return {name:file.name,url:await readURL(blob),bytes:blob.size,size:canvas.width+' × '+canvas.height};
  }
  async function openFile(file){
    const name=file.name;
    if(!file.size)throw Error('这份文件是空的。');
    if(file.size>8*MiB)throw Error('单份附件请控制在 8 MiB 以内。');
    if(/^image\/(png|jpeg|webp)$/.test(file.type)||/\.(png|jpe?g|webp)$/i.test(name))return picture(file);
    let text;
    if(/\.(docx|xlsx|pdf)$/i.test(name)){
      const data=(await readURL(file)).split(',')[1];
      const res=await req('/api/document',{name,data},AbortSignal.timeout(25000));
      const body=await res.json().catch(()=>({}));
      if(!res.ok||!body.text)throw Error(body.error||'文档解析不可用，请用新版启动器打开 JarvisHalo。');
      text=body.text;
    }else{
      if(!file.type.startsWith('text/')&&!docs.split(',').some(ext=>name.toLowerCase().endsWith(ext)))
        throw Error('请选择文档、文本、代码或 PNG、JPG、WebP 图片。');
      if(file.size>128000)throw Error('纯文本请控制在 3 万字以内。');
      const raw=await file.arrayBuffer();
      try{text=new TextDecoder('utf-8',{fatal:true}).decode(raw)}
      catch{throw Error('请将文本另存为 UTF-8 后再添加。')}
    }
    if(text.includes('\0')||!text.trim())throw Error('没有读到可用的文字。');
    if(text.length>30000)throw Error('单份正文超过 3 万字，请先摘选需要的部分。');
    return {name,text};
  }
  async function add(incoming){
    const picked=Array.from(incoming);
    if(!picked.length)return;
    if(reading||input.readOnly)return toast('请先等当前文件或语音输入结束。');
    if(picked.length+list().length>maxFiles)return toast('一次最多添加 6 份文件或图片。');
    const owner=contact;
    reading=true;
    form.setAttribute('aria-busy','true');
    try{
      const loaded=[];
      for(const file of picked){
        const item=await openFile(file);
        loaded.push(item);
        check([...list(),...loaded]);
      }
      if(owner!==contact)return toast('已切换会话，请在目标会话重新添加附件。');
      set([...list(),...loaded]);tab('home');input.focus();
      const reason=unsupported(attach);
      if(reason)toast(reason);
    }catch(e){
      toast((picked.length>1?'本批未添加。':'')+(e instanceof TypeError||e instanceof DOMException?'读取失败，请检查本机服务。':e.message));
    }finally{
      reading=false;form.removeAttribute('aria-busy');
    }
  }
  function unsupported(value){
    if(!list(value).some(f=>f.url))return '';
    const agent=Station.entry();
    if(agent.id==='dsh'||agent.images===false||agent.textOnly?.includes(Station.display()))
      return '当前模型仅支持文字。请在左栏切换到支持图片的 Codex 或 Claude Code 模型，附件会保留。';
    if(agent.images!==true)return '未检测到图片接口。请用新版启动器打开 JarvisHalo，再选择支持图片的模型。';
    return '';
  }
  function closeMenu(focus=false){
    menu.hidden=true;opener.setAttribute('aria-expanded','false');
    if(focus)opener.focus();
  }
  function toggle(){
    if(!menu.hidden)return closeMenu();
    if(input.readOnly)return toast('请先结束语音输入。');
    const rows=[['file','添加文件','文档、表格、文本与代码'],['photo','添加图片','PNG、JPG、WebP']];
    menu.innerHTML=rows.map(([sym,title,hint],i)=>
      '<button type="button" data-pick="'+i+'">'+icon(sym,20)+'<span>'+title+'<small>'+hint+'</small></span></button>').join('')+
      '<small>还可拖入文件，或按 Ctrl + V 粘贴截图</small>';
    menu.hidden=false;opener.setAttribute('aria-expanded','true');
    menu.querySelector('button').focus({preventScroll:true});
  }
  function resize(){
    if(!input.clientWidth)return;
    const top=input.scrollTop;
    input.style.height='auto';
    input.style.height=input.scrollHeight+'px';
    input.scrollTop=top;
    form.classList.toggle('expanded',input.clientHeight>38);
  }
  function init(){
    files=$('#file');form=$('#composer');tray=$('#fileLabel');preview=$('#file-preview');
    menu=$('#attach-menu');opener=$('[data-do=attach]');
    files.accept=docs+','+photos;
    files.addEventListener('change',()=>{const picked=Array.from(files.files);files.value='';add(picked)});
    menu.addEventListener('click',e=>{
      const pick=e.target.closest('[data-pick]');if(!pick)return;
      closeMenu(true);files.accept=pick.dataset.pick==='1'?photos:docs+','+photos;files.click();
    });
    menu.addEventListener('keydown',e=>{
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault();const rows=[...menu.querySelectorAll('button')];rows[1-rows.indexOf(e.target)]?.focus();
      }
    });
    const outside=e=>{if(!menu.hidden&&!menu.contains(e.target)&&!opener.contains(e.target))closeMenu()};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    document.addEventListener('keydown',e=>{
      if(!menu.hidden&&e.key==='Escape'){e.preventDefault();closeMenu(true)}
    },true);
    preview.addEventListener('close',()=>preview.replaceChildren());
    preview.addEventListener('click',e=>{if(e.target===preview)preview.close()});
    const available=()=>!$panel.open&&!preview.open&&home==='home'&&!Stage.active();
    document.addEventListener('paste',e=>{
      if(!available()||!e.clipboardData)return;
      if(!e.clipboardData.files.length){
        if(e.target===input&&input.value.length+e.clipboardData.getData('text/plain').length-
          (input.selectionEnd-input.selectionStart)>input.maxLength){
          e.preventDefault();toast('粘贴后会超过 32,000 字，已保留原草稿。请分段粘贴或添加文本文件。');
        }
        return;
      }
      e.preventDefault();add(e.clipboardData.files);
    });
    let dragTimer;
    const clear=()=>{clearTimeout(dragTimer);delete form.dataset.drag};
    document.addEventListener('dragover',e=>{
      if(!e.dataTransfer.types.includes('Files'))return;
      e.preventDefault();clear();
      if(!available()){e.dataTransfer.dropEffect='none';return}
      e.dataTransfer.dropEffect='copy';form.dataset.drag='true';dragTimer=setTimeout(clear,250);
    });
    document.addEventListener('drop',e=>{
      if(!e.dataTransfer.types.includes('Files'))return;
      e.preventDefault();clear();
      if(available())add(e.dataTransfer.files);
    });
    let width=0;
    new ResizeObserver(()=>{
      if(input.clientWidth!==width){width=input.clientWidth;resize()}
      $('.middle').style.setProperty('--lift',Math.max(0,form.offsetHeight-46)+'px');
    }).observe(form);
    window.addEventListener('resize',resize);
    resize();
  }
  return {init,set,append,toggle,show,resize,unsupported,list,busy:()=>reading,
    remove:i=>{set(list().filter((_,n)=>n!==Number(i)));input.focus()}};
})();
