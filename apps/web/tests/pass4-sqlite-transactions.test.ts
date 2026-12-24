import { describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SAMPLE_SQL_SCHEMA, detectRollbackInSql } from '../src/lib/developer-studio/sqlite-client';

describe('Pass 4: SQLite WASM transaction & rollback verification', () => {
  it('handles INSERT/UPDATE/DELETE ROLLBACK, COMMIT, savepoints, multi-statement, and failures honestly', async () => {
    const wasmPath = path.resolve(__dirname, '../public/workers/sql-wasm.wasm');
    const buf = fs.readFileSync(wasmPath);
    const wasmBinary = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const SQL = await initSqlJs({ wasmBinary });
    const db = new SQL.Database();

    const runWithStats = (sql: string) => {
      const before = Number(db.exec('SELECT total_changes();')[0]?.values[0]?.[0] ?? 0);
      const results = db.exec(sql);
      const after = Number(db.exec('SELECT total_changes();')[0]?.values[0]?.[0] ?? before);
      return {
        results,
        rowsModified: Math.max(0, after - before),
        hasRollback: detectRollbackInSql(sql),
      };
    };

    const countRows = () => Number(db.exec('SELECT COUNT(*) FROM tools_catalog;')[0]?.values[0]?.[0] ?? 0);

    try {
      const seed = runWithStats(DEFAULT_SAMPLE_SQL_SCHEMA);
      expect(seed.rowsModified).toBe(5);
      expect(countRows()).toBe(5);

      // BEGIN -> INSERT -> ROLLBACK
      const rIns = runWithStats(
        "BEGIN; INSERT INTO tools_catalog (slug, category, offline_ready, avg_latency_ms) VALUES ('tmp1','dev',1,1.0); ROLLBACK;"
      );
      expect(rIns.hasRollback).toBe(true);
      expect(countRows()).toBe(5); // rolled back!

      // SELECT after rollback
      const rSel = runWithStats('SELECT COUNT(*) FROM tools_catalog;');
      expect(rSel.rowsModified).toBe(0);
      expect(rSel.hasRollback).toBe(false);
      expect(rSel.results[0]?.values[0]?.[0]).toBe(5);

      // BEGIN -> UPDATE -> ROLLBACK
      const rUpd = runWithStats("BEGIN; UPDATE tools_catalog SET avg_latency_ms = 999.0 WHERE slug = 'json-formatter'; ROLLBACK;");
      expect(rUpd.hasRollback).toBe(true);
      expect(db.exec("SELECT avg_latency_ms FROM tools_catalog WHERE slug = 'json-formatter';")[0]?.values[0]?.[0]).toBe(1.4);

      // BEGIN -> DELETE -> ROLLBACK
      const rDel = runWithStats("BEGIN; DELETE FROM tools_catalog WHERE slug = 'json-formatter'; ROLLBACK;");
      expect(rDel.hasRollback).toBe(true);
      expect(countRows()).toBe(5);

      // BEGIN -> INSERT -> COMMIT
      const rCom = runWithStats(
        "BEGIN; INSERT INTO tools_catalog (slug, category, offline_ready, avg_latency_ms) VALUES ('committed-tool','dev',1,3.3); COMMIT;"
      );
      expect(rCom.hasRollback).toBe(false);
      expect(rCom.rowsModified).toBe(1);
      expect(countRows()).toBe(6);

      // Savepoint + ROLLBACK TO SAVEPOINT
      const rSp = runWithStats(
        "BEGIN; INSERT INTO tools_catalog (slug, category, offline_ready, avg_latency_ms) VALUES ('kept','dev',1,4.0); SAVEPOINT sp1; INSERT INTO tools_catalog (slug, category, offline_ready, avg_latency_ms) VALUES ('undone','dev',1,5.0); ROLLBACK TO sp1; RELEASE sp1; COMMIT;"
      );
      expect(rSp.hasRollback).toBe(true);
      expect(countRows()).toBe(7); // 'kept' committed, 'undone' rolled back!
      expect(db.exec("SELECT slug FROM tools_catalog WHERE slug = 'undone';")).toHaveLength(0);
      expect(db.exec("SELECT slug FROM tools_catalog WHERE slug = 'kept';")[0]?.values).toHaveLength(1);

      // Failed transaction does not corrupt state
      expect(() => runWithStats("BEGIN; INSERT INTO tools_catalog (slug, category, offline_ready, avg_latency_ms) VALUES ('json-formatter','dev',1,1.0);")).toThrow();
      db.exec('ROLLBACK;');
      expect(countRows()).toBe(7);
    } finally {
      db.close();
    }
  });
});
