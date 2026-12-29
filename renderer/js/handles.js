// プレビュー上でつかんで、移動・拡大・回転する
import * as M from './model.js';
import * as A from './anim.js';
import { sideId, sideMax } from './resize.js';
import { boxOf, cornersOf, lookThrough, sizeOf, pivotOf, centerOf, spinOf } from './compositor.js';
import { hasAnchor, setAnchor } from './anchor.js';
import { apply, undo } from './gl.js';
import { nudge } from './clipanim.js';
import { curveOf } from './sway.js';
import { rigMat } from './rig.js';
import { isEndless } from './endless.js';

export class Handles {
  constructor(app) {
    this.app = app; this.cv = document.getElementById('over'); this.g = this.cv.getContext('2d');
    this.cv.onpointerdown = (e) => { this.lastPt = this.at(e); if (this.cel?.on) return this.cel.down(e, this.lastPt); this.down(e); }; // cel: コマ描き（celedit.js）
    this.cv.onpointerleave = () => { if (this.cel?.on && !this.cel.stroke) { this.cel.mouse = null; this.draw(); } };
    this.cv.onpointermove = (e) => (this.cel?.on ? this.cel.move(e, this.at(e)) : this.move(e));
    this.cv.onpointerup = () => { if (this.cel?.on) return this.cel.up(); if (this.dip) return; if (this.aim?.a) return this.endAim(true); if (this.ink?.pts) return this.endInk(true); if (this.hair?.pts) return this.endHair(true); const d = this.drag; this.drag = null; this.guide = null; if (d?.moved) app.commit(); else if (d?.z === 'cam') { const c = this.top(d.pt); if (c) app.select([c.id]); } this.draw(); };
    this.cv.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    this.cv.onpointercancel = () => this.cancel();
    this.cv.ondblclick = () => { if (this.cel?.on) return; const c = this.sel(); if (c?.type === 'draw') return app.run('drawCels'); if (this.pen) return this.endPen(); if (c?.type === 'group') { const k = this.top(this.lastPt, c); if (k) app.select([k.id]); return; } if (c && ['text', 'voice'].includes(c.type)) document.querySelector('textarea[data-opt=text]')?.select(); };
  }
  // スポイト。done に色（#rrggbb）を渡す。やめたら null
  startDrop(done) { this.dip = { done }; this.cv.style.cursor = 'crosshair'; this.draw(); }
  endDrop(hex) { const d = this.dip; if (!d) return; this.dip = null; this.cv.style.cursor = ''; d.done(hex); this.draw(); }
  colorAt([x, y]) { // プレビューの絵をまわり 3 × 3 px の平均で読む。本体から直接読むと描画が遅くなるので、写してから
    const s = document.getElementById('screen'), k = s.width / this.app.project.width, n = this.eye ||= new OffscreenCanvas(3, 3).getContext('2d', { willReadFrequently: true }); if (x < 0 || y < 0 || x * k >= s.width || y * k >= s.height) return null;
    n.clearRect(0, 0, 3, 3); n.drawImage(s, Math.min(s.width - 3, Math.max(0, Math.floor(x * k) - 1)), Math.min(s.height - 3, Math.max(0, Math.floor(y * k) - 1)), 3, 3, 0, 0, 3, 3); const d = n.getImageData(0, 0, 3, 3).data;
    return `#${[0, 1, 2].map((i) => { let v = 0; for (let j = i; j < 36; j += 4) v += d[j]; return Math.round(v / 9).toString(16).padStart(2, '0'); }).join('')}`;
  }
  // 追いかけるものを囲む。done に [左, 上, 右, 下] を渡す。やめたら null
  startAim(done) { this.aim = { done, a: null }; this.cv.style.cursor = 'crosshair'; this.draw(); }
  endAim(ok) { const m = this.aim; if (!m) return; this.aim = null; this.cv.style.cursor = ''; const b = m.a && [Math.min(m.a[0], m.b[0]), Math.min(m.a[1], m.b[1]), Math.max(m.a[0], m.b[0]), Math.max(m.a[1], m.b[1])]; m.done(ok && b && (b[2] - b[0]) * this.scale() > 6 && (b[3] - b[1]) * this.scale() > 6 ? b : null); this.draw(); }
  // 動かしているものを、画面の中央・端と、ほかのものの中央・端に合わせる。[x, y のずれ, 出す線]
  stick(c, b, dx, dy, others) {
    const { project: p } = this.app, k = this.scale(), hx = (Math.abs(Math.cos(b.rot)) * b.w + Math.abs(Math.sin(b.rot)) * b.h) / 2, hy = (Math.abs(Math.sin(b.rot)) * b.w + Math.abs(Math.cos(b.rot)) * b.h) / 2, out = [dx, dy], lines = [null, null];
    for (const [i, at, half, all] of [[0, b.x + dx, hx, p.width], [1, b.y + dy, hy, p.height]]) {
      let gap = 8 / k; const go = (line, off, near) => { const d = line - (at + off); if (Math.abs(d) < Math.min(gap, near / k)) { gap = Math.abs(d) - 1e-6; out[i] = [dx, dy][i] + d; lines[i] = line; } };
      if (!c.parent) go(all / 2, 0, 8);
      if (this.app.snap === false) continue;
      if (!c.parent) { go(0, -half, 6); go(all, half, 6); for (const h of [0, -half, half]) for (const l of this.guides?.near(i, at + h) || []) go(l, h, 6); } // ガイド線と方眼
      for (const o of others) { const m = [o.x, o.y][i], h = [o.hx, o.hy][i]; go(m, 0, 5); for (const e of [m - h, m + h]) { go(e, -half, 5); go(e, half, 5); } }
    }
    return [...out, lines];
  }
  // 親にするものを、プレビューで選ぶ。not は選べないもの（付ける側）。done に clip を渡す。やめたら null
  startPick(not, done) { this.pick = { not, done, c: null }; this.cv.style.cursor = 'crosshair'; this.draw(); }
  endPick(c) { const k = this.pick; if (!k) return; this.pick = null; this.cv.style.cursor = ''; k.done(c); this.draw(); }
  // 線・手描きの線を、ドラッグで引く
  startInk(id) { this.ink = { id, pts: null }; this.cv.style.cursor = 'crosshair'; }
  endInk(ok) {
    const k = this.ink; if (!k) return; this.ink = null; this.cv.style.cursor = '';
    const { app } = this, c = app.project.clips.find((q) => q.id === k.id), pts = k.pts || [];
    const box = [0, 1].flatMap((i) => { const v = pts.map((q) => q[i]); return [Math.min(...v), Math.max(...v)]; });
    if (!ok || !c || pts.length < 2 || Math.hypot(box[1] - box[0], box[3] - box[2]) < 5) { app.rollback(); app.say('線を引くのをやめました'); return; }
    this.shape(c, pts); app.commit(); app.say('線を引きました。左の「動き」にある「線が描かれる」で、伸びていくようにできます');
  }
  shape(c, pts) {
    const { project: p } = this.app, a = pts[0], z = pts.at(-1), keys = { ...c.keys }; for (const id of ['x', 'y', 'scale', 'rsX', 'rsY', 'rotation', 'w', 'h']) delete keys[id]; c.rsX = c.rsY = 100; for (const id of ['anX', 'anY']) { delete keys[id]; delete c[id]; } c.keys = keys; c.scale = 100; c.flipH = c.flipV = false;
    const put = (x, y) => { c.x = Math.round((x - p.width / 2 - (c.px || 0)) * 10) / 10; c.y = Math.round((y - p.height / 2 - (c.py || 0)) * 10) / 10; };
    if (c.shape === 'stroke') { c.w = Math.max(1, Math.round(Math.hypot(z[0] - a[0], z[1] - a[1]))); c.h = 1; c.rotation = Math.round((Math.atan2(z[1] - a[1], z[0] - a[0]) * 1800) / Math.PI) / 10; put((a[0] + z[0]) / 2, (a[1] + z[1]) / 2); return; }
    const X = pts.map((q) => q[0]), Y = pts.map((q) => q[1]), x0 = Math.min(...X), y0 = Math.min(...Y), w = Math.max(1, Math.max(...X) - x0), h = Math.max(1, Math.max(...Y) - y0);
    c.w = Math.round(w); c.h = Math.round(h); c.rotation = 0; put(x0 + w / 2, y0 + h / 2); c.path = pts.map(([x, y]) => [Math.round(((x - x0) / w) * 1e4) / 1e4, Math.round(((y - y0) / h) * 1e4) / 1e4]);
  }
  cancel() { if (this.cel?.cancel()) return; const d = this.drag; this.drag = null; this.guide = null; if (d?.moved) this.app.rollback(); }
  // 髪揺れの線を、根元から毛先へ引く。done に点（絵の幅と高さを 1 としたもの）を渡す
  startHair(id, done) { this.hair = { id, done, pts: null }; this.cv.style.cursor = 'crosshair'; }
  endHair(ok) {
    const h = this.hair; if (!h) return; this.hair = null; this.cv.style.cursor = '';
    const c = this.app.project.clips.find((k) => k.id === h.id), l = h.pts || []; let n = 0; for (let i = 1; i < l.length; i++) n += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]);
    if (!ok || !c || n * this.scale() < 12) { this.app.say('線を引くのをやめました'); this.draw(); return; }
    const f = this.sheet(c), r = curveOf(l.map(f.from), 1, 1, 4); h.done(c, [...r].map((q) => q.map((v) => Math.round(v * 1e4) / 1e4)));
  }
  // 絵の中の場所（幅と高さを 1 としたもの）↔ 画面
  sheet(c) {
    const b = this.box(c), m = this.outer(c), fx = c.flipH ? -1 : 1, fy = c.flipV ? -1 : 1, cs = Math.cos(b.rot), sn = Math.sin(b.rot);
    return { b, k: Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)), to: ([u, v]) => { const x = (u - 0.5) * b.w * fx, y = (v - 0.5) * b.h * fy, q = m.transformPoint({ x: b.x + x * cs - y * sn, y: b.y + x * sn + y * cs }); return [q.x, q.y]; }, from: (pt) => { const [x, y] = this.local(b, this.into(m, pt)); return [x / (b.w * fx || 1) + 0.5, y / (b.h * fy || 1) + 0.5]; } };
  }
  onHair(c, pt) {
    if (this.app.playing || !c.sway?.length) return null; const f = this.sheet(c), k = this.scale(); let best = 9, hit = null;
    c.sway.forEach((o, i) => o.pts.forEach((q, j) => { const [x, y] = f.to(q), d = Math.hypot(x - pt[0], y - pt[1]) * k; if (d < best) { best = d; hit = { i, j }; } })); return hit;
  }
  // アンカーポイントを動かす操作。入れている間は、プレビューのドラッグがアンカーの移動になる
  aimAnchor(on) { this.spot = on; this.cv.style.cursor = on ? 'crosshair' : ''; this.draw(); }
  // 画面の場所 → アンカーの値（%）。つかんだときの絵の置き方で決める
  anchorFrom(c) {
    const { project: p, frame: f } = this.app, t = f - c.start, s = sizeOf(p, c, t), sheet = this.sheet(c), n = nudge(p, c, t), m = spinOf(p, c, t, s.w, s.h, (A.valueAt(c, 'scale', t) / 100) * n.scale, n), back = m && undo(m), k = this.scale() * sheet.k;
    return (pt, free) => {
      let [x, y] = sheet.from(pt).map((v, i) => (v - 0.5) * (i ? s.h : s.w)); if (back) [x, y] = apply(back, x, y);
      const near = (v, len, px) => { const a = (v / Math.max(1, len)) * 100, q = [-50, 0, 50].find((e) => (Math.abs(a - e) / 100) * px * k < 9); return free || q === undefined ? a : q; }; // 端と真ん中に吸い付く
      return { anX: near(x, s.w, Math.abs(sheet.b.w)), anY: near(y, s.h, Math.abs(sheet.b.h)) };
    };
  }
  scale() { return document.getElementById('screen').clientWidth / this.app.project.width; }
  // マウスの位置をプロジェクトの px に
  at(e) { const r = document.getElementById('screen').getBoundingClientRect(), k = this.scale(); return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; }
  usable(c) { const { project: p, frame: f } = this.app; return !['audio', 'missing', 'camera', 'adjust'].includes(M.kindOf(p, c)) && !(c.type === 'voice' && c.sub === false) && c.start <= f && M.endOf(c) > f && !p.hidden.includes(c.layer); }
  sel() { const l = this.app.project.clips.filter((c) => this.app.selection.includes(c.id) && this.usable(c)); return l.length === 1 ? l[0] : null; }
  box(c) { return boxOf(this.app.project, c, this.app.frame - c.start); }
  local(b, [x, y]) { const dx = x - b.x, dy = y - b.y, c = Math.cos(-b.rot), s = Math.sin(-b.rot); return [dx * c - dy * s, dx * s + dy * c]; }
  // いま効いている外側のグループ
  parent(c) { return c.parent && this.app.project.clips.find((g) => g.type === 'group' && g.gid === c.parent && this.usable(g)); }
  root(c) { for (let g; (g = this.parent(c));) c = g; return c; }
  // グループの動きを合わせた変形（クリップの置き場所 → 画面）
  outer(c) {
    const { project: p, frame: f } = this.app;
    const ride = (k) => { const r = k.rig && rigMat(p, k, f); return new DOMMatrix(r || [1, 0, 0, 1, 0, 0]); }; // 親子付けのぶん
    let m = ride(c);
    for (let g = this.parent(c); g; g = this.parent(g)) {
      const v = (id) => A.valueAt(g, id, f - g.start), n = nudge(p, g, f - g.start), b = this.box(g), x = p.width / 2 + g.px, y = p.height / 2 + g.py, k = Math.max(0.001, (v('scale') / 100) * n.scale);
      m = new DOMMatrix().translate(b.x, b.y).rotate(v('rotation') + n.rot).scale(k * (n.sx || 1e-3) * (g.flipH ? -1 : 1), k * (n.sy || 1e-3) * (g.flipV ? -1 : 1)).translate(-x, -y).multiply(m);
      if (g.rig) m = ride(g).multiply(m);
    }
    const cam = A.cameraAt(p, f), r = this.root(c), k = cam && A.valueAt(r, 'cam', f - r.start) / 100;
    if (!k) return m;
    const view = new DOMMatrix(); // DOMMatrix の変形は、名前に Self が付くと自分自身を書き換える
    lookThrough({ translate: (x, y) => view.translateSelf(x, y), scale: (x, y) => view.scaleSelf(x, y), rotate: (a) => view.rotateSelf(a) }, p, A.camFor(cam, k), 1, 1);
    return view.multiply(m);
  }
  // 選んでいるカメラ（いま効いているものだけ）
  cam() { const { project: p, selection: s, frame: f } = this.app, c = A.cameraClip(p, f); return c && s.length === 1 && s[0] === c.id ? c : null; }
  wheel(e) {
    const c = this.cam(), { app } = this;
    if (!c) return;
    e.preventDefault(); app.pause(); app.begin();
    const t = app.frame - c.start;
    A.setValue(c, 'scale', t, Math.round(Math.min(1000, Math.max(5, A.valueAt(c, 'scale', t) * 1.1 ** -Math.sign(e.deltaY))) * 10) / 10);
    app.live(); clearTimeout(this.wheeling); this.wheeling = setTimeout(() => app.commit(), 300);
  }
  into(m, [x, y]) { const q = m.inverse().transformPoint({ x, y }); return [q.x, q.y]; }
  // 自由な形のマスク: 点（0〜1）↔ クリップの置き場所
  maskMap(c) {
    const b = this.box(c), t = this.app.frame - c.start, v = (id) => A.valueAt(c, id, t);
    const m = new DOMMatrix().translate(b.x, b.y).rotate((b.rot * 180) / Math.PI).scale(c.flipH ? -1 : 1, c.flipV ? -1 : 1).translate((v('maskX') / 100) * b.w, (v('maskY') / 100) * b.h).rotate(v('maskR'));
    const w = Math.max(1, (v('maskW') / 100) * b.w), h = Math.max(1, (v('maskH') / 100) * b.h);
    return { to: ([x, y]) => { const q = m.transformPoint({ x: (x - 0.5) * w, y: (y - 0.5) * h }); return [q.x, q.y]; }, from: (pt) => { const [x, y] = this.into(m, pt); return [x / w + 0.5, y / h + 0.5]; } };
  }
  startPen() {
    const c = this.sel(), { app } = this;
    if (!c) return app.say('マスクを付けるクリップを 1 つ選んで、映っているところへ再生位置を合わせてください', true);
    app.pause(); app.begin();
    c.mask = 'path'; c.maskPath = [];
    const keys = { ...c.keys };
    for (const [id, v] of Object.entries({ maskX: 0, maskY: 0, maskW: 100, maskH: 100, maskR: 0 })) { delete keys[id]; c[id] = v; }
    c.keys = keys;
    this.pen = c.id; app.live(); app.say('プレビューをクリックして点を打ち、最初の点か Enter で閉じます（Esc でやめる）');
  }
  endPen(ok = true) {
    const c = this.app.project.clips.find((k) => k.id === this.pen);
    if (!this.pen) return;
    this.pen = null;
    if (ok && c?.maskPath.length > 2) { this.app.commit(); this.app.say('マスクの形を決めました。点はドラッグで直せます'); } else { this.app.rollback(); this.app.say('マスクの形をやめました'); }
  }
  // 動く道すじの点と、曲げるための取っ手（クリップの置き場所での位置）
  path(c) {
    const { project: p, frame: f } = this.app, ts = A.pathTimes(c);
    if (ts.length < 2 || ts.length > 60) return [];
    const at = (t, d = [0, 0]) => { const [x, y] = pivotOf(p, c, t, true); return [x + d[0], y + d[1]]; }, list = [];
    for (const t of ts) for (const side of ['o', 'i']) { const d = A.bendOf(c, t, side); if (d[0] || d[1]) list.push({ t, side, at: at(t, d), from: at(t) }); }
    // いまの場所に重なる点は、クリップをつかむじゃまになるので出さない
    const now = at(f - c.start), k = this.scale();
    for (const t of ts) { const q = at(t); if (t !== f - c.start && Math.hypot(q[0] - now[0], q[1] - now[1]) * k > 14) list.push({ t, at: q }); }
    return list;
  }
  onPath(c, pt) {
    if (this.app.playing) return null;
    const m = this.outer(c), k = this.scale() * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)), z = this.into(m, pt);
    return this.path(c).find((q) => Math.hypot(q.at[0] - z[0], q.at[1] - z[1]) * k < 8) || null;
  }
  // 辺の真ん中のつまみ（右・下・左・上）。立体や変形、端のない背景、小さすぎるものには出さない
  sides(c) {
    if (this.bend || this.spot || isEndless(this.app.project, c) || cornersOf(this.app.project, c, this.app.frame - c.start).bent) return [];
    const m = this.outer(c), b = this.box(c), k = this.scale() * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)), cs = Math.cos(b.rot), sn = Math.sin(b.rot), w = Math.abs(b.w), h = Math.abs(b.h);
    return [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([i, j], n) => ({ n, axis: i ? 0 : 1, u: i ? [cs, sn] : [-sn, cs], at: [b.x + (i * w * cs - j * h * sn) / 2, b.y + (i * w * sn + j * h * cs) / 2], ok: (i ? h : w) * k > 44 })).filter((s) => s.ok);
  }
  side(c, pt) { const m = this.outer(c), z = this.into(m, pt), k = this.scale() * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)); return this.sides(c).find((s) => Math.hypot(s.at[0] - z[0], s.at[1] - z[1]) * k < 9) || null; }
  zone(c, pt) {
    const m = this.outer(c), b = this.box(c), k = this.scale() * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)), [x, y] = this.local(b, this.into(m, pt)), r = 11 / k;
    if (c.mask === 'path') { const { to } = this.maskMap(c), i = (c.maskPath || []).findIndex((q) => { const a = to(q), z = this.into(m, pt); return Math.hypot(a[0] - z[0], a[1] - z[1]) < r; }); if (i >= 0) return i; }
    if (Math.hypot(x, y + b.h / 2 + 26 / k) < r) return 'rot';
    const q = cornersOf(this.app.project, c, this.app.frame - c.start), z = this.into(m, pt);
    this.corner = q.findIndex((a) => Math.hypot(a[0] - z[0], a[1] - z[1]) < r * 1.2);
    if (this.corner >= 0) return 'size';
    if (!c.mask && isEndless(this.app.project, c)) return 'move'; // 端が無いので、どこでもつかめる
    if (q.bent) { let on = false; q.forEach((a, i) => { const e = q[(i + 1) % 4]; if (a[1] > z[1] !== e[1] > z[1] && z[0] < ((e[0] - a[0]) * (z[1] - a[1])) / (e[1] - a[1]) + a[0]) on = !on; }); return on ? 'move' : null; }
    return Math.abs(x) <= Math.max(b.w / 2, r * 0.7) && Math.abs(y) <= Math.max(b.h / 2, r * 0.7) ? 'move' : null; // 細い線もつかめるように
  }
  // その場所のいちばん手前。グループの中身ならグループを返す
  top(pt, inside) {
    const l = this.app.project.clips.filter((k) => k.type !== 'group' && this.usable(k) && !M.isLocked(this.app.project, k) && !this.pick?.not.includes(k.id) && this.zone(k, pt) === 'move' && (!inside || this.within(k, inside)));
    const order = (c) => { const o = [c.layer]; for (let g = this.parent(c); g; g = this.parent(g)) o.unshift(g.layer); return o; };
    const c = l.map((k) => [order(k), k]).sort(([a], [b]) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return (b[i] ?? -1) - (a[i] ?? -1); return 0; })[0]?.[1];
    if (!c) return undefined;
    if (!inside) { const now = this.sel(); return now && this.within(c, now.parent && this.parent(now)) ? this.childOf(c, this.parent(now)) : this.root(c); }
    return this.childOf(c, inside);
  }
  within(c, g) { for (let k = this.parent(c); g && k; k = this.parent(k)) if (k === g) return true; return false; }
  childOf(c, g) { while (this.parent(c) && this.parent(c) !== g) c = this.parent(c); return c; }
  down(e) {
    if (e.button) return;
    const { app } = this; let pt = this.at(e);
    if (this.dip) { const c = this.colorAt(pt); if (c) this.endDrop(c); return; }
    if (this.aim) { this.aim.a = this.aim.b = pt; this.cv.setPointerCapture(e.pointerId); return; }
    if (app.tracking) return;
    if (this.pick) { const c = this.top(pt); if (c) this.endPick(c); return; }
    const rule = this.guides?.hit(pt); if (rule && !this.ink && !this.hair && !this.pen) { this.drag = { z: 'guide', m: new DOMMatrix(), pt, line: this.guides.grab(rule) }; this.cv.setPointerCapture(e.pointerId); return; }
    if (this.ink) { const c = app.project.clips.find((k) => k.id === this.ink.id); this.ink.m = this.outer(c); this.ink.pts = [this.into(this.ink.m, pt)]; this.cv.setPointerCapture(e.pointerId); return; }
    if (this.hair) { this.hair.pts = [pt]; this.cv.setPointerCapture(e.pointerId); return; }
    if (this.pen) {
      const p = app.project.clips.find((k) => k.id === this.pen), i = this.zone(p, pt);
      if (i === 0 && p.maskPath.length > 2) return this.endPen();
      p.maskPath = [...p.maskPath, this.maskMap(p).from(this.into(this.outer(p), pt))];
      return app.live();
    }
    const eye = this.cam();
    if (eye) { // カメラを選んでいるときは、景色を引っぱって向きを変える。動かさずに離したら、そこのクリップを選ぶ
      app.pause();
      const t = app.frame - eye.start, v = (id) => A.valueAt(eye, id, t);
      this.drag = { id: eye.id, z: 'cam', m: new DOMMatrix(), pt, t, x: v('x'), y: v('y'), k: v('scale') / 100, r: (v('rotation') * Math.PI) / 180 };
      this.cv.setPointerCapture(e.pointerId); return;
    }
    let c = this.sel();
    if (this.spot && c) { // 印の近くをつかんだらそのまま、離れたところを押したらそこへ移す
      app.pause(); const m = this.outer(c), t = app.frame - c.start, [mx, my] = pivotOf(app.project, c, t), q = m.transformPoint({ x: mx, y: my }), near = Math.hypot(q.x - pt[0], q.y - pt[1]) * this.scale() < 14;
      this.drag = { id: c.id, z: 'anchor', m, pt: this.into(m, pt), t, off: near ? [q.x - pt[0], q.y - pt[1]] : [0, 0], from: this.anchorFrom(c) }; this.cv.setPointerCapture(e.pointerId);
      if (!near) { app.begin(); this.drag.moved = true; this.move(e); } return;
    }
    const dot = c && this.onPath(c, pt);
    if (dot) { // 道すじの点か取っ手をつかんだ
      app.pause();
      const m = this.outer(c);
      this.drag = { id: c.id, z: 'path', m, pt: this.into(m, pt), dot, x: A.valueAt(c, 'x', dot.t), y: A.valueAt(c, 'y', dot.t), bend: dot.side && A.bendOf(c, dot.t, dot.side) };
      this.cv.setPointerCapture(e.pointerId); return;
    }
    const strand = c && this.onHair(c, pt);
    if (strand) { app.pause(); app.swayAt = strand.i; this.drag = { id: c.id, z: 'hair', m: new DOMMatrix(), pt, ...strand }; this.cv.setPointerCapture(e.pointerId); app.refresh(); return; }
    let z = c && this.zone(c, pt); const edge = c && (z === 'move' || z === null) && this.side(c, pt); if (edge) z = 'side';
    if (z === null || z === 'move') { // 手前のものから選ぶ。選択中のものがその場所にあれば、そのまま使う
      const top = this.top(pt);
      if (!z) { c = top; z = c && 'move'; app.select(c ? [c.id] : []); }
    }
    if (!c) return;
    app.pause();
    const m = this.outer(c), b = this.box(c), t = app.frame - c.start;
    pt = this.into(m, pt); const o = pivotOf(app.project, c, t);
    if (z === 'size' && !e.ctrlKey && !this.bend && Math.hypot(pt[0] - o[0], pt[1] - o[1]) * this.scale() < 16) z = 'move'; // アンカーのある角では大きさを変えられないので、移動にする
    const far = edge ? (pt[0] - o[0]) * edge.u[0] + (pt[1] - o[1]) * edge.u[1] : 0; if (edge && Math.abs(far) * this.scale() < 16) z = 'move'; // アンカーのある辺も同じ
    if (z === 'size' && (e.ctrlKey || this.bend)) z = 'quad';
    this.drag = { id: c.id, z, edge, far, sv: edge && A.valueAt(c, sideId(c, edge.axis), t), corner: this.corner, qx: A.valueAt(c, `qx${Math.max(0, this.corner)}`, t), qy: A.valueAt(c, `qy${Math.max(0, this.corner)}`, t), m, pt, b, o, t, x: A.valueAt(c, 'x', t), y: A.valueAt(c, 'y', t), s: A.valueAt(c, 'scale', t), r: A.valueAt(c, 'rotation', t), a: Math.atan2(pt[1] - o[1], pt[0] - o[0]), d: Math.hypot(pt[0] - o[0], pt[1] - o[1]) };
    this.cv.setPointerCapture(e.pointerId);
  }
  move(e) {
    const { app, drag: d } = this; let pt = this.at(e);
    if (this.dip) { this.dip.pt = pt; this.dip.hex = this.colorAt(pt); this.draw(); return; }
    if (this.pick) { const c = this.top(pt) || null; if (c !== this.pick.c) { this.pick.c = c; this.draw(); } return; }
    if (this.aim) { if (this.aim.a) { this.aim.b = pt; this.draw(); } return; }
    if (this.ink) {
      const { ink } = this; if (!ink.pts) return;
      const c = app.project.clips.find((k) => k.id === ink.id); let q = this.into(ink.m, pt); const a = ink.pts[0], l = ink.pts.at(-1);
      if (c.shape === 'stroke') { if (e.shiftKey) { const n = Math.hypot(q[0] - a[0], q[1] - a[1]), s = (Math.round((Math.atan2(q[1] - a[1], q[0] - a[0]) * 12) / Math.PI) * Math.PI) / 12; q = [a[0] + n * Math.cos(s), a[1] + n * Math.sin(s)]; } ink.pts = [a, q]; }
      else if (Math.hypot(q[0] - l[0], q[1] - l[1]) > app.project.height / 150) ink.pts.push(q);
      if (ink.pts.length > 1) this.shape(c, ink.pts);
      return app.live();
    }
    if (this.hair) { const l = this.hair.pts; if (l && Math.hypot(pt[0] - l.at(-1)[0], pt[1] - l.at(-1)[1]) * this.scale() > 3) { l.push(pt); this.draw(); } return; }
    if (!d) { const h = this.guides?.hit(pt) || null; if (h?.n !== this.hot?.n || h?.i !== this.hot?.i) { this.hot = h; this.draw(); } if (h) { this.cv.style.cursor = h.i ? 'ns-resize' : 'ew-resize'; return; } }
    if (!d && this.cam()) { this.cv.style.cursor = 'grab'; return; }
    if (!d && this.spot && this.sel()) { this.cv.style.cursor = 'crosshair'; return; }
    if (!d) { const c = this.sel(), z = c && this.zone(c, pt), edge = c && !this.pen && !this.ink && (z === 'move' || z === null) && !this.onPath(c, pt) && !this.onHair(c, pt) && this.side(c, pt);
      if (edge) { const m = this.outer(c), [x, y] = edge.u, a = (Math.atan2(m.b * x + m.d * y, m.a * x + m.c * y) * 4) / Math.PI; this.cv.style.cursor = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][((Math.round(a) % 4) + 4) % 4]; return; }
      this.cv.style.cursor = this.pen || this.ink ? 'crosshair' : c && (this.onPath(c, pt) || this.onHair(c, pt)) ? 'pointer' : typeof z === 'number' ? 'pointer' : { rot: 'grab', size: 'nwse-resize', move: 'move' }[z] || 'default'; return; }
    const raw = pt; pt = this.into(d.m, pt);
    if (!d.moved && Math.hypot(pt[0] - d.pt[0], pt[1] - d.pt[1]) * this.scale() < 3) return;
    if (!d.moved) { d.moved = true; app.begin(); }
    if (d.z === 'guide') { this.guides.drag(d.line, raw); app.live(); return; }
    const c = app.project.clips.find((k) => k.id === d.id), set = (id, v) => A.setValue(c, id, d.t, Math.round(v * 10) / 10);
    if (d.z === 'cam') {
      const dx = (pt[0] - d.pt[0]) / d.k, dy = (pt[1] - d.pt[1]) / d.k, cs = Math.cos(d.r), sn = Math.sin(d.r);
      let x = d.x - (dx * cs - dy * sn), y = d.y - (dx * sn + dy * cs);
      if (e.shiftKey) { if (Math.abs(x - d.x) > Math.abs(y - d.y)) y = d.y; else x = d.x; }
      set('x', x); set('y', y);
    } else if (d.z === 'anchor') { setAnchor(c, d.t, d.from([raw[0] + d.off[0], raw[1] + d.off[1]], e.altKey), (k, t) => centerOf(app.project, k, t));
    } else if (d.z === 'hair') { const q = this.sheet(c).from(pt).map((v) => Math.round(v * 1e4) / 1e4); c.sway = c.sway.map((o, i) => (i === d.i ? { ...o, pts: o.pts.map((a, j) => (j === d.j ? q : a)) } : o));
    } else if (d.z === 'path') {
      const { t, side } = d.dot, r = (v) => Math.round(v * 10) / 10, dx = pt[0] - d.pt[0], dy = pt[1] - d.pt[1];
      if (side) {
        const v = [r(d.bend[0] + dx), r(d.bend[1] + dy)], other = side === 'o' ? 'i' : 'o';
        A.setBend(c, t, side, v);
        // 反対側の取っ手も、まっすぐつながるように向きをそろえる（Alt を押すと片側だけ）
        const o = A.bendOf(c, t, other), n = Math.hypot(...o), l = Math.hypot(...v);
        if (!e.altKey && n && l) A.setBend(c, t, other, v.map((q) => r((-q / l) * n)));
      } else for (const [id, v] of [['x', d.x + dx], ['y', d.y + dy]]) if (c.keys[id]?.length) A.setKey(c, id, t, r(v)); else c[id] = r(v);
    } else if (typeof d.z === 'number') { const q = [...c.maskPath]; q[d.z] = this.maskMap(c).from(pt); c.maskPath = q; } else if (d.z === 'move') {
      let x = d.x + pt[0] - d.pt[0], y = d.y + pt[1] - d.pt[1];
      if (e.shiftKey) { if (Math.abs(x - d.x) > Math.abs(y - d.y)) y = d.y; else x = d.x; }
      this.guide = null;
      if (!e.altKey && !c.rig) { // 親に付いているものは、座標の向きが違うので吸い付けない
        d.near ||= app.project.clips.filter((k) => k !== c && k.parent === c.parent && !k.rig && this.usable(k)).map((k) => { const b = this.box(k), s = Math.abs(Math.sin(b.rot)), q = Math.abs(Math.cos(b.rot)); return { x: b.x, y: b.y, hx: (q * b.w + s * b.h) / 2, hy: (s * b.w + q * b.h) / 2 }; });
        const [sx, sy, lines] = this.stick(c, d.b, x - d.x, y - d.y, d.near); if (lines[0] !== null) x = d.x + sx; if (lines[1] !== null) y = d.y + sy; this.guide = lines;
      }
      d.isNew ??= A.curved(c) && !A.pathTimes(c).includes(d.t);
      set('x', x); set('y', y);
      if (d.isNew) A.smoothNew(c, d.t);
    } else if (d.z === 'quad') { // 四隅の 1 つだけを動かす
      const dx = pt[0] - d.pt[0], dy = pt[1] - d.pt[1], cs = Math.cos(-d.b.rot), sn = Math.sin(-d.b.rot);
      set(`qx${d.corner}`, d.qx + (((dx * cs - dy * sn) * (c.flipH ? -1 : 1)) / Math.max(1, d.b.w)) * 100); set(`qy${d.corner}`, d.qy + (((dx * sn + dy * cs) * (c.flipV ? -1 : 1)) / Math.max(1, d.b.h)) * 100);
    } else if (d.z === 'side') { const id = sideId(c, d.edge.axis), q = ((pt[0] - d.o[0]) * d.edge.u[0] + (pt[1] - d.o[1]) * d.edge.u[1]) / d.far; set(id, Math.min(sideMax(id), Math.max(1, d.sv * q))); // 横か縦だけを変える
    } else if (d.z === 'size') set('scale', Math.max(1, (d.s * Math.hypot(pt[0] - d.o[0], pt[1] - d.o[1])) / Math.max(1, d.d)));
    else {
      let a = ((Math.atan2(pt[1] - d.o[1], pt[0] - d.o[0]) - d.a) * 180) / Math.PI;
      a = d.r + ((((a + 180) % 360) + 360) % 360) - 180;
      if (e.shiftKey) a = Math.round(a / 15) * 15; else if (Math.abs(a - Math.round(a / 90) * 90) < 3) a = Math.round(a / 90) * 90;
      set('rotation', a);
    }
    app.live();
  }
  draw() {
    const { cv, g, app } = this, r = devicePixelRatio, w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    this.guides?.draw(g, this.drag?.z === 'guide' ? null : this.hot);
    if (this.pick) { // 親にするものを選んでいる
      const s = document.getElementById('screen'), k = this.scale(), { c } = this.pick; if (!c || !app.project.clips.includes(c)) return; const m = this.outer(c);
      g.beginPath(); cornersOf(app.project, c, app.frame - c.start).forEach(([x, y], i) => { const q = m.transformPoint({ x, y }); g[i ? 'lineTo' : 'moveTo'](s.offsetLeft + q.x * k, s.offsetTop + q.y * k); }); g.closePath(); g.fillStyle = '#5fe0b530'; g.fill(); g.strokeStyle = '#5fe0b5'; g.lineWidth = 2; g.stroke(); return;
    }
    if (this.dip || this.aim) {
      const s = document.getElementById('screen'), k = this.scale(), at = ([x, y]) => [s.offsetLeft + x * k, s.offsetTop + y * k], { dip, aim } = this;
      if (dip?.hex) { const [x, y] = at(dip.pt), a = x > w - 90 ? x - 78 : x + 16, b = y > h - 60 ? y - 50 : y + 16; g.fillStyle = '#1b1917'; g.fillRect(a - 2, b - 2, 66, 38); g.fillStyle = dip.hex; g.fillRect(a, b, 62, 20); g.fillStyle = '#ece6df'; g.font = '11px Consolas, monospace'; g.fillText(dip.hex, a + 6, b + 31); }
      if (aim?.a) { const [a, b] = at(aim.a), [c, d] = at(aim.b); g.strokeStyle = '#8fd3ff'; g.lineWidth = 2; g.fillStyle = '#8fd3ff22'; g.fillRect(a, b, c - a, d - b); g.strokeRect(a, b, c - a, d - b); }
      return;
    }
    if (this.cel?.on) { const s = document.getElementById('screen'); if (this.cel.clip()) this.cel.over(g, [s.offsetLeft, s.offsetTop], this.scale()); return; }
    if (!app.playing && this.cam()) { // カメラを選んでいる印
      const s = document.getElementById('screen'), W = s.clientWidth, H = s.clientHeight, x = s.offsetLeft, y = s.offsetTop, n = Math.min(W, H) * 0.08;
      g.strokeStyle = '#d97f92'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, W - 2, H - 2);
      g.beginPath(); g.moveTo(x + W / 2 - n, y + H / 2); g.lineTo(x + W / 2 + n, y + H / 2); g.moveTo(x + W / 2, y + H / 2 - n); g.lineTo(x + W / 2, y + H / 2 + n); g.stroke();
      return;
    }
    const c = app.playing ? null : this.sel();
    if (!c) return;
    const s = document.getElementById('screen'), k = this.scale(), b = this.box(c), m = this.outer(c);
    const S = ([x, y]) => { const q = m.transformPoint({ x, y }); return [ox + q.x * k, oy + q.y * k]; };
    const ox = s.offsetLeft, oy = s.offsetTop;
    if (this.guide) { const { width: pw, height: ph } = app.project, [gx, gy] = this.guide; g.strokeStyle = '#ff5a45'; g.lineWidth = 1; for (const [on, a, b] of [[gx, [gx, 0], [gx, ph]], [gy, [0, gy], [pw, gy]]]) if (on !== null) { g.beginPath(); g.moveTo(...S(a)); g.lineTo(...S(b)); g.stroke(); } }
    // X・Y のキーフレームがあれば、動く道すじを出す
    if (c.keys?.x || c.keys?.y) {
      const P = (t) => S(pivotOf(app.project, c, t, true));
      const ts = [...(c.keys.x || []), ...(c.keys.y || [])].map((q) => q.t), a = Math.min(...ts), z = Math.max(...ts), n = Math.min(300, z - a);
      g.strokeStyle = '#ffd9a8aa'; g.setLineDash([3, 3]); g.beginPath(); for (let i = 0; i <= n; i++) g.lineTo(...P(a + ((z - a) * i) / (n || 1))); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#ffd9a8'; for (const t of new Set(ts)) { g.beginPath(); g.arc(...P(t), 4, 0, 7); g.fill(); }
      for (const q of this.path(c)) if (q.side) { // 曲げる取っ手
        const a = S(q.from), b = S(q.at);
        g.strokeStyle = '#8fd3ff'; g.lineWidth = 1; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
        g.fillStyle = '#8fd3ff'; g.beginPath(); g.arc(...b, 5, 0, 7); g.fill();
      }
    }
    const cs = Math.cos(b.rot), sn = Math.sin(b.rot), at = (x, y) => S([b.x + x * cs - y * sn, b.y + x * sn + y * cs]);
    const q = cornersOf(app.project, c, app.frame - c.start).map(S), z = k * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)), up = at(0, -b.h / 2), knob = at(0, -b.h / 2 - 26 / z);
    const line = (pts, close) => { g.beginPath(); pts.forEach((n, i) => g[i ? 'lineTo' : 'moveTo'](...n)); if (close) g.closePath(); g.stroke(); };
    g.strokeStyle = c.type === 'group' ? '#e2d27a' : '#ffb765'; g.lineWidth = 1.5; line(q, true); line([up, knob]);
    g.fillStyle = this.bend ? '#8fd3ff' : '#fff1dc'; for (const [i, j] of q) { g.fillRect(i - 5, j - 5, 10, 10); g.strokeRect(i - 5, j - 5, 10, 10); }
    for (const e of this.sides(c)) { const [i, j] = S(e.at), [i2, j2] = S([e.at[0] + e.u[0], e.at[1] + e.u[1]]), a = Math.atan2(j2 - j, i2 - i); g.save(); g.translate(i, j); g.rotate(a); g.fillRect(-3, -8, 6, 16); g.strokeRect(-3, -8, 6, 16); g.restore(); }
    g.beginPath(); g.arc(...knob, 6, 0, 7); g.fill(); g.stroke();
    const show = (pts, on) => { // 揺らす線。大きい丸が根元
      g.strokeStyle = on ? '#c9a2ff' : '#c9a2ff88'; g.lineWidth = 2; line(pts); g.lineWidth = 1.5;
    };
    if (this.hair?.pts) show(this.hair.pts.map(([x, y]) => [ox + x * k, oy + y * k]), true);
    else if (c.sway?.length) {
      const f = this.sheet(c), P = (n) => { const [x, y] = f.to(n); return [ox + x * k, oy + y * k]; }, now = Math.min(app.swayAt || 0, c.sway.length - 1), z = sizeOf(app.project, c, app.frame - c.start);
      c.sway.forEach((o, i) => {
        const l = curveOf(o.pts, z.w, z.h).map(([x, y]) => P([x / z.w, y / z.h])), on = i === now;
        if (on) { g.save(); g.lineCap = g.lineJoin = 'round'; g.globalAlpha = 0.13; g.strokeStyle = '#c9a2ff'; g.lineWidth = Math.max(4, (o.w / 50) * f.b.h * f.k * k); line(l); g.restore(); } // 曲げる幅
        show(l, on); g.fillStyle = on ? '#c9a2ff' : '#c9a2ff88'; o.pts.forEach((n, j) => { g.beginPath(); g.arc(...P(n), j ? 4 : 7, 0, 7); g.fill(); });
      });
      g.strokeStyle = '#ffb765';
    }
    if (this.spot || hasAnchor(c)) { // アンカーポイントの印
      const [x, y] = S(pivotOf(app.project, c, app.frame - c.start)), n = this.spot ? 8 : 5;
      for (const [w, col] of [[4, '#1b1917'], [1.8, this.spot ? '#5fe0b5' : '#ffd9a8']]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(x, y, n, 0, 7); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + i * (n - 3), y + j * (n - 3)); g.lineTo(x + i * (n + 5), y + j * (n + 5)); } g.stroke(); }
      g.lineWidth = 1.5;
    }
    if (c.mask === 'path' && c.maskPath?.length) {
      const { to } = this.maskMap(c), l = c.maskPath.map((n) => S(to(n)));
      g.strokeStyle = '#5bd0ff'; line(l, !this.pen);
      g.fillStyle = '#5bd0ff'; for (const n of l) { g.beginPath(); g.arc(...n, 5, 0, 7); g.fill(); }
    }
  }
}
