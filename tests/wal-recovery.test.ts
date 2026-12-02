import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { FileWalStorage } from '../src/adapters/file-wal.ts';
import { DatabaseEngine } from '../src/core/engine.ts';

test('disk WAL persists mutations and recovers full table state after restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'byox-db-wal-'));
  try {
    const walPath = join(dir, 'db.wal');
    const db1 = new DatabaseEngine(new FileWalStorage(walPath));
    db1.execute('CREATE TABLE jobs (id PRIMARY KEY, status)');
    db1.execute("INSERT INTO jobs (id, status) VALUES (10, 'queued')");
    db1.execute("UPDATE jobs SET status = 'done' WHERE id = 10");

    const db2 = new DatabaseEngine(new FileWalStorage(walPath));
    const res = db2.execute('SELECT * FROM jobs WHERE id = 10');
    assert.deepEqual(res.rows, [{ id: 10, status: 'done' }]);
    assert.equal(db2.readWalEntries().length, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
