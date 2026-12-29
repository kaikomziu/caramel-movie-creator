// セリフの入力欄。打って Enter で、読み上げの声と字幕がタイムラインに入る
import { readOf } from './ruby.js';
import * as M from './model.js';
const $ = (id) => document.getElementById(id);
export const PARAMS = { speed: 1, pitch: 0, inton: 1 };
export const creditsOf = (p) => [...new Set(p.clips.filter((c) => c.type === 'voice' && c.voice && c.voice.engine !== 'windows' && !p.hidden.includes(c.layer)).map((c) => `${c.voice.engineName}:${c.who}`))];

export class Voice {
  constructor(app) {
    this.app = app; this.engines = []; this.options = new Map(); this.last = null; this.busy = Promise.resolve();
    $('who').onmousedown = $('who').onfocus = () => { if (!this.options.size || Date.now() - this.at > 15000) this.load(); };
    $('who').onchange = () => this.pick();
    $('say').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); this.submit(); } };
    $('sayAdd').onclick = () => this.submit();
    this.load();
  }
  async load() {
    this.at = Date.now();
    try { this.engines = await cmc.call('voice:list'); } catch (e) { this.app.say(e.message, true); return; }
    this.fill();
  }
  // 話し手の一覧。select に入れる
  options2(sel, startable) {
    const cur = sel.value, sig = JSON.stringify(this.engines.map((e) => [e.id, e.running, e.voices.length])) + startable;
    if (sel.dataset.sig === sig) return;
    sel.dataset.sig = sig; sel.replaceChildren();
    for (const e of this.engines) {
      const g = document.createElement('optgroup'); g.label = e.label || e.name;
      if (!e.running) { if (startable) { g.append(new Option(`${e.name} を起動する`, `start|${e.id}`)); sel.append(g); } continue; }
      for (const v of e.voices) for (const s of v.styles) {
        const key = `${e.id}|${s.id}`;
        this.options.set(key, { engine: e.id, engineName: e.name, voice: s.id, who: v.name, style: s.name });
        g.append(new Option(`${v.name}（${s.name}）`, key));
      }
      sel.append(g);
    }
    if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
  }
  fill() {
    const sel = $('who');
    this.options2(sel, true);
    const want = this.last || localStorage.getItem('who');
    if (want && this.options.has(want)) sel.value = want;
    else if (sel.value.startsWith('start|')) { const first = [...sel.options].find((o) => !o.value.startsWith('start|')); if (first) sel.value = first.value; }
    this.app.voicesReady?.();
  }
  async pick() {
    const [a, id] = $('who').value.split('|');
    if (a !== 'start') { this.last = $('who').value; localStorage.setItem('who', this.last); $('say').focus(); return; }
    const e = this.engines.find((k) => k.id === id);
    $('who').disabled = true; this.app.say(`${e.name} を起動しています`);
    try { await cmc.call('voice:start', id); await this.load(); const f = [...this.options].find(([, o]) => o.engine === id); if (f) { this.last = $('who').value = f[0]; localStorage.setItem('who', this.last); } this.app.say(`${e.name} の準備ができました`); } catch (x) { this.app.say(x.message, true); this.fill(); }
    $('who').disabled = false;
  }
  async make(text, voice) { // 声を作って素材にする
    const file = await cmc.call('voice:synth', { ...PARAMS, ...voice, text });
    return { ...await cmc.call('media:probe', file), voice: true };
  }
  submit() {
    const text = $('say').value.trim(), o = this.options.get($('who').value);
    if (!text) return;
    if (!o) return this.app.say('話し手を選んでください', true);
    $('say').value = '';
    // 続けて打っても順番に入るように、前のセリフが入るのを待つ
    return this.busy = this.busy.then(() => this.add([{ text, o }])).catch((e) => { this.app.say(e.message, true); if (!$('say').value) $('say').value = text; });
  }
  paramsOf(o) { // 同じ話し手の前のセリフから、速さなどを引き継ぐ
    const c = this.app.project.clips.filter((k) => k.type === 'voice' && k.who === o.who).sort((a, b) => b.start - a.start)[0], old = c ? null : this.app.keptVoice(o.who); // なければ、ほかのプロジェクトで最後に使った設定
    return { engine: o.engine, engineName: o.engineName, voice: o.voice, ...Object.fromEntries(Object.entries(PARAMS).map(([k, d]) => [k, c?.voice?.[k] ?? old?.[k] ?? d])) };
  }
  // lines: [{ text, o }]。再生位置から順に並べ、最後の終わりへ再生位置を動かす
  async add(lines, gap = 0) {
    const { app } = this, made = [], epoch = app.epoch;
    for (const [i, { text, o }] of lines.entries()) {
      app.say(lines.length > 1 ? `声を作っています（${i + 1} / ${lines.length}）` : '声を作っています');
      const voice = this.paramsOf(o);
      made.push({ media: await this.make(text, voice), v: { text, who: o.who, voice } });
    }
    if (app.epoch !== epoch) return; // 作っている間に別のプロジェクトを開いた
    app.pause();
    let at = app.frame;
    app.edit(() => {
      const p = app.project;
      app.selection = made.map(({ media, v }) => {
        if (!p.media.some((m) => m.id === media.id)) p.media.push(media);
        const old = p.clips.filter((c) => c.type === 'voice' && c.who === v.who).sort((a, b) => b.start - a.start)[0];
        const c = M.addVoice(p, media, v, at, old ? old.layer : app.freeTop());
        at = M.endOf(c) + Math.round(gap * p.fps);
        app.loadPeaks(media);
        return c.id;
      });
    });
    app.seek(at); app.follow();
    app.say(lines.length > 1 ? `${lines.length} 個のセリフを入れました` : 'セリフを入れました');
  }
  // 文字や声の設定を変えたクリップの声を作り直す
  async remake(ids) {
    const { app } = this;
    for (const id of ids) {
      const get = () => app.project.clips.find((c) => c.id === id && c.type === 'voice'), c = get();
      if (!c) continue;
      const say = (c.yomi || readOf(c.text)).trim(), sig = JSON.stringify([say, c.voice]);
      if (!say) continue;
      app.say('声を作り直しています');
      try {
        const media = await this.make(say, c.voice), now = get();
        if (!now || JSON.stringify([(now.yomi || readOf(now.text)).trim(), now.voice]) !== sig) continue; // その間にまた変わった
        if (now.mediaId !== media.id) { M.setVoice(app.project, now, media); app.loadPeaks(media); }
        app.refresh(); app.say('声を作り直しました');
      } catch (e) { app.say(e.message, true); return; }
    }
  }
  // 台本の 1 行ごとに話し手を決める。「名前「セリフ」」「名前：セリフ」、名前がなければ前の行と同じ
  parse(text) {
    let cur = this.options.get($('who').value);
    const byName = new Map(); for (const o of this.options.values()) if (!byName.has(o.who)) byName.set(o.who, o);
    const norm = (s) => s.replace(/\s+/g, '');
    return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = /^([^「」：:]{1,20})(?:[：:]\s*(.+)|「(.+)」)$/.exec(l), name = m && norm(m[1]);
      const o = m && (name === norm(cur?.who || '') ? cur : [...byName].find(([k]) => norm(k) === name)?.[1]);
      if (o) { cur = o; return { text: m[2] || m[3], o }; }
      return { text: l, o: cur };
    });
  }
}
