// 右下の設定パネルと、「動き」「切り替え」「緩急」のタブ
import { resizeRow } from './resize.js';
import * as M from './model.js';
import * as A from './anim.js';
import { BLENDS, centerOf } from './compositor.js';
import { SPOTS, hasAnchor, setAnchor, hold } from './anchor.js';
import { detach } from './rig.js';
import { putRuby, putFont, fontAt } from './ruby.js';
import { ToneBox } from './tonebox.js';
import { openFontPick } from './fontpick.js';
import * as T from './textanim.js';
import * as C from './clipanim.js';
import { PRESETS, applyPreset } from './presets.js';
import { PARTICLES } from './particles.js';
import { WAVES } from './shapes.js';
import { HEARS } from './sound.js';
import { CurveBox } from './curve.js';
import { FaceBox } from './face.js';
import { DECOS, DECO_SHAPES, decoUses } from './deco.js';
import { ENDLESS } from './endless.js';
import { STEPS } from './flip.js';
import { FlipBox, FLIP_ROWS } from './flipbox.js';
import { SwayBox, SWAY_KINDS } from './swaybox.js';
import { BOIL_KINDS, stepOf } from './boil.js';
import { hits } from './palette.js';
import { Demo, motionScene, transScene, showScene } from './demo.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const FONTS = ['Yu Gothic UI', 'Yu Gothic', 'Yu Mincho', 'Meiryo', 'BIZ UDGothic', 'BIZ UDPGothic', 'BIZ UDMincho', 'MS Gothic', 'MS Mincho', 'HGPSoeiKakugothicUB', 'HGPSoeiKakupoptai', 'Arial', 'Impact', 'Georgia', 'Consolas', 'Comic Sans MS'];

const VIS = ['video', 'image', 'text', 'shape', 'group', 'voice', 'particle', 'wave', 'deco', 'flip', 'draw'], MEDIA = ['video', 'image'];
const { stroke: _s, pen: _p, ...SOLID } = M.SHAPES, names = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.name || (Array.isArray(v) ? v[0] : v)]));
const HEAR = [['select', 'auBand', '聞く音', names(HEARS)], ['aulayer', 'auLayer', '聞くレイヤー']];
// [見出し, 対象の種類, 行]。文字列はキーフレームを打てる項目、配列は [種類, 項目, 名前, 選択肢]
const SECTIONS = [
  ['セリフ', ['voice'], [['voice', 'voice', '話し手'], ['vnum', 'speed', '話す速さ', [0.5, 2, 0.05, 1]], ['vnum', 'pitch', '声の高さ', [-0.15, 0.15, 0.01, 0]], ['vnum', 'inton', '抑揚', [0, 2, 0.05, 1]], ['line', 'yomi', '読み', '空なら文字のとおりに読む'], ['checks', '', '', [['sub', '字幕を出す']]], ['button', 'sameLook', 'この見た目を、この話し手の全セリフに使う']]],
  ['テキスト', ['text', 'voice'], [['area', 'text', '文字'], ['ruby', 'ruby', 'ふりがな ルビ 読み'], ['font', 'font', 'フォント'], ['partfont', 'partfont', '一部のフォント 途中 変える'], ['button', 'fonts', 'フォントを増やす...'], ['checks', '', '', [['bold', '太字'], ['italic', '斜体']]], 'size', ['color', 'color', '文字の色'], 'strokeW', ['color', 'stroke', '縁の色'], ['optcolor', 'bg', '背景の色', '#000000'], ['select', 'align', 'そろえ', { left: '左', center: '中央', right: '右' }], 'spacing', 'line', 'wrap', 'reveal', ['button', 'burst', '文字をばらす...']]],
  ['文字の飾り', ['text', 'voice'], [['preset', 'letter', 'ひな形'], ['optcolor', 'tg2', 'グラデーション', '#ff8a3c'], ['optcolor', 'tg3', '間の色', '#ffd24d'], 'tgA', 'st2W', ['color', 'st2', '2 本目の縁の色'], 'st3W', ['color', 'st3', '3 本目の縁の色', '#000000'], ['button', 'textFill', '文字の中に絵や動画を入れる...'], 'rubyS']],
  ['テキストの見た目', ['text'], [['note', '', '次に置くテキストは、最後に変えた見た目になります'], ['button', 'plainText', 'はじめの見た目に戻す']]],
  ['文字のアニメ', ['text', 'voice'], [['tanim', 'ain', '出るとき'], ['tanim', 'aout', '消えるとき'], ['tanim', 'aloop', 'ずっと']]],
  ['図形', ['shape'], [['select', 'shape', '形', M.SHAPES], 'w', 'h', ['optcolor', 'fill', '塗りの色', '#d68534'], 'strokeW', ['color', 'stroke', '線の色'], 'radius']],
  ['立ち絵（PSD）', ['psd'], [['face']]],
  ['線を描く', ['shape'], [['note', '', '左の「動き」にある「線が描かれる」を押すと、手で書くように線が伸びます。細かくは下の項目で'], 'trimA', 'trimB', 'trimO', ['checks', '', '', [['headA', '始まりに矢印'], ['headB', '終わりに矢印'], ['dash', '点線']]], ['button', 'redraw', '線・手描きを引き直す']]],
  ['粒', ['particle'], [['select', 'ptKind', '種類', names(PARTICLES)], ['plain', 'ptN', '量 (%)', [5, 500, 5, 100]], ['plain', 'ptSize', '大きさ (%)', [10, 500, 5, 100]], ['plain', 'ptSpeed', '速さ (%)', [5, 400, 5, 100]], ['plain', 'ptWind', '風', [-600, 600, 10, 0]], ['optcolor', 'ptColor', '色を決める', '#ffd9a8'], ['plain', 'seed', '出方の番号', [1, 999, 1, 1]], 'w', 'h']],
  ['音の波形', ['wave'], [['select', 'wvKind', '形', WAVES], ...HEAR, ['plain', 'wvN', '本数', [3, 128, 1, 32]], ['plain', 'wvAmp', '高さ (%)', [10, 300, 5, 100]], ['color', 'fill', '色'], ['optcolor', 'fill2', '上の色', '#ff5a7a'], 'w', 'h']],
  ['背景・飾り', ['deco'], [['select', 'dcKind', '種類', names(DECOS)], ['select', 'endless', '広がり', { '': '画面の大きさだけ', tile: 'どこまでも続く（カメラ向き）' }], ['word', 'dcText', '文字', '流す文字'], ['font', 'font', 'フォント'], ['color', 'fill', '色'], ['optcolor', 'fill2', '2 つ目の色', '#ffe3bf'], ['select', 'dcShape', '形', DECO_SHAPES], ['plain', 'dcN', '量・太さ (%)', [10, 400, 5, 100]], ['plain', 'dcSize', '大きさ (%)', [10, 500, 5, 100]], ['plain', 'dcSpeed', '速さ (%)', [0, 500, 5, 100]], ['plain', 'dcA', '傾き', [-180, 180, 1, 0]], ['checks', 'dcBeat', '', [['dcBeat', '拍に合わせて出す']]], ['select', 'dcStep', '間隔', STEPS], ['plain', 'seed', '出方の番号', [1, 999, 1, 1]], 'w', 'h']],
  ['絵の切り替え', ['flip'], FLIP_ROWS],
  ['コマ描き', ['draw'], [['button', 'drawCels', '描く・コマを直す'], ['checks', '', '', [['drOnce', 'くり返さず、最後のコマで止める']]], ['note', '', 'プレビューのダブルクリックでも描けます']]],
  ['髪揺れ・なびき', SWAY_KINDS, [['sway'], 'swA', 'swW', ['note', '', '強さと風は、◆ で途中から変えられます']]],
  ['登場・退場のアニメ', VIS, [['tanim', 'cin', '登場'], ['tanim', 'cout', '退場'], ['tanim', 'cloop', 'ずっと']]],
  ['位置と大きさ', VIS, ['x', 'y', 'scale', 'rotation', ['anchor', 'anchor', 'アンカー', { a: 'アンカーポイント 回転と拡大の中心 支点 回転軸 ピボット' }], 'anX', 'anY', 'opacity', ['checks', '', '', [['flipH', '左右反転'], ['flipV', '上下反転']]], ['select', 'blend', '重ね方', BLENDS]]],
  ['リサイズ', VIS, [['resize', 'resize', '大きさ', { a: 'リサイズ 幅 高さ px 画面に合わせる 全体を入れる 画面をうめる 引き伸ばす 原寸 縦横比 比率' }], 'rsX', 'rsY']],
  ['そろえる・並べる', VIS, [['aligns', 'aligns', '左 右 上 下 真ん中 等間隔 整列']]],
  ['親子付け', VIS, [['rig', 'rig', '親 一緒に動かす 付ける']]],
  ['立体と変形', VIS, [['preset', 'solid', 'ひな形'], 'rx', 'ry', 'persp', ['button', 'bend', '四隅をプレビューで動かす'], ['note', '', '角を Ctrl+ドラッグでも変形できます'], 'qx0', 'qy0', 'qx1', 'qy1', 'qx2', 'qy2', 'qx3', 'qy3']],
  ['動く効果', [...VIS, 'adjust'], [['preset', 'fx', 'ひな形'], 'fxGl', 'fxRgb', 'fxWave', 'fxWaveL', 'fxWaveS', 'fxVhs', 'fxZoom', 'fxSpin', 'fxDir', 'fxDirA', 'fxTwist', 'fxBulge', 'fxNoise', 'fxVig']],
  ['どこまでも続く背景', [...MEDIA, 'flip'], [['select', 'endless', '絵の並べ方', ENDLESS], ['note', '', 'カメラを動かしても引いても、端が出ません。継ぎ目が目立つときは「裏返しながら」を選んでください']]],
  ['線のぷるぷる', BOIL_KINDS, [['checks', '', '', [['boil', '手描きの線のように揺らす']]], 'blA', 'blF', ['plain', 'blN', '切り替え (コマ)', [1, 60, 1, stepOf]], ['note', '', '「切り替え」のコマ数ごとに形が変わります。小さいほど、せわしなく揺れます。元の画像ファイルは変わりません']]],
  ['残像', VIS, [['preset', 'echo', 'ひな形'], 'ecN', 'ecT', 'ecO', ['note', '', '動いているときに、少し前の場所の絵が残ります']]],
  ['連続複製', VIS, [['preset', 'repeat', 'ひな形'], 'rpN', 'rpX', 'rpY', 'rpC', 'rpR', 'rpS', 'rpO', 'rpT', ['checks', '', '', [['rpMid', '真ん中にそろえる'], ['rpUp', '円でも向きを変えない']]]]],
  ['音に合わせて動かす', VIS, [['preset', 'sound', 'ひな形'], ...HEAR, 'auS', 'auY', 'auX', 'auR', 'auG', 'auB', 'auO']],
  ['自動のゆれ', VIS, ['wx', 'wy', 'wr', 'ws', 'wo', 'whz']],
  ['調整レイヤー', ['adjust'], [['note', '', 'これより下のレイヤー全部に、色や効果がかかります'], ['num', 'opacity', '効き具合']]],
  ['ぼかし・光', ['adjust'], ['blur', 'glow']],
  ['かける範囲', ['adjust'], [['select', 'mask', '形', { '': '画面の全体', ...SOLID }], ['checks', '', '', [['maskInv', '形の外側にかける']]], 'maskX', 'maskY', 'maskW', 'maskH', 'maskR', 'maskF']],
  ['カメラ', ['camera'], ['x', 'y', ['num', 'scale', 'ズーム'], 'rotation']],
  ['カメラのゆれ', ['camera'], ['shake', 'shakeHz']],
  ['奥行き（カメラ）', VIS, ['cam', ['note', '', '0 = 画面に固定（字幕など）、50 = 遠く、100 = ふつう、150 = 手前']]],
  ['音', ['voice'], ['volume', ['plain', 'lv', '音量の直し (dB)', [-40, 30, 0.1, 0]], ['button', 'loud', '音量をそろえる']]],
  ['音と速さ', ['video', 'audio'], ['volume', ['speed', 'speed', '速さ (倍)'], ['plain', 'lv', '音量の直し (dB)', [-40, 30, 0.1, 0]], ['button', 'loud', '音量をそろえる'], ['button', 'noise', 'ノイズを減らす...'], ['button', 'reverse', '逆再生にする / 戻す']]],
  ['声のときに下げる', ['video', 'audio'], [['plain', 'duck', '下げる量 (dB)', [0, 40, 1, 0]], ['voices', 'duckBy', '合わせる声'], ['note', '', '声やセリフが鳴っている間だけ、この音を下げます。0 なら下げません（12 くらいがふつう）']]],
  ['速度カーブ', ['video', 'audio'], [['curve']]],
  ['マスク', VIS, [['select', 'mask', '形', { '': 'なし', ...SOLID, path: '自由な形' }], ['button', 'drawMask', '形をプレビューに描く'], ['checks', '', '', [['maskInv', '内側を消す']]], 'maskX', 'maskY', 'maskW', 'maskH', 'maskR', 'maskF']],
  ['クリッピング', VIS, [['checks', '', '', [['matte', '下のオブジェクトの形で切り抜く']]], ['checks', '', '', [['matteInv', '反転（形の外側だけ出す）'], ['matteL', '明るさで切り抜く（白 = 出る・黒 = 消える）']]], ['checks', '', '', [['matteHide', '土台は出さない（形だけ使う）'], ['matteInk', '下が文字なら、塗りの所だけ（縁を残す）']]], ['note', '', '何枚も続けて重ねると、全部が同じ土台で切り抜かれます']]],
  ['モーションブラー', [...VIS, 'camera'], [['checks', '', '', [['mblur', '動きに合わせてぶれさせる']]], 'mb']],
  ['切り抜き', [...MEDIA, 'flip', 'text'], ['cropL', 'cropR', 'cropT', 'cropB', 'radius']],
  ['色', [...VIS, 'adjust'], [['preset', 'grade', 'ひな形'], 'bright', 'contrast', 'sat', 'hue', 'temp', 'tint', ['note', '', '色温度は − で青く、＋ で黄色く。色かぶりは − で緑、＋ で桃色に'], 'shLift', 'hiLift', 'vib', 'fade', ['tone', 'tone', 'トーンカーブ'], ['lut', 'lut', 'LUT ルック キューブ cube'], 'lutA']],
  ['効果', VIS, ['blur', 'glow', 'shadow', ['color', 'shadowColor', '影の色', '#000000'], 'shadowD', 'shadowB']],
  ['モザイク', ['adjust', ...MEDIA, 'flip', 'text', 'shape', 'voice'], ['mosaic']],
  ['クロマキー（色を消す）', [...MEDIA, 'flip'], [['optcolor', 'chroma', '消す色', '#00ff00'], 'keyTol', 'keySoft']],
];

