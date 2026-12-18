import { validateBackup } from './backup.js';
export const AUTO_BACKUP_KEY = 'wealthnest-local-snapshot-v1';

// One snapshot per calendar day, stored in the same browser as the app data.
export function updateLocalSnapshot(storage, data, day) {
  if (!data.settings?.autoBackup) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error('Invalid backup date.');
  validateBackup(data);
  const previous = storage.getItem(AUTO_BACKUP_KEY);
  if (previous) {
    try { if (JSON.parse(previous).day === day) return false; } catch { /* Replace a corrupt snapshot after validating live data. */ }
  }
  storage.setItem(AUTO_BACKUP_KEY, JSON.stringify({day, data}));
  return true;
}
export function readLocalSnapshot(storage) {
  const raw=storage.getItem(AUTO_BACKUP_KEY);
  if (!raw) return null;
  const snapshot=JSON.parse(raw);
  validateBackup(snapshot.data);
  return snapshot;
}
