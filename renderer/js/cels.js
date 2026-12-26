// コマ描きの絵。clip = { type: 'draw', cw, ch: 絵の大きさ, drFps: 1 秒のコマ数, drOnce: くり返さない, cels: [{ n: 何コマぶん見せるか, s: [線] }] }
// 線は文字で持つ: 'p|色|太さ|点'（ペン） 'b|…'（ほかの線の後ろに描くペン） 'e||太さ|点'（消しゴム） 'f|色||x,y'（塗りつぶし）
// 点は 'x,y,太さの割合(0〜100)'。2 つ目からは前との差。cels は書き換えずに、必ず新しい配列にする
const canvas = (w, h, o) => { const cv = new OffscreenCanvas(Math.max(1, w), Math.max(1, h)); return [cv, cv.getContext('2d', o)]; };

export const packPoints = (l) => { let x = 0, y = 0; return l.map(([a, b, w]) => { a = Math.round(a); b = Math.round(b); const s = `${a - x},${b - y},${Math.round(w)}`; x = a; y = b; return s; }).join(' '); };
export const unpackPoints = (s) => { let x = 0, y = 0; return s.split(' ').map((q) => { const [a, b, w] = q.split(',').map(Number); x += a; y += b; return [x, y, w]; }); };
export const celsLength = (c) => c.cels.reduce((n, k) => n + Math.max(1, k.n || 1), 0);
export const drawFrames = (p, c) => Math.ceil((celsLength(c) / (c.drFps || 12)) * p.fps); // 1 周の長さ
// 時刻 t（フレーム）に見せるコマの番号
export function celAt(p, c, t) {
  const total = celsLength(c); let n = Math.floor(((Math.floor(t + 1e-6) + (c.lead || 0)) / p.fps) * (c.drFps || 12) + 1e-6);
  n = c.drOnce ? Math.min(total - 1, Math.max(0, n)) : ((n % total) + total) % total;
  let i = 0; for (; i < c.cels.length - 1; i++) { n -= Math.max(1, c.cels[i].n || 1); if (n < 0) break; }
  return i;
}

