// Starts the app with Vite in no-sign-in mode against a throwaway local D1
// database. The generated Wrangler config lives in a temporary folder, so the
// developer's `.dev.vars` (sign-in settings) and local database are never used.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface LocalApp {
  url: string;
  /** Sets every seeded timestamp to PINNED_TIME (see pinTimestamps). */
  pinTimestamps: () => Promise<void>;
  /** Keeps a copy of every table's rows inside the database, for restoreData. */
  snapshotData: () => Promise<void>;
  /** Puts back the rows saved by snapshotData, undoing what a capture's steps wrote. */
  restoreData: () => Promise<void>;
  stop: () => void;
}

/**
 * The time every seeded record shows. The local Worker stamps records with the
 * real time of the seed, which would change the screenshots on every run.
 */
export const PINNED_TIME = '2026-06-15T09:30:00Z';
// Lock times stay real, so the seeded locks keep their meaning; snapshot times
// come from the mock dataset and are already fixed.
const UNPINNED_COLUMNS = new Set(['locked_at', 'snapshot_at']);
// Version, commit and build date in the sidebar footer: fixed, or every
// full-screen image would change with each commit and release.
const PINNED_BUILD_INFO = { APP_VERSION: '1.0.0', APP_COMMIT: 'a1b2c3d', APP_BUILD_DATE: PINNED_TIME };

const START_TIMEOUT_MS = 120_000;

