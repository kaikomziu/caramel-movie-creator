// 親子付けの操作と、そろえる・等間隔に並べる
import * as M from './model.js';
import * as A from './anim.js';
import { cornersOf } from './compositor.js';
import { attach, detach, canBoss, bossOf } from './rig.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
// [操作の id, 名前, 絵]。絵は 16 × 16
export const ALIGNS = [
  ['alignL', '左にそろえる', 'M2 2v12M5 4h8v3H5zM5 9h5v3H5z'], ['alignC', '左右の真ん中にそろえる', 'M8 1.500v2.500M8 12.500v2M8 7v2M3 4h10v3H3zM5 9h6v3.500H5z'], ['alignR', '右にそろえる', 'M14 2v12M3 4h8v3H3zM6 9h5v3H6z'],
  ['alignT', '上にそろえる', 'M2 2h12M4 5h3v8H4zM9 5h3v5H9z'], ['alignM', '上下の真ん中にそろえる', 'M1.500 8H4M12.500 8h2M7 8h2M4 3h3v10H4zM9 5h3.500v6H9z'], ['alignB', '下にそろえる', 'M2 14h12M4 3h3v8H4zM9 6h3v5H9z'],
  ['spreadH', '横に等間隔で並べる', 'M2 2v12M14 2v12M6 4h4v8H6z'], ['spreadV', '縦に等間隔で並べる', 'M2 2h12M2 14h12M4 6h8v4H4z'],
];

