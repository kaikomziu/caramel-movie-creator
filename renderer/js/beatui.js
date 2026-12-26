// 「拍（BPM）」のダイアログ。変えている間もタイムラインの線に出し、「決定」で 1 回分の変更にする
import { show, dlg } from './dialogs.js';
import * as M from './model.js';
import * as A from './anim.js';
import { BEAT0, detectBeat, beatsIn } from './beat.js';
import { spectra } from './sound.js';

const $ = (s) => dlg.querySelector(s), mod = (a, n) => ((a % n) + n) % n, r3 = (n) => Math.round(n * 1000) / 1000;
// 調べる曲。選んでいるものを優先し、なければいちばん長い音
function songOf(p, ids) {
  const l = p.clips.filter((c) => c.type !== 'voice' && M.mediaOf(p, c)?.hasAudio && !M.mediaOf(p, c).missing && !p.hidden.includes(c.layer)), score = (c) => (ids.includes(c.id) ? 1e9 : 0) + (M.kindOf(p, c) === 'audio' ? 1e8 : 0) + c.dur;
  return l.sort((a, b) => score(b) - score(a))[0] || null;
}
// 素材の中の拍を、タイムラインの拍に直す
export function toTimeline(p, c, got, per = 4) {
  const speed = c.curve ? 1 : c.speed || 1, bpm = got.bpm * speed, bar = (60 / got.bpm) * per;
  let s = got.at; while (s < (c.in || 0) - 1e-6) s += bar;
  return { bpm: Math.round(bpm * 100) / 100, at: r3((c.start + A.timeAt(p, c, s)) / p.fps) };
}

