/**
 * JG-GA Holding Command Center — Unified Offline-First Store (v2.0)
 *
 * Dedicated single-operator store for Syahrul (General Affair Admin).
 * Uses `jg_ga_v1_` prefix in localStorage for instant synchronous access,
 * mirrored asynchronously to IndexedDB (`jg_ga_v1_idb`) for durability.
 */

import { STORAGE_PREFIX, OPERATOR_PROFILE } from './config.js';
import { buildSeedUnits, buildSeedData, isLegacySeedId } from './data/seed.js';
import { SHEET_LOG_SURAT_DOCS } from './data/log-surat-sheet.js';
import { uid, todayISO } from './utils/format.js';

export const COLLECTIONS = [
  'units',
  'documents',
  'fleet',
  'fleet_maintenance',
  'payment_plans',
  'stock_opname',
  'tasks',
  'activity_log'
];

const KEY = (name) => `${STORAGE_PREFIX}${name}`;
const IDB_NAME = `${STORAGE_PREFIX}idb`;
const IDB_STORE = 'kv';

const state = {
  units: [],
  documents: [],
  fleet: [],
  fleet_maintenance: [],
  payment_plans: [],
  stock_opname: [],
  tasks: [],
  activity_log: []
};

const listeners = new Set();
let lastUndoSnapshot = null;

/* ============================================================================
   IndexedDB Mirror (Best-effort background persistence)
   ============================================================================ */

let idbPromise = null;

function openIDB() {
  if (idbPromise) return idbPromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
  return idbPromise;
}

function mirrorToIDB(k, val) {
  openIDB().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, k);
    } catch (_) {
      // Non-fatal
    }
  });
}

/* ============================================================================
   Store Initialization & Subscriptions
   ============================================================================ */

export function initStore() {
  const initialized = localStorage.getItem(KEY('initialized'));
  if (!initialized) {
    const seed = buildSeedData();
    for (const col of COLLECTIONS) {
      state[col] = seed[col] || [];
      persistCollection(col);
    }
    localStorage.setItem(KEY('initialized'), new Date().toISOString());
    localStorage.setItem(KEY('seed_purged_v22'), '1');
  } else {
    for (const col of COLLECTIONS) {
      try {
        const raw = localStorage.getItem(KEY(col));
        state[col] = raw ? JSON.parse(raw) : [];
      } catch (err) {
        console.warn(`[Store] Corrupted ${col}, resetting empty:`, err);
        state[col] = [];
      }
    }
    // One-time cleanup of legacy fictitious records (*_seed_*) without touching real user data
    if (!localStorage.getItem(KEY('seed_purged_v22'))) {
      for (const col of COLLECTIONS) {
        if (col === 'units') continue;
        const before = state[col] || [];
        const cleaned = before.filter((item) => !isLegacySeedId(item?.id));
        if (cleaned.length !== before.length) {
          state[col] = cleaned;
          persistCollection(col);
        }
      }
      localStorage.setItem(KEY('seed_purged_v22'), '1');
    }
    if (!state.units || state.units.length === 0) {
      state.units = buildSeedUnits();
      persistCollection('units');
    }
  }

  // One-time idempotent load of real issued letters from "Sistem Document Control & Log Surat GA"
  if (!localStorage.getItem(KEY('sheet_log_loaded_v26'))) {
    const existingNums = new Set((state.documents || []).map((d) => String(d.doc_number || '').trim()));
    const existingSheetIds = new Set((state.documents || []).filter((d) => d.sheet_log_id).map((d) => d.sheet_log_id));
    let added = 0;
    for (const doc of SHEET_LOG_SURAT_DOCS) {
      if (existingNums.has(doc.doc_number) || (doc.sheet_log_id && existingSheetIds.has(doc.sheet_log_id))) {
        continue;
      }
      state.documents.push({ ...doc });
      existingNums.add(doc.doc_number);
      if (doc.sheet_log_id) existingSheetIds.add(doc.sheet_log_id);
      added += 1;
    }
    if (added > 0) {
      persistCollection('documents');
    }
    localStorage.setItem(KEY('sheet_log_loaded_v26'), '1');
  }

  return state;
}