// 設定欄のタブ。GROUP にない見出しは「基本」に入る
const TABS = { base: '基本', move: '動き', fx: '効果', snd: '音・速さ', all: 'すべて' };
const GROUP = Object.fromEntries(Object.entries({
  move: ['文字のアニメ', '髪揺れ・なびき', '登場・退場のアニメ', '残像', '音に合わせて動かす', '自動のゆれ', 'カメラのゆれ', '奥行き（カメラ）', 'モーションブラー', '親子付け'],
  fx: ['立体と変形', 'どこまでも続く背景', '線のぷるぷる', '動く効果', '連続複製', 'マスク', 'クリッピング', 'ぼかし・光', 'かける範囲', '色', '効果', 'モザイク', 'クロマキー（色を消す）'], snd: ['音', '音と速さ', '声のときに下げる', '速度カーブ'],
}).flatMap(([g, l]) => l.map((n) => [n, g])));
const PLUS = new Set([...Object.keys(GROUP), '位置と大きさ', 'リサイズ', '切り抜き', 'カメラ', 'そろえる・並べる', '親子付け', '文字の飾り']); // 印と「元に戻す」を付ける見出し（中身そのものの欄には付けない）
const words = (r) => (typeof r === 'string' ? A.PROPS[r][0] : [r[2], ...(r[0] === 'checks' ? r[3].map((k) => k[1]) : r[0] === 'preset' ? Object.values(PRESETS[r[1]].list).map((v) => v[0]) : r[3] && typeof r[3] === 'object' && !Array.isArray(r[3]) ? Object.values(r[3]) : [])].join(' '));
// その行を、はじめの値から変えているか
function rowUsed(c, r) {
  if (typeof r === 'string') return !!c.keys?.[r]?.length || A.base(c, r) !== A.PROPS[r][4];
  const [type, id, , opt] = r;
  if (type === 'num') return rowUsed(c, id);
  if (type === 'checks') return opt.some(([k]) => !!c[k]);
  if (type === 'select') return !!c[id] && c[id] !== Object.keys(opt)[0];
  if (type === 'speed') return (c.speed || 1) !== 1;
  if (type === 'plain') return typeof opt[3] === 'function' ? c[id] !== undefined : (c[id] ?? opt[3]) !== opt[3];
  return type === 'tone' || type === 'lut' ? !!c[id] : type === 'rig' ? !!c.rig : type === 'sway' ? !!c.sway?.length : type === 'curve' ? !!c.curve : type === 'tanim' || type === 'optcolor' ? !!c[id] : false;
}
let backAt = 0; // 親から外すときに、見た目を残すコマ
function rowBack(p, c, r) {
  if (typeof r === 'string') { for (const k of ['keys', 'rep']) if (c[k]?.[r]) { c[k] = { ...c[k] }; delete c[k][r]; if (!Object.keys(c[k]).length) delete c[k]; } c[r] = A.PROPS[r][4]; return; }
  const [type, id, , opt] = r;
  if (type === 'tone' || type === 'lut') { c[id] = null; return; }
  if (type === 'rig') return void detach(p, c, Math.min(c.start + c.dur - 1, Math.max(c.start, backAt)));
  if (type === 'plain') { if (typeof opt[3] === 'function') delete c[id]; else c[id] = opt[3]; } else if (type === 'voices') delete c[id]; else if (type === 'num') rowBack(p, c, id); else if (type === 'checks') { for (const [k] of opt) c[k] = false; } else if (type === 'select' || type === 'color') delete c[id]; else if (type === 'tanim' || type === 'optcolor') c[id] = null;
  else if (type === 'preset') applyPreset(p, c, id, ''); else if (type === 'sway') delete c.sway; else if (type === 'curve') M.setCurve(p, c, null); else if (type === 'speed' && ['video', 'audio'].includes(M.kindOf(p, c))) M.setSpeed(p, c, 1);
}
// 機能の検索に出す、設定の名前の一覧
export const propNames = (p, c) => { const k = [M.kindOf(p, c), ...(M.mediaOf(p, c)?.psd ? ['psd'] : [])]; return SECTIONS.filter(([, need]) => need.some((n) => k.includes(n))).flatMap(([name, , rows]) => [[name, name], ...rows.map((r) => [typeof r === 'string' ? A.PROPS[r][0] : ['note', 'checks', 'preset', 'button'].includes(r[0]) ? '' : r[2], name]).filter(([n]) => n && n !== 'ひな形')]); };

