export type SqlValue = string | number | boolean | null;

export interface WhereClause {
  column: string;
  op: '=' | '!=' | '>' | '<' | '>=' | '<=';
  value: SqlValue;
}

export type SqlStatement =
  | { kind: 'createTable'; table: string; columns: string[]; primaryKey: string }
  | { kind: 'insert'; table: string; columns: string[]; values: SqlValue[] }
  | {
      kind: 'select';
      table: string;
      columns: string[];
      where: WhereClause | null;
      orderBy: { column: string; direction: 'ASC' | 'DESC' } | null;
      limit: number | null;
    }
  | { kind: 'update'; table: string; assignments: Record<string, SqlValue>; where: WhereClause | null }
  | { kind: 'delete'; table: string; where: WhereClause | null }
  | { kind: 'begin' }
  | { kind: 'commit' }
  | { kind: 'rollback' };

interface SqlToken {
  type: 'word' | 'string' | 'number' | 'symbol';
  value: string;
}

function tokenizeSql(sql: string): SqlToken[] {
  const tokens: SqlToken[] = [];
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ';') {
      i += 1;
      continue;
    }
    if (ch === "'") {
      i += 1;
      let val = '';
      while (i < sql.length && sql[i] !== "'") {
        val += sql[i];
        i += 1;
      }
      if (i >= sql.length) {
        throw new Error('Unterminated SQL string literal.');
      }
      i += 1;
      tokens.push({ type: 'string', value: val });
      continue;
    }
    const two = sql.slice(i, i + 2);
    if (two === '!=' || two === '>=' || two === '<=') {
      tokens.push({ type: 'symbol', value: two });
      i += 2;
      continue;
    }
    if ('(),*=><'.includes(ch)) {
      tokens.push({ type: 'symbol', value: ch });
      i += 1;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '-' && /[0-9]/.test(sql[i + 1] ?? ''))) {
      let num = ch;
      i += 1;
      while (i < sql.length && /[0-9.]/.test(sql[i])) {
        num += sql[i];
        i += 1;
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let word = ch;
      i += 1;
      while (i < sql.length && /[A-Za-z0-9_]/.test(sql[i])) {
        word += sql[i];
        i += 1;
      }
      tokens.push({ type: 'word', value: word });
      continue;
    }
    throw new Error(`Unexpected SQL character: "${ch}"`);
  }
  return tokens;
}

function parseValue(tok: SqlToken): SqlValue {
  if (tok.type === 'string') {
    return tok.value;
  }
  if (tok.type === 'number') {
    return Number(tok.value);
  }
  if (tok.type === 'word') {
    const upper = tok.value.toUpperCase();
    if (upper === 'TRUE') {
      return true;
    }
    if (upper === 'FALSE') {
      return false;
    }
    if (upper === 'NULL') {
      return null;
    }
  }
  throw new Error(`Expected SQL literal, got "${tok.value}"`);
}

function parseWhereClause(tokens: SqlToken[], startIdx: number): { where: WhereClause | null; nextIdx: number } {
  let idx = startIdx;
  if (idx >= tokens.length || tokens[idx].value.toUpperCase() !== 'WHERE') {
    return { where: null, nextIdx: idx };
  }
  idx += 1;
  const col = tokens[idx]?.value;
  const op = tokens[idx + 1]?.value as WhereClause['op'] | undefined;
  const valTok = tokens[idx + 2];
  if (!col || !op || !valTok) {
    throw new Error('Invalid WHERE clause.');
  }
  return {
    where: { column: col, op, value: parseValue(valTok) },
    nextIdx: idx + 3
  };
}

