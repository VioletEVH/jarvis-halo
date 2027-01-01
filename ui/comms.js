// Compact and expanded views share one status model. Only clicks can open a channel.
window.Comms = (() => {
  const clients = {wechat:'微信', qq:'QQ'};
  const web = {messages:'https://x.com/i/chat', feed:'https://x.com/home'};
  const pending = new Set();
  let notified = false;
  const visibleClient = key => info.apps.find(app =>
    (key === 'wechat' ? /^(微信|wechat|weixin)$/i : /^qq(nt)?$/i).test(app.name));

  function client(key) {
    const state = info.communications?.[key];
    const visible = visibleClient(key);
    const running = visible || state?.running;
    const count = state?.unread;
    let tone = 'idle', text, action = '打开';
    if (running) {
      action = visible ? '切换' : '唤起';
      tone = 'live';
      text = visible?.active ? '前台运行' : visible?.minimized ? '已最小化' : visible ? '运行中' : '后台运行';
      if (Number.isSafeInteger(count) && count >= 0) {
        text = count ? `${count} 条未读` : '暂无未读';
        if (count) tone = 'unread';
      }
    } else if (!connected) {
      text = '本机服务未连接';
    } else if (!state) {
      text = '状态不可用';
    } else if (state.installed && state.running === false) {
      text = '已安装，未开启';
    } else {
      text = state.running == null ? '运行状态未知' : '未找到客户端';
    }
    if (pending.has(key)) text=action==='打开'?'正在启动…':'正在唤起…';
    return {name:clients[key], text, tone, action};
  }

  function indicator(tone) {
    return `<i aria-hidden="true" class="comm-mark ${tone}"></i>`;
  }

  function localRow(key, full) {
    const {name, text, tone, action} = client(key);
    const label = `${action}${name}，${text}`;
    return `<button type="button" class="comm-local ${tone}" data-do="comm:${key}" data-arg="chat"
        aria-label="${label}" title="${label}"${pending.has(key) ? ' aria-busy="true"' : ''}>
      ${indicator(tone)}<strong>${name}</strong><span class="comm-state">${text}</span>
      ${full ? `<span class="comm-go">${action}</span>` : ''}${icon('open',14)}</button>`;
  }

  function webButton(key) {
    const text = key === 'messages' ? '私信' : '动态';
    const body = `${text}${icon('open',13)}`;
    const label = `aria-label="打开 X ${text}" title="打开 X ${text}"`;
    if (!info.communications) {
      return `<a href="${web[key]}" target="_blank" rel="noopener noreferrer" ${label}>${body}</a>`;
    }
    return `<button type="button" data-do="comm:x" data-arg="${key}" ${label}>${body}</button>`;
  }

  function rows(full) {
    const x = info.communications?.x;
    const status = x?.running ? '客户端运行中' : x?.installed ? '已安装' : '网页版';
    return `${localRow('wechat',full)}${localRow('qq',full)}
      <div class="comm-web">${indicator('web')}<strong>X</strong>
        <span class="comm-state">${status}</span>
        <div class="comm-targets">${webButton('messages')}${webButton('feed')}</div>
      </div>`;
  }

  function summary() {
    return `<div class="comm-compact">${rows(false)}</div>`;
  }

  function others() {
    const apps = info.apps.filter(app =>
      !/^(微信|wechat|weixin|qq(nt)?|twitter)$/i.test(app.name) && Number.isSafeInteger(app.pid));
    const buttons = apps.map(app => `<button type="button" data-do="focusApp" data-arg="${app.pid}">
      <span class="ellipsis">${esc(app.name)}</span><small>${app.active ? '前台' :
        app.minimized ? '已最小化' : app.windows > 1 ? app.windows + ' 个窗口' : ''}</small>
      ${icon('right',14)}</button>`).join('');
    return `<summary>切换其他应用 <span>${apps.length}</span>${icon('down',15)}</summary>
      ${buttons || '<div class="muted">暂无可切换的窗口。</div>'}`;
  }

  function html() {
    return `<div class="comm-detail">
      <div class="comm-list">${rows(true)}</div>
      <p class="comm-note">切回微信或 QQ 时，若能确认只有一个未读会话，将尝试选中它。其他情况请在应用内选择。X 的登录状态请在网页查看。</p>
      <details class="comm-others">${others()}</details>
    </div>`;
  }

  // A newly foregrounded app should not close the disclosure or steal keyboard focus.
  function update(selector, render) {
    const node = document.querySelector(selector);
    if (!node) return;
    const content = render();
    if (node._commContent === content) return;
    const focus = node.contains(document.activeElement) ? document.activeElement : null;
    node.innerHTML = content;
    node._commContent = content;
    if (focus) {
      const replacement = [...node.querySelectorAll('button,a,summary')].find(b =>
        b.tagName === focus.tagName && b.dataset.do === focus.dataset.do &&
        b.dataset.arg === focus.dataset.arg && b.href === focus.href);
      (replacement || node.querySelector('summary'))?.focus({preventScroll:true});
    }
  }

  function sync() {
    if (info.service?.alternate) {
      const badge=document.querySelector('#link span');
      if (badge) {
        badge.textContent='备用';
        badge.title='当前端口 '+location.port+'，会话和偏好与原窗口分开。可在 TREE → 本地会话查看恢复方法。';
      }
      if (!notified) {
        notified=true;
        toast('旧窗口已保留。备用窗口的会话和偏好单独保存，返回原窗口的方法见 TREE → 本地会话。');
      }
    }
    update('#appItems', summary);
    update('#inside .comm-list', () => rows(true));
    update('#inside .comm-others', others);
  }

  async function handle(action, target, button) {
    const channel = action.slice(5);
    if (pending.has(channel)) return;
    pending.add(channel);
    button?.setAttribute('aria-busy','true');
    sync();
    try {
      if (!info.communications) {
        const app = visibleClient(channel);
        if (!app) return toast(connected ? '请启动 JarvisHalo 的本机服务。' : '本机服务未连接。');
        const result = await post('/api/focus',{pid:app.pid});
        if (!result.ok) toast('请从任务栏切换到该应用。');
        return;
      }
      const result = await post('/api/communication',{channel,target});
      if (!result.ok && !info.service?.version) toast('当前是旧版服务。请双击新版「启动 JarvisHalo.cmd」再打开应用，旧窗口会保留。');
      else if (result.message) toast(result.message);
      else if (!result.ok) toast('未能打开，请在应用内查看。');
    } catch {
      toast(connected && !info.service?.version ? '请双击新版「启动 JarvisHalo.cmd」打开新版窗口。' : '本机服务暂时不可用。');
    } finally {
      pending.delete(channel);
      button?.removeAttribute('aria-busy');
      sync();
    }
  }

  return {summary, html, handle, sync};
})();