const DECO_USE = { endless: 'back', fill2: 'more', seed: 'more', dcN: 'n', dcSize: 's', dcSpeed: 'v', dcA: 'a', dcShape: 'shape', dcBeat: 'beat', dcStep: 'beat', dcText: 'text', font: 'text' }; // 種類によって出さない欄
export class Props {
  // app: { project, selection, frame, begin, commit, edit, seek, live, say }
  constructor(app) {
    this.app = app;
    this.key = '';
    this.closed = new Set(['立体と変形', '線のぷるぷる', '動く効果', '残像', '連続複製', '音に合わせて動かす', '自動のゆれ', '奥行き（カメラ）', 'マスク', 'モーションブラー', 'モザイク', '切り抜き', '色', '効果', 'クロマキー（色を消す）']);
    try { const l = JSON.parse(localStorage.getItem('propClosed')); if (Array.isArray(l)) this.closed = new Set(l); } catch { /* はじめの開き方で */ }
    this.fonts = FONTS;
    this.group = TABS[localStorage.getItem('propTab')] ? localStorage.getItem('propTab') : 'base'; this.query = ''; this.only = false;
    for (const [k, t] of Object.entries(TABS)) { const b = el('button', '', t); b.dataset.group = k; b.onclick = () => { b.blur(); this.pick(k); }; $('propTabs').append(b); }
    $('propFind').oninput = () => { this.query = $('propFind').value.trim(); this.draw(); };
    $('propFind').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.find(''); e.target.blur(); } });
    $('propUsed').onclick = () => { this.only = !this.only; $('propUsed').blur(); $('propUsed').classList.toggle('on', this.only); $('propUsed').setAttribute('aria-pressed', this.only); this.draw(); };
    this.active = 'x';
    for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => this.tab(b.dataset.tab);
    $('propBody').addEventListener('pointerdown', () => { this.held = true; }, true);
    for (const n of ['pointerup', 'pointercancel']) window.addEventListener(n, () => { if (!this.held) return; this.held = false; if (this.late) setTimeout(() => { if (this.late) this.reload(); }); }, true);
    this.graph = new Graph(app, this);
    this.motions();
    this.trans();
  }
  pick(group) { this.group = group; localStorage.setItem('propTab', group); this.query = $('propFind').value = ''; this.draw(); $('propBody').scrollTop = 0; }
  find(text) { this.query = $('propFind').value = text; this.draw(); $('propBody').scrollTop = 0; }
  // いま出す見出しと行 [名前, 全部の行, 出す行]
  sections(kinds, list) {
    const all = SECTIONS.filter(([, need]) => need.some((k) => kinds.has(k))), own = new Set(all.map(([n]) => GROUP[n] || 'base'));
    for (const b of $('propTabs').children) b.disabled = b.dataset.group !== 'all' && !own.has(b.dataset.group);
    const g = this.group === 'all' || own.has(this.group) ? this.group : own.has('base') ? 'base' : [...own][0] || 'all'; // この種類にないタブなら、あるところを出す
    for (const b of $('propTabs').children) b.classList.toggle('on', !this.query && !this.only && b.dataset.group === g);
    if (this.query) return all.map(([n, need, rows]) => [n, need, rows, hits(n, this.query) ? rows : rows.filter((r) => hits(`${n} ${words(r)}`, this.query))]).filter((s) => s[3].length);
    return all.filter(([n, , rows]) => (this.only ? !PLUS.has(n) || list.some((c) => rows.some((r) => rowUsed(c, r))) : g === 'all' || (GROUP[n] || 'base') === g)).map((s) => [...s, s[2]]);
  }
  setFonts(own) { this.own = own; this.reload(); }
  // 声やフォントの一覧が後から届いたとき。入力中に欄を作り直すと文字が消えるので、欄から出るまで待つ。
  // つかんでいる間も待つ（作り直すと、そのドラッグが途中で切れる）
  reload() {
    const body = $('propBody'); this.late = !!this.held; if (this.late) return;
    if (!body.contains(document.activeElement)) { this.waiting = false; this.key = ''; this.draw(); return; }
    if (this.waiting) return;
    this.waiting = true;
    body.addEventListener('focusout', () => setTimeout(() => { if (this.waiting) { this.waiting = false; this.reload(); } }), { once: true });
  }
  loadFonts() { this.fontsReady = this.readFonts(); }
  async readFonts() { // 入っているフォントを全部選べるようにする。だめなら定番だけ
    try {
      const got = await window.queryLocalFonts(), names = this.names = new Map(); // 別名（日本語の名前など）でも探せるように
      for (const x of got) names.set(x.family, `${names.get(x.family) || ''}|${x.fullName}|${x.postscriptName}`);
      const f = [...new Set(got.map((x) => x.family))].sort((a, b) => a.localeCompare(b, 'ja')); if (f.length) { this.fonts = f; this.reload(); }
    } catch { /* 定番だけで続ける */ }
  }
  tab(id) {
    this.app.panels?.open('l'); $('sideName').textContent = document.querySelector(`[data-tab="${id}"] span`).textContent;
    for (const b of document.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === id);
    for (const p of document.querySelectorAll('[data-page]')) p.hidden = p.dataset.page !== id;
    this.graph.draw();
  }
  list() { return this.app.project.clips.filter((c) => this.app.selection.includes(c.id)); }
  time(c) { return Math.min(c.dur - 1, Math.max(0, this.app.frame - c.start)); }

  draw() {
    const { app } = this, list = this.list(), c = list[0], body = $('propBody');
    const kinds = new Set(list.map((k) => M.kindOf(app.project, k))); if (list.some((k) => M.mediaOf(app.project, k)?.psd)) kinds.add('psd');
    const key = c ? `${app.selection.join()}|${[...kinds]}|${app.project.width}x${app.project.height}|${this.group}|${this.query}|${this.only}` : '';
    if (key !== this.key || !c) {
      this.key = key;
      const top = body.scrollTop;
      body.replaceChildren();
      this.rows = [];
      if (!c) { body.append(el('div', 'empty', 'タイムラインのクリップを選ぶと、ここで位置・大きさ・文字・効果などを変えられます。\n◆ を押すとキーフレームが打てます。')); this.update(); return; }
      this.title = el('h3');
      const bar = el('div'); bar.id = 'propBar'; bar.append(el('i'));
      const time = el('div', 'ptime'); time.append(el('span'), el('span')); time.id = 'propTime';
      body.append(this.title, bar, time);
      const parts = this.sections(kinds, list);
      if (!parts.length) body.append(el('div', 'empty', this.query ? 'この名前の設定は見つかりません。' : '変えている項目はありません。'));
      for (const [name, need, all, rows] of parts) {
        const d = el('details'), wide = !!this.query || this.only, sum = el('summary', '', name); d.open = wide || !this.closed.has(name); d.dataset.name = name;
        if (!wide) d.ontoggle = () => { if (d.open) this.closed.delete(name); else this.closed.add(name); localStorage.setItem('propClosed', JSON.stringify([...this.closed])); };
        d.append(sum);
        if (PLUS.has(name)) {
          const back = el('button', 'back'); back.title = `「${name}」を元に戻す`; back.setAttribute('aria-label', back.title); back.tabIndex = -1; sum.append(back);
          back.onclick = (e) => { e.preventDefault(); e.stopPropagation(); backAt = app.frame; app.edit(() => { for (const c of this.list()) if (need.includes(M.kindOf(app.project, c))) for (const r of all) rowBack(app.project, c, r); }); app.say(`「${name}」を元に戻しました`); };
          this.rows.push((c) => d.classList.toggle('used', all.some((r) => rowUsed(c, r))));
        }
        for (const r of rows) { const row = typeof r === 'string' ? this.numRow(r) : this.otherRow(r); d.append(row); if (need[0] === 'deco' && DECO_USE[r[1]]) this.rows.push((c) => { row.hidden = c.type === 'deco' && !decoUses(c, DECO_USE[r[1]]) || (r[1] === 'dcStep' && !c.dcBeat); }); }
        body.append(d);
      }
      this.update();
      body.scrollTop = top; // 中身を埋めてから戻す（先に戻すと、高さが足りずにずれる）
      return;
    }
    this.update();
  }

  // 1 つの項目を変える。アンカーを変えるときは、絵の場所が動かないようにする
  put(c, id, v) { if (id === 'anX' || id === 'anY') setAnchor(c, this.time(c), { [id]: v }, this.center); else A.setValue(c, id, this.time(c), v); }
  center = (c, t) => centerOf(this.app.project, c, t);
  anchorRow(label) {
    const { app } = this, r = el('div', 'prop other anchor'), grid = el('span', 'spots'), go = el('button', '', 'プレビューで動かす'); go.type = 'button'; go.dataset.run = 'anchor'; go.title = '回転と拡大の中心を、プレビューの上でドラッグして決める（Y）';
    const one = SPOTS.map(([x, y, name]) => {
      const b = el('button'); b.type = 'button'; b.title = `アンカーを${name}に`; b.setAttribute('aria-label', b.title); b.dataset.spot = `${x},${y}`;
      b.onclick = () => { b.blur(); this.change((c) => setAnchor(c, this.time(c), { anX: x, anY: y }, this.center), true); }; grid.append(b); return [b, x, y];
    });
    go.onclick = () => { go.blur(); app.run('anchor'); }; const box = el('span', 'opt'); box.append(grid, go); r.append(el('span', '', label), box);
    this.rows.push((c) => { const t = this.time(c), x = A.valueAt(c, 'anX', t), y = A.valueAt(c, 'anY', t), on = !!app.handles?.spot; for (const [b, i, j] of one) { const hit = Math.abs(x - i) < 0.05 && Math.abs(y - j) < 0.05; b.classList.toggle('on', hit); b.setAttribute('aria-pressed', hit); } go.classList.toggle('on', on); go.setAttribute('aria-pressed', on); });
    return r;
  }
  change(fn, done) { this.app.begin(); for (const c of this.list()) fn(c); if (done) this.app.commit(); else this.app.live(); }

  numRow(id, name0) {
    const { app } = this, [label0, min, max, step, def] = A.PROPS[id], label = name0 || label0;
    const row = el('div', 'prop'), name = el('span', 'pname', label), r = el('input'), n = el('input'), k = el('span', 'keys');
    r.type = 'range'; n.type = 'number';
    let lo = min, hi = max;
    if (id === 'x' || id === 'y') { hi = app.project[id === 'x' ? 'width' : 'height']; lo = -hi; }
    if (id === 'scale' || id === 'rsX' || id === 'rsY') hi = 300; if (id === 'rotation') { lo = -360; hi = 360; } if (id === 'w' || id === 'h') hi = app.project.width; if (id === 'size') hi = 400;
    Object.assign(r, { min: lo, max: hi, step }); Object.assign(n, { min, max, step });
    for (const i of [r, n]) {
      i.dataset.prop = id; i.setAttribute('aria-label', label);
      i.oninput = () => { if (i.value === '') return; this.active = id; const v = Number(i.value); (i === r ? n : r).value = v; this.change((c) => this.put(c, id, v)); };
      i.onchange = () => app.commit();
      i.onfocus = () => { this.active = id; this.graph.draw(); };
    }
    name.title = 'ダブルクリックで元の値に戻す';
    const reset = (c) => { if (c.keys?.[id]) { c.keys = { ...c.keys }; delete c.keys[id]; } c[id] = def; };
    name.ondblclick = () => this.change((c) => (id === 'anX' || id === 'anY' ? hold(c, this.time(c), this.center, () => reset(c)) : reset(c)), true);
    const btn = (t, title, fn) => { const b = el('button', '', t); b.title = title; b.tabIndex = -1; b.onclick = () => { this.active = id; fn(this.list()[0]); this.graph.draw(); }; k.append(b); return b; };
    const go = (c, dir) => { const ts = (c.keys?.[id] || []).map((q) => q.t + c.start).filter((f) => f >= c.start && f < M.endOf(c)); const f = dir < 0 ? ts.filter((x) => x < app.frame).pop() : ts.find((x) => x > app.frame); if (f !== undefined) app.seek(f); };
    const prev = btn('‹', '前のキーフレームへ', (c) => go(c, -1));
    const dia = btn('◆', 'キーフレームを打つ / 消す', (c) => {
      const t = this.time(c), on = c.keys?.[id]?.some((q) => q.t === t);
      this.change((d) => (on ? A.removeKey(d, id, this.time(d)) : A.setKey(d, id, this.time(d), A.valueAt(d, id, this.time(d)))), true);
    });
    dia.dataset.key = id;
    const next = btn('›', '次のキーフレームへ', (c) => go(c, 1));
    row.append(name, r, n, k);
    this.rows.push((c) => {
      const v = A.valueAt(c, id, this.time(c)), keys = c.keys?.[id];
      for (const i of [r, n]) if (document.activeElement !== i || i === r || !app.pending) i.value = Math.round(v * 10) / 10;
      dia.className = keys ? (keys.some((q) => q.t === this.time(c)) ? 'on' : 'has') : '';
      prev.style.visibility = next.style.visibility = keys ? '' : 'hidden';
    });
    return row;
  }

  // 文字のアニメと、登場・退場のアニメ。種類を選ぶと、速さなどの欄が出る
  textRow(id, label) {
    const { app } = this, whole = id[0] === 'c', loop = id === 'aloop' || id === 'cloop', fps = () => app.project.fps, box = el('div', 'tan'), kinds = Object.entries(whole ? (loop ? C.CLOOP : C.CIN) : loop ? T.TLOOP : T.TIN).map(([k, v]) => [k, v[/out$/.test(id) ? 1 : 0]]), fresh = (v) => (whole ? (loop ? C.newCloop(v) : C.newCin(v, fps())) : loop ? T.newLoop(v) : T.newIn(v, fps()));
    const texts = () => this.list().filter((c) => (whole ? VIS : ['text', 'voice']).includes(M.kindOf(app.project, c)));
    const put = (fn, done = true) => { app.begin(); for (const c of texts()) fn(c); if (done) app.commit(); else app.live(); };
    const see = () => { const c = this.list()[0]; if (!c) return; const n = c.dur / fps(); if (/out$/.test(id)) app.peek(Math.max(c.start, M.endOf(c) - Math.round(Math.min(n, 2.5) * fps())), M.endOf(c) - 1); else app.peek(c.start, Math.min(M.endOf(c) - 1, c.start + Math.round(Math.min(n, loop ? 4 : 2.5) * fps()))); };
    const pick = (list, name) => { const s = el('select'); s.setAttribute('aria-label', name); for (const [v, t] of list) s.append(new Option(t, v)); return s; };
    const top = el('label', 'prop other'), kind = pick([['', 'なし'], ...kinds], label), go = el('button', '', '▶'), one = el('span', 'opt');
    kind.dataset.opt = id; go.type = 'button'; go.title = 'ここだけ再生して見る'; go.onclick = (e) => { e.preventDefault(); see(); go.blur(); };
    one.append(kind, go); top.append(el('span', '', label), one);
    const more = el('div', 'tanmore'), rows = [];
    kind.onchange = () => {
      const v = kind.value; kind.blur();
      put((c) => { c[id] = v ? { ...(c[id] || fresh(v)), type: v } : null; });
      if (v) see();
    };
    const num = (key, name, min, max, step, get, set) => {
      const l = el('label'), i = el('input'); Object.assign(i, { type: 'number', min, max, step }); i.dataset.opt = `${id}-${key}`;
      const save = (done) => { if (i.value === '') return; const v = Math.min(max, Math.max(min, Number(i.value))); put((c) => { if (c[id]) c[id] = { ...c[id], [key]: set(v) }; }, done); };
      i.oninput = () => save(false); i.onchange = () => { save(true); app.commit(); };
      l.append(name, i); more.append(l); rows.push((a) => { if (document.activeElement !== i) i.value = +get(a[key]).toFixed(3); });
    };
    const sel = (key, name, list) => { const l = el('label'), s = pick(Object.entries(list), name); s.dataset.opt = `${id}-${key}`; s.onchange = () => { put((c) => { if (c[id]) c[id] = { ...c[id], [key]: s.value }; }); s.blur(); }; l.append(name, s); more.append(l); rows.push((a) => { s.value = a[key]; }); };
    if (loop) { num('amp', '強さ (%)', 0, 500, 10, (v) => v, (v) => v); num('hz', '速さ (/秒)', 0.05, 20, 0.1, (v) => v, (v) => v); } else {
      num('dur', '長さ (秒)', 0.02, 10, 0.05, (v) => v / fps(), (v) => Math.max(1, Math.round(v * fps())));
      if (whole) num('amp', '強さ (%)', 0, 500, 10, (v) => v ?? 100, (v) => v); else num('gap', 'ずらす (秒)', 0, 5, 0.01, (v) => v / fps(), (v) => v * fps());
      if (!whole) sel('order', '順番', T.ORDERS);
    }
    if (!whole) sel('unit', 'まとまり', T.UNITS);
    box.append(top, more);
    this.rows.push((c) => { const a = c[id]; kind.value = a?.type || ''; more.hidden = go.hidden = !a; if (a) for (const f of rows) f(a); });
    return box;
  }

  otherRow([type, id, label, opt]) {
    if (type === 'num') return this.numRow(id, label);
    if (type === 'tanim') return this.textRow(id, label);
    if (type === 'anchor') return this.anchorRow(label);
    if (type === 'resize') { const r = resizeRow(this); this.rows.push(r.draw); return r.el; }
    if (type === 'ruby') return this.rubyRow();
    if (type === 'partfont') return this.partFontRow();
    if (type === 'tone') { const b = new ToneBox(this.app, () => this.list()); this.rows.push(() => b.draw()); return b.el; }
    if (type === 'lut') return this.lutRow();
    if (type === 'aligns' || type === 'rig') { const r = type === 'rig' ? this.rigRow() : this.alignRow(); this.rows.push(r.draw); return r.el; }
    if (type === 'face') { const psd = () => this.list().filter((c) => M.mediaOf(this.app.project, c)?.psd), b = new FaceBox(this.app, psd); this.rows.push(() => { const c = psd()[0]; if (c) b.draw(c); }); return b.el; }
    if (type === 'pics') { const one = () => this.list().find((c) => c.type === 'flip'), b = new FlipBox(this.app, one); this.rows.push(() => { const c = one(); if (c) b.draw(c); }); return b.el; }
    if (type === 'sway') { const one = () => this.list().find((c) => SWAY_KINDS.includes(M.kindOf(this.app.project, c))), b = new SwayBox(this.app, one); this.rows.push(() => { const c = one(); if (c) b.draw(c); }); return b.el; }
    if (type === 'curve') { const b = new CurveBox(this.app, () => this.list()); this.rows.push(() => b.draw()); return b.el; }
    if (type === 'preset') {
      const { list } = PRESETS[id], r = el('label', 'prop other'), s = el('select'); s.dataset.opt = `preset-${id}`; s.setAttribute('aria-label', label);
      s.append(new Option('選んで付ける...', '?'), new Option('なし（元に戻す）', ''), ...Object.entries(list).map(([k, v]) => new Option(v[0], k))); s.value = '?';
      s.onchange = () => { const v = s.value; s.value = '?'; s.blur(); this.app.edit(() => { for (const c of this.list()) applyPreset(this.app.project, c, id, v); }); };
      r.append(el('span', '', label), s); return r;
    }
    if (type === 'plain') { // キーフレームのない数。はじめの値は、プロジェクトから決める関数でもよい
      const r = el('div', 'prop'), a = el('input'), n = el('input'); a.type = 'range'; n.type = 'number';
      for (const i of [a, n]) { Object.assign(i, { min: opt[0], max: opt[1], step: opt[2] }); i.setAttribute('aria-label', label); i.oninput = () => { if (i.value === '') return; const v = Math.min(opt[1], Math.max(opt[0], Number(i.value))); (i === a ? n : a).value = v; this.change((c) => { c[id] = v; }); }; i.onchange = () => this.app.commit(); }
      n.dataset.opt = id; r.append(el('span', 'pname', label), a, n, el('span', 'keys')); this.rows.push((c) => { for (const i of [a, n]) if (document.activeElement !== i || i === a) i.value = c[id] ?? (typeof opt[3] === 'function' ? opt[3](this.app.project) : opt[3]); }); return r;
    }
    if (type === 'aulayer') {
      const r = el('label', 'prop other'), s = el('select'); s.dataset.opt = id; s.setAttribute('aria-label', label); r.append(el('span', '', label), s);
      s.onchange = () => { const v = s.value; s.blur(); this.change((c) => { c[id] = v === '' ? null : Number(v); }, true); };
      this.rows.push((c) => {
        const p = this.app.project, ls = [...new Set(p.clips.filter((k) => M.mediaOf(p, k)?.hasAudio).map((k) => k.layer))].sort((x, y) => x - y); if (Number.isInteger(c[id]) && !ls.includes(c[id])) ls.push(c[id]);
        if (s.dataset.sig !== ls.join()) { s.dataset.sig = ls.join(); s.replaceChildren(new Option('全部の音', ''), ...ls.map((l) => new Option(`${M.layerName(p, l)} の音だけ`, l))); } s.value = c[id] ?? '';
      }); return r;
    }
    if (type === 'voices') { // 曲を下げるときに聞く声
      const r = el('label', 'prop other'), s = el('select'); s.dataset.opt = id; s.setAttribute('aria-label', label); r.append(el('span', '', label), s);
      s.onchange = () => { const v = s.value; s.blur(); this.change((c) => { c[id] = v; }, true); };
      this.rows.push((c) => {
        const p = this.app.project, ls = [...new Set(p.clips.filter((k) => k !== c && M.mediaOf(p, k)?.hasAudio).map((k) => `layer:${k.layer}`))].sort((a, b) => a.slice(6) - b.slice(6)); if (c[id] && !ls.includes(c[id])) ls.push(c[id]); const sig = JSON.stringify([ls, p.names]);
        if (s.dataset.sig !== sig) { s.dataset.sig = sig; s.replaceChildren(new Option('セリフとマイクの録音', ''), ...ls.map((l) => new Option(`${M.layerName(p, Number(l.slice(6)))} の音`, l))); } s.value = c[id] || '';
      }); return r;
    }
    if (type === 'note') return el('div', 'note', label);
    const row = el('label', `prop other ${type}`), { app } = this;
    const set = (v, done = true) => this.change((c) => { c[id] = v; }, done);
    if (type === 'checks') {
      const r = el('div', 'prop checks');
      for (const [k, t] of opt) { const l = el('label'), i = el('input'); i.type = 'checkbox'; i.dataset.opt = k; i.onchange = () => { this.change((c) => { const set = () => { c[k] = i.checked; }; if (/^flip[HV]$/.test(k) && hasAnchor(c)) hold(c, this.time(c), this.center, set); else set(); }, true); i.blur(); }; l.append(i, t); r.append(l); this.rows.push((c) => { i.checked = !!c[k]; }); }
      return r;
    }
    if (type === 'button') { const b = el('button', 'wide', label); b.dataset.run = id; b.onclick = () => app.run(id); const d = el('div', 'prop btnrow'); d.append(b); return d; }
    row.append(el('span', '', label));
    let i;
    if (type === 'vnum' || type === 'voice' || type === 'line') { // 声の設定。変えたら声を作り直す
      const redo = () => { app.commit(); app.remake(this.list().filter((c) => c.type === 'voice').map((c) => c.id)); };
      const cur = (c) => (type === 'line' ? c.yomi || '' : c.voice?.[id] ?? opt[3]);
      if (type === 'voice') {
        i = el('select'); app.voice.options2(i, false);
        i.onchange = () => { const o = app.voice.options.get(i.value); if (!o) return; this.change((c) => { if (c.type === 'voice') { c.who = o.who; c.voice = { ...c.voice, engine: o.engine, engineName: o.engineName, voice: o.voice }; } }); redo(); i.blur(); };
        this.rows.push((c) => {
          const v = `${c.voice?.engine}|${c.voice?.voice}`;
          if (![...i.options].some((o) => o.value === v)) { const o = new Option(`${c.who}（エンジンが起動していません）`, v); o.disabled = true; i.prepend(o); delete i.dataset.sig; }
          i.value = v;
        });
      } else {
        i = el('input');
        if (type === 'line') { i.type = 'text'; i.placeholder = opt; i.oninput = () => this.change((c) => { c.yomi = i.value; }); } else {
          Object.assign(i, { type: 'range', min: opt[0], max: opt[1], step: opt[2] });
          i.oninput = () => this.change((c) => { if (c.type === 'voice') c.voice = { ...c.voice, [id]: Number(i.value) }; });
        }
        const n = el('span', 'vn'); i.onchange = redo; if (id === 'inton') this.rows.push((c) => { row.hidden = c.voice?.engine === 'aquestalk'; }); // ゆっくりの抑揚はプリセットで決まる
        this.rows.push((c) => { if (document.activeElement !== i || type !== 'line') i.value = cur(c); if (type === 'vnum') n.textContent = Number(cur(c)).toFixed(2); });
        if (type === 'vnum') { const b = el('span', 'opt vnum'); b.append(i, n); i.dataset.opt = `v-${id}`; row.append(b); return row; }
      }
      i.dataset.opt = `v-${id}`; row.append(i); return row;
    }
    if (type === 'area') { i = this.words = el('textarea'); i.rows = 3; i.oninput = () => set(i.value, false); i.onchange = () => { app.commit(); app.remake(this.list().filter((c) => c.type === 'voice').map((c) => c.id)); }; }
    else if (type === 'font') {
      i = el('button', 'fontbtn'); i.type = 'button'; i.dataset.opt = id; i.title = 'フォントを探して選ぶ';
      i.onclick = (e) => { e.preventDefault(); const c = this.list()[0]; openFontPick(i, { current: c.font, own: () => this.own || [], fonts: () => this.fonts, names: () => this.names, ready: this.fontsReady, text: c.text, pick: (f) => set(f), more: (w) => app.findFonts(w) }); };
      row.append(i); this.rows.push((c) => { if (i.textContent !== c.font) { i.textContent = c.font; i.style.fontFamily = `"${String(c.font).replace(/["\\]/g, '')}"`; } });
      return row;
    } else if (type === 'select') {
      i = el('select');
      for (const [v, t] of Object.entries(opt)) { const e = el('option', '', t); e.value = v; i.append(e); }
      i.onchange = () => { set(i.value); i.blur(); if (id === 'mask' && i.value === 'path' && !this.list()[0].maskPath) app.run('drawMask'); };
    } else if (type === 'speed') {
      i = el('input'); Object.assign(i, { type: 'number', step: 0.1, title: '0.01 倍から。上限なし（1/16 倍より遅いときと 16 倍より速いときは、音は鳴らない）' });
      i.onchange = () => { const v = Math.min(1e6, Math.max(0.01, Number(i.value) || 1)); app.edit(() => { for (const c of this.list()) if (['video', 'audio'].includes(M.kindOf(app.project, c))) M.setSpeed(app.project, c, v); }); };
    } else if (type === 'word') { i = el('input'); i.type = 'text'; i.placeholder = opt; i.oninput = () => set(i.value, false); i.onchange = () => app.commit();
    } else { i = el('input'); i.type = 'color'; i.oninput = () => set(i.value, false); i.onchange = () => { app.commit(); i.blur(); }; }
    i.dataset.opt = id;
    if (type === 'optcolor') { // 使う / 使わない を選べる色
      const on = el('input'); on.type = 'checkbox'; on.setAttribute('aria-label', `${label}を使う`); on.dataset.use = id;
      on.onchange = () => { set(on.checked ? i.value : null); on.blur(); };
      const box = el('span', 'opt'); box.append(on, i, this.dip(id)); row.append(box);
      this.rows.push((c) => { on.checked = !!c[id]; i.disabled = !c[id]; i.value = c[id] || opt; });
    } else { if (type === 'color') { const box = el('span', 'opt'); box.append(i, this.dip(id)); row.append(box); } else row.append(i); this.rows.push((c) => { if (document.activeElement !== i || (type !== 'area' && type !== 'word')) i.value = c[id] ?? (type === 'word' ? '' : typeof opt === 'string' ? opt : type === 'speed' ? 1 : type === 'select' ? Object.keys(opt)[0] : '#ffffff'); }); }
    return row;
  }

  // 上の欄で選んだ文字に、ふりがなを付ける
  rubyRow() {
    const { app } = this, r = el('div', 'prop other lut'), box = el('span', 'opt'), i = el('input'), b = el('button', '', '付ける'); i.type = 'text'; i.placeholder = '漢字を選んで読みを入れる'; i.dataset.opt = 'ruby'; i.setAttribute('aria-label', 'ふりがな'); b.type = 'button'; b.dataset.run = 'ruby'; r.title = '上の文字の欄で漢字を選び、読みを入れて「付ける」。空のまま押すと外れます。{漢字|かんじ} と直接書くこともできます';
    const put = () => {
      const c = this.list()[0], w = this.words; if (!c || !w) return; const x = w.selectionStart, y = w.selectionEnd, got = y > x && putRuby(c.text || '', x, y, i.value); if (!got) return app.say(y > x ? 'ここには付けられません。1 行の中の文字を選んでください' : '上の文字の欄で、ふりがなを付ける漢字を選んでください', true);
      app.edit(() => { c.text = got.text; }); w.value = got.text; w.setSelectionRange(got.b, got.b); i.value = ''; app.remake([c].filter((k) => k.type === 'voice').map((k) => k.id));
    };
    b.onclick = () => { b.blur(); put(); }; i.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); put(); } }; box.append(i, b); r.append(el('span', '', 'ふりがな'), box); return r;
  }
  // 文字の一部だけフォントを変える
  partFontRow() {
    const { app } = this, r = el('div', 'prop other'), box = el('span', 'opt'), b = el('button', '', '選んで変える...'), z = el('button', '', '戻す'); b.type = z.type = 'button'; b.dataset.run = 'partfont'; z.dataset.run = 'partfontOff'; r.title = '上の文字の欄で、変えたい文字を選んでから押します。<font=フォント名>文字</font> と直接書くこともできます';
    const span = () => { const c = this.list()[0], w = this.words; if (!c || !w) return null; const x = w.selectionStart, y = w.selectionEnd; if (y > x) return { c, x, y }; app.say('上の文字の欄で、フォントを変える文字を選んでください', true); return null; };
    const put = (s, font) => { const w = this.words, got = putFont(s.c.text || '', s.x, s.y, font); if (!got) return app.say('文字を選んでください', true); app.edit(() => { s.c.text = got.text; }); w.value = got.text; w.setSelectionRange(got.a, got.b); };
    b.onclick = () => { const s = span(); b.blur(); if (s) openFontPick(b, { current: fontAt(s.c.text, s.y) || s.c.font, own: () => this.own || [], fonts: () => this.fonts, names: () => this.names, ready: this.fontsReady, text: s.c.text.slice(s.x, s.y), pick: (f) => put(s, f === s.c.font ? '' : f), more: (w) => app.findFonts(w) }); };
    z.onclick = () => { const s = span(); z.blur(); if (s) put(s, ''); }; box.append(b, z); r.append(el('span', '', '一部のフォント'), box); return r;
  }
  lutRow() {
    const { app } = this, r = el('div', 'prop other lut'), box = el('span', 'opt'), s = el('select'), b = el('button', '', '読み込む...'); s.dataset.opt = 'lut'; s.setAttribute('aria-label', 'LUT'); b.type = 'button'; b.dataset.run = 'lutPick'; b.onclick = () => { b.blur(); app.run('lutPick'); };
    s.onchange = () => { const v = s.value; s.blur(); this.change((c) => { c.lut = v || null; }, true); }; box.append(s, b); r.append(el('span', '', 'LUT'), box);
    this.rows.push((c) => { const l = app.project.luts || [], sig = l.map((q) => q.id + q.name).join('|'); if (s.dataset.sig !== sig) { s.dataset.sig = sig; s.replaceChildren(new Option('なし', ''), ...l.map((q) => new Option(q.name, q.id))); } s.value = l.some((q) => q.id === c.lut) ? c.lut : ''; }); return r;
  }
  dip(id) { const b = el('button', 'dip'); b.type = 'button'; b.title = 'プレビューから色を拾う'; b.setAttribute('aria-label', b.title); b.dataset.dip = id; b.innerHTML = '<svg viewBox="0 0 16 16" class="ln"><path d="M9 4l3 3M7.500 5.500l-5 5V13.500H5.500l5-5M9.500 3.500l1.500-1.500a1.800 1.800 0 012.700 2.700L12.200 6.200z"/></svg>'; b.onclick = (e) => { e.preventDefault(); b.blur(); this.app.extras.drop(id); }; return b; }
  update(quick) { // quick: 再生中。1 秒に 12 回くらいで足りる
    if (quick && performance.now() - (this.at || 0) < 80) return;
    this.at = performance.now();
    this.show();
  }
  show() { // 値だけ書き直す（再生中は毎フレーム呼ばれる）
    const c = this.list()[0], { app } = this;
    if (c && this.rows) {
      this.title.textContent = app.selection.length > 1 ? `${app.selection.length} 個を選択中` : M.nameOf(app.project, c);
      for (const f of this.rows) f(c);
      const at = Math.min(c.dur, Math.max(0, app.frame - c.start)), fps = app.project.fps, t = $('propTime');
      $('propBar').firstChild.style.width = `${(at / c.dur) * 100}%`;
      t.firstChild.textContent = `${at} / ${c.dur}`;
      t.lastChild.textContent = `${M.timecode(at, fps)} / ${M.timecode(c.dur, fps)}`;
    }
    for (const b of document.querySelectorAll('[data-motion]')) b.hidden = !A.motionFits(b.dataset.motion, c || {});
    for (const k of ['tin', 'tout']) {
      const s = $(k), d = $(`${k}Dur`);
      s.disabled = d.disabled = !c;
      s.value = c?.[k]?.type ?? '';
      if (document.activeElement !== d) d.value = +((c?.[k]?.dur ?? app.project.fps / 2) / app.project.fps).toFixed(2);
    }
    for (const b of $('transList').children) b.classList.toggle('on', !!c && (c[this.side]?.type ?? '') === b.dataset.trans);
    this.drawShow(c); this.graph.draw();
  }

  motions() {
    const box = $('motionList'), demo = this.demo = new Demo($('motionDemo'));
    for (const [id, [label]] of Object.entries(A.MOTIONS)) {
      const b = el('button', '', label); b.dataset.motion = id; demo.bind(b, () => motionScene(id));
      b.onclick = () => {
        const l = this.list().filter((c) => M.kindOf(this.app.project, c) !== 'audio' && A.motionFits(id, c));
        if (!l.length) return this.app.say('動きを付けるクリップを選んでください');
        this.app.edit(() => { for (const c of l) A.applyMotion(this.app.project, c, id, this.app.frame - c.start); });
        this.app.say(`「${label}」のキーフレームを入れました`);
      };
      box.append(b);
    }
    // 動く道すじを曲線にする / 戻す
    for (const [id, label, fn, done] of [['smooth', '道すじを曲線にする', A.smoothPath, '道すじを曲線にしました。プレビューの青い点をドラッグすると、曲がり方を変えられます'], ['straight', '道すじをまっすぐに', A.straightPath, '道すじをまっすぐに戻しました']]) {
      const b = el('button', 'path', label); b.dataset.path = id;
      b.onclick = () => {
        const l = this.list().filter((c) => A.pathTimes(c).length > 1);
        b.blur();
        if (!l.length) return this.app.say('X・Y のキーフレームを 2 つ以上打ってから押してください（K でまとめて打てます）');
        this.app.edit(() => l.forEach((c) => fn(c))); this.app.say(done);
      };
      box.append(b);
    }
    const clear = el('button', 'wide', 'キーフレームを全部消す');
    clear.onclick = () => this.change((c) => { for (const id of Object.keys(c.keys || {})) c[id] = A.valueAt(c, id, this.time(c)); delete c.keys; delete c.rep; }, true);
    box.append(clear); this.shows();
  }
  // 登場・退場・ずっと。設定欄の「登場・退場のアニメ」「文字のアニメ」と同じものを、見本を見ながら選ぶ
  shows() {
    const { app, demo } = this, tabs = $('motionSide').children, box = $('showList'); this.show3 = '';
    for (const s of tabs) s.onclick = () => { this.show3 = s.dataset.side; for (const k of tabs) k.classList.toggle('on', k === s); s.blur(); demo.stop(); $('motionList').hidden = !!this.show3; box.hidden = !this.show3; build(); this.show(); };
    const build = () => {
      const side = this.show3, out = side === 'out' ? 1 : 0; if (!side) return;
      const part = (id, title, table, kinds, fresh) => {
        const d = el('div', 'grid2'); d.dataset.show = id; d.append(el('h3', 'wide', title));
        for (const [type, v] of [['', ['なし', 'なし']], ...Object.entries(table)]) {
          const b = el('button', '', v[out]); b.dataset.type = type; if (type) demo.bind(b, () => showScene(id, fresh(type, 30)));
          b.onclick = () => {
            const l = this.list().filter((c) => kinds.includes(M.kindOf(app.project, c))), fps = app.project.fps; b.blur();
            if (!l.length) return app.say('演出を付けるクリップを選んでください');
            app.edit(() => { for (const c of l) c[id] = type ? { ...(c[id] || fresh(type, fps)), type } : null; }); if (!type) return;
            const c = this.list()[0], n = Math.round(Math.min(c.dur, 2.5 * fps)); if (out) app.peek(M.endOf(c) - n, M.endOf(c) - 1); else app.peek(c.start, c.start + n - 1);
          };
          d.append(b);
        }
        return d;
      };
      box.replaceChildren(part(`a${side}`, '1 文字ずつ', side === 'loop' ? T.TLOOP : T.TIN, ['text', 'voice'], side === 'loop' ? T.newLoop : T.newIn), part(`c${side}`, '全体', side === 'loop' ? C.CLOOP : C.CIN, VIS, side === 'loop' ? C.newCloop : C.newCin),
        el('p', 'note', '長さや強さは、右の設定の「動き」タブで変えられます。動きをぶれさせるときは、同じ所の「モーションブラー」を入れます。'));
    };
  }
  drawShow(c) {
    if (!this.show3) return; const letter = !!c && ['text', 'voice'].includes(c.type);
    for (const d of $('showList').querySelectorAll('[data-show]')) { if (d.dataset.show[0] === 'a') d.hidden = !letter; else d.firstChild.hidden = !letter; for (const b of d.querySelectorAll('button')) b.classList.toggle('on', !!c && (c[d.dataset.show]?.type ?? '') === b.dataset.type); }
  }
  trans() {
    const demo = new Demo($('transDemo')), sides = $('transSide').children; this.side = 'tin';
    for (const s of sides) s.onclick = () => { this.side = s.dataset.side; for (const k of sides) k.classList.toggle('on', k === s); s.blur(); this.show(); };
    for (const [id, label] of [['', 'なし'], ...Object.entries(A.TRANS)]) { // 押すと付けて、そのまわりだけ再生する
      const b = el('button', '', label); b.dataset.trans = id; if (id) demo.bind(b, () => transScene(id, this.side));
      b.onclick = () => {
        const c = this.list()[0], { app } = this; b.blur(); if (!c) return app.say('切り替えを付けるクリップを選んでください');
        $(this.side).value = id; $(this.side).onchange(); if (!id) return;
        const n = Math.round(app.project.fps / 3), d = c[this.side]?.dur || 0, end = M.endOf(c);
        if (this.side === 'tin') app.peek(Math.max(0, c.start - n), Math.min(end - 1, c.start + d + n)); else app.peek(Math.max(c.start, end - d - n), end - 1);
      };
      $('transList').append(b);
    }
    for (const k of ['tin', 'tout']) {
      const s = $(k), d = $(`${k}Dur`);
      s.append(new Option('なし', ''), ...Object.entries(A.TRANS).map(([v, t]) => new Option(t, v)));
      const set = () => { this.change((c) => { c[k] = s.value ? { type: s.value, dur: Math.max(1, Math.round((Number(d.value) || 0.5) * this.app.project.fps)) } : null; }, true); };
      s.onchange = () => { set(); s.blur(); }; d.onchange = set;
    }
  }
}

