import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { authorization } from './ops/auth.mjs';
import { openSupabaseAccounts } from './ops/supabase-accounts.mjs';
import { loopback, version } from './ops/common.mjs';

try { loadEnvFile(fileURLToPath(new URL('./.env', import.meta.url))); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const { APS_CLIENT_ID, APS_CLIENT_SECRET, APS_URN, APS_REGION = 'US',
  HOST = '127.0.0.1', PORT = '4173', AKANE_CLOUD, AKANE_PUBLIC_URL,
  AKANE_PASSWORD_HASH, AKANE_SESSION_SECONDS, AKANE_ACCOUNTS_DB, AKANE_ADMIN_USERNAME,
  AKANE_SUPABASE_URL, AKANE_SUPABASE_SECRET_KEY,
  AKANE_APS_ISOLATED, AKANE_SAMPLE_LAN,
  AKANE_FORCE_SAMPLE, AKANE_INSTANCE } = process.env;
const cloud = AKANE_CLOUD === '1';
const requestedUrn = APS_URN?.replace(/^urn:/, '') ?? '';
const apsReady = /^[\w-]+={0,2}$/.test(requestedUrn) && APS_CLIENT_ID && APS_CLIENT_SECRET
  && ['US', 'EMEA', 'AUS'].includes(APS_REGION);
const urn = AKANE_FORCE_SAMPLE === '1' || !apsReady ? '' : requestedUrn;
if (cloud && requestedUrn && !apsReady) throw new Error('Cấu hình APS cloud chưa hợp lệ.');
const sourceUrn = cloud && urn ? Buffer.from(urn, 'base64').toString('utf8') : '';
const modelScope = sourceUrn.startsWith('urn:adsk.objects:os.object:') ? `data:read:${sourceUrn}` : '';
if (cloud && urn && !modelScope && AKANE_APS_ISOLATED !== '1') {
  throw new Error('Cloud cần token giới hạn model hoặc ứng dụng APS riêng chỉ có dữ liệu model đã duyệt.');
}
if (!cloud && !loopback.has(HOST) && (urn || AKANE_SAMPLE_LAN !== '1')) {
  throw new Error('Chỉ được bind ngoài loopback trong chế độ mẫu LAN đã bật hoặc cloud có xác thực.');
}
const supabase = Boolean(AKANE_SUPABASE_URL || AKANE_SUPABASE_SECRET_KEY);
let accounts;
if (cloud && AKANE_ACCOUNTS_DB && supabase) throw new Error('Chọn một kho tài khoản Akane.');
if (cloud && supabase) accounts = openSupabaseAccounts(AKANE_SUPABASE_URL, AKANE_SUPABASE_SECRET_KEY);
if (cloud && AKANE_ACCOUNTS_DB) accounts = (await import('./ops/accounts.mjs')).openAccounts(AKANE_ACCOUNTS_DB);
if (cloud && AKANE_ADMIN_USERNAME && !accounts) throw new Error('Thiếu cấu hình kho dữ liệu tài khoản riêng.');
const authorize = cloud ? authorization({ publicUrl: AKANE_PUBLIC_URL, passwordHash: AKANE_PASSWORD_HASH,
  accounts, adminName: AKANE_ADMIN_USERNAME,
  seconds: AKANE_SESSION_SECONDS === undefined ? undefined : Number(AKANE_SESSION_SECONDS) }) : null;
const addresses = new Set([...loopback, '[::1]', ...Object.values(networkInterfaces()).flat()
  .filter((entry) => entry.family === 'IPv4' && !entry.internal && (HOST === '0.0.0.0' || HOST === entry.address))
  .map((entry) => entry.address)]);
const files = { '/': ['index.html', 'text/html'], '/ui.css': ['ui.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'], '/viewer.js': ['viewer.js', 'text/javascript'],
  '/sample.js': ['sample.js', 'text/javascript'], '/view-tools.js': ['view-tools.js', 'text/javascript'] };
const assets = new Map(await Promise.all(Object.entries(files).map(async ([route, [name, type]]) =>
  [route, [await readFile(new URL('./public/' + name, import.meta.url)), type]])));
const health = JSON.stringify({ app: 'KMA Viewer', version: await version(),
  mode: urn ? 'model' : 'sample', aps: urn ? 'configured' : 'unused',
  instance: cloud ? undefined : AKANE_INSTANCE });
let token;
let refresh;
async function getToken() {
  if (!refresh && (!token || token.until - Date.now() < 90_000)) {
    refresh = (async () => {
      const response = await fetch('https://developer.api.autodesk.com/authentication/v2/token', {
        method: 'POST',
        headers: { Authorization: 'Basic ' + Buffer.from(APS_CLIENT_ID + ':' + APS_CLIENT_SECRET).toString('base64') },
        body: new URLSearchParams({ grant_type: 'client_credentials', scope: modelScope || 'viewables:read' }),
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
http.createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
  const send = (status, body, type = 'application/json', headers = {}) => {
    res.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers });
    res.end(body);
  };
  try {
    const path = new URL(req.url, 'http://local').pathname;
    if (authorize) {
      if (await authorize(req, res, path, send) !== true) return;
    } else if (!addresses.has(new URL('http://' + req.headers.host).hostname)) {
      return send(403, '{}');
    }
    if (req.method !== 'GET') return send(405, '{}');
    if (path === '/api/health') return send(200, health);
    if (path === '/api/config') return send(200, JSON.stringify({ urn, region: APS_REGION, cloud, admin: req.akaneAdmin === true }));
    if (path === '/api/token' && urn) {
      const access = await getToken();
      if (cloud && !req.akaneSessionActive()) return send(401, '{}');
      return send(200, JSON.stringify(access));
    }
    if (!assets.has(path)) return send(404, '{}');
    const [body, type] = assets.get(path);
    send(200, body, type);
  } catch (error) {
    console.error(error.message);
    send(502, JSON.stringify({ error: 'Dịch vụ Akane tạm thời không xử lý được yêu cầu.' }));
  }
}).listen(Number(PORT), HOST, () => console.log('KMA Viewer · ' + (urn ? 'model' : 'sample')));
