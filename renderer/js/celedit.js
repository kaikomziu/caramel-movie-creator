// コマ描き。プレビューの上に描き、下の帯でコマを並べる。線のデータは cels.js
import * as M from './model.js';
import { boxOf } from './compositor.js';
import { apply, celAt, celImage, celsLength, drawFrames, live, packPoints, render, withCel } from './cels.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const TOOLS = { p: ['ペン', 'b'], b: ['うしろに描く', 'h'], f: ['塗りつぶし', 'f'], e: ['消しゴム', 'e'], i: ['色を取る', 'i'] };
const ONION = { 0: 'なし', 1: '前の 1 コマ', 2: '前の 2 コマ', 3: '前と後ろ' };

export class CelEdit {
  constructor(app) {
    this.app = app; this.tool = 'p'; this.color = '#2b211b'; this.size = { p: 8, b: 40, e: 40 }; this.onion = 1; this.used = ['#2b211b', '#ffffff', '#d68534', '#ffd9b8', '#f08aa0', '#6b93bd']; this.id = null;
    this.bar = $('celBar'); this.build();
  }
  get on() { return !!this.id; }
  clip() { return this.app.project.clips.find((c) => c.id === this.id); }
  // いま映っているコマ。再生位置がクリップの外なら -1
  index() { const c = this.clip(), t = this.app.frame - c.start; return t >= 0 && t < c.dur ? celAt(this.app.project, c, t) : -1; }
  start(id) {
    this.id = id; const c = this.clip(), { project: p, frame: f } = this.app;
    if (!this.begun) { this.begun = true; if (!p.clips.some((k) => k.id !== id && k.start <= f && M.endOf(k) > f && !['audio', 'camera', 'adjust'].includes(M.kindOf(p, k)))) this.color = '#ffffff'; } // 何も置いていない黒い画面では、白で始める
    this.app.pause(); this.app.selection = [id]; if (this.index() < 0) this.app.seek(c.start);
    this.bar.hidden = false; $('over').style.cursor = 'none'; this.app.refresh(); this.app.say('プレビューの上に描けます。N で次のコマ、Esc か「終わる」でやめます');
  }
  stop() { if (!this.on) return; this.cancel(); this.id = null; this.bar.hidden = true; $('over').style.cursor = ''; this.app.refresh(); }

  build() {
    const btn = (t, title, fn, id) => { const b = el('button', '', t); b.type = 'button'; b.title = title; if (id) b.dataset.cel = id; b.onclick = () => { b.blur(); fn(); this.draw(); }; return b; };
    this.tools = Object.entries(TOOLS).map(([k, [n, key]]) => { const b = btn(n, `${n} (${key.toUpperCase()})`, () => { this.tool = k; }, k); return b; });
    this.pick = el('input'); this.pick.type = 'color'; this.pick.setAttribute('aria-label', '描く色'); this.pick.oninput = () => { this.color = this.pick.value; }; this.pick.onchange = () => { this.keep(); this.draw(); this.pick.blur(); };
    this.chips = el('span', 'chips');
    this.width = el('input'); Object.assign(this.width, { type: 'range', min: 1, max: 200, step: 1, title: '太さ ( [ と ] )' }); this.width.setAttribute('aria-label', '太さ'); this.width.oninput = () => { this.size[this.key4()] = Number(this.width.value); this.draw(); }; this.width.onchange = () => this.width.blur(); this.wn = el('output');
    this.skin = el('select'); this.skin.title = '透かして見せるコマ'; this.skin.setAttribute('aria-label', '透かし'); this.skin.append(...Object.entries(ONION).map(([v, t]) => new Option(`透かし: ${t}`, v))); this.skin.onchange = () => { this.onion = Number(this.skin.value); this.skin.blur(); this.app.touch(); };
    const top = el('div', 'celrow'); top.append(...this.tools, this.pick, this.chips, this.width, this.wn, this.skin, el('span', 'grow'), btn('終わる', '描くのをやめる (Esc)', () => this.stop(), 'end'));
    this.strip = el('div', 'celstrip');
    this.hold = el('input'); Object.assign(this.hold, { type: 'number', min: 1, max: 99, step: 1, title: 'このコマを何コマぶん見せるか' }); this.hold.dataset.cel = 'hold'; this.hold.setAttribute('aria-label', 'このコマの長さ'); this.hold.onchange = () => { const v = Math.min(99, Math.max(1, Math.round(Number(this.hold.value) || 1))); this.change((c, i) => { c.cels = withCel(c.cels, i, { ...c.cels[i], n: v }); return i; }); this.hold.blur(); };
    this.rate = el('select'); this.rate.title = '1 秒に見せるコマの数'; this.rate.dataset.cel = 'rate'; this.rate.setAttribute('aria-label', '1 秒のコマ数'); this.rate.onchange = () => { const v = Number(this.rate.value); this.rate.blur(); this.change((c, i) => { c.drFps = v; return i; }); };
    const low = el('div', 'celrow');
    low.append(btn('◀', '前のコマ (,)', () => this.go(-1), 'prev'), btn('▶', '次のコマ (.)', () => this.go(1), 'next'), this.strip, btn('＋', '次に新しいコマを足す (N)', () => this.add(), 'add'), btn('複製', 'このコマを写して足す (D)', () => this.add(true), 'copy'), btn('←', 'このコマを前へ', () => this.shift(-1), 'left'), btn('→', 'このコマを後ろへ', () => this.shift(1), 'right'), btn('白紙に', 'このコマの絵を全部消す', () => this.change((c, i) => { c.cels = withCel(c.cels, i, { ...c.cels[i], s: [] }); return i; }), 'clear'), btn('消す', 'このコマをなくす', () => this.remove(), 'del'), el('span', '', '長さ'), this.hold, this.rate, btn('再生', '描いたものを動かして見る', () => this.play(), 'play'));
    this.bar.append(top, low);
  }
  key4() { return this.size[this.tool] ? this.tool : 'p'; }
  keep() { this.used = [this.color, ...this.used.filter((c) => c !== this.color)].slice(0, 8); }

