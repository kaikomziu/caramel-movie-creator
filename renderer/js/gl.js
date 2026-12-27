// GPU で描く部分。立体の回転や四隅の変形（warp）と、動く効果（effect）。どちらも画面と同じ大きさの canvas を返すので、すぐ写して使う
let S;
const VERT = '#version 300 es\nin vec4 a;in vec2 b;out vec2 v;void main(){v=b;gl_Position=a;}';
const WARP = '#version 300 es\nprecision highp float;in vec2 v;uniform sampler2D s;out vec4 o;void main(){o=texture(s,v);}';
// 明るさを透明さに変える（明るさで切り抜くとき）
const LUMA = '#version 300 es\nprecision highp float;in vec2 v;uniform sampler2D s;out vec4 o;void main(){vec4 c=texture(s,v);o=vec4(dot(c.rgb,vec3(.2126,.7152,.0722)));}';
// 線のぷるぷる。なめらかなノイズで絵をずらす。S は絵の大きさ（プロジェクトの px）。keep なら、絵の端に近いほど端へ向かう揺れを弱めて、すき間が出ないようにする
const BOIL = `#version 300 es
precision highp float;precision highp int;in vec2 v;uniform sampler2D s;out vec4 o;uniform vec2 S;uniform float amp,cell,seed,keep;
vec2 h(ivec2 p,uint n){uvec3 q=uvec3(uint(p.x+4096),uint(p.y+4096),uint(seed)*7u+n);q=q*1664525u+1013904223u;q.x+=q.y*q.z;q.y+=q.z*q.x;q.z+=q.x*q.y;q^=q>>16u;q.x+=q.y*q.z;q.y+=q.z*q.x;return vec2(q.xy>>8u)/8388608.-1.;}
vec2 N(vec2 p,uint n){ivec2 i=ivec2(floor(p));vec2 f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i,n),h(i+ivec2(1,0),n),f.x),mix(h(i+ivec2(0,1),n),h(i+ivec2(1,1),n),f.x),f.y);}
void main(){vec2 p=v*S,d=(N(p/cell,0u)+.4*N(p/cell*2.1+17.3,3u))*amp;if(keep>0.)d*=smoothstep(vec2(0),vec2(amp*3.),min(p,S-p));o=texture(s,(p+d)/S);}`;
const FX = `#version 300 es
precision highp float;in vec2 v;uniform sampler2D s;out vec4 o;
uniform vec2 R,C,dir;uniform vec4 vw;uniform float rad,unit,time,seed,gl,rgb,wave,wl,wp,vhs,zb,sb,twist,bulge,noise,vig,wh,cell;
float h(vec2 p){p=fract(p*vec2(.1031,.1030)+seed*.137);p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.13);}
// vw: 切り替え用の、画面ごとのずれ・拡大・回転。画面の外は鏡のように折り返す
vec4 T(vec2 p){if(vw.z>0.){vec2 d=(p-R*.5-vw.xy)/vw.z;float c=cos(vw.w),n=sin(vw.w);p=R*.5+mat2(c,-n,n,c)*d;}vec2 u=abs(p/R);u=1.-abs(1.-u);return texture(s,u);}
vec2 D(vec2 p){
  if(cell>1.)p=(floor((p-C)/cell)+.5)*cell+C;
  vec2 d=p-C;float r=length(d)/rad;
  if(twist!=0.&&r<1.){float a=twist*(1.-r)*(1.-r),c=cos(a),n=sin(a);d=mat2(c,n,-n,c)*d;}
  if(bulge!=0.&&r<1.&&r>0.)d*=pow(r,bulge);
  p=C+d;
  if(wave!=0.)p+=vec2(wave*sin(p.y/wl*6.2832+wp),.5*wave*sin(p.x/wl*5.+wp*1.1));
  float k=floor(time*14.);
  if(gl>0.){float y=p.y/unit;for(int i=0;i<3;i++){float b=floor(y/(26.+float(i)*47.));if(h(vec2(b+float(i)*91.,k))<gl*.28)p.x+=(h(vec2(b,k+7.))-.5)*gl*unit*330.;}}
  if(vhs>0.){float y=floor(p.y/unit/2.),q=floor(time*30.);p.x+=(h(vec2(y,q))-.5)*vhs*unit*7.;
    float b=fract(p.y/R.y-time*.13);p.x+=vhs*unit*46.*smoothstep(.06,0.,abs(b-.5))*(h(vec2(floor(y/2.),q+3.))-.2);}
  return p;}
void main(){
  vec2 P=v*R,d=P-C;float sp=rgb;
  if(gl>0.)sp+=gl*unit*26.*(h(vec2(floor(time*14.),5.))-.25);
  if(vhs>0.)sp+=vhs*unit*4.;
  int n=(zb!=0.||sb!=0.||dir!=vec2(0))?40:1;vec4 c=vec4(0);
  for(int i=0;i<n;i++){
    float t=n>1?(float(i)+.5)/float(n)-.5:0.;
    vec2 q=d;if(sb!=0.){float a=sb*t,x=cos(a),y=sin(a);q=mat2(x,y,-y,x)*q;}
    q=C+q*(1.+zb*t*.6)+dir*t;
    if(sp!=0.){vec4 r=T(D(q+vec2(sp,0))),g=T(D(q)),b=T(D(q-vec2(sp,0)));c+=vec4(r.r,g.g,b.b,max(g.a,max(r.a,b.a)));}else c+=T(D(q));
  }
  c/=float(n);
  if(vhs>0.){float l=dot(c.rgb,vec3(.3,.59,.11));c.rgb=mix(c.rgb,vec3(l),vhs*.3);c.rgb*=1.-vhs*.22*(.5+.5*sin(P.y/unit*2.1));c.rgb+=vec3(.05,.03,.06)*vhs*c.a;}
  float gr=noise+vhs*.18;if(gr>0.)c.rgb+=(h(floor(P/unit/1.5)+floor(time*24.)*vec2(17.,31.))-.5)*gr*c.a;
  if(vig>0.)c.rgb*=1.-vig*smoothstep(.35,1.05,length(d)/rad);
  if(wh>0.)c.rgb=mix(c.rgb,vec3(c.a),min(1.,wh));
  o=vec4(clamp(c.rgb,0.,c.a),c.a);
}`;
// 色の仕上げ。値は grade.js の gradeAt。色は不透明にしたときの値で計算する
const GRADE = `#version 300 es
precision highp float;precision highp sampler3D;in vec2 v;uniform sampler2D s,cv;uniform sampler3D lut;out vec4 o;uniform float temp,tint,sh,hi,vib,fade,tone,amount,n;
const vec3 L=vec3(.2126,.7152,.0722);
void main(){vec4 c=texture(s,v);if(c.a<=0.){o=vec4(0);return;}vec3 x=c.rgb/c.a;
  vec3 g=vec3(1.+.3*temp+.1*tint,1.-.2*tint,1.-.35*temp+.1*tint);x*=g/dot(g,L);
  float l=clamp(dot(x,L),0.,1.);
  if(sh!=0.||hi!=0.){float a=mix(l,pow(l,exp2(-sh*.9)),1.-smoothstep(.15,.75,l));a+=mix(0.,1.-pow(1.-l,exp2(hi*.9))-l,smoothstep(.25,.85,l));x*=a/max(l,.002);}
  if(vib!=0.){x=clamp(x,0.,1.);float m=max(x.r,max(x.g,x.b))-min(x.r,min(x.g,x.b));x=mix(vec3(dot(x,L)),x,1.+vib*(vib>0.?1.-m:1.));}
  if(fade>0.)x=mix(x,.15+.72*x,fade);
  x=clamp(x,0.,1.);
  if(tone>0.){vec3 q=(x*255.+.5)/256.;x=vec3(texture(cv,vec2(q.r,.5)).r,texture(cv,vec2(q.g,.5)).g,texture(cv,vec2(q.b,.5)).b);}
  if(amount>0.)x=mix(x,texture(lut,(x*(n-1.)+.5)/n).rgb,amount);
  o=vec4(x*c.a,c.a);}`;
