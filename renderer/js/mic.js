// マイクで録音して、再生位置に置く
import * as M from './model.js';
import { show, dlg } from './dialogs.js';
const $ = (id) => document.getElementById(id), q = (s) => dlg.querySelector(s);
const OPT = () => { try { return { dev: '', hear: true, count: true, ...JSON.parse(localStorage.getItem('mic') || '{}') }; } catch { return { dev: '', hear: true, count: true }; } };

export async function micDialog({ app, say, player, timeline, importFiles, edit, freeTop }) {
  player.pause(); const o = OPT(); let stream = null, ac = null, meter = 0, go = false;
  const ask = async () => { stop(); stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: o.dev ? { exact: o.dev } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); };
  const stop = () => { for (const t of stream?.getTracks() || []) t.stop(); stream = null; };
  const why = (e) => ({ NotFoundError: 'マイクが見つかりません。つないでからもう一度開いてください', NotAllowedError: 'マイクを使えません。Windows の「設定 → プライバシーとセキュリティ → マイク」で許可してください', NotReadableError: 'マイクをほかのソフトが使っています' }[e.name] || `マイクを使えません: ${e.message}`);
  show(`<h2>マイクで録音</h2><div class="body"><label class="field"><span>マイク</span><select id="mdev"></select></label>
    <div class="field"><span>音の大きさ</span><div class="lvl"><i id="mlv"></i></div></div>
    <label class="check"><input id="mhear" type="checkbox" ${o.hear ? 'checked' : ''}>録音中に、ほかの音も鳴らす（ヘッドホンを使ってください）</label>
    <label class="check"><input id="mcount" type="checkbox" ${o.count ? 'checked' : ''}>3 秒数えてから始める</label>
    <p class="note">再生位置から映像を流しながら録り、止めるとその場所に置きます。</p><div class="err" id="mer"></div></div>
    <div class="btns"><button data-close>閉じる</button><button class="primary" id="mgo" disabled>録音を始める</button></div>`);
  const open = async () => {
    q('#mgo').disabled = true; q('#mer').textContent = '';
    try { await ask().catch((e) => { if (!o.dev) throw e; o.dev = ''; return ask(); }); } catch (e) { q('#mer').textContent = why(e); return; }
    if (!dlg.open || !q('#mdev')) return stop(); // 待っている間に閉じた
    const l = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'), now = stream.getAudioTracks()[0].getSettings().deviceId;
    q('#mdev').replaceChildren(...l.map((d, i) => new Option(d.label || `マイク ${i + 1}`, d.deviceId, false, d.deviceId === now)));
    ac ||= new AudioContext(); const an = ac.createAnalyser(), b = new Float32Array(an.fftSize); ac.createMediaStreamSource(stream).connect(an); cancelAnimationFrame(meter);
    const draw = () => { const i = q('#mlv'); if (!i) return; an.getFloatTimeDomainData(b); let m = 0; for (const v of b) m = Math.max(m, Math.abs(v)); i.style.width = `${Math.max(0, Math.min(100, 100 + (20 * Math.log10(m + 1e-5) * 100) / 60))}%`; i.classList.toggle('hot', m > 0.98); meter = requestAnimationFrame(draw); }; draw();
    q('#mgo').disabled = false;
  };
  q('#mdev').onchange = (e) => { o.dev = e.target.value; open(); };
  q('#mhear').onchange = (e) => { o.hear = e.target.checked; }; q('#mcount').onchange = (e) => { o.count = e.target.checked; };
  q('#mgo').onclick = () => { go = true; dlg.close(); };
  dlg.addEventListener('close', () => { cancelAnimationFrame(meter); ac?.close(); localStorage.setItem('mic', JSON.stringify(o)); if (go) record().catch((e) => { end(); say(`録音できませんでした: ${e.message}`, true); }); else stop(); }, { once: true });
  await open();

  const bar = $('recBar');
  function end() { stop(); player.recording = false; player.setVolume(Number($('vol').value) / 100); player.pause(); bar.hidden = true; app.rec = null; }
  async function record() {
    const start = player.frame, project = app.project; let keep = true, over = false, finish; const done = new Promise((r) => { finish = r; });
    app.rec = { stop(ok) { if (over) return; over = true; keep = ok; finish(); } }; bar.hidden = false; $('recStop').onclick = () => app.rec?.stop(true); $('recDrop').onclick = () => app.rec?.stop(false);
    for (let n = o.count ? 3 : 0; n > 0 && !over; n--) { $('recText').textContent = `${n}`; await Promise.race([done, new Promise((r) => setTimeout(r, 1000))]); }
    if (over) { end(); return say('録音をやめました'); }
    const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 256000 }), parts = []; rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    const on = new Promise((r) => { rec.onstart = () => r(performance.now()); }), off = new Promise((r) => { rec.onstop = r; });
    rec.start(1000); const t = await on, late = stream.getAudioTracks()[0].getSettings().latency || 0;
    if (!o.hear) player.setVolume(0);
    player.recording = true; player.seek(start); player.play(); const lead = Math.max(0, (player.t0 - t) / 1000 + late); // 録音が始まってから、映像が動きだすまで
    const tick = setInterval(() => { $('recText').textContent = `録音中 ${M.timecode(player.frame - start, project.fps)}`; }, 100); stream.getAudioTracks()[0].onended = () => app.rec?.stop(true); // 途中でマイクが抜けたとき
    await done; clearInterval(tick); const last = player.frame; rec.stop(); await off; end();
    if (!keep || last <= start) { player.seek(start); return say('録音をやめました'); }
    const f = await cmc.call('mic:save', new Uint8Array(await new Blob(parts).arrayBuffer())), [m] = await importFiles([f]); if (!m) return;
    if (app.project !== project && !app.project.clips.length && project.clips.length) return say(`録音は ${f} に保存しました`);
    const c = edit(() => { const c = M.addClip(app.project, m, start, Math.max(1, freeTop())); c.mic = true; c.in = Math.min(lead, Math.max(0, m.duration - 0.05)); c.dur = Math.max(1, Math.min(last - start, M.maxDur(app.project, c))); return c; });
    app.select([c.id]); player.seek(start); timeline.follow(); say('録音を置きました。「声のときに曲を下げる」にも使えます。ファイルはミュージックの CaramelMovieCreator にあります');
  }
}
