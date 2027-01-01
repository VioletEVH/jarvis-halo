(() => {
  'use strict';

  const escape = text => String(text ?? '').replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const measured = n => Number.isFinite(n) && n >= 0;
  const percent = n => measured(n) && n <= 100;
  const pct = n => percent(n) ? n.toFixed(1) + '%' : '—';
  const count = n => measured(n) ? n.toLocaleString('zh-CN') : '—';
  const pad = n => String(n).padStart(2, '0');

  function moduleRow(act, sym, title, note, stats = {}) {
    let status = '', live = false, hint = '';
    if (act === 'engine') {
      live = !!stats.active;
      status = live ? '工作中' : stats.available ? '已安装' : '未检测';
      hint = title+' · '+note+'，点击选择客户端与模型';
    } else if (act === 'audio') {
      live = stats.voice === 'speaking' || stats.voice === 'listening';
      if (live) note = '语音与播报';
      status = stats.voice === 'speaking' ? '朗读中' : stats.voice === 'listening' ? '聆听中' :
        stats.sound ? '已开启' : '已关闭';
    } else if (act === 'tree') {
      status = count(stats.sessions) + ' 个会话';
    } else if (act === 'memory') {
      status = count(stats.memories) + ' 条记忆';
    }
    return `<button data-do="${escape(act)}" class="mod" type="button"${hint ? ' title="' + escape(hint) + '"' : ''}>
      <span class="instrument-mark">${window.icon(sym, 20)}</span><span class="instrument-body"><b>${escape(title)}</b><small>${escape(note)}</small></span>
      <span class="mod-detail${live ? ' mod-live' : ''}">${escape(status)}</span>${window.icon('right', 14)}</button>`;
  }

  function uptime(seconds) {
    if (!measured(seconds)) return '—';
    const days = Math.floor(seconds / 86400);
    return (days ? days + ' 天 ' : '') +
      [seconds / 3600 % 24, seconds / 60 % 60, seconds % 60].map(v => pad(Math.floor(v))).join(':');
  }

  function elapsed(ms) {
    if (ms < 100) return '&lt;0.1 s';
    if (ms < 59950) return (ms / 1000).toFixed(1) + ' s';
    const sec = Math.round(ms / 1000);
    return sec < 3600 ? Math.floor(sec / 60) + 'm ' + pad(sec % 60) + 's' :
      Math.floor(sec / 3600) + 'h ' + pad(Math.floor(sec / 60 % 60)) + 'm';
  }

  function sessionStats(turns, task) {
    if (!turns.length) return `<div class="session-start">
      <span>当前会话 <strong>0</strong> 轮</span>
      <button type="button" data-do="tree" aria-label="查看历史会话">${window.icon('history', 15)}历史</button>
      <button type="button" data-do="new">${window.icon('plus', 15)}新对话</button></div>`;
    let input = 0, output = 0, samples = 0, total = 0, timed = 0, done = 0;
    for (const turn of turns) {
      if (turn.status === 'done') done++;
      if (measured(turn.usage?.input) && measured(turn.usage?.output)) {
        input += turn.usage.input;
        output += turn.usage.output;
        samples++;
      }
      const end = turn.status === 'running' && task ? Date.now() : turn.end;
      if (measured(turn.at) && measured(end) && end >= turn.at) {
        total += end - turn.at;
        timed++;
      }
    }
    const field = (name, value, hint = '') =>
      `<span title="${escape(hint || name)}"><small>${name}</small><strong>${value}</strong></span>`;
    const measuredTurns = '，仅计入返回用量的 ' + samples + ' 轮';
    const usage = samples
      ? field('输入', count(input), '输入 ' + count(input) + ' tokens' + measuredTurns) +
        field('输出', count(output), '输出 ' + count(output) + ' tokens' + measuredTurns)
      : field('已完成', count(done));
    return `<div class="session-figures">${field('问答轮次', count(turns.length))}${usage}
      ${field('总用时', timed ? elapsed(total) : '—', '累计问答用时，已计时 ' + timed + ' 轮')}</div>`;
  }

  // X represents successive samples, not clock time. Preserve missing samples
  // as breaks; a new session with one measurement gets only an endpoint.
  function trace(samples, key) {
    const series = [];
    let segment = [];
    samples.forEach((row, index) => {
      const value = row?.[key];
      if (!percent(value)) {
        segment = [];
        return;
      }
      if (!segment.length) series.push(segment);
      const x = samples.length === 1 ? 260 : 4 + 256 * index / (samples.length - 1);
      segment.push([+x.toFixed(2), +(84 - value * .8).toFixed(2)]);
    });
    return series.map(points => {
      const [x, y] = points.at(-1);
      const path = points.length > 1
        ? `<polyline points="${points.join(' ')}" vector-effect="non-scaling-stroke"/>` : '';
      const mark = key === 'cpu' ? `<circle cx="${x}" cy="${y}" r="2.5"/>`
        : `<path d="M${x} ${y - 3}l3 3-3 3-3-3Z"/>`;
      return `<g class="trace-${key}">${path}${mark}</g>`;
    }).join('');
  }

  function plot(info, metrics) {
    if (!percent(info.cpu) && !percent(info.memory))
      return '<div class="plot-empty">等待本机数据</div>';
    const samples = metrics.length ? metrics : [info];
    const description = '最近 ' + samples.length + ' 次采样，纵轴 0 至 100%。CPU ' +
      pct(info.cpu) + '，内存 ' + pct(info.memory);
    return `<svg class="meter-plot" viewBox="0 0 264 88" preserveAspectRatio="none" role="img" aria-label="${description}">
      <title>${description}</title>
      <path class="plot-grid" d="M0 4H264M0 84H264"/>
      <path class="plot-grid plot-mid" d="M0 44H264M68 4V84M132 4V84M196 4V84"/>
      ${trace(samples, 'memory')}${trace(samples, 'cpu')}</svg>`;
  }

  function system(info, metrics) {
    const capacity = (used, total) => measured(used) && measured(total)
      ? `${used.toFixed(1)} <i>/</i> ${total.toFixed(1)} GB` : '—';
    const diskUsed = measured(info.disk_total_gb) && measured(info.disk_free_gb)
      ? info.disk_total_gb - info.disk_free_gb : null;
    const row = (name, value) => `<div><span>${name}</span><b>${value}</b></div>`;
    const disk = percent(info.disk) ? ' <small>' + Math.round(info.disk) + '%</small>' : '';
    return `<div class="meter-legend">
      <span class="trace-cpu">CPU<b>${pct(info.cpu)}</b></span>
      <span class="trace-memory">内存<b>${pct(info.memory)}</b></span></div>
      ${plot(info, metrics)}
      <div class="meter-list">
        ${row('已用内存', capacity(info.memory_used_gb, info.memory_total_gb))}
        ${row('系统盘' + disk, capacity(diskUsed, info.disk_total_gb))}
        ${row('开机时长', uptime(info.uptime))}
      </div>`;
  }

  function render(info = {}, metrics = [], turns = [], task = null) {
    const meter = document.getElementById('meter');
    const stats = document.getElementById('sessionStats');
    if (meter) meter.innerHTML = system(info, metrics);
    // In the empty state, keep focus on existing actions while polling.
    if (stats && (turns.length || !stats.querySelector('.session-start')))
      stats.innerHTML = sessionStats(turns, task);
  }

  window.Instruments = { moduleRow, sessionStats, render };
})();
