import { spawn } from 'node:child_process';
import { copyFile, access, readFile, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { randomUUID, createHmac } from 'node:crypto';
import { createServer, isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import { digest, git, knownOrigin, local, lock, loopback, network, readJson, root, run, saveJson, state, version } from './common.mjs';

const settings = join(state, 'machine.json');
const serverFile = join(local, 'server.json');
const appFiles = ['server.mjs', 'VERSION', 'ops/auth.mjs', 'ops/common.mjs', 'public/index.html',
  'public/ui.css', 'public/app.js', 'public/viewer.js', 'public/sample.js'];

function inspectGit(update, offline, fixture) {
  const branch = git(['branch', '--show-current']);
  if (!branch.ok) return 'không có Git hoặc checkout';
  const name = branch.out.trim() || 'detached';
  const dirty = git(['status', '--porcelain=v1', '-z']);
  if (!dirty.ok) return 'không đọc được trạng thái';
  const working = dirty.out !== '';
  if (!knownOrigin(fixture)) return name + ' · origin khác hoặc thiếu · giữ bản máy';
  if (update && !offline) {
    const fetched = network(['fetch', '--no-tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'], 10000);
    if (!fetched.ok) return name + ' · fetch chưa được · giữ bản máy' + (working ? ' · có sửa đổi' : '');
  }
  const ref = git(['rev-list', '--left-right', '--count', 'HEAD...refs/remotes/origin/main']);
  if (!ref.ok) return name + ' · thiếu mốc origin/main · giữ bản máy';
  const [ahead, behind] = ref.out.trim().split(/\s+/).map(Number);
  const base = name + (working ? ' · có sửa đổi' : '') + (offline ? ' · offline' : '');
  if (ahead || behind) {
    if (!update || offline || working || name !== 'main' || ahead) {
      return base + ' · trước ' + ahead + ', sau ' + behind + ' · giữ bản máy';
    }
    if (git(['merge', '--ff-only', 'refs/remotes/origin/main']).ok) return base + ' · đã cập nhật fast-forward';
    return base + ' · fast-forward chưa thực hiện · giữ bản máy';
  }
  return base + ' · ' + (update && !offline ? 'khớp GitHub' : 'khớp mốc Git cục bộ');
}

function browser(url, disabled) {
  if (disabled) return 'bỏ qua mở trình duyệt';
  if (process.platform !== 'win32') return 'mở URL bằng trình duyệt';
  const opened = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process $env:AKANE_OPEN_URL'],
    { env: { ...process.env, AKANE_OPEN_URL: url }, timeout: 15000 });
  return opened.ok ? 'đã gửi URL tới trình duyệt' : 'chưa mở được trình duyệt';
}

function onlineOrigin(value) {
  if (!value) return undefined;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.origin !== value || loopback.has(url.hostname) || url.hostname === '[::1]') {
    throw new Error('onlineUrl trong machine.json cần là origin HTTPS của dịch vụ đã cấu hình.');
  }
  return value;
}

async function onlineHealth(url) {
  if (!url) return false;
  try {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(3500) });
    if (response.status === 200) return (await response.text()).includes('<title>KMA | Xem lắp đặt</title>');
    if (response.status !== 303 || response.headers.get('location') !== '/auth/login') return false;
    const login = await fetch(url + '/auth/login', { redirect: 'error', signal: AbortSignal.timeout(3500) });
    return login.ok && (await login.text()).includes('<title>Đăng nhập Akane</title>');
  } catch { return false; }
}

async function dependencies() {
  const packageInfo = await readJson(join(root, 'package.json'), {});
  if (![packageInfo.dependencies, packageInfo.devDependencies].some((value) => Object.keys(value ?? {}).length)) return;
  const key = digest(await readFile(join(root, 'package-lock.json')));
  const stamp = join(root, 'node_modules', '.akane-lock.json');
  if ((await readJson(stamp, null))?.key === key) return;
  const result = process.platform === 'win32' ? run('cmd.exe', ['/d', '/c', 'npm.cmd', 'ci'], { timeout: 300000 })
    : run('npm', ['ci'], { timeout: 300000 });
  if (!result.ok) throw new Error('npm ci lỗi. Kiểm tra npm và kết nối tới registry đã khai báo.');
  await saveJson(stamp, { key });
}

function baseUrl(host, port) {
  return 'http://' + (host === '::1' ? '[::1]' : host === '0.0.0.0' || host === 'localhost' ? '127.0.0.1' : host) + ':' + port;
}

