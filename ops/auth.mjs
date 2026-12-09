import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const cookieName = '__Host-akane';
const passwordFormat = /^scrypt1:([a-f0-9]{32}):([a-f0-9]{128})$/;
const formType = 'application/x-www-form-urlencoded';
const validName = /^[a-z0-9][a-z0-9._-]{2,39}$/;
const page = (title, content) => '<!doctype html><html lang="vi"><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width,initial-scale=1">'
  + `<title>${title} · Akane</title><main><h1>${title}</h1>${content}</main></html>`;
const fieldName = '<label>Tên tài khoản <input name="username" autocomplete="username" required maxlength="40"></label>';
const newPassword = '<label>Mật khẩu <input name="password" type="password" autocomplete="new-password" required minlength="16" maxlength="256"></label>';

function loginPage(accounts, failed = false) {
  return page('Đăng nhập Akane', (failed ? '<p role="alert">Thông tin đăng nhập không hợp lệ.</p>' : '')
    + '<form method="post" action="/auth/login">' + (accounts ? fieldName + ' ' : '')
    + `<label>${accounts ? 'Mật khẩu' : 'Mật khẩu đội'} <input name="password" type="password" autocomplete="current-password" required maxlength="256"></label> <button>Đăng nhập</button></form>`);
}

async function accountsPage(accounts, message = '') {
  // Usernames written to the store are restricted to validName.
  const rows = (await accounts.list()).map(({ username, enabled }) => `<li><strong>${username}</strong> · ${enabled ? 'Đang hoạt động' : 'Đã khóa'}
    <form method="post"><input type="hidden" name="username" value="${username}">
    <button name="action" value="${enabled ? 'lock' : 'unlock'}">${enabled ? 'Khóa' : 'Mở khóa'}</button></form>
    <details><summary>Đặt lại mật khẩu</summary><form method="post"><input type="hidden" name="username" value="${username}">
    ${newPassword} <button name="action" value="reset">Lưu mật khẩu mới</button></form></details></li>`).join('');
  return page('Quản lý tài khoản', '<p><a href="/">Về Viewer</a></p>'
    + (message ? `<p role="status">${message}</p>` : '')
    + `<h2>Tạo người xem</h2><form method="post">${fieldName} ${newPassword}
    <button name="action" value="create">Tạo tài khoản</button></form><ul>${rows}</ul>`);
}

async function readForm(req, send) {
  if (req.headers['content-type']?.split(';', 1)[0] !== formType) {
    send(415, '{}');
    return;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 4096) {
      send(413, '{}', undefined, { Connection: 'close' });
      return;
    }
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString());
}

export async function hashPassword(password) {
  if (password.length < 16 || password.length > 256) throw new Error('Mật khẩu cần từ 16 đến 256 ký tự.');
  const salt = randomBytes(16).toString('hex');
  return 'scrypt1:' + salt + ':' + (await derive(password, salt, 64)).toString('hex');
}

