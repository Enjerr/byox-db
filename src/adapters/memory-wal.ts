import type { WalRecord, WalStorage } from '../core/wal.ts';

export class MemoryWalStorage implements WalStorage {
  private readonly entries: WalRecord[] = [];

  append(record: WalRecord): void {
    this.entries.push(record);
  }

  readAll(): WalRecord[] {
    return this.entries.map((e) => ({ ...e, payload: { ...e.payload } }));
  }

  clear(): void {
    this.entries.length = 0;
  }
}
