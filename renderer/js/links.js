// 「連携」メニューの画面。計算は srt.js・aviutl.js・fcpxml.js・items.js、外とのやりとりは src/linkhub.js
import * as M from './model.js';
import { toSrt, fromSrt, subsOf, langsOf } from './srt.js';
import { LANGS } from './trans.js';
import { toAviutl, fromAviutl } from './aviutl.js';
import { toFcpxml, fromFcpxml } from './fcpxml.js';
import { placeItems, fitFps } from './items.js';
import { linesOf, sizeOf } from './compositor.js';
import { show, dlg } from './dialogs.js';
import { makeTools } from './ai.js';

const $ = (s) => dlg.querySelector(s), base = (f) => f.split(/[\\/]/).pop();
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const fail = (e) => { const b = $('#er'); if (b) b.textContent = e?.message || ''; };
const NAMES = { aviutl: 'AviUtl2', fcpxml: 'FCPXML', srt: '字幕' };
export const isLink = (f) => /\.(srt|vtt|aup2|object|fcpxmld?)$/i.test(f);
const kindOfFile = (f) => (/\.(srt|vtt)$/i.test(f) ? 'srt' : /\.(aup2|object)$/i.test(f) ? 'aviutl' : 'fcpxml');
// 移せなかったものの一覧
function lostList(title, list) { const d = el('div'); d.append(el('b', '', title)); const u = el('ul', 'lost'); u.append(...list.map((t) => el('li', '', t))); d.append(u); return d; }

// 翻訳があるときに、書き出す字幕を選ぶ
const pickLang = (l) => new Promise((done) => {
  show('<h2>字幕を書き出す</h2><div class="body"><label class="field"><span>書き出す字幕</span><select id="lg"></select></label></div><div class="btns"><button data-close>やめる</button><button class="primary" id="ok">次へ</button></div>');
  $('#lg').append(...l.map((k) => new Option(k ? LANGS[k] || k : '元の字幕', k))); let got = null; $('#ok').onclick = () => { got = $('#lg').value; dlg.close(); }; dlg.addEventListener('close', () => done(got), { once: true });
});

