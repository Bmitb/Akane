import { readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, run } from './common.mjs';

async function scripts(directory) {
  const files = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    if (item.name.startsWith('.') || item.name === 'node_modules') continue;
    const path = join(directory, item.name);
    if (item.isDirectory()) files.push(...await scripts(path));
    else if (item.isFile() && /\.(?:js|mjs|cjs)$/.test(item.name)) files.push(path);
  }
  return files.sort();
}

export async function check(directory = root) {
  const files = await scripts(directory);
  if (!files.length) throw new Error('Không tìm thấy mã JavaScript để kiểm tra.');
  for (const file of files) {
    const result = run(process.execPath, ['--check', file], { cwd: directory });
    if (!result.ok) {
      console.error(result.err.split(/\r?\n/).slice(0, 8).join('\n'));
      throw new Error('Lỗi cú pháp ở ' + relative(directory, file));
    }
  }
  console.log('Cú pháp Node: đạt (' + files.length + ' tệp).');
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = run(process.execPath, ['--test', '--test-reporter=tap'], { cwd: directory, timeout: 180000, env });
  if (!result.ok) {
    console.error((result.out + result.err).split(/\r?\n/).slice(-40).join('\n'));
    throw new Error('Kiểm thử bắt buộc chưa đạt.');
  }
  const count = result.out.match(/^# pass (\d+)\s*$/m)?.[1];
  if (!count || count === '0') throw new Error('Không tìm thấy kết quả của bài kiểm thử bắt buộc.');
  console.log('Kiểm thử tự động: đạt ' + count + ' · gồm HTTP, Git cục bộ và xác thực mô phỏng.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await check(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
