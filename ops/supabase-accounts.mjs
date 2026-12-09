export function openSupabaseAccounts(projectUrl, apiKey, request = fetch) {
  const origin = URL.parse(projectUrl ?? '');
  if (!origin || origin.origin !== projectUrl || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(projectUrl)) {
    throw new Error('AKANE_SUPABASE_URL cần là URL HTTPS của dự án Supabase.');
  }
  if (!/^sb_secret_[\w-]+$/.test(apiKey ?? '')) {
    throw new Error('AKANE_SUPABASE_SECRET_KEY cần khóa server sb_secret_ của dự án Supabase.');
  }

  const table = new URL('/rest/v1/akane_viewers', origin);
  async function rows(query, method = 'GET', body, prefer) {
    const url = new URL(table);
    url.search = new URLSearchParams(query);
    const options = { method, redirect: 'error', signal: AbortSignal.timeout(5000), headers: { apikey: apiKey } };
    if (body) {
      options.headers['Content-Type'] = 'application/json';
      options.headers.Prefer = prefer ?? 'return=representation';
      options.body = JSON.stringify(body);
    }
    try {
      const response = await request(url, options);
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!Array.isArray(result)) throw new Error();
      return result;
    } catch {
      throw new Error('Kho tài khoản Supabase chưa truy cập được.');
    }
  }

  const update = async (username, values) => (await rows(
    { username: 'eq.' + username, select: 'username' }, 'PATCH', values)).length === 1;
  return {
    find: async (username) => (await rows({ username: 'eq.' + username, select: 'password_hash,enabled' }))[0],
    list: () => rows({ select: 'username,enabled', order: 'username.asc' }),
    create: async (username, password_hash) => (await rows({ on_conflict: 'username', select: 'username' }, 'POST',
      { username, password_hash }, 'resolution=ignore-duplicates,return=representation')).length === 1,
    enable: (username, enabled) => update(username, { enabled }),
    reset: (username, password_hash) => update(username, { password_hash })
  };
}
