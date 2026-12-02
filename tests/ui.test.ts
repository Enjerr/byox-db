import assert from 'node:assert/strict';
import test from 'node:test';
import { createDbDispatcher } from '../src/ui/server.ts';

test('database studio UI lists tables, executes queries, and returns WAL records', async () => {
  const dispatch = createDbDispatcher();
  const home = await dispatch('GET', '/');
  assert.equal(home.status, 200);
  assert.ok(home.body.includes('id="tables-list"'));

  const qRes = await dispatch('POST', '/api/query', JSON.stringify({ sql: 'SELECT name FROM tools WHERE id = 1' }));
  assert.equal(qRes.status, 200);
  const parsed = JSON.parse(qRes.body) as { rows: Array<{ name: string }> };
  assert.equal(parsed.rows[0].name, 'byox-git');

  const walRes = await dispatch('GET', '/api/wal');
  const wal = JSON.parse(walRes.body) as unknown[];
  assert.equal(wal.length, 2);
});
