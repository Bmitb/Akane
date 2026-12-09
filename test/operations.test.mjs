import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createServer, request } from 'node:http';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { hashPassword } from '../ops/auth.mjs';
import { root } from '../ops/common.mjs';

const blank = { APS_CLIENT_ID: '', APS_CLIENT_SECRET: '', APS_URN: '', APS_REGION: 'US',
  AKANE_CLOUD: '0', AKANE_SAMPLE_LAN: '0', AKANE_FORCE_SAMPLE: '0', AKANE_PASSWORD_HASH: '',
  AKANE_PUBLIC_URL: '', AKANE_APS_ISOLATED: '0', AKANE_ACCOUNTS_DB: '', AKANE_ADMIN_USERNAME: '',
  AKANE_SUPABASE_URL: '', AKANE_SUPABASE_SECRET_KEY: '' };

async function temp(t) {
  const base = join(root, '.akane', 'tests');
  await mkdir(base, { recursive: true });
  const dir = await mkdtemp(join(base, 'Akane thử '));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }));
  return dir;
}

function git(dir, ...args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function node(dir, script, args = [], env = {}) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, ...blank, ...env }, timeout: 75000 });
  return { ok: result.status === 0, output: result.stdout + result.stderr };
}

async function bareFixture(t) {
  const dir = await temp(t);
  const upstream = join(dir, 'akane-fixture.git');
  const seed = join(dir, 'gốc');
  await mkdir(seed);
  git(dir, 'init', '--bare', '-b', 'main', upstream);
  git(seed, 'init', '-b', 'main');
  identity(seed);
  return { dir, upstream, seed };
}

function identity(dir) {
  git(dir, 'config', 'user.name', 'Fixture');
  git(dir, 'config', 'user.email', 'fixture@example.invalid');
  git(dir, 'config', 'commit.gpgsign', 'false');
}

function upstreamClone({ dir, upstream, seed }) {
  git(seed, 'add', '.');
  git(seed, 'commit', '-m', 'Fixture');
  git(seed, 'remote', 'add', 'origin', upstream);
  git(seed, 'push', 'origin', 'main');
  const checkout = join(dir, 'bản làm việc');
  git(dir, 'clone', upstream, checkout);
  identity(checkout);
  return checkout;
}

async function mockSocket(t) {
  const service = createServer((req, res) => res.end('Other application'));
  await new Promise((resolve) => service.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => service.close(resolve)));
  return service.address().port;
}

test('clone sạch, mở lại đúng server, chuyển cổng, giữ .env, offline và dirty', async (t) => {
  const fixture = await bareFixture(t);
  for (const name of ['ops', 'public', 'server.mjs', '.env.example', 'start.cmd', '.gitignore']) {
    await cp(join(root, name), join(fixture.seed, name), { recursive: true });
  }
  const checkout = upstreamClone(fixture);
  const conflict = await mockSocket(t);
  const args = ['open', '--fixture', '--no-browser', '--port', String(conflict)];
  const options = { AKANE_STATE_DIR: join(fixture.dir, 'state') };
  const cli = (...argv) => node(fixture.dir, join(checkout, 'ops', 'akane.mjs'), argv, options);
  t.after(() => cli('stop'));
  const first = cli(...args);
  assert.ok(first.ok, first.output);
  assert.match(first.output, /Hình học mẫu/);
  const details = JSON.parse(await readFile(join(checkout, '.akane', 'server.json')));
  assert.notEqual(details.port, conflict);
  const second = cli(...args);
  assert.ok(second.ok, second.output);
  assert.match(second.output, /dùng lại/);
  assert.equal(JSON.parse(await readFile(join(checkout, '.akane', 'server.json'))).pid, details.pid);
  assert.equal(await readFile(join(checkout, '.env'), 'utf8'), await readFile(join(checkout, '.env.example'), 'utf8'));
  const before = git(checkout, 'rev-parse', 'HEAD');
  await writeFile(join(checkout, '.env'), 'APS_REGION=EMEA\n');
  await writeFile(join(checkout, 'test-local.txt'), 'giữ việc máy\n');
  await writeFile(join(fixture.seed, 'new.md'), 'bản khác\n');
  git(fixture.seed, 'add', 'new.md');
  git(fixture.seed, 'commit', '-m', 'Next');
  git(fixture.seed, 'push', 'origin', 'main');
  const dirty = cli(...args);
  assert.ok(dirty.ok, dirty.output);
  assert.match(dirty.output, /có sửa đổi.*sau 1.*giữ bản máy/);
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), before);
  assert.equal(await readFile(join(checkout, '.env'), 'utf8'), 'APS_REGION=EMEA\n');
  assert.equal(await readFile(join(checkout, 'test-local.txt'), 'utf8'), 'giữ việc máy\n');
  await rm(join(checkout, 'test-local.txt'));
  const offline = cli(...args, '--offline');
  assert.ok(offline.ok, offline.output);
  assert.match(offline.output, /offline.*giữ bản máy/);
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), before);
  const online = cli(...args);
  assert.ok(online.ok, online.output);
  assert.match(online.output, /đã cập nhật fast-forward/);
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), git(fixture.seed, 'rev-parse', 'HEAD'));
  await rm(fixture.upstream, { recursive: true, force: true });
  const noRemote = cli(...args);
  assert.ok(noRemote.ok, noRemote.output);
  assert.match(noRemote.output, /fetch chưa được.*dùng lại/s);
  const desktop = await fetch(details.url);
  assert.equal(desktop.status, 200);
  assert.match(await desktop.text(), /KMA \| Xem lắp đặt/);
  assert.equal((await fetch(details.url + '/api/token')).status, 404);
  cli('stop');
});

