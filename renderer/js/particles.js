// 粒（紙吹雪・雪など）。1 粒ごとの動きを式で決めるので、どの時刻からでも同じ絵になる
const rnd = (n, k) => { const x = Math.sin(n * 127.1 + k * 311.7 + 0.5) * 43758.5453; return x - Math.floor(x); };
const TAU = Math.PI * 2;
// n: 1 秒に出る数  life: 秒  size: 高さ 1080 のときの px  mode: fall 上から / rise 下から / area 全体 / jet 吹き出す / burst 1 回はじける / fire くり返しはじける
export const PARTICLES = {
  confetti: { name: '紙吹雪', mode: 'fall', n: 45, life: 6, size: 22, vy: 230, sway: 60, shape: 'paper', colors: ['#ff5d73', '#ffd166', '#06d6a0', '#4cc9f0', '#b388ff', '#ff9f43'] },
  cracker: { name: 'クラッカー（1 回はじける）', mode: 'burst', n: 170, life: 3.2, size: 20, v: 1900, drag: 2.6, g: 620, shape: 'paper', colors: ['#ff5d73', '#ffd166', '#06d6a0', '#4cc9f0', '#b388ff', '#ff9f43'] },
  snow: { name: '雪', mode: 'fall', n: 34, life: 11, size: 15, vy: 120, sway: 45, shape: 'soft', colors: ['#ffffff'] },
  sakura: { name: '花びら', mode: 'fall', n: 13, life: 9, size: 30, vy: 150, sway: 130, wind: 70, shape: 'petal', colors: ['#ffc4d6', '#ffb0c8', '#ffd9e4'] },
  rain: { name: '雨', mode: 'fall', n: 260, life: 0.85, size: 60, vy: 1600, sway: 0, wind: 90, shape: 'streak', colors: ['#bcd7ee'] },
  kira: { name: 'キラキラ', mode: 'area', n: 26, life: 1.4, size: 34, shape: 'star', colors: ['#fff6c9', '#ffffff', '#ffe08a'], add: true },
  dust: { name: '光の粒', mode: 'area', n: 14, life: 6, size: 40, drift: 40, shape: 'soft', colors: ['#ffd9a0', '#fff1d6', '#ffc06a'], alpha: 0.55, add: true },
  bubble: { name: '泡', mode: 'rise', n: 9, life: 9, size: 46, vy: 150, sway: 40, shape: 'ring', colors: ['#d8f3ff'] },
  spark: { name: '火花が吹き出す', mode: 'jet', n: 130, life: 1.1, size: 9, v: 900, drag: 1.2, g: 1100, shape: 'trail', colors: ['#fff3b0', '#ffc14d', '#ff8a2a'], add: true },
  fire: { name: '花火', mode: 'fire', n: 90, life: 1.9, size: 9, v: 620, drag: 2.2, g: 170, shape: 'trail', colors: ['#ff6b6b', '#ffd93d', '#6bcbff', '#c77dff', '#7ae582'], add: true },
  ember: { name: '火の粉', mode: 'rise', n: 30, life: 5, size: 9, vy: 260, sway: 50, shape: 'soft', colors: ['#ff9a3c', '#ff6a2a', '#ffd27a'], add: true },
};
// 時刻 t（秒）に見えている粒 [{ x, y, s, a, r, f, vx, vy, color }]。座標は中心から、高さ 1080 を基準にした px
export function particlesAt(c, t, W, H) {
  const k = PARTICLES[c.ptKind] || PARTICLES.confetti, seed = c.seed || 1, out = [], N = k.n * ((c.ptN ?? 100) / 100), wind = (c.ptWind || 0) + (k.wind || 0), size = k.size * ((c.ptSize ?? 100) / 100);
  t *= (c.ptSpeed ?? 100) / 100;
  if (t < 0) return out;
  const wide = N * (k.mode === 'fall' || k.mode === 'rise' || k.mode === 'area' ? W / 1920 : 1); // 画面の広さに合わせた数
  const one = (i, age, born, cx = 0, cy = 0, tint = null) => {
    if (age < 0 || age > k.life) return;
    const q = (n) => rnd(i + seed * 17, n), u = age / k.life, s = size * (0.5 + q(1)), o = { s, a: k.alpha ?? 1, r: q(2) * TAU + (q(3) - 0.5) * 7 * age, f: Math.cos(q(4) * TAU + (2 + q(5) * 5) * age), color: tint || k.colors[Math.floor(q(6) * k.colors.length)], vx: 0, vy: 0 };
    if (k.v) { // 勢いよく出て、空気で遅くなり、落ちる
      const a = k.mode === 'jet' ? -Math.PI / 2 + (q(7) - 0.5) * 0.9 : k.mode === 'burst' ? -Math.PI / 2 + (q(7) - 0.5) * 3.6 : q(7) * TAU, v = k.v * (k.mode === 'fire' ? 0.75 + 0.35 * q(8) : 0.25 + 0.85 * q(8)), e = Math.exp(-k.drag * age), d = (1 - e) / k.drag, vt = k.g / k.drag;
      o.x = cx + Math.cos(a) * v * d + wind * age; o.y = cy + Math.sin(a) * v * d + vt * (age - d); o.vx = Math.cos(a) * v * e + wind; o.vy = Math.sin(a) * v * e + vt * (1 - e);
      o.a *= Math.min(1, (1 - u) * (k.mode === 'burst' ? 4 : 1.6)); if (k.mode === 'burst') o.x += Math.sin(age * (2 + q(9) * 3) + q(10) * TAU) * 24 * Math.min(1, age);
    } else {
      const far = 0.6 + 0.8 * q(1), sway = Math.sin(age * (0.7 + q(9) * 1.3) + q(10) * TAU) * (k.sway || 0) + wind * age;
      if (k.mode === 'area') { o.x = (q(7) - 0.5) * W + (q(11) - 0.5) * (k.drift || 0) * age; o.y = (q(8) - 0.5) * H + (q(12) - 0.5) * (k.drift || 0) * age; o.a *= Math.sin(Math.PI * u) ** 1.2; o.r = q(2) * 0.6; } else {
        const y = k.vy * far * age; o.x = (q(7) - 0.5) * (W + Math.abs(wind) * k.life) - (wind * k.life) / 2 + sway; o.y = k.mode === 'fall' ? -H / 2 - s + y : H / 2 + s - y; o.vx = wind; o.vy = k.vy * far;
        if (k.mode === 'rise') o.a *= Math.min(1, (1 - u) * 2.5); if (o.y > H / 2 + s * 2 || o.y < -H / 2 - s * 2) return;
      }
      if (o.x < -W / 2 - s * 2 || o.x > W / 2 + s * 2) return;
    }
    out.push(o);
  };
  if (k.mode === 'burst') for (let i = 0; i < N; i++) one(i, t - rnd(i, 13) * 0.05, 0);
  else if (k.mode === 'fire') for (let b = Math.max(0, Math.floor((t - k.life) / 0.8)); b * 0.8 <= t; b++) { const cx = (rnd(b + seed, 21) - 0.5) * W * 0.7, cy = (rnd(b + seed, 22) - 0.75) * H * 0.6, tint = k.colors[Math.floor(rnd(b + seed, 23) * k.colors.length)]; for (let i = 0; i < N; i++) one(b * 997 + i, t - b * 0.8, 0, cx, cy, tint); } else {
    // はじめから画面いっぱいにするときは、出始めより前の粒も出しておく
    const lead = c.ptFull === false || k.mode === 'jet' ? 0 : k.life;
    for (let i = Math.max(0, Math.ceil((t + lead - k.life) * wide)); i <= (t + lead) * wide; i++) one(i, t + lead - i / wide);
  }
  return out;
}
let dots = new Map();
function soft(color) { // ふちがぼけた丸
  let s = dots.get(color); if (s) return s;
  s = new OffscreenCanvas(64, 64); const g = s.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, color); r.addColorStop(0.35, `${color}cc`); r.addColorStop(1, `${color}00`); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  if (dots.size > 60) dots = new Map(); dots.set(color, s); return s;
}
// g の座標は、中心が原点
export function drawParticles(g, c, list, color) {
  const k = PARTICLES[c.ptKind] || PARTICLES.confetti;
  if (k.add) g.globalCompositeOperation = 'lighter';
  for (const o of list) {
    const s = o.s, col = color || o.color;
    g.save(); g.globalAlpha = Math.max(0, Math.min(1, o.a)); g.translate(o.x, o.y); g.fillStyle = g.strokeStyle = col;
    if (k.shape === 'paper') { g.rotate(o.r); g.scale(1, Math.max(0.08, Math.abs(o.f))); if (o.f < 0) g.filter = 'none'; g.fillRect(-s / 2, -s * 0.32, s, s * 0.64); if (o.f < 0) { g.fillStyle = '#00000030'; g.fillRect(-s / 2, -s * 0.32, s, s * 0.64); } }
    else if (k.shape === 'soft') g.drawImage(soft(col), -s, -s, s * 2, s * 2);
    else if (k.shape === 'petal') { g.rotate(o.r); g.scale(1, 0.35 + 0.65 * Math.abs(o.f)); g.beginPath(); g.moveTo(0, s * 0.5); g.bezierCurveTo(-s * 0.55, s * 0.1, -s * 0.35, -s * 0.5, -s * 0.08, -s * 0.5); g.lineTo(0, -s * 0.36); g.lineTo(s * 0.08, -s * 0.5); g.bezierCurveTo(s * 0.35, -s * 0.5, s * 0.55, s * 0.1, 0, s * 0.5); g.fill(); }
    else if (k.shape === 'star') { g.rotate(o.r); const m = s * (0.4 + 0.6 * o.a); g.drawImage(soft(col), -m * 0.5, -m * 0.5, m, m); g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, r = i % 2 ? m * 0.09 : m; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.fill(); }
    else if (k.shape === 'ring') { g.lineWidth = Math.max(1.5, s * 0.05); g.beginPath(); g.arc(0, 0, s / 2, 0, TAU); g.globalAlpha *= 0.12; g.fill(); g.globalAlpha /= 0.12; g.globalAlpha *= 0.8; g.stroke(); g.lineCap = 'round'; g.beginPath(); g.arc(0, 0, s * 0.34, 3.5, 4.4); g.stroke(); }
    else if (k.shape === 'streak') { const v = Math.hypot(o.vx, o.vy) || 1; g.globalAlpha *= 0.5; g.lineWidth = Math.max(1, s * 0.035); g.beginPath(); g.moveTo(0, 0); g.lineTo((-o.vx / v) * s, (-o.vy / v) * s); g.stroke(); }
    else { g.lineCap = 'round'; g.lineWidth = s * 0.6; g.beginPath(); g.moveTo(0, 0); g.lineTo(-o.vx * 0.03, -o.vy * 0.03 - 0.01); g.stroke(); g.drawImage(soft(col), -s * 1.6, -s * 1.6, s * 3.2, s * 3.2); }
    g.restore();
  }
}
