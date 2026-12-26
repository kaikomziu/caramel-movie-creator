// PSD 立ち絵。いまの表情の絵を作る。プレビューと書き出しの両方が使う
import { mediaOf } from './model.js';
import { parsePsd, pixelsOf, shown, faceOf } from './psd.js';
import { talkLevel } from './sound.js';
import { swaysAt, bend } from './sway.js';

const sheets = new Map(); // 素材 id → { src, psd, art: レイヤーの絵, faces: 表情の絵, wait }
const canvas = (w, h) => new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
export const psdOf = (m) => sheets.get(m?.id)?.psd || null;
export const hasLayer = (p, c, key) => !!psdOf(mediaOf(p, c))?.all.has(key);
export const forget = (id) => sheets.delete(id);
export function loadPsd(m, src = m.src) {
  let s = sheets.get(m.id);
  if (s?.src === src) return s.wait;
  s = { src, art: new Map(), faces: new Map(), flat: new Map(), pool: [] }; sheets.set(m.id, s);
  s.wait = fetch(src).then((r) => { if (!r.ok) throw new Error('PSD を開けません'); return r.arrayBuffer(); }).then((b) => { s.psd = parsePsd(new Uint8Array(b)); return s.psd; });
  s.wait.catch(() => {});
  return s.wait;
}
function artOf(s, l) {
  let a = s.art.get(l.key);
  if (!a) { const { w, h, data } = pixelsOf(s.psd, l); a = canvas(w, h); a.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0); s.art.set(l.key, a); }
  return a;
}
const MOST = 2600; // これより大きな絵は縮めて持つ
// bends: 揺らすレイヤー → 曲がり方。そのときは毎コマ描くので、動かないところはまとめた絵を覚えておき、作業用の紙も使い回す
function draw(s, on, bends) {
  const { width: W, height: H, root } = s.psd, k = Math.min(1, MOST / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k);
  let used = 0, fresh = !bends;
  const page = () => { let g; if (fresh) g = canvas(w, h).getContext('2d'); else { g = s.pool[used] ||= canvas(w, h).getContext('2d'); used++; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h); } g.scale(w / W, h / H); g.imageSmoothingQuality = 'high'; return g; };
  const bent = (g, img, x, y, iw, ih, l) => { const r = bend(img, x, y, iw, ih, bends.get(l.key), k); if (r) g.drawImage(r.cv, x - r.m, y - r.m, iw + r.m * 2, ih + r.m * 2); else g.drawImage(img, x, y, iw, ih); };
  const busy = (l) => !!bends && (bends.has(l.key) || !!l.kids?.some(busy)), pure = (l) => l.blend === 'source-over' || (l.blend === 'pass' && (l.kids || []).every(pure)), sig = (l) => (!shown(l, on) ? '0' : l.kids ? `(${l.kids.map(sig).join('')})` : '1');
  const lay = (g, src, l) => { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = l.alpha; g.globalCompositeOperation = l.blend === 'pass' ? 'source-over' : l.blend; g.drawImage(src.canvas, 0, 0); g.restore(); };
  const one = (g, l, still) => { // still: ここでは曲げない（あとでまとめて曲げる）
    if (bends?.has(l.key) && !still) { if (l.kids) { const t = page(); group(t, l.kids); bent(g, t.canvas, 0, 0, W, H, l); } else if (l.r > l.x && l.b > l.y) bent(g, artOf(s, l), l.x, l.y, l.r - l.x, l.b - l.y, l); return; }
    if (l.kids) group(g, l.kids); else if (l.r > l.x && l.b > l.y) g.drawImage(artOf(s, l), l.x, l.y);
  };
  function group(g, kids) {
    if (!bends || fresh || !kids.some(busy)) return plain(g, kids);
    let run = []; const flush = () => {
      if (!run.length) return;
      const key = `${run[0].key}|${run.length}|${run.map(sig).join('')}`; let c = s.flat.get(key);
      if (c) s.flat.delete(key); else { fresh = true; const t = page(); plain(t, run); fresh = false; c = t.canvas; }
      s.flat.set(key, c); if (s.flat.size > 8) s.flat.delete(s.flat.keys().next().value);
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); g.restore(); run = [];
    };
    for (let i = 0; i < kids.length;) { let n = i + 1; while (kids[n]?.clip) n++; const l = kids.slice(i, n); if (!l.some(busy) && pure(kids[i])) run.push(...l); else { flush(); plain(g, l); } i = n; }
    flush();
  }
  function plain(g, kids) {
    for (let i = 0; i < kids.length; i++) {
      const l = kids[i], tops = []; while (kids[i + 1]?.clip) tops.push(kids[++i]); // 下のレイヤーでクリッピングされているもの
      if (!shown(l, on)) continue;
      const over = tops.filter((q) => shown(q, on));
      if (!over.length && l.alpha === 1 && (l.blend === 'pass' || (l.blend === 'source-over' && !l.kids))) { one(g, l); continue; }
      const t = page(), late = over.length && bends?.has(l.key); one(t, l, late);
      if (over.length) {
        const shape = page(); one(shape, l, late);
        for (const q of over) { const u = page(); one(u, q); u.save(); u.setTransform(1, 0, 0, 1, 0, 0); u.globalCompositeOperation = 'destination-in'; u.drawImage(shape.canvas, 0, 0); u.restore(); lay(t, u, q); }
      }
      if (late) { const u = page(); bent(u, t.canvas, 0, 0, W, H, l); lay(g, u, l); } else lay(g, t, l);
    }
  }
  const g = page(); group(g, root.kids); return g.canvas;
}
export function faceImage(m, on) {
  const s = sheets.get(m.id); if (!s?.psd) return null;
  const key = JSON.stringify([...s.psd.all.values()].map((l) => +shown(l, on))); let img = s.faces.get(key);
  if (img) s.faces.delete(key); else img = draw(s, on);
  s.faces.set(key, img); if (s.faces.size > 12) s.faces.delete(s.faces.keys().next().value);
  return img;
}
// 口: 0 = 閉じ、1 = 半開き、2 = 開き。ちらつかないように 1 秒に 15 回だけ変える
export function mouthAt(p, c, f) { const v = talkLevel(p, (Math.floor((f / p.fps) * 15) / 15) * p.fps, c.talk); return v > 0.42 ? 2 : v > 0.14 ? 1 : 0; }
// まばたき。時刻だけで決まる。間は 0.6〜1.4 倍でばらつかせる
export function blinkAt(p, c, f) {
  const every = c.blink ?? 4; if (!(every > 0)) return false;
  const t = f / p.fps + c.layer * 1.37, n = Math.floor(t / every), r = Math.sin(n * 91.7 + c.layer * 7.3) * 4375.85, at = (n + 0.15 + 0.6 * (r - Math.floor(r))) * every;
  return t >= at && t < at + 0.13;
}
export function puppet(p, c, f) {
  const m = mediaOf(p, c), psd = psdOf(m); if (!psd) return null;
  const on = faceOf(psd, c, c.mouth ? mouthAt(p, c, f) : null, blinkAt(p, c, f)), bends = new Map();
  if (c.sway?.some((o) => o.on && psd.all.has(o.on))) for (const l of swaysAt(p, c, f - c.start, psd.width, psd.height, Math.min(p.width / psd.width, p.height / psd.height)) || []) if (psd.all.has(l.on)) bends.set(l.on, [...(bends.get(l.on) || []), l]);
  return bends.size ? draw(sheets.get(m.id), on, bends) : faceImage(m, on);
}
// 引いた線（絵の幅と高さを 1 とした点）の下にある、いちばん合いそうなレイヤー。髪などの名前が付いていれば優先する
const HAIR = /髪|毛|hair|尻尾|しっぽ|シッポ|tail|耳|リボン|ribbon|袖|裾|すそ|スカート|マント|マフラー|アホ/i;
export function layerUnder(m, c, pts) {
  const s = sheets.get(m?.id); if (!s?.psd) return ''; const { width: W, height: H, root, all } = s.psd; let best = '', top = 0.45;
  const look = (g, named) => { for (const l of g.kids) {
    if (!shown(l, c.psdOn) || l.clip) continue; const n = named || HAIR.test(l.name); if (l.kids) { look(l, n); continue; } if (!(l.r > l.x && l.b > l.y)) continue;
    const x = artOf(s, l).getContext('2d'), hit = pts.filter(([u, v]) => { const a = Math.floor(u * W - l.x), b = Math.floor(v * H - l.y); return a >= 0 && b >= 0 && a < l.r - l.x && b < l.b - l.y && x.getImageData(a, b, 1, 1).data[3] > 40; }).length / pts.length, score = hit < 0.45 ? 0 : hit + (n ? 0.6 : 0);
    if (score >= top) { top = score; best = l.key; } // 同じくらいなら手前のもの
  } };
  look(root, false); return all.size > 1 ? best : '';
}