test('cloud kiểm tra HTTPS, cổng truy cập, phiên, đổi mật khẩu và giới hạn thử sai', async (t) => {
  const mock = createServer();
  await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
  const port = mock.address().port;
  await new Promise((resolve) => mock.close(resolve));
  const host = 'akane.example.invalid';
  const origin = 'https://' + host;
  const password = 'Fixture correct password';
  const oldHash = await hashPassword(password);
  const active = new Set();
  const boot = async (hash, seconds, extra = {}, args = []) => {
    let stderr = '';
    const child = spawn(process.execPath, [...args, 'server.mjs'], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, ...blank, HOST: '127.0.0.1', PORT: String(port), AKANE_CLOUD: '1',
        AKANE_PUBLIC_URL: origin, AKANE_PASSWORD_HASH: hash, AKANE_SESSION_SECONDS: String(seconds), ...extra } });
    active.add(child);
    child.stderr.on('data', (data) => { stderr += data; });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Cloud fixture không khởi động: ' + stderr)), 5000);
      const ready = async () => {
        if (child.exitCode !== null) { clearTimeout(timer); reject(new Error('Cloud fixture đã dừng: ' + stderr)); return; }
        try {
          if ((await send('/auth/login')).status === 200) { clearTimeout(timer); resolve(); return; }
        } catch { /* Wait for the fixture to bind. */ }
        setTimeout(ready, 80).unref();
      };
      ready();
    });
    return child;
  };
  const send = (path, { method = 'GET', forwarded = 'https', cookie, from = origin, body } = {}) =>
    new Promise((resolve, reject) => {
      const req = request({ hostname: '127.0.0.1', port, path, method, headers: { Host: host,
        'X-Forwarded-Proto': forwarded, Origin: from, ...(cookie && { Cookie: cookie }),
        ...(body && { 'Content-Type': 'application/x-www-form-urlencoded' }) } }, (response) => {
        response.resume();
        resolve({ status: response.statusCode, headers: response.headers });
      });
      req.on('error', reject);
      req.setTimeout(1500, () => req.destroy(new Error('Timeout')));
      req.end(body);
    });
  const end = (child) => new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', resolve);
    child.kill();
  });
  t.after(() => Promise.all([...active].map(end)));
  const child = await boot(oldHash, 2);
  assert.equal((await send('/', { forwarded: 'http' })).status, 403);
  assert.equal((await send('/')).headers.location, '/auth/login');
  assert.equal((await send('/auth/login')).headers['referrer-policy'], 'same-origin');
  for (const path of ['/api/token', '/api/config', '/app.js', '/api/health']) assert.equal((await send(path)).status, 401);
  const login = (value, other = {}) => send('/auth/login', { method: 'POST', ...other,
    body: new URLSearchParams({ password: value }).toString() });
  assert.equal((await login(password, { from: 'https://other.example.invalid' })).status, 403);
  const logged = await login(password);
  assert.equal(logged.status, 303);
  const set = logged.headers['set-cookie'][0];
  assert.match(set, /Secure; HttpOnly; SameSite=Strict/);
  const cookie = set.split(';')[0];
  assert.equal((await send('/api/config', { cookie })).status, 200);
  assert.equal((await send('/api/token', { cookie })).status, 404);
  assert.equal((await send('/auth/logout', { cookie })).headers['referrer-policy'], 'same-origin');
  assert.equal((await send('/auth/logout', { method: 'POST', cookie })).status, 303);
  assert.equal((await send('/api/config', { cookie })).status, 401);
  const pending = (await login(password)).headers['set-cookie'][0].split(';')[0];
  await new Promise((resolve) => setTimeout(resolve, 2100));
  assert.equal((await send('/api/config', { cookie: pending })).status, 401);
  const rotated = (await login(password)).headers['set-cookie'][0].split(';')[0];
  assert.equal((await send('/api/config', { cookie: rotated })).status, 200);
  await end(child);
  const changed = await boot(await hashPassword('Fixture rotated password'), 60);
  assert.equal((await send('/api/config', { cookie: rotated })).status, 401);
  for (let i = 0; i < 20; i++) assert.equal((await login(password)).status, 401);
  assert.equal((await login('Fixture rotated password')).status, 429);
  await end(changed);

  await t.test('Admin quản lý người xem, thu hồi phiên và giữ tài khoản qua lần khởi động lại', async () => {
    const options = {
      AKANE_ACCOUNTS_DB: join(await temp(t), 'accounts.sqlite'), AKANE_ADMIN_USERNAME: 'admin',
      APS_CLIENT_ID: 'fixture', APS_CLIENT_SECRET: 'fixture',
      APS_URN: Buffer.from('urn:adsk.objects:os.object:fixture/ddamodel.nwd').toString('base64url')
    };
    const mockedAps = 'data:text/javascript,' + encodeURIComponent(
      'globalThis.fetch = async () => Response.json({ access_token: "fixture", expires_in: 900 });');
    const accountServer = await boot(oldHash, 60, options, ['--import', mockedAps]);
    const post = (path, fields, cookie) => send(path, { method: 'POST', cookie, body: new URLSearchParams(fields).toString() });
    const auth = (username, password) => post('/auth/login', { username, password });
    const cookieFrom = (response) => {
      assert.equal(response.status, 303);
      return response.headers['set-cookie'][0].split(';')[0];
    };
    assert.equal((await login(password)).status, 401);
    const admin = cookieFrom(await auth('admin', password));
    const memberPassword = 'Fixture member password';
    const manage = (username, action, password = memberPassword) =>
      post('/admin/accounts', { action, username, password }, admin);
    const names = Array.from({ length: 10 }, (_, index) => 'viewer' + index);
    for (const name of names) assert.equal((await manage(name, 'create')).status, 303);
    const viewers = (await Promise.all(names.map((name) => auth(name, memberPassword)))).map(cookieFrom);
    assert.equal((await manage('viewer0', 'create')).status, 409);
    assert.equal((await send('/admin/accounts', { cookie: viewers[0] })).status, 403);
    assert.equal((await post('/admin/accounts', { action: 'lock', username: 'viewer1' }, viewers[0])).status, 403);
    const reads = await Promise.all(viewers.map((cookie) => send('/api/token', { cookie })));
    assert.ok(reads.every(({ status }) => status === 200));
    assert.equal((await manage('viewer0', 'lock')).status, 303);
    assert.equal((await send('/api/token', { cookie: viewers[0] })).status, 401);
    assert.equal((await auth('viewer0', memberPassword)).status, 401);
    assert.equal((await manage('viewer1', 'reset', 'New fixture password')).status, 303);
    assert.equal((await send('/api/config', { cookie: viewers[1] })).status, 401);
    await end(accountServer);
    await boot(oldHash, 60, options, ['--import', mockedAps]);
    assert.equal((await auth('viewer0', memberPassword)).status, 401);
    assert.equal((await auth('viewer1', memberPassword)).status, 401);
    const afterRestart = cookieFrom(await auth('viewer1', 'New fixture password'));
    assert.equal((await send('/api/token', { cookie: afterRestart })).status, 200);
  });
});

