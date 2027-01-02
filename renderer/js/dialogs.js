// ダイアログ（書き出し・プロジェクト設定・操作方法・このソフトについて）
import { FPS_LIST, totalFrames, timecode } from './model.js';
import { creditsOf } from './voice.js';
export const dlg = document.getElementById('dlg');
const $ = (s) => dlg.querySelector(s);
let locked = false;
dlg.addEventListener('cancel', (e) => { if (locked) e.preventDefault(); });

export function show(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); for (const b of dlg.querySelectorAll('[data-close]')) b.onclick = () => dlg.close(); }

export function settingsDialog(p, apply) {
  const sizes = [[1920, 1080], [1280, 720], [2560, 1440], [3840, 2160], [1080, 1920], [1080, 1080]];
  show(`<h2>プロジェクトの設定</h2><div class="body">
    <label class="field"><span>よく使うサイズ</span><select id="sz"><option value="">選ぶ</option>${sizes.map(([w, h]) => `<option value="${w}x${h}">${w} × ${h}${h > w ? '（縦）' : w === h ? '（正方形）' : ''}</option>`).join('')}</select></label>
    <div class="field"><span>画面サイズ</span><div class="inline"><input id="w" type="number" min="16" max="7680" step="2" value="${p.width}" aria-label="幅">×<input id="h" type="number" min="16" max="7680" step="2" value="${p.height}" aria-label="高さ"></div></div>
    <label class="field"><span>フレームレート</span><select id="fps">${FPS_LIST.map((f) => `<option ${f === p.fps ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
    <div class="err" id="er"></div></div><div class="btns"><button data-close>キャンセル</button><button class="primary" id="ok">変更する</button></div>`);
  $('#sz').onchange = (e) => { const [w, h] = e.target.value.split('x'); if (h) { $('#w').value = w; $('#h').value = h; } };
  $('#ok').onclick = () => {
    const w = Number($('#w').value), h = Number($('#h').value);
    if (![w, h].every((n) => Number.isInteger(n) && n >= 16 && n <= 7680 && n % 2 === 0)) { $('#er').textContent = '画面サイズは 16〜7680 の偶数にしてください'; return; }
    apply({ width: w, height: h, fps: Number($('#fps').value) });
    dlg.close();
  };
}

export function exportDialog(p, name) {
  const total = totalFrames({ ...p, clips: p.clips.filter((c) => !p.hidden.includes(c.layer)) }), range = p.range && [Math.min(total, p.range[0]), Math.min(total, p.range[1])], ranged = !!range && range[1] > range[0];
  const credits = creditsOf(p);
  show(`<h2>動画を書き出す</h2><div class="body" id="form">
    <label class="field"><span>形式</span><select id="fmt"><option value="mp4">MP4 動画（ふつうはこれ）</option><option value="gif">GIF アニメ（音なし・60 秒まで）</option><option value="webm">WebM 動画（背景が透明）</option><option value="mov">MOV 動画（背景が透明・編集ソフト用。大きい）</option><option value="wav">WAV 音声（音だけ）</option><option value="mp3">MP3 音声（音だけ）</option></select></label>
    <label class="field" ${ranged ? '' : 'hidden'}><span>範囲</span><select id="rng"><option value="all">全体（${timecode(total, p.fps)}）</option>${ranged ? `<option value="part" selected>選んだ範囲だけ（${timecode(range[0], p.fps)} 〜 ${timecode(range[1], p.fps)}）</option>` : ''}</select></label>
    <div class="field"><span>書き出し先</span><div class="inline"><input id="out" readonly placeholder="保存する場所を選んでください" aria-label="書き出し先"><button id="pick">選ぶ</button></div></div>
    <div class="field" data-for="gif"><span>GIF の大きさ</span><div class="inline"><select id="gw" aria-label="GIF の幅">${[320, 480, 640, 800].map((n) => `<option value="${n}" ${n === 480 ? 'selected' : ''}>幅 ${n}</option>`).join('')}</select><select id="gf" aria-label="GIF のなめらかさ">${[10, 15, 25].map((n) => `<option value="${n}" ${n === 15 ? 'selected' : ''}>毎秒 ${n} コマ</option>`).join('')}</select></div></div>
    <label class="check" data-for="gif webm mov"><input id="al" type="checkbox" checked>何もないところを透明にする</label>
    <label class="field" data-for="mp4 webm mp3"><span>画質</span><select id="q"><option value="high">高画質（ファイル大きめ）</option><option value="normal" selected>標準</option><option value="small">軽い（ファイル小さめ）</option></select></label>
    <label class="field" data-for="mp4"><span>処理方法</span><select id="enc"><option value="auto">自動（NVIDIA の GPU が使えれば使う）</option><option value="cpu">CPU（遅いがきれい）</option></select></label>
    <div class="field"><span>内容</span><span id="what"></span></div>
    ${credits.length ? '<div class="field"><span>声のクレジット</span><div class="inline"><input id="cr" readonly aria-label="声のクレジット"><button id="crCopy">コピー</button></div></div><p class="note">動画の説明欄などに書いてください。使える範囲は話し手ごとの利用規約で決まっています。</p>' : ''}</div>
    <div class="body" id="prog" hidden><div id="ptxt" role="status">準備中</div><progress id="bar" max="1" value="0"></progress></div>
    <div class="body err" id="er" hidden></div>
    <div class="btns"><button id="no">閉じる</button><button class="primary" id="go" disabled>書き出す</button></div>`);
  if (credits.length) { $('#cr').value = credits.join(' / '); $('#crCopy').onclick = () => { $('#cr').select(); document.execCommand('copy'); $('#crCopy').textContent = 'コピーしました'; }; }
  let out = null, state = 'form', t0 = 0;
  const pick = async () => { const f = await cmc.call('export:pick', name, $('#fmt').value); if (f) { out = f; $('#out').value = f; $('#go').disabled = false; } };
  const fail = (m) => { $('#er').hidden = false; $('#er').textContent = m; };
  // 形式ごとに、関係のある欄だけを出す
  const span = () => ($('#rng').value === 'part' ? range : null), draw = () => {
    const f = $('#fmt').value, r = span(), size = `${p.width}×${p.height} ／ ${p.fps}fps ／ `; for (const d of dlg.querySelectorAll('[data-for]')) d.hidden = !d.dataset.for.split(' ').includes(f);
    dlg.querySelector('[data-for*=mp3] span').textContent = f === 'mp3' ? '音質' : '画質';
    $('#what').textContent = `${{ mp4: `MP4 (H.264 + AAC) ／ ${size}`, gif: `GIF ／ 幅 ${Math.min(p.width, $('#gw').value)} ／ 毎秒 ${Math.min(p.fps, $('#gf').value)} コマ ／ `, webm: `WebM (VP9 + Opus) ／ ${size}`, mov: `MOV (ProRes 4444) ／ ${size}`, wav: 'WAV (48kHz・16bit) ／ ', mp3: 'MP3 ／ ' }[f]}${timecode(r ? r[1] - r[0] : total, p.fps)}`;
  };
  for (const id of ['#rng', '#gw', '#gf']) $(id).onchange = draw;
  $('#fmt').onchange = () => { out = null; $('#out').value = ''; $('#go').disabled = true; $('#er').hidden = true; draw(); }; draw();
  $('#pick').onclick = () => pick().catch((e) => fail(e.message));
  $('#no').onclick = () => { if (state === 'run') { $('#no').disabled = true; $('#ptxt').textContent = '中止しています'; cmc.call('export:cancel'); } else dlg.close(); };
  progress = (s) => {
    if (state !== 'run' || $('#no').disabled) return;
    $('#bar').value = s.ratio;
    const left = s.ratio > 0.12 ? ((Date.now() - t0) / 1000) * (1 / s.ratio - 1) : 0;
    $('#ptxt').textContent = s.phase === 'audio' ? '音声をまとめています' : s.phase === 'done' ? '仕上げています'
      : `映像を書き出し中 ${Math.floor(s.ratio * 100)}%（${s.frame} / ${s.total} フレーム・${s.speed.toFixed(1)} 倍速${left ? `・残り約 ${Math.ceil(left)} 秒` : ''}）`;
  };
  $('#go').onclick = async () => {
    if (state === 'done') { cmc.call('reveal', out); dlg.close(); return; }
    state = 'run'; locked = true; t0 = Date.now();
    $('#form').hidden = true; $('#prog').hidden = false; $('#er').hidden = true; $('#go').hidden = true; $('#no').textContent = '中止';
    try {
      const r = await cmc.call('export:start', p, out, { quality: $('#q').value, encoder: $('#enc').value, format: $('#fmt').value, range: span(), alpha: $('#al').checked, gifWidth: Number($('#gw').value), gifFps: Number($('#gf').value) });
      state = 'done';
      $('#bar').value = 1;
      $('#ptxt').textContent = `書き出しました（${((Date.now() - t0) / 1000).toFixed(1)} 秒・${r.encoder}）`;
      $('#go').textContent = 'フォルダを開く';
    } catch (e) {
      state = 'form';
      $('#form').hidden = false; $('#prog').hidden = true;
      fail(e.message === 'canceled' ? '書き出しを中止しました' : `書き出せませんでした\n${e.message}`);
    } finally { locked = false; $('#go').hidden = false; $('#no').disabled = false; $('#no').textContent = '閉じる'; }
  };
}
let progress = () => {};
cmc.onProgress((s) => progress(s));

export function scriptDialog(voice, say) {
  show(`<h2>台本からセリフを入れる</h2><div class="body"><textarea id="tx" rows="12" style="width:100%" aria-label="台本" placeholder="ずんだもん：こんにちは&#10;四国めたん「よろしくね」&#10;名前のない行は、前の行と同じ話し手になります"></textarea>
    <label class="field"><span>間をあける (秒)</span><input id="gp" type="number" min="0" max="10" step="0.1" value="0.2"></label><div class="err" id="er"></div></div>
    <div class="btns"><button data-close id="no">閉じる</button><button class="primary" id="ok">再生位置から入れる</button></div>`);
  $('#ok').onclick = async () => {
    const l = voice.parse($('#tx').value), er = $('#er');
    if (!l.length) { er.textContent = 'セリフを書いてください'; return; }
    if (l.some((k) => !k.o)) { er.textContent = '先に話し手を選んでください（音声エンジンが起動していないと選べません）'; return; }
    $('#ok').disabled = true; $('#ok').textContent = '声を作っています';
    try { await voice.add(l, Number($('#gp').value) || 0); dlg.close(); } catch (e) { er.textContent = e.message; $('#ok').disabled = false; $('#ok').textContent = '再生位置から入れる'; }
  };
}
// 1 行の文字か数を聞く。やめたら null。colors があれば色も選べる
export function askDialog({ title, label, value = '', number, colors, color, note = '', ok = '決める', extra }) {
  return new Promise((done) => {
    let got = null;
    show(`<h2></h2><div class="body"><label class="field"><span></span><input id="v" ${number ? `type="number" min="${number[0]}" max="${number[1]}" step="${number[2]}"` : 'type="text" maxlength="60"'}></label>${colors ? `<div class="field"><span>色</span><div class="inline swatches">${colors.map((c) => `<button data-c="${c}" style="background:${c}" aria-label="色 ${c}" aria-pressed="${c === color}"></button>`).join('')}</div></div>` : ''}<p class="note"></p></div><div class="btns">${extra ? '<button id="ex"></button>' : ''}<button data-close>やめる</button><button class="primary" id="ok"></button></div>`);
    $('h2').textContent = title; $('.field span').textContent = label; $('#v').value = value; $('.note').textContent = note; $('#ok').textContent = ok; if (extra) { $('#ex').textContent = extra; $('#ex').onclick = () => { got = { extra: true }; dlg.close(); }; }
    for (const b of dlg.querySelectorAll('[data-c]')) b.onclick = () => { color = b.dataset.c; for (const q of dlg.querySelectorAll('[data-c]')) q.setAttribute('aria-pressed', q === b); };
    const go = () => { let v = $('#v').value.trim(); if (number) { v = Math.min(number[1], Math.max(number[0], Number(v) || number[0])); } got = { value: v, color }; dlg.close(); };
    $('#ok').onclick = go; $('#v').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } };
    $('#v').select(); dlg.addEventListener('close', () => done(got), { once: true });
  });
}
export function helpDialog() {
  const k = [['Ctrl+K', '機能の名前を打って呼び出す'], ['N', '吸い付きを入れる / 切る'], ['Space', '再生 / 一時停止'], ['← → （Shift で 10 倍）', '1 フレームずつ移動'], ['↑ ↓', '前後の切れ目へ移動'], ['S', '再生位置で分割'], ['F', 'その場で止める（一時停止）'], ['I / O（Shift+I で消す）', '範囲の始まり / 終わりを決める'], ['L', 'くり返し再生'], ['P', '目印を付ける・直す'], ['Shift+↑ ↓', '前後の目印へ'], ['R', 'マイクで録音'], ['A', '調整レイヤー'], ['U', '下のオブジェクトでクリッピング'], ['Y', 'アンカーポイント（回転と拡大の中心）を動かす'], ['J', '親を選んで、一緒に動かす'], ['H', 'ガイド線・方眼を出す / 消す'], ['Ctrl+B', '字幕の表'], ['Ctrl+Shift+E', '今のコマを画像に保存'], ['Q / W', '左 / 右を切る'], ['Shift+Q / Shift+W', '左 / 右を切って詰める'],
    ['Delete / Shift+Delete', '削除 / 削除して詰める'], ['G', 'すき間を詰める'], ['B', '拍（BPM）を調べる・決める'], ['Shift+B', '選んだクリップを拍で切り分ける'], ['D', 'コマ描きを始める / やめる'], ['コマ描き中の B H F E I', 'ペン・うしろに描く・塗りつぶし・消しゴム・色を取る'], ['コマ描き中の N D , . [ ]', '新しいコマ・写して足す・前後のコマ・筆の太さ'], ['M', '無音のところを切って詰める'], ['Ctrl+Shift+C / Ctrl+Shift+V', '見た目だけをコピー / 貼り付け'], ['プレビューの角を Ctrl+ドラッグ', '四隅を別々に引っぱって変形'], ['Shift+ドラッグ', 'タイムラインで囲んで、キーフレームをまとめて選ぶ'], ['Alt+◆ をドラッグ', '選んだキーフレームの間を伸び縮みさせる'], ['T', 'テキストを追加'], ['C', '2D カメラを置く。選んでプレビューをドラッグで向き、ホイールでズーム'], ['V', 'セリフの入力欄へ（Enter で声と字幕が入る）'], ['Ctrl+G / Ctrl+Shift+G', 'グループにまとめる / 解く'], ['プレビューでダブルクリック', 'グループの中身を選ぶ'], ['K', 'キーフレームを打つ（位置・大きさ・回転・不透明度）'], ['設定の ◆', 'その項目だけキーフレームを打つ / 消す'], ['タイムラインの ◆ をドラッグ', 'キーフレームの時刻を動かす'], ['プレビューの枠をドラッグ', '移動・拡大・回転（Shift でまっすぐ / 15° ずつ）'], ['項目名をダブルクリック', '元の値に戻す'], ['クリップの端をドラッグ', '長さを変える'], ['Ctrl+クリック', '複数選択'], ['Alt を押しながらドラッグ', '吸い付きを切る'], ['Ctrl+ホイール', 'タイムラインの拡大・縮小'], ['Alt+ホイール', '横スクロール'], ['レイヤー名をクリック', 'レイヤーの表示 / 非表示']];
  show(`<h2>操作方法</h2><div class="body"><table>${k.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>
    <p>カットは、選んだクリップに効きます。何も選んでいないときは、再生位置にある全レイヤーが対象です。<br>レイヤーは番号が大きいほど手前に表示されます。</p></div><div class="btns"><button data-close>閉じる</button></div>`);
}
export async function aboutDialog() {
  const v = await cmc.call('version'), day = await cmc.call('updated');
  show(`<h2>CaramelMovieCreator について</h2><div class="body"><b>CaramelMovieCreator (CMC)</b> v${v}<br>最終更新: ${day}<br>制作: かるわか<br>AI（Claude Code）で作成<br><br>動画の処理に FFmpeg を使っています。<br>VOICEVOX などの音声エンジン、Google Fonts、BOOTH、AviUtl2、DaVinci Resolve、OBS Studio など、連携できるソフトやサービスとは関係のない非公式のソフトです。</div><div class="btns"><button data-close>閉じる</button></div>`);
}

// ---- 自動保存から戻す
const when = (t) => new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const esc = (t) => { const d = document.createElement('i'); d.textContent = t; return d.innerHTML; };
const autoRow = (k) => `<b>${esc(k.file ? k.file.split(/[\\\/]/).pop() : '無題')}</b> <small>${when(k.at)}</small>`;
// 閉じるまで待つ。戻したいものの id（なければ null）を返す
export function restoreDialog(items, first) {
  return new Promise((done) => {
    let got = null;
    show(first ? `<h2>前回の続きがあります</h2><div class="body">保存していない編集が残っています。<br><br>${autoRow(items[0])}<br>${items[0].clips} 個のクリップ・${Math.round(items[0].secs)} 秒<p class="note">あとからでも「ファイル → 自動保存から戻す」で開けます。</p></div><div class="btns"><button data-close>あとで</button><button class="primary" data-id="${items[0].id}">続きから編集する</button></div>`
      : `<h2>自動保存から戻す</h2><div class="body autos">${items.map((k) => `<button data-id="${k.id}"><span>${autoRow(k)}</span><small>${k.clips} 個・${Math.round(k.secs)} 秒</small></button>`).join('') || '自動保存はありません。保存していない編集だけが、ここに残ります。'}</div><div class="btns"><button data-close>閉じる</button></div>`);
    for (const b of dlg.querySelectorAll('[data-id]')) b.onclick = () => { got = b.dataset.id; dlg.close(); };
    dlg.addEventListener('close', () => done(got), { once: true });
  });
}

// ---- 無音カット。find(設定) で範囲を調べ、cut(範囲, 全レイヤーか) で切る
export function silenceDialog({ fps, wave, find, cut }) {
  const o = { db: -35, min: 0.4, pad: 0.1, all: true, ...JSON.parse(localStorage.getItem('silence') || '{}') };
  const row = (id, label, min, max, step, unit) => `<label class="field"><span>${label}</span><div class="inline"><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${o[id]}"><output id="${id}o" data-unit="${unit}"></output></div></label>`;
  show(`<h2>無音を切って詰める</h2><div class="body"><canvas id="wave"></canvas>
    ${row('db', '無音とみなす音', -45, -10, 1, ' dB')}${row('min', '切る無音の長さ', 0.1, 3, 0.05, ' 秒〜')}${row('pad', '声の前後に残す', 0, 0.6, 0.02, ' 秒')}
    <label class="check"><input id="all" type="checkbox" ${o.all ? 'checked' : ''}>ほかのレイヤーも一緒に詰める（字幕などがずれない）</label>
    <div id="sum" role="status"></div></div><div class="btns"><button data-close>キャンセル</button><button class="primary" id="ok">切って詰める</button></div>`);
  dlg.classList.add('wide'); dlg.addEventListener('close', () => dlg.classList.remove('wide'), { once: true });
  const cv = $('#wave'), g = cv.getContext('2d');
  let ranges = [];
  const draw = () => {
    for (const k of ['db', 'min', 'pad']) { o[k] = Number($(`#${k}`).value); $(`#${k}o`).textContent = `${o[k]}${$(`#${k}o`).dataset.unit}`; }
    o.all = $('#all').checked;
    const r = find(o); ranges = r.ranges;
    const w = cv.width = cv.clientWidth * devicePixelRatio, h = cv.height = cv.clientHeight * devicePixelRatio, X = (f) => ((f - wave.from) / wave.n) * w;
    g.fillStyle = '#7a2f24'; for (const [a, b] of ranges) g.fillRect(X(a), 0, Math.max(1, X(b) - X(a)), h);
    g.fillStyle = '#d9b48a'; for (let x = 0; x < w; x++) { let m = 0; for (let f = Math.floor((x / w) * wave.n); f <= ((x + 1) / w) * wave.n; f++) m = Math.max(m, wave.level[f] || 0); const y = Math.max(1, (m / 256) * h); g.fillRect(x, (h - y) / 2, 1, y); }
    const th = 10 ** (o.db / 20) * h; g.fillStyle = '#ffb765'; g.fillRect(0, (h - th) / 2, w, 1); g.fillRect(0, (h + th) / 2, w, 1);
    const cutN = ranges.reduce((n, [a, b]) => n + b - a, 0);
    $('#sum').textContent = !r.sound ? '全部が無音とみなされています。「無音とみなす音」を下げてください。' : ranges.length ? `${ranges.length} か所（赤いところ）を切って、${(cutN / fps).toFixed(1)} 秒短くなります。` : '切るところがありません。';
    $('#ok').disabled = !r.sound || !ranges.length;
  };
  for (const i of dlg.querySelectorAll('input')) i.oninput = draw;
  $('#ok').onclick = () => { localStorage.setItem('silence', JSON.stringify(o)); dlg.close(); cut(ranges, o.all); };
  draw();
}

// ---- 自動字幕。run({ model, lang }) が文字にして並べ、入れた数を返す
let hear = () => {};
cmc.onCaption((s) => hear(s));
export async function captionDialog({ secs, old, run }) {
  const list = await cmc.call('caption:models'), mb = (n) => `${Math.round(n / 1e6)} MB`;
  const o = { model: list.find((m) => m.ready)?.id || 'turbo', lang: 'ja', ...JSON.parse(localStorage.getItem('caption') || '{}') };
  show(`<h2>自動字幕</h2><div class="body" id="form"><p style="margin-top:0">${timeText(secs)}ぶんの声を文字にして、字幕を並べます。声のデータは外に送りません。</p>
    <label class="field"><span>認識</span><select id="md">${list.map((m) => `<option value="${m.id}">${m.label}${m.ready ? '' : `（はじめに ${mb(m.size)} のダウンロードが必要）`}</option>`).join('')}</select></label>
    <label class="field"><span>言葉</span><select id="lg"><option value="ja">日本語</option><option value="en">英語</option><option value="ko">韓国語</option><option value="zh">中国語</option><option value="auto">自動で見分ける</option></select></label>
    ${old ? `<label class="check"><input id="rp" type="checkbox" checked>同じところにある前の自動字幕（${old} 個）を入れ替える</label>` : ''}
    <p class="note" id="src"></p></div>
    <div class="body" id="prog" hidden><div id="ptxt" role="status"></div><progress id="bar" max="1" value="0"></progress></div><div class="body err" id="er" hidden></div>
    <div class="btns"><button id="no">閉じる</button><button class="primary" id="go"></button></div>`);
  $('#md').value = o.model; $('#lg').value = o.lang;
  const model = () => list.find((m) => m.id === $('#md').value);
  const label = () => { const m = model(); $('#go').textContent = m.ready ? '字幕を作る' : 'ダウンロードして作る'; $('#src').textContent = m.ready ? '' : `認識データ（whisper.cpp 用・MIT ライセンス）を Hugging Face から ${mb(m.size)} ダウンロードします。1 回だけで、次からはネットなしで使えます。`; };
  $('#md').onchange = label; label();
  let busy = false;
  $('#no').onclick = () => { if (busy) { $('#no').disabled = true; cmc.call('caption:cancel'); } else dlg.close(); };
  $('#go').onclick = async () => {
    const m = model(), replace = !!$('#rp')?.checked, lang = $('#lg').value;
    localStorage.setItem('caption', JSON.stringify({ model: m.id, lang }));
    busy = locked = true; $('#form').hidden = true; $('#prog').hidden = false; $('#er').hidden = true; $('#go').hidden = true; $('#no').textContent = '中止'; $('#ptxt').textContent = '準備中'; $('#bar').value = 0;
    hear = (s) => { $('#bar').value = s.ratio; $('#ptxt').textContent = `${s.phase === 'download' ? '認識データをダウンロードしています' : '声を聞いています'} ${Math.floor(s.ratio * 100)}%`; };
    let fin = false;
    try {
      if (!m.ready) { await cmc.call('caption:download', m.id); m.ready = true; label(); }
      $('#ptxt').textContent = '声を聞いています';
      await run({ model: m.id, lang, replace }); fin = true;
    } catch (e) { $('#er').hidden = false; $('#er').textContent = e.message === 'canceled' ? '中止しました' : e.message; } finally { hear = () => {}; busy = locked = false; $('#form').hidden = false; $('#prog').hidden = true; $('#go').hidden = false; $('#no').disabled = false; $('#no').textContent = '閉じる'; }
    if (fin) dlg.close();
  };
}
// 字幕の翻訳
export async function transDialog({ count, picked, langs, back, run }) {
  const st = await cmc.call('trans:state'), o = { to: 'en', both: true, ...JSON.parse(localStorage.getItem('trans') || '{}') };
  show(`<h2>字幕を翻訳</h2><div class="body" id="form"><p style="margin-top:0">${picked ? '選んだ' : ''}字幕 ${count} 個を訳します。PC の中だけで訳すので、字幕の文は外に送りません。</p>
    <label class="field"><span>訳す言葉</span><select id="to">${Object.entries(langs).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
    <label class="field"><span>出し方</span><select id="bo"><option value="1">元の字幕と翻訳の両方</option><option value="">翻訳だけ</option></select></label>
    <p class="note">${st.ready ? '' : `はじめに、翻訳のプログラム（llama.cpp・MIT ライセンス、GitHub から）と翻訳データ（Qwen3.5-4B・Apache 2.0 ライセンス、Hugging Face から）を、合わせて ${(st.size / 1e9).toFixed(1)} GB ダウンロードします。1 回だけで、次からはネットなしで使えます。<br>`}機械の翻訳なので、まちがうことがあります。訳は「字幕の表」（Ctrl+B）で直せます。</p></div>
    <div class="body" id="prog" hidden><div id="ptxt" role="status"></div><progress id="bar" max="1" value="0"></progress></div><div class="body err" id="er" hidden></div>
    <div class="btns">${back ? '<button id="bk">元の文に戻す</button>' : ''}<button id="no">閉じる</button><button class="primary" id="go">${st.ready ? '翻訳する' : 'ダウンロードして翻訳'}</button></div>`);
  $('#to').value = langs[o.to] ? o.to : 'en'; $('#bo').value = o.both ? '1' : '';
  let busy = false; $('#no').onclick = () => { if (busy) { $('#no').disabled = true; cmc.call('trans:cancel'); } else dlg.close(); };
  if (back) $('#bk').onclick = () => { dlg.close(); back(); };
  $('#go').onclick = async () => {
    const to = $('#to').value, both = !!$('#bo').value; localStorage.setItem('trans', JSON.stringify({ to, both }));
    const wait = (on) => { busy = locked = on; $('#form').hidden = on; $('#prog').hidden = !on; $('#go').hidden = on; if (back) $('#bk').hidden = on; $('#no').disabled = false; $('#no').textContent = on ? '中止' : '閉じる'; };
    wait(true); $('#er').hidden = true; $('#bar').value = 0; $('#ptxt').textContent = '準備しています';
    hear = (s) => { $('#bar').value = s.ratio; $('#ptxt').textContent = `${s.phase === 'download' ? '翻訳データをダウンロードしています' : '訳しています'} ${Math.floor(s.ratio * 100)}%`; };
    let fin = false;
    try {
      if (!st.ready) { await cmc.call('trans:download'); st.ready = true; $('#go').textContent = '翻訳する'; $('#bar').value = 0; $('#ptxt').textContent = '準備しています'; }
      await run({ to, both }); fin = true;
    } catch (e) { $('#er').hidden = false; $('#er').textContent = e.message === 'canceled' ? '中止しました' : e.message; } finally { hear = () => {}; wait(false); }
    if (fin) dlg.close();
  };
}
const timeText = (s) => (s >= 60 ? `${Math.floor(s / 60)} 分 ${Math.round(s % 60)} 秒` : `${Math.round(s)} 秒`);
