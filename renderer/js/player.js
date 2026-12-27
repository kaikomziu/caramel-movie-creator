// プレビュー再生。クリップごとに video / audio 要素を持ち、次のクリップを先に頭出しして切れ目で止まらないようにする
import { endOf, totalFrames, mediaOf, kindOf } from './model.js';
import { extOf, srcTime, gainAt, itemsAt, flat, audible, flows, speedAt, LATE } from './anim.js';
import { renderFrame } from './compositor.js';
import { psdOf, loadPsd } from './puppet.js';
import { picsOf, picOf } from './flip.js';

const AHEAD = 1.5; // 何秒先のクリップまで準備するか
// ブラウザが再生できない速さか。そのときはコマ送り（頭出しのくり返し）で見せる。音は鳴らさない
const steps = (c, m) => m.kind === 'video' && !audible(c);
const ready = (o) => o && o.el.readyState >= 2 && !o.el.seeking && o.want === o.goal;

export class Player {
  constructor(canvas, getProject, cb) {
    this.cv = canvas;
    this.g = canvas.getContext('2d', { alpha: false });
    this.project = getProject;
    this.cb = cb; // { onFrame, onState, onError }
    this.frame = 0;
    this.playing = false;
    this.pool = new Map();
    this.images = new Map();
    this.bad = new Set();
    this.volume = 1;
    this.lights = new Map(); // 素材 id → 軽い動画の URL（用意できたものだけ）
    this.roughs = new Map(); // 素材 id → 下書き（キーフレームだけ）の URL。軽い動画ができるまで、ドラッグ中だけ使う
    this.lites = new Map(); // 素材 id → 軽い動画の要素。時間を動かしている間だけ使う
    this.stale = true;
  }
  // 描き直しが必要なときと再生中だけ動く（止まっている間は何もしない）
  set stale(v) { this._stale = v; if (v) { this.runs = null; this.wake(); } }
  get stale() { return this._stale; }
  wake() { this.raf ||= requestAnimationFrame(() => { this.raf = 0; this.tick(); if (this.playing || this.stale) this.wake(); }); }

