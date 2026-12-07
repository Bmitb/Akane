import { writeFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { lock, readJson, root, saveJson, state } from './common.mjs';

const ledger = join(state, 'memory.json');
const empty = () => ({ technical: [], confirmed: [], proposals: [] });
const labels = { technical: 'Sự kiện kỹ thuật', confirmed: 'Quy tắc đã xác nhận', proposals: 'Đề xuất riêng' };

function normalize(kind, value) {
  const fields = ['id', 'date', 'text', kind === 'technical' ? 'evidence' : 'source'];
  if (!value || Object.keys(value).some((key) => !fields.includes(key))
      || fields.some((key) => typeof value[key] !== 'string' || !value[key].trim()
        || value[key].length > 240 || /[\r\n]/.test(value[key]))
      || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(value.id) || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) {
    throw new Error('Bản ghi cần id, date, text và evidence hoặc source hợp lệ.');
  }
  return Object.fromEntries(fields.map((key) => [key, value[key].trim()]));
}

export async function record(kind, value) {
  return lock(join(state, 'memory.lock'), async () => {
    const data = await readJson(ledger, empty());
    const item = normalize(kind, value);
    const list = data[kind].filter(({ id, text }) => id !== item.id && text !== item.text);
    data[kind] = [item, ...list].slice(0, 40);
    if (kind === 'confirmed') data.proposals = data.proposals.filter(({ id }) => id !== item.id);
    await saveJson(ledger, data);
  });
}

function externalPath(arg) {
  const path = resolve(arg ?? '');
  if (path.toLowerCase().startsWith(root.toLowerCase())) throw new Error('Dùng tệp riêng ngoài checkout.');
  return path;
}

async function cli() {
  const [command = 'list', first, second] = process.argv.slice(2);
  if (command === 'list') {
    const data = await readJson(ledger, empty());
    for (const [kind, label] of Object.entries(labels)) {
      console.log(label);
      for (const row of data[kind]) {
        console.log('- ' + row.id + ' · ' + row.date + ' · ' + row.text + ' · ' + (row.evidence ?? row.source));
      }
    }
  } else if (command === 'set' && ['confirmed', 'proposals'].includes(first)) {
    await record(first, JSON.parse(await readFile(externalPath(second), 'utf8')));
    console.log('Đã lưu bản ghi riêng. Chỉ loại confirmed có hiệu lực.');
  } else if (command === 'forget' && first) {
    await lock(join(state, 'memory.lock'), async () => {
      const data = await readJson(ledger, empty());
      for (const kind of Object.keys(labels)) data[kind] = data[kind].filter(({ id }) => id !== first);
      await saveJson(ledger, data);
    });
    console.log('Đã bỏ khỏi bộ nhớ đang dùng. Kiểm tra lịch sử Git riêng nếu quy tắc từng được đưa vào tài liệu.');
  } else if (command === 'export') {
    const data = await readJson(ledger, empty());
    await writeFile(externalPath(first), JSON.stringify(data, null, 2), { mode: 0o600, flag: 'wx' });
    console.log('Đã xuất bộ nhớ riêng.');
  } else if (command === 'import') {
    const imported = JSON.parse(await readFile(externalPath(first), 'utf8'));
    const rows = Object.keys(labels).flatMap((kind) => imported[kind].map((value) => [kind, normalize(kind, value)]));
    await lock(join(state, 'memory.lock'), async () => {
      const data = await readJson(ledger, empty());
      for (const [kind, item] of rows.reverse()) {
        const list = data[kind];
        if (!list.some(({ id, text }) => id === item.id || text === item.text)
          && !(kind === 'proposals' && data.confirmed.some(({ id }) => id === item.id))) {
          data[kind] = [item, ...list].slice(0, 40);
        }
      }
      data.proposals = data.proposals.filter((item) => !data.confirmed.some(({ id }) => id === item.id));
      await saveJson(ledger, data);
    });
    console.log('Đã nhập bộ nhớ riêng và giữ các bản ghi đang dùng.');
  } else throw new Error('Dùng list, set confirmed|proposals <json>, forget <id>, export <json> hoặc import <json>.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await cli(); }
  catch (error) {
    console.error(error.code ? 'Không đọc hoặc ghi được bộ nhớ riêng.' : error.message);
    process.exitCode = 1;
  }
}
