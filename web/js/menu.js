/* Terminal-style settings menu (tray icon / Alt+X). Keyboard: arrows, Enter, Esc. Mouse works too. */
(function () {
  'use strict';
  const host = window.menuHost, K = window.PondKeys, W = 66; // inner width in columns
  const $list = document.getElementById('list'), $top = document.getElementById('top'), $foot = document.getElementById('foot');
  let S = null, sel = 1, applySel = {}, capture = null, confirmId = null, confirmT = 0, msg = '', msgT = 0;
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const pad = (t, n) => (t.length >= n ? t.slice(0, n) : t + ' '.repeat(n - t.length));

  const HEALTH = [['DO', 'Oxygen', 'mg/L', 1], ['TAN', 'Ammonia', 'ppm', 2], ['NO2', 'Nitrite', 'ppm', 2], ['NO3', 'Nitrate', 'ppm', 0], ['pH', 'pH', '', 1], ['KH', 'KH', 'dKH', 1], ['temp', 'Temperature', 'C', 1], ['algae', 'Algae', '%', 0], ['level', 'Water level', '%', 0], ['bact', 'Filter bacteria', '%', 0]];
  const items = () => {
    const isMac = /Mac/.test(navigator.platform), linux = S && S.platform === 'linux';
    const L = [
      { h: 'POND' },
      { t: 'choice', k: 'renderMode', l: 'Render style', o: [['ascii', 'ASCII'], ['pixel', 'pixel art']] },
      { t: 'range', k: 'pixelSize', l: 'Pixel size (pixel art)', min: 2, max: 8, step: 1, f: (v) => v + 'px' },
      { t: 'choice', k: 'theme', l: 'Time of day', o: [['auto', 'auto (clock)'], ['day', 'day'], ['dusk', 'dusk'], ['night', 'night']] },
      { t: 'range', k: 'fontSize', l: 'Glyph size (ASCII)', min: 9, max: 24, step: 1, f: (v) => v + 'px' },
      { t: 'range', k: 'fishSpeed', l: 'Fish speed', min: 0.3, max: 2.5, step: 0.05, f: (v) => v.toFixed(2) + 'x' },
      { t: 'range', k: 'waterActivity', l: 'Water motion', min: 0, max: 2.5, step: 0.05, f: (v) => v.toFixed(2) + 'x' },
      { t: 'choice', k: 'fps', l: 'Frame rate', o: [[60, '60 fps'], [30, '30 fps (battery)'], [20, '20 fps (low power)']] },
      { t: 'toggle', k: 'ecosystem', l: 'Living ecosystem' },
      { t: 'toggle', k: 'shadows', l: 'Fish shadows' },
      { t: 'toggle', k: 'wakes', l: 'Surface wakes' },
      { t: 'toggle', k: 'fireflies', l: 'Fireflies (dusk / night)' },
      { h: 'POND HEALTH  (live water tests)' },
      ...(S && S.eco ? HEALTH.map(([k, l, u, dg]) => ({ t: 'info', l, v: () => { const v = S.eco.r[k] || 0; return (v >= 100 ? Math.round(v) : v.toFixed(dg)) + ' ' + u; }, k })) : []),
      { t: 'choice', k: 'simSpeed', l: 'Time speed', o: [[1, '1x'], [2, '2x'], [5, '5x'], [10, '10x'], [20, '20x']] },
      { t: 'toggle', k: 'erosion', l: 'Bank erosion' },
      { t: 'action', id: 'guide', l: 'Start the setup guide' },
      { t: 'apply', id: 'scenario', l: 'Start over', o: [['neglected-pond', 'neglected pond (guided)'], ['neglected-stream', 'neglected stream (guided)'], ['neglected-mixed', 'neglected pond + creek'], ['established-pond', 'established pond'], ['established-stream', 'established stream'], ['established-mixed', 'established pond + creek']] },
      { h: 'APP' },
      { t: 'action', id: 'interact', l: S && S.mode === 'interact' ? 'Return to wallpaper' : 'Interact with pond', key: 'interact' },
      { t: 'appToggle', id: 'paused', l: 'Pause animation', key: 'pause' },
      { t: 'action', id: 'feed', l: 'Feed the fish', key: 'feed' },
      ...(linux ? [] : [{ t: 'appToggle', id: 'login', l: 'Start with ' + (isMac ? 'macOS' : 'Windows') }]),
      { t: 'apply', id: 'preset', l: 'Reshape pond', o: [['large', 'large'], ['medium', 'medium'], ['small', 'small'], ['full', 'full screen']] },
      { t: 'action', id: 'clearStreams', l: 'Remove all streams', confirm: true },
      { t: 'action', id: 'clearPlants', l: 'Clear all plants', confirm: true },
      { t: 'action', id: 'reset', l: 'Reset pond to defaults', confirm: true },
      { h: 'HOTKEYS: GLOBAL (work anywhere)    Enter rebind / Del clear' },
      ...K.GLOBAL.map((k) => ({ t: 'hotkey', scope: 'global', id: k.id, l: k.label })),
      { h: 'HOTKEYS: IN THE POND (interact mode)' },
      ...K.LOCAL.map((k) => ({ t: 'hotkey', scope: 'local', id: k.id, l: k.label })),
      { t: 'action', id: 'resetKeys', l: 'Restore default hotkeys', confirm: true },
      { h: '' },
      { t: 'action', id: 'quit', l: 'Quit ASCII Garden', confirm: true },
    ];
    return L;
  };

  function bar(it, v) {
    const n = 14, k = Math.round(((v - it.min) / (it.max - it.min)) * n);
    return '<b class="btn" data-d="-1">&lt;</b>' + '#'.repeat(k) + '<span class="d">' + '-'.repeat(n - k) + '</span><b class="btn" data-d="1">&gt;</b> ' + esc(it.f(v));
  }
  function valueHtml(it) {
    const st = S.settings;
    if (it.t === 'toggle') return st[it.k] ? '[x]' : '[ ]';
    if (it.t === 'range') return bar(it, st[it.k]);
    if (it.t === 'choice') { const o = it.o.find((q) => q[0] === st[it.k]) || it.o[0]; return '<b class="btn" data-d="-1">&lt;</b> ' + esc(o[1]) + ' <b class="btn" data-d="1">&gt;</b>'; }
    if (it.t === 'appToggle') return S[it.id] ? '[x]' : '[ ]';
    if (it.t === 'info') return esc(it.v());
    if (it.t === 'apply') {
      const o = it.o[applySel[it.id] || 0];
      return '<b class="btn" data-d="-1">&lt;</b> ' + esc(o[1]) + ' <b class="btn" data-d="1">&gt;</b> ' + (confirmId === it.id ? '<span class="w">Enter again to apply</span>' : '<span class="d">Enter to apply</span>');
    }
    if (it.t === 'hotkey') {
      if (capture && capture.id === it.id && capture.scope === it.scope) return '<span class="w">[ press keys... Esc cancel ]</span>';
      const combo = S.hotkeys[it.scope][it.id];
      const bad = it.scope === 'global' && S.failed.includes(it.id);
      return '[ ' + esc(K.pretty(combo)) + ' ]' + (bad ? ' <span class="w">in use by another app</span>' : '');
    }
    if (it.t === 'action') {
      if (confirmId === it.id) return '<span class="w">press Enter again to confirm</span>';
      return it.key && S.hotkeys.global[it.key] ? '<span class="d">' + esc(K.pretty(S.hotkeys.global[it.key])) + '</span>' : '';
    }
    return '';
  }

  function render() {
    if (!S) return;
    const L = items();
    const stats = `${S.stats.fish} fish  ${S.stats.animals} animals  ${S.stats.plants} plants`;
    const title = '+-- ASCII GARDEN :: settings ';
    const ver = ' v' + S.version + ' --+';
    $top.innerHTML = esc(title + '-'.repeat(W + 4 - title.length - ver.length) + ver) + '\n' +
      esc('|  ><(((o>  ' + pad(stats, W - 28) + pad('mode: ' + S.mode + (S.paused ? ' (paused)' : ''), 18) + ' |');
    $list.innerHTML = L.map((it, n) => {
      if (it.h !== undefined) return `<div class="row head">${esc(('+-- ' + it.h + ' ').padEnd(W + 4, '-'))}</div>`;
      const cursor = n === sel ? '>' : ' ';
      return `<div class="row${n === sel ? ' sel' : ''}" data-n="${n}">${esc('| ' + cursor + ' ' + pad(it.l, 30))}<span class="v">${valueHtml(it)}</span></div>`;
    }).join('');
    const hint = capture ? 'press the new key combo   Esc cancel   Del clear' : msg && Date.now() < msgT ? msg : 'up/down select   left/right adjust   Enter toggle   Esc close';
    $foot.innerHTML = esc(('+-- ' + hint + ' ').padEnd(W + 2, '-')) + '<span class="cur">_</span>+';
    const el = $list.querySelector('.row.sel');
    if (el) el.scrollIntoView({ block: 'nearest' });
  }

  const selectable = (n) => { const it = items()[n]; return it && it.h === undefined && it.t !== 'info'; };
  function move(d) { const L = items(); let n = sel; do { n = (n + d + L.length) % L.length; } while (!selectable(n)); sel = n; render(); }
  function flash(t) { msg = t; msgT = Date.now() + 2500; render(); setTimeout(render, 2600); }

  function adjust(it, d) {
    const st = S.settings;
    if (it.t === 'range') { const v = Math.round(Math.min(it.max, Math.max(it.min, st[it.k] + d * it.step)) * 100) / 100; host.set({ [it.k]: v }); st[it.k] = v; }
    else if (it.t === 'choice') { const i = it.o.findIndex((q) => q[0] === st[it.k]); const o = it.o[(i + d + it.o.length) % it.o.length][0]; host.set({ [it.k]: o }); st[it.k] = o; }
    else if (it.t === 'toggle') { host.set({ [it.k]: !st[it.k] }); st[it.k] = !st[it.k]; }
    else if (it.t === 'appToggle') { host.action(it.id); S[it.id] = !S[it.id]; }
    else if (it.t === 'apply') { applySel[it.id] = ((applySel[it.id] || 0) + d + it.o.length) % it.o.length; confirmId = null; }
    render();
  }
  function activate(it) {
    if (it.t === 'hotkey') { capture = { id: it.id, scope: it.scope }; host.capture(true); render(); return; }
    if (it.t === 'apply') {
      if (confirmId !== it.id) { confirmId = it.id; clearTimeout(confirmT); confirmT = setTimeout(() => { confirmId = null; render(); }, 3000); render(); return; }
      confirmId = null; host.action(it.id + ':' + it.o[applySel[it.id] || 0][0]); flash('pond reshaped'); return;
    }
    if (it.t === 'action') {
      if (it.confirm && confirmId !== it.id) { confirmId = it.id; clearTimeout(confirmT); confirmT = setTimeout(() => { confirmId = null; render(); }, 3000); render(); return; }
      confirmId = null; host.action(it.id);
      if (it.id === 'feed') flash('fed the fish');
      return;
    }
    adjust(it, 1);
  }
  async function bind(combo) {
    const c = capture; capture = null; host.capture(false);
    if (c.scope === 'global' && !K.globalOk(combo)) { flash('global hotkeys need Ctrl, Alt or Win (or an F-key)'); return; }
    const res = await host.setHotkey(c.scope, c.id, combo);
    if (res && res.error) flash(res.error); else render();
  }

  window.addEventListener('keydown', (e) => {
    e.preventDefault();
    if (capture) {
      if (e.code === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) { capture = null; host.capture(false); render(); return; }
      if ((e.code === 'Delete' || e.code === 'Backspace') && !e.ctrlKey && !e.altKey) { bind(''); return; }
      const combo = K.fromEvent(e); if (combo) bind(combo);
      return;
    }
    const it = items()[sel];
    if (e.code === 'ArrowDown' || e.code === 'KeyJ' || (e.code === 'Tab' && !e.shiftKey)) move(1);
    else if (e.code === 'ArrowUp' || e.code === 'KeyK' || (e.code === 'Tab' && e.shiftKey)) move(-1);
    else if (e.code === 'ArrowLeft') adjust(it, -1);
    else if (e.code === 'ArrowRight') adjust(it, 1);
    else if (e.code === 'Enter' || e.code === 'Space') activate(it);
    else if ((e.code === 'Delete' || e.code === 'Backspace') && it.t === 'hotkey') { capture = { id: it.id, scope: it.scope }; bind(''); }
    else if (e.code === 'Escape') host.close();
  });
  $list.addEventListener('click', (e) => {
    const row = e.target.closest('.row'); if (!row || row.dataset.n === undefined) return;
    const n = +row.dataset.n, it = items()[n];
    sel = n;
    const d = e.target.dataset && e.target.dataset.d;
    if (d) adjust(it, +d); else activate(it);
  });
  $list.addEventListener('wheel', (e) => {
    const row = e.target.closest('.row'); if (!row || row.dataset.n === undefined) return;
    const it = items()[+row.dataset.n];
    if (it.t === 'range' || it.t === 'choice') { e.preventDefault(); sel = +row.dataset.n; adjust(it, e.deltaY < 0 ? 1 : -1); }
  }, { passive: false });

  host.onState((s) => { S = s; if (!selectable(sel)) move(1); else render(); });
  host.onShow(() => { capture = null; confirmId = null; render(); });
  host.ready();
})();