const scaleOf = (w, h) => Math.min(1, 2560 / Math.max(w, h));
function stroke(g, pts, width) {
  g.lineCap = g.lineJoin = 'round';
  if (pts.length === 1) { const [x, y, w] = pts[0]; g.beginPath(); g.arc(x, y, Math.max(0.3, (width * w) / 200), 0, Math.PI * 2); g.fill(); return; }
  let [px, py] = pts[0]; // 点と点の真ん中を通る、なめらかな線
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay, aw] = pts[i - 1], [bx, by, bw] = pts[i], end = i === pts.length - 1, mx = end ? bx : (ax + bx) / 2, my = end ? by : (ay + by) / 2;
    g.lineWidth = Math.max(0.5, (width * (aw + bw)) / 200); g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(ax, ay, mx, my); g.stroke(); px = mx; py = my;
  }
}
// 塗りつぶし。すき間のない線の中を塗る。線のふちに白いすき間が残らないように、少し広げて線の下に敷く
function bucket(g, x, y, color) {
  const w = g.canvas.width, h = g.canvas.height; x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= w || y >= h) return;
  const src = g.getImageData(0, 0, w, h), d = src.data, at = (y * w + x) * 4, [r, gg, b, a] = d.subarray(at, at + 4), empty = a < 128, on = new Uint8Array(w * h);
  const same = empty ? (i) => d[i * 4 + 3] < 128 : (i) => { const j = i * 4; return d[j + 3] >= 128 && Math.abs(d[j] - r) + Math.abs(d[j + 1] - gg) + Math.abs(d[j + 2] - b) < 72; };
  const st = [y * w + x]; let x0 = x, x1 = x, y0 = y, y1 = y;
  while (st.length) {
    let i = st.pop(); if (on[i] || !same(i)) continue; const row = Math.floor(i / w) * w; let l = i, z = i;
    while (l > row && !on[l - 1] && same(l - 1)) l--; while (z < row + w - 1 && !on[z + 1] && same(z + 1)) z++;
    on.fill(1, l, z + 1); x0 = Math.min(x0, l - row); x1 = Math.max(x1, z - row); y0 = Math.min(y0, row / w); y1 = Math.max(y1, row / w);
    for (const o of [row - w, row + w]) if (o >= 0 && o < w * h) { let open = false; for (let k = l - row; k <= z - row; k++) { const q = o + k, ok = !on[q] && same(q); if (ok && !open) st.push(q); open = ok; } }
  }
  const grow = empty ? 2 : 0; x0 = Math.max(0, x0 - grow); y0 = Math.max(0, y0 - grow); x1 = Math.min(w - 1, x1 + grow); y1 = Math.min(h - 1, y1 + grow);
  const W = x1 - x0 + 1, H = y1 - y0 + 1, [cv, m] = canvas(W, H), img = m.createImageData(W, H), v = new Uint32Array(img.data.buffer), n = parseInt(color.slice(1), 16), rgba = (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { let hit = on[j * w + i]; for (let q = 1; !hit && q <= grow; q++) hit = (i >= q && on[j * w + i - q]) || (i + q < w && on[j * w + i + q]) || (j >= q && on[(j - q) * w + i]) || (j + q < h && on[(j + q) * w + i]); if (hit) v[(j - y0) * W + i - x0] = rgba; }
  m.putImageData(img, 0, 0); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = empty ? 'destination-over' : 'source-over'; g.drawImage(cv, x0, y0); g.restore();
}
// 線 1 本を描き足す。g は sheet() で作ったもの
export function apply(g, line) {
  const [tool, color, width, pts] = line.split('|'), k = g.scaleK; if (tool === 'f') { const [x, y] = pts.split(',').map(Number); bucket(g, x * k, y * k, color); return; }
  g.save(); g.setTransform(k, 0, 0, k, 0, 0); g.globalCompositeOperation = { b: 'destination-over', e: 'destination-out' }[tool] || 'source-over'; g.fillStyle = g.strokeStyle = color || '#000'; stroke(g, unpackPoints(pts), Number(width)); g.restore();
}
function sheet(w, h) { const k = scaleOf(w, h), [, g] = canvas(Math.round(w * k), Math.round(h * k), { willReadFrequently: true }); g.scaleK = k; return g; } // 塗りつぶしで読み返すので CPU 側に置く
export function render(w, h, lines) { const g = sheet(w, h); for (const l of lines) apply(g, l); return g; }

// 描いたコマを覚えておく。合計の大きさで古いものから捨てる
export const live = { cel: null, img: null }; // 引いている途中のコマ（celedit.js）
const kept = new Map(), seen = new WeakMap(); let held = 0, work = null;
// 前に描いたものの続きなら、足された線だけを描く（結果は、はじめから描いたときと同じ）
function sheetOf(w, h, s) {
  const n = work && work.w === w && work.h === h && work.s.length <= s.length && work.s.every((l, i) => l === s[i]) ? work.s.length : -1, g = n < 0 ? render(w, h, s) : work.g;
  if (n >= 0) for (const l of s.slice(n)) apply(g, l);
  work = { w, h, s, g }; return g.canvas;
}
export function celImage(c, cel) {
  if (live.cel === cel) return live.img;
  const near = seen.get(cel.s); if (near?.w === c.cw && near.h === c.ch && kept.has(near.key)) return near.cv;
  const key = `${c.cw}x${c.ch}\n${cel.s.join('\n')}`, cv = findImage(c, cel, key); seen.set(cel.s, { w: c.cw, h: c.ch, cv, key }); return cv;
}
function findImage(c, cel, key) {
  let cv = kept.get(key);
  if (cv) { kept.delete(key); kept.set(key, cv); return cv; }
  const src = sheetOf(c.cw, c.ch, cel.s), [img, g] = canvas(src.width, src.height); g.drawImage(src, 0, 0); cv = img; kept.set(key, cv); held += cv.width * cv.height;
  while (held > 6e7 && kept.size > 1) { const [k, o] = kept.entries().next().value; kept.delete(k); held -= o.width * o.height; }
  return cv;
}
// 1 か所のコマを、別のものに置き換えた新しい並び
export const withCel = (cels, i, cel) => cels.map((k, n) => (n === i ? cel : k));
