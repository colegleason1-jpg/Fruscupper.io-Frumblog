import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { basename } from 'node:path';
import type { FrumChainEngine } from './chainEngine';

export interface RecordSnapshot {
  files: Record<string, unknown>;
  changed: boolean;
  engine?: FrumChainEngine;
}

export const requestRecords = new AsyncLocalStorage<RecordSnapshot>();

export function hasRecord(file: string): boolean {
  const snapshot = requestRecords.getStore();
  return snapshot ? Object.hasOwn(snapshot.files, basename(file)) : fs.existsSync(file);
}

export function readRecord<T>(file: string): T {
  const snapshot = requestRecords.getStore();
  return snapshot ? structuredClone(snapshot.files[basename(file)]) as T : JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function ensureRecordDirectory(directory: string) {
  if (!requestRecords.getStore()) fs.mkdirSync(directory, { recursive: true });
}

export function writeJsonAtomically(file: string, data: unknown, exclusive = false) {
  const snapshot = requestRecords.getStore();
  if (snapshot) {
    if (exclusive && hasRecord(file)) throw new Error('Record already exists.');
    snapshot.files[basename(file)] = structuredClone(data);
    snapshot.changed = true;
    return;
  }
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temporary, JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600, flush: true });
    if (exclusive) fs.linkSync(temporary, file);
    else fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}
