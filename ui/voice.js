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
      else synth.cancel();
    } catch { /* The underlying service may have already closed. */ }
    voice.onState?.('idle');
  }

  function finish(job, error, text) {
    if (current !== job) return;
    current = null;
    clearTimeout(job.timer);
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
    'language-not-supported': '当前识别服务不支持普通话，请改用键盘输入。',
    'aborted': '语音识别已中断，内容未发送。'
  };

  function listen() {
    stop();
    if (!Recognition) return fail('此浏览器不支持语音识别，请在 Chrome 或 Edge 中打开。');
    if (!voice.canListen) return fail('请通过 HTTPS 或 localhost 打开此页面后再使用麦克风。');
    const job = { state: 'listening' };
    try {
      const rec = job.recognition = new Recognition();
      rec.lang = 'zh-CN';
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
  function rank(v) {
    const language = /^(zh[-_](CN|Hans)|cmn)/i.test(v.lang) ? 0 : chinese(v) ? 4 : 8;
    return language + (v.default ? 0 : 2) + (v.localService ? 0 : 1);
  }
  function list() {
    return Array.from(synth?.getVoices() || []).sort((a, b) => rank(a) - rank(b));
  }

  // Keep each utterance short. Prefer sentence and clause breaks to splitting a word.
  function phrases(text) {
    const parts = [];
    for (const sentence of text.split(/(?<=[。！？!?；;])|(?<=\.)\s+|[\r\n]+/u)) {
      const chars = Array.from(sentence.trim());
      let start = 0;
      while (start < chars.length) {
        let end = Math.min(start + 64, chars.length);
        if (end < chars.length) {
          for (let i = end; i > start + 20; i--) {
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

  function speak(text, options = {}) {
    stop();
    if (!voice.canSpeak) return fail('此浏览器不支持语音朗读。');
    const parts = phrases(String(text ?? ''));
    if (!parts.length) return fail('没有可朗读的文字。');
    const voices = list();
    const id = options.voice?.voiceURI || options.voice;
    const selected = voices.find(v => v.voiceURI === id || v.name === id) || voices.find(chinese);
    const rate = Math.max(0.5, Math.min(2, Number(options.rate) || 1));
    const job = { state: 'speaking', index: 0 };
    current = job;

    function readNext() {
      if (current !== job) return false;
      if (job.index === parts.length) return finish(job);
      try {
        const line = job.line = new Utterance(parts[job.index++]);
        line.lang = selected?.lang || 'zh-CN';
        if (selected) line.voice = selected;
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
