import sqlite3 from 'sqlite3';
import { open, type Database } from 'sqlite';
import { formatRule, type Drift } from './drift.js';

export interface AuditLogRow {
  id: number;
  run_id: string;
  timestamp: string;
  resource: string;
  drift_type: string;
  rule_id: string;
  expected: string;
  actual: string;
  action: string;
}

export async function openHistory(filename = './drift_history.db'): Promise<Database> {
  const db = await open({ filename, driver: sqlite3.Database });

  await db.exec(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      resource TEXT NOT NULL,
      drift_type TEXT NOT NULL,
      rule_id TEXT NOT NULL,
      expected TEXT NOT NULL,
      actual TEXT NOT NULL,
      action TEXT NOT NULL
    )
  `);

  return db;
}

export async function recordAudit(db: Database, runId: string, drifts: Drift[], fixed: boolean): Promise<void> {
  const action = fixed ? 'REMEDIATED' : 'REPORTED';

  for (const drift of drifts) {
    await db.run(
      `INSERT INTO audit_logs (run_id, resource, drift_type, rule_id, expected, actual, action)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [runId, drift.resource, drift.type, drift.ruleId, formatRule(drift.expected), formatRule(drift.actual), action],
    );
  }
}

export async function readHistory(db: Database, limit?: number): Promise<AuditLogRow[]> {
  const sql = 'SELECT * FROM audit_logs ORDER BY id DESC';
  return limit ? db.all<AuditLogRow[]>(`${sql} LIMIT ?`, [limit]) : db.all<AuditLogRow[]>(sql);
}

export async function clearHistory(db: Database): Promise<void> {
  await db.run('DELETE FROM audit_logs');
}

function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: AuditLogRow[]): string {
  const columns: Array<keyof AuditLogRow> = [
    'id', 'run_id', 'timestamp', 'resource', 'drift_type', 'rule_id', 'expected', 'actual', 'action',
  ];
  const lines = rows.map((row) => columns.map((column) => csvCell(row[column])).join(','));
  return [columns.join(','), ...lines].join('\n') + '\n';
}
