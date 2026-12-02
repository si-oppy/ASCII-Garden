/* Top toolbar, mode-aware panels, custom tool cursor, and mouse/zoom/pan controls. */
(function (root) {
  'use strict';
  const S = root.PondSpecies;
  const IC = root.PondIcons;
  const K = root.PondKeys;
  const E = root.PondEcology;
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const TOOL_IDS = ['feed', 'touch', 'plant', 'fish', 'wild', 'select', 'remove', 'shape', 'net', 'gear'];
  const TOOL_NAMES = { feed: 'Feed', touch: 'Touch', plant: 'Plant', fish: 'Fish', wild: 'Wildlife', select: 'Inspect', remove: 'Remove', shape: 'Shape', net: 'Net', gear: 'Equip' };
  const PICKER_TOOLS = ['plant', 'fish', 'wild', 'shape', 'net', 'gear'];
  const GEAR = [
    ['aerator', '(o)', 'Aerator', 'Bubbles air through the water: the most reliable oxygen boost.'],
    ['filter', '[#]', 'Filter', 'Traps dirt and houses nitrifying bacteria. Clogs over time: click it with this tool to clean.'],
    ['uv', '-*-', 'UV clarifier', 'Kills floating algae that turns water green.'],
    ['drift', '=@=', 'Driftwood log', 'Decoration that floats; turtles climb on to bask.'],
  ];
  const BRUSHES = [
    ['water', '~~', 'Dig water'],
    ['land', '##', 'Fill land'],
    ['deepen', 'vv', 'Deepen'],
    ['shallow', '^^', 'Make shallower'],
    ['stream', '>>', 'Draw stream (drag along the flow)'],
    ['erase', 'x>', 'Erase stream'],
    ['rock', '()', 'Add rocks'],
    ['unrock', ' x', 'Remove rocks'],
    ['smooth', '==', 'Smooth depth'],
  ];

  function createUI(o) {
    // o: { renderer, canvas, cmd(c), shareUi(patch), interactive, electron, onDone(), openMenu() }
    const r = o.renderer, ui = $('#ui'), panel = $('#panel'), status = $('#status');
    const cursorEl = document.getElementById('tool-cursor');
    const sizePill = document.getElementById('size-pill');
    const zoomPill = document.getElementById('zoom-pill');

    let state = { tool: 'feed', plant: 'lily', fish: 'kohaku', wild: 'greenfrog', selected: null, brush: 'water', brushSize: 80, netMode: 'skim', gear: 'aerator' };
    let panelName = null, hideTimer = 0, statusTimer = 0, sizeFlashTimer = 0;
    let keys = K.defaults().local;
    let lastMode = null;
    let cursorVisible = false, cursorDown = false, shiftHeld = false, panning = false;
    let panStart = { x: 0, y: 0 }, lastPtrScreen = null, sizeFlashText = '';
    let wheelAcc = 0, lastWheelDir = 0;

    const isPixel = () => r.settings.renderMode === 'pixel';
    const kp = (id) => K.pretty(keys[id]);
    const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const netRadius = () => (state.netMode === 'vacuum' ? state.brushSize / 2 : clamp(state.brushSize / 2, 18, 120));
    const shapeRadius = () => (state.brush === 'stream' ? Math.max(16, state.brushSize * 0.45) : state.brushSize / 2);

    function iconHtml(id, alt) {
      if (isPixel()) return `<img class="px-ic" src="${IC.url(id)}" alt="${escHtml(alt || '')}">`;
      return `<span class="asc-ic">${escHtml(IC.ascii(id))}</span>`;
    }

    function renderToolbar() {
      const px = isPixel();
      document.querySelectorAll('#toolbar [data-tool]').forEach((b) => {
        const id = b.dataset.tool, keyTxt = keys[id] ? kp(id) : '';
        if (px) {
          b.innerHTML = `<img class="px-ic" src="${IC.url(id)}" alt="${escHtml(TOOL_NAMES[id])}">${keyTxt ? `<span class="kbadge">${escHtml(keyTxt)}</span>` : ''}`;
          b.title = `${TOOL_NAMES[id]}${keyTxt ? ` (${keyTxt})` : ''} — Scroll wheel cycles tools`;
        } else {
          b.innerHTML = `<span class="asc-ic">${escHtml(IC.ascii(id))}</span>${keyTxt ? `[${escHtml(keyTxt)}] ` : ''}${escHtml(TOOL_NAMES[id])}`;
          b.title = `${TOOL_NAMES[id]}${keyTxt ? ` (${keyTxt})` : ''}`;
        }
        b.classList.toggle('active', id === state.tool);
      });
      const wb = document.querySelector('#toolbar [data-panel="water"]');
      if (wb) {
        const wk = keys.water ? kp('water') : 'W';
        wb.innerHTML = px
          ? `<img class="px-ic" src="${IC.url('water')}" alt="Water"><span class="plbl">Water</span>`
          : `<span class="asc-ic">${escHtml(IC.ascii('water'))}</span>[${escHtml(wk)}] Water`;
      }
      const sb = document.querySelector('#toolbar [data-panel="settings"]');
      if (sb) {
        const sk = keys.settings ? kp('settings') : '';
        sb.innerHTML = px
          ? `<img class="px-ic" src="${IC.url('settings')}" alt="Settings"><span class="plbl">Settings</span>`
          : `[${escHtml(sk || 'S')}]ettings`;
      }
      const hb = document.querySelector('#toolbar [data-panel="help"]');
      if (hb) {
        const hk = keys.help ? kp('help') : '?';
        hb.innerHTML = px ? `<img class="px-ic" src="${IC.url('help')}" alt="Help">` : `[${escHtml(hk)}]`;
      }
      const db = document.getElementById('done');
      if (db) {
        const dk = keys.back ? kp('back') : 'Esc';
        db.innerHTML = px
          ? `<img class="px-ic" src="${IC.url('done')}" alt="Done"><span class="plbl">Done</span>`
          : `[${escHtml(dk)}] Done`;
      }
      updatePills();
    }

    function updatePills() {
      const px = isPixel();
      if (sizePill) {
        const showSize = state.tool === 'shape' || state.tool === 'net';
        sizePill.classList.toggle('hidden', !showSize);
        if (showSize) {
          const val = state.tool === 'net' && state.netMode === 'skim' ? Math.round(netRadius() * 2) : Math.round(state.brushSize);
          sizePill.innerHTML = `${px ? `<img class="px-ic" src="${IC.url(state.tool === 'net' ? 'net-' + state.netMode : 'brush-' + state.brush)}">` : ''}${val}px`;
        }
      }
      if (zoomPill) {
        const z = r.cam ? r.cam.targetZoom : 1;
        const showZoom = z > 1.01;
        zoomPill.classList.toggle('hidden', !showZoom);
        if (showZoom) {
          zoomPill.innerHTML = `${px ? `<img class="px-ic" src="${IC.url('zoom')}">` : ''}${z.toFixed(1)}x`;
        }
      }
    }

    function syncMode(force) {
      const mode = isPixel() ? 'pixel' : 'ascii';
      if (!force && mode === lastMode) { updatePills(); return false; }
      lastMode = mode;
      document.body.classList.toggle('mode-pixel', mode === 'pixel');
      document.body.classList.toggle('mode-ascii', mode === 'ascii');
      renderToolbar();
      updateCursorVisual();
      return true;
    }

    function setKeys(map) {
      keys = { ...K.defaults().local, ...map };
      renderToolbar();
      if (panelName === 'help') renderPanel();
    }

    function openSettings() { if (o.electron && o.openMenu) o.openMenu(); else openPanel('settings'); }

    function flash(msg) {
      status.textContent = msg; status.classList.add('show');
      clearTimeout(statusTimer); statusTimer = setTimeout(() => status.classList.remove('show'), 1600);
    }

    function cursorDescriptor() {
      if (panning) return { src: IC.url('panGrab'), asc: IC.ascii('panGrab'), tag: 'Pan' };
      if (shiftHeld && r.cam && r.cam.zoom > 1.01) return { src: IC.url('pan'), asc: IC.ascii('pan'), tag: 'Pan (drag)' };
      if (sizeFlashText && (state.tool === 'shape' || state.tool === 'net')) {
        const ic = state.tool === 'shape' ? 'brush-' + state.brush : 'net-' + state.netMode;
        return { src: IC.url(ic), asc: IC.ascii(ic), tag: sizeFlashText, isSize: true };
      }
      const t = state.tool;
      if (t === 'shape') {
        const b = BRUSHES.find((q) => q[0] === state.brush);
        const ic = 'brush-' + state.brush;
        return { src: IC.url(ic), asc: IC.ascii(ic), tag: (b ? b[2].split(' (')[0] : 'Shape') + ' ' + Math.round(state.brushSize) + 'px' };
      }
      if (t === 'net') {
        const ic = 'net-' + state.netMode;
        return { src: IC.url(ic), asc: IC.ascii(ic), tag: (state.netMode === 'vacuum' ? 'Vacuum ' + Math.round(state.brushSize) : 'Skim ' + Math.round(netRadius() * 2)) + 'px' };
      }
      if (t === 'gear') {
        const g = GEAR.find((q) => q[0] === state.gear), ic = 'gear-' + state.gear;
        return { src: IC.url(ic), asc: IC.ascii(ic), tag: g ? g[2] : 'Equip' };
      }
      if (t === 'fish') {
        const sp = S.fishById[state.fish];
        return { src: IC.fishSwatch(state.fish), asc: '><>', tag: sp ? sp.name : 'Fish' };
      }
      if (t === 'plant') {
        const sp = S.plantById[state.plant], ic = 'plant-' + state.plant;
        return { src: IC.url(ic), asc: IC.ascii(ic), tag: sp ? sp.name : 'Plant' };
      }
      if (t === 'wild') {
        const sp = S.critterById[state.wild], ic = 'wild-' + state.wild;
        return { src: IC.url(ic), asc: IC.ascii(ic), tag: sp ? sp.name : 'Wildlife' };
      }
      return { src: IC.url(t), asc: IC.ascii(t), tag: TOOL_NAMES[t] || t };
    }

    function updateCursorVisual() {
      if (!cursorEl) return;
      const show = cursorVisible && o.interactive();
      cursorEl.classList.toggle('hidden', !show);
      o.canvas.classList.toggle('custom-cursor', show);
      if (!show) return;
      const info = cursorDescriptor();
      cursorEl.classList.toggle('down', cursorDown);
      cursorEl.classList.toggle('panning', panning || (shiftHeld && r.cam && r.cam.zoom > 1.01));
      cursorEl.classList.toggle('size-flash', !!info.isSize);
      const badge = isPixel()
        ? `<img class="px-ic" src="${info.src}" alt="">`
        : `<span class="asc-chip">${escHtml(info.asc)}</span>`;
      cursorEl.innerHTML = `<span class="reticle"></span><span class="held">${badge}<span class="tag">${escHtml(info.tag)}</span></span>`;
    }

    function moveCursor(e) {
      if (!cursorEl) return;
      lastPtrScreen = { x: e.clientX, y: e.clientY };
      cursorEl.style.transform = `translate3d(${Math.round(e.clientX)}px, ${Math.round(e.clientY)}px, 0)`;
    }

    function flashCursorSize(pxVal) {
      sizeFlashText = Math.round(pxVal) + 'px';
      clearTimeout(sizeFlashTimer);
      sizeFlashTimer = setTimeout(() => { sizeFlashText = ''; updateCursorVisual(); }, 750);
      updateCursorVisual();
    }

    function setState(patch) { o.shareUi ? o.shareUi(patch) : apply({ ...state, ...patch }); }
    function apply(s) {
      const prevSel = state.selected;
      state = { ...state, ...s };
      syncMode(false);
      document.querySelectorAll('#toolbar [data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === state.tool));
      r.selectedId = state.selected;
      if (state.tool !== 'plant') r.ghost = null;
      if (state.selected !== prevSel && panelName === 'inspect') renderPanel();
      if (state.selected == null && panelName === 'inspect') openPanel(null);
      if (PICKER_TOOLS.includes(panelName)) renderPanel();
      if (state.tool !== 'shape' && state.tool !== 'net') r.brush = null;
      if (state.tool !== 'shape') r.streamPreview = null;
      updatePills();
      updateHoverPreviews();
      updateCursorVisual();
    }

    function openPanel(name) {
      panelName = panelName === name ? null : name;
      renderPanel();
    }
    function slider(label, min, max, step, val, fmt, onInput) {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${val}"><span class="val"></span>`;
      const inp = row.querySelector('input'), v = row.querySelector('.val');
      v.textContent = fmt(val);
      inp.addEventListener('input', () => { v.textContent = fmt(+inp.value); onInput(+inp.value); });
      return row;
    }
    function select(label, opts, val, onChange) {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<label>${label}</label><select>${opts.map(([k, n]) => `<option value="${k}" ${k === val ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
      row.querySelector('select').addEventListener('change', (e) => onChange(e.target.value));
      return row;
    }
    function check(label, val, onChange) {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<label>${label}</label><input type="checkbox" ${val ? 'checked' : ''}>`;
      row.querySelector('input').addEventListener('change', (e) => onChange(e.target.checked));
      return row;
    }
    function btn(text, fn, ic) {
      const b = document.createElement('button');
      if (ic && isPixel()) b.innerHTML = `<img class="px-ic" src="${IC.url(ic)}" alt=""> ${escHtml(text)}`;
      else b.textContent = isPixel() ? text.replace(/^\[|\]$/g, '') : text;
      b.onclick = fn;
      return b;
    }

    function renderPanel() {
      panel.classList.toggle('hidden', !panelName);
      panel.innerHTML = '';
      if (!panelName) return;
      const px = isPixel();
      const h = document.createElement('h3'); panel.appendChild(h);
      if (panelName === 'net') {
        h.innerHTML = `${px ? iconHtml('net-' + state.netMode) : ''}Net &amp; Vacuum (Shift+Scroll resizes)`;
        const row = document.createElement('div'); row.className = 'btn-row';
        for (const [k, n, d] of [['skim', 'Skim', 'Scoop out floating leaves, twigs and dead fish'], ['vacuum', 'Vacuum', 'Suck up sludge from the bottom']]) {
          const b = document.createElement('button');
          b.innerHTML = (px ? iconHtml('net-' + k, n) : `[${escHtml(IC.ascii('net-' + k))}] `) + n;
          b.title = d; b.classList.toggle('active', state.netMode === k);
          b.onclick = () => setState({ netMode: k, tool: 'net' });
          row.appendChild(b);
        }
        panel.appendChild(row);
        if (state.netMode === 'vacuum') panel.appendChild(slider('Nozzle size', 20, 600, 5, state.brushSize, (v) => v + 'px', (v) => setState({ brushSize: v })));
        else panel.appendChild(slider('Net width', 36, 240, 4, Math.round(netRadius() * 2), (v) => v + 'px', (v) => setState({ brushSize: v })));
        const leg = document.createElement('div'); leg.className = 'muted';
        leg.textContent = state.netMode === 'skim' ? 'Also thins out overgrown duckweed. Leaves and twigs sink and rot, using up oxygen. Dead fish release ammonia. Driftwood logs are left alone (remove them with the Remove tool).' : 'Sludge (brown patches) releases nutrients that feed algae, uses oxygen, and turns into toxic hydrogen sulfide when oxygen runs out.';
        panel.appendChild(leg);
      } else if (panelName === 'gear') {
        h.innerHTML = `${px ? iconHtml('gear') : ''}Equipment (click in the water to place; click a filter to clean it)`;
        const grid = document.createElement('div'); grid.className = 'grid';
        for (const [id, ic, name, desc] of GEAR) {
          const b = document.createElement('button'); b.className = 'grid-btn';
          b.innerHTML = (px ? iconHtml('gear-' + id, name) : `<span class="ic">${escHtml(ic)}</span>`) + `<span>${escHtml(name)}</span>`;
          b.title = desc; b.classList.toggle('active', state.gear === id);
          b.onclick = () => setState({ gear: id, tool: 'gear' });
          grid.appendChild(b);
        }
        panel.appendChild(grid);
        const g = GEAR.find((q) => q[0] === state.gear), leg = document.createElement('div'); leg.className = 'muted'; leg.style.marginTop = '6px'; leg.textContent = g ? g[3] : '';
        panel.appendChild(leg);
        const filters = (r.devices || []).filter((d) => d.kind === 'filter');
        if (filters.length) { const f = document.createElement('div'); f.className = 'muted'; f.textContent = 'Filters: ' + filters.map((d) => Math.round((1 - d.clog * 0.85) * 100) + '% flow').join(', '); panel.appendChild(f); }
      } else if (panelName === 'water') {
        h.innerHTML = `${px ? iconHtml('water') : ''}Water Tests &amp; Treatments (hover a name for details)`;
        const grid = document.createElement('div'); grid.className = 'read'; grid.id = 'readings';
        for (const [k, label, , , , , desc] of E.READINGS) grid.insertAdjacentHTML('beforeend', `<span class="lbl" title="${escHtml(desc)}">${escHtml(label)}</span><span id="rv-${k}"></span><span class="meter"><i id="rm-${k}"></i></span><span id="rs-${k}" class="muted"></span>`);
        panel.appendChild(grid);
        const acts = document.createElement('div'); acts.className = 'btn-row'; acts.style.marginTop = '8px';
        const dch = document.createElement('label'); dch.style.display = 'inline-flex'; dch.style.alignItems = 'center'; dch.style.gap = '6px';
        dch.innerHTML = '<input type="checkbox" checked> <span>dechlorinate tap water</span>';
        const dc = dch.querySelector('input');
        acts.appendChild(dch);
        acts.appendChild(btn('[Top up]', () => o.cmd({ type: 'topUp', dechlor: dc.checked })));
        for (const f of [0.1, 0.25, 0.5]) acts.appendChild(btn(`[Change ${f * 100}%]`, () => o.cmd({ type: 'waterChange', fraction: f, dechlor: dc.checked })));
        panel.appendChild(acts);
        const adds = document.createElement('div'); adds.className = 'btn-row';
        for (const [w, n, d] of [['dechlor', 'Dechlorinator', 'Removes chlorine instantly'], ['bacteria', 'Bacteria starter', 'Seeds the nitrogen-cycle bacteria'], ['buffer', 'pH buffer', 'Raises KH by 2, stabilising pH'], ['minerals', 'Minerals', 'Raises GH by 2'], ['barley', 'Barley straw', 'Slowly holds back algae for about 30 minutes']]) {
          const b = btn(`[+${n}]`, () => o.cmd({ type: 'additive', what: w })); b.title = d; adds.appendChild(b);
        }
        panel.appendChild(adds);
        const sp = document.createElement('div'); sp.className = 'row'; sp.insertAdjacentHTML('beforeend', '<label>Time speed</label>');
        for (const v of [1, 2, 5, 10, 20]) { const b = btn(`[${v}x]`, () => o.cmd({ type: 'settings', patch: { simSpeed: v } })); b.dataset.speed = v; sp.appendChild(b); }
        panel.appendChild(sp);
        const log = document.createElement('div'); log.id = 'ecolog'; log.className = 'muted'; log.style.marginTop = '6px'; panel.appendChild(log);
        updateWater();
        o.cmd({ type: 'tutorial', action: 'event', name: 'openWater' });
      } else if (panelName === 'shape') {
        h.innerHTML = `${px ? iconHtml('shape') : ''}Shape the pond (Shift+Scroll resizes brush)`;
        const grid = document.createElement('div'); grid.className = 'grid';
        for (const [id, ic, name] of BRUSHES) {
          const b = document.createElement('button'); b.className = 'grid-btn';
          b.innerHTML = (px ? iconHtml('brush-' + id, name) : `<span class="ic">${escHtml(ic)}</span>`) + `<span>${escHtml(name)}</span>`;
          b.classList.toggle('active', state.brush === id);
          b.onclick = () => setState({ brush: id, tool: 'shape' });
          grid.appendChild(b);
        }
        panel.appendChild(grid);
        panel.appendChild(slider('Brush size', 20, 600, 5, state.brushSize, (v) => v + 'px', (v) => setState({ brushSize: v })));
        const row = document.createElement('div'); row.className = 'row';
        row.insertAdjacentHTML('beforeend', '<label>Reshape pond</label>');
        for (const [k, n] of [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['full', 'Full screen']]) row.appendChild(btn(`[${n}]`, () => { if (confirm('Reshape the whole pond (' + n.toLowerCase() + ')? Plants and fish stay.')) o.cmd({ type: 'terrainPreset', size: k }); }));
        panel.appendChild(row);
        panel.appendChild(btn('[Remove all streams]', () => { if (confirm('Remove every stream?')) o.cmd({ type: 'clearStreams' }); }));
        const leg = document.createElement('div'); leg.className = 'muted'; leg.style.marginTop = '6px';
        leg.textContent = 'Streams carve a channel and push water in the direction you drag. Water flows around rocks and along the banks; fish face into the current.';
        panel.appendChild(leg);
      } else if (panelName === 'wild') {
        h.innerHTML = `${px ? iconHtml('wild') : ''}Wildlife (click on the pond to release; frogs sit on lily pads)`;
        const grid = document.createElement('div'); grid.className = 'grid';
        for (const sp of S.critters) {
          const b = document.createElement('button'); b.className = 'grid-btn';
          b.innerHTML = (px ? iconHtml('wild-' + sp.id, sp.name) : `<span class="ic">${escHtml(sp.icon)}</span>`) + `<span>${escHtml(sp.name)}</span>`;
          b.title = sp.desc;
          b.classList.toggle('active', state.wild === sp.id);
          b.onclick = () => setState({ wild: sp.id, tool: 'wild' });
          grid.appendChild(b);
        }
        panel.appendChild(grid);
        const leg = document.createElement('div'); leg.className = 'muted'; leg.style.marginTop = '6px';
        leg.textContent = 'With "Living ecosystem" on, frogs lay spawn that hatches into tadpoles and grows into frogs, well-fed fish breed, insects come and go, fish hunt striders, and duckweed and lilies spread.';
        panel.appendChild(leg);
      } else if (panelName === 'plant' || panelName === 'fish') {
        const isP = panelName === 'plant';
        h.innerHTML = `${px ? iconHtml(isP ? 'plant' : 'fish') : ''}${isP ? 'Plants &amp; Decor (click / drag on the pond to place)' : 'Fish (click on the pond to release)'}`;
        const grid = document.createElement('div'); grid.className = 'grid';
        for (const sp of isP ? S.plants : S.fish) {
          const b = document.createElement('button'); b.className = 'grid-btn';
          const icHtml = px
            ? `<img class="px-ic" src="${isP ? IC.url('plant-' + sp.id) : IC.fishSwatch(sp.id)}" alt="">`
            : `<span class="ic">${escHtml(isP ? sp.icon : '><>')}</span>`;
          b.innerHTML = `${icHtml}<span>${escHtml(sp.name)}${isP ? ` <span class="muted">${sp.kind[0]}</span>` : ''}</span>`;
          b.classList.toggle('active', (isP ? state.plant : state.fish) === sp.id);
          b.onclick = () => setState(isP ? { plant: sp.id, tool: 'plant' } : { fish: sp.id, tool: 'fish' });
          grid.appendChild(b);
        }
        panel.appendChild(grid);
        if (isP) {
          const leg = document.createElement('div'); leg.className = 'muted'; leg.style.marginTop = '6px';
          leg.textContent = 'f floating · e emergent / marginal (fish swim around) · s submerged · d decor';
          panel.appendChild(leg);
          panel.appendChild(btn('Clear all plants', () => { if (confirm('Remove every plant?')) o.cmd({ type: 'clearPlants' }); }));
        }
      } else if (panelName === 'inspect') {
        const m = r.meta.get(state.selected);
        const cname = !m && state.selected != null ? r.critName(state.selected) : null;
        if (!m && cname) {
          const cm = r.critMeta.get(state.selected);
          h.textContent = (cm ? S.critterById[cm.kind].name + ': ' : '') + cname;
          if (cm) {
            const row = document.createElement('div'); row.className = 'row';
            row.innerHTML = '<label>Name</label><input type="text" maxlength="24">';
            const inp = row.querySelector('input'); inp.value = cm.name;
            inp.addEventListener('change', () => o.cmd({ type: 'updateCritter', id: cm.id, patch: { name: inp.value } }));
            inp.addEventListener('keydown', (e) => e.stopPropagation());
            panel.appendChild(row);
          }
          const acts = document.createElement('div'); acts.className = 'btn-row';
          acts.appendChild(btn('[Release]', () => { o.cmd({ type: 'removeCritter', id: state.selected }); setState({ selected: null }); }));
          acts.appendChild(btn('[Close]', () => setState({ selected: null })));
          panel.appendChild(acts);
          return;
        }
        if (!m) { h.textContent = 'Inspect (click a fish or animal)'; return; }
        h.innerHTML = `${px ? `<img class="px-ic" src="${IC.fishSwatch(m.species)}" alt="">` : ''}Fish: ${escHtml(m.name)}`;
        const stl = document.createElement('div'); stl.id = 'fishStat'; panel.appendChild(stl); updateStat();
        const row = document.createElement('div'); row.className = 'row';
        row.innerHTML = '<label>Name</label><input type="text" maxlength="24">';
        const inp = row.querySelector('input'); inp.value = m.name;
        inp.addEventListener('change', () => o.cmd({ type: 'updateFish', id: m.id, patch: { name: inp.value } }));
        inp.addEventListener('keydown', (e) => e.stopPropagation());
        panel.appendChild(row);
        panel.appendChild(select('Variety', S.fish.map((f) => [f.id, f.name]), m.species, (v) => o.cmd({ type: 'updateFish', id: m.id, patch: { species: v } })));
        panel.appendChild(slider('Size', 30, 400, 1, Math.round(m.size), (v) => v + 'px', (v) => o.cmd({ type: 'updateFish', id: m.id, patch: { size: v } })));
        panel.appendChild(slider('Energy', 0.2, 3, 0.05, m.speedMul, (v) => v.toFixed(2) + 'x', (v) => o.cmd({ type: 'updateFish', id: m.id, patch: { speedMul: v } })));
        const acts = document.createElement('div'); acts.className = 'btn-row';
        acts.appendChild(btn('[Release fish]', () => { o.cmd({ type: 'removeFish', id: m.id }); setState({ selected: null }); }));
        acts.appendChild(btn('[Close]', () => setState({ selected: null })));
        panel.appendChild(acts);
      } else if (panelName === 'settings') {
        h.innerHTML = `${px ? iconHtml('settings') : ''}Settings (${px ? 'Pixel art' : 'ASCII'} mode)`;
        const s = r.settings, set = (patch) => o.cmd({ type: 'settings', patch });
        panel.appendChild(select('Render style', [['pixel', 'Pixel art'], ['ascii', 'ASCII']], s.renderMode, (v) => set({ renderMode: v })));
        panel.appendChild(select('Time of day', [['auto', 'Auto (follow clock)'], ['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']], s.theme, (v) => set({ theme: v })));
        if (px) panel.appendChild(slider('Pixel size', 2, 8, 1, s.pixelSize, (v) => v + 'px', (v) => set({ pixelSize: v })));
        else panel.appendChild(slider('Glyph size (ASCII)', 9, 24, 1, s.fontSize, (v) => v + 'px', (v) => set({ fontSize: v })));
        panel.appendChild(slider('Fish speed', 0.3, 2.5, 0.05, s.fishSpeed, (v) => v.toFixed(2) + 'x', (v) => set({ fishSpeed: v })));
        panel.appendChild(slider('Water motion', 0, 2.5, 0.05, s.waterActivity, (v) => v.toFixed(2) + 'x', (v) => set({ waterActivity: v })));
        panel.appendChild(select('Frame rate', [['60', '60 fps'], ['30', '30 fps (battery)'], ['20', '20 fps (low power)']], String(s.fps), (v) => set({ fps: +v })));
        panel.appendChild(check('Living ecosystem', s.ecosystem, (v) => set({ ecosystem: v })));
        panel.appendChild(check('Bank erosion', s.erosion, (v) => set({ erosion: v })));
        panel.appendChild(select('Time speed', [1, 2, 5, 10, 20].map((v) => [String(v), v + 'x']), String(s.simSpeed), (v) => set({ simSpeed: +v })));
        panel.appendChild(check('Fish shadows', s.shadows, (v) => set({ shadows: v })));
        panel.appendChild(check('Surface wakes', s.wakes, (v) => set({ wakes: v })));
        panel.appendChild(check('Fireflies', s.fireflies, (v) => set({ fireflies: v })));
        const acts = document.createElement('div'); acts.className = 'btn-row';
        acts.appendChild(btn('[Setup guide]', () => o.cmd({ type: 'tutorial', action: 'start' })));
        const acts2 = document.createElement('div'); acts2.className = 'row'; acts2.insertAdjacentHTML('beforeend', '<label>Start over</label>');
        const hsel = document.createElement('select'); hsel.innerHTML = '<option value="pond">pond</option><option value="stream">stream</option><option value="mixed">pond + creek</option>';
        acts2.appendChild(hsel);
        acts2.appendChild(btn('[Neglected]', () => { if (confirm('Start over with a run-down ' + hsel.value + ' and the setup guide?')) o.cmd({ type: 'reset', scenario: 'neglected', habitat: hsel.value }); }));
        acts2.appendChild(btn('[Established]', () => { if (confirm('Start over with a healthy, stocked ' + hsel.value + '?')) o.cmd({ type: 'reset', scenario: 'established', habitat: hsel.value }); }));
        panel.appendChild(acts2);
        panel.appendChild(acts);
      } else if (panelName === 'help') {
        h.innerHTML = `${px ? iconHtml('help') : ''}ASCII Garden`;
        panel.insertAdjacentHTML('beforeend', `<div>
          <div><kbd>${kp('feed')}</kbd> Feed - click/drag to sprinkle food; hungry fish come to the surface.</div>
          <div><kbd>${kp('touch')}</kbd> Touch - tap water to startle fish, drag to ripple, move stones/limbs or jiggle branches.</div>
          <div><kbd>${kp('plant')}</kbd> Plant - choose a species, click/drag to plant. Marginal plants hug the banks.</div>
          <div><kbd>${kp('fish')}</kbd> Fish - choose a variety and click to release it.</div>
          <div><kbd>${kp('wild')}</kbd> Wildlife - turtles, frogs, water striders, whirligigs, dragonflies, snails, tadpoles, crawfish.</div>
          <div><kbd>${kp('select')}</kbd> Inspect - click a fish or animal to rename, resize or release it.</div>
          <div><kbd>${kp('remove')}</kbd> Remove - click a plant, fish or animal.</div>
          <div style="margin-top:6px"><kbd>Scroll</kbd> Cycle tools · <kbd>Shift+Scroll</kbd> Resize brush / net · <kbd>Ctrl+Scroll</kbd> Zoom to cursor · <kbd>Shift+Left Drag</kbd> Pan when zoomed · <kbd>Ctrl+0</kbd> Reset zoom</div>
          <div class="muted" style="margin-top:6px">Rest the cursor and curious fish will swim over. ${o.electron ? 'Click the tray icon for settings and hotkeys. <kbd>' + kp('back') + '</kbd> returns to wallpaper.' : '<kbd>' + kp('hide') + '</kbd> hides the toolbar.'}</div>
        </div>`);
      }
    }

    function selectTool(t, keepPanel) {
      setState({ tool: t });
      if (PICKER_TOOLS.includes(t)) {
        if (keepPanel) { if (PICKER_TOOLS.includes(panelName)) openPanel(null), openPanel(t); }
        else if (panelName !== t) openPanel(t);
      } else if (t === 'select' && !keepPanel) {
        panelName = 'inspect'; renderPanel();
      } else if (PICKER_TOOLS.includes(panelName) || panelName === 'inspect') {
        openPanel(null);
      }
    }

    // toolbar
    document.querySelectorAll('#toolbar [data-tool]').forEach((b) => b.addEventListener('click', () => selectTool(b.dataset.tool, false)));
    document.querySelectorAll('#toolbar [data-panel]').forEach((b) => b.addEventListener('click', () => (b.dataset.panel === 'settings' ? openSettings() : openPanel(b.dataset.panel))));
    if (zoomPill) zoomPill.addEventListener('click', () => { r.resetZoom(false); updatePills(); updateCursorVisual(); });
    if (o.electron) { $('#done').classList.remove('hidden'); $('#done').onclick = () => o.onDone && o.onDone(); }

    // pointer & camera interaction on the pond
    const world = (e) => (r.screenToWorld ? r.screenToWorld(e.clientX, e.clientY) : { x: r.view.x + e.clientX, y: r.view.y + e.clientY });
    let stroke = null, ptrSpeed = 0;
    let down = false, lastAct = 0, lastPos = null, ptrTimer = 0, calmSince = 0, lastPtr = { x: 0, y: 0 };

    function updateHoverPreviews() {
      if (!lastPtrScreen || !o.interactive()) return;
      const p = world({ clientX: lastPtrScreen.x, clientY: lastPtrScreen.y });
      r.cursor = p;
      r.ghost = state.tool === 'plant' ? { type: state.plant, x: p.x, y: p.y, size: S.plantById[state.plant].size[1] * 0.8 } : null;
      r.brush = state.tool === 'net' ? { x: p.x, y: p.y, r: netRadius() }
        : state.tool === 'shape' ? { x: p.x, y: p.y, r: shapeRadius(), kind: state.brush }
        : null;
      r.hoverId = state.tool === 'select' || state.tool === 'remove' ? r.pickFish(p.x, p.y) ?? r.pickCritter(p.x, p.y) : null;
    }

    function act(p, first) {
      const now = performance.now();
      const tool = state.tool;
      if (tool === 'feed') { if (first || now - lastAct > 160) { o.cmd({ type: 'feed', x: p.x, y: p.y, count: first ? 6 : 2 }); lastAct = now; } }
      else if (tool === 'touch') { if (first) { o.cmd({ type: 'touch', x: p.x, y: p.y }); lastAct = now; } else if (now - lastAct > 40) { o.cmd({ type: 'touchMove', x: p.x, y: p.y }); lastAct = now; } }
      else if (tool === 'plant') {
        const sp = S.plantById[state.plant], gap = sp.size[0] * 0.8;
        if (first || !lastPos || Math.hypot(p.x - lastPos.x, p.y - lastPos.y) > gap) { o.cmd({ type: 'plant', species: state.plant, x: p.x, y: p.y }); lastPos = p; }
      } else if (tool === 'fish') { if (first) o.cmd({ type: 'addFish', species: state.fish, x: p.x, y: p.y }); }
      else if (tool === 'wild') { if (first) o.cmd({ type: 'addCritter', species: state.wild, x: p.x, y: p.y }); }
      else if (tool === 'net') {
        if (first || now - lastAct > 70) { o.cmd(state.netMode === 'vacuum' ? { type: 'vacuum', x: p.x, y: p.y, r: state.brushSize / 2 } : { type: 'net', x: p.x, y: p.y, r: netRadius() }); lastAct = now; }
      } else if (tool === 'gear' && first) {
        const near = (r.devices || []).find((d) => Math.hypot(d.x - p.x, d.y - p.y) < 24);
        if (near) o.cmd({ type: 'deviceAt', x: p.x, y: p.y });
        else if (state.gear === 'drift') o.cmd({ type: 'addDebris', kind: 'drift', x: p.x, y: p.y });
        else o.cmd({ type: 'placeDevice', kind: state.gear, x: p.x, y: p.y });
      } else if (tool === 'shape') {
        const R0 = state.brushSize / 2;
        if (state.brush === 'stream') {
          if (first) stroke = [Math.round(p.x), Math.round(p.y)];
          else if (stroke && Math.hypot(p.x - stroke[stroke.length - 2], p.y - stroke[stroke.length - 1]) > 18) stroke.push(Math.round(p.x), Math.round(p.y));
          r.streamPreview = stroke;
        } else if (first || now - lastAct > 45) {
          if (state.brush === 'erase') o.cmd({ type: 'streamErase', x: p.x, y: p.y, r: R0 });
          else o.cmd({ type: 'terrain', op: state.brush, x: p.x, y: p.y, r: R0 });
          lastAct = now;
        }
      } else if (tool === 'remove') { if (first || now - lastAct > 120) { o.cmd({ type: 'remove', x: p.x, y: p.y }); lastAct = now; } }
      else if (tool === 'select' && first) {
        const id = r.pickFish(p.x, p.y) ?? r.pickCritter(p.x, p.y);
        setState({ selected: id });
        if (id != null) { panelName = 'inspect'; renderPanel(); }
      }
    }

    o.canvas.addEventListener('pointerenter', (e) => {
      cursorVisible = o.interactive();
      moveCursor(e);
      updateCursorVisual();
    });
    o.canvas.addEventListener('pointerdown', (e) => {
      if (!o.interactive() || e.button !== 0) return;
      cursorVisible = true; cursorDown = true; moveCursor(e);
      if (e.shiftKey && r.cam && r.cam.zoom > 1.01) {
        panning = true;
        panStart = { x: e.clientX, y: e.clientY };
        try { o.canvas.setPointerCapture(e.pointerId); } catch (_) {}
        updateCursorVisual();
        return;
      }
      down = true; lastPos = null;
      try { o.canvas.setPointerCapture(e.pointerId); } catch (_) {}
      updateCursorVisual();
      act(world(e), true);
    });
    o.canvas.addEventListener('pointerup', () => {
      cursorDown = false;
      if (panning) { panning = false; updateHoverPreviews(); updateCursorVisual(); return; }
      if (down && state.tool === 'touch') o.cmd({ type: 'touchEnd' });
      down = false;
      if (stroke && stroke.length >= 4) o.cmd({ type: 'stream', pts: stroke, w: Math.max(16, state.brushSize * 0.45) });
      stroke = null; r.streamPreview = null;
      updateCursorVisual();
    });
    o.canvas.addEventListener('pointermove', (e) => {
      cursorVisible = o.interactive();
      moveCursor(e);
      if (panning) {
        r.panBy(e.clientX - panStart.x, e.clientY - panStart.y);
        panStart = { x: e.clientX, y: e.clientY };
        updateHoverPreviews();
        updateCursorVisual();
        return;
      }
      const p = world(e);
      if (Math.hypot(p.x - lastPtr.x, p.y - lastPtr.y) > 4) calmSince = performance.now();
      const nowT = performance.now(), dtp = Math.max(1, nowT - (lastPtr.t || nowT - 16));
      ptrSpeed = Math.max(ptrSpeed, (Math.hypot(p.x - lastPtr.x, p.y - lastPtr.y) / dtp) * 1000);
      lastPtr = { x: p.x, y: p.y, t: nowT };
      if (o.interactive()) {
        updateHoverPreviews();
        if (down) act(p, false);
      }
      updateCursorVisual();
      wake();
    });
    o.canvas.addEventListener('pointerleave', () => {
      cursorVisible = false; cursorDown = false;
      r.ghost = null; r.hoverId = null; r.cursor = null;
      if (!panning) r.brush = null;
      updateCursorVisual();
      o.cmd({ type: 'pointer' });
    });

    // Wheel controls: Ctrl+Scroll = cursor zoom, Shift+Scroll = brush size, Scroll = cycle tools
    window.addEventListener('wheel', (e) => {
      if (e.ctrlKey && o.interactive()) e.preventDefault();
    }, { passive: false });

    o.canvas.addEventListener('wheel', (e) => {
      if (!o.interactive()) return;
      e.preventDefault();
      if (e.ctrlKey) {
        r.zoomAt(e.clientX, e.clientY, e.deltaY);
        updatePills();
        updateHoverPreviews();
        updateCursorVisual();
        wake();
        return;
      }
      if (e.shiftKey) {
        const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (!d) return;
        if (state.tool === 'shape' || state.tool === 'net') {
          const cur = state.brushSize;
          const step = cur < 60 ? 5 : cur < 200 ? 10 : 25;
          const maxSz = state.tool === 'net' && state.netMode === 'skim' ? 240 : 600;
          const minSz = state.tool === 'net' && state.netMode === 'skim' ? 36 : 20;
          const next = clamp(Math.round((cur + (d < 0 ? step : -step)) / 5) * 5, minSz, maxSz);
          if (next !== cur) {
            setState({ brushSize: next });
            flashCursorSize(next);
          }
        } else {
          flash(TOOL_NAMES[state.tool] + ' has no size adjustment');
        }
        wake();
        return;
      }
      const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!d) return;
      const dir = d > 0 ? 1 : -1;
      if (dir !== lastWheelDir) { wheelAcc = 0; lastWheelDir = dir; }
      wheelAcc += Math.abs(d);
      if (wheelAcc >= 40) {
        wheelAcc = 0;
        const idx = TOOL_IDS.indexOf(state.tool);
        const nextTool = TOOL_IDS[(idx + dir + TOOL_IDS.length) % TOOL_IDS.length];
        selectTool(nextTool, true);
        flash('Tool: ' + TOOL_NAMES[nextTool]);
      }
      wake();
    }, { passive: false });

    ptrTimer = setInterval(() => {
      if (!r.cursor || !o.interactive()) return;
      o.cmd({ type: 'pointer', x: r.cursor.x, y: r.cursor.y, calm: performance.now() - calmSince > 500 && !down, speed: ptrSpeed });
      ptrSpeed = 0;
    }, 120);
    void ptrTimer;

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Shift' && !shiftHeld) { shiftHeld = true; updateCursorVisual(); }
      if (!o.interactive() || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.ctrlKey && !e.altKey && !e.shiftKey && (e.code === 'Digit0' || e.code === 'Numpad0')) {
        e.preventDefault(); r.resetZoom(false); updatePills(); updateCursorVisual(); flash('Zoom: 1.0x'); return;
      }
      const combo = K.fromEvent(e); if (!combo) return;
      const actName = Object.keys(keys).find((k) => keys[k] === combo);
      if (!actName) return;
      e.preventDefault();
      if (TOOL_IDS.includes(actName)) document.querySelector(`#toolbar [data-tool="${actName}"]`).click();
      else if (actName === 'settings') openSettings();
      else if (actName === 'help') openPanel('help');
      else if (actName === 'water') openPanel('water');
      else if (actName === 'guide') o.cmd({ type: 'tutorial', action: (r.tutorial && r.tutorial.step >= 0 && r.tutorial.step < r.tutorial.total) ? 'show' : 'start' });
      else if (actName === 'hide') { ui.classList.toggle('hidden'); pinnedHidden = ui.classList.contains('hidden'); }
      else if (actName === 'back') { if (panelName) openPanel(null); else if (o.electron && o.onDone) o.onDone(); }
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'Shift' && shiftHeld) { shiftHeld = false; updateCursorVisual(); }
    });
    window.addEventListener('blur', () => {
      shiftHeld = false; cursorDown = false;
      if (panning) panning = false;
      updateCursorVisual();
    });

    // auto-hide toolbar after inactivity (web mode)
    let pinnedHidden = false;
    function wake() {
      if (!o.interactive() || pinnedHidden) return;
      ui.classList.remove('hidden');
      clearTimeout(hideTimer);
      if (!o.electron) hideTimer = setTimeout(() => { if (!panelName && !ui.matches(':hover')) ui.classList.add('hidden'); }, 4500);
    }
    function setVisible(v) { ui.classList.toggle('hidden', !v); if (v) wake(); updateCursorVisual(); }

    // ---- live pond readouts
    const fmt = (v, dg) => (v >= 100 ? Math.round(v) : v.toFixed(dg));
    function rateReading(v, good, warn) { return v >= good[0] && v <= good[1] ? 'g' : v >= warn[0] && v <= warn[1] ? 'w' : 'b'; }
    function updateWater() {
      if (panelName !== 'water' || !r.eco) return;
      const rd = r.eco.r;
      for (const [k, , unit, good, warn, dg] of E.READINGS) {
        const v = rd[k] || 0, el = document.getElementById('rv-' + k); if (!el) return;
        const st = rateReading(v, good, warn), hi = Math.max(warn[1] === 1000 ? 100 : warn[1] * 1.25, 0.0001);
        el.textContent = fmt(v, dg) + (unit ? ' ' + unit : ''); el.className = st;
        const m = document.getElementById('rm-' + k); m.style.width = Math.min(100, (v / hi) * 100) + '%'; m.style.background = st === 'g' ? '#5fbf7f' : st === 'w' ? '#d0b060' : '#d06050';
        document.getElementById('rs-' + k).textContent = st === 'g' ? 'ok' : st === 'w' ? 'watch' : 'problem';
      }
      document.querySelectorAll('#panel [data-speed]').forEach((b) => b.classList.toggle('active', +b.dataset.speed === (r.settings.simSpeed || 1)));
      const log = document.getElementById('ecolog');
      if (log) log.innerHTML = (r.eco.ev || []).slice(-5).reverse().map((e) => `<div>- ${escHtml(e.text)}</div>`).join('');
    }
    function updateStat() {
      const el = document.getElementById('fishStat'); if (!el || state.selected == null) return;
      const q = r.status && r.status.get(state.selected);
      if (!q) { el.textContent = ''; return; }
      if (q[1] < 0) { el.innerHTML = '<span class="b">Dead.</span> <span class="muted">Net it out before it rots.</span>'; return; }
      const bar = (v, good) => `<span class="meter"><i style="width:${Math.round(v * 100)}%;background:${good ? '#5fbf7f' : '#d0b060'}"></i></span>`;
      el.innerHTML = `<div class="row"><label>Health</label>${bar(q[1], q[1] > 0.6)} ${Math.round(q[1] * 100)}%</div>` +
        (q[2] ? `<div class="row"><label>Hunger</label>${bar(q[2], q[2] < 0.7)} ${Math.round(q[2] * 100)}%</div>` : '') +
        `<div class="muted">${q[3] ? 'Stressed by: ' + escHtml(q[3]) : 'Doing fine.'}</div>`;
    }
    const tut = document.getElementById('tutorial');
    let tutKey = '';
    function renderTutorial() {
      const ti = r.tutorial, show = ti && ti.step >= 0 && ti.step < ti.total && o.interactive() && !(r.world && r.world.firstRun);
      document.querySelectorAll('#toolbar .pulse').forEach((b) => b.classList.remove('pulse'));
      if (!show) { tut.classList.add('hidden'); tutKey = ''; return; }
      if (!ti.dismissed && ti.tool) { const b = document.querySelector(ti.tool === 'water' ? '#toolbar [data-panel="water"]' : `#toolbar [data-tool="${ti.tool}"]`); if (b) b.classList.add('pulse'); }
      const key = JSON.stringify(ti); if (key === tutKey) return; tutKey = key;
      tut.classList.remove('hidden');
      if (ti.dismissed) { tut.className = 'box mini'; tut.innerHTML = ''; tut.appendChild(btn(`[${kp('guide') || 'G'}] Show setup guide`, () => o.cmd({ type: 'tutorial', action: 'show' }))); return; }
      tut.className = 'box';
      tut.innerHTML = `<div class="t-title">Step ${ti.step + 1}/${ti.total}: ${escHtml(ti.title)}</div><div>${escHtml(ti.text)}</div><div class="t-goal">${escHtml(ti.goal)}${ti.progress ? ' (' + escHtml(ti.progress) + ')' : ''}</div><div class="t-btns"></div>`;
      const bt = tut.querySelector('.t-btns');
      if (ti.id === 'done') bt.appendChild(btn('[Finish]', () => o.cmd({ type: 'tutorial', action: 'finish' })));
      else { bt.appendChild(btn('[Hide]', () => o.cmd({ type: 'tutorial', action: 'hide' }))); bt.appendChild(btn('[Skip guide]', () => { if (confirm('Skip the setup guide? You can restart it from settings.')) o.cmd({ type: 'tutorial', action: 'skip' }); })); }
    }
    const chooser = document.getElementById('chooser');
    function renderChooser() {
      const show = !!(r.world && r.world.firstRun) && o.interactive();
      if (!show) { if (!chooser.classList.contains('hidden')) chooser.classList.add('hidden'); return; }
      if (!chooser.classList.contains('hidden')) return;
      chooser.classList.remove('hidden');
      chooser.innerHTML = `<div class="t-title">Welcome to ASCII Garden</div><div>What would you like to look after? It starts out neglected, and a guide will walk you through bringing it back to life.</div>`;
      for (const [h, name, desc] of [['pond', 'A pond', 'Still water: lilies, koi and goldfish, frogs and turtles. Oxygen and algae are the big challenges.'],
        ['stream', 'A stream', 'Flowing water across your screens: riffles and pools, trout, dace and chub, crawfish under the stones. Cool and well oxygenated, but wood and silt build up.'],
        ['mixed', 'No preference', 'A pond with a creek running through it: a bit of both, leaning towards a pond.']]) {
        const b = document.createElement('button'); b.className = 'choice'; b.innerHTML = `<b>[ ${name} ]</b><br><span class="muted">${desc}</span>`;
        b.onclick = () => { o.cmd({ type: 'chooseHabitat', habitat: h }); chooser.classList.add('hidden'); };
        chooser.appendChild(b);
      }
    }
    const toasts = document.getElementById('toasts');
    let lastEv = null;
    function pollEvents() {
      if (!r.eco) return;
      const ev = r.eco.ev || [], maxId = ev.length ? ev[ev.length - 1].id : 0;
      if (lastEv === null || (r.world && r.world.firstRun)) { lastEv = maxId; return; }
      for (const e of ev) if (e.id > lastEv && o.interactive()) {
        const d = document.createElement('div'); d.className = 'toast ' + e.level; d.textContent = e.text; toasts.appendChild(d);
        setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 700); }, 7000);
        while (toasts.children.length > 4) toasts.firstChild.remove();
      }
      lastEv = Math.max(lastEv, maxId);
    }
    setInterval(() => { syncMode(false); updateWater(); updateStat(); renderTutorial(); pollEvents(); renderChooser(); }, 350);

    function refresh() {
      const changedMode = syncMode(false);
      updatePills();
      if (changedMode && panelName && !(panelName === 'inspect' && panel.contains(document.activeElement))) {
        renderPanel();
      }
    }

    syncMode(true);
    apply(state);
    setKeys(keys);
    return { apply, setKeys, setVisible, flash, refresh, get state() { return state; } };
  }

  root.PondUI = { createUI };
})(self);
