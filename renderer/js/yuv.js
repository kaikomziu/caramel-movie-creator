// canvas の絵を GPU 上で yuv420p (BT.709) に変えて読み出す。
// RGBA のまま読むより量が 4 割弱で済み、変換用の ffmpeg もいらない。読み出しは数コマ先まで並行させる
const VS = '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID%2,gl_VertexID/2)*4.-1.,0,1);}';
const FS = `#version 300 es
precision highp float;precision highp int;uniform sampler2D s;uniform ivec2 z;out vec4 o;
const vec3 K=vec3(.2126,.7152,.0722);
vec3 px(int x,int y){return texelFetch(s,clamp(ivec2(x,y),ivec2(0),z-1),0).rgb;}
float one(int b){
  if(b<z.x*z.y)return (16.+219.*dot(px(b%z.x,b/z.x),K))/255.;
  b-=z.x*z.y;ivec2 c=z/2;int n=c.x*c.y;bool v=b>=n;if(v)b-=n;int x=(b%c.x)*2,y=(b/c.x)*2;
  vec3 p=(px(x,y)+px(x,y+1))*.25+(px(x-1,y)+px(x+1,y)+px(x-1,y+1)+px(x+1,y+1))*.125;
  float l=dot(p,K);return (128.+224.*(v?(p.r-l)/1.5748:(p.b-l)/1.8556))/255.;}
void main(){ivec2 f=ivec2(gl_FragCoord.xy);int b=f.y*z.x+f.x*4;o=vec4(one(b),one(b+1),one(b+2),one(b+3));}`;

export class YuvReader {
  constructor(w, h, depth = 4) {
    this.w = w; this.h = h; this.size = w * h * 1.5; this.tw = w / 4; this.th = h * 1.5;
    const g = this.g = new OffscreenCanvas(1, 1).getContext('webgl2');
    if (!g) throw new Error('WebGL2 が使えません');
    const sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o)); return o; };
    const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, VS)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(p); g.useProgram(p);
    g.uniform2i(g.getUniformLocation(p, 'z'), w, h);
    this.src = g.createTexture(); g.bindTexture(g.TEXTURE_2D, this.src);
    for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.NEAREST);
    const dst = g.createTexture(); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, dst); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA8, this.tw, this.th);
    g.bindFramebuffer(g.FRAMEBUFFER, g.createFramebuffer()); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, dst, 0);
    g.activeTexture(g.TEXTURE0); g.viewport(0, 0, this.tw, this.th);
    this.bufs = Array.from({ length: depth }, () => { const b = g.createBuffer(); g.bindBuffer(g.PIXEL_PACK_BUFFER, b); g.bufferData(g.PIXEL_PACK_BUFFER, this.size, g.STREAM_READ); return b; });
    this.queue = [];
  }
  get full() { return !this.bufs.length; }
  push(canvas) {
    const g = this.g, b = this.bufs.pop();
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, canvas);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, b); g.readPixels(0, 0, this.tw, this.th, g.RGBA, g.UNSIGNED_BYTE, 0);
    this.queue.push({ b, f: g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0) }); g.flush();
  }
  async pull() {
    const g = this.g, { b, f } = this.queue.shift();
    for (;;) { const s = g.clientWaitSync(f, 0, 0); if (s === g.WAIT_FAILED || g.isContextLost()) throw new Error('GPU からの読み出しに失敗しました'); if (s !== g.TIMEOUT_EXPIRED) break; await new Promise((r) => setTimeout(r, 0)); }
    g.deleteSync(f);
    const out = Buffer.allocUnsafeSlow(this.size);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, b); g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, out);
    this.bufs.push(b);
    return out;
  }
}
