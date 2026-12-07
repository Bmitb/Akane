import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import { check } from './check.mjs';
import { record } from './memory.mjs';
import { git, knownOrigin, local, lock, network, readJson, required, root, saveJson, version } from './common.mjs';

const journal = join(local, 'release.json');
const generated = ['STATUS.md', 'CHANGELOG.md', 'VERSION'];
const docs = /\.(md|txt)$/i;
const source = /(?:^\.env\.example$|^\.gitignore$|^VERSION$|\.(?:md|txt|mjs|js|cjs|json|cmd|ps1|css|html|yml|yaml|sh)$)/i;
const privatePath = /(?:^|[\/._-])(?:private|backup|logs?|extract(?:ed|ion)?|dump|field-photo|server-state|cookie|credentials?|secrets?)(?:[\/._-]|$)/i;
const secretText = /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-proj-)[A-Za-z0-9_]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|scrypt1:[a-f0-9]{32}:[a-f0-9]{128}|https?:\/\/[^\s/@]+:[^\s/@]+@|[A-Z]:[\\/](?:Users|Documents and Settings)[\\/]([^\\/\s]+)|(?:\/home|\/Users)\/[A-Za-z0-9_.@-]+\/|urn:adsk\.objects:os\.object:[^\s'"]+/i;
const secretLine = /^[ \t]*(?:export[ \t]+)?(?:APS_CLIENT_ID|APS_CLIENT_SECRET|APS_URN|APS_BUCKET|AKANE_PASSWORD_HASH|[A-Z0-9_]*TOKEN)[ \t]*=[ \t]*["']?[A-Za-z0-9+/_-]{12,}/im;

function scan() {
  const changes = git(['diff', '--cached', '--name-only', '--diff-filter=ACMRT', '-z']);
  if (!changes.ok) throw new Error('Không đọc được index.');
  let total = 0;
  for (const path of changes.out.split('\0').filter(Boolean)) {
    if (!source.test(path) || privatePath.test(path) || (/(^|\/)\.env/i.test(path) && path !== '.env.example')) {
      throw new Error('Index chứa tệp ngoài loại nguồn/tài liệu được phép hoặc dữ liệu riêng: ' + path);
    }
    const treeEntry = required(['ls-files', '-s', '--', path]);
    if (!/^100(?:644|755) /.test(treeEntry)) throw new Error('Index chứa liên kết hoặc đối tượng đặc biệt: ' + path);
    const bytes = Number(required(['cat-file', '-s', ':' + path]));
    total += bytes;
    if (bytes > 1024 ** 2 || total > 5 * 1024 ** 2) throw new Error('Index vượt ngưỡng kích thước công khai.');
    const blob = git(['cat-file', 'blob', ':' + path]);
    if (!blob.ok || blob.out.includes('\0') || secretText.test(blob.out) || secretLine.test(blob.out)) {
      throw new Error('Index có nội dung nhị phân, thông tin nhạy cảm hoặc đường dẫn riêng trong ' + path + '.');
    }
    if (path === '.env.example' && Object.entries(parseEnv(blob.out))
      .some(([name, value]) => value && /SECRET|TOKEN|PASSWORD|^APS_(?:CLIENT_ID|URN|BUCKET)$/i.test(name))) {
      throw new Error('.env.example cần để trống các giá trị APS và bí mật.');
    }
  }
  required(['diff', '--cached', '--check']);
}

function compareVersions(a, b) {
  const other = b.split('.').map(Number);
  for (const [i, field] of a.split('.').map(Number).entries()) if (field !== other[i]) return field - other[i];
  return 0;
}

async function nextVersion(level) {
  const declared = await version();
  const tags = required(['tag', '--list', 'v*']).split(/\r?\n/)
    .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag)).map((tag) => tag.slice(1)).sort(compareVersions);
  const latest = tags.at(-1);
  const current = declared === 'prototype' ? '0.1.0' : declared;
  if (level === 'docs') return { current: declared };
  if (!latest && declared === 'prototype') return { current, tag: 'v' + current };
  const base = latest && compareVersions(latest, current) > 0 ? latest : current;
  if (!latest && declared !== 'prototype') return { current, tag: 'v' + current };
  const parts = base.split('.').map(Number);
  const index = ['major', 'minor', 'patch'].indexOf(level);
  parts[index]++;
  parts.fill(0, index + 1);
  const next = parts.join('.');
  return { current: next, tag: 'v' + next };
}