export function parseSql(sql: string): SqlStatement {
  const tokens = tokenizeSql(sql);
  if (tokens.length === 0) {
    throw new Error('Empty SQL statement.');
  }
  const head = tokens[0].value.toUpperCase();

  if (head === 'BEGIN') {
    return { kind: 'begin' };
  }
  if (head === 'COMMIT') {
    return { kind: 'commit' };
  }
  if (head === 'ROLLBACK') {
    return { kind: 'rollback' };
  }

  if (head === 'CREATE' && tokens[1]?.value.toUpperCase() === 'TABLE') {
    const table = tokens[2]?.value;
    if (!table || tokens[3]?.value !== '(') {
      throw new Error('Invalid CREATE TABLE syntax.');
    }
    const columns: string[] = [];
    let primaryKey = '';
    let idx = 4;
    while (idx < tokens.length && tokens[idx].value !== ')') {
      const colName = tokens[idx].value;
      columns.push(colName);
      idx += 1;
      if (tokens[idx]?.value.toUpperCase() === 'PRIMARY' && tokens[idx + 1]?.value.toUpperCase() === 'KEY') {
        primaryKey = colName;
        idx += 2;
      }
      if (tokens[idx]?.value === ',') {
        idx += 1;
      }
    }
    if (!primaryKey && columns.length > 0) {
      primaryKey = columns[0];
    }
    return { kind: 'createTable', table, columns, primaryKey };
  }

  if (head === 'INSERT' && tokens[1]?.value.toUpperCase() === 'INTO') {
    const table = tokens[2]?.value;
    if (!table || tokens[3]?.value !== '(') {
      throw new Error('Invalid INSERT syntax.');
    }
    const columns: string[] = [];
    let idx = 4;
    while (idx < tokens.length && tokens[idx].value !== ')') {
      if (tokens[idx].value !== ',') {
        columns.push(tokens[idx].value);
      }
      idx += 1;
    }
    idx += 1;
    if (tokens[idx]?.value.toUpperCase() !== 'VALUES' || tokens[idx + 1]?.value !== '(') {
      throw new Error('Expected VALUES (...) in INSERT.');
    }
    idx += 2;
    const values: SqlValue[] = [];
    while (idx < tokens.length && tokens[idx].value !== ')') {
      if (tokens[idx].value !== ',') {
        values.push(parseValue(tokens[idx]));
      }
      idx += 1;
    }
    return { kind: 'insert', table, columns, values };
  }

  if (head === 'SELECT') {
    const columns: string[] = [];
    let idx = 1;
    while (idx < tokens.length && tokens[idx].value.toUpperCase() !== 'FROM') {
      if (tokens[idx].value !== ',') {
        columns.push(tokens[idx].value);
      }
      idx += 1;
    }
    if (tokens[idx]?.value.toUpperCase() !== 'FROM' || !tokens[idx + 1]) {
      throw new Error('Expected FROM <table> in SELECT.');
    }
    const table = tokens[idx + 1].value;
    idx += 2;
    const { where, nextIdx } = parseWhereClause(tokens, idx);
    idx = nextIdx;

    let orderBy: { column: string; direction: 'ASC' | 'DESC' } | null = null;
    if (tokens[idx]?.value.toUpperCase() === 'ORDER' && tokens[idx + 1]?.value.toUpperCase() === 'BY') {
      const col = tokens[idx + 2]?.value;
      if (!col) {
        throw new Error('Expected column after ORDER BY.');
      }
      idx += 3;
      let direction: 'ASC' | 'DESC' = 'ASC';
      if (tokens[idx]?.value.toUpperCase() === 'ASC' || tokens[idx]?.value.toUpperCase() === 'DESC') {
        direction = tokens[idx].value.toUpperCase() as 'ASC' | 'DESC';
        idx += 1;
      }
      orderBy = { column: col, direction };
    }

    let limit: number | null = null;
    if (tokens[idx]?.value.toUpperCase() === 'LIMIT' && tokens[idx + 1]?.type === 'number') {
      limit = Number(tokens[idx + 1].value);
    }

    return { kind: 'select', table, columns, where, orderBy, limit };
  }

  if (head === 'UPDATE') {
    const table = tokens[1]?.value;
    if (!table || tokens[2]?.value.toUpperCase() !== 'SET') {
      throw new Error('Invalid UPDATE syntax.');
    }
    const assignments: Record<string, SqlValue> = {};
    let idx = 3;
    while (idx < tokens.length && tokens[idx].value.toUpperCase() !== 'WHERE') {
      const col = tokens[idx].value;
      if (tokens[idx + 1]?.value !== '=' || !tokens[idx + 2]) {
        throw new Error('Invalid SET assignment in UPDATE.');
      }
      assignments[col] = parseValue(tokens[idx + 2]);
      idx += 3;
      if (tokens[idx]?.value === ',') {
        idx += 1;
      }
    }
    const { where } = parseWhereClause(tokens, idx);
    return { kind: 'update', table, assignments, where };
  }

  if (head === 'DELETE' && tokens[1]?.value.toUpperCase() === 'FROM') {
    const table = tokens[2]?.value;
    if (!table) {
      throw new Error('Invalid DELETE syntax.');
    }
    const { where } = parseWhereClause(tokens, 3);
    return { kind: 'delete', table, where };
  }

  throw new Error(`Unsupported SQL statement: "${sql}"`);
}
