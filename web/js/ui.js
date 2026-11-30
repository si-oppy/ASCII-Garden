/* Toolbar, panels and pointer interaction. Tool state is shared across monitor windows via the host. */
(function (root) {
  'use strict';
  const S = root.PondSpecies;
  const $ = (s) => document.querySelector(s);

  const K = root.PondKeys, TOOL_IDS = ['feed', 'touch', 'plant', 'fish', 'wild', 'select', 'remove', 'shape'];
  const TOOL_NAMES = { feed: 'Feed', touch: 'Touch', plant: 'Plant', fish: 'Fish', wild: 'Wildlife', select: 'Inspect', remove: 'Remove', shape: 'Shape' };
  const BRUSHES = [['water', '~~', 'Dig water'], ['land', '##', 'Fill land'], ['deepen', 'vv', 'Deepen'], ['shallow', '^^', 'Make shallower'], ['stream', '>>', 'Draw stream (drag along the flow)'],
    ['erase', 'x>', 'Erase stream'], ['rock', '()', 'Add rocks'], ['unrock', ' x', 'Remove rocks'], ['smooth', '==', 'Smooth depth']];

  function createUI(o) {
    // o: { renderer, canvas, cmd(c), shareUi(patch), interactive, electron, onDone() }
    const r = o.renderer, ui = $('#ui'), panel = $('#panel'), status = $('#status');
    let state = { tool: 'feed', plant: 'lily', fish: 'kohaku', wild: 'greenfrog', selected: null, brush: 'water', brushSize: 80 };
    let panelName = null, hideTimer = 0, statusTimer = 0, keys = K.defaults().local;
    const kp = (id) => K.pretty(keys[id]);
    function setKeys(map) {
      keys = { ...K.defaults().local, ...map };
      document.querySelectorAll('#toolbar [data-tool]').forEach((b) => { b.textContent = (keys[b.dataset.tool] ? `[${kp(b.dataset.tool)}] ` : '') + TOOL_NAMES[b.dataset.tool]; });
      const sb = document.querySelector('#toolbar [data-panel="settings"]'); if (sb) sb.textContent = keys.settings ? `[${kp('settings')}] Settings` : 'Settings';
      const hb = document.querySelector('#toolbar [data-panel="help"]'); if (hb) hb.textContent = keys.help ? `[${kp('help')}] Help` : 'Help';
      const db = document.getElementById('done'); if (db) db.textContent = keys.back ? `[${kp('back')}] Done` : 'Done';
      if (panelName === 'help') renderPanel();
    }
    function openSettings() { if (o.electron && o.openMenu) o.openMenu(); else openPanel('settings'); }

    function flash(msg) {
      status.textContent = msg; status.classList.add('show');
      clearTimeout(statusTimer); statusTimer = setTimeout(() => status.classList.remove('show'), 1600);
    }
    function setState(patch) { o.shareUi ? o.shareUi(patch) : apply({ ...state, ...patch }); }
    function apply(s) {
      const prevSel = state.selected;
      state = { ...state, ...s };
      document.querySelectorAll('#toolbar [data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === state.tool));
      r.selectedId = state.selected;
      o.canvas.style.cursor = state.tool === 'select' ? 'pointer' : 'crosshair';
      if (state.tool !== 'plant') r.ghost = null;
      if (state.selected !== prevSel && panelName === 'inspect') renderPanel();
      if (state.selected == null && panelName === 'inspect') openPanel(null);
      if (panelName === 'plant' || panelName === 'fish' || panelName === 'wild' || panelName === 'shape') renderPanel();
      if (state.tool !== 'shape') { r.brush = null; r.streamPreview = null; }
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
    function btn(text, fn) { const b = document.createElement('button'); b.textContent = text; b.onclick = fn; return b; }

    function renderPanel() {
      panel.classList.toggle('hidden', !panelName);
      panel.innerHTML = '';
      if (!panelName) return;
      const h = document.createElement('h3'); panel.appendChild(h);
      if (panelName === 'shape') {
        h.textContent = 'Shape the pond  (click / drag on the pond)';
        const grid = document.createElement('div'); grid.className = 'grid';
        for (const [id, ic, name] of BRUSHES) {
          const b = document.createElement('button');
          b.innerHTML = `<span class="ic">${ic.replace(/</g, '&lt;')}</span>${name}`;
          b.classList.toggle('active', state.brush === id);
          b.onclick = () => setState({ brush: id, tool: 'shape' });
          grid.appendChild(b);
        }
        panel.appendChild(grid);
        panel.appendChild(slider('Brush size', 20, 300, 5, state.brushSize, (v) => v + 'px', (v) => setState({ brushSize: v })));
        const row = document.createElement('div'); row.className = 'row';
        row.insertAdjacentHTML('beforeend', '<label>Reshape pond</label>');
        for (const [k, n] of [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['full', 'Full screen']]) row.appendChild(btn(`[${n}]`, () => { if (confirm('Reshape the whole pond (' + n.toLowerCase() + ')? Plants and fish stay.')) o.cmd({ type: 'terrainPreset', size: k }); }));
        panel.appendChild(row);
        panel.appendChild(btn('[Remove all streams]', () => { if (confirm('Remove every stream?')) o.cmd({ type: 'clearStreams' }); }));
        const leg = document.createElement('div'); leg.className = 'muted'; leg.style.marginTop = '6px';
        leg.textContent = 'Streams carve a channel and push water in the direction you drag. Water flows around rocks and along the banks; fish face into the current.';
        panel.appendChild(leg);
      } else if (panelName === 'wild') {
        h.textContent = 'Wildlife  (click on the pond to release; frogs dropped on a pad sit on it)';
        const grid = document.createElement('div'); grid.className = 'grid';
        for (const sp of S.critters) {
          const b = document.createElement('button');
          b.innerHTML = `<span class="ic">${sp.icon.replace(/</g, '&lt;')}</span>${sp.name}`;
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
        h.textContent = isP ? 'Plants  (click / drag on the pond to place)' : 'Fish  (click on the pond to release)';
        const grid = document.createElement('div'); grid.className = 'grid';
        for (const sp of isP ? S.plants : S.fish) {
          const b = document.createElement('button');
          const icon = isP ? sp.icon : '><>';
          b.innerHTML = `<span class="ic">${icon.replace(/</g, '&lt;')}</span>${sp.name}${isP ? ` <span class="muted">${sp.kind[0]}</span>` : ''}`;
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
        if (!m && cname) { // wildlife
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
          const acts = document.createElement('div'); acts.className = 'row';
          acts.appendChild(btn('[Release]', () => { o.cmd({ type: 'removeCritter', id: state.selected }); setState({ selected: null }); }));
          acts.appendChild(btn('[Close]', () => setState({ selected: null })));
          panel.appendChild(acts);
          return;
        }
        if (!m) { h.textContent = 'Inspect  (click a fish or animal)'; return; }
        h.textContent = 'Fish: ' + m.name;
        const row = document.createElement('div'); row.className = 'row';
        row.innerHTML = '<label>Name</label><input type="text" maxlength="24">';
        const inp = row.querySelector('input'); inp.value = m.name;
        inp.addEventListener('change', () => o.cmd({ type: 'updateFish', id: m.id, patch: { name: inp.value } }));
        inp.addEventListener('keydown', (e) => e.stopPropagation());
        panel.appendChild(row);
        panel.appendChild(select('Variety', S.fish.map((f) => [f.id, f.name]), m.species, (v) => o.cmd({ type: 'updateFish', id: m.id, patch: { species: v } })));
        panel.appendChild(slider('Size', 30, 400, 1, Math.round(m.size), (v) => v + 'px', (v) => o.cmd({ type: 'updateFish', id: m.id, patch: { size: v } })));
        panel.appendChild(slider('Energy', 0.2, 3, 0.05, m.speedMul, (v) => v.toFixed(2) + 'x', (v) => o.cmd({ type: 'updateFish', id: m.id, patch: { speedMul: v } })));
        const acts = document.createElement('div'); acts.className = 'row';
        acts.appendChild(btn('[Release fish]', () => { o.cmd({ type: 'removeFish', id: m.id }); setState({ selected: null }); }));
        acts.appendChild(btn('[Close]', () => setState({ selected: null })));
        panel.appendChild(acts);
      } else if (panelName === 'settings') {
        h.textContent = 'Settings';
        const s = r.settings, set = (patch) => o.cmd({ type: 'settings', patch });
        panel.appendChild(select('Time of day', [['auto', 'Auto (follow clock)'], ['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']], s.theme, (v) => set({ theme: v })));
        panel.appendChild(select('Render style', [['ascii', 'ASCII'], ['pixel', 'Pixel art']], s.renderMode, (v) => set({ renderMode: v })));
        panel.appendChild(slider('Pixel size', 2, 8, 1, s.pixelSize, (v) => v + 'px', (v) => set({ pixelSize: v })));
        panel.appendChild(slider('Glyph size (ASCII)', 9, 24, 1, s.fontSize, (v) => v + 'px', (v) => set({ fontSize: v })));
        panel.appendChild(slider('Fish speed', 0.3, 2.5, 0.05, s.fishSpeed, (v) => v.toFixed(2) + 'x', (v) => set({ fishSpeed: v })));
        panel.appendChild(slider('Water motion', 0, 2.5, 0.05, s.waterActivity, (v) => v.toFixed(2) + 'x', (v) => set({ waterActivity: v })));
        panel.appendChild(select('Frame rate', [['60', '60 fps'], ['30', '30 fps (battery)'], ['20', '20 fps (low power)']], String(s.fps), (v) => set({ fps: +v })));
        panel.appendChild(check('Living ecosystem', s.ecosystem, (v) => set({ ecosystem: v })));
        panel.appendChild(check('Fish shadows', s.shadows, (v) => set({ shadows: v })));
        panel.appendChild(check('Surface wakes', s.wakes, (v) => set({ wakes: v })));
        panel.appendChild(check('Fireflies', s.fireflies, (v) => set({ fireflies: v })));
        const acts = document.createElement('div'); acts.className = 'row';
        acts.appendChild(btn('[Reset pond]', () => { if (confirm('Reset the pond to the default fish and plants?')) o.cmd({ type: 'reset' }); }));
        panel.appendChild(acts);
      } else if (panelName === 'help') {
        h.textContent = 'ASCII Garden';
        panel.insertAdjacentHTML('beforeend', `<div>
          <div><kbd>${kp('feed')}</kbd> Feed - click/drag to sprinkle food; hungry fish come to the surface.</div>
          <div><kbd>${kp('touch')}</kbd> Touch - tap to startle fish, drag to draw ripples.</div>
          <div><kbd>${kp('plant')}</kbd> Plant - choose a species, click/drag to plant. Marginal plants hug the banks.</div>
          <div><kbd>${kp('fish')}</kbd> Fish - choose a variety and click to release it.</div>
          <div><kbd>${kp('wild')}</kbd> Wildlife - release turtles, frogs, water striders, whirligigs, dragonflies, snails, tadpoles.</div>
          <div><kbd>${kp('select')}</kbd> Inspect - click a fish or animal to rename it, resize it or release it.</div>
          <div><kbd>${kp('remove')}</kbd> Remove - click a plant, fish or animal.</div>
          <div class="muted">Frogs croak more at night and snap up dragonflies, turtles bask on stones, fish hunt striders. Feed the fish well and they breed.</div>
          <div class="muted" style="margin-top:6px">Rest the cursor and curious fish will swim over. ${o.electron ? 'Click the tray icon for settings and hotkeys. <kbd>' + kp('back') + '</kbd> returns to wallpaper.' : '<kbd>' + kp('hide') + '</kbd> hides the toolbar.'}</div>
        </div>`);
      }
    }

    // toolbar
    document.querySelectorAll('#toolbar [data-tool]').forEach((b) => b.addEventListener('click', () => {
      const t = b.dataset.tool;
      setState({ tool: t });
      if (t === 'plant' || t === 'fish' || t === 'wild' || t === 'shape') { if (panelName !== t) openPanel(t); }
      else if (t === 'select') { panelName = 'inspect'; renderPanel(); }
      else if (panelName === 'plant' || panelName === 'fish' || panelName === 'wild' || panelName === 'shape' || panelName === 'inspect') openPanel(null);
    }));
    document.querySelectorAll('#toolbar [data-panel]').forEach((b) => b.addEventListener('click', () => (b.dataset.panel === 'settings' ? openSettings() : openPanel(b.dataset.panel))));
    if (o.electron) { $('#done').classList.remove('hidden'); $('#done').onclick = () => o.onDone && o.onDone(); }

    // pointer interaction on the pond
    const world = (e) => ({ x: r.view.x + e.clientX, y: r.view.y + e.clientY });
    let stroke = null;
    let down = false, lastAct = 0, lastPos = null, ptrTimer = 0, calmSince = 0, lastPtr = { x: 0, y: 0 };
    function act(p, first) {
      const now = performance.now();
      const tool = state.tool;
      if (tool === 'feed') { if (first || now - lastAct > 160) { o.cmd({ type: 'feed', x: p.x, y: p.y, count: first ? 6 : 2 }); lastAct = now; } }
      else if (tool === 'touch') { if (first) o.cmd({ type: 'touch', x: p.x, y: p.y }); else if (now - lastAct > 70) o.cmd({ type: 'touch', x: p.x, y: p.y, soft: true }); lastAct = now; }
      else if (tool === 'plant') {
        const sp = S.plantById[state.plant], gap = sp.size[0] * 0.8;
        if (first || !lastPos || Math.hypot(p.x - lastPos.x, p.y - lastPos.y) > gap) { o.cmd({ type: 'plant', species: state.plant, x: p.x, y: p.y }); lastPos = p; }
      } else if (tool === 'fish') { if (first) o.cmd({ type: 'addFish', species: state.fish, x: p.x, y: p.y }); }
      else if (tool === 'wild') { if (first) o.cmd({ type: 'addCritter', species: state.wild, x: p.x, y: p.y }); }
      else if (tool === 'shape') {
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
      }
      else if (tool === 'remove') { if (first || now - lastAct > 120) { o.cmd({ type: 'remove', x: p.x, y: p.y }); lastAct = now; } }
      else if (tool === 'select' && first) {
        const id = r.pickFish(p.x, p.y) ?? r.pickCritter(p.x, p.y);
        setState({ selected: id });
        if (id != null) { panelName = 'inspect'; renderPanel(); }
      }
    }
    o.canvas.addEventListener('pointerdown', (e) => {
      if (!o.interactive() || e.button !== 0) return;
      down = true; lastPos = null; o.canvas.setPointerCapture(e.pointerId); act(world(e), true);
    });
    o.canvas.addEventListener('pointerup', () => {
      down = false;
      if (stroke && stroke.length >= 4) o.cmd({ type: 'stream', pts: stroke, w: Math.max(16, state.brushSize * 0.45) });
      stroke = null; r.streamPreview = null;
    });
    o.canvas.addEventListener('pointermove', (e) => {
      const p = world(e);
      if (Math.hypot(p.x - lastPtr.x, p.y - lastPtr.y) > 4) calmSince = performance.now();
      lastPtr = p;
      r.cursor = p;
      if (o.interactive()) {
        r.ghost = state.tool === 'plant' ? { type: state.plant, x: p.x, y: p.y, size: S.plantById[state.plant].size[1] * 0.8 } : null;
        r.brush = state.tool === 'shape' ? { x: p.x, y: p.y, r: state.brush === 'stream' ? Math.max(16, state.brushSize * 0.45) : state.brushSize / 2, kind: state.brush } : null;
        r.hoverId = state.tool === 'select' || state.tool === 'remove' ? r.pickFish(p.x, p.y) ?? r.pickCritter(p.x, p.y) : null;
        if (down) act(p, false);
      }
      wake();
    });
    o.canvas.addEventListener('pointerleave', () => { r.ghost = null; r.hoverId = null; r.cursor = null; o.cmd({ type: 'pointer' }); });
    ptrTimer = setInterval(() => {
      if (!r.cursor || !o.interactive()) return;
      o.cmd({ type: 'pointer', x: r.cursor.x, y: r.cursor.y, calm: performance.now() - calmSince > 500 && !down });
    }, 120);
    void ptrTimer;

    window.addEventListener('keydown', (e) => {
      if (!o.interactive() || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      const combo = K.fromEvent(e); if (!combo) return;
      const act = Object.keys(keys).find((k) => keys[k] === combo);
      if (!act) return;
      e.preventDefault();
      if (TOOL_IDS.includes(act)) document.querySelector(`#toolbar [data-tool="${act}"]`).click();
      else if (act === 'settings') openSettings();
      else if (act === 'help') openPanel('help');
      else if (act === 'hide') { ui.classList.toggle('hidden'); pinnedHidden = ui.classList.contains('hidden'); }
      else if (act === 'back') { if (panelName) openPanel(null); else if (o.electron && o.onDone) o.onDone(); }
    });

    // auto-hide toolbar after inactivity (web mode)
    let pinnedHidden = false;
    function wake() {
      if (!o.interactive() || pinnedHidden) return;
      ui.classList.remove('hidden');
      clearTimeout(hideTimer);
      if (!o.electron) hideTimer = setTimeout(() => { if (!panelName && !ui.matches(':hover')) ui.classList.add('hidden'); }, 4000);
    }
    function setVisible(v) { ui.classList.toggle('hidden', !v); if (v) wake(); }

    apply(state);
    setKeys(keys);
    return { apply, setKeys, setVisible, flash, refresh: () => { if (panelName === 'inspect' || panelName === 'settings') {/* keep inputs stable */} }, get state() { return state; } };
  }

  root.PondUI = { createUI };
})(self);
