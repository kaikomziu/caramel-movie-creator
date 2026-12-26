// PSD を読む（画面には触らない。src/media.js からも使う）。8bit の RGB だけ
// 名前の決まりは PSDTool と同じ: ! で始まるものはいつも表示、* で始まるものは同じ段で 1 つだけ
const BLEND = { 'norm': 'source-over', 'pass': 'pass', 'mul ': 'multiply', 'scrn': 'screen', 'over': 'overlay', 'dark': 'darken', 'lite': 'lighten', 'lddg': 'lighter', 'div ': 'color-dodge', 'idiv': 'color-burn', 'hLit': 'hard-light', 'sLit': 'soft-light', 'diff': 'difference', 'smud': 'exclusion', 'hue ': 'hue', 'sat ': 'saturation', 'colr': 'color', 'lum ': 'luminosity' };

export function headOf(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), tag = String.fromCharCode(...u8.subarray(0, 4));
  if (u8.length < 26 || tag !== '8BPS') throw new Error('PSD ではありません');
  if (v.getUint16(4) !== 1) throw new Error('PSB（大きな PSD）には対応していません');
  if (v.getUint16(22) !== 8 || v.getUint16(24) !== 3) throw new Error('PSD は「RGB・8bit」で保存し直してください');
  return { channels: v.getUint16(12), height: v.getUint32(14), width: v.getUint32(18) };
}
// 戻り値の root は { kids }。kids は奥から手前の順。葉は rect と data を持つ
export function parsePsd(u8) {
  const { channels, width, height } = headOf(u8), v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let at = 26;
  const skip = () => { const n = v.getUint32(at); at += 4 + n; };
  skip(); skip();
  const end = at + 4 + v.getUint32(at); at += 4;
  const list = [], root = { kids: [], key: '', name: '' };
  if (end > at && v.getUint32(at)) {
    at += 4; const n = Math.abs(v.getInt16(at)); at += 2;
    for (let i = 0; i < n; i++) list.push(record());
    for (const l of list) for (const c of l.ch) { c.at = at; c.zip = c.len > 2 ? v.getUint16(at) : 0; at += c.len; }
  }
  function record() {
    const l = { y: v.getInt32(at), x: v.getInt32(at + 4), b: v.getInt32(at + 8), r: v.getInt32(at + 12), ch: [] }; const n = v.getUint16(at + 16); at += 18;
    for (let i = 0; i < n; i++, at += 6) l.ch.push({ id: v.getInt16(at), len: v.getUint32(at + 2) });
    at += 4; l.blend = BLEND[str(4)] || 'source-over'; l.alpha = u8[at++] / 255; l.clip = !!u8[at++]; l.hidden = !!(u8[at++] & 2); at++;
    const stop = at + 4 + v.getUint32(at); at += 4;
    const mask = at + 4 + v.getUint32(at);
    if (mask - at >= 22) { const p = at + 4, f = u8[p + 17]; if (!(f & 2)) l.mask = { y: v.getInt32(p) + (f & 1 ? l.y : 0), x: v.getInt32(p + 4) + (f & 1 ? l.x : 0), b: v.getInt32(p + 8) + (f & 1 ? l.y : 0), r: v.getInt32(p + 12) + (f & 1 ? l.x : 0), out: u8[p + 16] }; }
    at = mask; skip();
    const len = u8[at]; l.name = new TextDecoder('shift_jis').decode(u8.subarray(at + 1, at + 1 + len)); at += (len + 4) & ~3;
    while (at + 12 <= stop) {
      const sig = str(4); if (sig !== '8BIM' && sig !== '8B64') { at -= 3; continue; } // 長さの端数はソフトによって違うので、次の印を探す
      const key = str(4), size = v.getUint32(at); at += 4; const p = at;
      if (key === 'luni') { let s = ''; for (let i = 0, k = v.getUint32(p); i < k; i++) s += String.fromCharCode(v.getUint16(p + 4 + i * 2)); l.name = s.replace(/\0+$/, ''); }
      if (key === 'lsct' || key === 'lsdk') { l.fold = v.getUint32(p); if (size >= 12) { at = p + 8; l.blend = BLEND[str(4)] || l.blend; } }
      at = p + size;
    }
    at = stop; return l;
  }
  function str(n) { at += n; return String.fromCharCode(...u8.subarray(at - n, at)); }
  // フォルダーは「終わりの印 → 中身 → フォルダー本体」の順に入っている
  const stack = [root];
  for (const l of list) {
    if (l.fold === 3) { stack.push({ kids: [] }); continue; }
    if (l.fold === 1 || l.fold === 2) { const g = stack.length > 1 ? stack.pop() : { kids: [] }; stack.at(-1).kids.push({ ...l, kids: g.kids }); continue; }
    if (l.r > l.x && l.b > l.y) { const bad = l.ch.find((c) => c.zip > 1); if (bad) throw new Error('この PSD の圧縮には対応していません。ほかのソフトで PSD に保存し直してください'); }
    stack.at(-1).kids.push(l);
  }
  while (stack.length > 1) { const g = stack.pop(); stack.at(-1).kids.push(...g.kids); }
  if (!list.length) { // 1 枚だけの PSD
    at = end; const zip = v.getUint16(at); if (zip > 1) throw new Error('この PSD の圧縮には対応していません');
    root.kids.push({ name: '絵', x: 0, y: 0, r: width, b: height, blend: 'source-over', alpha: 1, flat: { at, zip, channels } });
  }
  const all = new Map();
  (function walk(g) {
    const used = new Map();
    for (const l of g.kids) { const n = (used.get(l.name) || 0) + 1; used.set(l.name, n); l.key = `${g.key}${g.key && '/'}${l.name}${n > 1 ? `#${n}` : ''}`; l.up = g; all.set(l.key, l); if (l.kids) walk(l); }
  })(root);
  return { width, height, root, all, u8 };
}
// レイヤー 1 枚の絵（RGBA）
export function pixelsOf(psd, l) {
  const { u8 } = psd, v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), w = l.r - l.x, h = l.b - l.y, out = new Uint8ClampedArray(w * h * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  const plane = (at, zip, w, h, rows, put) => { // rows: 行の長さの表の場所
    if (!zip) { for (let i = 0; i < w * h; i++) put(i, u8[at + i]); return at + w * h; }
    for (let y = 0; y < h; y++) {
      const end = at + v.getUint16(rows + y * 2); let x = y * w; const stop = x + w;
      while (at < end) { let n = u8[at++]; if (n > 128) { const c = u8[at++]; for (n = 257 - n; n-- && x < stop;) put(x++, c); } else if (n < 128) for (n++; n--; at++) if (x < stop) put(x++, u8[at]); }
      at = end;
    }
    return at;
  };
  if (l.flat) { const { at, zip, channels } = l.flat; let p = at + 2 + (zip ? channels * h * 2 : 0); for (let c = 0; c < Math.min(3, channels); c++) p = plane(p, zip, w, h, at + 2 + c * h * 2, (i, x) => { out[i * 4 + c] = x; }); return { w, h, data: out }; }
  for (const c of l.ch) {
    if (c.len <= 2) continue;
    if (c.id >= -1 && c.id <= 2) plane(c.at + 2 + (c.zip ? h * 2 : 0), c.zip, w, h, c.at + 2, (i, x) => { out[i * 4 + (c.id < 0 ? 3 : c.id)] = x; });
  }
  const m = l.mask, mc = m && l.ch.find((c) => c.id === -2);
  if (mc && mc.zip < 2) {
    const mw = m.r - m.x, mh = m.b - m.y, a = new Uint8Array(Math.max(0, mw * mh)); if (mc.len > 2 && a.length) plane(mc.at + 2 + (mc.zip ? mh * 2 : 0), mc.zip, mw, mh, mc.at + 2, (i, x) => { a[i] = x; });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x + l.x - m.x, Y = y + l.y - m.y, k = X >= 0 && Y >= 0 && X < mw && Y < mh ? a[Y * mw + X] : m.out; out[(y * w + x) * 4 + 3] *= k / 255; }
  }
  return { w, h, data: out };
}

