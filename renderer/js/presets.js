// 設定欄の「ひな形から選ぶ」。選ぶと、その欄の項目をいったん元に戻してから値を入れる
import { PROPS } from './anim.js';
import { newCloop } from './clipanim.js';
import { GRADE_LIST } from './grade.js';

// [名前, (p: プロジェクト) → 値]。c.keys は、同じ欄の項目だけ消す
const deco = (color, tg2, o) => (p, c) => { const s = c?.size || p.height / 10, w = (k) => Math.max(1, Math.round(s * k)); return { color, tg2, ...(typeof o === 'function' ? o(w) : o) }; };
export const PRESETS = {
  letter: { ids: ['tgA', 'st2W', 'st3W'], extra: { tg2: null, tg3: null, st2: null, st3: null }, list: {
    gold: ['金', deco('#fff3b0', '#9c5a08', (w) => ({ tg3: '#f2b632', stroke: '#4a2500', strokeW: w(0.04), st2: '#fff0b8', st2W: w(0.025) }))], silver: ['銀', deco('#ffffff', '#6f7c8c', (w) => ({ tg3: '#c3ccd6', stroke: '#2a323c', strokeW: w(0.04), st2: '#eef3f8', st2W: w(0.025) }))],
    sunset: ['夕焼け', deco('#ffe26b', '#e0357c', { tg3: '#ff8a3c' })], ice: ['氷', deco('#ffffff', '#3b9be8', (w) => ({ stroke: '#0e3f78', strokeW: w(0.05) }))], pop: ['ポップ（白と色の縁）', (p, c) => deco(c?.color || '#ffffff', null, (w) => ({ stroke: '#ffffff', strokeW: w(0.06), st2: '#ff5a8a', st2W: w(0.06) }))(p, c)],
    title: ['番組テロップ（三重の縁）', deco('#fff48a', '#ff9a1f', (w) => ({ stroke: '#8a1200', strokeW: w(0.05), st2: '#ffffff', st2W: w(0.05), st3: '#1b1b1b', st3W: w(0.05) }))], rainbow: ['虹（横に変わる）', deco('#ff5a6e', '#5b8cff', { tg3: '#ffe14d', tgA: 0 })] } },
  fx: { ids: ['fxGl', 'fxRgb', 'fxWave', 'fxWaveL', 'fxWaveS', 'fxVhs', 'fxZoom', 'fxSpin', 'fxDir', 'fxDirA', 'fxTwist', 'fxBulge', 'fxNoise', 'fxVig'], list: {
    glitch: ['グリッチ', () => ({ fxGl: 45, fxRgb: 10 })], rgb: ['色ずれ', () => ({ fxRgb: 25 })], vhs: ['古いビデオ', () => ({ fxVhs: 60, fxVig: 30 })], film: ['古い映画', () => ({ fxNoise: 25, fxVig: 70 })], water: ['水の中', () => ({ fxWave: 14, fxWaveL: 260, fxWaveS: 0.6 })], heat: ['かげろう', () => ({ fxWave: 4, fxWaveL: 60, fxWaveS: 1.8 })],
    rush: ['集中（放射状のぼけ）', () => ({ fxZoom: 35 })], speed: ['横に流れるぼけ', () => ({ fxDir: 60 })], whirl: ['回るぼけ', () => ({ fxSpin: 35 })], swirl: ['うずまき', () => ({ fxTwist: 45 })], fish: ['魚眼', () => ({ fxBulge: 55, fxVig: 30 })] } },
  grade: { ids: ['bright', 'contrast', 'sat', 'hue', 'temp', 'tint', 'shLift', 'hiLift', 'vib', 'fade'], extra: { tone: null }, list: GRADE_LIST },
  echo: { ids: ['ecN', 'ecT', 'ecO'], list: { soft: ['うすい残像', () => ({ ecN: 5, ecT: 2, ecO: 45 })], many: ['たくさんの残像', () => ({ ecN: 12, ecT: 2, ecO: 70 })], strobe: ['コマ送りの残像', () => ({ ecN: 5, ecT: 6, ecO: 80 })] } },
  repeat: { ids: ['rpN', 'rpX', 'rpY', 'rpC', 'rpR', 'rpS', 'rpO', 'rpT'], extra: { rpMid: false, rpUp: false }, list: {
    row: ['横に並べる', (p) => ({ rpN: 5, rpX: Math.round(p.width * 0.18), rpMid: true })], column: ['縦に並べる', (p) => ({ rpN: 4, rpY: Math.round(p.height * 0.22), rpMid: true })], ring: ['円に並べる', (p) => ({ rpN: 8, rpC: Math.round(p.height * 0.33) })], stairs: ['ななめに重ねる', (p) => ({ rpN: 6, rpX: Math.round(p.width * 0.03), rpY: Math.round(p.height * 0.05), rpO: 80 })],
    tunnel: ['奥へ続くトンネル', () => ({ rpN: 10, rpS: 78, rpR: 8 })], fan: ['扇に広げる', () => ({ rpN: 7, rpR: 14, rpMid: true, rpO: 90 })], follow: ['少しずつ遅れて追いかける', () => ({ rpN: 6, rpT: 0.08, rpO: 75, rpS: 94 })] } },
  sound: { ids: ['auS', 'auX', 'auY', 'auR', 'auG', 'auB', 'auO'], list: {
    beat: ['ドンドン大きくなる', () => ({ auS: 30, auBand: 'low' })], hop: ['はねる', (p) => ({ auY: Math.round(p.height * 0.12), auBand: 'low' })], quake: ['ゆれる', (p) => ({ auX: Math.round(p.height * 0.03), auR: 2, auBand: 'low' })], shine: ['光る', () => ({ auG: 90, auB: 40, auBand: 'all' })], appear: ['鳴ったときだけ見える', () => ({ auO: 100, auBand: 'low' })], sway: ['左右に傾く', () => ({ auR: 15, auBand: 'low' })] } },
  solid: { ids: ['rx', 'ry', 'persp', 'qx0', 'qy0', 'qx1', 'qy1', 'qx2', 'qy2', 'qx3', 'qy3'], list: {
    lean: ['ななめに置く', () => ({ rx: 12, ry: -28 })], floor: ['床に寝かせる', () => ({ rx: 62 })], wallL: ['左の壁', () => ({ ry: 55 })], wallR: ['右の壁', () => ({ ry: -55 })], crawl: ['奥へ流れる字幕', () => ({ rx: 50, persp: 180 })], tilt: ['立体にゆれ続ける', () => ({ cloop: newCloop('tilt') })] } },
};
export function applyPreset(p, c, group, id) {
  const { ids, extra, list } = PRESETS[group];
  if (c.keys) { c.keys = { ...c.keys }; for (const k of ids) delete c.keys[k]; }
  if (c.rep) { c.rep = { ...c.rep }; for (const k of ids) delete c.rep[k]; }
  for (const k of ids) if (PROPS[k]) delete c[k];
  Object.assign(c, extra, id ? list[id][1](p, c) : {});
}
