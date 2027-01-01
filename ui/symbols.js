(() => {
  'use strict';

  const symbols = {
    profile: '<circle cx="12" cy="7.4" r="4"/><path d="M3.5 20.5c.35-4.75 4-6.1 8.5-6.1s8.15 1.35 8.5 6.1"/>',
    sliders: '<path d="M3 5.5h3m4 0h11M3 12h11m4 0h3M3 18.5h5m4 0h9"/><circle cx="8" cy="5.5" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18.5" r="2"/>',
    focus: '<path d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8m8 0h2.5A2.5 2.5 0 0 1 21 5.5V8m0 8v2.5a2.5 2.5 0 0 1-2.5 2.5H16m-8 0H5.5A2.5 2.5 0 0 1 3 18.5V16"/><circle cx="12" cy="12" r="4"/>',
    unfocus: '<path d="M8 3v3.5A1.5 1.5 0 0 1 6.5 8H3m18 0h-3.5A1.5 1.5 0 0 1 16 6.5V3m0 18v-3.5a1.5 1.5 0 0 1 1.5-1.5H21M3 16h3.5A1.5 1.5 0 0 1 8 17.5V21"/><circle cx="12" cy="12" r="2"/>',
    full: '<path d="M3 9V4.5A1.5 1.5 0 0 1 4.5 3H9m6 0h4.5A1.5 1.5 0 0 1 21 4.5V9m0 6v4.5a1.5 1.5 0 0 1-1.5 1.5H15m-6 0H4.5A1.5 1.5 0 0 1 3 19.5V15"/>',
    exit: '<path d="M3 9h4.5A1.5 1.5 0 0 0 9 7.5V3m6 0v4.5A1.5 1.5 0 0 0 16.5 9H21m0 6h-4.5a1.5 1.5 0 0 0-1.5 1.5V21m-6 0v-4.5A1.5 1.5 0 0 0 7.5 15H3"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    open: '<path d="M5 19 18.5 5.5M7.5 5.5h11v11"/>',
    plus: '<path d="M12 4v16M4 12h16"/>',
    mic: '<rect x="8.5" y="2" width="7" height="13" rx="3.5"/><path d="M5 10.5v1a7 7 0 0 0 14 0v-1M12 18.5V22"/>',
    up: '<path d="M12 20V4m-7 7 7-7 7 7"/>',
    back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
    x: '<path d="M5.5 5.5 18.5 18.5m0-13-13 13"/>',
    down: '<path d="m5.5 9 6.5 6.5L18.5 9"/>',
    right: '<path d="m9 5.5 6.5 6.5L9 18.5"/>',
    refresh: '<path d="M20.5 4v5.5H15M3.5 20v-5.5H9M20.3 9.2A8.7 8.7 0 0 0 4.6 7.4m-.9 7.4a8.7 8.7 0 0 0 15.7 1.8"/>',
    play: '<path d="M6 5.4c0-1.4 1.48-2.26 2.69-1.56l11.05 6.6a1.81 1.81 0 0 1 0 3.12l-11.05 6.6A1.79 1.79 0 0 1 6 18.6Z"/>',
    pause: '<rect x="5.5" y="4" width="4.25" height="16" rx="1.25"/><rect x="14.25" y="4" width="4.25" height="16" rx="1.25"/>',
    stop: '<rect x="4.5" y="4.5" width="15" height="15" rx="3"/>',
    send: '<path d="M21.5 3.7 16 20.6a1 1 0 0 1-1.89.06L10.6 13.4 3.3 9.9a1 1 0 0 1 .1-1.9l16.9-5.5a.96.96 0 0 1 1.2 1.2ZM10.6 13.4 21 3"/>',
    volume: '<path d="M3.5 8.5h3L11 4.8a.9.9 0 0 1 1.5.7v13a.9.9 0 0 1-1.5.7l-4.5-3.7h-3A1.5 1.5 0 0 1 2 14v-4a1.5 1.5 0 0 1 1.5-1.5ZM16 8.5a5 5 0 0 1 0 7M19 5.5a9.25 9.25 0 0 1 0 13"/>',
    mute: '<path d="M3.5 8.5h3L11 4.8a.9.9 0 0 1 1.5.7v13a.9.9 0 0 1-1.5.7l-4.5-3.7h-3A1.5 1.5 0 0 1 2 14v-4a1.5 1.5 0 0 1 1.5-1.5ZM16.5 9.5l5 5m0-5-5 5"/>',
    headphones: '<path d="M3 16.5V12a9 9 0 0 1 18 0v4.5"/><rect x="3" y="12.5" width="5" height="8" rx="2"/><rect x="16" y="12.5" width="5" height="8" rx="2"/>',
    codex: '<path d="M12 2.75c7.4 0 9.25 1.85 9.25 9.25s-1.85 9.25-9.25 9.25S2.75 19.4 2.75 12 4.6 2.75 12 2.75ZM7.4 8.6l3.4 3.4-3.4 3.4m5.3 0h4"/>',
    audio: '<path d="M2.5 10v4m3.8-7v10m3.8-14v18m3.8-13v8m3.8-11v14m3.8-9v4"/>',
    tree: '<rect x="9" y="2.5" width="6" height="5" rx="1.5"/><rect x="2.5" y="16" width="6" height="5.5" rx="1.5"/><rect x="15.5" y="16" width="6" height="5.5" rx="1.5"/><path d="M12 7.5v4m-6.5 4.5v-2.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2V16"/>',
    memory: '<path d="m2.75 7.2 8.45-4.3a1.8 1.8 0 0 1 1.6 0l8.45 4.3a.6.6 0 0 1 0 1.1l-8.45 4.3a1.8 1.8 0 0 1-1.6 0L2.75 8.3a.6.6 0 0 1 0-1.1ZM2.5 12l8.7 4.45a1.8 1.8 0 0 0 1.6 0L21.5 12m-19 4.25 8.7 4.45a1.8 1.8 0 0 0 1.6 0l8.7-4.45"/>',
    chip: '<rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M7.5 2v5m9-5v5M3 10h18M7.5 14h.1m4.4 0h.1m4.4 0h.1m-9.1 3.5h.1m4.4 0h.1"/>',
    sun: '<circle cx="12" cy="12" r="4.25"/><path d="M12 2v2.5m0 15V22M2 12h2.5m15 0H22M5 5l1.75 1.75m10.5 10.5L19 19M5 19l1.75-1.75m10.5-10.5L19 5"/>',
    moon: '<path d="M20.9 14.2a9.12 9.12 0 1 1-11.1-11A7.6 7.6 0 0 0 20.9 14.2Z"/>',
    cloud: '<path d="M7.5 18.5H17a5 5 0 0 0 .6-9.96 6.5 6.5 0 0 0-12.35 1.2A4.5 4.5 0 0 0 7.5 18.5Z"/>',
    spark: '<path d="M10 4.5c1.35 6.2 2.3 7.15 8.5 8.5-6.2 1.35-7.15 2.3-8.5 8.5C8.65 15.3 7.7 14.35 1.5 13 7.7 11.65 8.65 10.7 10 4.5ZM19 2v6m-3-3h6"/>',
    book: '<path d="M12 6.2C9.6 4.5 6.1 4 2.5 4.8v14c3.6-.8 7.1-.3 9.5 1.4 2.4-1.7 5.9-2.2 9.5-1.4v-14C17.9 4 14.4 4.5 12 6.2Zm0 0v14"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M5 16a2.5 2.5 0 0 1-2-2.5v-8A2.5 2.5 0 0 1 5.5 3h8A2.5 2.5 0 0 1 16 5"/>',
    check: '<path d="m4 12 5.25 5.25L20 6.5"/>',
    clock: '<circle cx="12" cy="12" r="9.25"/><path d="M12 6.5V12l3.8 2.3"/>',
    file: '<path d="M13.5 2.5H7A2.5 2.5 0 0 0 4.5 5v14A2.5 2.5 0 0 0 7 21.5h10a2.5 2.5 0 0 0 2.5-2.5V8.5Zm0 0v4a2 2 0 0 0 2 2h4M8.5 13h7m-7 4H13"/>',
    trash: '<path d="M3 6h18M9 6V4a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 4v2M5.5 6l.8 13a2.5 2.5 0 0 0 2.5 2.4h6.4a2.5 2.5 0 0 0 2.5-2.4l.8-13M10 10v7m4-7v7"/>',
    monitor: '<rect x="2" y="3.5" width="20" height="13.5" rx="2.5"/><path d="M12 17v3.5m-4 0h8"/>',
    history: '<path d="M2.5 4v5h5M3 9a9.25 9.25 0 1 1 .3 7M12 7v5l3.5 2.25"/>',
    globe: '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.25" ry="9.5"/><path d="M2.5 12h19"/>',
    search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
    orbit: '<circle cx="12" cy="12" r="6.5"/><ellipse cx="12" cy="12" rx="11.5" ry="3.7" transform="rotate(-32 12 12)"/>',
    edit: '<path d="m14.5 5.5 4 4M3 21l4.8-.95L20.1 7.7a2.83 2.83 0 0 0-4-4L3.95 16.2Z"/>',
    radio: '<circle cx="12" cy="12" r="2"/><path d="M8 7.5a6 6 0 0 0 0 9m8-9a6 6 0 0 1 0 9M5 4.8a10 10 0 0 0 0 14.4M19 4.8a10 10 0 0 1 0 14.4"/>',
    news: '<path d="M20 20.5H5a2.5 2.5 0 0 1-2.5-2.5V4.5a1 1 0 0 1 1-1H17a1 1 0 0 1 1 1v14a2 2 0 0 0 4 0V8h-4M6.5 8h7.5m-7.5 4h7.5m-7.5 4H11"/>',
    bolt: '<path d="M13.6 2 4.2 13.3a.75.75 0 0 0 .6 1.2h6.3L10 22l9.8-11.4a.75.75 0 0 0-.6-1.2h-6.5Z"/>',
    arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
    circle: '<circle cx="12" cy="12" r="9.25"/>',
    attach: '<path d="m20.5 10.5-9.4 9.4a5.3 5.3 0 0 1-7.5-7.5L13 3a3.55 3.55 0 0 1 5 5l-9.4 9.4a1.77 1.77 0 0 1-2.5-2.5L15 6"/>',
    wind: '<path d="M3 8h9a3 3 0 1 0-3-3m-7 7h17a2.75 2.75 0 1 0-2.75-2.75M5 16h9a3 3 0 1 1-3 3"/>',
    bell: '<path d="M18.5 9a6.5 6.5 0 0 0-13 0c0 4.2-1.2 5.5-2.1 6.9a1 1 0 0 0 .85 1.6h15.5a1 1 0 0 0 .85-1.6c-.9-1.4-2.1-2.7-2.1-6.9ZM9.5 20.5a3 3 0 0 0 5 0"/>',
    pin: '<path d="m14.5 2 7.5 7.5m-8.5-6.4L8.8 9.5l-3.2.3L4 11.5l8.5 8.5 1.7-1.6.3-3.2 6.4-4.7M8.25 15.75 2.5 21.5"/>',
    loader: '<path d="M21 12a9 9 0 1 1-9-9"/>',
    more: '<circle cx="5" cy="12" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="19" cy="12" r=".9"/>',
    heart: '<path d="M12 20.8C9.7 19 2 14 2 8.7A5.25 5.25 0 0 1 12 6.4a5.25 5.25 0 0 1 10 2.3c0 5.3-7.7 10.3-10 12.1Z"/>'
  };

  window.icon = (name, size = 18) => {
    const shape = Object.prototype.hasOwnProperty.call(symbols, name) ? symbols[name] : symbols.circle;
    const edge = Number.isFinite(+size) && +size > 0 ? +size : 18;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${edge}" height="${edge}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${shape}</svg>`;
  };
})();
