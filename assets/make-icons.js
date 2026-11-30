/* Renders the ASCII water-lily icons with real text glyphs.
   Usage: node assets/make-icons.js   (needs Playwright + Chromium) */
const path = require('path');
const { chromium } = require('playwright');

const PAGE = `<!doctype html><html><body style="margin:0;background:transparent"><canvas id="c"></canvas><script>
function draw(N, simple) {
  const c = document.getElementById('c'); c.width = c.height = N;
  const g = c.getContext('2d'), R = N / 2;
  g.clearRect(0, 0, N, N);
  // water disc
  const wg = g.createRadialGradient(R * 0.8, R * 0.7, R * 0.1, R, R, R);
  wg.addColorStop(0, '#13606a'); wg.addColorStop(1, '#062a33');
  g.fillStyle = wg; g.beginPath(); g.arc(R, R, R * 0.98, 0, Math.PI * 2); g.fill();
  // lily pad with its notch
  g.fillStyle = '#1f6b34'; g.beginPath(); g.moveTo(R, R); g.arc(R, R, R * 0.78, -0.95, Math.PI * 2 - 1.35); g.closePath(); g.fill();
  const mono = '"DejaVu Sans Mono", Consolas, monospace';
  const rows = simple
    ? [['\\\\|/', 'p'], ['-@-', 'f'], ['/|\\\\', 'p']]
    : [['  .---.  ', 'g'], [' / \\\\|/ \\\\ ', 'm'], ['| --@-- |', 'm'], [' \\\\ /|\\\\ / ', 'm'], ['  \\'-v-\\'  ', 'g']];
  const cols = rows[0][0].length, fs = (N * (simple ? 0.86 : 0.74)) / (rows.length * 1.05);
  g.font = 'bold ' + fs + 'px ' + mono; g.textBaseline = 'middle'; g.textAlign = 'center';
  const cw = g.measureText('M').width, x0 = R - (cols * cw) / 2, y0 = R - (rows.length * fs * 1.05) / 2 + fs * 0.55;
  const COL = { g: '#8fe07a', p: '#ff9cc8', f: '#ffd84a' };
  rows.forEach(([line], r) => [...line].forEach((ch, k) => {
    if (ch === ' ') return;
    let col = COL.g;
    if (!simple && r >= 1 && r <= 3) { const inner = k >= 2 && k <= 6; col = inner ? (ch === '@' ? COL.f : COL.p) : COL.g; }
    if (simple) col = ch === '@' ? COL.f : COL.p;
    g.fillStyle = col; g.fillText(ch, x0 + (k + 0.5) * cw, y0 + r * fs * 1.05);
  }));
  return c.toDataURL('image/png');
}
</script></body></html>`;

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.setContent(PAGE);
  const out = (n) => path.join(__dirname, n), fs = require('fs');
  for (const [file, size, simple] of [['icon.png', 256, false], ['tray.png', 16, true], ['tray@2x.png', 32, true], ['tray-24.png', 24, true]]) {
    const url = await p.evaluate(([s, simple]) => draw(s, simple), [size, simple]);
    fs.writeFileSync(out(file), Buffer.from(url.split(',')[1], 'base64'));
    console.log('wrote', file);
  }
  await b.close();
})();
