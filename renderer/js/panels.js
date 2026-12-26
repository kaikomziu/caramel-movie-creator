// パネルの広さと、出す / たたむ。広さは次に開いたときのために覚えておく
const KEY = 'panels', FIRST = { lw: 300, rw: 340, bh: 0.4, ex: 58, l: true, r: true }; // bh は高さの割合、ex は左の一覧の上側の割合
const RAIL = 62, GAP = 6, clamp = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
const $ = (id) => document.getElementById(id);

export class Panels {
  constructor() {
    this.box = document.querySelector('main');
    let old = {}; try { old = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* 壊れていたら、はじめの広さで */ }
    this.v = { ...FIRST, ...Object.fromEntries(Object.entries(old).filter(([k, x]) => typeof x === typeof FIRST[k] && (typeof x !== 'number' || Number.isFinite(x)))) };
    for (const d of document.querySelectorAll('[data-split]')) this.grip(d, d.dataset.split);
    new ResizeObserver(() => this.apply()).observe(this.box);
    this.apply();
  }
  // いまの窓に収まる広さ。覚えている値は変えないので、窓を広げれば戻る
  now() {
    const { v } = this, w = this.box.clientWidth, h = this.box.clientHeight, free = w - RAIL - GAP * 2 - 12 - 380; // 380 はプレビューに残す幅
    const rw = v.r ? clamp(v.rw, 260, Math.min(620, free - (v.l ? 220 : 0))) : 0, lw = v.l ? clamp(v.lw, 200, Math.min(560, free - rw)) : 0;
    return { rw, lw, bh: clamp(v.bh * h, 150, h - 230), ex: clamp(v.ex, 15, 85) };
  }
  apply() {
    const n = this.now(), s = this.box.style, { v } = this;
    s.setProperty('--lw', `${n.lw}px`); s.setProperty('--rw', `${n.rw}px`); s.setProperty('--bh', `${n.bh}px`); s.setProperty('--ex', `${n.ex}fr`); s.setProperty('--ex2', `${100 - n.ex}fr`);
    s.setProperty('--s1', v.l ? `${GAP}px` : '0px'); s.setProperty('--s2', v.r ? `${GAP}px` : '0px');
    $('side').hidden = document.querySelector('[data-split=lw]').hidden = !v.l; $('props').hidden = document.querySelector('[data-split=rw]').hidden = !v.r;
    $('foldL').classList.toggle('off', !v.l); $('foldR').classList.toggle('off', !v.r);
  }
  save() { this.apply(); localStorage.setItem(KEY, JSON.stringify(this.v)); }
  fold(k) { this.v[k] = !this.v[k]; this.save(); }
  open(k) { if (!this.v[k]) this.fold(k); }
  reset() { this.v = { ...FIRST }; this.save(); }
  set(id, x, y) { // x, y: つかんだ所からの動き（px）
    const a = this.from, h = this.box.clientHeight;
    this.v[id] = id === 'lw' ? a.lw + x : id === 'rw' ? a.rw - x : id === 'bh' ? (a.bh - y) / h : a.ex + (y / $('mediaPage').clientHeight) * 100;
    const n = this.now(); this.v[id] = id === 'bh' ? n.bh / h : n[id]; // はみ出したぶんは覚えない
    this.apply();
  }
  grip(d, id) {
    d.tabIndex = 0; d.setAttribute('role', 'separator'); d.setAttribute('aria-label', 'パネルの広さ'); d.setAttribute('aria-orientation', d.classList.contains('v') ? 'vertical' : 'horizontal');
    let at = null; const end = () => { if (!at) return; at = null; d.classList.remove('on'); this.save(); };
    d.onpointerdown = (e) => { if (e.button) return; at = [e.clientX, e.clientY]; this.from = this.now(); d.setPointerCapture(e.pointerId); d.classList.add('on'); };
    d.onpointermove = (e) => { if (at) this.set(id, e.clientX - at[0], e.clientY - at[1]); };
    d.onpointerup = d.onpointercancel = end;
    d.ondblclick = () => { this.v[id] = FIRST[id]; this.save(); };
    d.onkeydown = (e) => {
      const m = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key]; if (!m) return;
      e.preventDefault(); e.stopPropagation(); this.from = this.now(); this.set(id, ...m); this.save();
    };
  }
}
