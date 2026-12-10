import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';

const derive = promisify(scrypt);
const cookieName = '__Host-akane';
const passwordFormat = /^scrypt1:([a-f0-9]{32}):([a-f0-9]{128})$/;
const formType = 'application/x-www-form-urlencoded';
const loginCss = await readFile(new URL('../public/login.css', import.meta.url), 'utf8');

function loginPage(usernameRequired, failed = false, adminPreview = false) {
  const usernameField = usernameRequired
    ? '<label for="username">Tài khoản</label><input id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="128">'
    : '';
  const error = failed ? '<p class="error" role="alert">' +
    (usernameRequired ? 'Tài khoản hoặc mật khẩu chưa đúng.' : 'Mật khẩu chưa đúng.') + '</p>' : '';
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Đăng nhập · Akane DDA</title>
  <link rel="stylesheet" href="/auth/login.css">
</head>
<body>
  <main class="login">
    <p class="brand">AKANE <span>DDA</span></p>
    <h1>${adminPreview ? 'Đăng nhập bản admin' : 'Đăng nhập'}</h1>
    <p class="intro">${adminPreview ? 'Dùng tài khoản admin-test để mở bản thử DDA.' : 'Xem mô hình 3D giàn Đầm Dơi.'}</p>
    <form method="post" action="/auth/login">
      ${error}
      ${usernameField}
      <label for="password">Mật khẩu</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required maxlength="256">
      <button type="submit">Đăng nhập</button>
    </form>
  </main>
</body>
</html>`;
}

export async function hashPassword(password) {
  if (password.length < 12 || password.length > 256) throw new Error('Mật khẩu cần từ 12 đến 256 ký tự.');
  const salt = randomBytes(16).toString('hex');
  return 'scrypt1:' + salt + ':' + (await derive(password, salt, 64)).toString('hex');
}

export function authorization({ publicUrl, passwordHash, username = '', seconds = 3600 }) {
  let origin;
  try {
    const url = new URL(publicUrl);
    if (url.protocol !== 'https:' || url.origin !== publicUrl || url.username || url.password) throw new Error();
    origin = url;
  } catch { throw new Error('AKANE_CLOUD cần AKANE_PUBLIC_URL là origin HTTPS hợp lệ.'); }
  const match = passwordFormat.exec(passwordHash ?? '');
  if (!match) throw new Error('AKANE_CLOUD cần AKANE_PASSWORD_HASH hợp lệ.');
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 28800) throw new Error('Thời hạn phiên không hợp lệ.');
  if (username && (username.trim() !== username || username.length > 128 || /[\p{Cc}]/u.test(username))) {
    throw new Error('AKANE_USERNAME phải có tối đa 128 ký tự và không có khoảng trắng ở đầu hoặc cuối.');
  }
  const [, salt, encoded] = match;
  const expected = Buffer.from(encoded, 'hex');
  const sessions = new Map();
  // Same-origin form POSTs must retain their Origin for the server-side check.
  const formHeaders = { 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'" };
  let attempts = 0;
  let inflight = 0;
  let renew = 0;
  const setCookie = (value, age) => cookieName + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + age;
  const violation = (send) => send(403, '{}');
  return async (req, res, route, send) => {
    if (req.headers.host !== origin.host
        || !(req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https')) {
      return violation(send);
    }
    const now = Date.now();
    const cookie = (req.headers.cookie ?? '').match(/(?:^|;\s*)__Host-akane=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
    const signedIn = cookie && sessions.get(cookie) > now;
    if (route === '/auth/login.css' && req.method === 'GET') return send(200, loginCss, 'text/css');
    if (route === '/auth/login' && req.method === 'GET') return send(200, loginPage(Boolean(username), false, username === 'admin-test'), 'text/html', formHeaders);
    if ((route === '/auth/login' || route === '/auth/logout') && req.method === 'POST') {
      if (req.headers.origin !== origin.origin) return violation(send);
      if (route === '/auth/logout') {
        sessions.delete(cookie);
        return send(303, '', 'text/plain', { Location: '/auth/login', 'Set-Cookie': setCookie('', 0) });
      }
      if (req.headers['content-type']?.split(';', 1)[0] !== formType) return send(415, '{}');
      if (now >= renew) { attempts = 0; renew = now + 60_000; }
      if (attempts >= 20 || inflight >= 10) return send(429, '{}', undefined, { 'Retry-After': '60' });
      attempts++;
      inflight++;
      try {
        let body = '';
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
          body += chunk.toString();
          if (Buffer.byteLength(body) > 4096) return send(413, '{}', undefined, { Connection: 'close' });
        }
        const form = new URLSearchParams(body);
        const password = form.get('password') ?? '';
        const validPassword = password.length <= 256 && timingSafeEqual(await derive(password, salt, 64), expected);
        const validUsername = !username || form.get('username')?.trim() === username;
        if (!validPassword || !validUsername) {
          return send(401, loginPage(Boolean(username), true, username === 'admin-test'), 'text/html', formHeaders);
        }
        for (const [id, until] of sessions) if (until <= now) sessions.delete(id);
        if (sessions.size >= 200) return send(503, '{}');
        sessions.delete(cookie);
        const session = randomBytes(32).toString('base64url');
        sessions.set(session, now + seconds * 1000);
        return send(303, '', 'text/plain', { Location: '/', 'Set-Cookie': setCookie(session, seconds) });
      } finally { inflight--; }
    }
    if (!signedIn) {
      if (route === '/' && req.method === 'GET') return send(303, '', 'text/plain', { Location: '/auth/login' });
      return send(401, '{}');
    }
    if (route === '/auth/logout' && req.method === 'GET') {
      return send(200, '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Đăng xuất Akane</title><form method="post"><button>Đăng xuất</button></form></html>', 'text/html', formHeaders);
    }
    return true;
  };
}
