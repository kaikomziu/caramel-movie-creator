// 機能の検索（Ctrl+K）。COMMANDS に 1 行足せば増やせる
const $ = (id) => document.getElementById(id);
// ひらがな・カタカナ・全角半角・大文字小文字の違いをなくす
export const plain = (t) => String(t).normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
export const hits = (text, query) => { const t = plain(text); return plain(query).split(/\s+/).filter(Boolean).every((q) => t.includes(q)); };

// [操作の id, 名前, 分類, ほかの言い方]
export const COMMANDS = [
  ['importPlace', '動画・画像・音を選んで置く', '追加', 'ファイル 読み込み 素材 インポート'], ['import', '素材リストに読み込む', 'ファイル', 'インポート'], ['new', '新規プロジェクト', 'ファイル', '新しく作る'], ['open', 'プロジェクトを開く', 'ファイル', 'ひらく'], ['save', '上書き保存', 'ファイル', 'セーブ ほぞん'], ['saveAs', '名前を付けて保存', 'ファイル', ''], ['restore', '自動保存から戻す', 'ファイル', '復元 バックアップ'], ['shot', '今のコマを画像に保存', 'ファイル', 'png スクリーンショット 静止画 サムネイル がぞう'], ['shotClear', '今のコマを画像に保存（背景は透明）', 'ファイル', 'png 透過 とうか'], ['export', '動画を書き出す', 'ファイル', '出力 mp4 gif wav mp3 webm mov 透過 音だけ エンコード レンダリング かきだす しゅつりょく'], ['settings', 'プロジェクトの設定', 'ファイル', '画面サイズ 解像度 fps フレームレート 縦動画 ショート せってい'],
  ['undo', '元に戻す', '編集', 'アンドゥ もとにもどす'], ['redo', 'やり直す', '編集', 'リドゥ'], ['copy', 'コピー', '編集', 'ふくせい 複製'], ['paste', '貼り付け', '編集', 'ペースト'], ['selectAll', 'すべて選択', '編集', ''], ['copyLook', '見た目をコピー', '編集', 'スタイル'], ['pasteLook', '見た目を貼り付け', '編集', 'スタイル'], ['pasteMotion', '動きを貼り付け', '編集', ''], ['group', 'グループにまとめる', '編集', 'まとめる'], ['ungroup', 'グループを解く', '編集', '解除'], ['replace', '素材を差し替える', '編集', '入れ替え 置き換え 取りかえる さしかえ'], ['lockLayer', 'レイヤーをロックする / 外す', '編集', '固定 鍵'], ['nameLayer', 'レイヤーに名前を付ける', '編集', '名称 なまえ'],
  ['split', '再生位置で分割', 'カット', '切る ぶんかつ きる'], ['cutL', '左を切る', 'カット', 'トリミング ひだりをきる'], ['cutR', '右を切る', 'カット', 'トリミング みぎをきる'], ['cutLR', '左を切って詰める', 'カット', ''], ['cutRR', '右を切って詰める', 'カット', ''], ['del', '削除', 'カット', '消す さくじょ けす'], ['delR', '削除して詰める', 'カット', '消す'], ['gaps', 'すき間を詰める', 'カット', '空白 つめる'], ['silence', '無音を切って詰める', 'カット', 'ジェットカット 自動 むおん'], ['cutBeat', '拍で切り分ける', 'カット', 'bpm リズム'], ['freeze', 'その場で止める（一時停止）', 'カット', 'フリーズ 静止 ていし'], ['reverse', '逆再生にする / 戻す', 'カット', 'リバース 巻き戻し ぎゃくさいせい'],
  ['loud', '音量をそろえる', '音', 'ノーマライズ 大きさ ラウドネス lufs おんりょう'], ['duck', '声のときに曲を下げる', '音', 'ダッキング bgm 自動'], ['noise', 'ノイズを減らす', '音', '雑音 除去 サー'], ['mic', 'マイクで録音', '音', '声 アフレコ ろくおん ナレーション'],
  ['addText', 'テキスト', '追加', '文字 字幕 テロップ もじ じまく'], ['voice', 'セリフ（読み上げ）', '追加', '声 ボイス voicevox ずんだもん こえ よみあげ'], ['script', '台本からセリフ', '追加', '声 まとめて'], ['subs', '字幕の表で直す', '追加', '一覧 リスト 検索 置き換え 置換 時刻 じまく テロップ'], ['caption', '自動字幕', '追加', '文字起こし whisper じまく'], ['trans', '字幕を翻訳', '追加', '英語 韓国語 中国語 外国語 二か国語 ほんやく じまく'], ['addShape', '図形・線を選んで追加', '追加', 'ずけい せん'], ['addDeco', '背景・飾りを選んで追加', '追加', 'はいけい かざり'], ['addParticle', '粒を選んで追加', '追加', 'パーティクル つぶ かみふぶき'], ['addWave', '音の波形', '追加', 'オーディオ スペクトラム ビジュアライザー'], ['addCamera', 'カメラ', '追加', '2d ズーム'], ['addAdjust', '調整レイヤー', '追加', '下全部 効果 色 フィルター ちょうせい'], ['addFlip', '絵の切り替え（切替絵）', '追加', 'スライドショー 口パク'], ['drawCels', 'コマ描き', '追加', '手描き アニメ 作画 てがき'],
  ['rigPick', '親を選んで付ける（親子付け）', '動き', 'ペアレント リグ 頭 腕 体 一緒に動かす おや こ'], ['rigOff', '親から外す', '動き', 'ペアレント 親子付け 解除'], ['alignL', '左にそろえる', '編集', '整列'], ['alignC', '左右の真ん中にそろえる', '編集', '整列 中央'], ['alignR', '右にそろえる', '編集', '整列'], ['alignT', '上にそろえる', '編集', '整列'], ['alignM', '上下の真ん中にそろえる', '編集', '整列 中央'], ['alignB', '下にそろえる', '編集', '整列'], ['spreadH', '横に等間隔で並べる', '編集', '整列 分布 均等'], ['spreadV', '縦に等間隔で並べる', '編集', '整列 分布 均等'],
  ['guides', 'ガイド線・方眼を出す / 隠す', '表示', 'グリッド 安全範囲 セーフエリア 三分割'], ['guideV', '縦のガイド線を足す', '表示', 'グリッド'], ['guideH', '横のガイド線を足す', '表示', 'グリッド'], ['guideMenu', 'ガイドの種類を選ぶ', '表示', '方眼 安全範囲 三分割 縦動画 ショート'], ['guideClear', 'ガイド線を全部消す', '表示', ''],
  ['textFill', '文字の中に絵や動画を入れる', '追加', 'テキスト 写真 塗り くり抜き'],
  ['lutPick', 'LUT を読み込む', '動き', '色 カラーグレーディング cube ルック 映画風'],
  ['key', 'キーフレームを打つ', '動き', '位置 大きさ'], ['anchor', 'アンカーポイントを動かす', '動き', '回転の中心 拡大の中心 支点 回転軸 ピボット あんかー'], ['burst', '文字をばらす', '動き', '一文字ずつ 文字pv 分解'], ['swayLine', '髪揺れの線を引く', '動き', 'なびき ゆれ 髪 かみゆれ'], ['boil', '線をぷるぷるさせる / やめる', '動き', 'wigglypaint ウィグリー 手描き ふるえ ゆれ 揺れ 線画 一枚絵 コマ落とし'], ['swayAll', '絵の全体を揺らす', '動き', '髪揺れ なびき'], ['bend', '四隅を動かして変形', '動き', '自由変形'], ['drawMask', '自由な形のマスクを描く', '動き', '切り抜き'], ['clipDown', '下のオブジェクトでクリッピング', '動き', 'マスク 切り抜き トラックマット'], ['track', '動くものを追いかけさせる', '動き', 'トラッキング 追跡 モザイク 顔 ついせき'], ['beat', '拍（BPM）を調べる', '動き', 'テンポ リズム 曲 はく びーと'],
  ['play', '再生 / 一時停止', '再生', 'さいせい'], ['stop', '停止して先頭へ', '再生', ''], ['home', '先頭へ', '再生', ''], ['end', '末尾へ', '再生', ''], ['loop', 'くり返し再生', '再生', 'ループ リピート'], ['rangeIn', '範囲の始まりをここに', '再生', 'イン点'], ['rangeOut', '範囲の終わりをここに', '再生', 'アウト点'], ['rangeOff', '範囲を消す', '再生', ''], ['mark', '目印を付ける / 直す', '再生', 'マーカー しおり めじるし'], ['prevMark', '前の目印へ', '再生', 'マーカー'], ['nextMark', '次の目印へ', '再生', 'マーカー'],
  ['zoomIn', 'タイムラインを拡大', '表示', ''], ['zoomOut', 'タイムラインを縮小', '表示', ''], ['zoomFit', 'タイムライン全体を表示', '表示', ''], ['snap', '吸い付きを入れる / 切る', '表示', 'スナップ'], ['foldL', '左のパネルを出す / たたむ', '表示', ''], ['foldR', '設定のパネルを出す / たたむ', '表示', ''], ['resetPanels', 'パネルの広さを元に戻す', '表示', '配置 レイアウト'], ['fonts', 'フォントを増やす', '表示', 'google fonts booth'],
  ['yukkuri', 'ゆっくりの声を使う', '連携', 'れいむ まりさ 霊夢 魔理沙 AquesTalk 読み上げ'],
  ['toAviutl', 'AviUtl2 へ書き出す', '連携', ''], ['fromAviutl', 'AviUtl2 から読み込む', '連携', ''], ['toFcpxml', 'DaVinci Resolve などへ書き出す', '連携', 'fcpxml'], ['fromFcpxml', 'DaVinci Resolve などから読み込む', '連携', 'fcpxml'], ['toSrt', '字幕を書き出す（SRT）', '連携', ''], ['fromSrt', '字幕を読み込む（SRT）', '連携', ''], ['apps', '外部ソフトで編集', '連携', 'krita audacity reaper'], ['watch', 'フォルダーの見張り', '連携', ''], ['obs', 'OBS と連携', '連携', '録画'], ['engines', '読み上げソフトを足す', '連携', 'voicevox 声'], ['ai', 'AI から操作（MCP）', '連携', 'claude'],
  ['help', '操作方法', 'ヘルプ', 'ショートカット キー 使い方 つかいかた そうさほうほう'], ['about', 'CaramelMovieCreator について', 'ヘルプ', 'バージョン'],
];

