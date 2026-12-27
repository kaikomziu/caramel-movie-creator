// 設定欄のトーンカーブ。横がもとの明るさ、縦が変えたあと。点をドラッグ、空いた所を押すと点が増え、ダブルクリックで消える
import { toneTable, flat } from './grade.js';
const CH = [['m', '全体', '#e8dfd4'], ['r', '赤', '#ff6b5a'], ['g', '緑', '#7fd06b'], ['b', '青', '#5b9cf0']], PAD = 8, IDLE = [[0, 0], [1, 1]];
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export class ToneBox {
  constructor(app, list) {
    this.app = app; this.list = list; this.ch = 'm'; const el = this.el = make('div', 'tonebox'), bar = make('div', 'chs');
    this.tabs = CH.map(([k, t, col]) => { const b = make('button', '', t); b.type = 'button'; b.dataset.ch = k; b.style.setProperty('--c', col); b.onclick = () => { b.blur(); this.ch = k; this.draw(); }; bar.append(b); return b; });
    const back = make('button', 'back', '戻す'); back.type = 'button'; back.title = 'この色のカーブをまっすぐに戻す'; back.onclick = () => { back.blur(); this.put(null); }; bar.append(back);
    const cv = this.cv = make('canvas', 'tone'); cv.dataset.opt = 'tone'; el.append(make('div', 'cap', 'トーンカーブ'), bar, cv);
    cv.onpointerdown = (e) => this.down(e); cv.onpointermove = (e) => this.move(e); cv.onpointerup = (e) => { if (!this.pts) return; this.move(e); this.pts = null; if (this.moved) this.app.commit(); this.draw(); }; cv.onpointercancel = () => { if (this.pts && this.moved) this.app.rollback(); this.pts = null; this.draw(); };
    cv.ondblclick = (e) => { const l = this.now(), i = this.hit(l, e); if (i > 0 && i < l.length - 1) this.put(l.filter((_q, n) => n !== i)); };
  }
  now() { return (this.list()[0]?.tone?.[this.ch] || IDLE).map((q) => [...q]); }
  // 必ず新しいオブジェクトを入れる（表の使い回しのため）
  write(pts) { for (const c of this.list()) { const t = { ...c.tone }; if (flat(pts)) delete t[this.ch]; else t[this.ch] = pts.map((q) => [...q]); c.tone = Object.keys(t).length ? t : null; } }
  put(pts) { this.app.edit(() => this.write(pts)); this.draw(); }
  pos(e) { const r = this.cv.getBoundingClientRect(); return [(e.clientX - r.left - PAD) / (r.width - PAD * 2), 1 - (e.clientY - r.top - PAD) / (r.height - PAD * 2)].map((v) => Math.min(1, Math.max(0, v))); }
  hit(l, e) { const r = this.cv.getBoundingClientRect(); return l.findIndex(([x, y]) => Math.hypot(PAD + x * (r.width - PAD * 2) - (e.clientX - r.left), PAD + (1 - y) * (r.height - PAD * 2) - (e.clientY - r.top)) < 10); }
  down(e) {
    if (e.button || !this.list().length) return; this.app.pause(); const l = this.now(); this.moved = false; this.i = this.hit(l, e);
    if (this.i < 0) { const [x, y] = this.pos(e); this.i = l.findIndex((q) => q[0] > x); if (this.i < 1 || l.length > 15) return; l.splice(this.i, 0, [x, y]); this.pts = l; this.move(e, true); } else this.pts = l;
    this.cv.setPointerCapture(e.pointerId); this.draw();
  }
  move(e, force) {
    if (!this.pts) return; const [x, y] = this.pos(e), { pts, i } = this, z = pts.length - 1, r = (v) => Math.round(v * 1000) / 1000; if (!force && !this.moved && Math.hypot(...[x - pts[i][0], y - pts[i][1]]) < 0.012) return;
    if (!this.moved) { this.moved = true; this.app.begin(); }
    pts[i] = [i === 0 ? pts[0][0] : i === z ? pts[z][0] : r(Math.min(pts[i + 1][0] - 0.02, Math.max(pts[i - 1][0] + 0.02, x))), r(y)]; this.write(pts); this.app.live(); this.draw();
  }
  draw() {
    const { cv } = this, tone = this.list()[0]?.tone; for (const b of this.tabs) { b.classList.toggle('on', b.dataset.ch === this.ch); b.classList.toggle('used', !!tone?.[b.dataset.ch]); } if (!cv.offsetParent) return;
    const r = devicePixelRatio, w = cv.clientWidth, h = cv.clientHeight, g = cv.getContext('2d'); if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    g.setTransform(r, 0, 0, r, 0, 0); g.fillStyle = '#151412'; g.fillRect(0, 0, w, h); const X = (x) => PAD + x * (w - PAD * 2), Y = (y) => PAD + (1 - y) * (h - PAD * 2);
    g.lineWidth = 1; g.strokeStyle = '#34302c'; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(X(i / 4), Y(0)); g.lineTo(X(i / 4), Y(1)); g.moveTo(X(0), Y(i / 4)); g.lineTo(X(1), Y(i / 4)); g.stroke(); }
    g.strokeStyle = '#5b534b'; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(1), Y(1)); g.stroke();
    const line = (pts, col, wide) => { const t = toneTable(pts); g.strokeStyle = col; g.lineWidth = wide; g.beginPath(); for (let i = 0; i < 256; i += 3) g.lineTo(X(i / 255), Y(t[i])); g.stroke(); };
    for (const [k, , col] of CH) if (k !== this.ch && tone?.[k]) line(tone[k], `${col}66`, 1.2); const col = CH.find((q) => q[0] === this.ch)[2], pts = this.pts || this.now(); line(pts, col, 2);
    for (const [x, y] of pts) { g.fillStyle = '#fff1dc'; g.beginPath(); g.arc(X(x), Y(y), 4.5, 0, 7); g.fill(); }
  }
}
