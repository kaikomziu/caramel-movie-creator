// ガイド線・方眼・縦動画の安全範囲。プレビューの上に重ねるだけで、書き出しには出ない
// 線の場所はプロジェクトの guides: { x: [左からの px], y: [上からの px] }。何を出すかは、この PC に覚えておく
const $ = (id) => document.getElementById(id);
export const GRIDS = { 0: 'なし', 9: '大きい', 18: 'ふつう', 36: '細かい' }; // 短いほうの辺を何マスに分けるか
// 端からの割合 [左, 上, 右, 下]。アプリの部品が重なりやすいところの目安
export const SAFES = { '': 'なし', tall: '縦動画（ショート・TikTok・リール）', text: 'テレビ・字幕（端から 5%）' };
const EDGE = { tall: [0.06, 0.13, 0.16, 0.22], text: [0.05, 0.05, 0.05, 0.05] };
const GRIP = 9;

export function initGuides({ app, say, edit, handles, openMenu }) {
  const was = (() => { try { return JSON.parse(localStorage.getItem('guides')) || {}; } catch { return {}; } })();
  const v = { on: false, grid: 0, thirds: false, safe: '', ...was }; if (!(v.grid in GRIDS)) v.grid = 0; if (!(v.safe in SAFES)) v.safe = '';
  const p = () => app.project, lines = (i) => p().guides?.[i ? 'y' : 'x'] || [], len = (i) => (i ? p().height : p().width);
  const keep = () => { localStorage.setItem('guides', JSON.stringify(v)); $('guideBtn').classList.toggle('on', v.on); $('guideBtn').setAttribute('aria-pressed', v.on); handles.draw(); };
  const set = (o) => { Object.assign(v, o, { on: true }); keep(); };
  const put = (i, fn) => { p().guides = { x: lines(0), y: lines(1), [i ? 'y' : 'x']: fn(lines(i)) }; if (!lines(0).length && !lines(1).length) delete p().guides; };
  const cell = () => Math.min(p().width, p().height) / v.grid;
  const safe = () => { const e = EDGE[v.safe]; return e && [e[0] * p().width, e[1] * p().height, (1 - e[2]) * p().width, (1 - e[3]) * p().height]; };
  function add(i) { edit(() => put(i, (l) => { let at = Math.round(len(i) / 2); while (l.includes(at)) at += Math.round(len(i) / 20); return [...l, Math.min(at, len(i))]; })); set({}); say(`線を足しました。${i ? '画面の左' : '画面の上'}の三角をドラッグすると動き、画面の外へ出すと消えます`); }

  const api = {
    v,
    // 吸い付く場所。at はいまの位置（方眼は近い線だけを返す）
    near(i, at) {
      if (!v.on) return []; const out = [...lines(i)], s = safe(); if (s) out.push(s[i], s[i + 2]); if (v.thirds) out.push(len(i) / 3, (len(i) * 2) / 3); if (v.grid) out.push(Math.round(at / cell()) * cell()); return out;
    },
    // 線をつかむ三角の上なら { i, n }
    hit([x, y]) {
      if (!v.on || app.playing) return null; const k = handles.scale(), q = [x * k, y * k];
      for (const i of [0, 1]) { const off = q[1 - i]; if (off < -2 || off > GRIP * 1.6) continue; const n = lines(i).findIndex((l) => Math.abs(l * k - q[i]) < GRIP); if (n >= 0) return { i, n }; }
      return null;
    },
    grab(h) { const at = lines(h.i)[h.n]; return { ...h, at, base: [...lines(h.i)], v: at }; },
    drag(d, pt) { // 真ん中と端に吸い付く
      const L = len(d.i), k = handles.scale(), at = pt[d.i], snap = [0, L / 2, L].find((q) => Math.abs(q - at) * k < 6); d.v = at < -12 / k || at > L + 12 / k ? null : Math.round(Math.min(L, Math.max(0, snap ?? at)));
      put(d.i, () => d.base.flatMap((q, n) => (n === d.n ? (d.v === null ? [] : [d.v]) : [q])));
    },
    draw(g, hot) {
      if (!v.on) return; const s = $('screen'), k = handles.scale(), ox = s.offsetLeft, oy = s.offsetTop, W = p().width * k, H = p().height * k;
      const rule = (i, at, wide) => { const q = Math.round(at * k) + 0.5; g.beginPath(); if (i) { g.moveTo(ox, oy + q); g.lineTo(ox + W, oy + q); } else { g.moveTo(ox + q, oy); g.lineTo(ox + q, oy + H); } g.lineWidth = wide || 1; g.stroke(); };
      g.save(); g.beginPath(); g.rect(ox, oy, W, H); g.clip();
      const both = (dark, light, list) => { for (const [col, w] of [[dark, 3], [light, 1]]) { g.strokeStyle = col; for (const [i, at] of list) rule(i, at, w); } };
      if (v.grid && cell() * k > 4) { const c = cell(), l = []; for (const i of [0, 1]) for (let q = c; q < len(i) - 0.5; q += c) l.push([i, q]); g.strokeStyle = '#ffffff30'; for (const [i, q] of l) rule(i, q); }
      if (v.thirds) both('#00000040', '#ffffffa0', [0, 1].flatMap((i) => [[i, len(i) / 3], [i, (len(i) * 2) / 3]]));
      const e = safe();
      if (e) { const [a, b, c, d] = e.map((q) => q * k); g.fillStyle = '#ff5a4526'; g.beginPath(); g.rect(ox, oy, W, H); g.rect(ox + a, oy + b, c - a, d - b); g.fill('evenodd'); g.strokeStyle = '#ff8a7a'; g.lineWidth = 1; g.setLineDash([5, 4]); g.strokeRect(ox + a, oy + b, c - a, d - b); g.setLineDash([]); }
      both('#00000050', '#4fd8ff', [0, 1].flatMap((i) => lines(i).map((q) => [i, q])));
      for (const i of [0, 1]) lines(i).forEach((at, n) => { const q = at * k, on = hot && hot.i === i && hot.n === n, z = on ? GRIP + 2 : GRIP; g.fillStyle = on ? '#ffffff' : '#4fd8ff'; g.strokeStyle = '#0b2a33'; g.lineWidth = 1; g.beginPath(); if (i) { g.moveTo(ox, oy + q - z); g.lineTo(ox + z * 1.3, oy + q); g.lineTo(ox, oy + q + z); } else { g.moveTo(ox + q - z, oy); g.lineTo(ox + q, oy + z * 1.3); g.lineTo(ox + q + z, oy); } g.closePath(); g.fill(); g.stroke(); });
      g.restore();
    },
    acts: {
      guides: () => { v.on = !v.on; if (v.on && !v.grid && !v.thirds && !v.safe && !lines(0).length && !lines(1).length) v.thirds = true; keep(); say(v.on ? 'ガイドを出しました（書き出しには出ません）。▾ で、方眼や線を選べます' : 'ガイドを隠しました'); },
      guideV: () => add(0), guideH: () => add(1), guideMenu: () => setTimeout(() => { const r = $('guideMore').getBoundingClientRect(); menu(r.left, r.top); }),
      guideClear: () => { if (!p().guides) return say('ガイド線はまだありません'); edit(() => { delete p().guides; }); say('ガイド線を消しました'); handles.draw(); },
    },
  };
  function menu(x, y) {
    const tick = (on, t) => `${on ? '✓ ' : '　 '}${t}`;
    openMenu(x, y, [['guideV', '縦の線を足す', ''], ['guideH', '横の線を足す', ''], ['guideClear', 'ガイド線を全部消す', ''], null, [() => set({ thirds: !v.thirds }), tick(v.thirds, '三分割の線'), ''], ...Object.entries(GRIDS).map(([k, t]) => [() => set({ grid: Number(k) }), tick(v.grid === Number(k), `方眼: ${t}`), '']), null,
      ...Object.entries(SAFES).map(([k, t]) => [() => set({ safe: k }), tick(v.safe === k, `文字が隠れない範囲: ${t}`), ''])]);
  }
  $('guideMore').onclick = (e) => { e.stopPropagation(); $('guideMore').blur(); const r = $('guideMore').getBoundingClientRect(); menu(r.left, r.top); };
  handles.guides = api; keep(); return api;
}
