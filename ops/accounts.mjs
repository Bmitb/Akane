import { DatabaseSync } from 'node:sqlite';
import { isAbsolute } from 'node:path';

export function openAccounts(path) {
  if (!isAbsolute(path ?? '')) throw new Error('AKANE_ACCOUNTS_DB cần đường dẫn tuyệt đối trên ổ lưu bền vững.');
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS viewers (
      username TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1))
    ) STRICT;
  `);
  const find = db.prepare('SELECT password_hash, enabled FROM viewers WHERE username = ?');
  const list = db.prepare('SELECT username, enabled FROM viewers ORDER BY username');
  const create = db.prepare('INSERT OR IGNORE INTO viewers (username, password_hash) VALUES (?, ?)');
  const enable = db.prepare('UPDATE viewers SET enabled = ? WHERE username = ?');
  const reset = db.prepare('UPDATE viewers SET password_hash = ? WHERE username = ?');
  return {
    find: (name) => find.get(name),
    list: () => list.all(),
    create: (name, hash) => create.run(name, hash).changes === 1,
    enable: (name, enabled) => enable.run(Number(enabled), name).changes === 1,
    reset: (name, hash) => reset.run(hash, name).changes === 1
  };
}