  // fn(クリップ, いまのコマ) はコマの並びを変え、次に見せる番号を返す。全部のコマが入るようにクリップも延ばす
  change(fn) {
    const { app } = this, i = this.index(); if (i < 0) { app.say('再生位置を、描くクリップの中に合わせてください'); return; }
    app.pause(); let to = i;
    app.edit(() => { const p = app.project, c = this.clip(), whole = c.dur >= drawFrames(p, c); to = fn(c, i) ?? i; const want = drawFrames(p, c) - (c.lead || 0); if (whole && c.dur < want) c.dur = Math.max(c.dur, Math.min(want, ...p.clips.filter((k) => k.id !== c.id && k.layer === c.layer && k.start >= M.endOf(c)).map((k) => k.start - c.start))); });
    this.show(to);
  }
  // i 番目のコマが映るところへ再生位置を動かす。いまの 1 周の中を先に探す
  show(i) {
    const { app } = this, p = app.project, c = this.clip(), turn = drawFrames(p, c), lead = c.lead || 0, now = Math.max(0, app.frame - c.start), from = Math.max(0, Math.floor((now + lead) / turn) * turn - lead);
    for (const a of [from, 0]) for (let t = a; t < c.dur; t++) if (celAt(p, c, t) === i) { app.seek(c.start + t); this.draw(); return true; }
    app.say('そのコマは、クリップの長さに入りきっていません。クリップの右端を延ばしてください'); return false;
  }
  go(d) { const c = this.clip(), i = this.index(); this.app.pause(); this.show(i < 0 ? 0 : (i + d + c.cels.length) % c.cels.length); }
  add(same) { this.change((c, i) => { const k = c.cels[i]; c.cels = c.cels.toSpliced(i + 1, 0, same ? { ...k, s: [...k.s] } : { n: k.n || 1, s: [] }); return i + 1; }); }
  remove() { this.change((c, i) => { c.cels = c.cels.length > 1 ? c.cels.toSpliced(i, 1) : [{ n: 1, s: [] }]; return Math.min(i, c.cels.length - 1); }); }
  shift(d) { this.change((c, i) => { const j = i + d; if (j < 0 || j >= c.cels.length) return i; const a = [...c.cels]; [a[i], a[j]] = [a[j], a[i]]; c.cels = a; return j; }); }
  play() { const { app } = this, c = this.clip(); if (app.playing) return app.pause(); app.peek(c.start, Math.min(M.endOf(c) - 1, c.start + Math.max(app.project.fps * 2, drawFrames(app.project, c)))); }
  // 描いている間だけのキー
  key(k) {
    const t = Object.keys(TOOLS).find((q) => TOOLS[q][1] === k);
    if (t) this.tool = t; else if (k === 'n') this.add(); else if (k === 'd') this.add(true); else if (k === ',') this.go(-1); else if (k === '.') this.go(1);
    else if (k === '[' || k === ']') { const id = this.key4(), v = this.size[id]; this.size[id] = Math.min(200, Math.max(1, Math.round(k === ']' ? v * 1.2 + 1 : v / 1.2 - 1))); } else return false;
    this.draw(); this.app.touch(); return true;
  }

