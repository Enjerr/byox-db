import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { decodeWalRecord, encodeWalRecord, type WalRecord, type WalStorage } from '../core/wal.ts';

export class FileWalStorage implements WalStorage {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  append(record: WalRecord): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    appendFileSync(this.filePath, encodeWalRecord(record) + '\n', 'utf8');
  }

  readAll(): WalRecord[] {
    if (!existsSync(this.filePath)) {
      return [];
    }
    const content = readFileSync(this.filePath, 'utf8');
    return content
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map(decodeWalRecord);
  }

  clear(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, '', 'utf8');
  }
}
