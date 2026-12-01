/* Pond ecology: water chemistry, organism tolerances / health, floating debris, equipment,
   bank erosion and silt, starting scenarios and the guided setup tutorial.
   Concentrations use real-world units (mg/L = ppm, dKH/dGH, deg C) with simplified rates. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./noise.js'), require('./species.js'));
  else root.PondEcology = factory(root.PondNoise, root.PondSpecies);
})(typeof self !== 'undefined' ? self : this, function (N, S) {
  'use strict';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const PI = Math.PI;

  // ---------------------------------------------------------------- tolerances
  const TOL = {
    koi: { t: [4, 30], doMin: 5, nh3: 0.02, no2: 0.5, no3: 80, ph: [6.8, 8.6], gh: 3, hardy: 1 },
    goldfish: { t: [2, 32], doMin: 4, nh3: 0.03, no2: 0.8, no3: 100, ph: [6.5, 8.6], gh: 2, hardy: 1.3 },
    orfe: { t: [4, 26], doMin: 6.5, nh3: 0.015, no2: 0.3, no3: 60, ph: [7, 8.5], gh: 4, hardy: 0.7 },
    turtle: { t: [10, 34], doMin: 0, nh3: 0.2, no2: 3, no3: 200, ph: [6, 9], gh: 0, hardy: 2 },
    frog: { t: [5, 30], doMin: 2, nh3: 0.05, no2: 0.5, no3: 120, ph: [6.3, 8.5], gh: 0, hardy: 0.9, cl: 0.01 },
    tadpole: { t: [8, 30], doMin: 3.5, nh3: 0.02, no2: 0.3, no3: 80, ph: [6.5, 8.5], gh: 0, hardy: 0.7, cl: 0.01 },
    snail: { t: [2, 32], doMin: 3, nh3: 0.05, no2: 1, no3: 150, ph: [6.8, 8.8], gh: 4, hardy: 1 },
    trout: { t: [2, 20], doMin: 7, nh3: 0.01, no2: 0.2, no3: 50, ph: [6.5, 8.5], gh: 3, hardy: 0.7 },
    stream: { t: [2, 26], doMin: 6, nh3: 0.02, no2: 0.4, no3: 70, ph: [6.5, 8.5], gh: 3, hardy: 0.9 },
    minnow: { t: [2, 30], doMin: 4, nh3: 0.03, no2: 0.8, no3: 100, ph: [6.5, 8.6], gh: 2, hardy: 1.4 },
    sunfish: { t: [4, 30], doMin: 4.5, nh3: 0.02, no2: 0.5, no3: 80, ph: [6.5, 8.5], gh: 3, hardy: 1.2 },
    crawfish: { t: [4, 26], doMin: 5, nh3: 0.03, no2: 0.5, no3: 100, ph: [6.8, 8.6], gh: 5, hardy: 1, cl: 0.01 },
  };
  const FISH_GROUP = { goldfish: 'goldfish', comet: 'goldfish', shubunkin: 'goldfish', orfe: 'orfe', browntrout: 'trout', rainbowtrout: 'trout',
    dace: 'stream', chub: 'stream', minnow: 'minnow', shiner: 'minnow', pumpkinseed: 'sunfish' };
  const fishTol = (id) => TOL[FISH_GROUP[id] || 'koi'];
  const CRIT_TOL = { 1: 'turtle', 2: 'frog', 7: 'tadpole', 6: 'snail', 9: 'crawfish' };
  const PLANT_W = { lily: 1, lotus: 1.5, poppy: 0.4, duckweed: 0, lettuce: 0.5, hyacinth: 0.8, cattail: 0.6, reed: 0.5, papyrus: 0.6, iris: 0.4, horsetail: 0.3, eelgrass: 1.4, hornwort: 1.8 };
  const MARGINAL = { cattail: 1, reed: 1, papyrus: 1, iris: 1, horsetail: 1, lotus: 1, roots: 1, shrub: 1, fallentree: 1, brush: 1, boulder: 1 };

  // readings shown in the UI: [key, label, unit, good range, warn range, digits, explanation]
  const READINGS = [
    ['temp', 'Temperature', 'C', [10, 26], [4, 30], 1, 'Warm water holds less oxygen. Shade from floating plants keeps the pond cool.'],
    ['DO', 'Oxygen (O2)', 'mg/L', [6.5, 20], [5, 20], 1, 'Fish breathe dissolved oxygen. Plants and algae make it by day and use it at night; aerators, streams and filters add it.'],
    ['CO2', 'Carbon dioxide', 'mg/L', [0, 6], [0, 15], 1, 'Released by fish, rot and plants at night. High CO2 lowers pH.'],
    ['TAN', 'Ammonia (total)', 'ppm', [0, 0.25], [0, 1], 2, 'From fish waste, uneaten food and rotting matter. Bacteria in filters turn it into nitrite.'],
    ['NH3', 'Free ammonia (toxic)', 'ppm', [0, 0.01], [0, 0.03], 3, 'The toxic part of ammonia. Rises sharply with higher pH and temperature.'],
    ['NO2', 'Nitrite', 'ppm', [0, 0.25], [0, 0.8], 2, 'Toxic middle step of the nitrogen cycle. A second group of bacteria turns it into nitrate.'],
    ['NO3', 'Nitrate', 'ppm', [0, 40], [0, 80], 0, 'Mostly harmless food for plants and algae. Water changes and plants remove it.'],
    ['PO4', 'Phosphate', 'ppm', [0, 0.5], [0, 1.5], 2, 'Fuels algae. Comes from fish food and rot.'],
    ['pH', 'pH', '', [6.8, 8.4], [6.5, 8.8], 1, 'Acidity. Set by KH buffer and CO2. Below 6.5 the filter bacteria stall.'],
    ['KH', 'KH (buffer)', 'dKH', [4, 12], [2, 14], 1, 'Carbonate hardness keeps pH stable. The nitrogen cycle uses it up; add pH buffer or change water.'],
    ['GH', 'GH (minerals)', 'dGH', [4, 14], [2, 18], 1, 'Calcium and magnesium. Snails and fish need some for shells and bones.'],
    ['H2S', 'Hydrogen sulfide', 'ppm', [0, 0.005], [0, 0.02], 3, 'Rotten-egg gas from sludge when oxygen runs out. Very toxic. Vacuum the sludge.'],
    ['Cl', 'Chlorine', 'ppm', [0, 0.01], [0, 0.05], 2, 'Comes with untreated tap water. Kills bacteria and burns gills. Use dechlorinator.'],
    ['algae', 'Algae (green water)', '%', [0, 25], [0, 50], 0, 'Feeds on nitrate and phosphate in sunlight. A bloom can crash and use up all the oxygen.'],
    ['turb', 'Cloudiness', '%', [0, 25], [0, 50], 0, 'Algae plus stirred-up silt. Filters and UV clarifiers clear it.'],
    ['level', 'Water level', '%', [93, 100], [80, 100], 0, 'Water evaporates. Top up with dechlorinated water.'],
    ['bact', 'Filter bacteria', '%', [60, 1000], [30, 1000], 0, 'Nitrifying bacteria colonies. They grow on filters, rocks and plants and need oxygen and ammonia.'],
  ];

  // ---------------------------------------------------------------- tutorial
  const TUTORIAL = [
    { id: 'welcome', title: 'A neglected pond', tool: 'water',
      text: 'This pond has been left alone for a long time: the water is green and smelly, the level is low, leaves and twigs are rotting in it, and the two goldfish are struggling.\n\nStart by testing the water. Open the Water panel to see what is going on.',
      goal: 'Open the Water panel', check: (e) => e.tut.flags.openWater },
    { id: 'skim', title: 'Net out the debris', tool: 'net',
      text: 'Floating leaves and twigs sink and rot. Rotting uses up oxygen and releases ammonia.\n\nPick the Net tool and click or drag over the debris to scoop it out. Big logs (driftwood) are worth keeping: turtles bask on them.',
      goal: 'Remove 6 pieces of debris', count: 'debris', need: 6 },
    { id: 'vacuum', title: 'Vacuum the sludge', tool: 'net',
      text: 'The brown patches on the bottom are sludge: years of rotted leaves and waste. It feeds algae, uses oxygen, and when oxygen runs out it gives off toxic hydrogen sulfide.\n\nIn the Net panel switch to Vacuum and drag over the brown patches.',
      goal: 'Get sludge below 20%', check: (e) => e.siltMean() < 0.2 },
    { id: 'topup', title: 'Top up the water', tool: 'water',
      text: 'The water level has dropped from evaporation, which shrinks the pond and concentrates everything in it.\n\nIn the Water panel press "Top up". Keep "dechlorinate" ticked: tap water contains chlorine, which kills filter bacteria and burns fish gills.',
      goal: 'Water level above 97% with no chlorine', check: (e) => e.T().level > 0.97 && e.c.Cl < 0.02 },
    { id: 'aerate', title: 'Add an aerator', tool: 'gear',
      text: 'Fish need at least 5 mg/L of dissolved oxygen (orfe need more). Algae make oxygen by day but use it at night, so ponds often run short before dawn.\n\nOpen the Equipment tool and place an aerator in the water. Streams and filter returns also add oxygen.',
      goal: 'Place an aerator', check: (e) => e.count('aerator') > 0 },
    { id: 'filter', title: 'Filter and bacteria', tool: 'gear',
      text: 'Fish waste becomes ammonia. Bacteria turn ammonia into nitrite (also toxic) and then into nitrate (mostly harmless plant food). This is the nitrogen cycle.\n\nThe bacteria live on surfaces, mostly in filters. Place a filter, then press "Add bacteria starter" in the Water panel to seed it.',
      goal: 'Place a filter and add bacteria starter', check: (e) => e.count('filter') > 0 && e.tut.flags.bacteria },
    { id: 'plants', title: 'Plant it up', tool: 'plant',
      text: 'Plants soak up nitrate and phosphate, which starves algae. Submerged plants like hornwort and eelgrass add oxygen. Floating plants shade and cool the water. Marginal plants (cattail, reeds, iris) hold the banks together and stop erosion.\n\nAdd at least 5 plants, including a hornwort or eelgrass.',
      goal: 'Add 5 plants (one oxygenator)', count: 'plants', need: 5, check: (e) => e.tut.flags.oxygenator },
    { id: 'cycle', title: 'Let the pond cycle', tool: 'water',
      text: 'Now the bacteria need time to grow. Watch ammonia fall, nitrite rise and fall, and nitrate build up. Use the time speed buttons in the Water panel to fast-forward.\n\nIf nitrite climbs above 1 ppm, do a 25% water change. Keep KH above 3 with pH buffer or the bacteria will stall.',
      goal: 'Ammonia and nitrite below 0.25, bacteria above 25%', check: (e) => e.c.TAN < 0.25 && e.c.NO2 < 0.25 && e.c.b1 > 0.25 },
    { id: 'stock', title: 'Add fish slowly', tool: 'fish',
      text: 'The pond is ready for more fish. Each species has its own needs: koi like cool, clean water, goldfish are hardy, and golden orfe need lots of oxygen. Inspect a fish to see its health and what is stressing it.\n\nAdd a few fish. Too many at once overwhelms the bacteria.',
      goal: 'Add 3 fish', count: 'fish', need: 3 },
    { id: 'feed', title: 'Feed carefully', tool: 'feed',
      text: 'Fish also graze algae and plants, but a little food keeps them healthy and lets them breed. Food that is not eaten sinks and rots into ammonia and sludge.\n\nDrop a small pinch of food.',
      goal: 'Feed the fish twice', count: 'feed', need: 2 },
    { id: 'done', title: 'Your pond is set up', tool: null,
      text: 'Nice work. To keep it healthy:\n- Check the Water panel now and then.\n- Net out leaves and dead fish quickly; they rot.\n- Clean the filter when its flow drops (click it with the Equipment tool).\n- Top up evaporated water and change 10-25% if nitrate gets high.\n- Plant the banks to stop erosion.\n\nPress Finish to close the guide. You can restart it from the settings menu.',
      goal: 'Finish', check: () => false },
  ];

  function create(ctx) {
    const st = ctx.st, rng = ctx.rng, rand = ctx.rand, T = () => ctx.terr();
    const FL = [0, 0];
    const defaults = () => ({
      temp: 18, DO: 8.5, CO2: 2, TAN: 0.02, NO2: 0.02, NO3: 10, PO4: 0.2, KH: 6, GH: 8, algae: 0.05, sed: 0.03, H2S: 0, Cl: 0, pH: 7.6, NH3: 0, turb: 0.08,
      b1: 0.9, b2: 0.9, barley: 0, nextEv: 1,
    });
    st.eco = st.eco || defaults();
    st.debris = st.debris || [];
    st.devices = st.devices || [];
    st.events = st.events || [];
    st.tutorial = st.tutorial || { step: -1, flags: {}, counters: {}, dismissed: false };
    let acc = 0, erodeAcc = 0, siltDirty = 0, vol = { V: 1, Vn: 1, wet: 1, terrV: -1 };
    const c = () => st.eco;

    function event(text, level) {
      const e = st.eco; st.events.push({ id: e.nextEv++, t: st.time, text, level: level || 'info' });
      if (st.events.length > 40) st.events.shift();
    }
    function count(kind) { return st.devices.reduce((n, d) => n + (d.kind === kind), 0); }
    function hourNow() {
      const th = st.settings.theme;
      if (th === 'day') return 13; if (th === 'dusk') return 19; if (th === 'night') return 1;
      const d = new Date(); return d.getHours() + d.getMinutes() / 60;
    }
    function siltMean() {
      const t = T(), ld = t.levelDrop(); let s = 0, n = 0;
      for (let k = 0; k < t.silt.length; k++) if (t.depth[k] - ld > 0.04) { s += t.silt[k]; n++; }
      return n ? s / n : 0;
    }
    function volume() {
      const t = T();
      if (vol.terrV === t.version) return vol;
      const ld = t.levelDrop(); let V = 0, wet = 0;
      for (let k = 0; k < t.depth.length; k++) { const d = t.depth[k] - ld; if (d > 0.04 && !t.rock[k]) { V += d; wet++; } }
      const area = st.rects.reduce((a, r) => a + r.w * r.h, 0);
      const Vref = (area / (t.tile * t.tile)) * 0.45;
      vol = { V, wet, Vn: Math.max(0.12, V / Vref), terrV: t.version };
      return vol;
    }

    // ---------------------------------------------------------------- chemistry (1 s steps)
    function chemistry(dt) {
      const e = st.eco, t = T(), v = volume(), Vn = v.Vn;
      const h = hourNow(), sun = Math.max(0, Math.sin(((h - 6) / 12) * PI));
      let floatArea = 0, plantW = 0, oxy = 0;
      for (const p of st.plants) {
        const w = PLANT_W[p.type] || 0; plantW += w * (p.size / 60);
        if (p.type === 'eelgrass' || p.type === 'hornwort') oxy += p.size / 60;
        const sp = S.plantById[p.type]; if (sp && sp.kind === 'floating') floatArea += (p.size * p.size) * (p.type === 'duckweed' ? 1.5 : 0.8);
        if (p.type === 'duckweed') plantW += p.size / 120;
      }
      const pondArea = Math.max(1, v.wet * t.tile * t.tile);
      const shade = clamp(floatArea / pondArea, 0, 0.9);
      const plantN = clamp(plantW / (25 * Vn), 0, 2.5);
      let stockW = 0;
      for (const f of st.fish) if (!f.dead) stockW += Math.pow(f.size / 150, 2.2);
      for (const cr of st.critters) stockW += cr.code === 1 ? 1.2 : cr.code === 2 ? 0.15 : cr.code === 6 ? 0.02 : cr.code === 9 ? 0.05 : 0;
      const stock = stockW / (20 * Vn);
      let deadW = 0; for (const f of st.fish) if (f.dead) deadW += Math.pow(f.size / 150, 2.2) * (1 - (f.decay || 0));
      let debrisW = 0; for (const d of st.debris) debrisW += d.kind === 'leaf' ? 0.02 : d.kind === 'twig' ? 0.04 : 0.02;
      const sm = siltMean();
      const bod = sm * 2.2 + debrisW / Vn * 0.6 + deadW / Vn * 1.5 + st.food.length * 0.004 / Vn;
      // filters: bacteria home, flow and mechanical cleaning
      let filt = 0; for (const d of st.devices) if (d.kind === 'filter') filt += 1 - d.clog * 0.85;
      const aer = 0.0022 + 0.0035 * clamp(t.streams.reduce((a, s) => a + s.pts.length / 2, 0) / (40 * Vn), 0, 2) + 0.012 * count('aerator') / Vn + 0.004 * filt / Vn;
      const uv = count('uv');
      // temperature follows the air, damped by shade and depth
      const air = 18 + 7 * Math.sin(((h - 9) / 24) * 2 * PI) - shade * 2 - (st.habitat === 'stream' ? 4 : st.habitat === 'mixed' ? 1.5 : 0); // streams run cool
      e.temp += (air - e.temp) * 0.0006 * dt;
      const sat = 14.6 - 0.41 * e.temp + 0.008 * e.temp * e.temp - 0.000078 * e.temp ** 3;
      const light = sun * (1 - shade * 0.6) * (1 - clamp(e.algae * 0.9 + e.sed, 0, 1) * 0.4);
      const photo = light * (plantN * 0.0035 + oxy / (8 * Vn) * 0.004 + e.algae * 0.012);
      const resp = stock * 0.0035 + plantN * 0.0007 + e.algae * 0.003 + bod * 0.006 + e.b1 * 0.0004;
      e.DO = clamp(e.DO + (aer * (sat - e.DO) + photo - resp) * dt, 0, 20);
      e.CO2 = Math.max(0.1, e.CO2 + (aer * 1.3 * (0.6 - e.CO2) + (resp - photo) * 1.3) * dt);
      const doF = e.DO / (e.DO + 2), phF = clamp((e.pH || 7.4) - 5.6, 0.1, 1.4) / 1.4, tF = clamp(e.temp / 20, 0.25, 1.3);
      const cap = clamp(0.2 + 0.8 * filt + 0.06 * st.plants.length / Math.max(1, 10 * Vn) + 0.002 * t.rock.reduce((a, b) => a + b, 0), 0.2, 2.5);
      // nitrogen cycle
      const tanIn = stock * 0.00012 + bod * 0.00009 + deadW / Vn * 0.0005;
      const nit1 = e.b1 * 0.004 * (e.TAN / (e.TAN + 0.5)) * doF * phF * tF;
      const nit2 = e.b2 * 0.005 * (e.NO2 / (e.NO2 + 0.5)) * doF * phF * tF;
      const upTAN = (plantN * 0.0003 + e.algae * 0.001) * e.TAN / (e.TAN + 0.3);
      const upNO3 = (plantN * 0.00015 + e.algae * 0.0006) * e.NO3 / (e.NO3 + 5) + sm * 0.00005 * e.NO3 / (e.NO3 + 5);
      e.TAN = Math.max(0, e.TAN + (tanIn - nit1 - upTAN) * dt);
      e.NO2 = Math.max(0, e.NO2 + (nit1 - nit2) * dt);
      e.NO3 = Math.max(0, e.NO3 + (nit2 * 3.3 - upNO3) * dt);
      e.PO4 = Math.max(0, e.PO4 + (tanIn * 0.15 + sm * 0.00002 - (plantN * 0.00004 + e.algae * 0.0002) * e.PO4 / (e.PO4 + 0.2)) * dt);
      const grow = (b, food) => 0.0012 * b * (1 - b / cap) * (food / (food + 0.2)) * doF * phF * tF;
      e.b1 = clamp(e.b1 + (grow(e.b1, e.TAN) - (e.TAN < 0.005 ? 0.00008 * e.b1 : 0) - e.Cl * 0.08 * e.b1 + 0.000004) * dt, 0, cap);
      e.b2 = clamp(e.b2 + (grow(e.b2, e.NO2 + e.TAN * 0.2) - (e.NO2 < 0.005 && e.TAN < 0.005 ? 0.00008 * e.b2 : 0) - e.Cl * 0.08 * e.b2 + 0.000003) * dt, 0, cap);
      e.KH = clamp(e.KH - nit1 * 0.4 * dt, 0, 20);
      e.pH = clamp(7 + Math.log10((3 * Math.max(0.05, e.KH)) / Math.max(0.1, e.CO2)), 5.2, 9.4);
      const snails = st.critters.filter((q) => q.code === 6).length;
      e.GH = clamp(e.GH - (0.0000015 * snails + 0.0000008) * dt, 0, 25);
      // algae
      const nut = Math.min(e.NO3 / (e.NO3 + 10), e.PO4 / (e.PO4 + 0.3));
      const aGrow = 0.0007 * light * nut * tF * (1 - clamp(plantN * 0.25, 0, 0.6));
      e.barley = Math.max(0, e.barley - dt / 1800);
      const aDie = 0.00012 + uv * 0.0012 / Vn + e.barley * 0.0005 + (e.algae > 0.85 ? 0.0004 : 0);
      const dA = e.algae * (aGrow * (1 - e.algae) - aDie) + 0.0000004;
      e.algae = clamp(e.algae + dA * dt, 0, 1);
      // dead algae settles as sludge
      if (dA < 0 && e.algae > 0.05) addSiltEverywhere(-dA * dt * 0.05);
      // suspended sediment and cloudiness
      e.sed = clamp(e.sed + (stock * 0.000015 - 0.0012 * e.sed - 0.003 * filt / Vn * e.sed) * dt, 0, 1);
      if (e.sed > 0.01) addSiltEverywhere(0.0012 * e.sed * dt * 0.02);
      e.H2S = e.DO < 2 ? e.H2S + sm * 0.0004 * ((2 - e.DO) / 2) * dt : Math.max(0, e.H2S - 0.004 * e.H2S * (e.DO / 4) * dt);
      e.Cl = Math.max(0, e.Cl - e.Cl * (0.0004 + aer * 0.08) * dt);
      t.level = clamp(t.level - 0.0000045 * clamp(e.temp / 20, 0.3, 2) * dt, 0.3, 1);
      // filters clog with sludge and feeding
      for (const d of st.devices) if (d.kind === 'filter') {
        const was = d.clog; d.clog = clamp(d.clog + (0.000025 + sm * 0.00004 + e.sed * 0.00004) * dt, 0, 1);
        if (was < 0.75 && d.clog >= 0.75) event('A filter is clogged and losing flow. Click it with the Equipment tool to clean it.', 'warn');
      }
      // derived readings
      const pKa = 0.09018 + 2729.92 / (e.temp + 273.15);
      e.NH3 = e.TAN / (1 + Math.pow(10, pKa - e.pH));
      e.turb = clamp(e.algae * 0.9 + e.sed, 0, 1);
      e.stock = stock; e.plantN = plantN; e.shade = shade; e.sun = sun; e.sat = sat; e.cap = cap; e.Vn = Vn; e.silt = sm;
      alarms();
    }
    function alarms() {
      const e = st.eco, a = st.alarm || (st.alarm = {});
      const chk = (key, bad, text) => { if (bad && !a[key]) { event(text, 'warn'); a[key] = true; } else if (!bad) a[key] = false; };
      chk('do', e.DO < 4, 'Oxygen is dangerously low. Fish are gasping at the surface. Add an aerator or remove rotting matter.');
      chk('nh3', e.NH3 > 0.03, 'Toxic ammonia is high. Do a water change and add bacteria starter.');
      chk('no2', e.NO2 > 1, 'Nitrite is high. Do a 25% water change.');
      chk('ph', e.pH < 6.5, 'pH is crashing. Add pH buffer (KH).');
      chk('h2s', e.H2S > 0.01, 'Hydrogen sulfide is rising from the sludge. Vacuum the bottom and aerate.');
      chk('cl', e.Cl > 0.05, 'Chlorine in the water! Add dechlorinator.');
      chk('bloom', e.algae > 0.6, 'Algae bloom: the water is turning green. Add plants, barley straw or a UV clarifier.');
      chk('level', T().level < 0.85, 'The water level is low. Top up the pond.');
    }

    // ---------------------------------------------------------------- health
    function stress(tol) {
      const e = st.eco; let s = 0, top = 0, why = '';
      const add = (v, label) => { if (v > 0) { s += v; if (v > top) { top = v; why = label; } } };
      add(e.temp < tol.t[0] ? (tol.t[0] - e.temp) / 5 : e.temp > tol.t[1] ? (e.temp - tol.t[1]) / 4 : 0, e.temp < tol.t[0] ? 'too cold' : 'too warm');
      if (tol.doMin) add(e.DO < tol.doMin ? ((tol.doMin - e.DO) / tol.doMin) * 2.5 : 0, 'low oxygen');
      add(e.NH3 > tol.nh3 ? (e.NH3 / tol.nh3 - 1) * 0.8 : 0, 'ammonia');
      add(e.NO2 > tol.no2 ? (e.NO2 / tol.no2 - 1) * 0.6 : 0, 'nitrite');
      add(e.NO3 > tol.no3 ? (e.NO3 / tol.no3 - 1) * 0.3 : 0, 'nitrate');
      add(e.pH < tol.ph[0] ? tol.ph[0] - e.pH : e.pH > tol.ph[1] ? e.pH - tol.ph[1] : 0, e.pH < tol.ph[0] ? 'acidic water' : 'alkaline water');
      if (tol.gh) add(e.GH < tol.gh ? ((tol.gh - e.GH) / tol.gh) * 0.4 : 0, 'soft water');
      add(e.H2S > 0.005 ? e.H2S / 0.02 : 0, 'hydrogen sulfide');
      add(e.Cl > (tol.cl || 0.02) ? e.Cl / 0.05 : 0, 'chlorine');
      return { s: s / tol.hardy, why };
    }
    let stressCache = {}, stressT = -1;
    function cachedStress(key, tol) {
      if (stressT !== Math.floor(st.time)) { stressCache = {}; stressT = Math.floor(st.time); }
      return stressCache[key] || (stressCache[key] = stress(tol));
    }
    // returns new health (0..1) and the main reason
    function healthStep(obj, tolKey, tol, dt) {
      const r = cachedStress(tolKey, tol);
      let dh = r.s < 0.05 ? 0.0015 : -r.s * 0.0025;
      if ((obj.hunger || 0) > 0.92) dh -= 0.0006;
      obj.health = clamp((obj.health == null ? 1 : obj.health) + dh * dt, 0, 1);
      obj.why = r.s > 0.05 ? r.why : (obj.hunger || 0) > 0.92 ? 'starving' : '';
      return obj.health;
    }
    const fishHealth = (f, dt) => healthStep(f, 'f:' + (FISH_GROUP[f.species] || 'koi'), fishTol(f.species), dt);
    const critHealth = (cr, dt) => { const k = CRIT_TOL[cr.code]; return k ? healthStep(cr, 'c:' + k, TOL[k], dt) : 1; };
    function grazing() { const e = st.eco; return Math.min(1, e.algae * 2 + (e.plantN || 0) * 0.3); }

    // ---------------------------------------------------------------- debris
    function nearShorePoint(maxDist) {
      for (let k = 0; k < 40; k++) {
        const p = ctx.randomWaterPoint(6);
        if (!ctx.inWater(p.x, p.y, maxDist, 0.04)) return p;
      }
      return ctx.randomWaterPoint(6);
    }
    function addDebris(kind, o) {
      o = o || {};
      const p = o.x != null ? o : nearShorePoint(kind === 'drift' ? 60 : 110);
      const size = o.size || (kind === 'leaf' ? rand(9, 15) : kind === 'twig' ? rand(22, 46) : rand(80, 130));
      const d = { id: o.id || st.nextId++, kind, x: p.x, y: p.y, rot: o.rot != null ? o.rot : rand(0, 2 * PI), vr: rand(-0.15, 0.15), size, age: o.age || 0,
        soak: o.soak || 0, seed: o.seed != null ? o.seed : Math.floor(rng() * 1e5), life: kind === 'leaf' ? rand(700, 1100) : kind === 'twig' ? rand(1600, 2600) : 1e9 };
      st.nextId = Math.max(st.nextId, d.id + 1);
      st.debris.push(d);
      return d;
    }
    function debrisStep(dt) {
      const t = T(), month = new Date().getMonth();
      const autumn = month >= 8 && month <= 10 ? 3 : month === 11 || month <= 1 ? 0.6 : 1;
      const sc = ctx.scale();
      if (st.settings.ecosystem) {
        const fall = (d, amp, splash) => ctx.addRipple(d.x, d.y, amp, splash ? 80 : 45, splash); // things landing on the water
        if (rng() < dt * 0.006 * autumn * sc && st.debris.length < 80 * sc) fall(addDebris('leaf'), 0.15);
        if (rng() < dt * 0.0018 * sc) fall(addDebris('twig'), 0.35);
        if (rng() < dt * 0.00012 && st.debris.filter((d) => d.kind === 'drift').length < 2) fall(addDebris('drift'), 1.1, true);
      }
      const tt = st.time, wx = N.noise1(tt * 0.004) * 7, wy = N.noise1(tt * 0.005 + 9) * 5;
      for (let i = st.debris.length - 1; i >= 0; i--) {
        const d = st.debris[i];
        d.age += dt; d.soak += dt / d.life;
        t.flowAt(d.x, d.y, FL);
        const drag = d.kind === 'drift' ? 0.6 : 0.95;
        const nx = d.x + (FL[0] * drag + wx) * dt, ny = d.y + (FL[1] * drag + wy) * dt;
        if (t.wet(nx, ny, 0.02)) { d.x = nx; d.y = ny; d.vr *= 0.999; } else d.vr *= 0.9; // piles up at the banks
        d.rot += d.vr * dt + (FL[0] * Math.sin(d.rot) - FL[1] * Math.cos(d.rot)) * 0.0004 * dt;
        if (!t.wet(d.x, d.y, 0.01)) { const p = ctx.nearestWater(d.x, d.y, 0.02); if (p) { d.x = p.x; d.y = p.y; } }
        if (d.soak >= 1) { // waterlogged: sinks and becomes sludge
          addSilt(d.x, d.y, d.kind === 'leaf' ? 0.02 : 0.05, 24);
          st.debris.splice(i, 1);
        }
      }
    }

    // ---------------------------------------------------------------- silt & erosion
    function addSilt(x, y, amt, r) {
      const t = T(), R = r || 20;
      const i0 = Math.max(0, Math.floor((x - R - t.x0) / t.tile)), i1 = Math.min(t.cols - 1, Math.floor((x + R - t.x0) / t.tile));
      const j0 = Math.max(0, Math.floor((y - R - t.y0) / t.tile)), j1 = Math.min(t.rows - 1, Math.floor((y + R - t.y0) / t.tile));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * t.cols + i; t.silt[k] = clamp(t.silt[k] + amt, 0, 1); }
      siltDirty += Math.abs(amt);
    }
    function addSiltEverywhere(amt) {
      const t = T(), ld = t.levelDrop();
      for (let k = 0; k < t.silt.length; k++) if (t.depth[k] - ld > 0.04) {
        const sp = Math.hypot(t.fx[k], t.fy[k]);
        t.silt[k] = clamp(t.silt[k] + amt / (1 + sp / 10), 0, 1);
      }
      siltDirty += amt * 5;
    }
    function erosion(dt) {
      const t = T(), C = t.cols, R = t.rows, ld = t.levelDrop(), e = st.eco, v = volume();
      let changed = false;
      const marg = st.plants.filter((p) => MARGINAL[p.type]);
      for (let j = 1; j < R - 1; j++) for (let i = 1; i < C - 1; i++) {
        const k = j * C + i;
        if (t.depth[k] - ld > 0.04 || t.rock[k]) continue;
        const x = t.x0 + (i + 0.5) * t.tile, y = t.y0 + (j + 0.5) * t.tile;
        if (!t.inUnion(x, y)) continue;
        let water = -1;
        for (const q of [k - 1, k + 1, k - C, k + C]) if (t.depth[q] - ld > 0.04 && !t.rock[q]) { water = q; break; }
        if (water < 0) continue;
        if (marg.some((p) => Math.abs(p.x - x) < 80 && Math.abs(p.y - y) < 80 && Math.hypot(p.x - x, p.y - y) < 80)) continue; // roots hold the bank
        if (t.rock[k - 1] || t.rock[k + 1] || t.rock[k - C] || t.rock[k + C]) continue;
        const flow = Math.hypot(t.fx[water], t.fy[water]);
        const rate = 0.000012 * (0.25 + flow / 35) * dt;
        const before = t.depth[k] - ld;
        t.depth[k] = Math.min(1, t.depth[k] + rate);
        t.silt[water] = clamp(t.silt[water] + rate * 0.6, 0, 1);
        e.sed = clamp(e.sed + (rate * 1.5) / v.Vn / 30, 0, 1);
        if (before <= 0.04 && t.depth[k] - ld > 0.04) changed = true;
      }
      // sludge slowly breaks down
      for (let k = 0; k < t.silt.length; k++) if (t.silt[k] > 0) t.silt[k] = Math.max(0, t.silt[k] - t.silt[k] * 0.000004 * dt);
      if (changed) { t.recomputeFlow(); t.version++; }
    }

    // ---------------------------------------------------------------- step
    let lastLevel = null;
    function step(dt) {
      debrisStep(dt);
      acc += dt; erodeAcc += dt;
      while (acc >= 1) { chemistry(1); acc -= 1; }
      if (erodeAcc >= 5) { if (st.settings.erosion !== false) erosion(erodeAcc); erodeAcc = 0; }
      const t = T();
      if (lastLevel == null) lastLevel = t.level;
      if (Math.abs(t.level - lastLevel) > 0.02) { lastLevel = t.level; t.recomputeFlow(); t.version++; } // shoreline moved
      // aerator bubbles ripple the surface
      for (const d of st.devices) if (d.kind === 'aerator' && rng() < dt * 2.5) ctx.addRipple(d.x + rand(-10, 10), d.y + rand(-8, 8), 0.3, 45);
      tutorialCheck();
    }

    // ---------------------------------------------------------------- tutorial
    function tutStart(step) {
      const tu = st.tutorial; tu.step = step; tu.counters = {}; tu.dismissed = false; ctx.changed();
    }
    function tutorialEvent(name, n) {
      const tu = st.tutorial;
      if (name === 'openWater' || name === 'bacteria' || name === 'oxygenator') tu.flags[name] = true;
      else tu.counters[name] = (tu.counters[name] || 0) + (n || 1);
      ctx.changed();
    }
    const env = { tut: null, c: null, T, count, siltMean };
    function tutorialCheck() {
      const tu = st.tutorial;
      if (tu.step < 0 || tu.step >= TUTORIAL.length) return;
      const s = TUTORIAL[tu.step];
      env.tut = tu; env.c = st.eco;
      const okCount = s.count ? (tu.counters[s.count] || 0) >= s.need : true;
      const okCheck = s.check ? s.check(env) : true;
      if (s.id !== 'done' && okCount && okCheck) { event('Done: ' + s.goal + '.', 'good'); tutStart(tu.step + 1); }
    }
    function tutorialInfo() {
      const tu = st.tutorial;
      if (tu.step < 0 || tu.step >= TUTORIAL.length) return { step: tu.step, total: TUTORIAL.length };
      const s = TUTORIAL[tu.step];
      const prog = s.count ? `${Math.min(s.need, tu.counters[s.count] || 0)}/${s.need}` : '';
      let text = s.text;
      if (s.id === 'welcome' && st.habitat === 'stream') text = 'This stream has been neglected for a long time: fallen limbs and leaf packs choke the channel, sludge has built up in the pools, the water is low and cloudy, and the last few dace and a creek chub are struggling.\n\nStart by testing the water. Open the Water panel to see what is going on.';
      if (s.id === 'welcome' && st.habitat === 'mixed') text = 'This pond and the creek running through it have been left alone for a long time: the water is green and smelly, the level is low, debris is rotting in it, and a couple of goldfish and dace are struggling.\n\nStart by testing the water. Open the Water panel to see what is going on.';
      if (s.id === 'aerate' && st.habitat === 'stream') text = 'Moving water picks up oxygen, but slow pools and warm days can still run short, especially with rotting wood and sludge. Trout need at least 7 mg/L.\n\nOpen the Equipment tool and place an aerator in a slow pool.';
      return { step: tu.step, total: TUTORIAL.length, id: s.id, title: s.title, text, goal: s.goal, progress: prog, tool: s.tool, dismissed: tu.dismissed };
    }

    // ---------------------------------------------------------------- commands
    function waterChange(f, dechlor) {
      const e = st.eco, t = T();
      f = clamp(f, 0, 0.9);
      const mixv = (k, tap) => { e[k] = e[k] * (1 - f) + tap * f; };
      mixv('TAN', 0); mixv('NO2', 0); mixv('NO3', 5); mixv('PO4', 0.1); mixv('KH', 6); mixv('GH', 8); mixv('temp', 15); mixv('DO', 9.5); mixv('CO2', 1);
      mixv('H2S', 0); mixv('sed', 0); e.algae *= 1 - f * 0.7; mixv('Cl', dechlor ? 0 : 1.2);
      t.level = 1;
    }
    function command(cm) {
      const num = (v) => typeof v === 'number' && isFinite(v), e = st.eco, t = T();
      switch (cm.type) {
        case 'waterChange': {
          const f = clamp(num(cm.fraction) ? cm.fraction : 0.2, 0.05, 0.6);
          waterChange(f, cm.dechlor !== false); t.version++;
          event(`Changed ${Math.round(f * 100)}% of the water${cm.dechlor === false ? ' without dechlorinator' : ''}.`, cm.dechlor === false ? 'warn' : 'info');
          break;
        }
        case 'topUp': {
          const f = 1 - t.level; if (f < 0.005) return;
          const keep = e.Cl; waterChange(f, cm.dechlor !== false); if (cm.dechlor !== false) e.Cl = keep * (1 - f);
          t.recomputeFlow(); t.version++;
          event('Topped up the pond' + (cm.dechlor === false ? ' with untreated tap water.' : '.'), cm.dechlor === false ? 'warn' : 'info');
          break;
        }
        case 'additive':
          if (cm.what === 'dechlor') { e.Cl = 0; event('Added dechlorinator.'); }
          else if (cm.what === 'bacteria') { e.b1 = Math.min(e.cap || 1, e.b1 + 0.15); e.b2 = Math.min(e.cap || 1, e.b2 + 0.12); tutorialEvent('bacteria'); event('Added bacteria starter.'); }
          else if (cm.what === 'buffer') { e.KH = Math.min(14, e.KH + 2); event('Added pH buffer (+2 dKH).'); }
          else if (cm.what === 'minerals') { e.GH = Math.min(18, e.GH + 2); event('Added minerals (+2 dGH).'); }
          else if (cm.what === 'barley') { e.barley = 1; event('Added barley straw. It slowly releases compounds that hold back algae.'); }
          break;
        case 'net': { // scoop debris and dead fish
          if (!num(cm.x) || !num(cm.y)) return;
          const r = clamp(num(cm.r) ? cm.r : 34, 10, 120);
          let n = 0;
          for (let i = st.debris.length - 1; i >= 0; i--) { const d = st.debris[i]; if (d.kind !== 'drift' && Math.hypot(d.x - cm.x, d.y - cm.y) < r + d.size * 0.4) { st.debris.splice(i, 1); n++; } }
          for (let i = st.fish.length - 1; i >= 0; i--) { const f = st.fish[i]; if (f.dead && Math.hypot(f.x - cm.x, f.y - cm.y) < r + f.size * 0.3) { st.fish.splice(i, 1); n++; ctx.changed(); } }
          for (let i = st.plants.length - 1; i >= 0; i--) { // skim overgrown duckweed
            const p = st.plants[i];
            if (p.type === 'duckweed' && Math.hypot(p.x - cm.x, p.y - cm.y) < r + p.size * 0.6) { p.size -= 30; if (p.size < 22) st.plants.splice(i, 1); n++; ctx.changed(); }
          }
          if (n) { tutorialEvent('debris', n); ctx.addRipple(cm.x, cm.y, 0.4, 70); }
          // clicking a filter with the net cleans it
          break;
        }
        case 'vacuum': {
          if (!num(cm.x) || !num(cm.y)) return;
          const r = clamp(num(cm.r) ? cm.r : 40, 10, 300);
          const i0 = Math.max(0, Math.floor((cm.x - r - t.x0) / t.tile)), i1 = Math.min(t.cols - 1, Math.floor((cm.x + r - t.x0) / t.tile));
          const j0 = Math.max(0, Math.floor((cm.y - r - t.y0) / t.tile)), j1 = Math.min(t.rows - 1, Math.floor((cm.y + r - t.y0) / t.tile));
          let removed = 0;
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const k = j * t.cols + i, d = Math.hypot(t.x0 + (i + 0.5) * t.tile - cm.x, t.y0 + (j + 0.5) * t.tile - cm.y);
            if (d > r) continue;
            const take = t.silt[k] * 0.55 * (1 - d / r * 0.5); t.silt[k] -= take; removed += take;
          }
          e.sed = clamp(e.sed + removed * 0.002, 0, 1); e.PO4 = Math.max(0, e.PO4 - removed * 0.01);
          siltDirty += 1;
          break;
        }
        case 'placeDevice': {
          if (!num(cm.x) || !num(cm.y) || !['aerator', 'filter', 'uv'].includes(cm.kind) || st.devices.length >= 30) return;
          if (!t.wet(cm.x, cm.y, 0.04)) return;
          st.devices.push({ id: st.nextId++, kind: cm.kind, x: cm.x, y: cm.y, clog: 0 });
          event({ aerator: 'Aerator installed: bubbles mix air into the water.', filter: 'Filter installed: it traps dirt and gives bacteria somewhere to live.', uv: 'UV clarifier installed: it kills floating green-water algae.' }[cm.kind]);
          ctx.changed();
          break;
        }
        case 'deviceAt': { // gear tool click on a device: clean a filter
          const d = st.devices.find((q) => Math.hypot(q.x - cm.x, q.y - cm.y) < 24);
          if (d && d.kind === 'filter') { d.clog = 0; event('Cleaned the filter. Rinse filters in pond water so the bacteria survive.'); ctx.changed(); }
          return d ? true : false;
        }
        case 'removeDevice': { const i = st.devices.findIndex((q) => q.id === cm.id); if (i >= 0) { st.devices.splice(i, 1); ctx.changed(); } break; }
        case 'addDebris': if (num(cm.x) && num(cm.y) && ['leaf', 'twig', 'drift'].includes(cm.kind)) { addDebris(cm.kind, { x: cm.x, y: cm.y }); ctx.changed(); } break;
        case 'tutorial':
          if (cm.action === 'start') { st.tutorial.flags = {}; tutStart(0); }
          else if (cm.action === 'skip' || cm.action === 'finish') { st.tutorial.step = TUTORIAL.length; ctx.changed(); }
          else if (cm.action === 'hide') { st.tutorial.dismissed = true; ctx.changed(); }
          else if (cm.action === 'show') { st.tutorial.dismissed = false; ctx.changed(); }
          else if (cm.action === 'event' && typeof cm.name === 'string') tutorialEvent(cm.name);
          break;
      }
    }
    function nearestRemovable(x, y) {
      let best = null, bd = Infinity;
      for (const d of st.devices) { const q = Math.hypot(d.x - x, d.y - y) - 12; if (q < bd) { bd = q; best = { type: 'device', id: d.id }; } }
      for (const d of st.debris) { const q = Math.hypot(d.x - x, d.y - y) - d.size * 0.4; if (q < bd) { bd = q; best = { type: 'debris', id: d.id }; } }
      return best ? { ...best, d: bd } : null;
    }
    function removeById(kind, id) {
      const arr = kind === 'device' ? st.devices : st.debris, i = arr.findIndex((q) => q.id === id);
      if (i >= 0) { arr.splice(i, 1); ctx.changed(); }
    }

    // ---------------------------------------------------------------- scenarios
    // habitat terrain: 'pond' (still water), 'stream' (a winding stream across the screens), 'mixed' (pond with a creek through it)
    function shapeHabitat(habitat, preset) {
      const t = T(), seed = Math.floor(rng() * 1000) + 1;
      st.habitat = habitat;
      if (habitat === 'stream') t.generateStream(seed, 'stream');
      else { t.generate(preset, seed); t.streams = []; if (habitat === 'mixed') t.generateStream(seed + 11, 'creek'); }
    }
    function neglected(habitat) {
      const t = T();
      habitat = habitat || 'pond';
      shapeHabitat(habitat, 'medium');
      t.level = habitat === 'stream' ? 0.86 : 0.74;
      t.fillWater(); t.recomputeFlow();
      for (let k = 0; k < t.silt.length; k++) { // sludge settles where the water is slow
        const x = k % t.cols, y = Math.floor(k / t.cols), slow = 1 - Math.min(1, Math.hypot(t.fx[k], t.fy[k]) / 45);
        t.silt[k] = clamp((0.25 + N.noise3(x * 0.12, y * 0.12, 4.4) * 0.9) * (0.3 + 0.7 * slow), 0, 0.95);
      }
      t.version++;
      Object.assign(st.eco, defaults(), habitat === 'stream'
        ? { temp: 16, DO: 6.2, CO2: 4, pH: 7.1, turb: 0.4, TAN: 0.7, NO2: 0.3, NO3: 30, PO4: 0.6, KH: 3, GH: 5, algae: 0.28, sed: 0.15, H2S: 0.002, b1: 0.1, b2: 0.08 }
        : { temp: 22, DO: 4.2, CO2: 9, pH: 6.8, turb: 0.7, TAN: 1.3, NO2: 0.6, NO3: 48, PO4: 1.3, KH: 1.6, GH: 3, algae: 0.62, sed: 0.18, H2S: 0.004, b1: 0.03, b2: 0.02 });
      st.debris = []; st.devices = [];
      for (let k = 0; k < 26; k++) addDebris('leaf', { soak: rand(0, 0.6) });
      for (let k = 0; k < 6; k++) addDebris('twig', { soak: rand(0, 0.4) });
      addDebris('drift');
      st.tutorial = { step: 0, flags: {}, counters: {}, dismissed: false };
      st.alarm = {};
    }
    function established(habitat, keepTerrain) {
      habitat = habitat || 'mixed';
      if (keepTerrain) st.habitat = habitat; else { shapeHabitat(habitat, 'large'); T().level = 1; T().fillWater(); T().recomputeFlow(); T().version++; }
      Object.assign(st.eco, defaults(), habitat === 'stream' ? { temp: 15, DO: 9.5 } : {});
      st.debris = []; st.devices = [];
      for (let k = 0; k < 6; k++) addDebris('leaf');
      addDebris('drift');
      const a = ctx.randomWaterPoint(80); if (habitat !== 'stream') st.devices.push({ id: st.nextId++, kind: 'aerator', x: a.x, y: a.y, clog: 0 });
      const f = nearShorePoint(70); st.devices.push({ id: st.nextId++, kind: 'filter', x: f.x, y: f.y, clog: 0.1 });
      st.tutorial = { step: -1, flags: {}, counters: {}, dismissed: false };
    }

    // ---------------------------------------------------------------- data out
    const DSTRIDE = 7;
    function snapshotDebris() {
      const out = new Float32Array(st.debris.length * DSTRIDE);
      st.debris.forEach((d, i) => { const o = i * DSTRIDE; out[o] = d.id; out[o + 1] = d.kind === 'leaf' ? 0 : d.kind === 'twig' ? 1 : 2; out[o + 2] = d.x; out[o + 3] = d.y; out[o + 4] = d.rot; out[o + 5] = d.size; out[o + 6] = d.soak + (d.seed % 997) * 2; });
      return out;
    }
    function readings() {
      const e = st.eco, t = T();
      const r = {};
      for (const k of ['temp', 'DO', 'CO2', 'TAN', 'NH3', 'NO2', 'NO3', 'PO4', 'pH', 'KH', 'GH', 'H2S', 'Cl']) r[k] = e[k] || 0;
      r.algae = (e.algae || 0) * 100; r.turb = (e.turb || 0) * 100; r.level = t.level * 100; r.bact = ((e.b1 + e.b2) / 2) * 100;
      r.silt = (e.silt || 0) * 100; r.stock = (e.stock || 0) * 100; r.sun = e.sun || 0; r.b1 = e.b1; r.algae01 = e.algae || 0; r.sed = e.sed || 0;
      const ev = st.events.slice(-8);
      return { r, ev };
    }
    function serialize() {
      return { eco: { ...st.eco }, debris: st.debris.map((d) => ({ id: d.id, kind: d.kind, x: d.x, y: d.y, rot: d.rot, size: d.size, age: d.age, soak: d.soak, seed: d.seed })),
        devices: st.devices.map((d) => ({ ...d })), tutorial: st.tutorial, habitat: st.habitat };
    }
    function load(o) {
      if (!o || !o.eco) return false;
      st.eco = Object.assign(defaults(), o.eco);
      st.habitat = o.habitat || 'mixed';
      st.debris = []; for (const d of o.debris || []) if (['leaf', 'twig', 'drift'].includes(d.kind)) addDebris(d.kind, d);
      st.devices = (o.devices || []).filter((d) => ['aerator', 'filter', 'uv'].includes(d.kind)).map((d) => ({ id: d.id, kind: d.kind, x: d.x, y: d.y, clog: clamp(+d.clog || 0, 0, 1) }));
      st.tutorial = o.tutorial && typeof o.tutorial.step === 'number' ? { flags: {}, counters: {}, ...o.tutorial } : { step: -1, flags: {}, counters: {}, dismissed: false };
      for (const q of [...st.debris, ...st.devices]) st.nextId = Math.max(st.nextId, q.id + 1);
      return true;
    }
    function takeSiltDirty() { const d = siltDirty; siltDirty = 0; return d; }

    const suits = (key) => cachedStress('c:' + key, TOL[key]).s < 0.05; // water suits this group right now
    return { step, event, suits, fishHealth, critHealth, grazing, command, nearestRemovable, removeById, snapshotDebris, readings, serialize, load, neglected, established,
      tutorialEvent, tutorialInfo, takeSiltDirty, addSilt, count, siltMean, volume, waste: (amt, x, y) => { st.eco.TAN += amt / volume().Vn; if (x != null) addSilt(x, y, amt * 2, 16); } };
  }

  return { create, TOL, READINGS, TUTORIAL, fishTol, CRIT_TOL, DSTRIDE: 7 };
});