// ---- 表情
export const shown = (l, on) => on?.[l.key] ?? (l.name[0] === '!' || !l.hidden);
const radio = (l) => l.name[0] === '*';
// 1 つ切り替える。* の付いたものは、同じ段のほかを消す。戻り値は新しい表
export function toggle(psd, on, key, yes) {
  const l = psd.all.get(key), out = { ...on }; if (!l) return out;
  if (radio(l)) { if (!yes) return out; for (const k of l.up.kids) if (radio(k)) out[k.key] = false; }
  if (l.name[0] !== '!') out[key] = yes;
  return out;
}
// 口と目の絵を名前から当てる。mouth: [閉じ, 半開き, 開き]、eyes: [開き, 閉じ]
export function guess(psd, on = {}) {
  const parts = (re, no) => [...psd.all.values()].filter((g) => g.kids && re.test(g.name) && !no?.test(g.name)).map((g) => g.kids.filter((l) => !l.kids)).filter((l) => l.length > 1).sort((a, b) => b.length - a.length)[0] || [];
  const pick = (l, ...res) => { for (const r of res) { const k = l.find((q) => r.test(q.name.replace(/^[*!]/, ''))); if (k) return k.key; } return null; };
  const m = parts(/口|くち|mouth/i), e = parts(/目|眼|eye/i, /眉|まゆ|brow|口/i), out = {};
  if (m.length) { const now = m.find((l) => shown(l, on))?.key || null, open = pick(m, /^(あ|開|open|a$)/i, /開|大|open/i, /^お/), shut = pick(m, /^(ん|閉|close|n$)/i, /閉|むふ|close/i) || (now !== open ? now : null); if (open && shut) out.mouth = [shut, pick(m, /半|half/i, /^(う|い|え)/), open]; }
  if (e.length) { const now = e.find((l) => shown(l, on))?.key, shut = pick(e, /閉|つむ|つぶ|close|まばたき/i, /にっこり|UU/i); if (now && shut && now !== shut) out.eyes = [now, shut]; }
  return out;
}
// 口と目の状態を入れた、表示するレイヤーの表
export function faceOf(psd, c, mouth, blink) {
  let on = c.psdOn || {};
  const swap = (set, i) => { const l = set.map((k) => psd.all.get(k)); let to = l[i] || l[i === 1 ? 2 : 0]; if (!to) return; on = { ...on }; for (const k of l) if (k) { on[k.key] = false; if (radio(k)) for (const q of k.up.kids) if (radio(q)) on[q.key] = false; } on[to.key] = true; };
  if (c.mouth && mouth !== null) swap(c.mouth, mouth);
  if (c.eyes?.[1] && blink) swap(c.eyes, 1);
  return on;
}
