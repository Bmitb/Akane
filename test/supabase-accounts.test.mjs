import assert from 'node:assert/strict';
import test from 'node:test';
import { openSupabaseAccounts } from '../ops/supabase-accounts.mjs';

test('Supabase đọc và cập nhật đúng dữ liệu tài khoản bằng khóa chỉ dùng ở server', async () => {
  const rows = new Map();
  const secret = 'sb_secret_fixture';
  const request = async (url, { method, body, headers, redirect }) => {
    assert.equal(url.origin, 'https://fixture.supabase.co');
    assert.equal(url.pathname, '/rest/v1/akane_viewers');
    assert.equal(headers.apikey, secret);
    assert.equal(redirect, 'error');
    const fields = url.searchParams.get('select').split(',');
    const name = url.searchParams.get('username')?.slice(3);
    let matches = name ? [rows.get(name)].filter(Boolean) : [...rows.values()];
    if (method === 'POST') {
      assert.equal(headers.Prefer, 'resolution=ignore-duplicates,return=representation');
      assert.equal(url.searchParams.get('on_conflict'), 'username');
      const record = { enabled: true, ...JSON.parse(body) };
      if (rows.has(record.username)) return Response.json([]);
      rows.set(record.username, record);
      matches = [record];
    }
    if (method === 'PATCH') {
      assert.equal(headers.Prefer, 'return=representation');
      for (const record of matches) Object.assign(record, JSON.parse(body));
    }
    return Response.json(matches.map((record) => Object.fromEntries(fields.map((field) => [field, record[field]]))));
  };
  const accounts = openSupabaseAccounts('https://fixture.supabase.co', secret, request);
  assert.equal(await accounts.create('viewer.one', 'hash1'), true);
  assert.equal(await accounts.create('viewer.one', 'hash2'), false);
  assert.deepEqual(await accounts.list(), [{ username: 'viewer.one', enabled: true }]);
  assert.equal(await accounts.enable('viewer.one', false), true);
  assert.equal(await accounts.reset('viewer.one', 'hash2'), true);
  assert.deepEqual(await accounts.find('viewer.one'), { password_hash: 'hash2', enabled: false });
  assert.equal(await accounts.enable('missing', true), false);
  assert.equal(await accounts.find('missing'), undefined);
});

test('từ chối cấu hình Supabase sai và ẩn chi tiết phản hồi lỗi của nhà cung cấp', async () => {
  assert.throws(() => openSupabaseAccounts('https://example.com', 'sb_secret_fixture'), /AKANE_SUPABASE_URL/);
  assert.throws(() => openSupabaseAccounts('https://fixture.supabase.co', 'sb_publishable_fixture'), /AKANE_SUPABASE_SECRET_KEY/);
  const accounts = openSupabaseAccounts('https://fixture.supabase.co', 'sb_secret_fixture',
    async () => new Response('Private upstream error', { status: 401 }));
  await assert.rejects(accounts.list(), { message: 'Kho tài khoản Supabase chưa truy cập được.' });
});
