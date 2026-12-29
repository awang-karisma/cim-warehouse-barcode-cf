import type { PreviousResults } from '../../lib/previous-results';
import { DomainError } from '../auth-repository';

export async function readPreviousResults(db: D1Database, sessionId: number): Promise<PreviousResults | null> {
  const row = await db.prepare('SELECT data FROM stock_count_previous_results WHERE session_id = ?')
    .bind(sessionId)
    .first<{ data: string }>();
  return row ? JSON.parse(row.data) as PreviousResults : null;
}

export async function savePreviousResults(
  db: D1Database,
  sessionId: number,
  actor: string,
  token: string,
  nonce: string,
  filename: string,
  data: PreviousResults,
): Promise<void> {
  const newNonce = crypto.randomUUID();
  const results = await db.batch([
    db.prepare(`UPDATE stock_count_sessions SET mutation_nonce = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND mutation_nonce = ? AND workflow_status = 'active' AND lock_token = ? AND locked_by COLLATE NOCASE = ?`)
      .bind(newNonce, sessionId, nonce, token, actor),
    db.prepare(`INSERT INTO stock_count_previous_results (session_id, data, source_filename, actor)
      SELECT id, ?, ?, ? FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?
      ON CONFLICT(session_id) DO UPDATE SET data = excluded.data, source_filename = excluded.source_filename,
        actor = excluded.actor, created_at = CURRENT_TIMESTAMP`)
      .bind(JSON.stringify(data), filename, actor, sessionId, newNonce),
    db.prepare(`INSERT OR IGNORE INTO stock_count_contributors (session_id, actor)
      SELECT id, ? FROM stock_count_sessions WHERE id = ? AND mutation_nonce = ?`)
      .bind(actor, sessionId, newNonce),
  ]);
  if ((results[0].meta?.changes ?? 0) === 0) {
    throw new DomainError(409, 'Session changed; review the refreshed evidence before confirming');
  }
}
