import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';

try { loadEnvFile(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const base = 'https://developer.api.autodesk.com';
const { APS_CLIENT_ID: id, APS_CLIENT_SECRET: secret, APS_REGION: region = 'US',
  APS_BUCKET: existingBucket } = process.env;
const [file] = process.argv.slice(2);
if (!id || !secret || !file || !/\.nwd$/i.test(file)) {
  console.error('Cần APS_CLIENT_ID, APS_CLIENT_SECRET trong .env và lệnh node import-nwd.mjs "đường dẫn NWD".');
  process.exit(1);
}
if (!['US', 'EMEA', 'AUS'].includes(region)) {
  console.error('Bản thử hỗ trợ cấu hình APS_REGION US, EMEA hoặc AUS.');
  process.exit(1);
}
async function json(response, operation) {
  if (!response.ok) throw new Error(operation + ' · HTTP ' + response.status);
  return response.json();
}
async function run() {
  const fileInfo = await stat(file);
  if (!fileInfo.isFile() || !fileInfo.size || fileInfo.size > 250_000_000) {
    throw new Error('Bản thử nhập file NWD từ 1 byte đến 250 MB.');
  }
  const credentials = await json(await fetch(base + '/authentication/v2/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64') },
    body: new URLSearchParams({ grant_type: 'client_credentials',
      scope: 'bucket:create data:read data:write data:create' }),
    signal: AbortSignal.timeout(20000)
  }), 'APS OAuth');
  const api = async (path, method, body, action, headers = {}) => json(await fetch(base + path, {
    method,
    headers: { ...headers, Authorization: 'Bearer ' + credentials.access_token,
      ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30000)
  }), action);
  const bucket = existingBucket || 'kma-pilot-' + randomUUID().slice(0, 12);
  if (!existingBucket) {
    await api('/oss/v2/buckets', 'POST', { bucketKey: bucket, policyKey: 'persistent' },
      'Tạo bucket riêng', { 'x-ads-region': region });
    console.log('Bucket riêng đã tạo. Giữ lại APS_BUCKET=' + bucket + ' để nhập phiên bản sau.');
  }
  const fileName = Date.now() + '-' + basename(file);
  const endpoint = '/oss/v2/buckets/' + encodeURIComponent(bucket) + '/objects/' + encodeURIComponent(fileName)
    + '/signeds3upload';
  const bytes = await readFile(file);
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
    console.log(`Đã tải phần ${part + 1}/${count}`);
  }
  const object = await api(endpoint, 'POST', { uploadKey, size: bytes.length, eTags: etags }, 'Hoàn tất tải lên');
  if (!object.objectId) throw new Error('APS chưa xác nhận tệp tải lên. ' + (object.reason ?? ''));
  const urn = Buffer.from(object.objectId).toString('base64url');
  console.log('APS_URN=' + urn);
  await api('/modelderivative/v2/designdata/job', 'POST', {
    input: { urn },
    output: { formats: [{ type: 'svf2', views: ['3d'] }] }
  }, 'Yêu cầu chuyển đổi SVF2', { region });
  console.log('APS đã nhận yêu cầu chuyển đổi. Đang chờ SVF2.');
  for (let i = 0; i < 60; i++) {
    await new Promise((resolve) => setTimeout(resolve, 15000));
    const manifest = await api('/modelderivative/v2/designdata/' + urn + '/manifest', 'GET',
      undefined, 'Đọc trạng thái chuyển đổi', { region });
    console.log(manifest.status + ' · ' + manifest.progress);
    if (manifest.status === 'success') return;
    if (['failed', 'timeout'].includes(manifest.status)) throw new Error('APS chuyển đổi thất bại. Xem chi tiết trong manifest.');
  }
  console.log('Hết thời gian chờ tại máy. APS có thể vẫn đang chuyển đổi.');
}
run().catch((error) => { console.error(error.message); process.exitCode = 1; });
