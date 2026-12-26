// 検査用の PSD を作る。layers は手前から奥の順: { name, x, y, w, h, color: [r,g,b], hidden, clip, alpha, kids, mask: {x,y,w,h} }
export function makePsd(W, H, layers, zip = 1) {
  const out = [], u8 = (n) => Buffer.from([n & 255]), u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n & 65535); return b; }, u32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n | 0); return b; }, s = (t) => Buffer.from(t, 'latin1'), block = (b) => Buffer.concat([u32(b.length), b]);
  const recs = [], data = [];
  const plane = (w, h, v) => { // 1 色の面。zip なら PackBits
    if (!zip) return Buffer.concat([u16(0), Buffer.alloc(w * h, v)]);
    const row = []; for (let n = w; n > 0;) { const k = Math.min(128, n); row.push(k === 1 ? 0 : 257 - k, v); n -= k; }
    return Buffer.concat([u16(1), ...Array.from({ length: h }, () => u16(row.length)), ...Array.from({ length: h }, () => Buffer.from(row))]);
  };
  const tag = (k, b) => Buffer.concat([s('8BIM'), s(k), u32(b.length), b]);
  function rec(l, fold) {
    const w = fold ? 0 : l.w, h = fold ? 0 : l.h, x = l.x || 0, y = l.y || 0, m = l.mask, ch = [[-1, plane(w, h, 255)], ...[0, 1, 2].map((i) => [i, plane(w, h, l.color?.[i] ?? 0)]), ...(m ? [[-2, plane(m.w, m.h, 255)]] : [])];
    if (fold) for (const c of ch) c[1] = u16(0);
    const name = Buffer.from(l.name || '', 'utf16le').swap16(), pas = Buffer.alloc(4); // 古い名前の欄は空にする
    const extra = Buffer.concat([m ? block(Buffer.concat([u32(m.y), u32(m.x), u32(m.y + m.h), u32(m.x + m.w), u8(0), u8(0), u16(0)])) : u32(0), u32(0), pas, tag('luni', Buffer.concat([u32((l.name || '').length), name])), ...(fold ? [tag('lsct', Buffer.concat([u32(fold), s('8BIM'), s('pass')]))] : [])]);
    recs.push(Buffer.concat([u32(y), u32(x), u32(y + h), u32(x + w), u16(ch.length), ...ch.map(([i, b]) => Buffer.concat([u16(i), u32(b.length)])), s('8BIM'), s('norm'), u8(Math.round((l.alpha ?? 1) * 255)), u8(l.clip ? 1 : 0), u8(l.hidden ? 2 : 0), u8(0), block(extra)])); data.push(...ch.map((c) => c[1]));
  }
  (function walk(list) { for (const l of [...list].reverse()) if (l.kids) { rec({ name: '</Layer group>' }, 3); walk(l.kids); rec(l, 1); } else rec(l); })(layers);
  let info = Buffer.concat([u16(recs.length), ...recs, ...data]); if (info.length % 2) info = Buffer.concat([info, u8(0)]);
  out.push(s('8BPS'), u16(1), Buffer.alloc(6), u16(3), u32(H), u32(W), u16(8), u16(3), u32(0), u32(0), block(Buffer.concat([block(info), u32(0)])), u16(0), Buffer.alloc(W * H * 3));
  return Buffer.concat(out);
}
// 顔: 口 3 種・目 2 種。口は閉じ = 青、半開き = 緑、開き = 赤。目は開き = 白、閉じ = 黒
export const face = (zip) => makePsd(200, 200, [
  { name: '!口', kids: [{ name: '*あ', x: 60, y: 130, w: 80, h: 40, color: [255, 0, 0], hidden: true }, { name: '*う', x: 60, y: 130, w: 80, h: 40, color: [0, 255, 0], hidden: true }, { name: '*ん', x: 60, y: 130, w: 80, h: 40, color: [0, 0, 255] }] },
  { name: '!目', kids: [{ name: '*ふつう', x: 40, y: 50, w: 120, h: 30, color: [255, 255, 255] }, { name: '*閉じ', x: 40, y: 50, w: 120, h: 30, color: [0, 0, 0], hidden: true }] },
  { name: '帽子', x: 0, y: 0, w: 200, h: 30, color: [255, 0, 255], hidden: true },
  { name: '影', x: 0, y: 0, w: 200, h: 200, color: [0, 0, 0], clip: true, alpha: 0.5, mask: { x: 0, y: 180, w: 200, h: 20 } },
  { name: '体', x: 10, y: 10, w: 180, h: 180, color: [250, 210, 170] },
], zip);
