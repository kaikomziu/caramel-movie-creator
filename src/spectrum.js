// 音の高さ別の強さを調べる。1 秒に 60 回、40Hz〜10kHz を 32 に分けて、素材の中でいちばん大きいときを 255 にする
const { spawn } = require('node:child_process');
const { findTool } = require('./media');
const SR = 24000, HOP = SR / 60, N = 1024, BANDS = 32;
const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
const cos = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N)), sin = Float32Array.from({ length: N / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N));
const rev = Uint16Array.from({ length: N }, (_, i) => { let r = 0; for (let b = 1, q = N >> 1; b < N; b <<= 1, q >>= 1) if (i & b) r |= q; return r; });
const edge = Array.from({ length: BANDS + 1 }, (_, i) => (40 * 250 ** (i / BANDS) * N) / SR);
const re = new Float32Array(N), im = new Float32Array(N);
function row(ring, at, out) { // ring: 直前の N 個。at: いちばん古いものの場所
  for (let i = 0; i < N; i++) { const j = rev[i]; re[j] = ring[(at + i) % N] * win[i]; im[j] = 0; }
  for (let len = 2; len <= N; len <<= 1) {
    const h = len >> 1, s = N / len;
    for (let i = 0; i < N; i += len) for (let k = 0; k < h; k++) {
      const a = i + k, b = a + h, c = cos[k * s], d = sin[k * s], x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
  for (let b = 0; b < BANDS; b++) {
    let m = 0; const lo = Math.max(1, Math.floor(edge[b])), hi = Math.max(lo + 1, Math.ceil(edge[b + 1]));
    for (let i = lo; i < hi; i++) m = Math.max(m, re[i] * re[i] + im[i] * im[i]);
    out.push(10 * Math.log10(m / (N * N / 16) + 1e-10));
  }
}
function spectrum(file) {
  return new Promise((resolve, reject) => {
    const p = spawn(findTool('ffmpeg'), ['-v', 'error', '-nostdin', '-i', file, '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(SR), '-f', 's16le', 'pipe:1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const ring = new Float32Array(N), db = []; let at = 0, left = N / 2, rest = null; // 時刻のまん中に窓を合わせる
    const add = (v) => { ring[at] = v; at = (at + 1) % N; if (!--left) { row(ring, at, db); left = HOP; } };
    p.stdout.on('data', (b) => {
      if (rest) b = Buffer.concat([rest, b]);
      const len = b.length & ~1; rest = len < b.length ? b.subarray(len) : null;
      for (let i = 0; i < len; i += 2) add(b.readInt16LE(i) / 32768);
    });
    p.on('error', reject);
    p.on('close', () => {
      for (let i = 0; i < N / 2; i++) add(0);
      const rows = db.length / BANDS, out = new Uint8Array(db.length), top = [];
      for (let b = 0; b < BANDS; b++) { const l = new Float32Array(rows); for (let i = 0; i < rows; i++) l[i] = db[i * BANDS + b]; l.sort(); top.push(l[Math.floor((rows - 1) * 0.99)] ?? -100); }
      const max = Math.max(...top);
      // 高さごとに、よく鳴るときの大きさを上限にそろえる（高い音はもともと小さいので）。鳴っていない高さは上げない
      if (max > -75) for (let i = 0; i < db.length; i++) { const t = Math.max(top[i % BANDS], max - 35); out[i] = Math.round(255 * Math.min(1, Math.max(0, (db[i] - t + 26) / 26))); }
      resolve(out);
    });
  });
}
module.exports = { spectrum };
