import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';

try { loadEnvFile(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const { APS_CLIENT_ID, APS_CLIENT_SECRET, APS_URN, APS_REGION = 'US',
  HOST = '127.0.0.1', PORT = '4173' } = process.env;
const urn = APS_URN?.replace(/^urn:/, '') ?? '';
if (urn && (!/^[\w-]+={0,2}$/.test(urn) || !APS_CLIENT_ID || !APS_CLIENT_SECRET)) {
  throw new Error('Điền APS_URN đã mã hóa Base64URL và thông tin ứng dụng APS trong .env.');
}
if (urn && !['127.0.0.1', '::1', 'localhost'].includes(HOST)) {
  throw new Error('Chế độ model dự án dùng loopback. Để thử trên điện thoại, đặt máy chủ sau HTTPS có xác thực.');
}
const files = { '/': ['index.html', 'text/html'], '/ui.css': ['ui.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'], '/viewer.js': ['viewer.js', 'text/javascript'],
  '/sample.js': ['sample.js', 'text/javascript'] };
let token;
let refresh;
async function getToken() {
  if (!refresh && (!token || token.until - Date.now() < 90_000)) {
    refresh = (async () => {
      const response = await fetch('https://developer.api.autodesk.com/authentication/v2/token', {
        method: 'POST',
        headers: { Authorization: 'Basic ' + Buffer.from(APS_CLIENT_ID + ':' + APS_CLIENT_SECRET).toString('base64') },
        body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'viewables:read' }),
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error('APS OAuth HTTP ' + response.status);
      const { access_token, expires_in } = await response.json();
      token = { access_token, until: Date.now() + expires_in * 1000 };
    })().finally(() => { refresh = undefined; });
  }
  await refresh;
  return { access_token: token.access_token, expires_in: Math.floor((token.until - Date.now()) / 1000) };
}
http.createServer(async (req, res) => {
  const send = (status, body, type = 'application/json') => {
    res.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    res.end(body);
  };
  try {
    const path = new URL(req.url, 'http://local').pathname;
    if (req.method !== 'GET') return send(405, '{}');
    if (path === '/api/config') return send(200, JSON.stringify({ urn, region: APS_REGION }));
    if (path === '/api/token' && urn) return send(200, JSON.stringify(await getToken()));
    if (!Object.hasOwn(files, path)) return send(404, '{}');
    const [name, type] = files[path];
    send(200, await readFile(new URL('./public/' + name, import.meta.url)), type);
  } catch (error) {
    console.error(error.message);
    send(502, JSON.stringify({ error: 'Không truy cập được máy chủ Autodesk hoặc tệp ứng dụng.' }));
  }
}).listen(Number(PORT), HOST, () => console.log(`http://${HOST === '::1' ? '[::1]' : HOST}:${PORT}`));
