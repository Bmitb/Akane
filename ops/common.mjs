import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const url = 'https://github.com/Bmitb/Akane.git';
export const local = join(root, '.akane');
export const state = resolve(process.env.AKANE_STATE_DIR ?? join(process.env.LOCALAPPDATA ?? homedir(), 'Akane'));
export const loopback = new Set(['127.0.0.1', '::1', 'localhost']);

export function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', cwd: root, windowsHide: true,
    timeout: options.timeout ?? 120000, maxBuffer: options.maxBuffer ?? 12 * 1024 * 1024,
    env: options.env ?? process.env, input: options.input });
  return { ok: result.status === 0, status: result.status, out: result.stdout ?? '',
    err: result.stderr ?? '', error: result.error };
}

export function git(args, options) {
  return run('git', args, options);
}

export function required(args, options) {
  const result = git(args, options);
  if (!result.ok) throw new Error('Git không hoàn tất lệnh ' + args[0] + '.');
  return result.out.trim();
}

export function knownOrigin(fixture = false) {
  const fetch = git(['remote', 'get-url', '--all', 'origin']);
  const push = git(['remote', 'get-url', '--all', '--push', 'origin']);
  if (!fetch.ok || !push.ok || fetch.out.trim() !== push.out.trim()) return false;
  const remote = fetch.out.trim();
  if (fixture) return isAbsolute(remote) && basename(remote) === 'akane-fixture.git'
    && dirname(resolve(remote)) === dirname(resolve(root));
  return /^https:\/\/github\.com\/bmitb\/akane(?:\.git)?$/i.test(remote);
}

export function network(args, timeout = 120000) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
  return git(['-c', 'credential.helper=', '-c', 'credential.helper=manager', ...args], { env, timeout });
}

export async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return fallback; }
}

export async function saveJson(file, value) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(tmp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(tmp, file);
  } finally { await rm(tmp, { force: true }); }
}

export async function lock(dir, action) {
  await mkdir(dirname(dir), { recursive: true });
  // An atomic directory creation serializes launch/commit attempts.
  try { await mkdir(dir); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('Akane đang thực hiện thao tác này hoặc còn khóa sau gián đoạn.');
    throw error;
  }
  try {
    await writeFile(join(dir, 'pid'), String(process.pid));
    return await action();
  } finally { await rm(dir, { recursive: true, force: true }); }
}

export function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

export async function version() {
  try {
    const value = (await readFile(join(root, 'VERSION'), 'utf8')).trim();
    if (!/^\d+\.\d+\.\d+$/.test(value)) throw new Error('VERSION phải dùng dạng MAJOR.MINOR.PATCH.');
    return value;
  } catch (error) { if (error.code === 'ENOENT') return 'prototype'; throw error; }
}
