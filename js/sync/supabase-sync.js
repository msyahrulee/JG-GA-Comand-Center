/**
 * JG-GA Holding Command Center — Two-Way Supabase REST Sync Engine (v2.0)
 *
 * Uses pure Fetch API against PostgREST endpoints (`/rest/v1/jg_ga_*`).
 * Zero external SDK required, safe on restricted corporate laptops, and safe
 * to share a free-tier Supabase project with other apps via `jg_ga_*` table prefix.
 */

import { getSupabaseConfig, isSupabaseConfigured } from '../config.js';
import {
  getCollection,
  replaceCollection,
  getSyncQueue,
  clearSyncQueue,
  logActivity
} from '../storage.js';

const TABLE_MAP = [
  { col: 'units', table: 'jg_ga_units' },
  { col: 'documents', table: 'jg_ga_documents' },
  { col: 'fleet', table: 'jg_ga_fleet' },
  { col: 'fleet_maintenance', table: 'jg_ga_fleet_maintenance' },
  { col: 'payment_plans', table: 'jg_ga_payment_plans' },
  { col: 'stock_opname', table: 'jg_ga_stock_opname' },
  { col: 'tasks', table: 'jg_ga_tasks', optionalTable: true }
];

function buildHeaders(cfg, extra = {}) {
  return {
    apikey: cfg.anonKey,
    Authorization: `Bearer ${cfg.anonKey}`,
    'Content-Type': 'application/json',
    ...extra
  };
}

/**
 * Clean record payload before pushing to Supabase (strips computed columns like `delta`).
 */
function sanitizeForSupabase(col, rec) {
  const copy = { ...rec };
  if (col === 'stock_opname') {
    delete copy.delta;
  }
  for (const dateField of ['doc_date', 'contract_start', 'contract_end', 'due_date', 'service_date', 'next_service_date']) {
    if (dateField in copy && copy[dateField] === '') {
      copy[dateField] = null;
    }
  }
  if ('unit_id' in copy && copy.unit_id === '') {
    copy.unit_id = null;
  }
  return copy;
}

export async function testSupabaseConnection() {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) {
    return { ok: false, message: 'URL atau Publishable/Anon Key Supabase belum dikonfigurasi.' };
  }
  try {
    const res = await fetch(`${cfg.url}/rest/v1/jg_ga_units?select=id&limit=1`, {
      method: 'GET',
      headers: buildHeaders(cfg)
    });
    if (!res.ok) {
      const txt = await res.text();
      return { ok: false, message: `HTTP ${res.status}: ${txt.slice(0, 180)}` };
    }
    return { ok: true, message: 'Koneksi Supabase REST API (jg_ga_*) berhasil diverifikasi.' };
  } catch (err) {
    return { ok: false, message: `Gagal terhubung (offline/CORS): ${err.message}` };
  }
}

export async function pushAllToSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase belum dikonfigurasi di js/config.js atau Pengaturan.');
  }
  const cfg = getSupabaseConfig();
  const report = [];

  // 1. Replay queued deletes first
  const queue = getSyncQueue();
  const deletes = queue.filter((q) => q.op === 'delete');
  for (const del of deletes) {
    const mapping = TABLE_MAP.find((t) => t.col === del.collection);
    if (!mapping) continue;
    const res = await fetch(`${cfg.url}/rest/v1/${mapping.table}?id=eq.${encodeURIComponent(del.record_id)}`, {
      method: 'DELETE',
      headers: buildHeaders(cfg)
    });
    if (!res.ok) {
      console.warn(`[Sync] Delete failed for ${mapping.table}/${del.record_id}:`, res.status);
    }
  }

  // 2. Upsert collections in FK-safe order
  for (const mapping of TABLE_MAP) {
    const rows = getCollection(mapping.col).map((r) => sanitizeForSupabase(mapping.col, r));
    if (rows.length === 0) {
      report.push({ table: mapping.table, count: 0, status: 'skipped' });
      continue;
    }

    const res = await fetch(`${cfg.url}/rest/v1/${mapping.table}?on_conflict=id`, {
      method: 'POST',
      headers: buildHeaders(cfg, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify(rows)
    });

    if (!res.ok) {
      if (mapping.optionalTable && res.status === 404) {
        report.push({ table: mapping.table, count: 0, status: 'tabel belum dibuat di SQL' });
        continue;
      }
      const errTxt = await res.text();
      throw new Error(`Push gagal pada ${mapping.table} (HTTP ${res.status}): ${errTxt.slice(0, 200)}`);
    }
    report.push({ table: mapping.table, count: rows.length, status: 'pushed' });
  }

  clearSyncQueue();
  logActivity('system', 'SYNC_PUSH', `Push sinkronisasi Supabase selesai (${report.map((r) => `${r.table}:${r.count}`).join(', ')})`);
  return report;
}

export async function pullAllFromSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase belum dikonfigurasi di js/config.js atau Pengaturan.');
  }
  const cfg = getSupabaseConfig();
  const report = [];

  for (const { col, table, optionalTable } of TABLE_MAP) {
    const res = await fetch(`${cfg.url}/rest/v1/${table}?select=*`, {
      method: 'GET',
      headers: buildHeaders(cfg)
    });
    if (!res.ok) {
      if (optionalTable && res.status === 404) continue;
      const errTxt = await res.text();
      throw new Error(`Pull gagal pada ${table} (HTTP ${res.status}): ${errTxt.slice(0, 200)}`);
    }
    const rows = await res.json();
    if (Array.isArray(rows)) {
      replaceCollection(col, rows);
      report.push({ table, count: rows.length });
    }
  }

  clearSyncQueue();
  logActivity('system', 'SYNC_PULL', `Pull sinkronisasi dari Supabase selesai (${report.map((r) => `${r.table}:${r.count}`).join(', ')})`);
  return report;
}
