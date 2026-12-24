export type DeveloperStudioSection =
  | 'data'
  | 'playground'
  | 'api'
  | 'sqlite'
  | 'utilities'
  | 'visualize';

export const DEV_STUDIO_LIMITS = {
  maxDataInputChars: 12_000_000, // 12M chars bounded input
  maxDiffInputChars: 2_500_000,
  maxCsvPreviewRows: 500,
  maxTreeNodesRendered: 2_500,
  maxSqliteFileBytes: 50 * 1024 * 1024, // 50 MB
  maxSqliteResultRows: 2_500,
  sqliteQueryTimeoutMs: 8_000,
  playgroundTimeoutMs: 4_000,
  maxApiResponseBytes: 2 * 1024 * 1024,
  defaultApiTimeoutMs: 15_000,
  maxLogLines: 50_000,
} as const;

export type StructuredDataFormat = 'json' | 'yaml' | 'toml' | 'xml' | 'csv';

export interface DataValidationError {
  message: string;
  line?: number;
  column?: number;
  offset?: number;
  securityBlocked?: boolean;
}

export interface JsonPathNodeSummary {
  path: string;
  key: string;
  type: 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';
  preview: string;
  depth: number;
  childCount?: number;
}

export interface JsonStructuralDiffEntry {
  path: string;
  kind: 'added' | 'removed' | 'changed' | 'type-changed';
  leftValue?: unknown;
  rightValue?: unknown;
}

export interface CsvParseResult {
  delimiter: ',' | ';' | '\t' | '|';
  headers: string[];
  rows: string[][];
  totalRows: number;
  truncatedPreview: boolean;
}

export interface PlaygroundConsoleEntry {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error';
  message: string;
  timestamp: number;
}

export interface ApiKeyValuePair {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS';

export type ApiBodyMode = 'none' | 'json' | 'text' | 'form-urlencoded';

export type ApiAuthMode = 'none' | 'bearer' | 'basic';

export interface ApiRequestDraft {
  method: HttpMethod;
  url: string;
  queryParams: ApiKeyValuePair[];
  headers: ApiKeyValuePair[];
  bodyMode: ApiBodyMode;
  bodyText: string;
  authMode: ApiAuthMode;
  /** Session-only ephemeral secret: NEVER persisted to localStorage or N1 Clipboard. */
  bearerToken: string;
  /** Session-only ephemeral credential: NEVER persisted to localStorage or N1 Clipboard. */
  basicUsername: string;
  /** Session-only ephemeral credential: NEVER persisted to localStorage or N1 Clipboard. */
  basicPassword: string;
  timeoutMs: number;
}

export interface ApiResponseRecord {
  ok: boolean;
  status: number;
  statusText: string;
  durationMs: number;
  responseUrl: string;
  headers: Array<{ name: string; value: string }>;
  rawBody: string;
  formattedJsonBody: string | null;
  byteLength: number;
  truncated: boolean;
  error?: string;
  likelyCorsIssue?: boolean;
}

export interface SqliteColumnSchema {
  cid: number;
  name: string;
  type: string;
  notnull: boolean;
  defaultValue: string | null;
  pk: boolean;
}

export interface SqliteObjectSchema {
  name: string;
  type: 'table' | 'view' | 'index';
  sql: string;
  columns: SqliteColumnSchema[];
  rowCount?: number;
}

export interface SqliteQueryResultSet {
  columns: string[];
  values: unknown[][];
  totalReturned: number;
  truncated: boolean;
}

export interface SqliteExecutionResponse {
  results: SqliteQueryResultSet[];
  rowsModified: number;
  hasRollback?: boolean;
  elapsedMs: number;
}

export interface JwtInspectionResult {
  validFormat: boolean;
  header: Record<string, unknown> | null;
  payload: Record<string, unknown> | null;
  signatureSegmentPresent: boolean;
  signatureVerified: false;
  securityNotice: string;
  algorithm: string;
  issuedAtIso: string | null;
  expiresAtIso: string | null;
  isExpired: boolean | null;
  error?: string;
}

export interface EnvDiffRow {
  key: string;
  status: 'same' | 'added' | 'removed' | 'changed';
  leftValue: string | null;
  rightValue: string | null;
  maskedLeft: string | null;
  maskedRight: string | null;
  isSensitive: boolean;
}

export interface ParsedLogRecord {
  lineNumber: number;
  level: 'error' | 'warn' | 'info' | 'debug' | 'unknown';
  timestamp: string | null;
  message: string;
  raw: string;
  jsonFields?: Record<string, unknown>;
}