test('hai lượt sửa, một push atomic, chốt lặp, từ chối và phục hồi cùng SHA', async (t) => {
  const fixture = await bareFixture(t);
  await cp(join(root, 'ops'), join(fixture.seed, 'ops'), { recursive: true });
  await writeFile(join(fixture.seed, '.gitignore'), '.akane/\nfixture.local\n');
  await writeFile(join(fixture.seed, 'app.mjs'), 'export const value = 1;\n');
  await writeFile(join(fixture.seed, 'smoke.test.mjs'), "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { value } from './app.mjs';\ntest('smoke', () => assert.ok(value));\n");
  const checkout = upstreamClone(fixture);
  const notes = join(fixture.dir, 'notes.json');
  await writeFile(notes, JSON.stringify({ message: 'Fixture release', completed: 'Hai lượt sửa', remaining: 'Không',
    next: 'Kiểm tra', checks: 'Smoke fixture', evidence: 'smoke.test.mjs' }));
  git(checkout, 'switch', '-c', 'akane/fixture');
  const cli = (...argv) => node(fixture.dir, join(checkout, 'ops', 'close.mjs'),
    ['--fixture', ...argv], { AKANE_STATE_DIR: join(fixture.dir, 'state') });
  const base = git(checkout, 'rev-parse', 'HEAD');
  const hook = join(fixture.upstream, 'hooks', 'pre-receive');
  const count = join(fixture.upstream, 'pushed');
  await writeFile(hook, '#!/bin/sh\nprintf "one\\n" >> pushed\ncat >> updates\nexit 0\n', { mode: 0o755 });
  await writeFile(join(checkout, 'app.mjs'), 'export const value = 2;\n');
  await writeFile(join(checkout, 'app.mjs'), 'export const value = 3;\n');
  assert.equal(git(fixture.upstream, 'rev-parse', 'refs/heads/main'), base);
  await writeFile(join(checkout, '.env.example'), 'APS_CLIENT_ID=\nAPS_CLIENT_SECRET=\nAPS_URN=\n');
  git(checkout, 'add', '--', 'app.mjs', '.env.example');
  await writeFile(join(checkout, 'unrelated.md'), 'giữ phần khác\n');
  const first = cli('--notes', notes, '--level', 'minor');
  assert.ok(first.ok, first.output);
  const sha = git(checkout, 'rev-parse', 'HEAD');
  assert.equal(git(fixture.upstream, 'rev-parse', 'refs/heads/main'), sha);
  assert.equal(git(fixture.upstream, 'rev-parse', 'refs/tags/v0.1.0'), sha);
  assert.equal((await readFile(count, 'utf8')).trim(), 'one');
  assert.doesNotMatch(git(checkout, 'show', '--name-only', '--format=', 'HEAD'), /unrelated/);
  const again = cli();
  assert.ok(again.ok, again.output);
  assert.match(again.output, /Index trống/);
  assert.equal((await readFile(count, 'utf8')).trim(), 'one');
  await writeFile(hook, '#!/bin/sh\necho "Authentication failed (fixture)" >&2\nexit 1\n', { mode: 0o755 });
  await writeFile(join(checkout, 'app.mjs'), 'export const value = 4;\n');
  git(checkout, 'add', '--', 'app.mjs');
  const rejected = cli('--notes', notes, '--level', 'patch');
  assert.equal(rejected.ok, false, rejected.output);
  assert.match(rejected.output, /Git Credential Manager/);
  const pending = git(checkout, 'rev-parse', 'HEAD');
  assert.notEqual(pending, sha);
  assert.equal(git(fixture.upstream, 'rev-parse', 'refs/heads/main'), sha);
  await writeFile(hook, '#!/bin/sh\nprintf "one\\n" >> pushed\ncat >> updates\nexit 0\n', { mode: 0o755 });
  const retried = cli();
  assert.ok(retried.ok, retried.output);
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), pending);
  assert.equal(git(fixture.upstream, 'rev-parse', 'refs/tags/v0.1.1'), pending);
  assert.equal((await readFile(count, 'utf8')).trim().split(/\r?\n/).length, 2);
  await writeFile(join(checkout, 'fixture.nwd'), 'fake project file');
  git(checkout, 'add', '--', 'fixture.nwd');
  const guarded = cli('--notes', notes, '--level', 'patch');
  assert.equal(guarded.ok, false, guarded.output);
  assert.match(guarded.output, /fixture\.nwd/);
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), pending);
});

test('kiểm tra NWD cục bộ theo SHA-256 và chặn import trước xác nhận quota', async (t) => {
  const dir = await temp(t);
  const file = join(dir, 'tệp thử.NWD');
  await writeFile(file, 'fixture');
  const options = { AKANE_STATE_DIR: join(dir, 'state') };
  const cli = (...args) => node(dir, join(root, 'import-nwd.mjs'), [file, ...args], options);
  const inspect = cli();
  assert.ok(inspect.ok, inspect.output);
  assert.match(inspect.output, /SHA-256 [a-f0-9]{64}.*chưa nhập/s);
  const denied = cli('--apply');
  assert.equal(denied.ok, false, denied.output);
  assert.match(denied.output, /APS trước khi dùng --quota-confirmed/);
});
