// OBS Studio との連携（obs-websocket 5）。録画の開始・停止と、終わった録画の場所の受け取り
const crypto = require('node:crypto');

const sha = (s) => crypto.createHash('sha256').update(s).digest('base64');
const authOf = (password, { salt, challenge }) => sha(sha(password + salt) + challenge);

class Obs {
  // tell({ state: 'off' | 'on' | 'rec', file, error })
  constructor(tell, Socket = globalThis.WebSocket) { this.tell = tell; this.Socket = Socket; this.state = 'off'; this.calls = new Map(); this.n = 0; }
  set(state, more) { this.state = state; this.tell({ state, ...more }); }
  connect(port, password = '') {
    this.close();
    return new Promise((res, rej) => {
      const ws = this.ws = new this.Socket(`ws://127.0.0.1:${port}`), timer = setTimeout(() => fail('OBS から返事がありません'), 6000);
      const fail = (m) => { clearTimeout(timer); if (this.ws === ws) { this.ws = null; if (this.state !== 'off') this.set('off'); } ws.onclose = ws.onmessage = ws.onerror = null; try { ws.close(); } catch { /* もう閉じている */ } rej(new Error(m)); };
      ws.onerror = () => fail('OBS につながりません。OBS を起動して、「ツール → WebSocket サーバー設定」でサーバーを有効にしてください');
      ws.onclose = (e) => fail(e.code === 4009 ? 'OBS のパスワードが違います' : e.code === 4010 ? 'この OBS の WebSocket は古くて使えません。OBS を新しくしてください' : 'OBS との接続が切れました');
      ws.onmessage = (e) => {
        const { op, d } = JSON.parse(e.data);
        if (op === 0) {
          if (d.authentication && !password) return fail('OBS のパスワードを入れてください（OBS の「ツール → WebSocket サーバー設定 → 接続情報を表示」で見られます）');
          ws.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: 1 << 6, ...(d.authentication && { authentication: authOf(password, d.authentication) }) } }));
        } else if (op === 2) {
          clearTimeout(timer);
          ws.onclose = () => { if (this.ws === ws) { this.ws = null; for (const c of this.calls.values()) c.rej(new Error('OBS との接続が切れました')); this.calls.clear(); this.set('off', { error: 'OBS との接続が切れました' }); } };
          ws.onerror = null;
          this.ask('GetRecordStatus').then((r) => { this.set(r.outputActive ? 'rec' : 'on'); res(); }, (x) => fail(x.message));
        } else if (op === 5 && d.eventType === 'RecordStateChanged') {
          const s = d.eventData.outputState;
          if (/STARTED$|RESUMED$/.test(s)) this.set('rec'); else if (/STOPPED$/.test(s)) this.set('on', { file: d.eventData.outputPath || null });
        } else if (op === 7) {
          const c = this.calls.get(d.requestId); this.calls.delete(d.requestId);
          if (d.requestStatus.result) c?.res(d.responseData || {}); else c?.rej(Object.assign(new Error(`OBS: ${d.requestStatus.comment || `エラー ${d.requestStatus.code}`}`), { code: d.requestStatus.code }));
        }
      };
    });
  }
  // 起動直後の OBS は「準備中」（207）と断るので、15 秒までは待って頼み直す
  async ask(type) {
    for (let i = 0; ; i++) { try { return await this.once(type); } catch (e) { if (e.code !== 207 || i >= 30) throw e.code === 207 ? new Error('OBS がまだ準備中です。少し待ってから、もう一度試してください') : e; await new Promise((r) => setTimeout(r, 500)); } }
  }
  once(type) {
    if (!this.ws) return Promise.reject(new Error('OBS につながっていません'));
    return new Promise((res, rej) => {
      const id = String(++this.n), t = setTimeout(() => { this.calls.delete(id); rej(new Error('OBS から返事がありません')); }, 8000), end = (f) => (v) => { clearTimeout(t); f(v); };
      this.calls.set(id, { res: end(res), rej: end(rej) });
      this.ws.send(JSON.stringify({ op: 6, d: { requestType: type, requestId: id } }));
    });
  }
  record(on) { return this.ask(on ? 'StartRecord' : 'StopRecord'); }
  close() { const ws = this.ws; this.ws = null; if (!ws) return; ws.onclose = ws.onmessage = ws.onerror = null; ws.close(); this.calls.clear(); this.set('off'); }
}
module.exports = { Obs, authOf };