export async function probe(url) {
  try {
    const response = await fetch(url + '/api/health', { redirect: 'error', signal: AbortSignal.timeout(900) });
    const body = response.ok && await response.json();
    if (body?.app === 'KMA Viewer') return body;
  } catch { /* An occupied port may belong to another service. */ }
  return null;
}

function portAvailable(host, port) {
  return new Promise((resolve) => {
    const socket = createServer();
    socket.once('error', () => resolve(false));
    socket.listen({ host, port, exclusive: true }, () => socket.close(() => resolve(true)));
  });
}

async function runtime(values, versionNumber) {
  let settings;
  try { settings = await readFile(join(root, '.env'), 'utf8'); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    try {
      await copyFile(join(root, '.env.example'), join(root, '.env'), constants.COPYFILE_EXCL);
      settings = await readFile(join(root, '.env'), 'utf8');
    } catch (copyError) {
      if (copyError.code === 'EEXIST') settings = await readFile(join(root, '.env'), 'utf8');
      else if (copyError.code === 'ENOENT') settings = '';
      else throw copyError;
    }
  }
  const merged = { ...parseEnv(settings), ...process.env };
  const model = await readJson(join(local, 'model.json'), null);
  if (values.preview) {
    if (!/^[a-f0-9]{64}$/.test(values.preview) || !values.port || Number(values.port) === 4173) {
      throw new Error('Bản xem trước cần SHA-256 và cổng riêng (--port).');
    }
    const models = await readJson(join(state, 'models.json'), {});
    const candidate = models[values.preview];
    if (candidate?.status !== 'ready') throw new Error('Model xem trước chưa chuyển đổi xong.');
    merged.APS_URN = candidate.urn;
    merged.APS_REGION = candidate.region;
  } else if (model && !model.useEnv) {
    merged.APS_URN = model.urn;
    merged.APS_REGION = model.region;
  }
  delete merged.AKANE_INSTANCE;
  const urn = merged.APS_URN?.replace(/^urn:/, '') ?? '';
  const configured = !values.sample && /^[\w-]+={0,2}$/.test(urn) && Boolean(merged.APS_CLIENT_ID && merged.APS_CLIENT_SECRET)
    && ['US', 'EMEA', 'AUS'].includes(merged.APS_REGION ?? 'US');
  if (values.preview && !configured) throw new Error('Bản xem trước cần cấu hình APS xem model hợp lệ.');
  let host = merged.HOST || '127.0.0.1';
  if (!loopback.has(host)) {
    if (configured || merged.AKANE_SAMPLE_LAN !== '1') host = '127.0.0.1';
    else if (host !== '0.0.0.0' && !Object.values(networkInterfaces()).flat().some((item) => item.address === host && isIPv4(host))) {
      throw new Error('HOST mẫu LAN phải là 0.0.0.0 hoặc IPv4 của máy này.');
    }
  }
  const port = Number(values.port ?? merged.PORT ?? 4173);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Cổng cần nằm trong khoảng 1024–65535.');
  const selected = { ...merged, HOST: host, AKANE_CLOUD: '0', AKANE_FORCE_SAMPLE: configured ? '0' : '1' };
  const files = await Promise.all(appFiles.map(async (name) => {
    try {
      const info = await stat(join(root, name));
      return [name, info.size, info.mtimeMs, info.ctimeMs];
    } catch (error) { if (name !== 'VERSION' || error.code !== 'ENOENT') throw error; }
  }));
  const fingerprint = JSON.stringify([versionNumber, host, port, files, selected.APS_CLIENT_ID,
    selected.APS_CLIENT_SECRET, selected.APS_URN, selected.APS_REGION, selected.AKANE_FORCE_SAMPLE]);
  return { selected, host, port, configured, fingerprint };
}

async function stop(values) {
  const old = await readJson(values.preview ? join(local, 'preview.json') : serverFile, null);
  if (!old || (await probe(old.url))?.instance !== old.id) return console.log('Không có server do checkout này mở.');
  try { process.kill(old.pid); }
  catch (error) { if (error.code !== 'ESRCH') throw error; }
  console.log('Đã dừng server của checkout này.');
}

