// 線のぷるぷる。絵をノイズで少しだけ歪ませ、数コマごとに別の形へパッと切り替える（描き直した線のように見せる）
// 形は POSES 個を順にくり返す。プロジェクトのコマの番号だけで決まるので、プレビューと書き出し、分割した前後で同じ形になる
// clip.boil = 入 / 切、blA = 強さ、blF = 細かさ、blN = 切り替える間隔（コマ。なければ stepOf が決める）
import { valueAt } from './anim.js';

export const BOIL_KINDS = ['image', 'flip', 'draw', 'video', 'text', 'voice', 'shape'];
export const POSES = 3;
// はじめの間隔。フレームレートによらず、1 秒に 8 回くらい切り替わるようにする
export const stepOf = (p) => Math.max(1, Math.round(p.fps / 8));
export function poseAt(p, c, t) {
  const n = Math.floor(Math.round(c.start + t) / Math.max(1, Math.round(c.blN || stepOf(p)))); // 動きのぶれで半端な時刻が来ても、2 つの形が混ざらないように丸める
  return ((n % POSES) + POSES) % POSES;
}
// 歪ませ方。長さは拡大率 100% のときのプロジェクトの px。掛けないなら null
export function boilAt(p, c, t) {
  if (!c.boil) return null;
  const u = p.height / 1080, cell = 240 * (14 / 240) ** (valueAt(c, 'blF', t) / 100) * u;
  const amp = Math.min((valueAt(c, 'blA', t) / 100) * 20 * u, cell * 0.3); // 細かいのに大きく動かすと絵が裏返るので、細かさに合わせて抑える
  return amp > 0 ? { amp, cell, seed: poseAt(p, c, t) + (c.layer % 17) * POSES } : null;
}
