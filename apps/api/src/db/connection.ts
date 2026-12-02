import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { SCHEMA_SQL } from './schema.js';

export function resolveDbPath(customPath?: string): string {
  const candidate =
    customPath ??
    process.env.DB_PATH ??
    (process.env.VERCEL === '1'
      ? '/tmp/datacenter.db'
      : path.resolve(process.cwd(), 'data', 'datacenter.db'));

  if (candidate === ':memory:') {
    return candidate;
  }

  const normalized = path.normalize(candidate);
  if (normalized.split(path.sep).includes('..')) {
    throw new Error('Invalid database path: parent directory traversal is not permitted');
  }
  return path.resolve(normalized);
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolved = resolveDbPath(dbPath);
  if (resolved !== ':memory:') {
    const dir = path.dirname(resolved);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- validated above with no traversal segments
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA foreign_keys = ON;');
  if (resolved !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec(SCHEMA_SQL);

  return db;
}