export function initArrange({ app, say, edit, selected, player, handles, props }) {
  const now = () => player.frame, p = () => app.project;
  // 画面で見える範囲 [左, 上, 右, 下]
  const bounds = (c) => { const m = handles.outer(c), q = cornersOf(p(), c, now() - c.start).map(([x, y]) => m.transformPoint({ x, y })), X = q.map((a) => a.x), Y = q.map((a) => a.y); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; };
  // 画面で (dx, dy) だけ動かす
  function shift(c, dx, dy) {
    const m = handles.outer(c), d = m.a * m.d - m.b * m.c || 1, t = now() - c.start, r = (v) => Math.round(v * 100) / 100, curve = A.curved(c) && !A.pathTimes(c).includes(t);
    const x = (dx * m.d - dy * m.c) / d, y = (dy * m.a - dx * m.b) / d;
    if (Math.abs(x) > 1e-3) A.setValue(c, 'x', t, r(A.valueAt(c, 'x', t) + x)); if (Math.abs(y) > 1e-3) A.setValue(c, 'y', t, r(A.valueAt(c, 'y', t) + y)); if (curve) A.smoothNew(c, t);
  }
  // 動かすもの。グループや親と一緒に選ばれているときは、親から先に動かす
  function targets(least) {
    const all = selected().filter((c) => handles.usable(c)), inside = (c) => { for (let g = handles.parent(c); g; g = handles.parent(g)) if (all.includes(g)) return true; return false; };
    const l = all.filter((c) => !inside(c)), depth = (c) => { let n = 0; for (let k = c; n < 30 && (k = bossOf(p(), k, now())); n++); return n; };
    if (l.length < least) { say(least > 1 ? `並べるものを ${least} つ以上選んで、映っているところへ再生位置を合わせてください（Ctrl+クリックで複数選べます）` : 'そろえるものを選んで、映っているところへ再生位置を合わせてください', true); return null; }
    return l.sort((a, b) => depth(a) - depth(b));
  }
  app.alignTo = localStorage.getItem('alignTo') === 'each' ? 'each' : 'screen';
  function align(axis, how) { // how: 0=左・上 0.5=真ん中 1=右・下
    const l = targets(1); if (!l) return; const each = app.alignTo === 'each' && l.length > 1, B = l.map(bounds);
    const lo = each ? Math.min(...B.map((b) => b[axis])) : 0, hi = each ? Math.max(...B.map((b) => b[axis + 2])) : axis ? p().height : p().width, line = lo + (hi - lo) * how;
    player.pause(); edit(() => { for (const c of l) { const b = bounds(c), d = line - (b[axis] + (b[axis + 2] - b[axis]) * how); shift(c, axis ? 0 : d, axis ? d : 0); } });
  }
  function spread(axis) { // 両はしは動かさず、すき間を同じにする
    const l = targets(3); if (!l) return; const at = new Map(l.map((c) => [c, bounds(c)])), order = [...l].sort((a, b) => at.get(a)[axis] + at.get(a)[axis + 2] - at.get(b)[axis] - at.get(b)[axis + 2]);
    const len = (c) => at.get(c)[axis + 2] - at.get(c)[axis], lo = at.get(order[0])[axis], gap = (at.get(order.at(-1))[axis + 2] - lo - order.reduce((s, c) => s + len(c), 0)) / (order.length - 1), want = new Map(); let x = lo;
    for (const c of order) { want.set(c, x); x += len(c) + gap; }
    player.pause(); edit(() => { for (const c of l) { const d = want.get(c) - bounds(c)[axis]; shift(c, axis ? 0 : d, axis ? d : 0); } });
  }

  // ---- 親子付け
  const NO = '親にできないものです（自分の子や、別のグループの中のものは親にできません）';
  function setBoss(ids, id) {
    let n = 0; edit(() => { const b = id && p().clips.find((c) => c.id === id); for (const c of p().clips.filter((k) => ids.includes(k.id))) if (!b) { if (c.rig) { detach(p(), c, now()); n++; } } else if (attach(p(), c, b, now(), M.newId())) n++; });
    if (!id) say(n ? '親から外しました。見えている場所と向きはそのままです' : '親に付いているものを選んでください'); else say(n ? `「${M.nameOf(p(), p().clips.find((c) => c.id === id))}」に付けました。動かしたり回したりすると、一緒に動きます` : NO, !n);
    return n;
  }
  const able = () => selected().filter((c) => !M.isOver(c) && M.kindOf(p(), c) !== 'audio');
  const acts = {
    rigPick: () => {
      const l = able(); if (!l.length) return say('親に付けるもの（頭や腕など）を選んでから押してください', true);
      player.pause(); const ids = l.map((c) => c.id); handles.startPick(ids, (c) => { if (c) setBoss(ids, c.id); else say('親を選ぶのをやめました'); }); say('プレビューで、親にするもの（体など）を押してください（Esc でやめる）');
    },
    rigOff: () => setBoss(able().map((c) => c.id), ''),
    alignL: () => align(0, 0), alignC: () => align(0, 0.5), alignR: () => align(0, 1), alignT: () => align(1, 0), alignM: () => align(1, 0.5), alignB: () => align(1, 1), spreadH: () => spread(0), spreadV: () => spread(1),
  };

  // ---- 設定欄の行
  function alignRow() {
    const r = el('div', 'prop other aligns'), box = el('span', 'opt'), s = el('select'); s.setAttribute('aria-label', 'そろえる相手'); s.dataset.opt = 'alignTo'; s.append(new Option('画面に', 'screen'), new Option('選んだものどうし', 'each')); s.value = app.alignTo;
    s.onchange = () => { app.alignTo = s.value; localStorage.setItem('alignTo', s.value); s.blur(); };
    for (const [id, name, d] of ALIGNS) { const b = el('button'); b.type = 'button'; b.title = name; b.setAttribute('aria-label', name); b.dataset.run = id; b.innerHTML = `<svg viewBox="0 0 16 16" class="ln"><path d="${d}"/></svg>`; b.onclick = () => { b.blur(); app.run(id); }; box.append(b); }
    r.append(s, box); return { el: r, draw: () => {} };
  }
  function rigRow() {
    const r = el('div', 'prop other rig'), box = el('span', 'opt'), s = el('select'), b = el('button', '', '選ぶ'); s.dataset.opt = 'rig'; s.setAttribute('aria-label', '親'); b.type = 'button'; b.title = 'プレビューで親を選ぶ (J)'; b.dataset.run = 'rigPick'; b.onclick = () => { b.blur(); app.run('rigPick'); };
    s.onchange = () => { const v = s.value; s.blur(); setBoss(able().map((c) => c.id), v); };
    box.append(s, b); r.append(el('span', '', '親'), box);
    const draw = (c) => {
      const boss = bossOf(p(), c, now()), sel = able(), l = p().clips.filter((k) => k === boss || (k.start < M.endOf(c) && M.endOf(k) > c.start && !['audio', 'missing'].includes(M.kindOf(p(), k)) && !sel.includes(k) && canBoss(p(), c, k))).sort((a, z) => z.layer - a.layer || a.start - z.start);
      const sig = JSON.stringify(l.map((k) => [k.id, k.layer, M.nameOf(p(), k)])); if (s.dataset.sig !== sig) { s.dataset.sig = sig; s.replaceChildren(new Option('なし', ''), ...l.map((k) => new Option(`${M.nameOf(p(), k)}（${M.layerName(p(), k.layer)}）`, k.id))); }
      if (document.activeElement !== s) s.value = boss?.id || '';
    };
    return { el: r, draw };
  }
  Object.assign(props, { alignRow, rigRow });
  return { acts, bounds };
}
