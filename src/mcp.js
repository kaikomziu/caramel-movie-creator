// AI から CMC を操作する入口（MCP の Streamable HTTP）。このパソコンの中からだけ、合言葉を付けて呼べる
const crypto = require('node:crypto');
const http = require('node:http');

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'], MAX = 4 * 2 ** 20;
const newToken = () => crypto.randomBytes(24).toString('base64url');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// ask(name, args) は画面に頼む。name が null なら道具の一覧
function serve({ port, token, version, ask, guide }) {
  const reply = async (m) => {
    if (m.method === 'initialize') return { protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'caramel-movie-creator', title: 'CaramelMovieCreator', version }, instructions: guide };
    if (m.method === 'ping') return {};
    if (m.method === 'tools/list') return { tools: await ask(null) };
    if (m.method === 'tools/call') { // 道具の失敗は、AI が読んで直せるように結果として返す
      try { const r = await ask(String(m.params?.name), m.params?.arguments || {}); return { content: r.image ? [{ type: 'image', data: r.image, mimeType: 'image/png' }, ...(r.text ? [{ type: 'text', text: r.text }] : [])] : [{ type: 'text', text: typeof r === 'string' ? r : JSON.stringify(r) }] }; } catch (e) { return { content: [{ type: 'text', text: e.message }], isError: true }; }
    }
    throw Object.assign(new Error(`知らない命令です: ${m.method}`), { code: -32601 });
  };
  const server = http.createServer((req, res) => {
    const end = (code, body, head = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...head }); res.end(body === undefined ? '' : JSON.stringify(body)); };
    // ブラウザのページから呼ばれるのを防ぐ（Host と Origin）。合言葉がなければ何もしない
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '') || req.headers.origin) return end(403, { error: 'forbidden' });
    if (new URL(req.url, 'http://127.0.0.1').pathname !== '/mcp') return end(404, { error: 'not found' });
    if (!same(req.headers.authorization || '', `Bearer ${token}`)) return end(401, { error: 'unauthorized' }, { 'WWW-Authenticate': 'Bearer' });
    if (req.method !== 'POST') return end(405, { error: 'method not allowed' }, { Allow: 'POST' });
    const parts = []; let size = 0;
    req.on('data', (d) => { size += d.length; if (size > MAX) { end(413, { error: 'too large' }); req.destroy(); } else parts.push(d); });
    req.on('end', async () => {
      if (size > MAX) return;
      let m; try { m = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return end(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON を読めません' } }); }
      const one = async (q) => { try { return { jsonrpc: '2.0', id: q.id, result: await reply(q) }; } catch (e) { return { jsonrpc: '2.0', id: q.id, error: { code: e.code || -32603, message: e.message } }; } };
      const list = (Array.isArray(m) ? m : [m]).filter((q) => q && q.method && q.id !== undefined), out = [];
      for (const q of list) out.push(await one(q)); // 順番に
      if (!out.length) return end(202); // お知らせだけ
      end(200, Array.isArray(m) ? out : out[0]);
    });
  });
  return new Promise((res, rej) => {
    server.once('error', (e) => rej(new Error(e.code === 'EADDRINUSE' ? `ポート ${port} はほかのソフトが使っています。番号を変えてください` : e.message)));
    server.listen(port, '127.0.0.1', () => res({ port: server.address().port, close: () => { server.closeAllConnections(); server.close(); } }));
  });
}
module.exports = { serve, newToken };
