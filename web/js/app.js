/* Bootstrap. Two modes:
   - Electron (window.pondHost present): the simulation runs in the main process and streams
     snapshots to one window per monitor; this window renders its slice (?x,y,w,h).
   - Standalone (browser, Lively Wallpaper, Wallpaper Engine): simulation runs in the page. */
(function () {
  'use strict';
  const q = new URLSearchParams(location.search);
  const host = window.pondHost;
  const canvas = document.getElementById('pond');
  const now = () => performance.now() / 1000;

  let view, renderer, ui, sim = null, mode = q.get('mode') || 'web';
  const interactive = () => mode !== 'wallpaper';

  if (host) {
    view = { x: +q.get('x') || 0, y: +q.get('y') || 0, w: +q.get('w') || innerWidth, h: +q.get('h') || innerHeight };
    renderer = new PondRenderer(canvas, view);
    renderer.delay = 2.5 / 60;
    host.onWorld((w) => { renderer.setWorld(w); ui && ui.refresh(); });
    host.onSnap((s) => renderer.pushSnap(s, now()));
    host.onUi((s) => ui && ui.apply(s));
    ui = PondUI.createUI({ renderer, canvas, cmd: host.cmd, shareUi: host.shareUi, interactive, electron: true, onDone: host.done, openMenu: host.openMenu });
    if (host.onKeys) host.onKeys((k) => ui.setKeys(k));
    ui.setVisible(interactive());
    if (!interactive()) renderer.resetZoom(true);
    window.addEventListener('resize', () => { view = { ...view, w: innerWidth, h: innerHeight }; renderer.setView(view); });
    host.ready();
  } else {
    view = { x: 0, y: 0, w: innerWidth, h: innerHeight };
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('ascii-garden') || 'null'); } catch (e) { /* storage unavailable */ }
    sim = PondSim.createSim({ rects: [{ ...view }], state: saved });
    renderer = new PondRenderer(canvas, view);
    renderer.delay = 1 / 60;
    let lastVersion = -1, lastTerrain = -1;
    const cmd = (c) => sim.command(c);
    ui = PondUI.createUI({ renderer, canvas, cmd, interactive, electron: false });
    ui.setVisible(true);
    setTimeout(() => ui.flash('Scroll to switch tools · Ctrl+Scroll to zoom · ? for help'), 800);
    window.addEventListener('resize', () => {
      view = { x: 0, y: 0, w: innerWidth, h: innerHeight };
      sim.setRects([{ ...view }]); renderer.setView(view);
    });
    const save = () => { try { localStorage.setItem('ascii-garden', JSON.stringify(sim.serialize())); } catch (e) { /* ignore */ } };
    setInterval(save, 15000); window.addEventListener('beforeunload', save);
    let acc = 0, last = now();
    sim.tick = () => {
      const speed = sim.settings.simSpeed || 1, dt = 1 / 60;
      const t = now(); acc = Math.min(acc + Math.min(0.25, t - last) * speed, dt * speed * 12); last = t;
      let stepped = false;
      while (acc >= dt) { sim.step(dt); acc -= dt; stepped = true; }
      if (stepped) renderer.pushSnap(sim.snapshot(), now());
      if (sim.version !== lastVersion) {
        lastVersion = sim.version;
        const tv = sim.terrainVersion, withT = tv !== lastTerrain; lastTerrain = tv;
        renderer.setWorld(sim.worldInfo(withT)); ui && ui.refresh(); setTimeout(save, 500);
      }
    };
  }

  let lastFrame = 0;
  function frame(ms) {
    requestAnimationFrame(frame);
    if (sim) sim.tick();
    const fps = renderer.settings.fps || 60;
    if (fps < 58 && ms - lastFrame < 1000 / fps - 2) return;
    lastFrame = ms;
    renderer.render(now());
  }
  requestAnimationFrame(frame);
  window.__pond = { renderer, sim };
})();