export function authorization({ publicUrl, passwordHash, accounts, adminName, seconds = 3600 }) {
  let origin;
  try {
    const url = new URL(publicUrl);
    if (url.protocol !== 'https:' || url.origin !== publicUrl || url.username || url.password) throw new Error();
    origin = url;
  } catch { throw new Error('AKANE_CLOUD cần AKANE_PUBLIC_URL là origin HTTPS hợp lệ.'); }
  const match = passwordFormat.exec(passwordHash ?? '');
  if (!match) throw new Error('AKANE_CLOUD cần AKANE_PASSWORD_HASH hợp lệ.');
  if (accounts && !validName.test(adminName ?? '')) throw new Error('Cần tên AKANE_ADMIN_USERNAME hợp lệ.');
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 28800) throw new Error('Thời hạn phiên không hợp lệ.');
  const sessions = new Map();
  // Same-origin form POSTs must retain their Origin for the server-side check.
  const formHeaders = { 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; form-action 'self'; frame-ancestors 'none'" };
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
    const current = sessions.get(cookie);
    const signedIn = current && current.until > now;
    const render = (status, html) => send(status, html, 'text/html', formHeaders);
    if (route === '/auth/login' && req.method === 'GET') return render(200, loginPage(accounts));
    if ((route === '/auth/login' || route === '/auth/logout') && req.method === 'POST') {
      if (req.headers.origin !== origin.origin) return violation(send);
      if (route === '/auth/logout') {
        sessions.delete(cookie);
        return send(303, '', 'text/plain', { Location: '/auth/login', 'Set-Cookie': setCookie('', 0) });
      }
      if (now >= renew) { attempts = 0; renew = now + 60_000; }
      if (attempts >= 20 || inflight >= (accounts ? 10 : 2)) {
        return send(429, '{}', undefined, { 'Retry-After': '60' });
      }
      attempts++;
      inflight++;
      try {
        const form = await readForm(req, send);
        if (!form) return;
        const name = (form.get('username') ?? '').trim().toLowerCase();
        const admin = Boolean(accounts && name === adminName);
        const viewer = accounts && !admin && validName.test(name) ? await accounts.find(name) : undefined;
        const [, salt, encoded] = viewer ? passwordFormat.exec(viewer.password_hash) : match;
        const password = form.get('password') ?? '';
        const validPassword = password.length <= 256
          && timingSafeEqual(await derive(password, salt, 64), Buffer.from(encoded, 'hex'));
        const latest = viewer && await accounts.find(name);
        if (!validPassword || (accounts && !admin && (!latest?.enabled || latest.password_hash !== viewer.password_hash))) {
          return render(401, loginPage(accounts, true));
        }
        for (const [id, session] of sessions) if (session.until <= now) sessions.delete(id);
        if (sessions.size >= 200) return send(503, '{}');
        sessions.delete(cookie);
        const session = randomBytes(32).toString('base64url');
        sessions.set(session, { until: now + seconds * 1000, admin, name });
        return send(303, '', 'text/plain', { Location: '/', 'Set-Cookie': setCookie(session, seconds) });
      } finally { inflight--; }
    }
    if (!signedIn) {
      if (route === '/' && req.method === 'GET') return send(303, '', 'text/plain', { Location: '/auth/login' });
      return send(401, '{}');
    }
    req.akaneAdmin = current.admin;
    req.akaneSessionActive = () => sessions.get(cookie) === current && current.until > Date.now();
    if (route === '/admin/accounts' && accounts) {
      if (!current.admin) return violation(send);
      if (req.method === 'GET') return render(200, await accountsPage(accounts));
      if (req.method !== 'POST') return send(405, '{}');
      if (req.headers.origin !== origin.origin) return violation(send);
      const form = await readForm(req, send);
      if (!form) return;
      if (!req.akaneSessionActive()) return send(401, '{}');
      const name = (form.get('username') ?? '').trim().toLowerCase();
      const action = form.get('action');
      if (!validName.test(name) || name === adminName) return render(400, await accountsPage(accounts, 'Tên tài khoản không hợp lệ.'));
      let changed;
      if (action === 'lock' || action === 'unlock') {
        changed = await accounts.enable(name, action === 'unlock');
      } else if (action === 'create' || action === 'reset') {
        const password = form.get('password') ?? '';
        if (password.length < 16 || password.length > 256) {
          return render(400, await accountsPage(accounts, 'Mật khẩu cần từ 16 đến 256 ký tự.'));
        }
        const hash = await hashPassword(password);
        if (!req.akaneSessionActive()) return send(401, '{}');
        changed = await accounts[action](name, hash);
      } else return send(400, '{}');
      if (!changed) return render(409, await accountsPage(accounts, 'Tài khoản đã tồn tại hoặc không còn trong danh sách.'));
      if (action === 'lock' || action === 'reset') {
        for (const [id, session] of sessions) if (!session.admin && session.name === name) sessions.delete(id);
      }
      return send(303, '', 'text/plain', { Location: '/admin/accounts' });
    }
    if (route === '/auth/logout' && req.method === 'GET') {
      return send(200, '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Đăng xuất Akane</title><form method="post"><button>Đăng xuất</button></form></html>', 'text/html', formHeaders);
    }
    return true;
  };
}
