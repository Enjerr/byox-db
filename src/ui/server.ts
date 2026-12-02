import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { MemoryWalStorage } from '../adapters/memory-wal.ts';
import { DatabaseEngine } from '../core/engine.ts';

export interface DbHttpResponse {
  status: number;
  contentType: string;
  body: string;
}

export function createDbDispatcher(existingDb?: DatabaseEngine): (method: string, rawUrl: string, bodyText?: string) => Promise<DbHttpResponse> {
  const db = existingDb ?? new DatabaseEngine(new MemoryWalStorage());
  if (!existingDb) {
    db.execute('CREATE TABLE tools (id PRIMARY KEY, name, layer)');
    db.execute("INSERT INTO tools (id, name, layer) VALUES (1, 'byox-git', 'core')");
  }

  return async (method: string, rawUrl: string, bodyText = ''): Promise<DbHttpResponse> => {
    const url = rawUrl.split('?')[0];
    if (method === 'GET' && url === '/') {
      const tables = db.listTables();
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>BYOX Database Studio</title></head><body><h1>BYOX SQL Studio</h1><div id="tables-list">${tables.map((t) => `${t.name}(${t.rowCount})`).join(', ')}</div><input id="sql-input" type="text" value="SELECT * FROM tools" /><button id="query-btn" type="button">Execute</button></body></html>`;
      return { status: 200, contentType: 'text/html; charset=utf-8', body: html };
    }
    if (method === 'GET' && url === '/api/tables') {
      return { status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(db.listTables()) };
    }
    if (method === 'GET' && url === '/api/wal') {
      return { status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(db.readWalEntries()) };
    }
    if (method === 'POST' && url === '/api/query') {
      const payload = bodyText ? (JSON.parse(bodyText) as { sql?: string }) : {};
      try {
        const result = db.execute(payload.sql ?? '');
        return { status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(result) };
      } catch (err: unknown) {
        return { status: 400, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ error: String(err) }) };
      }
    }
    return { status: 404, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ error: 'Not Found' }) };
  };
}

export function createDbServer(existingDb?: DatabaseEngine): Server {
  const dispatch = createDbDispatcher(existingDb);
  return createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      void dispatch(req.method ?? 'GET', req.url ?? '/', Buffer.concat(chunks).toString('utf8')).then((result) => {
        res.writeHead(result.status, { 'content-type': result.contentType });
        res.end(result.body);
      });
    });
  });
}
