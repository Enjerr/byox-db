import { parseSql, type SqlStatement, type SqlValue, type WhereClause } from './sql-parser.ts';
import { createWalRecord, type WalRecord, type WalStorage } from './wal.ts';

export type RowData = Record<string, SqlValue>;

interface TableState {
  columns: string[];
  primaryKey: string;
  rows: RowData[];
  pkIndex: Array<{ key: SqlValue; rowPos: number }>;
}

export interface QueryResult {
  kind: SqlStatement['kind'];
  rows: RowData[];
  affected: number;
}

function compareValues(a: SqlValue, b: SqlValue): number {
  if (a === b) {
    return 0;
  }
  if (a === null) {
    return -1;
  }
  if (b === null) {
    return 1;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  return String(a).localeCompare(String(b));
}

function rebuildPrimaryIndex(table: TableState): void {
  const entries = table.rows.map((row, idx) => ({
    key: row[table.primaryKey] ?? null,
    rowPos: idx
  }));
  entries.sort((x, y) => compareValues(x.key, y.key));
  table.pkIndex = entries;
}

function binarySearchPrimaryKey(index: Array<{ key: SqlValue; rowPos: number }>, target: SqlValue): number {
  let lo = 0;
  let hi = index.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cmp = compareValues(index[mid].key, target);
    if (cmp === 0) {
      return index[mid].rowPos;
    }
    if (cmp < 0) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return -1;
}

function matchesWhere(row: RowData, where: WhereClause | null): boolean {
  if (!where) {
    return true;
  }
  const actual = row[where.column] ?? null;
  if (where.op === '=') {
    return actual === where.value;
  }
  if (where.op === '!=') {
    return actual !== where.value;
  }
  const cmp = compareValues(actual, where.value);
  if (where.op === '>') {
    return cmp > 0;
  }
  if (where.op === '<') {
    return cmp < 0;
  }
  if (where.op === '>=') {
    return cmp >= 0;
  }
  return cmp <= 0;
}

export class DatabaseEngine {
  private readonly wal: WalStorage;
  private tables = new Map<string, TableState>();
  private snapshot: Map<string, TableState> | null = null;
  private pendingWalSql: string[] = [];
  private seq = 0;

  constructor(wal: WalStorage) {
    this.wal = wal;
    this.recoverFromWal();
  }

  private cloneTables(): Map<string, TableState> {
    const copy = new Map<string, TableState>();
    for (const [name, tbl] of this.tables.entries()) {
      copy.set(name, {
        columns: [...tbl.columns],
        primaryKey: tbl.primaryKey,
        rows: tbl.rows.map((r) => ({ ...r })),
        pkIndex: tbl.pkIndex.map((e) => ({ ...e }))
      });
    }
    return copy;
  }

  private recoverFromWal(): void {
    const records = this.wal.readAll();
    for (const rec of records) {
      this.seq = Math.max(this.seq, rec.seq);
      const stmt = parseSql(rec.payload.sql);
      this.applyStatement(stmt, false);
    }
  }

  private persistMutation(sql: string): void {
    if (this.snapshot) {
      this.pendingWalSql.push(sql);
      return;
    }
    this.seq += 1;
    this.wal.append(createWalRecord(this.seq, sql));
  }

  private requireTable(name: string): TableState {
    const tbl = this.tables.get(name);
    if (!tbl) {
      throw new Error(`Table does not exist: ${name}`);
    }
    return tbl;
  }

  private applyStatement(stmt: SqlStatement, recordWal: boolean, rawSql = ''): QueryResult {
    if (stmt.kind === 'begin') {
      if (this.snapshot) {
        throw new Error('Nested transactions are not supported.');
      }
      this.snapshot = this.cloneTables();
      this.pendingWalSql = [];
      return { kind: 'begin', rows: [], affected: 0 };
    }

    if (stmt.kind === 'commit') {
      if (!this.snapshot) {
        throw new Error('No active transaction to COMMIT.');
      }
      for (const sql of this.pendingWalSql) {
        this.seq += 1;
        this.wal.append(createWalRecord(this.seq, sql));
      }
      this.snapshot = null;
      this.pendingWalSql = [];
      return { kind: 'commit', rows: [], affected: 0 };
    }

    if (stmt.kind === 'rollback') {
      if (!this.snapshot) {
        throw new Error('No active transaction to ROLLBACK.');
      }
      this.tables = this.snapshot;
      this.snapshot = null;
      this.pendingWalSql = [];
      return { kind: 'rollback', rows: [], affected: 0 };
    }

    if (stmt.kind === 'createTable') {
      if (this.tables.has(stmt.table)) {
        throw new Error(`Table already exists: ${stmt.table}`);
      }
      this.tables.set(stmt.table, {
        columns: stmt.columns,
        primaryKey: stmt.primaryKey,
        rows: [],
        pkIndex: []
      });
      if (recordWal) {
        this.persistMutation(rawSql);
      }
      return { kind: 'createTable', rows: [], affected: 0 };
    }

    if (stmt.kind === 'insert') {
      const tbl = this.requireTable(stmt.table);
      const row: RowData = {};
      for (const col of tbl.columns) {
        row[col] = null;
      }
      for (let i = 0; i < stmt.columns.length; i += 1) {
        row[stmt.columns[i]] = stmt.values[i] ?? null;
      }
      const pkVal = row[tbl.primaryKey] ?? null;
      if (pkVal !== null && binarySearchPrimaryKey(tbl.pkIndex, pkVal) !== -1) {
        throw new Error(`Duplicate primary key ${String(pkVal)} in ${stmt.table}`);
      }
      tbl.rows.push(row);
      rebuildPrimaryIndex(tbl);
      if (recordWal) {
        this.persistMutation(rawSql);
      }
      return { kind: 'insert', rows: [{ ...row }], affected: 1 };
    }

    if (stmt.kind === 'select') {
      const tbl = this.requireTable(stmt.table);
      let matched: RowData[];
      if (stmt.where && stmt.where.op === '=' && stmt.where.column === tbl.primaryKey) {
        const pos = binarySearchPrimaryKey(tbl.pkIndex, stmt.where.value);
        matched = pos >= 0 ? [tbl.rows[pos]] : [];
      } else {
        matched = tbl.rows.filter((r) => matchesWhere(r, stmt.where));
      }

      const sorted = [...matched];
      if (stmt.orderBy) {
        const { column, direction } = stmt.orderBy;
        sorted.sort((a, b) => {
          const cmp = compareValues(a[column] ?? null, b[column] ?? null);
          return direction === 'DESC' ? -cmp : cmp;
        });
      }

      const limited = stmt.limit !== null ? sorted.slice(0, stmt.limit) : sorted;
      const projected = limited.map((row) => {
        if (stmt.columns.length === 1 && stmt.columns[0] === '*') {
          return { ...row };
        }
        const out: RowData = {};
        for (const col of stmt.columns) {
          out[col] = row[col] ?? null;
        }
        return out;
      });
      return { kind: 'select', rows: projected, affected: projected.length };
    }

    if (stmt.kind === 'update') {
      const tbl = this.requireTable(stmt.table);
      let count = 0;
      for (const row of tbl.rows) {
        if (matchesWhere(row, stmt.where)) {
          for (const [k, v] of Object.entries(stmt.assignments)) {
            row[k] = v;
          }
          count += 1;
        }
      }
      rebuildPrimaryIndex(tbl);
      if (recordWal && count > 0) {
        this.persistMutation(rawSql);
      }
      return { kind: 'update', rows: [], affected: count };
    }

    const tbl = this.requireTable(stmt.table);
    const before = tbl.rows.length;
    tbl.rows = tbl.rows.filter((r) => !matchesWhere(r, stmt.where));
    const removed = before - tbl.rows.length;
    rebuildPrimaryIndex(tbl);
    if (recordWal && removed > 0) {
      this.persistMutation(rawSql);
    }
    return { kind: 'delete', rows: [], affected: removed };
  }

  execute(sql: string): QueryResult {
    const stmt = parseSql(sql);
    return this.applyStatement(stmt, true, sql);
  }

  listTables(): Array<{ name: string; columns: string[]; primaryKey: string; rowCount: number }> {
    return Array.from(this.tables.entries()).map(([name, t]) => ({
      name,
      columns: [...t.columns],
      primaryKey: t.primaryKey,
      rowCount: t.rows.length
    }));
  }

  readWalEntries(): WalRecord[] {
    return this.wal.readAll();
  }
}
