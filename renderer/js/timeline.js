// タイムライン（1 枚の canvas に描く）
import { endOf, mediaOf, kindOf, nameOf, totalFrames, isFree, trimTo, timecode, withMembers } from './model.js';
import { beatOf, beatsIn, nearBeat } from './beat.js';
import { keyTimes, moveKeys, inLen, outLen, srcTime, lvOf } from './anim.js';
import { layerName } from './model.js';

const HEAD = 74, RULER = 30, ROW = 28, EDGE = 7, WAVE = 512;
const COLORS = { video: ['#8c5222', '#d68534'], audio: ['#3f663d', '#6ea66a'], image: ['#3f5e7e', '#6b93bd'], text: ['#7a3f56', '#c86f8f'], shape: ['#574573', '#9a7bc4'], group: ['#6a6136', '#c2b25c'], voice: ['#2f6663', '#5bb0a9'], particle: ['#6b5a2c', '#d9b54a'], wave: ['#34586b', '#62a9c9'], deco: ['#4f6239', '#a3c76f'], flip: ['#2f5a78', '#6fb4e0'], draw: ['#7a4a3a', '#e8956f'], adjust: ['#4d4a63', '#a9a3dc'], camera: ['#7a3f4c', '#d97f92'], missing: ['#5e2824', '#d2453c'] };