function persistCollection(col) {
  const data = state[col] || [];
  try {
    localStorage.setItem(KEY(col), JSON.stringify(data));
  } catch (err) {
    console.error(`[Store] localStorage quota exceeded on ${col}:`, err);
  }
  mirrorToIDB(KEY(col), data);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify(changedCollection) {
  for (const fn of listeners) {
    try {
      fn(changedCollection);
    } catch (err) {
      console.error('[Store] Listener error:', err);
    }
  }
}

/* ============================================================================
   Single Operator Context (Syahrul) & Preferences
   ============================================================================ */

export function getActiveUser() {
  return OPERATOR_PROFILE;
}

export function getScratchpad() {
  return localStorage.getItem(KEY('scratchpad')) || '';
}

export function saveScratchpad(text) {
  localStorage.setItem(KEY('scratchpad'), String(text ?? ''));
  mirrorToIDB(KEY('scratchpad'), String(text ?? ''));
}

export function getThemePreference() {
  const saved = localStorage.getItem(KEY('theme'));
  if (saved === 'dark' || saved === 'light') return saved;
  return 'light';
}

export function setThemePreference(theme) {
  const clean = theme === 'dark' ? 'dark' : 'light';
  localStorage.setItem(KEY('theme'), clean);
  return clean;
}

export function getSidebarCollapsed() {
  return localStorage.getItem(KEY('sidebar_collapsed')) === '1';
}

export function setSidebarCollapsed(collapsed) {
  localStorage.setItem(KEY('sidebar_collapsed'), collapsed ? '1' : '0');
}

/* ============================================================================
   Sync Queue Tracking
   ============================================================================ */

export function getSyncQueue() {
  try {
    const raw = localStorage.getItem(KEY('sync_queue'));
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

function enqueueSync(collection, op, recordId) {
  if (collection === 'activity_log') return;
  const queue = getSyncQueue();
  const filtered = queue.filter((q) => !(q.collection === collection && q.record_id === recordId));
  filtered.push({
    id: uid('sq'),
    collection,
    op,
    record_id: recordId,
    queued_at: new Date().toISOString()
  });
  localStorage.setItem(KEY('sync_queue'), JSON.stringify(filtered));
}

export function clearSyncQueue() {
  localStorage.setItem(KEY('sync_queue'), JSON.stringify([]));
  localStorage.setItem(KEY('last_sync_at'), new Date().toISOString());
  notify('sync_queue');
}

export function getLastSyncAt() {
  return localStorage.getItem(KEY('last_sync_at')) || null;
}

/* ============================================================================
   Backup Age & Import Profile Persistence
   ============================================================================ */

export function getLastBackupAt() {
  return localStorage.getItem(KEY('last_backup_at')) || null;
}

export function markBackupNow() {
  const now = new Date().toISOString();
  localStorage.setItem(KEY('last_backup_at'), now);
  notify('backup');
  return now;
}

export function getImportProfiles() {
  try {
    const raw = localStorage.getItem(KEY('import_profiles'));
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

export function saveImportProfile(profileKey, mappingObj) {
  const profiles = getImportProfiles();
  profiles[profileKey] = {
    mapping: mappingObj,
    saved_at: new Date().toISOString()
  };
  localStorage.setItem(KEY('import_profiles'), JSON.stringify(profiles));
}

/* ============================================================================
   Activity / Audit Log Helper
   ============================================================================ */

export function logActivity(module, action, summary, recordId = '') {
  const user = getActiveUser();
  const entry = {
    id: uid('act'),
    module,
    action,
    record_id: recordId,
    summary,
    actor: user.name,
    actor_role: user.role,
    timestamp: new Date().toISOString()
  };
  state.activity_log = [entry, ...(state.activity_log || [])].slice(0, 600);
  persistCollection('activity_log');
}

/* ============================================================================
   CRUD Operations with Automatic Audit Stamps & Undo Support
   ============================================================================ */

export function getCollection(col) {
  return [...(state[col] || [])];
}

export function getUnitLabel(unitId) {
  if (!unitId) return '—';
  const u = (state.units || []).find((item) => item.id === unitId);
  return u ? `${u.code} — ${u.name}` : unitId;
}

export function getUnitShort(unitId) {
  if (!unitId) return '—';
  const u = (state.units || []).find((item) => item.id === unitId);
  return u ? u.code : unitId;
}

export function resolveUnitId(rawValue) {
  if (!rawValue) return '';
  const needle = String(rawValue).trim().toLowerCase();
  if (!needle) return '';
  const units = state.units || [];

  let found = units.find(
    (u) => u.id.toLowerCase() === needle || u.code.toLowerCase() === needle
  );
  if (found) return found.id;

  found = units.find((u) => u.name.toLowerCase() === needle);
  if (found) return found.id;

  const cleanNeedle = needle.replace(/^pt\.?\s+/i, '').replace(/\s+tbk\.?$/i, '').trim();
  found = units.find((u) => {
    const cleanName = u.name.toLowerCase().replace(/^pt\.?\s+/i, '').replace(/\s+tbk\.?$/i, '').trim();
    return cleanName === cleanNeedle || cleanName.includes(cleanNeedle) || cleanNeedle.includes(cleanName);
  });
  return found ? found.id : '';
}

export function upsertRecord(col, record, { logSummary = '', silent = false } = {}) {
  const user = getActiveUser();
  const now = new Date().toISOString();
  const list = state[col] || [];
  const existingIdx = record.id ? list.findIndex((r) => r.id === record.id) : -1;

  let saved;
  if (existingIdx >= 0) {
    saved = {
      ...list[existingIdx],
      ...record,
      updated_by: user.name,
      updated_at: now
    };
    list[existingIdx] = saved;
  } else {
    saved = {
      ...record,
      id: record.id || uid(col.slice(0, 3)),
      created_by: record.created_by || user.name,
      updated_by: user.name,
      created_at: record.created_at || now,
      updated_at: now
    };
    list.unshift(saved);
  }

  state[col] = list;
  persistCollection(col);
  enqueueSync(col, 'upsert', saved.id);

  if (!silent && col !== 'activity_log') {
    const action = existingIdx >= 0 ? 'UPDATE' : 'CREATE';
    logActivity(col, action, logSummary || `${action} record ${saved.id} di ${col}`, saved.id);
  }

  notify(col);
  return saved;
}

export function deleteRecord(col, id, { logSummary = '' } = {}) {
  return deleteRecords(col, [id], { logSummary }) > 0;
}

/**
 * Delete one or multiple records while saving an Undo snapshot.
 */
export function deleteRecords(col, ids = [], { logSummary = '' } = {}) {
  const idSet = new Set(ids);
  const list = state[col] || [];
  const removed = [];
  const kept = [];

  list.forEach((item, index) => {
    if (idSet.has(item.id)) {
      removed.push({ item, index });
    } else {
      kept.push(item);
    }
  });

  if (removed.length === 0) return 0;

  lastUndoSnapshot = { col, removed, createdAt: Date.now() };
  state[col] = kept;
  persistCollection(col);

  for (const r of removed) {
    enqueueSync(col, 'delete', r.item.id);
  }

  if (col !== 'activity_log') {
    logActivity(
      col,
      'DELETE',
      logSummary || `Hapus ${removed.length} data dari ${col}`,
      removed.length === 1 ? removed[0].item.id : ''
    );
  }

  notify(col);
  return removed.length;
}

/**
 * Restore the most recently deleted record(s).
 */
export function undoLastDelete() {
  if (!lastUndoSnapshot) return null;
  const { col, removed } = lastUndoSnapshot;
  const list = [...(state[col] || [])];

  const sorted = [...removed].sort((a, b) => a.index - b.index);
  for (const entry of sorted) {
    const idx = Math.min(entry.index, list.length);
    list.splice(idx, 0, entry.item);
    enqueueSync(col, 'upsert', entry.item.id);
  }

  state[col] = list;
  persistCollection(col);
  logActivity(col, 'RESTORE', `Urungkan penghapusan ${removed.length} data di ${col}`);
  lastUndoSnapshot = null;
  notify(col);
  return { col, count: removed.length };
}

/**
 * Bulk update fields across selected record IDs (e.g., batch status change).
 */
export function bulkUpdateRecords(col, ids = [], patchFnOrObj, { logSummary = '' } = {}) {
  const idSet = new Set(ids);
  const user = getActiveUser();
  const now = new Date().toISOString();
  const list = state[col] || [];
  let count = 0;

  for (let i = 0; i < list.length; i += 1) {
    if (!idSet.has(list[i].id)) continue;
    const patch = typeof patchFnOrObj === 'function' ? patchFnOrObj(list[i]) : patchFnOrObj;
    list[i] = {
      ...list[i],
      ...patch,
      updated_by: user.name,
      updated_at: now
    };
    enqueueSync(col, 'upsert', list[i].id);
    count += 1;
  }

  if (count > 0) {
    state[col] = list;
    persistCollection(col);
    if (col !== 'activity_log') {
      logActivity(col, 'BULK_UPDATE', logSummary || `Perbarui massal ${count} baris di ${col}`);
    }
    notify(col);
  }
  return count;
}

/**
 * Bulk import (used by Smart Data Loader) with Upsert or Append semantics.
 */
export function bulkImportRecords(col, records, { mode = 'upsert', matchField = 'id', sourceLabel = 'Smart Loader' } = {}) {
  const user = getActiveUser();
  const now = new Date().toISOString();
  const list = [...(state[col] || [])];
  let inserted = 0;
  let updated = 0;

  for (const rawRec of records) {
    const rec = { ...rawRec };
    let matchIdx = -1;

    if (mode === 'upsert') {
      if (matchField && rec[matchField]) {
        const keyVal = String(rec[matchField]).trim().toLowerCase();
        matchIdx = list.findIndex((item) => String(item[matchField] || '').trim().toLowerCase() === keyVal);
      }
      if (matchIdx === -1 && rec.id) {
        matchIdx = list.findIndex((item) => item.id === rec.id);
      }
    }

    if (matchIdx >= 0) {
      const merged = {
        ...list[matchIdx],
        ...rec,
        id: list[matchIdx].id,
        updated_by: user.name,
        updated_at: now
      };
      list[matchIdx] = merged;
      enqueueSync(col, 'upsert', merged.id);
      updated += 1;
    } else {
      const created = {
        ...rec,
        id: (mode === 'append' ? uid(col.slice(0, 3)) : (rec.id || uid(col.slice(0, 3)))),
        created_by: user.name,
        updated_by: user.name,
        created_at: now,
        updated_at: now
      };
      list.unshift(created);
      enqueueSync(col, 'upsert', created.id);
      inserted += 1;
    }
  }

  state[col] = list;
  persistCollection(col);
  logActivity(
    col,
    'IMPORT',
    `Impor ${sourceLabel} (${mode.toUpperCase()}): ${inserted} baru, ${updated} diperbarui di ${col}`,
    ''
  );
  notify(col);
  return { inserted, updated, total: inserted + updated };
}

export function replaceCollection(col, records) {
  state[col] = Array.isArray(records) ? records : [];
  persistCollection(col);
  notify(col);
}

/* ============================================================================
   Full JSON Backup, Restore, Clean Start & Demo Reset
   ============================================================================ */

export function exportFullBackupJSON() {
  const payload = {
    app: 'JG-GA Holding Command Center',
    schema_version: 'jg_ga_v2',
    exported_at: new Date().toISOString(),
    exported_by: getActiveUser().name,
    scratchpad: getScratchpad(),
    data: {}
  };
  for (const col of COLLECTIONS) {
    payload.data[col] = getCollection(col);
  }
  markBackupNow();
  logActivity('system', 'BACKUP', 'Ekspor full backup JSON lokal seluruh modul JG-GA');
  return JSON.stringify(payload, null, 2);
}

export function restoreFullBackupJSON(jsonString) {
  const parsed = JSON.parse(jsonString);
  const data = parsed && parsed.data ? parsed.data : parsed;
  if (!data || typeof data !== 'object') {
    throw new Error('Format file backup JSON tidak valid.');
  }

  const restoredCounts = {};
  for (const col of COLLECTIONS) {
    if (Array.isArray(data[col])) {
      state[col] = data[col];
      persistCollection(col);
      restoredCounts[col] = data[col].length;
    }
  }
  if (typeof parsed.scratchpad === 'string') {
    saveScratchpad(parsed.scratchpad);
  }

  logActivity('system', 'RESTORE', `Restore JSON backup berhasil (${Object.entries(restoredCounts).map(([k, v]) => `${k}:${v}`).join(', ')})`);
  notify('all');
  return restoredCounts;
}

/**
 * Clean Start for Real Daily Work:
 * Clears operational sample data (documents, fleet, maintenance, payment_plans, stock_opname, tasks)
 * while preserving the 35 master units (27 Business Units + 8 Private Departments).
 */
export function clearSampleDataKeepUnits() {
  const operationalCols = ['documents', 'fleet', 'fleet_maintenance', 'payment_plans', 'stock_opname', 'tasks'];
  for (const col of operationalCols) {
    state[col] = [];
    persistCollection(col);
  }
  if (!state.units || state.units.length === 0) {
    state.units = buildSeedUnits();
    persistCollection('units');
  }
  localStorage.setItem(KEY('sync_queue'), JSON.stringify([]));
  logActivity('system', 'CLEAN_START', `Bersihkan seluruh data contoh operasional (${state.units.length} Master Unit Bisnis & Departemen tetap dipertahankan)`);
  notify('all');
}

export function resetToDemoData() {
  const seed = buildSeedData();
  for (const col of COLLECTIONS) {
    state[col] = seed[col] || [];
    persistCollection(col);
  }
  localStorage.setItem(KEY('sync_queue'), JSON.stringify([]));
  logActivity('system', 'RESET', 'Reset database lokal ke data contoh awal (27 Unit Bisnis + 8 Departemen Privat)');
  notify('all');
}

export function getBackupFilename() {
  return `jg-ga-backup-${todayISO()}.json`;
}
