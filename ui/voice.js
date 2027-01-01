(() => {
  'use strict';

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  const Utterance = window.SpeechSynthesisUtterance;
  let current = null;

  const voice = window.Voice = {
    onState: null, onText: null, onError: null, onVoices: null,
    get state() { return current?.state || 'idle'; },
    get canListen() { return !!Recognition && window.isSecureContext !== false; },
    get canSpeak() { return !!(synth && Utterance); },
    listen, speak, stop, list
  };

  function fail(message) {
    voice.onError?.(message);
    return false;
  }

  // Retire the session before abort/cancel: a browser may dispatch callbacks immediately.
  function stop() {
    const job = current;
    if (!job) return;
    current = null;
    clearTimeout(job.timer);
    try {
      if (job.recognition) job.recognition.abort();
      else if (job.audio) release(job);
      else if(job.controller) job.controller.abort();
      else synth.cancel();
    } catch { /* The underlying service may have already closed. */ }
    voice.onState?.('idle');
  }

  function finish(job, error, text) {
    if (current !== job) return;
    current = null;
    clearTimeout(job.timer);
    if (job.audio) release(job);
    voice.onState?.('idle');
    if (error) fail(error);
    else if (text) voice.onText?.(text, true);
  }

  const errors = {
    'not-allowed': '麦克风未获授权。请允许此页面使用麦克风，或改用键盘输入。',
    'service-not-allowed': '浏览器没有开放语音识别服务，请改用键盘输入。',
    'audio-capture': '无法使用麦克风，请检查输入设备和系统麦克风权限。',
    'no-speech': '没有听到说话声，请靠近麦克风再试一次。',
    'network': '语音识别服务连接失败，请检查网络或改用键盘输入。',
    'language-not-supported': '识别服务不支持当前语言，请改用键盘输入。',
    'aborted': '语音识别已中断，内容未发送。'
  };

  function listen() {
    stop();
    if (!Recognition) return fail('此浏览器不支持语音识别，请在 Chrome 或 Edge 中打开。');
    if (!voice.canListen) return fail('请通过 HTTPS 或 localhost 打开此页面后再使用麦克风。');
    const job = { state: 'listening' };
    try {
      const rec = job.recognition = new Recognition();
      rec.lang = I18n.tag;
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onresult = event => {
        if (current !== job) return;
        const results = Array.from(event.results);
        const text = results.map(row => row[0]?.transcript || '').join('').trim();
        if (!results.length || !results.every(row => row.isFinal)) {
          voice.onText?.(text, false);
          return;
        }
        // A single-shot recognizer ends automatically. Never promote a partial to a command.
        finish(job, text ? null : errors['no-speech'], text);
      };
      rec.onerror = event => finish(job, errors[event.error] || '语音识别失败，请重试或改用键盘输入。');
      rec.onnomatch = rec.onend = () => finish(job, '没听清完整指令，内容未发送。请再说一次。');
      current = job;
      rec.start();
    } catch (error) {
      current = null;
      return fail(['NotAllowedError', 'SecurityError'].includes(error.name)
        ? errors['not-allowed'] : '语音识别无法启动，请检查麦克风是否可用。');
    }
    if (current === job) voice.onState?.('listening');
    return true;
  }

  const chinese = v => /^(zh|cmn|yue)(-|_|$)/i.test(v.lang);
  // Unknown providers must be explicitly chosen, including browsers that
  // mark a named Online voice as local. Never use an implicit browser voice.
  const localVoice = v => v.localService === true && !/online|在线|\bgoogle\b/i.test(v.name);
  function rank(v) {
    const language = matchesLanguage(v) ? 0 : chinese(v) ? 16 : 32;
    const natural = /natural|neural|自然|神经/i.test(v.name);
    const popular = /xiaoxiao|晓晓/i.test(v.name) ? 0 : /yunxi|云希/i.test(v.name) ? 1 : 2;
    return language + (localVoice(v) ? 0 : 7) + (natural ? popular : 4) + (v.default ? 0 : 1);
  }
  function list() {
    return Array.from(synth?.getVoices() || []).sort((a, b) => rank(a) - rank(b));
  }
  voice.choices = source => list().filter(v => source === 'local' ? localVoice(v) : !localVoice(v));
  voice.chinese = chinese;
  function matchesLanguage(v){
    return I18n.speech==='zh'?chinese(v):v.lang.toLowerCase().startsWith(I18n.speech);
  }
  voice.matchesLanguage=matchesLanguage;

  // Keep each utterance short. Prefer sentence and clause breaks to splitting a word.
  function phrases(text, limit = 82) {
    const parts = [];
    for (const sentence of text.split(/(?<=[。！？!?；;])|(?<=\.)\s+|[\r\n]+/u)) {
      const chars = Array.from(sentence.trim());
      let start = 0;
      while (start < chars.length) {
        let end = Math.min(start + limit, chars.length);
        if (end < chars.length) {
          for (let i = end; i > start + Math.min(20, Math.floor(limit / 2)); i--) {
            if (/[，、,：:\s]/u.test(chars[i - 1])) { end = i; break; }
          }
        }
        const part = chars.slice(start, end).join('').trim();
        if (part) parts.push(part);
        start = end;
      }
    }
    return parts;
  }

  function release(job) {
    job.controller?.abort();
    job.audio.onended = job.audio.onerror = null;
    job.audio.pause();
    job.audio.removeAttribute('src');
    if (job.url) URL.revokeObjectURL(job.url);
  }

  function sourceOf(text, target) {
    if (/[가-힣]/.test(text)) return 'ko';
    if (/[ぁ-ヿ]/.test(text)) return 'ja';
    if (/\p{Script=Han}/u.test(text)) return 'zh';
    return /[a-z]{2,}/i.test(text) ? 'en' : target;
  }
  async function translated(batch,target,signal) {
    const response=await fetch('/api/speech-translation',{
      method:'POST',signal,headers:{'Content-Type':'application/json','X-Jarvis':'1'},
      body:JSON.stringify({lines:batch,target})
    });
    if(!response.ok)throw Error('translation');
    const {lines}=await response.json();
    if(!Array.isArray(lines)||lines.length!==batch.length||lines.some(s=>typeof s!=='string'||!s.trim()))throw Error('translation');
    // Never fall back to reading the original if translation returned the wrong script.
    if(lines.some(s=>wrongScript(s,target)))throw Error('translation');
    return lines;
  }
  function wrongScript(text,target){
    if(target==='en')return /[\p{Script=Han}ぁ-ヿ가-힣]/u.test(text);
    if(target==='zh')return /[ぁ-ヿ가-힣]/u.test(text);
    if(target==='ja')return /[가-힣]/u.test(text);
    return /[ぁ-ヿ]/u.test(text)||(/\p{Script=Han}/u.test(text)&&!/[가-힣]/.test(text));
  }
  function speakService(text, options) {
    const choice = options.narrator;
    const offline = choice.endpoint === 'zipvoice-local-v1';
    const target=I18n.speech;
    const limit = target==='en' ? 80 : target==='ko'?42:26;
    const parts = [];
    const queue=phrases(text, 160).filter(s=>/[\p{L}\p{N}]/u.test(s));
    if (!queue.length) return fail('没有可朗读的文字。');
    const job = {state:'speaking', audio:new Audio(), controller:new AbortController()};
    function append(line){
      for(const phrase of phrases(line,offline?limit:450)){
        if (!/[\p{L}\p{N}]/u.test(phrase)) continue;
        const prev=parts.at(-1);
        if(prev && prev.length+phrase.length < (offline?limit:800)) parts[parts.length-1]+=' '+phrase;
        else parts.push(phrase);
      }
    }
    async function fill(){
      // Translate complete sentences before splitting to the TTS engine's limit.
      while (!parts.length && queue.length){
        const line=queue.shift(), lang=sourceOf(line,target);
        if(lang===target || (options.pretranslated&&!wrongScript(line,target)))append(line);
        else {
          const batch=[{text:line,lang}];
          while(batch.length<3 && queue.length && sourceOf(queue[0],target)===lang)
            batch.push({text:queue.shift(),lang});
          const lines=await translated(batch,target,job.controller.signal);
          lines.forEach(append);
        }
      }
    }
    const more=()=>parts.length||queue.length;
    // Resolve errors into values so a cancelled look-ahead cannot reject unobserved.
    async function request() {
      try {
        await fill();
        if(!parts.length)return {error:'没有可朗读的文字。'};
        const response = await fetch('/api/narrate', {
          method:'POST', headers:{'Content-Type':'application/json','X-Jarvis':'1'},
          signal:job.controller.signal,
          body:JSON.stringify({voice:choice.id, endpoint:choice.endpoint, allow:true,lang:target,
            text:parts.shift(), rate:Math.max(.6,Math.min(1.7,Number(options.rate)||1))})
        });
        if (!response.ok || !response.headers.get('Content-Type')?.startsWith('audio/')) {
          const data = await response.json().catch(() => ({}));
          return {error:data.error || '合成失败，请检查语音服务。'};
        }
        return {blob:await response.blob()};
      } catch (err) {
        if(err.message==='translation')return {error:I18n.t('本机翻译暂时不可用。')};
        return {error:'语音服务不可用，请检查配置或改用本机音色。'};
      }
    }
    const pending = [];
    let preparing = false;
    function prepare() {
      // Serial synthesis on one CPU. Keep at most two phrases ahead of playback.
      if (!offline || preparing || current !== job || !more() || pending.length >= 2) return;
      preparing = true;
      const item = request();
      pending.push(item);
      item.then(result => {
        if (result.error) return;
        preparing = false;
        prepare();
      });
    }
    const next = async () => {
      if (current !== job) return;
      clearTimeout(job.timer);
      if (!pending.length && !more()) return finish(job);
      try {
        job.timer = setTimeout(() => finish(job, '合成超时，请检查语音服务。'), offline ? 60000 : 30000);
        const item = pending.shift();
        const {blob,error} = await (item || request());
        if (current !== job) return;
        if (error) return finish(job,error);
        clearTimeout(job.timer);
        if (job.url) URL.revokeObjectURL(job.url);
        job.audio.src = job.url = URL.createObjectURL(blob);
        job.timer = setTimeout(() => finish(job, '朗读超时，请重新试听。'), 600000);
        await job.audio.play();
        prepare();
      } catch (err) {
        finish(job, err.name === 'NotAllowedError' ? '浏览器暂停了自动朗读，请点击朗读按钮。' :
          '语音服务不可用，请检查配置或改用本机音色。');
      }
    };
    job.audio.onended = next;
    job.audio.onerror = () => finish(job, '音频无法播放，请检查语音服务的 MP3 输出。');
    current = job;
    voice.onState?.('speaking');
    next();
    return true;
  }

  function speak(text, options = {}) {
    stop();
    const selectedSource = options.narrator;
    const speech = String(text ?? '').replace(/[\r\n]+/g, '\n');
    if (selectedSource?.source === 'service' && selectedSource.allow === true) {
      return speakService(speech, options);
    }
    if (!voice.canSpeak) return fail('此浏览器不支持语音朗读。');
    const sentences=phrases(speech,160);
    if(sentences.some(s=>options.pretranslated?wrongScript(s,I18n.speech):sourceOf(s,I18n.speech)!==I18n.speech)){
      const waiting=current={state:'speaking',controller:new AbortController()};
      voice.onState?.('speaking');
      (async()=>{
        const output=[], target=I18n.speech;
        while(sentences.length){
          const lines=sentences.splice(0,5).map(text=>({text,lang:sourceOf(text,target)}));
          output.push(...await translated(lines,target,waiting.controller.signal));
        }
        if(current===waiting)speak(output.join(' '),{...options,pretranslated:true});
      })().catch(()=>finish(waiting,'本机翻译暂时不可用。'));
      return true;
    }
    const parts = phrases(speech);
    if (!parts.length) return fail('没有可朗读的文字。');
    const remote = selectedSource?.source === 'online' && selectedSource.allow === true;
    const voices = voice.choices(remote ? 'online' : 'local');
    const id = remote ? selectedSource.id : (options.voice?.voiceURI || options.voice);
    const selected = voices.find(v => matchesLanguage(v)&&(v.voiceURI === id || v.name === id)) || voices.find(matchesLanguage);
    if (!selected) return fail(remote ? '选中的在线音色暂不可用，请重新选择或改用本机。' :
      '本机没有当前语言的音色，请在语音设置中切换音色来源。');
    const rate = Math.max(0.5, Math.min(2, Number(options.rate) || 1));
    const job = { state: 'speaking', index: 0 };
    current = job;

    function readNext() {
      if (current !== job) return false;
      if (job.index === parts.length) return finish(job);
      try {
        const line = job.line = new Utterance(parts[job.index++]);
        line.lang = selected.lang || 'zh-CN';
        line.voice = selected;
        line.rate = rate;
        line.onend = () => {
          if (current !== job || job.line !== line) return;
          clearTimeout(job.timer);
          readNext();
        };
        line.onerror = event => {
          if (current !== job || job.line !== line) return;
          finish(job, event.error === 'not-allowed'
            ? '浏览器暂停了自动朗读，请点击朗读按钮。'
            : '语音朗读中断，请换一个可用的音色再试。');
        };
        job.timer = setTimeout(() => {
          if (current !== job || job.line !== line) return;
          stop();
          fail('朗读服务长时间没有响应，请换一个音色再试。');
        }, 90000);
        synth.speak(line);
        return true;
      } catch {
        finish(job, '朗读无法启动，请检查系统语音设置。');
        return false;
      }
    }
    const started = readNext();
    if (current === job) voice.onState?.('speaking');
    return started;
  }

  synth?.addEventListener?.('voiceschanged', () => voice.onVoices?.());
  window.addEventListener('pagehide', stop);
})();