export function beatDialog({ app, player, say }) {
  const p = app.project, song = songOf(p, app.selection); app.pause(); app.begin(); p.beat = { ...BEAT0, ...p.beat };
  const b = () => app.project.beat, bar = () => (60 / b().bpm) * b().per; let ok = false, timer, taps = [];
  show(`<h2>拍（BPM）</h2><div class="body">
    <div class="field"><span>曲</span><div class="inline"><span class="grow" id="song"></span><button id="find">曲から調べる</button></div></div>
    <div class="field"><span>BPM</span><div class="inline"><input id="bpm" type="number" min="20" max="400" step="0.01"><button id="half" title="半分の速さにする">÷2</button><button id="twice" title="倍の速さにする">×2</button><button id="tap" title="曲を聞きながら、拍に合わせて 4 回以上押す">タップ</button></div></div>
    <div class="field"><span>1 拍目 (秒)</span><div class="inline"><input id="at" type="number" min="0" step="0.001"><button data-move="-0.01">−10ms</button><button data-move="0.01">＋10ms</button><button id="shift" title="小節の頭を 1 拍あとにずらす">1 拍ずらす</button><button id="here">再生位置に</button></div></div>
    <label class="field"><span>1 小節の拍</span><select id="per">${[2, 3, 4, 5, 6, 7, 8].map((n) => `<option>${n}</option>`).join('')}</select></label>
    <label class="check"><input id="lines" type="checkbox">タイムラインに拍の線を出す</label>
    <label class="check"><input id="magnet" type="checkbox">クリップとキーフレームを拍に吸い付ける（Alt を押している間は切れる）</label>
    <div class="inline"><button id="hear">▶ 拍の音を重ねて聞く</button><span id="light" class="beatlight"></span><span id="msg" role="status"></span></div>
    </div><div class="btns"><button data-close>キャンセル</button><button class="primary" id="ok">決定</button></div>`);
  $('#song').textContent = song ? M.nameOf(p, song) : '音のある素材を置くと、自動で調べられます'; $('#find').disabled = !song;
  const draw = () => { const k = b(); for (const [id, v] of [['#bpm', k.bpm], ['#at', r3(k.at)]]) if (document.activeElement !== $(id)) $(id).value = v; $('#per').value = k.per; $('#lines').checked = k.show; $('#magnet').checked = k.snap; app.live(); };
  const set = (o) => { Object.assign(b(), o); draw(); };
  const find = async () => {
    $('#find').disabled = true; $('#msg').textContent = '曲を調べています';
    try {
      const m = M.mediaOf(p, song); let d = spectra.get(m.id); if (!d) { d = await cmc.call('media:spectrum', m.path); spectra.set(m.id, d); } // 音に合わせて動かす機能と同じもの
      if (!dlg.open || app.project !== p) return;
      const got = detectBeat(d); if (!got) { $('#msg').textContent = '拍が見つかりませんでした。タップで決めてください'; return; }
      set(toTimeline(p, song, got, b().per)); $('#msg').textContent = got.sure > 0.5 ? `${b().bpm} BPM が見つかりました` : `${b().bpm} BPM のようです。音を重ねて確かめてください`;
    } catch (e) { if (dlg.open) $('#msg').textContent = `調べられません: ${e.message}`; } finally { if (dlg.open && $('#find')) $('#find').disabled = false; }
  };
  // 拍の音。曲の再生位置に合わせて、少し先の分まで予約する
  let last = -1; const stopSound = () => { clearInterval(timer); timer = 0; player.pause(); if ($('#hear')) $('#hear').textContent = '▶ 拍の音を重ねて聞く'; };
  const tick = () => {
    if (!player.playing) return stopSound();
    const ac = player.audio(), now = player.f0 + ((performance.now() - player.t0) / 1000) * p.fps, k = b();
    for (const { f, n } of beatsIn(p, Math.floor(now), Math.floor(now + p.fps * 0.12))) if (f > last) { last = f; const t = ac.currentTime + Math.max(0, (f - now) / p.fps), o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = mod(n, k.per) ? 1000 : 1600; g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.06); setTimeout(() => { const l = $('#light'); if (l) { l.classList.remove('on'); void l.offsetWidth; l.classList.add('on'); } }, Math.max(0, ((f - now) / p.fps) * 1000)); }
  };
  $('#find').onclick = find;
  $('#hear').onclick = () => { if (timer) return stopSound(); if (!M.totalFrames(p)) return; last = -1; player.play(); $('#hear').textContent = '■ 止める'; timer = setInterval(tick, 25); };
  $('#bpm').oninput = (e) => { const v = Number(e.target.value); if (v >= 20 && v <= 400) set({ bpm: v }); };
  $('#at').oninput = (e) => { const v = Number(e.target.value); if (e.target.value !== '' && v >= 0) set({ at: v }); };
  $('#half').onclick = () => { if (b().bpm >= 40) set({ bpm: b().bpm / 2 }); }; $('#twice').onclick = () => { if (b().bpm <= 200) set({ bpm: b().bpm * 2 }); };
  for (const q of dlg.querySelectorAll('[data-move]')) q.onclick = () => set({ at: r3(mod(b().at + Number(q.dataset.move), bar())) });
  $('#shift').onclick = () => set({ at: r3(mod(b().at + 60 / b().bpm, bar())) });
  $('#here').onclick = () => set({ at: r3(app.frame / p.fps) });
  $('#tap').onpointerdown = () => { // 聞きながら押していれば、1 拍目の場所も合わせる
    const now = performance.now(), sec = player.playing ? (player.f0 + ((now - player.t0) / 1000) * p.fps) / p.fps : null; if (taps.length && now - taps.at(-1).now > 2000) taps = []; taps.push({ now, sec });
    if (taps.length < 4) { $('#msg').textContent = `あと ${4 - taps.length} 回`; return; }
    const n = taps.length, mx = (n - 1) / 2, my = taps.reduce((s, q) => s + q.now, 0) / n, k = taps.reduce((s, q, i) => s + (i - mx) * (q.now - my), 0) / taps.reduce((s, q, i) => s + (i - mx) ** 2, 0), bpm = Math.round(600000 / k) / 10;
    if (bpm < 20 || bpm > 400) return; const o = { bpm }; if (taps.every((q) => q.sec !== null)) { const one = 60 / bpm, first = taps.reduce((s, q, i) => s + q.sec - i * one, 0) / n; o.at = r3(mod(first, one * b().per)); } set(o); $('#msg').textContent = `${bpm} BPM`;
  };
  $('#per').onchange = (e) => set({ per: Number(e.target.value) }); $('#lines').onchange = (e) => set({ show: e.target.checked }); $('#magnet').onchange = (e) => set({ snap: e.target.checked });
  $('#ok').onclick = () => { ok = true; dlg.close(); };
  dlg.addEventListener('close', () => { stopSound(); if (app.project !== p) return; if (ok) { app.commit(); say(`拍を ${p.beat.bpm} BPM に決めました`); } else app.rollback(); }, { once: true });
  const first = !JSON.parse(app.pending).beat; draw(); if (song && first) find();
}
