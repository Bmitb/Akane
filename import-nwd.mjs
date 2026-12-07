import { createHash } from 'node:crypto';
import { basename, join, resolve } from 'node:path';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { parseArgs, parseEnv } from 'node:util';
import { local, lock, readJson, root, saveJson, state } from './ops/common.mjs';

const base = 'https://developer.api.autodesk.com';
const ledgerFile = join(state, 'models.json');
const activeFile = join(local, 'model.json');

async function json(response, operation) {
  if (!response.ok) throw new Error(operation + ' · HTTP ' + response.status);
  return response.json();
}
async function fingerprint(file) {
  if (!file || !/\.nwd$/i.test(file)) throw new Error('Cần chỉ định đúng một tệp NWD.');
  const fileInfo = await stat(file);
  if (!fileInfo.isFile() || !fileInfo.size || fileInfo.size > 250_000_000) {
    throw new Error('Bản thử nhập file NWD từ 1 byte đến 250 MB.');
  }
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return { name: basename(file), sha: hash.digest('hex'), size: fileInfo.size };
}

async function translate(file, info, ledger) {
  const config = join(state, 'aps-admin.env');
  if (resolve(config).toLowerCase().startsWith(root.toLowerCase())) {
    throw new Error('Cấu hình quản trị APS phải đặt ngoài checkout.');
  }
  const { APS_CLIENT_ID: id, APS_CLIENT_SECRET: secret, APS_REGION: region = 'US', APS_BUCKET: bucket }
    = parseEnv(await readFile(config, 'utf8'));
  if (!id || !secret || !bucket || !['US', 'EMEA', 'AUS'].includes(region)) {
    throw new Error('Điền quyền quản trị APS, bucket riêng và vùng hợp lệ trong aps-admin.env.');
  }
  const previous = ledger[info.sha];
  if (previous && (previous.bucket !== bucket || previous.region !== region)) {
    throw new Error('Nội dung này đang được quản lý trong bucket hoặc vùng APS khác.');
  }
  if (previous?.status === 'ready') return console.log('Cùng nội dung đã sẵn sàng, dùng SHA-256 để thử lại.');
  const credentials = await json(await fetch(base + '/authentication/v2/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64') },
    body: new URLSearchParams({ grant_type: 'client_credentials',
      scope: 'data:read data:write data:create' }),
    signal: AbortSignal.timeout(20000)
  }), 'APS OAuth');
  const request = (path, method, body, headers = {}) => fetch(base + path, {
    method,
    headers: { ...headers, Authorization: 'Bearer ' + credentials.access_token,
      ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30000)
  });
  const api = async (path, method, body, action, headers) => json(await request(path, method, body, headers), action);
  const objectPath = '/oss/v2/buckets/' + encodeURIComponent(bucket) + '/objects/' + info.sha + '.nwd';
  let urn = previous?.urn;
  if (!urn) {
    const details = await request(objectPath + '/details', 'GET');
    let object;
    if (details.status === 404) object = await upload(file, info, api, objectPath + '/signeds3upload');
    else object = await json(details, 'Kiểm tra đối tượng đã tải lên');
    if (!object.objectId || object.size !== info.size) throw new Error('APS chưa xác nhận đúng kích thước tệp.');
    urn = Buffer.from(object.objectId).toString('base64url');
  }
  const entry = { ...info, bucket, region, urn, status: previous?.status ?? 'uploaded' };
  ledger[info.sha] = entry;
  const manifestPath = '/modelderivative/v2/designdata/' + urn + '/manifest';
  const first = await request(manifestPath, 'GET', undefined, { region });
  if (first.status === 404 && entry.status === 'uploaded') {
    entry.status = 'requesting';
    await saveJson(ledgerFile, ledger);
    await api('/modelderivative/v2/designdata/job', 'POST', {
      input: { urn }, output: { formats: [{ type: 'svf2', views: ['3d'] }] }
    }, 'Yêu cầu chuyển đổi SVF2', { region });
    entry.status = 'pending';
    await saveJson(ledgerFile, ledger);
  } else if (first.status !== 404) {
    await saveJson(ledgerFile, ledger);
    if (await checkManifest(await json(first, 'Đọc trạng thái chuyển đổi'), entry, ledger)) return;
  }
  console.log('Đang kiểm tra SVF2. Cấu hình phục vụ giữ nguyên.');
  for (let i = 0; i < 60; i++) {
    await new Promise((resolve) => setTimeout(resolve, 15000));
    const polled = await request(manifestPath, 'GET', undefined, { region });
    if (polled.status !== 404 && await checkManifest(await json(polled, 'Đọc trạng thái APS'), entry, ledger)) return;
  }
  throw new Error('Chưa xác nhận SVF2. Kiểm tra trạng thái job trong APS trước khi xử lý tiếp.');
}