async function startServer({ selected, host, port, fingerprint }, file) {
  const old = await readJson(file, null);
  const key = old?.key ?? randomUUID();
  const stamp = createHmac('sha256', key).update(fingerprint).digest('hex');
  if (old?.stamp === stamp && (await probe(old.url))?.instance === old.id
      && (await fetch(old.url, { signal: AbortSignal.timeout(2500) })).ok) {
    return { ...old, reused: true };
  }
  for (let candidate = port; candidate <= Math.min(port + 20, 65535); candidate++) {
    if (!await portAvailable(host, candidate)) continue;
    const id = randomUUID();
    const url = baseUrl(host, candidate);
    const child = spawn(process.execPath, ['server.mjs'], { cwd: root, detached: true, windowsHide: true,
      stdio: 'ignore', env: { ...selected, PORT: String(candidate), AKANE_INSTANCE: id } });
    let failed = false;
    child.on('error', () => { failed = true; });
    child.unref();
    for (let i = 0; i < 24; i++) {
      if (failed || child.exitCode !== null) break;
      const health = await probe(url);
      if (health?.instance === id && (await fetch(url, { signal: AbortSignal.timeout(2500) })).ok) {
        const current = { url, id, pid: child.pid, stamp, key, mode: health.mode, port: candidate, host };
        await saveJson(file, current);
        if (old?.id && old.id !== id && (await probe(old.url))?.instance === old.id) {
          try { process.kill(old.pid); } catch (error) { if (error.code !== 'ESRCH') throw error; }
        }
        return current;
      }
      await new Promise((resolve) => setTimeout(resolve, 125));
    }
    if (!failed && child.exitCode === null && child.pid) child.kill();
  }
  throw new Error('Không xác nhận được server KMA Viewer trên dải cổng đã thử.');
}

async function open(values) {
  const gitState = inspectGit(!values.preview, values.offline, values.fixture);
  const machine = await readJson(settings, {});
  const online = onlineOrigin(machine.onlineUrl);
  const onlineOk = !values.offline && await onlineHealth(online);
  if (onlineOk && (values.online || !git(['--version']).ok)) {
    console.log('Dịch vụ HTTPS: trang vào đã xác nhận · phiên bản và model thực tế chưa kiểm tra · ' + online);
    console.log('Máy tính: ' + browser(online, values['no-browser']) + ' · Android: chưa thử thiết bị.');
    return;
  }
  await Promise.all(['server.mjs', 'start.cmd'].map((file) => access(join(root, file))));
  await dependencies();
  const ver = await version();
  const config = await runtime(values, ver);
  const active = await startServer(config, values.preview ? join(local, 'preview.json') : serverFile);
  const address = machine.androidLanIPv4;
  const lan = !loopback.has(config.host) && isIPv4(address) && Object.values(networkInterfaces()).flat()
    .some((entry) => entry.address === address && (config.host === '0.0.0.0' || config.host === address));
  const android = onlineOk ? online : lan ? baseUrl(address, active.port) : undefined;
  const sha = git(['rev-parse', '--short=8', 'HEAD']);
  const probeState = active.reused ? 'dùng lại' : 'đã khởi động';
  console.log('Akane ' + ver + (sha.ok ? ' · ' + sha.out.trim() : '') + ' | Git ' + gitState);
  console.log('Máy tính: HTTP và nhận diện đạt · ' + probeState + ' · ' + active.url + ' · ' + browser(active.url, values['no-browser']));
  console.log(config.configured ? 'APS: có cấu hình, chưa thử kết nối · Model thật: chưa kiểm tra 3D.'
    : 'APS: chưa dùng · Đang xem Hình học mẫu (SDK cần Internet).');
  console.log('Android: ' + (android ? android + ' · chưa thử thiết bị.' : 'chưa có URL mạng đã xác nhận.'));
  if (await readJson(join(local, 'release.json'), null)) console.log('Còn đợt chốt đang dở; dùng close.cmd để kiểm tra.');
}

try {
  const { positionals: [command = 'open'], values } = parseArgs({ allowPositionals: true, options: {
    'no-browser': { type: 'boolean' }, offline: { type: 'boolean' }, online: { type: 'boolean' },
    fixture: { type: 'boolean' }, sample: { type: 'boolean' }, port: { type: 'string' },
    preview: { type: 'string' }
  } });
  if (command === 'status') {
    console.log('Git: ' + inspectGit(false, values.offline, values.fixture));
    try { console.log((await readFile(join(root, 'STATUS.md'), 'utf8')).trimEnd()); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const current = await readJson(serverFile, null);
    if (current && (await probe(current.url))?.instance === current.id) console.log('Server đang phục vụ: ' + current.url);
    if (await readJson(join(local, 'release.json'), null)) console.log('Còn đợt chốt đang dở.');
  } else if (command === 'open' || command === 'stop') {
    await lock(join(local, 'open.lock'), command === 'open' ? () => open(values) : () => stop(values));
  } else throw new Error('Dùng open, status hoặc stop.');
} catch (error) {
  console.error(error.code === 'ENOENT' ? 'Thiếu tệp cần thiết trong bản làm việc.' : error.message);
  process.exitCode = 1;
}
