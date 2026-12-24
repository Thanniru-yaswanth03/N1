import { jsonToCsv } from './data-engine';
import { tokenizeSql } from '../sql-formatter';
import {
  DEV_STUDIO_LIMITS,
  type SqliteColumnSchema,
  type SqliteExecutionResponse,
  type SqliteObjectSchema,
  type SqliteQueryResultSet,
} from './types';

const SQLITE_HEADER_BYTES = [
  0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66,
  0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00,
];

export const SQLITE_WORKER_SCRIPT_URL = '/workers/worker.sql-wasm.js';

export function hasValidSqliteHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < SQLITE_HEADER_BYTES.length) return false;
  for (let i = 0; i < SQLITE_HEADER_BYTES.length; i++) {
    if (bytes[i] !== SQLITE_HEADER_BYTES[i]) return false;
  }
  return true;
}

export function detectRollbackInSql(sql: string): boolean {
  const lexed = tokenizeSql(sql);
  if (!lexed.ok) return false;
  return lexed.tokens.some(t => t.type === 'word' && t.value.toUpperCase() === 'ROLLBACK');
}

export function validateSqlSafety(sql: string): void {
  if (!sql.trim()) {
    throw new Error('SQL editor is empty.');
  }
  if (/\bload_extension\s*\(/i.test(sql)) {
    throw new Error('load_extension() is disabled for browser security.');
  }
  if (/\battach\s+database\b/i.test(sql) && /file:/i.test(sql)) {
    throw new Error('Host filesystem ATTACH paths are unavailable inside the isolated WASM sandbox.');
  }
}

export const DEFAULT_SAMPLE_SQL_SCHEMA = `-- Sample N1 SQLite Sandbox Database (100% browser-local WASM)
CREATE TABLE IF NOT EXISTS tools_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  offline_ready INTEGER NOT NULL DEFAULT 1,
  avg_latency_ms REAL NOT NULL
);

INSERT OR IGNORE INTO tools_catalog (slug, category, offline_ready, avg_latency_ms) VALUES
  ('json-formatter', 'developer', 1, 1.4),
  ('regex-tester', 'developer', 1, 2.8),
  ('pdf-studio', 'document', 1, 98.0),
  ('image-studio', 'media', 1, 145.5),
  ('api-studio', 'network', 0, 220.0);

SELECT id, slug, category, offline_ready, avg_latency_ms
FROM tools_catalog
ORDER BY avg_latency_ms ASC;`;

interface RawSqlResult {
  columns: string[];
  values: unknown[][];
}

interface PendingRpc {
  resolve: (data: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Isolated Web Worker client for SQLite WASM (`sql.js`) backed by self-hosted
 * `/workers/worker.sql-wasm.js` + `/workers/sql-wasm.wasm` with zero CDN requests.
 */
export class SqliteStudioWorkerClient {
  private worker: Worker | null = null;
  private seq = 1;
  private pending = new Map<number, PendingRpc>();

  private ensureWorker(): Worker {
    if (typeof Worker === 'undefined') {
      throw new Error('Web Workers are unavailable in this runtime.');
    }
    if (!this.worker) {
      const worker = new Worker(SQLITE_WORKER_SCRIPT_URL);
      worker.onmessage = (ev: MessageEvent<Record<string, unknown>>) => {
        const msg = ev.data || {};
        const id = Number(msg.id);
        const entry = this.pending.get(id);
        if (!entry) return;
        this.pending.delete(id);
        clearTimeout(entry.timer);
        if (typeof msg.error === 'string' && msg.error.length > 0) {
          entry.reject(new Error(msg.error));
        } else {
          entry.resolve(msg);
        }
      };
      worker.onerror = ev => {
        const err = new Error(ev.message || 'SQLite worker error.');
        this.rejectAll(err);
        this.terminateWorker();
      };
      this.worker = worker;
    }
    return this.worker;
  }

  private rejectAll(err: Error): void {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(err);
    }
    this.pending.clear();
  }

  private sendRpc(
    payload: Record<string, unknown>,
    timeoutMs: number,
    transfer?: Transferable[]
  ): Promise<Record<string, unknown>> {
    const worker = this.ensureWorker();
    const id = this.seq++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.terminateWorker();
        reject(new Error(`SQLite query exceeded ${timeoutMs} ms limit; worker was terminated cleanly.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        worker.postMessage({ ...payload, id }, transfer ?? []);
      } catch (err) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  async openDatabase(bytes?: Uint8Array): Promise<void> {
    if (bytes) {
      if (bytes.byteLength > DEV_STUDIO_LIMITS.maxSqliteFileBytes) {
        throw new Error(
          `SQLite file exceeds ${Math.round(DEV_STUDIO_LIMITS.maxSqliteFileBytes / (1024 * 1024))} MB safety limit.`
        );
      }
      if (!hasValidSqliteHeader(bytes)) {
        throw new Error('File does not match a valid SQLite 3 database header ("SQLite format 3").');
      }
    }
    const copy = bytes ? bytes.slice().buffer : undefined;
    await this.sendRpc(
      { action: 'open', buffer: copy },
      DEV_STUDIO_LIMITS.sqliteQueryTimeoutMs,
      copy ? [copy] : undefined
    );
  }

  async executeSql(
    sql: string,
    timeoutMs = DEV_STUDIO_LIMITS.sqliteQueryTimeoutMs
  ): Promise<SqliteExecutionResponse> {
    validateSqlSafety(sql);
    const t0 = performance.now();
    // Use SQLite's monotonic total_changes() delta instead of db.getRowsModified()
    // because sqlite3_changes() retains the previous write count across subsequent SELECTs.
    const beforeResp = await this.sendRpc({ action: 'exec', sql: 'SELECT total_changes();' }, 3000);
    const beforeTotal = Number(
      ((beforeResp.results as RawSqlResult[] | undefined)?.[0]?.values?.[0]?.[0]) ?? 0
    );

    const resp = await this.sendRpc({ action: 'exec', sql }, timeoutMs);

    const afterResp = await this.sendRpc({ action: 'exec', sql: 'SELECT total_changes();' }, 3000);
    const afterTotal = Number(
      ((afterResp.results as RawSqlResult[] | undefined)?.[0]?.values?.[0]?.[0]) ?? beforeTotal
    );
    const rowsModified = Math.max(0, afterTotal - beforeTotal);

    const rawResults = (Array.isArray(resp.results) ? resp.results : []) as RawSqlResult[];

    const results: SqliteQueryResultSet[] = rawResults.map(rs => {
      const values = Array.isArray(rs.values) ? rs.values : [];
      const truncated = values.length > DEV_STUDIO_LIMITS.maxSqliteResultRows;
      return {
        columns: Array.isArray(rs.columns) ? rs.columns : [],
        values: truncated ? values.slice(0, DEV_STUDIO_LIMITS.maxSqliteResultRows) : values,
        totalReturned: values.length,
        truncated,
      };
    });

    return {
      results,
      rowsModified,
      hasRollback: detectRollbackInSql(sql),
      elapsedMs: Math.round((performance.now() - t0) * 10) / 10,
    };
  }

  async inspectSchema(): Promise<SqliteObjectSchema[]> {
    const resp = await this.sendRpc(
      {
        action: 'exec',
        sql: "SELECT name, type, COALESCE(sql, '') AS sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type ASC, name ASC;",
      },
      DEV_STUDIO_LIMITS.sqliteQueryTimeoutMs
    );
    const rows = ((resp.results as RawSqlResult[] | undefined)?.[0]?.values ?? []) as Array<
      [string, 'table' | 'view' | 'index', string]
    >;

    const objects: SqliteObjectSchema[] = [];
    for (const [name, type, sql] of rows) {
      let columns: SqliteColumnSchema[] = [];
      let rowCount: number | undefined;
      if (type === 'table' || type === 'view') {
        const quoted = `"${String(name).replace(/"/g, '""')}"`;
        try {
          const infoResp = await this.sendRpc(
            { action: 'exec', sql: `PRAGMA table_info(${quoted});` },
            3000
          );
          const colRows = ((infoResp.results as RawSqlResult[] | undefined)?.[0]?.values ?? []) as unknown[][];
          columns = colRows.map(c => ({
            cid: Number(c[0] ?? 0),
            name: String(c[1] ?? ''),
            type: String(c[2] ?? ''),
            notnull: Number(c[3] ?? 0) === 1,
            defaultValue: c[4] !== null && c[4] !== undefined ? String(c[4]) : null,
            pk: Number(c[5] ?? 0) > 0,
          }));
        } catch {
          columns = [];
        }
        if (type === 'table') {
          try {
            const countResp = await this.sendRpc(
              { action: 'exec', sql: `SELECT COUNT(*) FROM ${quoted};` },
              3000
            );
            const cnt = (countResp.results as RawSqlResult[] | undefined)?.[0]?.values?.[0]?.[0];
            rowCount = typeof cnt === 'number' ? cnt : Number(cnt ?? 0);
          } catch {
            rowCount = undefined;
          }
        }
      }
      objects.push({ name: String(name), type, sql: String(sql), columns, rowCount });
    }
    return objects;
  }

  async exportDatabaseBytes(): Promise<Uint8Array> {
    const resp = await this.sendRpc({ action: 'export' }, DEV_STUDIO_LIMITS.sqliteQueryTimeoutMs);
    const buff = resp.buffer;
    if (buff instanceof Uint8Array) return buff;
    if (buff instanceof ArrayBuffer) return new Uint8Array(buff);
    throw new Error('SQLite export did not return binary database bytes.');
  }

  terminateWorker(): void {
    this.rejectAll(new Error('SQLite execution cancelled and worker reset.'));
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}

export function sqlResultSetToObjects(result: SqliteQueryResultSet): Array<Record<string, unknown>> {
  return result.values.map(row => {
    const record: Record<string, unknown> = {};
    result.columns.forEach((col, i) => {
      record[col] = row[i] ?? null;
    });
    return record;
  });
}

export function exportSqlResultAsCsv(result: SqliteQueryResultSet): string {
  return jsonToCsv(sqlResultSetToObjects(result), { protectFormulaInjection: true });
}