async function checkManifest(manifest, entry, ledger) {
  if (manifest.status === 'success' && manifest.derivatives?.some((item) => item.outputType === 'svf2' && item.status === 'success')) {
    entry.status = 'ready';
    await saveJson(ledgerFile, ledger);
    console.log('SVF2 đã sẵn sàng. Thử trên cổng riêng trước khi kích hoạt.');
    return true;
  }
  if (['failed', 'timeout', 'success'].includes(manifest.status)) {
    entry.status = 'failed';
    await saveJson(ledgerFile, ledger);
    throw new Error('APS chưa có SVF2 đạt. Xem manifest trên máy quản trị.');
  }
  return false;
}

async function upload(file, info, api, endpoint) {
  const bytes = await readFile(file);
  if (bytes.length !== info.size || createHash('sha256').update(bytes).digest('hex') !== info.sha) {
    throw new Error('Tệp đã đổi sau kiểm tra SHA-256. Chạy kiểm tra lại.');
  }
  const partSize = 16 * 1024 ** 2;
  const count = Math.ceil(bytes.length / partSize);
  const { uploadKey, urls } = await api(endpoint + '?parts=' + count + '&minutesExpiration=30',
    'GET', undefined, 'Lấy URL tải lên');
  if (!uploadKey || urls?.length !== count) throw new Error('APS trả về thiếu URL tải lên.');
  const etags = [];
  for (const [part, url] of urls.entries()) {
    const response = await fetch(url, { method: 'PUT', redirect: 'error',
      body: bytes.subarray(part * partSize, (part + 1) * partSize), signal: AbortSignal.timeout(180000) });
    if (!response.ok || !response.headers.get('etag')) throw new Error('Tải phần ' + (part + 1) + ' · HTTP ' + response.status);
    etags.push(response.headers.get('etag').replace(/^"|"$/g, ''));
  }
  return api(endpoint, 'POST', { uploadKey, size: bytes.length, eTags: etags }, 'Hoàn tất tải lên');
}

async function run() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { apply: { type: 'boolean' },
    'quota-confirmed': { type: 'boolean' }, activate: { type: 'boolean' }, reviewed: { type: 'boolean' },
    rollback: { type: 'boolean' } } });
  if (positionals.length > 1) throw new Error('Chỉ xử lý một model mỗi lần.');
  const [item] = positionals;
  const ledger = await readJson(ledgerFile, {});
  if (values.activate || values.rollback) {
    if (values.apply || (values.activate && values.rollback)) throw new Error('Chọn một thao tác model.');
    return lock(join(local, 'model.lock'), async () => {
      const current = await readJson(activeFile, null);
      if (values.rollback) {
        if (!current?.previous) throw new Error('Chưa có bản cấu hình cũ đã lưu.');
        await saveJson(activeFile, { ...current.previous, previous: { ...current, previous: undefined } });
      } else {
        if (!values.reviewed || !/^[a-f0-9]{64}$/.test(item ?? '') || ledger[item]?.status !== 'ready') {
          throw new Error('Chỉ kích hoạt SHA-256 đã sẵn sàng sau khi kiểm tra Viewer với --reviewed.');
        }
        if (current?.sha === item) return console.log('Model đã được chọn.');
        const { urn, region } = ledger[item];
        const previous = current ? { ...current, previous: undefined } : { useEnv: true };
        await saveJson(activeFile, { sha: item, urn, region, previous });
      }
      console.log('Đã cập nhật cấu hình riêng. Chạy start.cmd để nạp cấu hình.');
    });
  }
  const info = await fingerprint(item);
  const active = await readJson(activeFile, null);
  console.log('NWD: ' + info.name + ' · ' + info.size + ' byte · SHA-256 ' + info.sha);
  console.log('Tình trạng: ' + (ledger[info.sha]?.status ?? 'chưa nhập')
    + (active?.sha === info.sha ? ' · đang được chọn' : ''));
  if (!values.apply) return;
  if (!values['quota-confirmed']) throw new Error('Xác minh quyền và phần miễn phí còn lại trong APS trước khi dùng --quota-confirmed.');
  await lock(join(state, 'models.lock'), async () => translate(item, info, await readJson(ledgerFile, {})));
}
run().catch((error) => {
  console.error(error.code ? 'Không đọc được tệp NWD hoặc cấu hình riêng.' : error.message);
  process.exitCode = 1;
});