// ---- 緩急のグラフ。再生位置をはさむ 2 つのキーフレームの間を編集する
class Graph {
  constructor(app, props) {
    this.app = app; this.props = props; this.cv = $('graph'); this.g = this.cv.getContext('2d');
    for (const [id, [label, e]] of Object.entries(A.EASES)) { const b = el('button', '', label); b.dataset.ease = id; b.onclick = () => this.set(e, true); $('easeList').append(b); }
    $('repSel').append(new Option('しない', ''), ...Object.entries(A.REPEATS).map(([v, t]) => new Option(t, v)));
    $('repSel').onchange = (e) => { // X と Y は、ずれないように一緒に変える
      const s = this.seg(), how = e.target.value; e.target.blur();
      if (s) app.edit(() => { for (const id of s.id === 'x' || s.id === 'y' ? s.ids.filter((k) => k === 'x' || k === 'y') : [s.id]) A.setRepeat(s.c, id, how); });
    };
    $('graphProp').onchange = (e) => { this.props.active = e.target.value; e.target.blur(); this.draw(); };
    this.cv.onpointerdown = (e) => {
      const s = this.seg(); if (!s) return;
      const p = this.pos(e), h = this.handles(s.a.e);
      this.grab = Math.hypot(p[0] - h[0], p[1] - h[1]) < Math.hypot(p[0] - h[2], p[1] - h[3]) ? 0 : 2;
      this.cv.setPointerCapture(e.pointerId); this.cv.onpointermove(e);
    };
    this.cv.onpointermove = (e) => {
      const s = this.seg(); if (this.grab === undefined || !s) return;
      const p = this.pos(e), h = [...this.handles(s.a.e)];
      h[this.grab] = Math.min(1, Math.max(0, p[0])); h[this.grab + 1] = Math.min(1.5, Math.max(-0.5, p[1]));
      this.set(h.map((n) => Math.round(n * 100) / 100), false);
    };
    this.cv.onpointerup = this.cv.onpointercancel = () => { if (this.grab !== undefined) { this.grab = undefined; app.commit(); } };
  }
  handles(e) { return Array.isArray(e) ? e : [0.33, 0.33, 0.67, 0.67]; }
  pos(e) { const r = this.cv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width - 0.08) / 0.84, 1.5 - ((e.clientY - r.top) / r.height) * 2]; }
  seg() {
    const c = this.props.list()[0], ids = Object.keys(c?.keys || {}).filter((i) => c.keys[i].length > 1);
    if (!ids.length) return null;
    const id = ids.includes(this.props.active) ? this.props.active : ids[0], k = c.keys[id], t = this.app.frame - c.start;
    let i = k.findLastIndex((q) => q.t <= t);
    i = Math.min(k.length - 2, Math.max(0, i));
    return { c, id, ids, a: k[i], b: k[i + 1], t };
  }
  set(e, done) {
    const s = this.seg(), many = this.app.selKeys;
    if (many.length > 1) { // キーフレームをまとめて選んでいるときは、全部に付ける
      this.app.begin();
      for (const { id: cid, t } of many) { const c = this.app.project.clips.find((k) => k.id === cid); for (const [id, l] of Object.entries(c?.keys || {})) { const k = l.find((q) => q.t === t); if (k) A.setKey(c, id, t, k.v, e); } }
      if (done) this.app.commit(); else this.app.live();
      return;
    }
    if (!s) return this.app.say('緩急は、キーフレームが 2 つ以上ある項目に付けられます');
    // 同じ時刻のキーはまとめて変える（X と Y の動きがばらばらにならないように）
    const ids = $('easeAll').checked ? s.ids : [s.id];
    this.app.begin();
    for (const id of ids) { const k = s.c.keys[id].find((q) => q.t === s.a.t); if (k) A.setKey(s.c, id, k.t, k.v, e); }
    if (done) this.app.commit(); else this.app.live();
  }
  draw() {
    const { cv, g } = this;
    if (!cv.offsetParent) return;
    const w = cv.clientWidth, h = cv.clientHeight, r = devicePixelRatio;
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    g.setTransform(r, 0, 0, r, 0, 0);
    g.fillStyle = '#151412'; g.fillRect(0, 0, w, h);
    const X = (x) => w * (0.08 + 0.84 * x), Y = (y) => (h * (1.5 - y)) / 2;
    g.strokeStyle = '#3b3733'; g.lineWidth = 1;
    for (const n of [0, 0.5, 1]) { g.beginPath(); g.moveTo(X(n), 0); g.lineTo(X(n), h); g.moveTo(0, Y(n)); g.lineTo(w, Y(n)); g.stroke(); }
    const s = this.seg(), sel = $('graphProp');
    const sig = s ? s.ids.join() : '';
    if (sel.dataset.sig !== sig) { sel.dataset.sig = sig; sel.replaceChildren(...(s?.ids || []).map((i) => new Option(A.PROPS[i][0], i))); }
    sel.disabled = $('repSel').disabled = !s; $('repSel').value = (s && s.c.rep?.[s.id]) || '';
    for (const b of $('easeList').children) b.classList.toggle('on', !!s && JSON.stringify(A.EASES[b.dataset.ease][1]) === JSON.stringify(s.a.e));
    if (!s) { g.fillStyle = '#a69c91'; g.font = '12px "Yu Gothic UI"'; g.textAlign = 'center'; g.fillText('キーフレームを 2 つ以上', w / 2, h / 2 - 10); g.fillText('打つと編集できます', w / 2, h / 2 + 8); g.textAlign = 'left'; return; }
    sel.value = s.id;
    g.strokeStyle = '#d68534'; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i <= 100; i++) g.lineTo(X(i / 100), Y(A.ease(s.a.e, i / 100)));
    g.stroke();
    if (Array.isArray(s.a.e)) {
      const [a, b, c, d] = s.a.e;
      g.strokeStyle = '#a69c91'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(a), Y(b)); g.moveTo(X(1), Y(1)); g.lineTo(X(c), Y(d)); g.stroke();
      g.fillStyle = '#fff1dc'; for (const [x, y] of [[a, b], [c, d]]) { g.beginPath(); g.arc(X(x), Y(y), 5, 0, 7); g.fill(); }
    }
    const k = (s.t - s.a.t) / (s.b.t - s.a.t);
    if (k >= 0 && k <= 1) { g.fillStyle = '#ff5a45'; g.fillRect(X(k), 0, 1, h); g.beginPath(); g.arc(X(k), Y(A.ease(s.a.e, k)), 3.5, 0, 7); g.fill(); }
  }
}