export class Timeline {
  // app: { project, selection, frame, peaks, select, seek, begin, commit, rollback, dropMedia, menu, toggleLayer }
  constructor(app) {
    this.app = app;
    this.box = document.getElementById('tl');
    this.cv = document.getElementById('tlc');
    this.space = document.getElementById('tlSpace');
    this.g = this.cv.getContext('2d');
    this.ppf = 1.2;
    new ResizeObserver(() => this.draw()).observe(this.box);
    this.box.addEventListener('scroll', () => this.draw());
    this.back = document.createElement('canvas'); this.old = true;
    this.box.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    this.cv.addEventListener('pointerdown', (e) => this.down(e));
    this.cv.addEventListener('pointermove', (e) => this.move(e));
    this.cv.addEventListener('pointerup', () => this.up());
    this.cv.addEventListener('pointercancel', () => this.cancel());
    this.cv.addEventListener('dblclick', (e) => { const h = this.hit(e); if (h.mark) app.extras.editMark(h.mark); });
    this.cv.addEventListener('contextmenu', (e) => {
      const h = this.hit(e);
      this.at = h;
      if (h.clip && !app.selection.includes(h.clip.id)) app.select([h.clip.id]);
      if (h.key === undefined) app.selKeys = []; else if (!this.has(h.clip.id, h.key)) app.selKeys = [{ id: h.clip.id, t: h.key }];
      app.menu(e.clientX, e.clientY, h);
    });
    this.box.addEventListener('dragover', (e) => {
      e.preventDefault();
      const h = this.hit(e);
      this.ghost = { frame: this.snap(Math.max(0, h.frame), []), layer: Math.max(0, h.layer) };
      this.draw();
    });
    this.box.addEventListener('dragleave', () => { this.ghost = null; this.draw(); });
    this.box.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation();
      const at = this.ghost; this.ghost = null;
      app.dropMedia(e.dataTransfer, at.frame, at.layer);
    });
  }

  has(id, t) { return this.app.selKeys.some((k) => k.id === id && k.t === t); }
  hit(e) {
    const r = this.cv.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const frame = Math.round((x - HEAD + this.box.scrollLeft) / this.ppf);
    const layer = Math.floor((y - RULER + this.box.scrollTop) / ROW);
    const h = { x, y, frame, layer, zone: y < RULER ? 'ruler' : x < HEAD ? 'head' : 'body' };
    if (h.zone === 'ruler' && x >= HEAD && y >= 13) h.mark = (this.app.project.marks || []).findLast((m) => { const d = x - (HEAD + m.f * this.ppf - this.box.scrollLeft); return d > -4 && d < 9; });
    if (h.zone !== 'body') return h;
    const fx = (x - HEAD + this.box.scrollLeft) / this.ppf;
    h.clip = this.app.project.clips.find((c) => c.layer === layer && c.start <= fx && endOf(c) > fx);
    if (h.clip && this.app.project.locked?.includes(layer)) { h.locked = h.clip; delete h.clip; return h; }
    if (h.clip) {
      // 選んでいるクリップのキーフレーム（下のほう）を先に見る
      if (this.app.selection.includes(h.clip.id) && (y - RULER + this.box.scrollTop) % ROW > ROW - 13) {
        const near = keyTimes(h.clip).map((t) => [Math.abs((h.clip.start + t - fx) * this.ppf), t]).sort((a, b) => a[0] - b[0])[0];
        if (near && near[0] < 7) { h.key = near[1]; return h; }
      }
      const w = h.clip.dur * this.ppf, edge = Math.min(EDGE, w / 4);
      if ((fx - h.clip.start) * this.ppf < edge) h.side = 'l';
      else if ((endOf(h.clip) - fx) * this.ppf < edge) h.side = 'r';
    }
    return h;
  }

  // 線を出す細かさ（何拍ごとか）。広げるほど細かくする
  beatStep() { const p = this.app.project, b = beatOf(p), px = (60 / b.bpm) * p.fps * this.ppf; return [0.25, 0.5, 1, b.per, b.per * 4, b.per * 16, b.per * 64].find((s) => s * px >= (s < 1 ? 26 : 12)) || b.per * 256; }
  // 切れ目・再生位置・先頭・拍に吸い付く
  snap(f, ignore, dur = 0) {
    if (this.app.snap === false) return f;
    const pts = [0, this.app.frame, ...(this.app.project.marks || []).map((m) => m.f), ...(this.app.project.range || [])];
    for (const c of this.app.project.clips) if (!ignore.includes(c.id)) pts.push(c.start, endOf(c));
    if (this.app.project.beat?.snap) for (const q of dur ? [f, f + dur] : [f]) pts.push(nearBeat(this.app.project, Math.max(0, q), this.beatStep()));
    let best = f, gap = 8 / this.ppf;
    for (const p of pts) for (const d of dur ? [0, dur] : [0]) if (Math.abs(p - d - f) < gap) { gap = Math.abs(p - d - f); best = p - d; }
    return best;
  }

  down(e) {
    this.box.focus({ preventScroll: true });
    if (e.button !== 0) return;
    const { app } = this, h = this.hit(e);
    if (e.shiftKey && h.zone === 'body' && h.key === undefined) { // Shift+ドラッグで、囲んだキーフレームを選ぶ
      this.cv.setPointerCapture(e.pointerId);
      this.drag = { type: 'box', x: h.x + this.box.scrollLeft, y: h.y + this.box.scrollTop, sx: e.clientX, sy: e.clientY, clip: h.clip?.id, from: app.selection.length ? [...app.selection] : null, keep: e.ctrlKey ? [...app.selKeys] : [] };
      return;
    }
    if (h.zone === 'head') { if (h.layer >= 0 && h.layer < app.project.layers) app.toggleLayer(h.layer); return; }
    this.cv.setPointerCapture(e.pointerId);
    if (h.mark) { app.seek(h.mark.f); this.drag = { type: 'mark', mark: h.mark, f: h.mark.f, x: e.clientX, layer: h.layer }; return; }
    if (h.locked) app.say(`${layerName(app.project, h.layer)} はロック中です。レイヤー名の右クリックで外せます`);
    if (h.zone === 'ruler' || !h.clip) {
      if (h.zone === 'body' && !e.ctrlKey) app.select([]);
      this.drag = { type: 'seek' };
      app.seek(Math.max(0, h.frame));
      return;
    }
    const c = h.clip;
    if (h.key !== undefined) {
      const on = this.has(c.id, h.key), me = { id: c.id, t: h.key };
      if (e.ctrlKey || e.shiftKey) { app.selKeys = on ? app.selKeys.filter((k) => k.id !== me.id || k.t !== me.t) : [...app.selKeys, me]; app.touch(); return; }
      if (!on) app.selKeys = [me];
      app.seek(c.start + h.key); this.draw();
      const group = new Map(); // 動かすクリップ → [元のキー, 選んだ時刻]
      for (const k of app.selKeys) { const q = app.project.clips.find((n) => n.id === k.id); if (!q?.keys) continue; if (!group.has(k.id)) group.set(k.id, [q.keys, new Set(), q.dur]); group.get(k.id)[1].add(k.t); }
      this.drag = { type: 'key', id: c.id, t: h.key, frame: h.frame, x: e.clientX, layer: h.layer, group };
      return;
    }
    if (e.ctrlKey) { app.select(app.selection.includes(c.id) ? app.selection.filter((i) => i !== c.id) : [...app.selection, c.id]); return; }
    if (!app.selection.includes(c.id)) app.select([c.id]); else if (app.selKeys.length) { app.selKeys = []; this.draw(); }
    const ids = h.side ? [c.id] : withMembers(app.project, app.selection); // グループは中身も一緒に動く
    this.drag = { type: h.side ? 'trim' : 'move', side: h.side, x: e.clientX, frame: h.frame, layer: h.layer, main: { ...c },
      orig: app.project.clips.filter((k) => ids.includes(k.id)).map((k) => ({ ...k })) };
  }

  move(e) {
    const { app, drag: d } = this, h = this.hit(e);
    if (!d) { this.cv.style.cursor = h.key !== undefined ? 'pointer' : h.side ? 'ew-resize' : h.mark || h.zone === 'head' ? 'pointer' : 'default'; return; }
    if (d.type === 'seek') { this.edgeScroll(h.x); app.seek(Math.max(0, h.frame)); return; }
    if (d.type === 'box') { if (d.moved || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) { d.moved = true; this.edgeScroll(h.x); this.pick(d, h); } return; }
    if (!d.moved && Math.abs(e.clientX - d.x) < 4 && h.layer === d.layer) return; // クリックで動かさない
    if (!d.moved) { d.moved = true; app.begin(); }
    const p = app.project, ids = (d.orig || []).map((c) => c.id);
    const find = (id) => p.clips.find((c) => c.id === id);
    if (d.type === 'mark') { // 目印を動かす。別の目印と同じところには置かない
      const f = Math.max(0, h.frame), l = p.marks.filter((m) => m.f !== d.f); if (l.some((m) => m.f === f)) return;
      p.marks = [...l, { ...d.mark, f }].sort((a, b) => a.f - b.f); d.f = f; app.seek(f); app.touch(); return;
    }
    if (d.type === 'key') {
      const all = [...d.group].flatMap(([id, [, ts, dur]]) => [...ts].map((t) => ({ f: find(id).start + t, t, dur }))), at0 = find(d.id).start + d.t; let df = h.frame - d.frame;
      if (p.beat?.snap && !e.altKey) { const n = nearBeat(p, Math.max(0, at0 + df), this.beatStep()); if (Math.abs(n - at0 - df) * this.ppf < 8) df = n - at0; }
      const lo = Math.min(...all.map((k) => k.f)), hi = Math.max(...all.map((k) => k.f));
      let to;
      if (e.altKey && hi > lo) { // Alt: 反対の端を止めて、全体を伸び縮みさせる
        const pin = at0 - lo >= hi - at0 ? lo : hi, k = Math.max(0.02, (at0 + df - pin) / (at0 - pin || 1));
        to = (f) => Math.round(pin + (f - pin) * k);
      } else { const m = Math.min(Math.min(...all.map((k) => k.dur - 1 - k.t)), Math.max(-Math.min(...all.map((k) => k.t)), df)); to = (f) => f + m; }
      const sel = new Map();
      for (const [id, [keys, ts, dur]] of d.group) { const c = find(id), go = (t) => Math.min(dur - 1, Math.max(0, to(c.start + t) - c.start)); moveKeys(c, keys, ts, go); for (const t of ts) sel.set(`${id}|${go(t)}`, { id, t: go(t) }); }
      app.selKeys = [...sel.values()];
      app.seek(Math.max(0, to(at0)));
    } else if (d.type === 'trim') {
      const raw = (d.side === 'l' ? d.main.start : endOf(d.main)) + h.frame - d.frame;
      const t = trimTo(p, d.main, d.side, e.altKey ? raw : this.snap(raw, ids));
      Object.assign(find(d.main.id), t);
    } else {
      const raw = d.main.start + h.frame - d.frame;
      let df = (e.altKey ? raw : this.snap(raw, ids, d.main.dur)) - d.main.start;
      df = Math.max(df, -Math.min(...d.orig.map((c) => c.start)));
      const dl = h.layer - d.layer;
      const ok = (df2, dl2) => d.orig.every((c) => (!dl2 || !p.locked?.includes(c.layer + dl2)) && isFree(p, c.layer + dl2, c.start + df2, c.dur, ids));
      // 重なる場所には置けない。横だけ・縦だけなら動かせるときはそうする
      const to = [[df, dl], [d.df ?? 0, dl], [df, d.dl ?? 0]].find(([a, b]) => ok(a, b));
      if (to) { [d.df, d.dl] = to; for (const c of d.orig) Object.assign(find(c.id), { start: c.start + to[0], layer: c.layer + to[1] }); }
    }
    app.touch();
  }
  up() {
    const d = this.drag, { app } = this; this.drag = null;
    if (d?.type === 'box') { if (!d.moved) { if (d.clip) app.select([d.clip]); } else { this.draw(); app.say(app.selKeys.length ? `キーフレームを ${app.selKeys.length} か所選びました。ドラッグで移動、Alt+ドラッグで伸び縮み、Ctrl+C でコピー` : '囲んだところにキーフレームはありません'); } return; }
    if (d?.moved) app.commit(); else if (d?.type === 'key' && app.selKeys.length > 1) { app.selKeys = [{ id: d.id, t: d.t }]; app.touch(); }
  }
  cancel() {
    const d = this.drag; this.drag = null;
    if (d?.type === 'box') { this.draw(); return true; }
    if (d?.moved) { this.app.selKeys = []; this.app.rollback(); }
    return !!d?.moved;
  }
  // 囲んだ中のキーフレーム。クリップを選んでいれば、その中だけから
  pick(d, h) {
    const { app } = this, x = h.x + this.box.scrollLeft, y = h.y + this.box.scrollTop, [a, b] = [Math.min(d.x, x), Math.max(d.x, x)].map((v) => (v - HEAD) / this.ppf), [l0, l1] = [Math.min(d.y, y), Math.max(d.y, y)].map((v) => (v - RULER) / ROW);
    d.rect = [Math.min(d.x, x), Math.min(d.y, y), Math.abs(x - d.x), Math.abs(y - d.y)];
    const got = [];
    for (const c of app.project.clips) if (!app.project.locked?.includes(c.layer) && (!d.from || d.from.includes(c.id)) && c.layer + 1 > l0 && c.layer < l1) for (const t of keyTimes(c)) if (c.start + t >= a && c.start + t <= b) got.push({ id: c.id, t });
    if (!d.from) app.selection = [...new Set(got.map((k) => k.id))];
    app.selKeys = [...d.keep, ...got.filter((k) => !d.keep.some((q) => q.id === k.id && q.t === k.t))];
    app.touch();
  }

  edgeScroll(x) {
    if (x > this.cv.clientWidth - 20) this.box.scrollLeft += 20; else if (x < HEAD + 10) this.box.scrollLeft -= 20;
  }
  wheel(e) {
    if (e.ctrlKey) { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.25 : 0.8, this.hit(e).x - HEAD); }
    else if (e.altKey) { e.preventDefault(); this.box.scrollLeft += e.deltaY; }
  }
  zoom(k, x = Math.max(0, this.app.frame * this.ppf - this.box.scrollLeft)) {
    const f = (this.box.scrollLeft + x) / this.ppf;
    this.ppf = Math.min(24, Math.max(0.002, this.ppf * k));
    this.draw();
    this.box.scrollLeft = f * this.ppf - x;
    this.draw();
  }
  // 0〜100 のつまみ。中ほどが 1 秒 = 数十 px になるように、対数で動かす
  get level() { return (Math.log(this.ppf / 0.002) / Math.log(12000)) * 100; }
  set level(v) { this.zoom((0.002 * 12000 ** (v / 100)) / this.ppf); }
  fit() {
    const t = totalFrames(this.app.project) || this.app.project.fps * 10;
    this.ppf = Math.min(24, (this.box.clientWidth - HEAD - 30) / t);
    this.box.scrollLeft = 0;
    this.draw();
  }
  follow() { // 再生中は再生位置を追いかける
    const x = this.app.frame * this.ppf - this.box.scrollLeft, w = this.box.clientWidth - HEAD;
    if (x > w - 20 || x < 0) this.box.scrollLeft = this.app.frame * this.ppf - 40;
  }

  // only: 再生位置の線だけが動いたとき（クリップは描き直さない）
  draw(only) {
    if (!only) this.old = true;
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.paint(); });
  }
  paint() {
    const { cv, back } = this;
    if (this.old || this.sx !== this.box.scrollLeft || this.sy !== this.box.scrollTop) { this.old = false; this.sx = this.box.scrollLeft; this.sy = this.box.scrollTop; this.paintAll(); if (back.width !== cv.width || back.height !== cv.height) { back.width = cv.width; back.height = cv.height; } back.getContext('2d').drawImage(cv, 0, 0); }
    else { this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.drawImage(back, 0, 0); }
    const { g } = this, dpr = devicePixelRatio, px = Math.round(HEAD + this.app.frame * this.ppf - this.sx);
    if (px < HEAD) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#ff5a45'; g.fillRect(px, 0, 1, cv.height);
    g.beginPath(); g.moveTo(Math.max(HEAD, px - 5), 0); g.lineTo(px + 6, 0); g.lineTo(px + 0.5, 8); g.fill();
  }
  paintAll() {
    const { app, g, cv, box, ppf } = this, p = app.project;
    const w = box.clientWidth, h = box.clientHeight, dpr = devicePixelRatio;
    this.space.style.width = `${Math.max(w, HEAD + (totalFrames(p) + p.fps * 20) * ppf)}px`;
    this.space.style.height = `${RULER + p.layers * ROW}px`;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      cv.style.width = `${w}px`; cv.style.height = `${h}px`;
    }
    if (this.shown !== ppf) { this.shown = ppf; const z = document.getElementById('tlZoom'); z.value = this.level; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sx = box.scrollLeft, sy = box.scrollTop;
    const X = (f) => HEAD + f * ppf - sx;
    g.fillStyle = '#292623'; g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle';
    const l0 = Math.floor(sy / ROW), l1 = Math.min(p.layers, Math.ceil((sy + h) / ROW));
    const selLayers = new Set(p.clips.filter((c) => app.selection.includes(c.id)).map((c) => c.layer));
    g.save(); g.beginPath(); g.rect(HEAD, RULER, w, h); g.clip();
    for (let l = l0; l < l1; l++) {
      const y = RULER + l * ROW - sy;
      if (p.locked?.includes(l)) { g.fillStyle = '#211f1d'; g.fillRect(HEAD, y, w, ROW); }
      if (selLayers.has(l)) { g.fillStyle = '#3a312a'; g.fillRect(HEAD, y, w, ROW); }
      g.fillStyle = '#4a453f'; g.fillRect(HEAD, y + ROW - 1, w, 1);
    }
    const beats = p.beat?.show ? beatsIn(p, Math.max(0, Math.floor(sx / ppf)), Math.ceil((sx + w) / ppf), this.beatStep()) : [], head = (n) => Number.isInteger(n) && n % p.beat.per === 0;
    const top = Math.max(0, RULER), low = Math.min(h, RULER + p.layers * ROW - sy); for (const { f, n } of beats) { g.fillStyle = head(n) ? '#b5835a99' : Number.isInteger(n) ? '#7d6a5866' : '#6b5f5333'; g.fillRect(Math.round(X(f)), top, 1, low - top); }
    for (const c of p.clips) this.clip(c, X(c.start), RULER + c.layer * ROW - sy, w, h);
    if (p.range) { g.fillStyle = '#0006'; const a = X(p.range[0]), b = X(p.range[1]); if (a > HEAD) g.fillRect(HEAD, RULER, a - HEAD, h); g.fillRect(Math.max(HEAD, b), RULER, w, h); } // 範囲の外は暗く
    for (const m of p.marks || []) { g.fillStyle = `${m.color}88`; g.fillRect(Math.round(X(m.f)), RULER, 1, h); }
    if (this.ghost) { g.fillStyle = '#ffd9a8'; g.fillRect(X(this.ghost.frame) - 1, RULER + this.ghost.layer * ROW - sy, 3, ROW); }
    const box2 = this.drag?.type === 'box' && this.drag.rect;
    if (box2) { g.fillStyle = '#8fd3ff22'; g.strokeStyle = '#8fd3ff'; g.lineWidth = 1; g.fillRect(box2[0] - sx, box2[1] - sy, box2[2], box2[3]); g.strokeRect(box2[0] - sx + 0.5, box2[1] - sy + 0.5, box2[2], box2[3]); }
    g.restore();

    // 目盛り
    g.fillStyle = '#1b1917'; g.fillRect(0, 0, w, RULER);
    const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
    const step = steps.find((s) => s * p.fps * ppf >= 92) || 7200;
    g.save(); g.beginPath(); g.rect(HEAD, 0, w, h); g.clip();
    g.font = '11.5px "Yu Gothic UI"';
    for (let i = Math.floor(sx / (step * p.fps * ppf)); ; i++) {
      const x = X(i * step * p.fps);
      if (x > w) break;
      g.fillStyle = '#d8cfc4'; g.fillText(timecode(i * step * p.fps, p.fps), x + 3, 9); g.fillRect(x, 16, 1, 14);
      g.fillStyle = '#6d655b'; for (let k = 1; k < 10; k++) g.fillRect(x + (k * step * p.fps * ppf) / 10, 23, 1, 7);
    }
    if (p.range) { g.fillStyle = '#ffb76540'; g.fillRect(X(p.range[0]), 0, (p.range[1] - p.range[0]) * ppf, RULER); g.fillStyle = '#ffb765'; for (const f of p.range) g.fillRect(Math.round(X(f)) - 1, 0, 2, RULER); }
    for (const { f, n } of beats) { g.fillStyle = head(n) ? '#ffb765' : '#a5703c'; g.fillRect(Math.round(X(f)), head(n) ? 18 : 24, head(n) ? 2 : 1, head(n) ? 12 : 6); }
    for (const m of p.marks || []) { // 目印の旗
      const x = Math.round(X(m.f)); if (x < HEAD - 80 || x > w) continue;
      g.fillStyle = m.color; g.beginPath(); g.moveTo(x, 14); g.lineTo(x + 9, 18); g.lineTo(x + 1, 22); g.lineTo(x + 1, RULER); g.lineTo(x, RULER); g.fill();
      if (m.name) { g.font = '11px "Yu Gothic UI"'; const t = m.name.length > 16 ? `${m.name.slice(0, 15)}…` : m.name; g.fillStyle = '#1b1917dd'; g.fillRect(x + 10, 15, g.measureText(t).width + 4, 14); g.fillStyle = m.color; g.fillText(t, x + 12, 22.5); }
    }
    g.restore();

    // レイヤー名
    g.fillStyle = '#3b3733'; g.fillRect(0, RULER, HEAD, h);
    g.font = '12.5px "Yu Gothic UI"';
    for (let l = l0; l < l1; l++) {
      const y = RULER + l * ROW - sy, off = p.hidden.includes(l);
      g.fillStyle = off ? '#262320' : selLayers.has(l) ? '#5a4635' : '#3b3733'; g.fillRect(0, y, HEAD - 1, ROW - 1);
      g.fillStyle = off ? '#7a7168' : '#ece6df'; const lock = p.locked?.includes(l); g.save(); g.beginPath(); g.rect(0, y, HEAD - (lock ? 37 : 23), ROW); g.clip(); g.fillText(layerName(p, l), 6, y + ROW / 2); g.restore();
      if (lock) { const kx = HEAD - 34, ky = y + ROW / 2; g.fillStyle = g.strokeStyle = '#ffb765'; g.lineWidth = 1.4; g.fillRect(kx, ky - 1, 9, 6); g.beginPath(); g.arc(kx + 4.5, ky - 1.5, 2.8, Math.PI, 0); g.stroke(); }
      const ex = HEAD - 13, ey = y + ROW / 2 - 0.5; g.strokeStyle = off ? '#7a7168' : '#b9aea2'; g.lineWidth = 1.2; // 目の印。押すと隠れる
      g.beginPath(); g.ellipse(ex, ey, 6, 3.6, 0, 0, 7); g.stroke(); if (off) { g.beginPath(); g.moveTo(ex - 6, ey + 5); g.lineTo(ex + 6, ey - 5); g.stroke(); } else { g.fillStyle = '#b9aea2'; g.beginPath(); g.arc(ex, ey, 1.7, 0, 7); g.fill(); }
    }
    g.fillStyle = '#45403a'; g.fillRect(0, 0, HEAD - 1, RULER - 1);
    g.fillStyle = '#ece6df'; g.textAlign = 'center'; g.fillText('レイヤー', HEAD / 2, RULER / 2); g.textAlign = 'left';
  }

  // 波形。棒の数が多くて描くのが重いので、幅 512 px ごとの絵にして覚えておき、動かしている間は貼るだけにする
  wave(c, pk, fg, x, y, w, vw) {
    const { app, g, ppf } = this, dpr = devicePixelRatio, p = app.project, h = Math.round((ROW - 1) * dpr), x0 = Math.round(x * dpr), y0 = Math.round(y * dpr), end = Math.ceil(w * dpr);
    const all = this.waves ||= new Map(), key = JSON.stringify([c.mediaId, pk.length, fg, ppf, dpr, p.fps, c.in, c.speed, c.curve, c.rev, c.frz, c.volume, c.lv]);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    for (let n = Math.max(0, Math.floor((HEAD * dpr - x0) / WAVE)); n * WAVE < end && x0 + n * WAVE < vw * dpr; n++) {
      const id = `${key}|${n}`; let cv = all.get(id);
      if (cv) all.delete(id); // 最近使ったものを後ろへ
      else {
        cv = new OffscreenCanvas(WAVE, h); const q = cv.getContext('2d'), gain = (c.volume / 100) * lvOf(c), at = (i) => Math.floor(srcTime(p, c, (n * WAVE + i) / dpr / ppf) * 50);
        q.fillStyle = `${fg}aa`; q.beginPath();
        for (let i = 0, a = at(0); i < WAVE; i++) {
          const b = at(i + 1); let v = 0; for (let k = a; k < Math.max(a + 1, b); k++) v = Math.max(v, pk[k] || 0); a = b;
          const hh = Math.min(1, (v / 255) * gain) * (ROW - 3) * dpr; if (hh > 0.3) q.rect(i, h - hh, 1, hh);
        }
        q.fill();
      }
      all.set(id, cv); g.drawImage(cv, x0 + n * WAVE, y0);
    }
    g.restore();
    while (all.size > 300) all.delete(all.keys().next().value);
  }

  clip(c, x, y, vw, vh) {
    const { app, g, ppf } = this, w = Math.max(1, c.dur * ppf);
    if (x > vw || x + w < HEAD || y > vh || y + ROW < RULER) return;
    const m = mediaOf(app.project, c), sel = app.selection.includes(c.id);
    const [bg, fg] = COLORS[kindOf(app.project, c)];
    g.save();
    g.globalAlpha = app.project.hidden.includes(c.layer) ? 0.4 : 1;
    g.beginPath(); g.roundRect(x, y, w, ROW - 1, Math.min(4, w / 3)); g.clip();
    g.fillStyle = bg; g.fillRect(x, y, w, ROW - 1);
    const pk = m && app.peaks.get(m.id);
    if (pk?.length) this.wave(c, pk, fg, x, y, w, vw);
    // 切り替えの範囲
    g.fillStyle = '#fff1dc55';
    for (const [n, a, b] of [[inLen(c), x, 1], [outLen(app.project, c), x + w, -1]]) if (n) { g.beginPath(); g.moveTo(a, y); g.lineTo(a + n * ppf * b, y); g.lineTo(a, y + ROW - 1); g.fill(); }
    if (c.parent) { g.fillStyle = '#c2b25c'; g.fillRect(x, y, w, 2); } // グループの中身
    if (w > 24) {
      g.fillStyle = '#fff'; g.font = '12px "Yu Gothic UI"'; g.shadowColor = '#000'; g.shadowBlur = 3;
      g.fillText(`${m?.missing ? '見つかりません: ' : m?.preparing ? '準備中: ' : ''}${nameOf(app.project, c)}${c.speed && c.speed !== 1 ? ` ×${c.speed}` : ''}${c.curve ? ' ～速度カーブ' : ''}${c.frz ? ' ❚❚停止' : ''}${c.rev ? ' ◀逆再生' : ''}`, Math.max(x, HEAD) + (c.matte ? 20 : 6), y + (c.keys ? 9 : ROW / 2 - 1));
      g.shadowBlur = 0;
      if (c.matte) { const a = Math.max(x, HEAD) + 7, b = y + (c.keys ? 5 : ROW / 2 - 5); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(a + 7, b); g.lineTo(a + 3, b); g.lineTo(a + 3, b + 8); g.moveTo(a, b + 5); g.lineTo(a + 3, b + 8.5); g.lineTo(a + 6, b + 5); g.stroke(); } // 下の形で切り抜く印
    }
    const chosen = new Set(app.selKeys.filter((k) => k.id === c.id).map((k) => k.t));
    if (c.rep) { // くり返すところ
      const z = Math.max(...Object.keys(c.rep).map((id) => c.keys?.[id]?.at(-1).t ?? c.dur)), a = Math.max(HEAD, x + z * ppf + 6), b = Math.min(vw, x + w - 4);
      g.fillStyle = '#ffd9a8aa'; for (let i = a; i < b; i += 7) g.fillRect(i, y + ROW - 8, 4, 2);
    }
    for (const t of keyTimes(c)) {
      const kx = x + t * ppf, ky = y + ROW - 7, r = sel ? 4.5 : 3;
      if (kx < HEAD - 5 || kx > vw + 5) continue;
      g.fillStyle = chosen.has(t) ? '#ff5a45' : sel ? '#ffd9a8' : '#d8cfc4aa';
      g.beginPath(); g.moveTo(kx, ky - r); g.lineTo(kx + r, ky); g.lineTo(kx, ky + r); g.lineTo(kx - r, ky); g.fill();
    }
    g.strokeStyle = sel ? '#fff1dc' : fg; g.lineWidth = sel ? 2 : 1;
    const o = g.lineWidth / 2; g.beginPath(); g.roundRect(x + o, y + o, Math.max(0.5, w - 2 * o), ROW - 1 - 2 * o, Math.min(4, w / 3)); g.stroke();
    g.restore();
  }
}
