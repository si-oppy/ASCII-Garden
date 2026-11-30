/* Fish and plant species definitions, shared by simulation and renderer. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./noise.js'));
  else root.PondSpecies = factory(root.PondNoise);
})(typeof self !== 'undefined' ? self : this, function (N) {
  'use strict';
  const n3 = N.noise3;

  const WHITE = [238, 234, 224], RED = [218, 62, 32], BLACK = [28, 28, 34], GOLD = [236, 182, 70];
  const ORANGE = [246, 128, 30], BLUE = [86, 126, 190], SLATE = [128, 156, 180], BRONZE = [158, 112, 66];

  const mul3 = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const frac = (x) => x - Math.floor(x);
  // soft threshold: returns 0..1
  const st = (v, e0, e1) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

  // pattern(s: 0 head..1 tail-tip, side: -1..1 across body, seed) -> rgb
  const fish = [
    { id: 'kohaku', name: 'Kohaku Koi', len: [195, 312], width: 0.15, bodyFrac: 0.8, tail: 0.13, speed: 62, turn: 1.6, school: 0.05,
      fin: WHITE, finAlpha: 0.55,
      pattern: (s, side, sd) => (s > 0.03 && s < 0.78 && n3(s * 3.4, side * 1.1, sd) > -0.05 ? RED : WHITE) },
    { id: 'sanke', name: 'Sanke Koi', len: [195, 312], width: 0.15, bodyFrac: 0.8, tail: 0.13, speed: 60, turn: 1.6, school: 0.05,
      fin: WHITE, finAlpha: 0.55,
      pattern: (s, side, sd) => {
        if (s > 0.16 && s < 0.8 && n3(s * 8, side * 3, sd + 50) > 0.33) return BLACK;
        return s > 0.03 && s < 0.78 && n3(s * 3.4, side * 1.1, sd) > 0 ? RED : WHITE;
      } },
    { id: 'showa', name: 'Showa Koi', len: [195, 312], width: 0.155, bodyFrac: 0.8, tail: 0.13, speed: 60, turn: 1.6, school: 0.05,
      fin: [60, 58, 62], finAlpha: 0.6,
      pattern: (s, side, sd) => {
        if (n3(s * 3, side * 1.3, sd) > 0.02) return RED;
        if (n3(s * 4, side * 2, sd + 90) > 0.12) return WHITE;
        return BLACK;
      } },
    { id: 'tancho', name: 'Tancho Koi', len: [195, 299], width: 0.15, bodyFrac: 0.8, tail: 0.13, speed: 58, turn: 1.5, school: 0.05,
      fin: WHITE, finAlpha: 0.55,
      pattern: (s, side) => (((s - 0.09) / 0.07) ** 2 + (side / 0.5) ** 2 < 1 ? RED : WHITE) },
    { id: 'ogon', name: 'Ogon Koi', len: [208, 325], width: 0.155, bodyFrac: 0.8, tail: 0.13, speed: 60, turn: 1.5, school: 0.05,
      fin: [250, 214, 120], finAlpha: 0.6,
      pattern: (s, side, sd) => mix(GOLD, [255, 236, 160], st(Math.sin(s * 26 + side * 3 + sd), 0.6, 1) * 0.8) },
    { id: 'asagi', name: 'Asagi Koi', len: [195, 299], width: 0.15, bodyFrac: 0.8, tail: 0.13, speed: 58, turn: 1.5, school: 0.05,
      fin: [230, 120, 70], finAlpha: 0.55,
      pattern: (s, side) => {
        if (Math.abs(side) > 0.72 || s < 0.05) return [222, 100, 50];
        const net = frac(s * 16 + Math.abs(side) * 2.2) < 0.22 ? 0.72 : 1;
        return [SLATE[0] * net, SLATE[1] * net, SLATE[2] * net];
      } },
    { id: 'chagoi', name: 'Chagoi Koi', len: [234, 351], width: 0.15, bodyFrac: 0.8, tail: 0.12, speed: 52, turn: 1.3, school: 0.02,
      fin: [120, 88, 56], finAlpha: 0.6,
      pattern: (s, side) => (frac(s * 15 + Math.abs(side) * 2) < 0.25 ? mix(BRONZE, [212, 168, 112], 0.6) : BRONZE) },
    { id: 'goldfish', name: 'Goldfish', len: [91, 143], width: 0.16, bodyFrac: 0.72, tail: 0.2, speed: 48, turn: 2.2, school: 0.25,
      fin: [255, 160, 70], finAlpha: 0.55,
      pattern: (s, side, sd) => (n3(s * 4, side * 2, sd) > 0.38 ? [255, 236, 210] : ORANGE) },
    { id: 'comet', name: 'Comet', len: [117, 182], width: 0.12, bodyFrac: 0.6, tail: 0.18, speed: 70, turn: 2.0, school: 0.25,
      fin: [255, 214, 190], finAlpha: 0.5,
      pattern: (s, side, sd) => (n3(s * 3, side * 2, sd) > 0.3 ? WHITE : [236, 72, 30]) },
    { id: 'shubunkin', name: 'Shubunkin', len: [117, 182], width: 0.12, bodyFrac: 0.64, tail: 0.17, speed: 66, turn: 2.0, school: 0.2,
      fin: [170, 190, 220], finAlpha: 0.5,
      pattern: (s, side, sd) => {
        if (n3(s * 9, side * 3, sd + 7) > 0.32) return BLACK;
        if (n3(s * 3.5, side * 1.5, sd) > 0.08) return ORANGE;
        return n3(s * 3, side * 2, sd + 33) > -0.05 ? BLUE : [214, 222, 230];
      } },
    { id: 'orfe', name: 'Golden Orfe', len: [104, 156], width: 0.1, bodyFrac: 0.8, tail: 0.11, speed: 95, turn: 2.6, school: 0.9,
      fin: [250, 170, 90], finAlpha: 0.5,
      pattern: (s, side) => mix([250, 150, 50], [255, 210, 140], st(Math.abs(side), 0.4, 1)) },
    // stream and wild fish. current: how strongly they seek out flowing water (0..1)
    { id: 'minnow', name: 'Rosy Red Minnow', len: [32, 46], width: 0.12, bodyFrac: 0.78, tail: 0.13, speed: 72, turn: 2.8, school: 0.95, current: 0.1,
      fin: [240, 170, 150], finAlpha: 0.5,
      pattern: (s, side) => mul3(mix([232, 132, 104], [250, 204, 176], st(Math.abs(side), 0.3, 1)), Math.abs(side) < 0.22 ? 0.85 : 1) },
    { id: 'dace', name: 'Blacknose Dace', len: [45, 72], width: 0.1, bodyFrac: 0.8, tail: 0.12, speed: 90, turn: 2.6, school: 0.6, current: 0.85,
      fin: [200, 196, 170], finAlpha: 0.45,
      pattern: (s, side) => { const a = Math.abs(side); return a < 0.45 ? [112, 112, 72] : a < 0.75 ? [44, 42, 36] : [206, 204, 192]; } },
    { id: 'chub', name: 'Creek Chub', len: [80, 150], width: 0.13, bodyFrac: 0.8, tail: 0.12, speed: 76, turn: 2.0, school: 0.3, current: 0.5,
      fin: [190, 180, 150], finAlpha: 0.45,
      pattern: (s, side) => { const a = Math.abs(side); return a < 0.5 ? [124, 126, 92] : a < 0.65 ? [86, 86, 70] : [210, 210, 200]; } },
    { id: 'browntrout', name: 'Brown Trout', len: [130, 230], width: 0.12, bodyFrac: 0.8, tail: 0.12, speed: 86, turn: 1.8, school: 0, current: 1,
      fin: [200, 160, 100], finAlpha: 0.55,
      pattern: (s, side, sd) => {
        const a = Math.abs(side);
        if (n3(s * 15, side * 5, sd) > 0.36) return a > 0.5 && n3(s * 9, side * 4, sd + 5) > 0.3 ? [196, 62, 40] : [58, 40, 28];
        return mix([170, 132, 74], [226, 196, 128], st(a, 0.3, 1));
      } },
    { id: 'rainbowtrout', name: 'Rainbow Trout', len: [130, 230], width: 0.12, bodyFrac: 0.8, tail: 0.12, speed: 86, turn: 1.8, school: 0, current: 0.9,
      fin: [190, 180, 170], finAlpha: 0.5,
      pattern: (s, side, sd) => {
        const a = Math.abs(side);
        if (n3(s * 17, side * 6, sd) > 0.4) return [32, 34, 32];
        return a < 0.45 ? [100, 122, 100] : a < 0.8 ? [212, 112, 124] : [214, 216, 212];
      } },
    { id: 'shiner', name: 'Golden Shiner', len: [60, 105], width: 0.13, bodyFrac: 0.8, tail: 0.12, speed: 70, turn: 2.4, school: 0.85, current: 0.15,
      fin: [230, 200, 140], finAlpha: 0.45,
      pattern: (s, side) => mix([206, 176, 104], [242, 232, 192], st(Math.abs(side), 0.3, 1)) },
    { id: 'pumpkinseed', name: 'Pumpkinseed Sunfish', len: [60, 100], width: 0.22, bodyFrac: 0.82, tail: 0.11, speed: 46, turn: 2.4, school: 0.1, current: 0,
      fin: [170, 150, 100], finAlpha: 0.55,
      pattern: (s, side, sd) => {
        const a = Math.abs(side);
        if (s > 0.14 && s < 0.22 && a > 0.55) return [206, 56, 40];           // red ear flap
        if (frac(s * 9 + n3(s * 5, side * 3, sd) * 0.8) < 0.14 && s < 0.4) return [84, 148, 176]; // blue cheek lines
        return n3(s * 8, side * 4, sd + 2) > 0.25 ? [222, 142, 60] : [146, 130, 78];
      } },
  ];

  // kind: floating (drawn above fish), emergent (above everything, fish avoid),
  // submerged (below fish), decor (stones; fish avoid)
  const plants = [
    { id: 'lily', name: 'Water Lily', kind: 'floating', size: [34, 70], icon: '(@)' },
    { id: 'lotus', name: 'Lotus', kind: 'emergent', size: [50, 85], solid: 0.35, icon: '\\*/' },
    { id: 'poppy', name: 'Water Poppy', kind: 'floating', size: [22, 34], icon: 'o*o' },
    { id: 'duckweed', name: 'Duckweed', kind: 'floating', size: [60, 130], icon: '.:.' },
    { id: 'lettuce', name: 'Water Lettuce', kind: 'floating', size: [22, 36], icon: '{%}' },
    { id: 'hyacinth', name: 'Water Hyacinth', kind: 'floating', size: [28, 42], icon: 'Q&Q' },
    { id: 'cattail', name: 'Cattail', kind: 'emergent', size: [50, 80], solid: 0.4, icon: '\\|/' },
    { id: 'reed', name: 'Reeds', kind: 'emergent', size: [44, 72], solid: 0.4, icon: '/|\\' },
    { id: 'papyrus', name: 'Papyrus', kind: 'emergent', size: [55, 90], solid: 0.3, icon: '-*-' },
    { id: 'iris', name: 'Water Iris', kind: 'emergent', size: [40, 62], solid: 0.4, icon: '}V{' },
    { id: 'horsetail', name: 'Horsetail', kind: 'emergent', size: [30, 50], solid: 0.5, icon: '+:+' },
    { id: 'eelgrass', name: 'Eelgrass', kind: 'submerged', size: [60, 110], icon: ')()' },
    { id: 'hornwort', name: 'Hornwort', kind: 'submerged', size: [36, 60], icon: '*}*' },
    { id: 'stone', name: 'Stone', kind: 'decor', size: [26, 60], solid: 0.9, icon: '(O)' },
    { id: 'boulder', name: 'Boulder', kind: 'decor', size: [70, 120], solid: 0.45, icon: '(@)' },
    { id: 'flagstone', name: 'Flagstone', kind: 'decor', size: [40, 70], solid: 0.35, icon: '[_]' },
    { id: 'pebbles', name: 'Pebble bed', kind: 'submerged', size: [50, 110], icon: 'o.o' },
    { id: 'roots', name: 'Tree roots', kind: 'decor', size: [90, 170], icon: '\\Y/' },
    { id: 'brush', name: 'Brush pile', kind: 'decor', size: [80, 150], icon: '#X#' },
    { id: 'shrub', name: 'Shrub', kind: 'decor', size: [70, 130], icon: '@@@' },
    { id: 'fallentree', name: 'Fallen tree', kind: 'decor', size: [280, 480], icon: '=<<' },
    { id: 'limb', name: 'Fallen limb', kind: 'decor', size: [110, 200], icon: '-<' },
  ];

  // Wildlife. code = renderer/behaviour family, v = colour variant (random when omitted).
  const critters = [
    { id: 'slider', name: 'Red-eared Slider', code: 1, v: 0, named: true, size: [90, 130], icon: '{#}', desc: 'turtle, basks on stones' },
    { id: 'painted', name: 'Painted Turtle', code: 1, v: 1, named: true, size: [82, 115], icon: '{=}', desc: 'turtle, basks on stones' },
    { id: 'greenfrog', name: 'Green Frog', code: 2, v: 0, named: true, size: [74, 90], icon: '@v@', desc: 'hops between pads' },
    { id: 'leopardfrog', name: 'Leopard Frog', code: 2, v: 1, named: true, size: [74, 90], icon: '@:@', desc: 'hops between pads' },
    { id: 'bullfrog', name: 'Bullfrog', code: 2, v: 2, named: true, size: [98, 120], icon: '@V@', desc: 'big, loud' },
    { id: 'strider', name: 'Water Strider', code: 3, v: 0, size: [12, 16], icon: '>-<', desc: 'skates the surface' },
    { id: 'whirligig', name: 'Whirligig Beetles', code: 4, v: 0, size: [6, 8], group: 6, icon: 'o o', desc: 'spin in groups' },
    { id: 'dragonfly', name: 'Dragonfly', code: 5, size: [36, 44], icon: '-|-', desc: 'hunts, perches on reeds' },
    { id: 'snail', name: 'Pond Snail', code: 6, v: 0, size: [10, 14], icon: '@-', desc: 'grazes the bottom' },
    { id: 'tadpole', name: 'Tadpoles', code: 7, v: 0, size: [7, 9], group: 6, icon: 'o~', desc: 'grow into frogs' },
    { id: 'crawfish', name: 'Crawfish', code: 9, v: 0, size: [20, 32], icon: '>E<', desc: 'bottom scavenger, likes rocks and clean water' },
    { id: 'spawn', name: 'Frogspawn', code: 8, v: 0, size: [14, 18], icon: 'ooo', desc: 'hatches into tadpoles' },
  ];
  const critterById = {}; critters.forEach((c) => (critterById[c.id] = c));
  const fishById = {}; fish.forEach((f) => (fishById[f.id] = f));
  const plantById = {}; plants.forEach((p) => (plantById[p.id] = p));
  return { fish, plants, critters, fishById, plantById, critterById, mix };
});
