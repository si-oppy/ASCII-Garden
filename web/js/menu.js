/* Mode-aware settings menu (tray icon / Alt+X): adapts visually to Pixel Art or ASCII mode. */
(function () {
  'use strict';
  const host = window.menuHost, K = window.PondKeys, IC = window.PondIcons;
  const $top = document.getElementById('top');
  const $tabs = document.getElementById('tabs');
  const $body = document.getElementById('body');
  const $foot = document.getElementById('foot');

  const TABS = [
    { id: 'display', label: 'Display', icon: 'tab-display' },
    { id: 'pond', label: 'Pond & Sim', icon: 'tab-pond' },
    { id: 'health', label: 'Water Health', icon: 'tab-health' },
    { id: 'controls', label: 'Controls', icon: 'tab-controls' },
    { id: 'app', label: 'App', icon: 'tab-app' },
  ];

  // Key, label, unit, decimals, good range, warn range
  const HEALTH = [
    ['DO', 'Oxygen', 'mg/L', 1, [6, 14], [4.5, 16]],
    ['TAN', 'Ammonia', 'ppm', 2, [0, 0.05], [0, 0.25]],
    ['NO2', 'Nitrite', 'ppm', 2, [0, 0.1], [0, 0.5]],
    ['NO3', 'Nitrate', 'ppm', 0, [0, 30], [0, 60]],
    ['pH', 'pH', '', 1, [6.8, 8.2], [6.4, 8.6]],
    ['KH', 'KH buffer', 'dKH', 1, [4, 10], [2, 12]],
    ['temp', 'Temperature', 'C', 1, [14, 24], [8, 28]],
    ['algae', 'Algae', '%', 0, [0, 20], [0, 45]],
    ['level', 'Water level', '%', 0, [92, 100], [80, 100]],
    ['bact', 'Filter bacteria', '%', 0, [65, 100], [30, 100]],
  ];

  let S = null;
  let activeTab = 'display';
  let sel = 0;
  let applySel = {};
  let capture = null;
  let confirmId = null;
  let confirmT = 0;
  let msg = '';
  let msgT = 0;
  let draggingRange = false;

  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const pad = (t, n) => (t.length >= n ? t.slice(0, n) : t + ' '.repeat(n - t.length));
  const isPixel = () => S && S.settings && S.settings.renderMode === 'pixel';
  const rate = (v, g, w) => (v >= g[0] && v <= g[1] ? 'g' : v >= w[0] && v <= w[1] ? 'w' : 'b');

  function tabItems() {
    if (!S) return [];
    const isMac = /Mac/.test(navigator.platform), linux = S.platform === 'linux';
    if (activeTab === 'display') {
      return [
        { h: 'Visual Style' },
        { t: 'choice', k: 'renderMode', l: 'Render style', o: [['pixel', 'Pixel art'], ['ascii', 'ASCII']] },
        { t: 'range', k: 'pixelSize', l: 'Pixel size (pixel art)', min: 2, max: 8, step: 1, f: (v) => v + 'px' },
        { t: 'range', k: 'fontSize', l: 'Glyph size (ASCII)', min: 9, max: 24, step: 1, f: (v) => v + 'px' },
        { t: 'choice', k: 'theme', l: 'Time of day', o: [['auto', 'Auto'], ['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']] },
        { t: 'choice', k: 'fps', l: 'Frame rate', o: [[60, '60 fps'], [30, '30 fps'], [20, '20 fps']] },
        { h: 'Effects' },
        { t: 'toggle', k: 'shadows', l: 'Fish shadows' },
        { t: 'toggle', k: 'wakes', l: 'Surface wakes & waves' },
        { t: 'toggle', k: 'fireflies', l: 'Fireflies (dusk / night)' },
      ];
    }
    if (activeTab === 'pond') {
      return [
        { h: 'Simulation & Speed' },
        { t: 'range', k: 'fishSpeed', l: 'Fish speed', min: 0.3, max: 2.5, step: 0.05, f: (v) => v.toFixed(2) + 'x' },
        { t: 'range', k: 'waterActivity', l: 'Water motion', min: 0, max: 2.5, step: 0.05, f: (v) => v.toFixed(2) + 'x' },
        { t: 'choice', k: 'simSpeed', l: 'Time speed', o: [[1, '1x'], [2, '2x'], [5, '5x'], [10, '10x'], [20, '20x']] },
        { t: 'toggle', k: 'ecosystem', l: 'Living ecosystem' },
        { t: 'toggle', k: 'erosion', l: 'Bank erosion' },
        { h: 'Layout & Scenarios' },
        { t: 'apply', id: 'preset', l: 'Reshape pond', o: [['large', 'Large'], ['medium', 'Medium'], ['small', 'Small'], ['full', 'Full screen']] },
        { t: 'apply', id: 'scenario', l: 'Start over', o: [['neglected-pond', 'Neglected pond'], ['neglected-stream', 'Neglected stream'], ['neglected-mixed', 'Neglected pond + creek'], ['established-pond', 'Established pond'], ['established-stream', 'Established stream'], ['established-mixed', 'Established pond + creek']] },
        { t: 'action', id: 'guide', l: 'Start setup guide' },
      ];
    }
    if (activeTab === 'health') {
      const r = S.eco ? S.eco.r : null;
      const list = [{ h: 'Live Water Chemistry' }];
      if (r) {
        for (const [k, l, u, dg, good, warn] of HEALTH) {
          const val = r[k] || 0;
          list.push({ t: 'info', k, l, good, warn, raw: val, v: (val >= 100 ? Math.round(val) : val.toFixed(dg)) + (u ? ' ' + u : '') });
        }
      }
      list.push({ h: 'Quick Care' });
      list.push({ t: 'action', id: 'feed', l: 'Feed the fish', key: 'feed' });
      list.push({ t: 'action', id: 'interact', l: 'Open interactive tools', key: 'interact' });
      return list;
    }
    if (activeTab === 'controls') {
      return [
        { h: 'Global Hotkeys (work anywhere)' },
        ...K.GLOBAL.map((k) => ({ t: 'hotkey', scope: 'global', id: k.id, l: k.label })),
        { h: 'In-Pond Hotkeys (interact mode)' },
        ...K.LOCAL.map((k) => ({ t: 'hotkey', scope: 'local', id: k.id, l: k.label })),
        { t: 'action', id: 'resetKeys', l: 'Restore default hotkeys', confirm: true },
      ];
    }
    // app
    return [
      { h: 'Wallpaper & Session' },
      { t: 'action', id: 'interact', l: S.mode === 'interact' ? 'Return to wallpaper' : 'Interact with pond', key: 'interact' },
      { t: 'appToggle', id: 'paused', l: 'Pause animation', key: 'pause' },
      { t: 'action', id: 'feed', l: 'Feed the fish', key: 'feed' },
      ...(linux ? [] : [{ t: 'appToggle', id: 'login', l: 'Start with ' + (isMac ? 'macOS' : 'Windows') }]),
      { h: 'Reset & Quit' },
      { t: 'action', id: 'clearStreams', l: 'Remove all streams', confirm: true },
      { t: 'action', id: 'clearPlants', l: 'Clear all plants', confirm: true },
      { t: 'action', id: 'reset', l: 'Reset pond to defaults', confirm: true },
      { t: 'action', id: 'quit', l: 'Quit ASCII Garden', confirm: true },
    ];
  }

  function flash(t) {
    msg = t; msgT = Date.now() + 2400; render();
    setTimeout(() => { if (Date.now() >= msgT) render(); }, 2500);
  }

  const selectable = (n) => {
    const it = tabItems()[n];
    return it && it.h === undefined && it.t !== 'info';
  };
  function ensureSel() {
    const L = tabItems();
    if (!L.length) { sel = 0; return; }
    if (selectable(sel)) return;
    const first = L.findIndex((it) => it.h === undefined && it.t !== 'info');
    sel = first >= 0 ? first : 0;
  }
  function move(d) {
    const L = tabItems();
    if (!L.some((it) => it.h === undefined && it.t !== 'info')) return;
    let n = sel;
    for (let k = 0; k < L.length; k++) {
      n = (n + d + L.length) % L.length;
      if (selectable(n)) { sel = n; renderBody(); return; }
    }
  }

  function setRenderMode(mode) {
    if (!S || S.settings.renderMode === mode) return;
    S.settings.renderMode = mode;
    host.set({ renderMode: mode });
    render();
  }

  function adjust(it, d) {
    if (!it) return;
    const st = S.settings;
    if (it.t === 'range') {
      const v = Math.round(Math.min(it.max, Math.max(it.min, st[it.k] + d * it.step)) * 100) / 100;
      st[it.k] = v; host.set({ [it.k]: v });
    } else if (it.t === 'choice') {
      const i = it.o.findIndex((q) => q[0] === st[it.k]);
      const o = it.o[(i + d + it.o.length) % it.o.length][0];
      st[it.k] = o; host.set({ [it.k]: o });
    } else if (it.t === 'toggle') {
      st[it.k] = !st[it.k]; host.set({ [it.k]: st[it.k] });
    } else if (it.t === 'appToggle') {
      S[it.id] = !S[it.id]; host.action(it.id);
    } else if (it.t === 'apply') {
      applySel[it.id] = ((applySel[it.id] || 0) + d + it.o.length) % it.o.length;
      confirmId = null;
    }
    render();
  }

  function activate(it) {
    if (!it) return;
    if (it.t === 'hotkey') { capture = { id: it.id, scope: it.scope }; host.capture(true); render(); return; }
    if (it.t === 'apply') {
      if (confirmId !== it.id) {
        confirmId = it.id; clearTimeout(confirmT);
        confirmT = setTimeout(() => { confirmId = null; renderBody(); }, 3000);
        renderBody(); return;
      }
      confirmId = null;
      host.action(it.id + ':' + it.o[applySel[it.id] || 0][0]);
      flash('Applied ' + it.o[applySel[it.id] || 0][1]);
      return;
    }
    if (it.t === 'action') {
      if (it.confirm && confirmId !== it.id) {
        confirmId = it.id; clearTimeout(confirmT);
        confirmT = setTimeout(() => { confirmId = null; renderBody(); }, 3000);
        renderBody(); return;
      }
      confirmId = null;
      host.action(it.id);
      if (it.id === 'feed') flash('Fed the fish');
      return;
    }
    adjust(it, 1);
  }

  async function bind(combo) {
    const c = capture; capture = null; host.capture(false);
    if (c.scope === 'global' && !K.globalOk(combo)) { flash('Global hotkeys need Ctrl, Alt or Win (or F1-F12)'); return; }
    const res = await host.setHotkey(c.scope, c.id, combo);
    if (res && res.error) flash(res.error); else render();
  }

  function renderHeader() {
    const px = isPixel();
    const stats = `${S.stats.fish} fish · ${Math.round(S.stats.animals)} animals · ${S.stats.plants} plants`;
    if (px) {
      $top.innerHTML = `<div class="hdr">
        <div class="hdr-left">
          <img class="px-ic" style="width:22px;height:22px" src="${IC.url('fish')}" alt="">
          <div>
            <div class="hdr-title">ASCII GARDEN <span class="hdr-sub">v${esc(S.version)}</span></div>
            <div class="hdr-sub">${esc(stats)} · ${esc(S.mode)}${S.paused ? ' (paused)' : ''}</div>
          </div>
        </div>
        <div class="hdr-right no-drag">
          <div class="style-seg" title="Switch UI & render style">
            <button id="m-px" class="active">Pixel Art</button>
            <button id="m-asc">ASCII</button>
          </div>
          <button id="m-close" class="close-btn" title="Close (Esc)">x</button>
        </div>
      </div>`;
      $top.querySelector('#m-px').onclick = () => setRenderMode('pixel');
      $top.querySelector('#m-asc').onclick = () => setRenderMode('ascii');
      $top.querySelector('#m-close').onclick = () => host.close();
    } else {
      const W = 74, title = '+-- ASCII GARDEN :: settings ', ver = ' v' + S.version + ' --+';
      const line1 = title + '-'.repeat(Math.max(2, W - title.length - ver.length)) + ver;
      const line2 = '| ><(((o>  ' + pad(stats, W - 36) + pad('mode:' + S.mode + (S.paused ? ' (paused)' : ''), 23) + '|';
      $top.innerHTML = `<div>${esc(line1)}</div><div style="display:flex;justify-content:space-between;align-items:center"><span>${esc(line2)}</span><span class="no-drag" style="display:inline-flex;gap:4px"><button id="m-px" style="font:inherit;background:#082028;color:#9ce4d6;border:1px solid #3a7a78;cursor:pointer">[Pixel]</button><button id="m-asc" style="font:inherit;background:#8fd3c4;color:#020c0f;border:1px solid #8fd3c4;cursor:pointer">[ASCII]</button></span></div>`;
      $top.querySelector('#m-px').onclick = () => setRenderMode('pixel');
      $top.querySelector('#m-asc').onclick = () => setRenderMode('ascii');
    }

    $tabs.innerHTML = '';
    for (const t of TABS) {
      const b = document.createElement('button');
      b.className = 'tab' + (t.id === activeTab ? ' active' : '');
      b.innerHTML = px
        ? `<img class="px-ic" src="${IC.url(t.icon)}" alt=""><span>${esc(t.label)}</span>`
        : `${esc(IC.ascii(t.icon))} ${esc(t.label)}`;
      b.onclick = () => { activeTab = t.id; sel = 0; confirmId = null; ensureSel(); render(); };
      $tabs.appendChild(b);
    }
  }

  function renderPixelBody(L) {
    $body.innerHTML = '';
    if (activeTab === 'controls') {
      const m = document.createElement('div'); m.className = 'mouse-box';
      m.innerHTML = `<div><kbd>Scroll</kbd> Cycle tools</div><div><kbd>Shift+Scroll</kbd> Brush / net size</div>
        <div><kbd>Ctrl+Scroll</kbd> Smooth zoom to cursor</div><div><kbd>Shift+Drag</kbd> Pan when zoomed in</div>`;
      $body.appendChild(m);
    }
    let hGrid = null;
    L.forEach((it, idx) => {
      if (it.h !== undefined) {
        hGrid = null;
        const sh = document.createElement('div'); sh.className = 'sec-head';
        sh.textContent = it.h;
        $body.appendChild(sh);
        if (activeTab === 'health' && it.h === 'Live Water Chemistry') {
          hGrid = document.createElement('div'); hGrid.className = 'health-grid';
          $body.appendChild(hGrid);
        }
        return;
      }
      if (it.t === 'info' && hGrid) {
        const st = rate(it.raw, it.good, it.warn);
        const hi = Math.max(it.warn[1] >= 100 ? 100 : it.warn[1] * 1.25, 0.001);
        const pct = Math.min(100, Math.max(2, (it.raw / hi) * 100));
        const col = st === 'g' ? '#78dc82' : st === 'w' ? '#f0b265' : '#f07060';
        const card = document.createElement('div'); card.className = 'h-card';
        card.innerHTML = `<div class="h-top"><span>${esc(it.l)}</span><span class="${st}">${esc(it.v)} · ${st === 'g' ? 'ok' : st === 'w' ? 'watch' : 'problem'}</span></div>
          <div class="h-bar"><i style="width:${pct}%;background:${col}"></i></div>`;
        hGrid.appendChild(card);
        return;
      }
      const row = document.createElement('div');
      row.className = 'card-row' + (idx === sel ? ' sel' : '');
      row.dataset.n = idx;
      const left = document.createElement('div'); left.className = 'lbl';
      left.textContent = it.l;
      const ctrl = document.createElement('div'); ctrl.className = 'ctrl';
      row.appendChild(left); row.appendChild(ctrl);

      row.addEventListener('click', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.closest('button')) return;
        sel = idx;
        if (it.t === 'toggle' || it.t === 'appToggle' || it.t === 'hotkey' || it.t === 'action') activate(it);
        else renderBody();
      });

      if (it.t === 'range') {
        const w = document.createElement('div'); w.className = 'px-slider-wrap';
        const inp = document.createElement('input'); inp.type = 'range'; inp.className = 'px-slider';
        inp.min = it.min; inp.max = it.max; inp.step = it.step; inp.value = S.settings[it.k];
        const valEl = document.createElement('span'); valEl.className = 'px-val'; valEl.textContent = it.f(S.settings[it.k]);
        inp.addEventListener('pointerdown', () => { draggingRange = true; sel = idx; });
        inp.addEventListener('input', () => {
          const v = +inp.value; S.settings[it.k] = v; valEl.textContent = it.f(v); host.set({ [it.k]: v });
        });
        inp.addEventListener('change', () => { draggingRange = false; });
        w.appendChild(inp); w.appendChild(valEl); ctrl.appendChild(w);
      } else if (it.t === 'toggle' || it.t === 'appToggle') {
        const on = it.t === 'toggle' ? S.settings[it.k] : S[it.id];
        const b = document.createElement('button'); b.className = 'px-switch' + (on ? ' on' : '');
        b.setAttribute('aria-pressed', String(!!on));
        b.onclick = () => { sel = idx; adjust(it, 1); };
        ctrl.appendChild(b);
      } else if (it.t === 'choice') {
        const seg = document.createElement('div'); seg.className = 'seg';
        for (const [k, label] of it.o) {
          const b = document.createElement('button'); b.textContent = label;
          b.classList.toggle('active', S.settings[it.k] === k);
          b.onclick = () => { sel = idx; S.settings[it.k] = k; host.set({ [it.k]: k }); render(); };
          seg.appendChild(b);
        }
        ctrl.appendChild(seg);
      } else if (it.t === 'apply') {
        const seg = document.createElement('div'); seg.className = 'seg';
        const cur = applySel[it.id] || 0;
        const opt = it.o[cur];
        const prev = document.createElement('button'); prev.textContent = '<'; prev.onclick = () => { sel = idx; adjust(it, -1); };
        const mid = document.createElement('button'); mid.textContent = opt[1]; mid.className = 'active'; mid.onclick = () => { sel = idx; adjust(it, 1); };
        const next = document.createElement('button'); next.textContent = '>'; next.onclick = () => { sel = idx; adjust(it, 1); };
        seg.appendChild(prev); seg.appendChild(mid); seg.appendChild(next);
        const go = document.createElement('button');
        go.className = 'act-btn' + (confirmId === it.id ? ' warn' : '');
        go.textContent = confirmId === it.id ? 'Click again to apply' : 'Apply';
        go.onclick = () => { sel = idx; activate(it); };
        ctrl.appendChild(seg); ctrl.appendChild(go);
      } else if (it.t === 'hotkey') {
        const cap = capture && capture.id === it.id && capture.scope === it.scope;
        const combo = S.hotkeys[it.scope][it.id];
        const bad = it.scope === 'global' && S.failed.includes(it.id);
        const b = document.createElement('button'); b.className = 'hk-btn' + (cap ? ' cap' : '');
        b.textContent = cap ? 'Press keys...' : K.pretty(combo);
        b.onclick = () => { sel = idx; activate(it); };
        if (bad) { const w = document.createElement('span'); w.className = 'w'; w.style.fontSize = '11px'; w.textContent = 'in use'; ctrl.appendChild(w); }
        ctrl.appendChild(b);
      } else if (it.t === 'action') {
        const b = document.createElement('button');
        b.className = 'act-btn' + (it.id === 'quit' ? ' danger' : confirmId === it.id ? ' warn' : '');
        b.textContent = confirmId === it.id ? 'Confirm?' : 'Run';
        if (it.key && S.hotkeys.global[it.key]) {
          const hk = document.createElement('span'); hk.className = 'sub'; hk.textContent = K.pretty(S.hotkeys.global[it.key]); ctrl.appendChild(hk);
        }
        b.onclick = () => { sel = idx; activate(it); };
        ctrl.appendChild(b);
      }
      $body.appendChild(row);
    });
  }

  function ascBar(it, v) {
    const n = 14, k = Math.round(((v - it.min) / (it.max - it.min)) * n);
    return '<b class="btn" data-d="-1">&lt;</b>' + '#'.repeat(k) + '<span class="d">' + '-'.repeat(n - k) + '</span><b class="btn" data-d="1">&gt;</b> ' + esc(it.f(v));
  }

  function renderAsciiBody(L) {
    $body.innerHTML = '';
    if (activeTab === 'controls') {
      const m = document.createElement('div'); m.className = 'asc-head';
      m.textContent = '+-- MOUSE & CAMERA: Scroll=tools  Shift+Scroll=size  Ctrl+Scroll=zoom  Shift+Drag=pan --+';
      $body.appendChild(m);
    }
    L.forEach((it, idx) => {
      if (it.h !== undefined) {
        const d = document.createElement('div'); d.className = 'asc-head';
        d.textContent = ('+-- ' + it.h + ' ').padEnd(74, '-');
        $body.appendChild(d);
        return;
      }
      const row = document.createElement('div');
      row.className = 'asc-row' + (idx === sel ? ' sel' : '');
      row.dataset.n = idx;
      const cursor = idx === sel ? '>' : ' ';
      let val = '';
      if (it.t === 'toggle') val = S.settings[it.k] ? '[x]' : '[ ]';
      else if (it.t === 'range') val = ascBar(it, S.settings[it.k]);
      else if (it.t === 'choice') { const o = it.o.find((q) => q[0] === S.settings[it.k]) || it.o[0]; val = '<b class="btn" data-d="-1">&lt;</b> ' + esc(o[1]) + ' <b class="btn" data-d="1">&gt;</b>'; }
      else if (it.t === 'appToggle') val = S[it.id] ? '[x]' : '[ ]';
      else if (it.t === 'info') { const st = rate(it.raw, it.good, it.warn); val = `<span class="${st}">${esc(it.v)}</span>`; }
      else if (it.t === 'apply') { const o = it.o[applySel[it.id] || 0]; val = '<b class="btn" data-d="-1">&lt;</b> ' + esc(o[1]) + ' <b class="btn" data-d="1">&gt;</b> ' + (confirmId === it.id ? '<span class="w">Enter again</span>' : '<span class="d">Enter apply</span>'); }
      else if (it.t === 'hotkey') {
        if (capture && capture.id === it.id && capture.scope === it.scope) val = '<span class="w">[ press keys... Esc cancel ]</span>';
        else { const combo = S.hotkeys[it.scope][it.id], bad = it.scope === 'global' && S.failed.includes(it.id); val = '[ ' + esc(K.pretty(combo)) + ' ]' + (bad ? ' <span class="w">in use</span>' : ''); }
      } else if (it.t === 'action') {
        val = confirmId === it.id ? '<span class="w">press again to confirm</span>' : (it.key && S.hotkeys.global[it.key] ? '<span class="d">' + esc(K.pretty(S.hotkeys.global[it.key])) + '</span>' : '[ run ]');
      }
      row.innerHTML = `${esc('| ' + cursor + ' ' + pad(it.l, 30))}<span class="v">${val}</span>`;
      row.onclick = (e) => {
        sel = idx;
        const d = e.target.dataset && e.target.dataset.d;
        if (d) adjust(it, +d); else activate(it);
      };
      $body.appendChild(row);
    });
  }

  function renderBody() {
    if (!S) return;
    ensureSel();
    const L = tabItems();
    if (isPixel()) renderPixelBody(L);
    else renderAsciiBody(L);
  }

  function renderFooter() {
    const hint = capture ? 'Press new key combo · Esc cancel · Del clear'
      : msg && Date.now() < msgT ? msg
      : isPixel() ? 'Drag sliders or click options · 1-5/Tab switch tabs · Esc close'
      : 'up/down select  left/right adjust  Tab/1-5 tabs  Enter toggle  Esc close';
    if (isPixel()) {
      $foot.innerHTML = `<span>${esc(hint)}</span><span>${capture ? 'CAPTURING' : 'ESC CLOSE'}</span>`;
    } else {
      $foot.innerHTML = `<span>${esc(('+-- ' + hint + ' ').padEnd(70, '-'))}<span class="cur">_</span>+</span>`;
    }
  }

  function render() {
    if (!S) return;
    const px = isPixel();
    document.body.classList.toggle('mode-pixel', px);
    document.body.classList.toggle('mode-ascii', !px);
    renderHeader();
    renderBody();
    renderFooter();
  }

  window.addEventListener('pointerup', () => { draggingRange = false; });

  window.addEventListener('keydown', (e) => {
    if (!S) return;
    e.preventDefault();
    if (capture) {
      if (e.code === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) { capture = null; host.capture(false); render(); return; }
      if ((e.code === 'Delete' || e.code === 'Backspace') && !e.ctrlKey && !e.altKey) { bind(''); return; }
      const combo = K.fromEvent(e); if (combo) bind(combo);
      return;
    }
    if (e.code === 'Tab' || (/^Digit[1-5]$/.test(e.code) && !e.ctrlKey && !e.altKey)) {
      let ni;
      if (e.code === 'Tab') ni = (TABS.findIndex((t) => t.id === activeTab) + (e.shiftKey ? -1 : 1) + TABS.length) % TABS.length;
      else ni = +e.code.slice(5) - 1;
      activeTab = TABS[ni].id; sel = 0; confirmId = null; ensureSel(); render(); return;
    }
    const it = tabItems()[sel];
    if (e.code === 'ArrowDown' || e.code === 'KeyJ') move(1);
    else if (e.code === 'ArrowUp' || e.code === 'KeyK') move(-1);
    else if (e.code === 'ArrowLeft') adjust(it, -1);
    else if (e.code === 'ArrowRight') adjust(it, 1);
    else if (e.code === 'Enter' || e.code === 'Space') activate(it);
    else if ((e.code === 'Delete' || e.code === 'Backspace') && it && it.t === 'hotkey') { capture = { id: it.id, scope: it.scope }; bind(''); }
    else if (e.code === 'Escape') host.close();
  });

  $body.addEventListener('wheel', (e) => {
    const row = e.target.closest('[data-n]'); if (!row) return;
    const it = tabItems()[+row.dataset.n];
    if (it && (it.t === 'range' || it.t === 'choice')) { e.preventDefault(); sel = +row.dataset.n; adjust(it, e.deltaY < 0 ? 1 : -1); }
  }, { passive: false });

  host.onState((s) => {
    S = s;
    if (draggingRange) { renderHeader(); renderFooter(); return; }
    render();
  });
  host.onShow(() => { capture = null; confirmId = null; render(); });
  host.ready();
})();
