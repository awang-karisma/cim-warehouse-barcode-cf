// Online backup of the local D1 database(s) using SQLite's backup API, safe
// while the app is running. Usage (inside the container):
//   node /app/docker/backup.mjs [output-dir]
// Default output: $DATA_DIR/backups/<timestamp>/
import { backup, DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dataDir = process.env.DATA_DIR || '/data';
const d1Dir = join(dataDir, 'v3', 'd1', 'miniflare-D1DatabaseObject');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = process.argv[2] || join(dataDir, 'backups', stamp);

const files = readdirSync(d1Dir).filter((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite');
if (files.length === 0) {
  console.error(`backup: no D1 databases found in ${d1Dir}`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
for (const file of files) {
  const db = new DatabaseSync(join(d1Dir, file));
  try {
    const pages = await backup(db, join(outDir, file));
    console.log(`backup: ${file} (${pages} pages)`);
  } finally {
    db.close();
  }
}
console.log(`backup: written to ${outDir}`);
