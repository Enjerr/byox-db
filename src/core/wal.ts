import { createHash } from 'node:crypto';

export interface WalEntryPayload {
  sql: string;
  timestamp: string;
}

export interface WalRecord {
  seq: number;
  checksum: string;
  payload: WalEntryPayload;
}

export interface WalStorage {
  append(record: WalRecord): void;
  readAll(): WalRecord[];
  clear(): void;
}

export function computeWalChecksum(seq: number, payload: WalEntryPayload): string {
  return createHash('sha256')
    .update(`${seq}:${payload.timestamp}:${payload.sql}`)
    .digest('hex')
    .slice(0, 16);
}

export function createWalRecord(seq: number, sql: string): WalRecord {
  const payload: WalEntryPayload = { sql, timestamp: new Date().toISOString() };
  return {
    seq,
    checksum: computeWalChecksum(seq, payload),
    payload
  };
}

export function encodeWalRecord(record: WalRecord): string {
  return JSON.stringify(record);
}

export function decodeWalRecord(line: string): WalRecord {
  const parsed = JSON.parse(line) as WalRecord;
  const expected = computeWalChecksum(parsed.seq, parsed.payload);
  if (parsed.checksum !== expected) {
    throw new Error(`WAL checksum mismatch at seq ${parsed.seq}`);
  }
  return parsed;
}