// h: { app, say, edit, importFiles, replaceProject, okToDiscard, nameOf, layout, fit, renewMedia, selected, settle, canvas, undo, busy }
export function initLinks(h) {
  const { app, say } = h; let apps = [], obs = { state: 'off' };

  // ---- 書き出し
  async function exportTo(kind) {
    app.pause(); const p = app.project;
    const some = kind === 'srt' ? langsOf(p) : [], can = subsOf(p).length ? ['', ...some] : some;
    if (kind === 'srt' ? !can.length : !p.clips.length) return say(kind === 'srt' ? '書き出す字幕がありません' : 'タイムラインに何もありません', true);
    const lang = can.length > 1 ? await pickLang(can) : can[0] || ''; if (lang === null) return;
    const file = await cmc.call('link:where', kind, h.nameOf() + (lang && `.${lang}`)); if (!file) return;
    const r = kind === 'srt' ? { text: toSrt(p, lang), lost: [] } : kind === 'aviutl' ? toAviutl(p, { project: /\.aup2$/i.test(file), linesOf, sizeOf: (c, t) => sizeOf(p, c, t) }) : toFcpxml(p, h.nameOf(), (c, t) => sizeOf(p, c, t));
    await cmc.call('link:write', file, r.text); say(`${base(file)} に書き出しました`);
    if (kind === 'srt') return;
    show(`<h2>${NAMES[kind]} に書き出しました</h2><div class="body"><p id="tx" style="margin-top:0"></p><div id="ls"></div></div><div class="btns"><button id="rv">フォルダを開く</button><button class="primary" data-close>閉じる</button></div>`);
    $('#tx').textContent = `${base(file)}。${kind === 'fcpxml' ? 'DaVinci Resolve では「ファイル → 読み込み → タイムライン」で開きます。' : /\.aup2$/i.test(file) ? 'AviUtl2 の「ファイル → プロジェクトを開く」で開きます。' : 'AviUtl2 のタイムラインにドラッグすると入ります。画面の大きさとフレームレートは、先に同じにしておいてください。'}`;
    if (r.lost.length) $('#ls').append(lostList('相手にないので移らなかったもの', r.lost)); $('#rv').onclick = () => cmc.call('reveal', file);
  }

  // ---- 読み込み
  async function importFrom(kind, file) {
    const got = file ? await cmc.call('link:read', file) : await cmc.call('link:pick', kind); if (!got) return;
    kind = kindOfFile(got.path); app.pause();
    if (kind === 'srt') {
      const segs = fromSrt(got.text); if (!segs.length) return say('字幕が見つかりませんでした', true);
      const made = h.edit(() => M.addCaptions(app.project, segs, Math.max(-1, ...app.project.clips.map((c) => c.layer)) + 1));
      app.select(made.map((c) => c.id)); return say(`字幕を ${made.length} 個入れました。全部選んであるので、右の設定で見た目をまとめて変えられます`);
    }
    const r = kind === 'aviutl' ? fromAviutl(got.text) : fromFcpxml(got.text);
    if (!r.items.length && !r.lost.length) return say('読み込めるものがありませんでした', true);
    // 素材を先に調べる。見つからないものは、場所だけ覚えて置く
    const dir = got.path.replace(/[\\/][^\\/]*$/, ''), found = new Map(), missing = []; say('素材を調べています');
    for (const f of new Set(r.items.filter((o) => o.file).map((o) => o.file))) {
      let m = null; for (const t of [f, `${dir}\\${base(f)}`]) { try { m = await cmc.call('media:probe', t); break; } catch { /* 次を試す */ } }
      const o = r.items.find((q) => q.file === f);
      if (!m) { missing.push(f); m = { id: M.newId(), path: f, name: base(f), kind: o.kind, missing: true, hasAudio: o.kind !== 'image', ...(o.kind !== 'audio' && { width: r.size?.width || app.project.width, height: r.size?.height || app.project.height }) }; }
      found.set(f.toLowerCase(), m);
    }
    say('');
    const empty = !app.project.clips.length;
    show(`<h2>${NAMES[kind]} から読み込む</h2><div class="body"><p id="tx" style="margin-top:0"></p><div id="ls"></div>
      ${r.size ? `<label class="check"><input type="radio" name="to" value="new" checked>新しいプロジェクトで開く（${r.size.width} × ${r.size.height}）</label><label class="check"><input type="radio" name="to" value="add">いまのタイムラインの再生位置に足す</label>` : ''}</div>
      <div class="btns"><button data-close>やめる</button><button class="primary" id="ok">読み込む</button></div>`);
    if (r.size && !empty) dlg.querySelector('[value=add]').checked = true;
    $('#tx').textContent = `${base(got.path)}: ${r.items.length} 個のクリップを読み込みます。`; $('#ok').disabled = !r.items.length;
    if (r.lost.length) $('#ls').append(lostList('CMC にないので飛ばすもの', r.lost)); if (missing.length) $('#ls').append(lostList('見つからない素材', missing));
    $('#ok').onclick = async () => {
      const fresh = r.size && dlg.querySelector('[value=new]').checked; dlg.close();
      try {
        const items = structuredClone(r.items);
        if (fresh) {
          if (!await h.okToDiscard()) return;
          const even = (n) => Math.min(7680, Math.max(16, Math.round(n) & ~1)), p = { ...M.newProject(), width: even(r.size.width), height: even(r.size.height) }; p.fps = fitFps(r.size.fps, items);
          placeItems(p, items, found); h.replaceProject(p, null);
        } else {
          const p = app.project, from = r.size?.fps || p.fps, k = Math.abs(p.fps / from - 1) < 0.002 ? 1 : p.fps / from; // いまのフレームレートに合わせる
          if (k !== 1) for (const o of items) { const e = Math.round((o.start + o.dur) * k); o.start = Math.round(o.start * k); o.dur = Math.max(1, e - o.start); for (const l of Object.values(o.keys || {})) for (const q of l) q.t = Math.round(q.t * k); }
          const up = Math.max(-1, ...p.clips.map((c) => c.layer)) + 1; for (const o of items) o.layer += up;
          const made = h.edit(() => placeItems(app.project, items, found, app.frame)); app.select(made.map((c) => c.id));
        }
        for (const m of app.project.media) if (!m.missing) h.loaded(m);
        h.layout(); h.fit(); say(missing.length ? `読み込みました。${missing.length} 個の素材が見つかりません` : `${items.length} 個のクリップを読み込みました`, missing.length > 0);
      } catch (e) { say(e.message, true); }
    };
  }

  // ---- 外部ソフト
  const loadApps = () => cmc.call('apps:list').then((l) => { apps = l; }, () => {});
  // 右クリックに出す項目
  const menuFor = (m) => (!m || m.missing || m.voice ? [] : [...apps.filter((a) => a.kinds.includes(m.kind)).map((a) => [() => openIn(a, m), `${a.name} で編集`, '']), [() => appsDialog().catch((e) => say(e.message, true)), 'ほかのソフトを足す...', '']]);
  const openIn = (a, m) => cmc.call('apps:open', a.id, m.id).then(() => say(`${a.name} で開きました。同じファイルに上書き保存すると、CMC にも反映されます`), (e) => say(e.message, true));
  async function appsDialog() {
    await loadApps();
    show('<h2>外部ソフトで編集</h2><div class="body"><p style="margin-top:0">素材かクリップを右クリックすると、ここにあるソフトで開けます。同じファイルに上書き保存すると、CMC の絵や音も変わります（元のファイルが書き換わります）。</p><div id="ls" class="rows"></div><div class="err" id="er"></div></div><div class="btns"><button id="add">ソフトを足す...</button><button class="primary" data-close>閉じる</button></div>');
    const draw = () => { $('#ls').replaceChildren(...apps.map((a) => { const r = el('div', 'inline'); r.append(el('span', 'grow', a.name)); if (a.own) { const b = el('button', '', '外す'); b.onclick = async () => { await cmc.call('apps:remove', a.id); await loadApps(); draw(); }; r.append(b); } return r; })); if (!apps.length) $('#ls').append(el('p', 'note', '見つかりませんでした。「ソフトを足す」で選べます。')); };
    draw(); $('#add').onclick = async () => { try { await cmc.call('apps:add'); await loadApps(); draw(); } catch (e) { fail(e); } };
  }

  // ---- フォルダーの見張り
  async function watchDialog() {
    let { dir } = await cmc.call('watch:get');
    show('<h2>フォルダーの見張り</h2><div class="body"><p style="margin-top:0">決めたフォルダーに増えた動画・音・画像を、自動で素材リストに入れます。はじめからあるものは入りません。</p><div class="field"><span>フォルダー</span><span id="dr"></span></div><div class="err" id="er"></div></div><div class="btns"><button id="off">やめる</button><button id="pk">フォルダーを選ぶ...</button><button class="primary" data-close>閉じる</button></div>');
    const draw = (r) => { dir = r.dir; $('#dr').textContent = dir || '見張っていません'; $('#off').disabled = !dir; fail({ message: r.error }); };
    draw({ dir }); $('#pk').onclick = () => cmc.call('watch:pick').then(draw, fail); $('#off').onclick = () => cmc.call('watch:off').then(draw, fail);
  }

  // ---- OBS
  const btn = document.getElementById('obsBtn');
  function drawObs() { btn.hidden = !obs.used; btn.classList.toggle('rec', obs.state === 'rec'); btn.textContent = obs.state === 'rec' ? '■ 録画を止める' : '● OBS で録画'; if ($('#obsSt')) $('#obsSt').textContent = { off: 'つながっていません', on: 'つながっています', rec: '録画中' }[obs.state]; if ($('#obsRec')) { $('#obsRec').disabled = obs.state === 'off'; $('#obsRec').textContent = obs.state === 'rec' ? '録画を止める' : '録画を始める'; } }
  async function record() {
    btn.disabled = true;
    try { if (obs.state === 'off') await cmc.call('obs:connect', null, null); await cmc.call('obs:record', obs.state !== 'rec'); } catch (e) { if ($('#er')) fail(e); else say(e.message, true); } finally { btn.disabled = false; }
  }
  btn.onclick = () => { btn.blur(); record(); };
  cmc.onObs((s) => {
    const was = obs.state; obs = { ...obs, state: s.state }; drawObs(); if (s.error) say(s.error, true); if (s.state === 'rec' && was !== 'rec') say('OBS で録画しています');
    if (s.file) h.importFiles([s.file]).then((l) => { if (l.length) say(`録画「${l[0].name}」を素材に入れました`); });
  });
  async function obsDialog() {
    const s = await cmc.call('obs:get'); obs = { ...obs, ...s };
    show(`<h2>OBS と連携</h2><div class="body"><p style="margin-top:0">CMC から録画を始めたり止めたりして、終わった録画を素材に入れます。先に OBS の「ツール → WebSocket サーバー設定」で「WebSocket サーバーを有効にする」をオンにしてください。</p>
      <div class="field"><span>状態</span><span id="obsSt"></span></div><label class="field"><span>ポート</span><input id="pt" type="number" min="1" max="65535" value="${Number(s.port)}"></label>
      <label class="field"><span>パスワード</span><input id="pw" type="password" autocomplete="off" placeholder="${s.saved ? '保存してあるものを使う' : '同じ画面の「接続情報を表示」で見られます'}"></label><p class="note">パスワードは、このパソコンのあなたのアカウントでしか読めない形で保存します。</p><div class="err" id="er"></div></div>
      <div class="btns"><button id="off">連携をやめる</button><button id="cn">つなぐ</button><button id="obsRec"></button><button class="primary" data-close>閉じる</button></div>`);
    drawObs(); $('#obsRec').onclick = record; $('#off').onclick = async () => { await cmc.call('obs:close', true); obs = { state: 'off', used: false }; drawObs(); dlg.close(); };
    $('#cn').onclick = async () => { fail(); $('#cn').disabled = true; try { await cmc.call('obs:connect', Number($('#pt').value), $('#pw').value || null); obs.used = true; drawObs(); } catch (e) { fail(e); } if ($('#cn')) $('#cn').disabled = false; };
  }
  cmc.call('obs:get').then((s) => { obs = s; drawObs(); });

  // ---- ゆっくりの声
  async function yukkuriDialog() {
    const page = 'https://www.a-quest.com/products/aquestalkplayer.html';
    show(`<h2>ゆっくりの声を使う</h2><div class="body"><p style="margin-top:0">株式会社アクエストの公式アプリ「AquesTalkPlayer」を CMC から呼び出して、「れいむ」「まりさ」などの声で読み上げます。</p>
      <ol><li>下のページから AquesTalkPlayer をダウンロードして、展開する<div class="inline"><input id="pg" readonly value="${page}" aria-label="配布ページ"><button id="cp">コピー</button></div></li><li>展開した中の AquesTalkPlayer.exe を選ぶ<div class="inline"><span id="ex" class="grow note"></span><button id="px">選ぶ</button></div></li></ol>
      <p><b>無料で使えるのは、個人の非営利だけです。</b>収益化した動画や仕事で使うときは、アクエストの使用ライセンスを買う必要があります。</p>
      <p class="note">声はプリセットの数だけ出ます。AquesTalkPlayer でプリセットを足すと、CMC にも出ます。CMC は株式会社アクエストとは関係のない非公式のソフトです。</p><div class="err" id="er"></div></div><div class="btns"><button class="primary" data-close>閉じる</button></div>`);
    const draw = async () => { const s = await cmc.call('voice:aques'); $('#ex').textContent = s.voices ? `使えます（${s.voices} 種類の声）: ${s.exe}` : s.exe ? `声の一覧を読めません: ${s.exe}` : 'まだ選んでいません'; };
    $('#cp').onclick = () => { $('#pg').select(); document.execCommand('copy'); $('#cp').textContent = 'コピーしました'; };
    $('#px').onclick = async () => { fail(); try { if (await cmc.call('voice:aquesPick')) { await app.voice.load(); await draw(); } } catch (e) { fail(e); } };
    await draw();
  }
  // ---- 読み上げソフト
  async function enginesDialog() {
    let exe = null;
    show(`<h2>読み上げソフトを足す</h2><div class="body"><p style="margin-top:0">VOICEVOX と同じ方式で動くソフトを、話し手の一覧に足せます。VOICEVOX・AivisSpeech・SHAREVOX などは、足さなくても出ます。</p><div id="ls" class="rows"></div>
      <label class="field"><span>名前</span><input id="nm" type="text" maxlength="40"></label><label class="field"><span>場所とポート</span><input id="ur" type="text" value="http://127.0.0.1:50021" spellcheck="false"></label>
      <div class="field"><span>起動する exe</span><div class="inline"><span id="ex" class="grow note">なし（自分で起動する）</span><button id="px">選ぶ</button></div></div><p class="note">exe を選ぶと、CMC から起動できます。選ばないときは、先にソフトを起動してから足してください。</p><div class="err" id="er"></div></div><div class="btns"><button data-close>閉じる</button><button class="primary" id="ok">足す</button></div>`);
    const draw = async () => { const l = await cmc.call('voice:own'); $('#ls').replaceChildren(...l.map((k) => { const r = el('div', 'inline'), b = el('button', '', '外す'); r.append(el('span', 'grow', `${k.name}（${k.url}）`), b); b.onclick = async () => { await cmc.call('voice:remove', k.id); app.voice.load(); draw(); }; return r; })); };
    await draw(); $('#px').onclick = async () => { exe = await cmc.call('voice:exe') || exe; if (exe) $('#ex').textContent = exe; };
    $('#ok').onclick = async () => { fail(); $('#ok').disabled = true; try { const n = await cmc.call('voice:add', { name: $('#nm').value, url: $('#ur').value.trim(), exe }); await app.voice.load(); await draw(); $('#nm').value = ''; say(n ? `${n} 人の話し手を足しました` : '足しました。話し手の一覧から起動できます'); } catch (e) { fail(e); } $('#ok').disabled = false; };
  }

  // ---- AI からの操作
  async function aiDialog() {
    let s = await cmc.call('mcp:get');
    show(`<h2>AI から操作（MCP）</h2><div class="body"><p style="margin-top:0">Claude Code などの AI が、いま開いているタイムラインを見て編集できるようになります。このパソコンの中からだけ、合言葉を知っている相手だけがつながります。AI の編集も Ctrl+Z で戻せます。</p>
      <label class="check"><input id="on" type="checkbox">AI からの操作を許す（CMC を開いている間だけ動く）</label><label class="field"><span>ポート</span><input id="pt" type="number" min="1024" max="65535"></label>
      <div id="how"><p>Claude Code につなぐには、ターミナルで次の 1 行を 1 回だけ実行します。</p><div class="inline"><input id="cm" readonly spellcheck="false" aria-label="Claude Code につなぐ命令"><button id="cp">コピー</button></div><p class="note">この 1 行には合言葉が入っています。人に見せないでください。見せてしまったら「合言葉を変える」を押すと、前のものは使えなくなります。</p></div><div class="err" id="er"></div></div>
      <div class="btns"><button id="nw">合言葉を変える</button><button class="primary" data-close>閉じる</button></div>`);
    const draw = () => { $('#on').checked = s.on; $('#pt').value = s.port; $('#how').hidden = $('#nw').hidden = !s.on; $('#cm').value = `claude mcp add --transport http --scope user caramel-movie-creator http://127.0.0.1:${s.port}/mcp --header "Authorization: Bearer ${s.token}"`; };
    const set = async (o) => { fail(); try { s = await cmc.call('mcp:set', { on: $('#on').checked, port: $('#pt').value, ...o }); } catch (e) { fail(e); s = await cmc.call('mcp:get'); } draw(); };
    draw(); $('#on').onchange = $('#pt').onchange = () => set(); $('#nw').onclick = () => set({ renew: true }); $('#cp').onclick = () => { $('#cm').select(); document.execCommand('copy'); $('#cp').textContent = 'コピーしました'; };
  }
  const tool = makeTools({ ...h, voice: app.voice }); let line = Promise.resolve(); // 1 つずつ順番に
  cmc.onAsk(({ id, name, args }) => { line = line.then(async () => { let r; try { r = { value: await tool(name, args) }; if (name && !/^(get|see|list)_/.test(name)) say(`AI が編集しました（${name}）。Ctrl+Z で戻せます`); } catch (e) { r = { error: e.message }; } await cmc.call('mcp:reply', id, r); }).catch(() => {}); });

  cmc.onChanged((id) => h.renewMedia(id)); cmc.onNew((files) => h.importFiles(files).then((l) => { if (l.length) say(`見張っているフォルダーから ${l.length} 個を素材に入れました`); }));
  loadApps();
  return { menuFor, importFrom, tool, acts: { toAviutl: () => exportTo('aviutl'), fromAviutl: () => importFrom('aviutl'), toFcpxml: () => exportTo('fcpxml'), fromFcpxml: () => importFrom('fcpxml'), toSrt: () => exportTo('srt'), fromSrt: () => importFrom('srt'), apps: appsDialog, watch: watchDialog, obs: obsDialog, engines: enginesDialog, yukkuri: yukkuriDialog, ai: aiDialog } };
}
