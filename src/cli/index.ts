import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FileWalStorage } from '../adapters/file-wal.ts';
import { DatabaseEngine } from '../core/engine.ts';

export function runDbCli(args: string[]): number {
  const walFile = args[0] ?? 'byox-db.wal';
  const sql = args.slice(1).join(' ');
  if (!sql) {
    process.stderr.write('Usage: byox-db <wal-path> <sql-statement>\n');
    return 1;
  }
  const db = new DatabaseEngine(new FileWalStorage(walFile));
  const result = db.execute(sql);
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  return 0;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(currentFile)) {
  process.exitCode = runDbCli(process.argv.slice(2));
}