export async function startLocalApp(repoRoot: string): Promise<LocalApp> {
  const stateDir = mkdtempSync(join(tmpdir(), 'warehouse-docs-screenshots-'));
  let server: ChildProcess | undefined;
  const stop = () => {
    if (server?.pid && server.exitCode === null) {
      try {
        process.kill(-server.pid, 'SIGTERM');
      } catch {
        // Already gone.
      }
    }
    rmSync(stateDir, { recursive: true, force: true });
  };

  try {
    writeFileSync(join(stateDir, 'wrangler.json'), JSON.stringify(throwawayConfig(repoRoot), null, 2));
    await run('pnpm', ['exec', 'wrangler', 'd1', 'migrations', 'apply', 'DB', '--local',
      '--config', join(stateDir, 'wrangler.json'), '--persist-to', join(stateDir, 'state')], repoRoot);

    const port = await freePort();
    server = spawn('pnpm', ['exec', 'vite', '--port', String(port), '--strictPort'], {
      cwd: repoRoot,
      env: { ...process.env, ...PINNED_BUILD_INFO, WAREHOUSE_LOCAL_STATE_DIR: stateDir },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    let output = '';
    server.stdout?.on('data', (chunk) => (output += chunk));
    server.stderr?.on('data', (chunk) => (output += chunk));

    const url = `http://localhost:${port}`;
    await waitForHttp(url, server, () => output);
    const d1 = (command: string) =>
      run('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'DB', '--local', '--json', '--command', command,
        '--config', join(stateDir, 'wrangler.json'), '--persist-to', join(stateDir, 'state')], repoRoot);
    let tables: string[] = [];
    return {
      url,
      pinTimestamps: () => pinTimestamps(d1),
      snapshotData: async () => {
        tables = await snapshotData(d1);
      },
      restoreData: () => restoreData(d1, tables),
      stop,
    };
  } catch (error) {
    stop();
    throw error;
  }
}

function throwawayConfig(repoRoot: string) {
  // wrangler.jsonc currently holds plain JSON; strip whole-line comments in case.
  const source = readFileSync(join(repoRoot, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const { env: _env, $schema: _schema, ...config } = JSON.parse(source);
  return {
    ...config,
    // Sign forms only for this disposable database, without loading developer secrets.
    vars: { JWT_SECRET: crypto.randomUUID() },
    assets: { ...config.assets, directory: join(repoRoot, 'dist/client') },
    d1_databases: config.d1_databases.map((db: Record<string, unknown>) => ({
      ...db,
      database_id: 'docs-screenshots',
      migrations_dir: join(repoRoot, String(db.migrations_dir ?? 'migrations')),
    })),
  };
}

/** Rewrites every `*_at` column to PINNED_TIME, in the format the column already uses. */
async function pinTimestamps(d1: (command: string) => Promise<string>) {
  const listed = JSON.parse(
    await d1(
      "SELECT m.name AS tbl, p.name AS col FROM sqlite_master m JOIN pragma_table_info(m.name) p " +
        "WHERE m.type = 'table' AND m.name NOT LIKE 'd1_%' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE '_cf_%' " +
        "AND p.name LIKE '%\\_at' ESCAPE '\\'",
    ),
  ) as { results: { tbl: string; col: string }[] }[];
  const iso = PINNED_TIME;
  const isoMs = PINNED_TIME.replace('Z', '.000Z');
  const sqlTime = PINNED_TIME.replace('T', ' ').replace('Z', '');
  const updates = listed[0].results
    .filter(({ col }) => !UNPINNED_COLUMNS.has(col))
    .map(({ tbl, col }) => {
      const c = `"${col}"`;
      return `UPDATE "${tbl}" SET ${c} = CASE WHEN ${c} LIKE '%T%.%Z' THEN '${isoMs}' WHEN ${c} LIKE '%T%' THEN '${iso}' ELSE '${sqlTime}' END WHERE ${c} IS NOT NULL;`;
    });
  if (updates.length > 0) await d1(updates.join(' '));
}

// Copies of the app's tables, kept in the same throwaway database.
const SNAPSHOT_PREFIX = '_docs_snapshot_';

/** Copies every app table (and the AUTOINCREMENT counters) to a snapshot table; returns the app tables. */
async function snapshotData(d1: (command: string) => Promise<string>): Promise<string[]> {
  const listed = JSON.parse(
    await d1(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'd1_%' AND name NOT LIKE 'sqlite_%' " +
        `AND name NOT LIKE '_cf_%' AND name NOT LIKE '${SNAPSHOT_PREFIX}%'`,
    ),
  ) as { results: { name: string }[] }[];
  const tables = listed[0].results.map(({ name }) => name);
  const copies = tables.map((table) => `DROP TABLE IF EXISTS "${SNAPSHOT_PREFIX}${table}"; CREATE TABLE "${SNAPSHOT_PREFIX}${table}" AS SELECT * FROM "${table}";`);
  await d1([...copies, `DROP TABLE IF EXISTS "${SNAPSHOT_PREFIX}sequence"; CREATE TABLE "${SNAPSHOT_PREFIX}sequence" AS SELECT * FROM sqlite_sequence;`].join(' '));
  return tables;
}

/** Replaces every app table's rows with its snapshot, in one batch with foreign keys checked at the end. */
async function restoreData(d1: (command: string) => Promise<string>, tables: string[]) {
  if (tables.length === 0) throw new Error('restoreData needs snapshotData first');
  await d1([
    'PRAGMA defer_foreign_keys = on;',
    ...tables.map((table) => `DELETE FROM "${table}";`),
    ...tables.map((table) => `INSERT INTO "${table}" SELECT * FROM "${SNAPSHOT_PREFIX}${table}";`),
    `DELETE FROM sqlite_sequence; INSERT INTO sqlite_sequence SELECT * FROM "${SNAPSHOT_PREFIX}sequence";`,
  ].join(' '));
}

function run(command: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let output = '';
    child.stdout.on('data', (chunk) => ((stdout += chunk), (output += chunk)));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve(stdout) : reject(new Error(`${command} ${args.join(' ')} failed:\n${output.trim()}`)),
    );
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on('error', reject);
    probe.listen(0, () => {
      const address = probe.address();
      probe.close(() => (typeof address === 'object' && address ? resolve(address.port) : reject(new Error('No free port'))));
    });
  });
}

async function waitForHttp(url: string, server: ChildProcess, output: () => string): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`The app exited during startup:\n${output().trim()}`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The app did not answer at ${url} within ${START_TIMEOUT_MS / 1000}s:\n${output().trim()}`);
}