function validateNotes(notes) {
  const fields = ['message', 'completed', 'remaining', 'next', 'checks', 'evidence'];
  if (Object.keys(notes).some((key) => !fields.includes(key))
      || fields.some((key) => typeof notes[key] !== 'string' || notes[key].trim() !== notes[key]
        || !notes[key] || notes[key].length > 220 || /[\r\n]/.test(notes[key])
        || secretText.test(notes[key]) || secretLine.test(notes[key]))) {
    throw new Error('Thiếu trường ghi chú công khai hoặc có dữ liệu không hợp lệ. Xem README.');
  }
  return notes;
}

async function readText(file, fallback) {
  try { return await readFile(join(root, file), 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return fallback; }
}

function related(expected) {
  return required(['rev-parse', 'HEAD']) === expected;
}

async function writeRelease(notes, release, date) {
  const value = release.tag ? release.tag : 'Tài liệu';
  const status = ['# Trạng thái Akane', '', '- Mã nguồn: ' + release.current,
    '- Vận hành: chạy \`start.cmd status\` để đối chiếu server của máy; kiểm thử kết nối triển khai riêng.',
    '- Hoàn thành: ' + notes.completed, '- Còn lại: ' + notes.remaining, '- Tiếp theo: ' + notes.next,
    '- Kiểm tra: \`check.cmd\`. ' + notes.checks, '- Bằng chứng: ' + notes.evidence, ''].join('\n');
  await writeFile(join(root, 'STATUS.md'), status, 'utf8');
  const previous = await readText('CHANGELOG.md', '# Nhật ký Akane\n');
  const rest = previous.replace(/^# Nhật ký Akane\r?\n\s*/, '').trim();
  const entry = ['# Nhật ký Akane', '', '## ' + value + ' · ' + date, '',
    '- ' + notes.completed, '- Kiểm tra: ' + notes.checks, ''].join('\n');
  await writeFile(join(root, 'CHANGELOG.md'), entry + (rest ? '\n' + rest + '\n' : ''), 'utf8');
  const stage = generated.slice(0, 2);
  if (release.tag) {
    await writeFile(join(root, 'VERSION'), release.current + '\n', 'utf8');
    stage.push('VERSION');
  }
  required(['add', '--', ...stage]);
}

function target(entry) {
  const refs = ['refs/heads/main', ...(entry.tag ? ['refs/tags/' + entry.tag] : [])];
  const result = network(['ls-remote', '--refs', 'origin', ...refs], 25000);
  if (!result.ok) return false;
  const found = new Map(result.out.trim().split(/\r?\n/).map((row) => row.split('\t').reverse()));
  return refs.every((ref) => found.get(ref) === entry.sha);
}

async function finish(entry, fixture) {
  await record('technical', { id: 'release-' + entry.sha.slice(0, 12), date: entry.date,
    text: entry.message, evidence: entry.evidence + ' · ' + entry.sha.slice(0, 12) });
  await rm(journal);
  console.log('Đã xác minh ' + (fixture ? 'remote thử' : 'GitHub') + ' main'
    + (entry.tag ? ' và ' + entry.tag : '') + ' · ' + entry.sha);
  if (!fixture) console.log('https://github.com/Bmitb/Akane/commit/' + entry.sha);
}

async function resume(entry, fixture) {
  if (entry.fixture !== fixture || required(['branch', '--show-current']) !== entry.branch) {
    throw new Error('Đợt đã lưu thuộc nhánh hoặc chế độ khác. Quay về nhánh đã chốt.');
  }
  if (entry.phase === 'prepared') {
    if (related(entry.parent)) {
      if (required(['write-tree']) !== entry.tree) throw new Error('Index đã đổi từ khi kiểm tra. Giữ nguyên công việc và xử lý đợt dở.');
      required(['commit', '-m', entry.message]);
    }
    if (required(['rev-parse', 'HEAD^']) !== entry.parent || required(['rev-parse', 'HEAD^{tree}']) !== entry.tree) {
      throw new Error('HEAD không khớp đợt đã kiểm tra.');
    }
    entry.sha = required(['rev-parse', 'HEAD']);
    entry.phase = 'committed';
    await saveJson(journal, entry);
  }
  if (entry.tag) {
    const existing = git(['show-ref', '--verify', '--hash', 'refs/tags/' + entry.tag]);
    if (existing.ok && existing.out.trim() !== entry.sha) throw new Error('Tag cục bộ đã trỏ sang commit khác.');
    if (!existing.ok) required(['-c', 'tag.gpgSign=false', 'tag', entry.tag, entry.sha]);
  }
  if (target(entry)) return finish(entry, fixture);
  if (!related(entry.sha)) throw new Error('Chuyển về commit đang chờ trước khi thử lại; giữ việc mới trên nhánh khác.');
  const args = ['push', '--atomic', 'origin', entry.sha + ':refs/heads/main'];
  if (entry.tag) args.push('refs/tags/' + entry.tag + ':refs/tags/' + entry.tag);
  const pushed = network(args);
  if (target(entry)) return finish(entry, fixture);
  console.error('Commit cục bộ đang chờ xác minh: ' + entry.sha);
  if (/GH006|GH013|protected branch|pull request/i.test(pushed.err)) {
    throw new Error('Nhánh yêu cầu PR. Đưa commit lên nhánh đề xuất theo quyền được cấp và hợp nhất qua PR.');
  }
  if (/Authentication failed|Permission to|403|credentials|terminal prompts disabled/i.test(pushed.err)) {
    throw new Error('Chưa đẩy được. Đăng nhập GitHub có quyền ghi bằng Git Credential Manager rồi chạy lại close.cmd.');
  }
  throw new Error('Chưa xác minh được push. Kiểm tra mạng hoặc thay đổi trên main rồi chạy lại close.cmd.');
}

async function prepare(values) {
  const staged = git(['diff', '--cached', '--quiet']);
  if (staged.ok) return console.log('Index trống. Không tạo commit.');
  if (staged.status !== 1) throw new Error('Không đọc được index.');
  const branch = required(['branch', '--show-current']);
  if (!branch || branch === 'main') throw new Error('Chốt trên nhánh công việc riêng.');
  const parent = required(['rev-parse', 'HEAD']);
  network(['fetch', '--tags', 'origin', '+refs/heads/main:refs/remotes/origin/main'], 20000);
  if (git(['rev-parse', 'refs/remotes/origin/main']).out.trim() !== parent) {
    throw new Error('HEAD cần khớp đúng origin/main trước đợt chốt. Giữ nhánh làm việc để đối chiếu.');
  }
  const files = required(['diff', '--cached', '--name-only', '-z']).split('\0').filter(Boolean);
  const level = values.level ?? (files.every((file) => docs.test(file)) ? 'docs' : '');
  if (!['docs', 'patch', 'minor', 'major'].includes(level) || (level === 'docs' && files.some((file) => !docs.test(file)))) {
    throw new Error('Chọn --level patch, minor hoặc major theo mức cao nhất của thay đổi.');
  }
  if (!values.notes) throw new Error('Cần --notes với tệp JSON ghi chú đã lọc.');
  const notes = validateNotes(JSON.parse(await readFile(resolve(values.notes), 'utf8')));
  if (required(['status', '--porcelain', '--', ...generated])) {
    throw new Error('Tách thay đổi đã có trong STATUS.md, CHANGELOG.md và VERSION trước khi chốt.');
  }
  scan();
  const release = await nextVersion(level);
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' }).format(new Date());
  const checkedTree = required(['write-tree']);
  const snapshot = await mkdtemp(join(local, 'index-'));
  try {
    required(['checkout-index', '--all', '--prefix=' + snapshot.replaceAll('\\', '/') + '/']);
    await check(snapshot);
  } finally { await rm(snapshot, { recursive: true, force: true }); }
  if (required(['write-tree']) !== checkedTree || !related(parent)
      || required(['status', '--porcelain', '--', ...generated])) {
    throw new Error('HEAD, index hoặc tài liệu phát hành đã đổi trong khi kiểm tra.');
  }
  await writeRelease(notes, release, day);
  scan();
  const tree = required(['write-tree']);
  const entry = { phase: 'prepared', fixture: Boolean(values.fixture), parent, branch, tree, tag: release.tag,
    date: day, message: notes.message, evidence: notes.evidence };
  await saveJson(journal, entry);
  await resume(entry, entry.fixture);
}

try {
  const { values } = parseArgs({ options: { notes: { type: 'string' }, level: { type: 'string' }, fixture: { type: 'boolean' } } });
  if (!knownOrigin(values.fixture)) throw new Error('Origin fetch/push phải là duy nhất và đúng Bmitb/Akane.');
  await lock(join(local, 'release.lock'), async () => {
    const pending = await readJson(journal, null);
    if (pending) await resume(pending, Boolean(values.fixture));
    else await prepare(values);
  });
} catch (error) {
  console.error(error.code ? 'Không đọc hoặc ghi được dữ liệu đợt chốt.' : error.message);
  process.exitCode = 1;
}