  // 絵の座標 → 画面（プロジェクトの px）
  matrix() { const { app } = this, c = this.clip(), b = boxOf(app.project, c, app.frame - c.start); return app.outerOf(c).translate(b.x, b.y).rotate((b.rot * 180) / Math.PI).scale((b.w / c.cw) * (c.flipH ? -1 : 1), (b.h / c.ch) * (c.flipV ? -1 : 1)).translate(-c.cw / 2, -c.ch / 2); }
  into([x, y]) { const q = this.stroke?.m || this.matrix().inverse(), a = q.transformPoint({ x, y }); return [a.x, a.y]; }
  down(e, at) {
    if (e.button) return; const { app } = this; if (app.playing) app.pause();
    const c = this.clip(), i = this.index(); if (i < 0) return app.say('再生位置を、描くクリップの中に合わせてください'); if (app.project.hidden.includes(c.layer)) return app.say('このレイヤーは隠れています。レイヤー名を押すと出ます', true);
    const m = this.matrix().inverse(), a = m.transformPoint({ x: at[0], y: at[1] }), cel = c.cels[i], tool = e.altKey ? 'i' : this.tool;
    if (tool === 'i') { const s = $('screen'), [r, g, b] = s.getContext('2d').getImageData(Math.floor((at[0] / app.project.width) * s.width), Math.floor((at[1] / app.project.height) * s.height), 1, 1).data; this.color = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`; this.keep(); if (this.tool === 'i') this.tool = 'p'; return this.draw(); }
    if (tool === 'f') { if (a.x < 0 || a.y < 0 || a.x >= c.cw || a.y >= c.ch) return; this.keep(); return this.push(i, `f|${this.color}||${Math.round(a.x)},${Math.round(a.y)}`); }
    // 引いている間は、いままでの絵を 1 枚にしておき、その上に線だけを描き足して見せる
    const base = render(c.cw, c.ch, cel.s), top = new OffscreenCanvas(base.canvas.width, base.canvas.height), g = top.getContext('2d'); g.scaleK = base.scaleK;
    this.stroke = { m, i, tool, base: base.canvas, g, pts: [[a.x, a.y, this.press(e)]] }; app.busyInk(true); $('over').setPointerCapture(e.pointerId); live.cel = cel; live.img = top; this.paint();
  }
  press(e) { return e.pointerType === 'pen' && this.tool !== 'e' ? Math.max(4, Math.round(Math.min(1, e.pressure * 1.25) * 100)) : 100; }
  line() { const { tool, pts } = this.stroke; return `${tool}|${tool === 'e' ? '' : this.color}|${this.size[tool]}|${packPoints(pts)}`; }
  paint() { const { g, base } = this.stroke; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, base.width, base.height); g.drawImage(base, 0, 0); apply(g, this.line()); this.app.redrawOnly(); }
  move(e, at) {
    this.mouse = at; const s = this.stroke;
    if (s) { const c = this.clip(), far = Math.max(1, c.cw / 900); for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const [x, y] = this.into(this.app.ptOf(q)), l = s.pts.at(-1); if (Math.hypot(x - l[0], y - l[1]) >= far) s.pts.push([x, y, this.press(q)]); } this.paint(); }
    this.app.redrawOver();
  }
  up() { const s = this.stroke; if (!s) return; const line = this.line(); this.end(); if (s.tool !== 'e') this.keep(); this.push(s.i, line); }
  end() { this.stroke = null; live.cel = live.img = null; this.app.busyInk(false); }
  cancel() { if (!this.stroke) return false; this.end(); this.app.touch(); return true; }
  push(i, line) { this.app.edit(() => { const c = this.clip(); c.cels = withCel(c.cels, i, { ...c.cels[i], s: [...c.cels[i].s, line] }); }); }

  // プレビューに重ねる、前後のコマの透かしと、筆の大きさの丸
  over(g, S, k) {
    const c = this.clip(), i = this.index(); if (this.app.playing || i < 0) return;
    const m = this.matrix(), [ox, oy] = S, n = c.cels.length, list = n < 2 || !this.onion ? [] : [[i - 1, 0.3, '#e0483a'], ...(this.onion === 2 ? [[i - 2, 0.16, '#e0483a']] : []), ...(this.onion === 3 ? [[i + 1, 0.25, '#3a7be0']] : [])].filter(([j]) => j >= 0 && j < n);
    g.save(); g.transform(k, 0, 0, k, ox, oy); g.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    for (const [j, a, col] of list) { g.globalAlpha = a; g.drawImage(this.tint(c, c.cels[j], col), 0, 0, c.cw, c.ch); }
    g.globalAlpha = 1; g.strokeStyle = '#d9826a'; g.lineWidth = 1.5 / (k * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1); g.strokeRect(0, 0, c.cw, c.ch); g.restore();
    if (this.mouse) { const x = ox + this.mouse[0] * k, y = oy + this.mouse[1] * k, r = this.tool === 'f' || this.tool === 'i' ? 5 : Math.max(2, (this.size[this.tool] / 2) * k * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c))); for (const [w, s] of [[3, '#0008'], [1, '#fff']]) { g.lineWidth = w; g.strokeStyle = s; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); } }
  }
  // 透かす絵。動いているところがわかるように、元の色に少し色を足す
  tint(c, cel, col) { const key = cel.s, h = this.tints ||= new WeakMap(), o = h.get(key); if (o?.col === col) return o.cv; const im = celImage(c, cel), cv = new OffscreenCanvas(im.width, im.height), g = cv.getContext('2d'); g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.55; g.fillStyle = col; g.fillRect(0, 0, cv.width, cv.height); h.set(key, { col, cv }); return cv; }
  draw() {
    if (!this.on) return; const c = this.clip(), p = this.app.project; if (!c || !this.app.selection.includes(c.id)) return this.stop();
    const i = this.index(), size = this.size[this.key4()];
    for (const b of this.tools) b.classList.toggle('on', b.dataset.cel === this.tool); this.pick.value = this.color; this.width.value = size; this.wn.textContent = `${size}px`; this.width.disabled = this.tool === 'f' || this.tool === 'i'; this.skin.value = this.onion;
    const cs = this.used.join(); if (this.chips.dataset.sig !== cs) { this.chips.dataset.sig = cs; this.chips.replaceChildren(...this.used.map((v) => { const b = el('button', 'chip'); b.type = 'button'; b.style.background = v; b.title = v; b.onclick = () => { this.color = v; if (this.tool === 'e' || this.tool === 'i') this.tool = 'p'; b.blur(); this.draw(); }; return b; })); }
    const rates = [4, 6, 8, 10, 12, 15, 24, 30, 60].filter((n) => n <= p.fps), rs = `${rates}|${c.drFps}`; if (this.rate.dataset.sig !== rs) { this.rate.dataset.sig = rs; if (!rates.includes(c.drFps)) rates.push(c.drFps); this.rate.replaceChildren(...rates.map((n) => new Option(`1 秒に ${n} コマ`, n))); } this.rate.value = c.drFps;
    if (document.activeElement !== this.hold) this.hold.value = c.cels[Math.max(0, i)].n || 1; this.hold.disabled = i < 0;
    // 変わったコマの小さな絵だけを描き直す
    const olds = [...this.strip.children];
    c.cels.forEach((cel, j) => {
      let b = olds[j]; if (!b) { b = el('button', 'celthumb'); b.type = 'button'; const cv = el('canvas'); cv.width = 72; cv.height = Math.max(20, Math.round((72 * c.ch) / c.cw)); b.append(cv, el('i')); b.onclick = () => { b.blur(); this.app.pause(); this.show(j); }; this.strip.append(b); }
      b.title = `${j + 1} コマ目`; b.lastChild.textContent = `${j + 1}${cel.n > 1 ? ` ×${cel.n}` : ''}`; b.classList.toggle('on', j === i);
      if (b.cel !== cel.s) { b.cel = cel.s; const cv = b.firstChild, g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); g.imageSmoothingQuality = 'high'; g.drawImage(celImage(c, cel), 0, 0, cv.width, cv.height); }
    });
    for (const b of olds.slice(c.cels.length)) b.remove();
    if (i !== this.seen) { this.seen = i; this.strip.children[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
}
export { celsLength };
