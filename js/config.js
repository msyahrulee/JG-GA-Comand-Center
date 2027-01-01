/**
 * JG-GA Holding Command Center — Centralized Configuration (v2.0)
 *
 * IMPORTANT:
 * - Configure default Supabase credentials below when deploying.
 * - Empty or whitespace-only values saved in localStorage will NEVER overwrite
 *   configured defaults defined in DEFAULT_SUPABASE_CONFIG.
 */

export const STORAGE_PREFIX = 'jg_ga_v1_';
export const APP_VERSION = '2.0.0';

/**
 * Centralized Supabase project defaults.
 * Safe to share a free-tier Supabase project with other apps because all tables use `jg_ga_*`.
 */
export const DEFAULT_SUPABASE_CONFIG = Object.freeze({
  url: '', // e.g., 'https://your-project-ref.supabase.co'
  anonKey: '', // e.g., 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' (Publishable / Anon Key)
  tablePrefix: 'jg_ga_'
});

const CONFIG_STORAGE_KEY = `${STORAGE_PREFIX}supabase_config`;

/**
 * Safely reads Supabase config by merging localStorage overrides over defaults.
 * Empty strings in localStorage NEVER overwrite non-empty configured defaults.
 */
export function getSupabaseConfig() {
  let stored = {};
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) stored = JSON.parse(raw) || {};
  } catch (err) {
    console.warn('[Config] Failed reading stored Supabase config:', err);
  }

  const storedUrl = typeof stored.url === 'string' ? stored.url.trim() : '';
  const storedKey = typeof stored.anonKey === 'string' ? stored.anonKey.trim() : '';
  const defaultUrl = (DEFAULT_SUPABASE_CONFIG.url || '').trim();
  const defaultKey = (DEFAULT_SUPABASE_CONFIG.anonKey || '').trim();

  return {
    url: storedUrl || defaultUrl,
    anonKey: storedKey || defaultKey,
    tablePrefix: DEFAULT_SUPABASE_CONFIG.tablePrefix,
    sourceUrl: storedUrl ? 'localStorage' : (defaultUrl ? 'config.js' : 'unset'),
    sourceKey: storedKey ? 'localStorage' : (defaultKey ? 'config.js' : 'unset')
  };
}

/**
 * Saves Supabase config overrides.
 * Blank strings are intentionally NOT stored as empty overrides so defaults remain intact.
 */
export function saveSupabaseConfig({ url = '', anonKey = '' }) {
  const cleanUrl = String(url || '').trim().replace(/\/+$/, '');
  const cleanKey = String(anonKey || '').trim();

  const payload = {};
  if (cleanUrl) payload.url = cleanUrl;
  if (cleanKey) payload.anonKey = cleanKey;

  if (!payload.url && !payload.anonKey) {
    localStorage.removeItem(CONFIG_STORAGE_KEY);
  } else {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(payload));
  }
  return getSupabaseConfig();
}

export function isSupabaseConfigured() {
  const cfg = getSupabaseConfig();
  return Boolean(cfg.url && cfg.anonKey);
}

/**
 * Single Operator Profile — Dedicated Personal Command Center for Syahrul
 */
export const OPERATOR_PROFILE = Object.freeze({
  id: 'syahrul',
  name: 'Syahrul',
  role: 'Admin',
  title: 'General Affair Admin',
  initials: 'SY'
});

/**
 * Optional autocomplete suggestions for field personnel / drivers in forms
 */
export const FIELD_STAFF_SUGGESTIONS = [
  'Syahrul',
  'Agil Megiansah',
  'Evelyn Immanuella',
  'Aulia Fitriana',
  'Norhayati',
  'Erni Mulia Sari',
  'Ayuni Pangastuti',
  'Asep Mursalim'
];

export const DRIVER_SUGGESTIONS = [
  'Dony Krisdiyanto',
  'Kasiran',
  'Agus Sutikno',
  'Hendra Wijaya',
  'Rahmat Hidayat',
  'Slamet Riyadi'
];

export const OPNAME_LOCATIONS = [
  'Rumah Plajau',
  'Rumah Banjar',
  'Jhonlin Lestari',
  'Hanggar',
  'Lantai 7',
  'Private Garden & Nursery',
  'Private Dining Hall',
  'Gudang GA Pusat'
];

export const UNIT_CATEGORIES = [
  'Holding',
  'Mining & Energy',
  'Agro & Plantation',
  'Marine & Aviation',
  'Infrastructure & Services',
  'Private Department'
];

export const DOC_TYPES = [
  { code: 'NS', label: 'Surat Umum (NS)', format: '{SEQ}/{DEPT}/{ROMAN}/{YEAR}' },
  { code: 'BA', label: 'Berita Acara (BA)', format: '{SEQ}/{CODE}/{DEPT}/{ROMAN}/{YEAR}' },
  { code: 'BAST', label: 'Berita Acara Serah Terima (BAST)', format: '{SEQ}/{CODE}/{DEPT}/{ROMAN}/{YEAR}' },
  { code: 'BAP', label: 'Berita Acara Pemeriksaan (BAP)', format: '{SEQ}/{CODE}/{DEPT}/{ROMAN}/{YEAR}' },
  { code: 'BAK', label: 'Berita Acara Kerusakan (BAK)', format: '{SEQ}/{CODE}/{DEPT}/{ROMAN}/{YEAR}' },
  { code: 'MEMO', label: 'Memo Internal (MEMO)', format: '{SEQ}/{CODE}/{DEPT}/{ROMAN}/{YEAR}' },
  { code: 'EV', label: 'Meeting Evaluasi (EV)', format: '{SEQ}/{CODE}/{DEPT}/{ROMAN}/{YEAR}' }
];

/**
 * Google Sheets 2-Way Sync (via Google Apps Script Web App)
 * Spreadsheet: Sistem Document Control & Log Surat GA
 */
export const DEFAULT_SHEETS_SYNC_CONFIG = Object.freeze({
  webAppUrl: '', // Paste Apps Script Web App URL (https://script.google.com/macros/s/.../exec)
  spreadsheetId: '16JucRkpf1jXKOE526TvgoYaPrsxPD2UzSGPWDtPewY4'
});

const SHEETS_CONFIG_KEY = `${STORAGE_PREFIX}sheets_sync_config`;

export function getSheetsSyncConfig() {
  let stored = {};
  try {
    const raw = localStorage.getItem(SHEETS_CONFIG_KEY);
    if (raw) stored = JSON.parse(raw) || {};
  } catch (err) {
    console.warn('[Config] Failed reading Sheets sync config:', err);
  }
  const storedUrl = typeof stored.webAppUrl === 'string' ? stored.webAppUrl.trim() : '';
  const defaultUrl = (DEFAULT_SHEETS_SYNC_CONFIG.webAppUrl || '').trim();
  return {
    webAppUrl: storedUrl || defaultUrl,
    spreadsheetId: DEFAULT_SHEETS_SYNC_CONFIG.spreadsheetId,
    source: storedUrl ? 'localStorage' : (defaultUrl ? 'config.js' : 'unset')
  };
}

export function saveSheetsSyncConfig({ webAppUrl = '' }) {
  const cleanUrl = String(webAppUrl || '').trim();
  if (!cleanUrl) {
    localStorage.removeItem(SHEETS_CONFIG_KEY);
  } else {
    localStorage.setItem(SHEETS_CONFIG_KEY, JSON.stringify({ webAppUrl: cleanUrl }));
  }
  return getSheetsSyncConfig();
}

export function isSheetsSyncConfigured() {
  return Boolean(getSheetsSyncConfig().webAppUrl);
}

