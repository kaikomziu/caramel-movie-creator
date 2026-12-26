// 設定欄の「速度カーブ」。横が時間、縦が速さ。点をドラッグして変え、何もない所を押すと点が増え、ダブルクリックで消える
import { CURVES, CURVE_MIN, CURVE_MAX, curveAt, curvePts, curveMean } from './anim.js';
import * as M from './model.js';

const clampV = (v) => Math.min(CURVE_MAX, Math.max(CURVE_MIN, v));
export class CurveBox {
  constructor(app, list) {
    this.app = app; this.list = () => list().filter((c) => ['video', 'audio'].includes(M.kindOf(app.project, c)));
    const el = this.el = document.createElement('div'); el.className = 'curvebox';
    const top = document.createElement('label'); top.className = 'prop other'; const s = this.sel = document.createElement('select'), name = document.createElement('span'); name.textContent = 'ひな形'; s.dataset.opt = 'curve'; s.setAttribute('aria-label', '速度カーブのひな形');
    s.append(new Option('なし（一定の速さ）', ''), ...Object.entries(CURVES).map(([k, v]) => new Option(v[0], k)), new Option('自分で作ったカーブ', 'own')); s.options[s.options.length - 1].hidden = true;
    s.onchange = () => { const v = s.value; s.blur(); this.put(v ? CURVES[v][1] : null); };
    top.append(name, s); this.cv = document.createElement('canvas'); this.cv.className = 'curve'; this.cv.dataset.opt = 'curve-canvas';
    this.note = document.createElement('div'); this.note.className = 'note'; this.note.textContent = '点をドラッグで速さ、空いた所を押すと点を追加、ダブルクリックで消す。長さは自動で変わります';
    el.append(top, this.cv, this.note);
    this.cv.onpointerdown = (e) => this.down(e); this.cv.onpointermove = (e) => this.move(e);
    this.cv.onpointerup = () => { if (!this.pts) return; const p = this.pts, moved = this.moved; this.pts = null; if (moved) this.put(p); else this.draw(); };
    this.cv.onpointercancel = () => { this.pts = null; this.draw(); };
    this.cv.ondblclick = (e) => { const c = this.list()[0], pts = c && curvePts(c), i = pts ? this.hit(pts, e) : -1; if (i > 0 && i < pts.length - 1) this.put(pts.filter((_q, n) => n !== i)); };
  }
  put(pts) { this.app.edit(() => { for (const c of this.list()) M.setCurve(this.app.project, c, pts); }); this.draw(); }
  pos(e) { const r = this.cv.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left - 8) / (r.width - 16))), clampV(10 ** (1 - ((e.clientY - r.top - 8) / (r.height - 16)) * 2))]; }
  hit(pts, e) { const r = this.cv.getBoundingClientRect(); return pts.findIndex(([x, v]) => Math.hypot(8 + x * (r.width - 16) - (e.clientX - r.left), 8 + ((1 - Math.log10(v)) / 2) * (r.height - 16) - (e.clientY - r.top)) < 9); }
  down(e) {
    const c = this.list()[0], pts = c && curvePts(c); if (!pts || e.button) return;
    this.app.pause(); this.i = this.hit(pts, e); this.moved = false;
    if (this.i < 0) { const [x] = this.pos(e); this.i = pts.findIndex((q) => q[0] > x); if (this.i < 1) return; pts.splice(this.i, 0, [x, clampV(curveAt(pts, x))]); this.moved = true; }
    this.pts = pts; this.cv.setPointerCapture(e.pointerId); this.draw();
  }
  move(e) {
    if (!this.pts) return;
    let [x, v] = this.pos(e); const { pts, i } = this, z = pts.length - 1;
    x = i === 0 ? 0 : i === z ? 1 : Math.min(pts[i + 1][0] - 0.02, Math.max(pts[i - 1][0] + 0.02, x)); if (Math.abs(Math.log10(v)) < 0.04) v = 1; // 等速に吸い付く
    pts[i] = [Math.round(x * 1000) / 1000, Math.round(v * 100) / 100]; this.moved = true; this.draw();
  }
  draw() {
    const c = this.list()[0], { cv } = this, pts = this.pts || (c && curvePts(c)); cv.hidden = this.note.hidden = !pts;
    this.sel.value = !pts ? '' : Object.keys(CURVES).find((k) => JSON.stringify(CURVES[k][1]) === JSON.stringify(pts)) || 'own';
    if (!pts || !cv.offsetParent) return;
    const r = devicePixelRatio, w = cv.clientWidth, h = cv.clientHeight, g = cv.getContext('2d'); if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    g.setTransform(r, 0, 0, r, 0, 0); g.fillStyle = '#151412'; g.fillRect(0, 0, w, h);
    const X = (x) => 8 + x * (w - 16), Y = (v) => 8 + ((1 - Math.log10(clampV(v))) / 2) * (h - 16);
    g.font = '10px "Yu Gothic UI"'; g.lineWidth = 1;
    for (const v of [10, 1, 0.1]) { g.strokeStyle = v === 1 ? '#6a6058' : '#3b3733'; g.beginPath(); g.moveTo(0, Y(v)); g.lineTo(w, Y(v)); g.stroke(); g.fillStyle = '#a69c91'; g.fillText(`${v} 倍`, 3, Y(v) + (v === 10 ? 9 : -3)); }
    g.strokeStyle = '#d68534'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 160; i++) g.lineTo(X(i / 160), Y(curveAt(pts, i / 160))); g.stroke();
    g.fillStyle = '#fff1dc'; for (const [x, v] of pts) { g.beginPath(); g.arc(X(x), Y(v), 4.5, 0, 7); g.fill(); }
    if (this.pts) { const [x, v] = pts[this.i]; g.fillText(`${v} 倍`, Math.min(w - 44, X(x) + 8), Math.max(12, Y(v) - 7)); } else { const at = (this.app.frame - c.start) / c.dur; if (at >= 0 && at <= 1) { g.fillStyle = '#ff5a45'; g.fillRect(X(at), 0, 1, h); } g.fillStyle = '#a69c91'; g.textAlign = 'right'; g.fillText(`平均 ${curveMean(pts).toFixed(2)} 倍`, w - 4, h - 4); g.textAlign = 'left'; }
  }
}