function setup() {
  const cv = new OffscreenCanvas(16, 16), G = cv.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!G) throw new Error('この PC では立体の変形と動く効果を使えません（WebGL2 がありません）');
  const prog = (f) => {
    const p = G.createProgram();
    for (const [t, src] of [[G.VERTEX_SHADER, VERT], [G.FRAGMENT_SHADER, f]]) { const o = G.createShader(t); G.shaderSource(o, src); G.compileShader(o); if (!G.getShaderParameter(o, G.COMPILE_STATUS)) throw new Error(G.getShaderInfoLog(o)); G.attachShader(p, o); }
    G.bindAttribLocation(p, 0, 'a'); G.bindAttribLocation(p, 1, 'b'); G.linkProgram(p);
    const at = {}; return { p, u: (n) => (at[n] ??= G.getUniformLocation(p, n)) };
  };
  G.bindBuffer(G.ARRAY_BUFFER, G.createBuffer());
  G.enableVertexAttribArray(0); G.enableVertexAttribArray(1); G.vertexAttribPointer(0, 4, G.FLOAT, false, 24, 0); G.vertexAttribPointer(1, 2, G.FLOAT, false, 24, 16);
  G.pixelStorei(G.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const any = G.getExtension('EXT_texture_filter_anisotropic'), tex = [0, 1].map((i) => {
    const t = G.createTexture(); G.bindTexture(G.TEXTURE_2D, t);
    for (const [a, b] of [[G.TEXTURE_WRAP_S, G.CLAMP_TO_EDGE], [G.TEXTURE_WRAP_T, G.CLAMP_TO_EDGE], [G.TEXTURE_MAG_FILTER, G.LINEAR], [G.TEXTURE_MIN_FILTER, i ? G.LINEAR : G.LINEAR_MIPMAP_LINEAR]]) G.texParameteri(G.TEXTURE_2D, a, b);
    if (!i && any) G.texParameterf(G.TEXTURE_2D, any.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, G.getParameter(any.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  });
  const curve = G.createTexture(); G.bindTexture(G.TEXTURE_2D, curve); for (const [a, b] of [[G.TEXTURE_WRAP_S, G.CLAMP_TO_EDGE], [G.TEXTURE_WRAP_T, G.CLAMP_TO_EDGE], [G.TEXTURE_MAG_FILTER, G.LINEAR], [G.TEXTURE_MIN_FILTER, G.LINEAR]]) G.texParameteri(G.TEXTURE_2D, a, b);
  S = { cv, G, grade: prog(GRADE), curve, luts: new Map(), warp: prog(WARP), luma: prog(LUMA), boil: prog(BOIL), fx: prog(FX), tex };
  cv.addEventListener('webglcontextlost', () => { S = null; }); // GPU がリセットされたら、次に使うときに作り直す
}
function begin(pr, i, img, W, H) {
  if (!S || S.G.isContextLost()) setup();
  const { cv, G } = S;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  G.viewport(0, 0, W, H); G.clearColor(0, 0, 0, 0); G.clear(G.COLOR_BUFFER_BIT);
  G.useProgram(S[pr].p); G.bindTexture(G.TEXTURE_2D, S.tex[i]); G.texImage2D(G.TEXTURE_2D, 0, G.RGBA, G.RGBA, G.UNSIGNED_BYTE, img);
  return S;
}
// m: 絵の上の場所 (u, v = 0〜1) → 画面の px の 3x3（行ごと）。遠近も含む
export function warp(img, m, W, H) {
  const { G, cv } = begin('warp', 0, img, W, H), pts = [];
  G.generateMipmap(G.TEXTURE_2D);
  for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const x = m[0] * u + m[1] * v + m[2], y = m[3] * u + m[4] * v + m[5], w = m[6] * u + m[7] * v + m[8]; pts.push((x / W) * 2 - w, w - (y / H) * 2, 0, w, u, v); }
  G.bufferData(G.ARRAY_BUFFER, new Float32Array(pts), G.STREAM_DRAW); G.drawArrays(G.TRIANGLE_STRIP, 0, 4);
  return cv;
}
// 格子で曲げる。at は点ごとに [画面 x, y（-1〜1）, 絵の u, v]、点は横 nx + 1・縦 ny + 1 個
export function mesh(img, at, nx, ny, W, H) {
  const { G, cv } = begin('warp', 1, img, W, H), out = new Float32Array(nx * ny * 36); let n = 0;
  const put = (i, j) => { const k = (j * (nx + 1) + i) * 4; out[n++] = at[k]; out[n++] = at[k + 1]; out[n++] = 0; out[n++] = 1; out[n++] = at[k + 2]; out[n++] = at[k + 3]; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { put(i, j); put(i + 1, j); put(i, j + 1); put(i + 1, j); put(i + 1, j + 1); put(i, j + 1); }
  G.bufferData(G.ARRAY_BUFFER, out, G.STREAM_DRAW); G.drawArrays(G.TRIANGLES, 0, nx * ny * 6);
  return cv;
}
export function luma(img) {
  const { G, cv } = begin('luma', 1, img, img.width, img.height);
  G.bufferData(G.ARRAY_BUFFER, new Float32Array([-1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, 1, 0, 1, 1, -1, 0, 1, 1, 1]), G.STREAM_DRAW); G.drawArrays(G.TRIANGLE_STRIP, 0, 4);
  return cv;
}
// 戻り値は img と同じ大きさ。次に GPU を使うまでに写すこと
export function shiver(img, w, h, { amp, cell, seed }, keep) {
  const { G, cv, boil } = begin('boil', 1, img, img.width, img.height);
  G.uniform2f(boil.u('S'), w, h); for (const [n, x] of Object.entries({ amp, cell, seed, keep: keep ? 1 : 0 })) G.uniform1f(boil.u(n), x);
  G.bufferData(G.ARRAY_BUFFER, new Float32Array([-1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, 1, 0, 1, 1, -1, 0, 1, 1, 1]), G.STREAM_DRAW); G.drawArrays(G.TRIANGLE_STRIP, 0, 4);
  return cv;
}
const NAMES = ['rad', 'unit', 'time', 'seed', 'gl', 'rgb', 'wave', 'wl', 'wp', 'vhs', 'zb', 'sb', 'twist', 'bulge', 'noise', 'vig', 'wh', 'cell'];
export function effect(img, o) {
  const W = img.width, H = img.height, { G, cv, fx } = begin('fx', 1, img, W, H);
  for (const n of NAMES) G.uniform1f(fx.u(n), o[n] || 0);
  G.uniform2f(fx.u('R'), W, H); G.uniform2f(fx.u('C'), o.cx, o.cy); G.uniform2f(fx.u('dir'), o.dx || 0, o.dy || 0); G.uniform4f(fx.u('vw'), ...(o.view || [0, 0, 0, 0]));
  G.bufferData(G.ARRAY_BUFFER, new Float32Array([-1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, 1, 0, 1, 1, -1, 0, 1, 1, 1]), G.STREAM_DRAW); G.drawArrays(G.TRIANGLE_STRIP, 0, 4);
  return cv;
}
// 色の仕上げ。o は grade.js の gradeAt、curve は toneBytes の結果。戻り値は img と同じ大きさ
export function tint(img, o, curve) {
  const { G, cv, grade: pr } = begin('grade', 1, img, img.width, img.height);
  G.pixelStorei(G.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); G.pixelStorei(G.UNPACK_ALIGNMENT, 1);
  G.activeTexture(G.TEXTURE1); G.bindTexture(G.TEXTURE_2D, S.curve); if (curve) G.texImage2D(G.TEXTURE_2D, 0, G.RGBA, 256, 1, 0, G.RGBA, G.UNSIGNED_BYTE, curve);
  G.activeTexture(G.TEXTURE2);
  if (o.lut) {
    let t = S.luts.get(o.lut.id); if (t) G.bindTexture(G.TEXTURE_3D, t);
    else { t = G.createTexture(); G.bindTexture(G.TEXTURE_3D, t); for (const [a, b] of [[G.TEXTURE_WRAP_S, G.CLAMP_TO_EDGE], [G.TEXTURE_WRAP_T, G.CLAMP_TO_EDGE], [G.TEXTURE_WRAP_R, G.CLAMP_TO_EDGE], [G.TEXTURE_MAG_FILTER, G.LINEAR], [G.TEXTURE_MIN_FILTER, G.LINEAR]]) G.texParameteri(G.TEXTURE_3D, a, b); G.texImage3D(G.TEXTURE_3D, 0, G.RGB8, o.lut.n, o.lut.n, o.lut.n, 0, G.RGB, G.UNSIGNED_BYTE, o.lut.bytes); S.luts.set(o.lut.id, t); }
  }
  G.activeTexture(G.TEXTURE0); G.pixelStorei(G.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); G.pixelStorei(G.UNPACK_ALIGNMENT, 4);
  G.uniform1i(pr.u('cv'), 1); G.uniform1i(pr.u('lut'), 2); for (const [n, x] of Object.entries({ temp: o.temp, tint: o.tint, sh: o.shLift, hi: o.hiLift, vib: o.vib, fade: o.fade, tone: curve ? 1 : 0, amount: o.lut ? o.amount : 0, n: o.lut?.n || 2 })) G.uniform1f(pr.u(n), x);
  G.bufferData(G.ARRAY_BUFFER, new Float32Array([-1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, 1, 0, 1, 1, -1, 0, 1, 1, 1]), G.STREAM_DRAW); G.drawArrays(G.TRIANGLE_STRIP, 0, 4);
  return cv;
}
// ---- 3x3 の行列（行ごとに 9 個）
export const mul = (a, b) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]));
export const from2d = (t) => [t.a, t.c, t.e, t.b, t.d, t.f, 0, 0, 1];
export const apply = (m, x, y) => { const w = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w, w]; };
// 逆の行列（割り算を省いているので、apply で使うときだけ正しい）
export const undo = ([a, b, c, d, e, f, g, h, i]) => [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
// 立体の回転。d: 見る人までの距離（0 = 遠近なし）  r: 回転の軸の奥行き（箱を回すとき）
export function turn(rx, ry, d, r = 0) {
  const a = (rx * Math.PI) / 180, b = (ry * Math.PI) / 180, cx = Math.cos(a), sx = Math.sin(a), cy = Math.cos(b), sy = Math.sin(b), k = d ? 1 / d : 0;
  return [cy, sx * sy, r * cx * sy, 0, cx, -r * sx, sy * k, -sx * cy * k, 1 - (r * cx * cy - r) * k];
}
// 四角（-w/2〜w/2）の四隅を、q（左上・右上・右下・左下）へ移す
export function toQuad(w, h, q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, ax = x1 - x2, bx = x3 - x2, ay = y1 - y2, by = y3 - y2, det = ax * by - bx * ay;
  if (Math.abs(det) < 1e-6) return null;
  const g = (sx * by - bx * sy) / det, i = (ax * sy - sx * ay) / det;
  return mul([x1 - x0 + g * x1, x3 - x0 + i * x3, x0, y1 - y0 + g * y1, y3 - y0 + i * y3, y0, g, i, 1], [1 / w, 0, 0.5, 0, 1 / h, 0.5, 0, 0, 1]);
}
