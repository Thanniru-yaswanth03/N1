'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../../hooks/use-toast';
import {
  DEFAULT_SAMPLE_SQL_SCHEMA,
  exportSqlResultAsCsv,
  SqliteStudioWorkerClient,
  sqlResultSetToObjects,
} from '../../lib/developer-studio/sqlite-client';
import { DEV_STUDIO_LIMITS, type SqliteExecutionResponse, type SqliteObjectSchema } from '../../lib/developer-studio/types';

const CodeEditorSurface = dynamic(
  () => import('./CodeEditorSurface').then(m => m.CodeEditorSurface),
  {
    ssr: false,
    loading: () => <div className="h-52 rounded-xl border border-n1-border bg-n1-surface animate-pulse" />,
  }
);

export function SqliteStudioPanel({
  incomingSqliteBytes,
  incomingSqliteName,
}: {
  incomingSqliteBytes?: Uint8Array | null;
  incomingSqliteName?: string | null;
}) {
  const { toast } = useToast();
  const clientRef = useRef<SqliteStudioWorkerClient | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sql, setSql] = useState(DEFAULT_SAMPLE_SQL_SCHEMA);
  const [schema, setSchema] = useState<SqliteObjectSchema[]>([]);
  const [execution, setExecution] = useState<SqliteExecutionResponse | null>(null);
  const [dbName, setDbName] = useState<string>('sandbox-memory.sqlite');
  const [running, setRunning] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const getClient = () => {
    if (!clientRef.current) {
      clientRef.current = new SqliteStudioWorkerClient();
    }
    return clientRef.current;
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const client = getClient();
        await client.openDatabase(incomingSqliteBytes ?? undefined);
        if (incomingSqliteName) setDbName(incomingSqliteName);
        if (!incomingSqliteBytes) {
          const res = await client.executeSql(DEFAULT_SAMPLE_SQL_SCHEMA);
          if (active) setExecution(res);
        }
        const nextSchema = await client.inspectSchema();
        if (active) setSchema(nextSchema);
      } catch (err) {
        if (active) setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [incomingSqliteBytes, incomingSqliteName]);

  useEffect(() => {
    return () => {
      clientRef.current?.terminateWorker();
      clientRef.current = null;
    };
  }, []);

  const handleRunSql = async () => {
    setErrorMsg(null);
    setRunning(true);
    try {
      const client = getClient();
      const res = await client.executeSql(sql);
      setExecution(res);
      const nextSchema = await client.inspectSchema();
      setSchema(nextSchema);
    } catch (err) {
      // Clear stale results from prior runs so failed queries never display old rows
      setExecution(null);
      setErrorMsg(err instanceof Error ? err.message : String(err));
      try {
        const nextSchema = await getClient().inspectSchema();
        setSchema(nextSchema);
      } catch {
        // Ignore schema refresh error if worker was terminated
      }
    } finally {
      setRunning(false);
    }
  };

  const handleStopWorker = () => {
    clientRef.current?.terminateWorker();
    setRunning(false);
    setErrorMsg('SQLite worker terminated. Next Run reinitializes a clean in-memory SQLite instance.');
  };

  const handleImportSqlite = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setRunning(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const client = getClient();
      await client.openDatabase(bytes);
      setDbName(file.name);
      const nextSchema = await client.inspectSchema();
      setSchema(nextSchema);
      setExecution(null);
      if (nextSchema[0]?.name) {
        setSql(`SELECT * FROM "${nextSchema[0].name.replace(/"/g, '""')}" LIMIT 100;`);
      }
      toast({ variant: 'success', title: `Opened ${file.name} locally` });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  const handleResetEmptyDb = async () => {
    setConfirmReset(false);
    setErrorMsg(null);
    setRunning(true);
    try {
      const client = getClient();
      await client.openDatabase();
      setDbName('fresh-empty.sqlite');
      setSchema([]);
      setExecution(null);
      toast({ variant: 'info', title: 'Temporary database cleared' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  const handleExportBinary = async () => {
    try {
      const bytes = await getClient().exportDatabaseBytes();
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy], { type: 'application/x-sqlite3' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = dbName.endsWith('.sqlite') || dbName.endsWith('.db') ? dbName : `${dbName}.sqlite`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Export failed',
        description: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleDownloadResult = (kind: 'csv' | 'json') => {
    const first = execution?.results[0];
    if (!first) return;
    const text =
      kind === 'csv'
        ? exportSqlResultAsCsv(first)
        : JSON.stringify(sqlResultSetToObjects(first), null, 2);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sqlite-query-result.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl border border-n1-border bg-n1-surface flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">SQLite 3 WASM (Isolated Worker)</Badge>
          <span className="text-xs font-mono text-n1-text-primary">{dbName}</span>
          <span className="text-[11px] text-n1-text-muted">
            Self-hosted WASM · load_extension() blocked · {DEV_STUDIO_LIMITS.maxSqliteResultRows}-row result cap
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".sqlite,.sqlite3,.db"
            onChange={handleImportSqlite}
            className="hidden"
          />
          <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
            Open .sqlite / .db
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void handleExportBinary()}>
            Export .sqlite
          </Button>
          {confirmReset ? (
            <div className="flex items-center gap-1.5">
              <Button variant="primary" size="sm" onClick={() => void handleResetEmptyDb()}>
                Confirm Clear
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
              Clear DB
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Schema sidebar */}
        <div className="lg:col-span-4 rounded-xl border border-n1-border bg-n1-surface overflow-hidden flex flex-col max-h-96">
          <div className="px-3 py-2 bg-n1-surface-recessed border-b border-n1-border-subtle flex items-center justify-between text-xs">
            <span className="font-semibold text-n1-text-secondary uppercase tracking-wider">
              Schema ({schema.length})
            </span>
          </div>
          <div className="p-3 overflow-auto space-y-2.5 text-xs">
            {schema.length === 0 ? (
              <p className="text-n1-text-muted">No user tables or views yet.</p>
            ) : (
              schema.map(obj => (
                <div
                  key={`${obj.type}-${obj.name}`}
                  className="p-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface-recessed space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSql(`SELECT * FROM "${obj.name.replace(/"/g, '""')}" LIMIT 100;`)
                      }
                      className="font-mono font-semibold text-n1-accent-text hover:underline truncate cursor-pointer"
                    >
                      {obj.name}
                    </button>
                    <Badge variant="muted">
                      {obj.type}
                      {obj.rowCount !== undefined ? ` · ${obj.rowCount}r` : ''}
                    </Badge>
                  </div>
                  {obj.columns.length > 0 && (
                    <ul className="space-y-0.5 font-mono text-[11px] text-n1-text-muted">
                      {obj.columns.map(col => (
                        <li key={col.name} className="flex items-center justify-between gap-2">
                          <span className="truncate">
                            {col.pk ? 'PK ' : ''}
                            {col.name}
                          </span>
                          <span className="shrink-0">{col.type || 'ANY'}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* SQL editor + Results */}
        <div className="lg:col-span-8 space-y-3">
          <CodeEditorSurface
            label="SQLite Query Editor"
            value={sql}
            onChange={setSql}
            language="sql"
            minHeightClass="h-44"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" disabled={running} onClick={() => void handleRunSql()}>
                {running ? 'Executing...' : 'Run Query'}
              </Button>
              {running && (
                <Button variant="secondary" size="sm" onClick={handleStopWorker}>
                  Stop / Terminate Worker
                </Button>
              )}
              {execution && (
                <span className="text-xs font-mono text-n1-text-muted">
                  {execution.elapsedMs} ms ·{' '}
                  {execution.hasRollback && execution.rowsModified > 0
                    ? `${execution.rowsModified} row change(s) executed (ROLLBACK ran — rolled-back writes were not committed)`
                    : execution.rowsModified > 0
                    ? `${execution.rowsModified} row(s) modified`
                    : '0 rows modified'}
                </span>
              )}
            </div>
            {execution && execution.results.length > 0 && (
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => handleDownloadResult('csv')}>
                  Export CSV
                </Button>
                <Button variant="secondary" size="sm" onClick={() => handleDownloadResult('json')}>
                  Export JSON
                </Button>
              </div>
            )}
          </div>

          {errorMsg && (
            <div role="alert" className="p-3 rounded-xl border border-n1-error-border bg-n1-error-soft text-xs font-mono text-n1-error-text">
              {errorMsg}
            </div>
          )}

          {execution && execution.results.length > 0 && (
            <div className="space-y-3">
              {execution.results.map((rs, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-n1-border bg-n1-surface overflow-hidden"
                >
                  <div className="px-3 py-2 bg-n1-surface-recessed border-b border-n1-border-subtle flex items-center justify-between text-xs">
                    <span className="font-semibold text-n1-text-secondary">
                      Result Set #{idx + 1}
                    </span>
                    <span className="font-mono text-n1-text-muted">
                      {rs.values.length} row(s){rs.truncated ? ` (truncated from ${rs.totalReturned})` : ''}
                    </span>
                  </div>
                  <div className="overflow-auto max-h-64">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="bg-n1-surface-recessed border-b border-n1-border-subtle">
                        <tr>
                          {rs.columns.map(col => (
                            <th key={col} className="px-3 py-2 text-n1-text-secondary font-semibold whitespace-nowrap">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-n1-border-subtle">
                        {rs.values.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-n1-surface-hover">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-3 py-1.5 text-n1-text-primary whitespace-nowrap max-w-[260px] truncate">
                                {cell === null ? <span className="italic text-n1-text-muted">NULL</span> : String(cell)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="text-[11px] text-n1-text-muted">
        Runs SQLite 3 WASM inside a local Web Worker. Dialect follows SQLite (not PostgreSQL/MySQL proprietary syntax); database changes live in local memory until exported.
      </p>
    </div>
  );
}
