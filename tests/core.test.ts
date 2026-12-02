import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryWalStorage } from '../src/adapters/memory-wal.ts';
import { DatabaseEngine } from '../src/core/engine.ts';

test('database executes CRUD, ORDER BY, LIMIT, and binary-search PK lookup', () => {
  const db = new DatabaseEngine(new MemoryWalStorage());
  db.execute('CREATE TABLE users (id PRIMARY KEY, name, score)');
  db.execute("INSERT INTO users (id, name, score) VALUES (2, 'bob', 85)");
  db.execute("INSERT INTO users (id, name, score) VALUES (1, 'ada', 99)");
  db.execute("INSERT INTO users (id, name, score) VALUES (3, 'cam', 72)");

  const top = db.execute('SELECT name, score FROM users WHERE score >= 80 ORDER BY score DESC LIMIT 2');
  assert.deepEqual(top.rows, [
    { name: 'ada', score: 99 },
    { name: 'bob', score: 85 }
  ]);

  const byPk = db.execute('SELECT * FROM users WHERE id = 2');
  assert.equal(byPk.rows[0].name, 'bob');

  db.execute('UPDATE users SET score = 90 WHERE id = 2');
  assert.equal(db.execute('SELECT score FROM users WHERE id = 2').rows[0].score, 90);

  db.execute('DELETE FROM users WHERE id = 3');
  assert.equal(db.execute('SELECT * FROM users').rows.length, 2);
});

test('transactions support atomic ROLLBACK and COMMIT', () => {
  const db = new DatabaseEngine(new MemoryWalStorage());
  db.execute('CREATE TABLE kv (k PRIMARY KEY, v)');
  db.execute("INSERT INTO kv (k, v) VALUES (1, 'initial')");

  db.execute('BEGIN');
  db.execute("UPDATE kv SET v = 'dirty' WHERE k = 1");
  db.execute('ROLLBACK');
  assert.equal(db.execute('SELECT v FROM kv WHERE k = 1').rows[0].v, 'initial');

  db.execute('BEGIN');
  db.execute("UPDATE kv SET v = 'committed' WHERE k = 1");
  db.execute('COMMIT');
  assert.equal(db.execute('SELECT v FROM kv WHERE k = 1').rows[0].v, 'committed');
});
