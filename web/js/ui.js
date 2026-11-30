/* Toolbar, panels and pointer interaction. Tool state is shared across monitor windows via the host. */
(function (root) {
  'use strict';
  const S = root.PondSpecies;
  const $ = (s) => document.querySelector(s);

  const K = root.PondKeys, TOOL_IDS = ['feed', 'touch', 'plant', 'fish', 'wild', 'select', 'remove', 'shape', 'net', 'gear'];
  const TOOL_NAMES = { feed: 'Feed', touch: 'Touch', plant: 'Plant', fish: 'Fish', wild: 'Wildlife', select: 'Inspect', remove: 'Remove', shape: 'Shape', net: 'Net', gear: 'Equip' };
  const E = root.PondEcology;
  const GEAR = [['aerator', '(o)', 'Aerator', 'Bubbles air through the water: the most reliable oxygen boost.'], ['filter', '[#]', 'Filter', 'Traps dirt and houses nitrifying bacteria. Clogs over time: click it with this tool to clean.'],
    ['uv', '-*-', 'UV clarifier', 'Kills floating algae that turns water green.'], ['drift', '=@=', 'Driftwood log', 'Decoration that floats; turtles climb on to bask.']];
  const BRUSHES = [['water', '~~', 'Dig water'], ['land', '##', 'Fill land'], ['deepen', 'vv', 'Deepen'], ['shallow', '^^', 'Make shallower'], ['stream', '>>', 'Draw stream (drag along the flow)'],
    ['erase', 'x>', 'Erase stream'], ['rock', '()', 'Add rocks'], ['unrock', ' x', 'Remove rocks'], ['smooth', '==', 'Smooth depth']];

  function createUI(o) {
    // o: { renderer, canvas, cmd(c), shareUi(patch), interactive, electron, onDone() }
    const r = o.renderer, ui = $('#ui'), panel = $('#panel'), status = $('#status');
    let state = { tool: 'feed', plant: 'lily', fish: 'kohaku', wild: 'greenfrog', selected: null, brush: 'water', brushSize: 80, netMode: 'skim', gear: 'aerator' };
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
      if (['plant', 'fish', 'wild', 'shape', 'net', 'gear'].includes(panelName)) renderPanel();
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
      if (panelName === 'net') {
        h.textContent = 'Net  (click / drag on the pond)';
        const row = document.createElement('div'); row.className = 'row';
        for (const [k, n, d] of [['skim', 'Skim', 'Scoop out floating leaves, twigs and dead fish'], ['vacuum', 'Vacuum', 'Suck up sludge from the bottom']]) {
          const b = btn(`[${n}]`, () => setState({ netMode: k, tool: 'net' })); b.title = d; b.classList.toggle('active', state.netMode === k); row.appendChild(b);
        }
        panel.appendChild(row);
        if (state.netMode === 'vacuum') panel.appendChild(slider('Nozzle size', 20, 600, 5, state.brushSize, (v) => v + 'px', (v) => setState({ brushSize: v })));
        const leg = document.createElement('div'); leg.className = 'muted';
        leg.textContent = state.netMode === 'skim' ? 'Also thins out overgrown duckweed. Leaves and twigs sink and rot, using up oxygen. Dead fish release ammonia. Driftwood logs are left alone (remove them with the Remove tool).' : 'Sludge (brown patches) releases nutrients that feed algae, uses oxygen, and turns into toxic hydrogen sulfide when oxygen runs out.';
        panel.appendChild(leg);
      } else if (panelName === 'gear') {
        h.textContent = 'Equipment  (click in the water to place; click a filter to clean it)';
        const grid = document.createElement('div'); grid.className = 'grid';
        for (const [id, ic, name, desc] of GEAR) {
          const b = document.createElement('button');
          b.innerHTML = `<span class="ic">${ic}</span>${name}`; b.title = desc;
          b.classList.toggle('active', state.gear === id);
          b.onclick = () => setState({ gear: id, tool: 'gear' });
          grid.appendChild(b);
        }
        panel.appendChild(grid);
        const g = GEAR.find((q) => q[0] === state.gear), leg = document.createElement('div'); leg.className = 'muted'; leg.style.marginTop = '6px'; leg.textContent = g ? g[3] : '';
        panel.appendChild(leg);
        const filters = (r.devices || []).filter((d) => d.kind === 'filter');
        if (filters.length) { const f = document.createElement('div'); f.className = 'muted'; f.textContent = 'Filters: ' + filters.map((d) => Math.round((1 - d.clog * 0.85) * 100) + '% flow').join(', '); panel.appendChild(f); }
      } else if (panelName === 'water') {
        h.textContent = 'Water  (hover a name for what it means)';
        const grid = document.createElement('div'); grid.className = 'read'; grid.id = 'readings';
        for (const [k, label, unit, , , , desc] of E.READINGS) grid.insertAdjacentHTML('beforeend', `<span class="lbl" title="${desc}">${label}</span><span id="rv-${k}"></span><span class="meter"><i id="rm-${k}"></i></span><span id="rs-${k}" class="muted"></span>`);
        panel.appendChild(grid);
        const acts = document.createElement('div'); acts.style.marginTop = '8px';
        const dch = document.createElement('label'); dch.innerHTML = '<input type="checkbox" checked> dechlorinate tap water '; const dc = dch.querySelector('input');
        acts.appendChild(dch);
        acts.appendChild(btn('[Top up]', () => o.cmd({ type: 'topUp', dechlor: dc.checked })));
        for (const f of [0.1, 0.25, 0.5]) acts.appendChild(btn(`[Change ${f * 100}%]`, () => o.cmd({ type: 'waterChange', fraction: f, dechlor: dc.checked })));
        panel.appendChild(acts);
        const adds = document.createElement('div');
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
        panel.appendChild(check('Bank erosion', s.erosion, (v) => set({ erosion: v })));
        panel.appendChild(select('Time speed', [1, 2, 5, 10, 20].map((v) => [String(v), v + 'x']), String(s.simSpeed), (v) => set({ simSpeed: +v })));
        panel.appendChild(check('Fish shadows', s.shadows, (v) => set({ shadows: v })));
        panel.appendChild(check('Surface wakes', s.wakes, (v) => set({ wakes: v })));
        panel.appendChild(check('Fireflies', s.fireflies, (v) => set({ fireflies: v })));
        const acts = document.createElement('div'); acts.className = 'row';
        acts.appendChild(btn('[Setup guide]', () => o.cmd({ type: 'tutorial', action: 'start' })));
        panel.appendChild(acts);
        const acts2 = document.createElement('div'); acts2.className = 'row'; acts2.insertAdjacentHTML('beforeend', '<label>Start over</label>');
        const hsel = document.createElement('select'); hsel.innerHTML = '<option value="pond">pond</option><option value="stream">stream</option><option value="mixed">pond + creek</option>';
        acts2.appendChild(hsel);
        acts2.appendChild(btn('[Neglected]', () => { if (confirm('Start over with a run-down ' + hsel.value + ' and the setup guide?')) o.cmd({ type: 'reset', scenario: 'neglected', habitat: hsel.value }); }));
        acts2.appendChild(btn('[Established]', () => { if (confirm('Start over with a healthy, stocked ' + hsel.value + '?')) o.cmd({ type: 'reset', scenario: 'established', habitat: hsel.value }); }));
        panel.appendChild(acts2);
        panel.appendChild(acts);
      } else if (panelName === 'help') {
        h.textContent = 'ASCII Garden';
        panel.insertAdjacentHTML('beforeend', `<div>
          <div><kbd>${kp('feed')}</kbd> Feed - click/drag to sprinkle food; hungry fish come to the surface.</div>
          <div><kbd>${kp('touch')}</kbd> Touch - tap the water to startle fish, drag to draw ripples. Drag a stone, boulder, flagstone or limb to move it (see what was hiding under it); drag on brush, roots, a fallen tree, weeds or lily pads to jiggle them and flush out hiding fish and tadpoles.</div>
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
      if (['plant', 'fish', 'wild', 'shape', 'net', 'gear'].includes(t)) { if (panelName !== t) openPanel(t); }
      else if (t === 'select') { panelName = 'inspect'; renderPanel(); }
      else if (['plant', 'fish', 'wild', 'shape', 'net', 'gear', 'inspect'].includes(panelName)) openPanel(null);
    }));
    document.querySelectorAll('#toolbar [data-panel]').forEach((b) => b.addEventListener('click', () => (b.dataset.panel === 'settings' ? openSettings() : openPanel(b.dataset.panel))));
    if (o.electron) { $('#done').classList.remove('hidden'); $('#done').onclick = () => o.onDone && o.onDone(); }

    // pointer interaction on the pond
    const world = (e) => ({ x: r.view.x + e.clientX, y: r.view.y + e.clientY });
    let stroke = null, ptrSpeed = 0;
    let down = false, lastAct = 0, lastPos = null, ptrTimer = 0, calmSince = 0, lastPtr = { x: 0, y: 0 };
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
        if (first || now - lastAct > 70) { o.cmd(state.netMode === 'vacuum' ? { type: 'vacuum', x: p.x, y: p.y, r: state.brushSize / 2 } : { type: 'net', x: p.x, y: p.y, r: 34 }); lastAct = now; }
      } else if (tool === 'gear' && first) {
        const near = (r.devices || []).find((d) => Math.hypot(d.x - p.x, d.y - p.y) < 24);
        if (near) o.cmd({ type: 'deviceAt', x: p.x, y: p.y });
        else if (state.gear === 'drift') o.cmd({ type: 'addDebris', kind: 'drift', x: p.x, y: p.y });
        else o.cmd({ type: 'placeDevice', kind: state.gear, x: p.x, y: p.y });
      }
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
      if (down && state.tool === 'touch') o.cmd({ type: 'touchEnd' });
      down = false;
      if (stroke && stroke.length >= 4) o.cmd({ type: 'stream', pts: stroke, w: Math.max(16, state.brushSize * 0.45) });
      stroke = null; r.streamPreview = null;
    });
    o.canvas.addEventListener('pointermove', (e) => {
      const p = world(e);
      if (Math.hypot(p.x - lastPtr.x, p.y - lastPtr.y) > 4) calmSince = performance.now();
      const nowT = performance.now(), dtp = Math.max(1, nowT - (lastPtr.t || nowT - 16));
      ptrSpeed = Math.max(ptrSpeed, (Math.hypot(p.x - lastPtr.x, p.y - lastPtr.y) / dtp) * 1000);
      lastPtr = { x: p.x, y: p.y, t: nowT };
      r.cursor = p;
      if (o.interactive()) {
        r.ghost = state.tool === 'plant' ? { type: state.plant, x: p.x, y: p.y, size: S.plantById[state.plant].size[1] * 0.8 } : null;
        r.brush = state.tool === 'net' ? { x: p.x, y: p.y, r: state.netMode === 'vacuum' ? state.brushSize / 2 : 34 } : state.tool === 'shape' ? { x: p.x, y: p.y, r: state.brush === 'stream' ? Math.max(16, state.brushSize * 0.45) : state.brushSize / 2, kind: state.brush } : null;
        r.hoverId = state.tool === 'select' || state.tool === 'remove' ? r.pickFish(p.x, p.y) ?? r.pickCritter(p.x, p.y) : null;
        if (down) act(p, false);
      }
      wake();
    });
    o.canvas.addEventListener('pointerleave', () => { r.ghost = null; r.hoverId = null; r.cursor = null; o.cmd({ type: 'pointer' }); });
    ptrTimer = setInterval(() => {
      if (!r.cursor || !o.interactive()) return;
      o.cmd({ type: 'pointer', x: r.cursor.x, y: r.cursor.y, calm: performance.now() - calmSince > 500 && !down, speed: ptrSpeed });
      ptrSpeed = 0;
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
      else if (act === 'water') openPanel('water');
      else if (act === 'guide') o.cmd({ type: 'tutorial', action: (r.tutorial && r.tutorial.step >= 0 && r.tutorial.step < r.tutorial.total) ? 'show' : 'start' });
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
      if (log) log.innerHTML = (r.eco.ev || []).slice(-5).reverse().map((e) => `<div>- ${e.text.replace(/</g, '&lt;')}</div>`).join('');
    }
    function updateStat() {
      const el = document.getElementById('fishStat'); if (!el || state.selected == null) return;
      const q = r.status && r.status.get(state.selected);
      if (!q) { el.textContent = ''; return; }
      if (q[1] < 0) { el.innerHTML = '<span class="b">Dead.</span> <span class="muted">Net it out before it rots.</span>'; return; }
      const bar = (v, good) => `<span class="meter"><i style="width:${Math.round(v * 100)}%;background:${good ? '#5fbf7f' : '#d0b060'}"></i></span>`;
      el.innerHTML = `<div class="row"><label>Health</label>${bar(q[1], q[1] > 0.6)} ${Math.round(q[1] * 100)}%</div>` +
        (q[2] ? `<div class="row"><label>Hunger</label>${bar(q[2], q[2] < 0.7)} ${Math.round(q[2] * 100)}%</div>` : '') +
        `<div class="muted">${q[3] ? 'Stressed by: ' + q[3] : 'Doing fine.'}</div>`;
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
      tut.innerHTML = `<div class="t-title">Step ${ti.step + 1}/${ti.total}: ${ti.title}</div><div>${ti.text.replace(/</g, '&lt;')}</div><div class="t-goal">${ti.goal}${ti.progress ? ' (' + ti.progress + ')' : ''}</div><div class="t-btns"></div>`;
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
      if (lastEv === null || (r.world && r.world.firstRun)) { lastEv = maxId; return; } // nothing to report until a habitat is chosen
      for (const e of ev) if (e.id > lastEv && o.interactive()) {
        const d = document.createElement('div'); d.className = 'toast ' + e.level; d.textContent = e.text; toasts.appendChild(d);
        setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 700); }, 7000);
        while (toasts.children.length > 4) toasts.firstChild.remove();
      }
      lastEv = Math.max(lastEv, maxId);
    }
    setInterval(() => { updateWater(); updateStat(); renderTutorial(); pollEvents(); renderChooser(); }, 500);

    apply(state);
    setKeys(keys);
    return { apply, setKeys, setVisible, flash, refresh: () => { if (panelName === 'inspect' || panelName === 'settings') {/* keep inputs stable */} }, get state() { return state; } };
  }

  root.PondUI = { createUI };
})(self);