// 名前のはじめで合うもの、名前の途中、ほかの言い方の順に並べる
export function search(list, query, recent = []) {
  if (!query.trim()) { const r = recent.map((n) => list.find((c) => c.id === n)).filter(Boolean); return [...r, ...list.filter((c) => c.first && !r.includes(c))]; }
  const first = plain(query).split(/\s+/).filter(Boolean)[0] || '', rank = (c) => { const n = plain(c.name), at = n.indexOf(first); return (at < 0 ? 200 : at ? 100 : 0) + (c.low ? 50 : 0) + n.length / 10; };
  return list.filter((c) => hits(`${c.name} ${c.kind} ${c.words || ''}`, query)).sort((a, b) => rank(a) - rank(b)).slice(0, 60);
}

export class Palette {
  // items: いま出せるもの [{ id, name, kind, words, key, run }] を返す関数
  constructor(items) {
    this.items = items; this.box = $('pal'); this.q = $('palq'); this.list = $('palList');
    this.q.oninput = () => { this.at = 0; this.draw(); };
    this.q.onkeydown = (e) => {
      e.stopPropagation(); if (e.isComposing) return;
      const n = this.found.length, m = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (m && n) { e.preventDefault(); this.at = (this.at + m + n) % n; this.mark(); } else if (e.key === 'Enter') { e.preventDefault(); this.go(this.found[this.at]); } else if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); this.box.close(); }
    };
    this.box.onpointerdown = (e) => { if (e.target === this.box) { const r = this.box.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.box.close(); } };
  }
  get open() { return this.box.open; }
  show() { if (this.open) return; this.all = this.items(); this.q.value = ''; this.at = 0; this.draw(); this.box.showModal(); this.q.focus(); }
  recent() { try { const r = JSON.parse(localStorage.getItem('palRecent')); return Array.isArray(r) ? r : []; } catch { return []; } }
  draw() {
    this.found = search(this.all, this.q.value, this.recent());
    this.list.replaceChildren(...this.found.map((c, i) => {
      const b = document.createElement('button'), k = document.createElement('small'), n = document.createElement('span'), s = document.createElement('kbd');
      b.setAttribute('role', 'option'); b.tabIndex = -1; k.textContent = c.kind; n.textContent = c.name; s.textContent = c.key || ''; b.append(k, n, s);
      b.onclick = () => this.go(c); b.onpointermove = () => { if (this.at !== i) { this.at = i; this.mark(); } }; return b;
    }));
    if (!this.found.length) { const d = document.createElement('div'); d.className = 'empty'; d.textContent = '見つかりません。別の言い方で試してください。'; this.list.append(d); }
    this.mark();
  }
  mark() { [...this.list.children].forEach((b, i) => { const on = i === this.at && this.found.length > 0; b.classList.toggle('at', on); if (on) { b.setAttribute('aria-selected', 'true'); b.scrollIntoView({ block: 'nearest' }); } else b.removeAttribute('aria-selected'); }); }
  go(c) { if (!c) return; localStorage.setItem('palRecent', JSON.stringify([c.id, ...this.recent().filter((k) => k !== c.id)].slice(0, 6))); this.box.close(); c.run(); }
}