  audio() {
    if (this.ac) return this.ac;
    this.ac = new AudioContext({ latencyHint: 'interactive' });
    this.master = this.ac.createGain();
    this.master.gain.value = this.volume;
    // メーターは音量つまみの影響を受けない位置で測る
    this.bus = this.ac.createGain();
    this.bus.channelCount = 2; this.bus.channelCountMode = 'explicit';
    const sp = this.ac.createChannelSplitter(2);
    this.meters = [0, 1].map((i) => { const a = this.ac.createAnalyser(); a.fftSize = 2048; sp.connect(a, i); return a; });
    this.bus.connect(sp);
    this.bus.connect(this.master).connect(this.ac.destination);
    return this.ac;
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  levels() {
    if (!this.meters || !this.playing) return [0, 0];
    const b = this.buf ||= new Float32Array(2048);
    return this.meters.map((a) => { a.getFloatTimeDomainData(b); let m = 0; for (const v of b) m = Math.max(m, Math.abs(v)); return m; });
  }

  image(m) {
    let im = this.images.get(m.id);
    if (!im) { im = new Image(); im.onload = () => { this.stale = true; }; im.src = m.src; this.images.set(m.id, im); }
    return im;
  }

  // 時間を動かしている間に使う、軽い動画。同じ素材のクリップで共用する
  lite(m) {
    let L = this.lites.get(m.id);
    if (L) { this.lites.delete(m.id); this.lites.set(m.id, L); return L; } // 最近使ったものを後ろへ
    const el = document.createElement('video');
    el.preload = 'auto'; el.muted = true;
    L = { el, want: -1 };
    for (const ev of ['loadeddata', 'seeked']) el.addEventListener(ev, () => { L.fresh = true; this.stale = true; });
    el.addEventListener('error', () => { if (L.gone) return; this.lights.delete(m.id); this.roughs.delete(m.id); this.dropLite(m.id); this.stale = true; }); // だめなら元の動画だけで続ける
    el.src = this.lights.get(m.id) || this.roughs.get(m.id);
    this.lites.set(m.id, L);
    if (this.lites.size > 4) this.dropLite(this.lites.keys().next().value);
    return L;
  }
  // 下書きを使うとき。絵が数秒おきにしか変わらないので、速く動かしている間だけ
  sketch(m) { return this.scrub && this.pace > 30 && this.roughs.has(m.id); }
  dropLite(id) { const L = this.lites.get(id); if (!L) return; L.gone = true; this.lites.delete(id); L.el.removeAttribute('src'); L.el.load(); }
  // 頭出しが終わったコマを写しておく。次の頭出しを始めると絵が消えるので、その前に呼ぶ
  grab() {
    for (const it of [...this.pool.values(), ...this.lites.values()]) {
      if (!it.fresh || it.el.seeking || it.el.readyState < 2 || !it.el.videoWidth) continue;
      it.fresh = false;
      const k = Math.min(1, this.cv.width / it.el.videoWidth), w = Math.max(1, Math.round(it.el.videoWidth * k)), h = Math.max(1, Math.round(it.el.videoHeight * k));
      it.still ||= new OffscreenCanvas(w, h);
      if (it.still.width !== w || it.still.height !== h) { it.still.width = w; it.still.height = h; }
      it.still.getContext('2d', { alpha: false }).drawImage(it.el, 0, 0, w, h);
      it.stillClip = it.clip;
    }
  }

  item(id, m) {
    let it = this.pool.get(id);
    if (it && it.url === m.src) return it;
    if (it) this.drop(id); // 素材が差し替わった
    const el = document.createElement(m.kind === 'audio' ? 'audio' : 'video');
    el.preload = 'auto';
    const wake = () => { this.stale = true; };
    for (const ev of ['loadeddata', 'seeked', 'canplay']) el.addEventListener(ev, () => { it.fresh = true; wake(); });
    el.addEventListener('error', () => { if (!it.gone) { this.bad.add(m.id); this.cb.onError(m); wake(); } });
    el.src = m.src;
    const ac = this.audio();
    const src = ac.createMediaElementSource(el), gain = ac.createGain();
    gain.gain.value = 0;
    src.connect(gain).connect(this.bus);
    it = { el, src, gain, want: -1, shown: 0, url: m.src, m: m.id, clip: id };
    if (m.kind === 'video') { // いま映っているコマの時刻を覚えておく
      const note = (_t, d) => { it.shown = d.mediaTime; if (!it.gone) el.requestVideoFrameCallback(note); };
      el.requestVideoFrameCallback(note);
    }
    this.pool.set(id, it);
    return it;
  }

  drop(id) {
    const it = this.pool.get(id);
    if (!it) return;
    it.gone = true;
    it.el.pause();
    it.src.disconnect(); it.gain.disconnect();
    it.el.removeAttribute('src'); it.el.load();
    this.pool.delete(id);
  }
  // 切っただけで素材の時間がつながっているクリップは、1 つの要素で続けて再生する（切れ目の頭出しもメモリもいらない）
  runMap(p) {
    if (this.runs) return this.runs;
    const map = new Map(); let a, run;
    for (const c of [...p.clips].sort((x, y) => x.layer - y.layer || x.start - y.start)) {
      if (a && !c.type && a.layer === c.layer && endOf(a) === c.start && a.mediaId === c.mediaId && !c.tin && flows(p, a, c)) run.last = c;
      else run = { id: c.id, last: c };
      map.set(c.id, run); a = c;
    }
    return (this.runs = map);
  }
  el(c, p) { return this.pool.get(this.runMap(p).get(c.id)?.id); }
  // 素材のファイルの中身が変わったとき
  renew(id) { for (const [k, it] of [...this.pool]) if (it.m === id) this.drop(k); this.dropLite(id); this.lights.delete(id); this.roughs.delete(id); this.images.delete(id); this.bad.delete(id); this.stale = true; }
  // 素材を差し替えたとき・プロジェクトを開いたとき
  reset() { for (const id of [...this.pool.keys()]) this.drop(id); for (const id of [...this.lites.keys()]) this.dropLite(id); this.roughs.clear(); this.images.clear(); this.bad.clear(); this.stale = true; }

  play() {
    const p = this.project();
    const total = totalFrames(p), lp = this.loop(p, total);
    if (!total && !this.recording) return;
    if (lp && (this.frame < lp[0] || this.frame >= lp[1] - 1)) { this.frame = lp[0]; this.cb.onFrame(this.frame); } else if (this.frame >= total - 1 && !this.recording) this.frame = 0;
    this.audio().resume();
    this.playing = true; this.scrub = false;
    this.stepping = true; // 最初の 1 回は、いま出ている絵を写してから頭出しする（写さないと一瞬黒くなる）
    this.t0 = performance.now(); this.f0 = this.frame;
    this.lag = 0; this.beat = 0;
    this.wake();
    this.cb.onState(true);
  }
  // くり返す範囲 [始まり, 終わり)。くり返さないときは null
  loop(p, total) { if (this.recording || !this.cb.looping?.()) return null; const a = Math.min(p.range?.[0] ?? 0, total), b = Math.min(p.range?.[1] ?? total, total); return b > a ? [a, b] : [0, total]; }
  pause() {
    if (!this.playing) return;
    this.playing = false; this.stale = true;
    this.cb.onState(false);
  }
  seek(f) {
    const from = this.frame; this.frame = Math.max(0, Math.round(f));
    this.t0 = performance.now(); this.f0 = this.frame;
    this.stale = true; this.jump = true;
    // 続けて動かしている間は「ドラッグ中」。手が止まったら、元の動画でそのコマを正確に出す
    if (!this.playing) {
      const now = performance.now();
      if (this.exact) this.scrub = false; else if (now - (this.sought ?? -1e9) < 200) this.scrub = true; // exact: 正確なコマを待っている間は、軽い絵でつながない
      const gap = now - (this.sought ?? -1e9); this.pace = gap < 200 ? (this.pace || 0) * 0.7 + (Math.abs(this.frame - from) / this.project().fps / Math.max(gap, 4)) * 300 : 0; // 1 秒に何秒ぶん動かしているか
      this.sought = now;
      clearTimeout(this.rest); this.rest = setTimeout(() => { if (this.scrub) { this.scrub = false; this.stale = true; } }, 120);
    }
    this.cb.onFrame(this.frame);
  }

  tick() {
    const p = this.project();
    if (this.playing) {
      // 描くのが追いつかないときは、再生の間だけプレビューを粗くする
      const now = performance.now(), gap = now - (this.beat || now); this.beat = now;
      this.lag = Math.max(0, this.lag + (gap > 34 && gap < 500 ? 1 : -0.25));
      if (this.lag > 12) { this.lag = 0; this.cb.onSlow?.(); }
      let f = Math.floor(this.f0 + ((performance.now() - this.t0) / 1000) * p.fps);
      const total = totalFrames(p), lp = this.loop(p, total);
      if (lp && f >= lp[1]) { f = lp[0]; this.t0 = performance.now(); this.f0 = f; this.jump = true; }
      if (f !== this.frame) { this.frame = this.recording ? f : Math.min(f, Math.max(0, total - 1)); this.cb.onFrame(this.frame); }
      if (f >= total && !this.recording) this.pause();
    }
    if (!this.playing && !this.stale) return;
    this.stale = false;
    if (this.scrub || this.stepping) this.grab();
    this.sync(p);
    this.draw(p);
    this.jump = false;
  }

  sync(p) {
    const f = this.frame, near = new Set(), runs = this.runMap(p), plan = new Map();
    const wait = [];
    for (const c of p.clips) {
      const m = c.mediaId && !p.hidden.includes(c.layer) && c.start - f < AHEAD * p.fps && mediaOf(p, c);
      if (!m || m.kind === 'image' || m.missing || m.preparing || this.bad.has(m.id)) continue;
      const on = c.start <= f && endOf(c) + extOf(p, c) > f;
      const soon = this.playing && c.start > f && c.start - f < AHEAD * p.fps;
      const id = runs.get(c.id).id;
      if (on) plan.set(id, [c, m, on]); else if (soon) wait.push([id, c, m]);
    }
    // 先の準備は近いものから 4 つまで
    for (const [id, c, m] of wait.sort((x, y) => x[1].start - y[1].start).filter(([id]) => !plan.has(id)).slice(0, 4)) if (!plan.has(id)) plan.set(id, [c, m, false]);
    const used = new Set(); this.stepping = false;
    for (const [id, [c, m, on]] of plan) {
      if (this.playing && !audible(c) && m.kind === 'audio') continue; // 鳴らせない速さ
      if (this.playing && steps(c, m)) { this.step(p, id, c, m, on, used, near); continue; }
      near.add(id);
      if (!this.playing && m.kind === 'audio') { this.pool.get(id)?.el.pause(); continue; }
      if (!this.playing && on && m.kind === 'video' && (this.lights.has(m.id) || this.sketch(m)) && !used.has(m.id)) {
        used.add(m.id);
        const L = this.lite(m), t = Math.min(m.duration - 0.01, srcTime(p, c, f - c.start) + LATE / Math.max(p.fps, m.fps || 0));
        L.goal = t;
        if (!L.el.seeking && (L.want !== t || L.clip !== id)) { L.want = t; L.clip = id; L.el.currentTime = t; }
        if (this.scrub) { const k = this.pool.get(id); if (k && !k.el.paused) k.el.pause(); continue; } // 動かしている間は、重いほうには触らない
      }
      const it = this.item(id, m), { el, gain } = it;
      if (on && this.playing) this.run(it, p, c, m);
      else {
        gain.gain.value = 0;
        if (!el.paused) el.pause();
        // フレームのほぼ真ん中（ちょうど半分だと、1.5 倍などでコマの境目に当たる）を指して、丸め誤差で前のコマが出るのを防ぐ
        const t = Math.min(m.duration - 0.01, on ? srcTime(p, c, f - c.start) + LATE / Math.max(p.fps, m.fps || 0) : c.in + 0.25 / p.fps);
        it.goal = t;
        if (it.want !== t && !el.seeking) { it.want = t; el.currentTime = t; }
      }
    }
    // 使わなくなったものも、行き来が速くなるように少しだけ残す
    let spare = this.playing ? 0 : 4;
    for (const [id, it] of [...this.pool].reverse()) {
      if (near.has(id)) continue;
      if (spare-- > 0 && !this.bad.has(it.m) && !p.media.find((m) => m.id === it.m)?.preparing) { if (!it.el.paused) it.el.pause(); it.gain.gain.value = 0; } else this.drop(id);
    }
  }

  // 要素をふつうに再生する
  run(it, p, c, m) {
    const { el, gain } = it, at = this.frame - c.start, speed = speedAt(c, at), t = srcTime(p, c, at);
    gain.gain.value = gainAt(p, c, at);
    // 速度カーブでは速さが変わり続けるので、ずれたぶんを少しずつ取り戻しながら進める
    const rate = c.curve ? Math.min(16, Math.max(1 / 16, speed * Math.min(1.3, Math.max(0.7, 1 + ((t - el.currentTime) * 3) / speed)))) : speed;
    if (el.playbackRate !== rate) el.playbackRate = rate;
    if (t > m.duration - 0.05) { if (!el.paused) el.pause(); } // 素材の終わりを越えたら最後のコマで止める
    else if (el.paused) {
      if (Math.abs(el.currentTime - t) > 0.04 * Math.max(1, speed)) el.currentTime = t;
      el.play().catch(() => {});
    } else if (!el.seeking && (this.jump || Math.abs(el.currentTime - t) > 0.2 * Math.max(1, speed))) el.currentTime = t;
    it.want = -1;
  }
  // コマ送りで見せる。速いときは軽い動画、遅いときや軽い動画がまだないときは元の動画
  step(p, id, c, m, on, used, near) {
    this.stepping = true;
    const at = on ? this.frame - c.start : 0, fps = m.fps || 30;
    const light = speedAt(c, at) > 1 && this.lights.has(m.id) && !used.has(m.id);
    if (light) used.add(m.id); else near.add(id);
    const o = light ? this.lite(m) : this.item(id, m);
    if (light && !o.still && this.pool.has(id)) { near.add(id); this.pool.get(id).el.pause(); this.pool.get(id).gain.gain.value = 0; } // 軽い動画の最初の絵が出るまで、元の動画の絵でつなぐ
    if (!o.el.paused) o.el.pause();
    if (o.gain) o.gain.gain.value = 0;
    // 素材のコマが変わるときだけ頭出しする
    const t = Math.max(0, Math.min(m.duration - 0.01, (Math.floor(srcTime(p, c, at) * fps + 1e-4) + 0.5) / fps));
    o.goal = t;
    if (!o.el.seeking && (o.want !== t || o.clip !== id)) { o.want = t; o.clip = id; o.el.currentTime = t; }
  }

  // クリップの終わり際は、動画がわずかに先へ進んでカットしたコマが映ることがある。そのときは直前の絵を使う
  picture(c, p) {
    const end = this.runMap(p).get(c.id).last, it = this.el(c, p), last = endOf(end) + extOf(p, end), left = last - this.frame;
    if (!this.playing || left > p.fps * 0.25) return it.el;
    // ブラウザは次の画面更新に向けて 1 コマほど先の絵を渡すことがあるので、少し早めに切り替える
    const limit = srcTime(p, c, last - c.start) - 0.04 * speedAt(end, last - end.start);
    if (it.shown < limit && it.el.currentTime < limit) {
      it.hold ||= new OffscreenCanvas(this.cv.width, this.cv.height);
      it.hold.getContext('2d').drawImage(it.el, 0, 0, it.hold.width, it.hold.height);
      it.held = true;
      return it.el;
    }
    return it.held ? it.hold : it.el;
  }

  // いま出ているコマを、書き出しと同じ大きさで描く。clear なら背景は透明のまま
  still(clear) { const p = this.project(), s = new OffscreenCanvas(p.width, p.height), g = s.getContext('2d'); g.bare = clear; renderFrame(g, p, this.frame, 1, this.pic, false); return s; }

  draw(p) {
    const { cv, g } = this, f = this.frame, pics = new Map(); let rough = false;
    for (const { c } of flat(itemsAt(p, f))) {
      const k = kindOf(p, c), m = mediaOf(p, c);
      if (k === 'flip') { let wait = false; for (const q of picsOf(p, c)) if (!this.image(q).complete) wait = true; if (wait && !this.playing) return; continue; } // 切り替わったときに待たないよう、全部の絵を先に読む
      if (!['video', 'image'].includes(k) || m.preparing || this.bad.has(m.id)) continue;
      if (m.psd) {
        if (psdOf(m)) continue;
        loadPsd(m).then(() => { this.stale = true; }, () => { this.bad.add(m.id); this.cb.onError(m); });
        if (!this.playing) return; continue;
      }
      if (k === 'video' && !this.playing) {
        const id = this.runMap(p).get(c.id)?.id, it = this.pool.get(id), L = this.lites.get(m.id)?.clip === id && (this.lights.has(m.id) || this.sketch(m)) ? this.lites.get(m.id) : null;
        if (ready(it) && !(this.scrub && L)) { pics.set(c.id, it.el); continue; }
        rough = true;
        const pic = ready(L) ? L.el : this.scrub && [L, it].find((o) => o?.still && o.stillClip === id)?.still;
        if (!pic) return; // まだ何もないときは、前の絵を残す
        pics.set(c.id, pic); continue;
      }
      if (k === 'video' && steps(c, m)) {
        const id = this.runMap(p).get(c.id)?.id, L = this.lites.get(m.id), o = speedAt(c, f - c.start) > 1 && L?.clip === id ? L : this.pool.get(id), main = this.pool.get(id), pic = ready(o) ? o.el : o?.still ?? (main?.el.readyState >= 2 ? main.el : null);
        if (pic) pics.set(c.id, pic);
        continue;
      }
      const src = k === 'image' ? this.image(m) : this.el(c, p)?.el;
      const can = src && (k === 'image' ? src.complete && src.naturalWidth : src.readyState >= 2 && (this.playing || !src.seeking));
      if (!can) { if (!this.playing) return; const s = k === 'video' && this.el(c, p)?.still; if (s) pics.set(c.id, s); continue; } // 再生を始めた直後の頭出しの間は、写しておいた絵でつなぐ
      // 止めているときは、準備できるまで前の絵を残す
      pics.set(c.id, k === 'image' ? src : this.picture(c, p));
    }
    this.pic = (c, t) => { if (c.type !== 'flip') return pics.get(c.id); const m = picOf(p, c, t), im = m && this.image(m); return im?.complete && im.naturalWidth ? im : null; };
    renderFrame(g, p, f, cv.width / p.width, this.pic, this.playing);
    if (!rough) this.drawnFrame = f; // 正確なコマを出せたときだけ
  }
}
