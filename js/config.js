/**
 * JG-GA Holding Command Center — Centralized Configuration
 *
 * IMPORTANT:
 * - Configure default Supabase credentials below when deploying for your team.
 * - Empty or whitespace-only values saved in localStorage will NEVER overwrite
 *   configured defaults defined in DEFAULT_SUPABASE_CONFIG.
 */

export const STORAGE_PREFIX = 'jg_ga_v1_';
export const APP_VERSION = '1.0.0';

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
 * Authorized Personnel Roster (Role / PIC Switching & Audit Trail)
 */
export const PIC_ROSTER = [
  { id: 'syahrul', name: 'Syahrul', role: 'Admin', title: 'General Affair Admin', initials: 'SY' },
  { id: 'agil', name: 'Agil Megiansah', role: 'Superintendent', title: 'General Affair Superintendent', initials: 'AM' },
  { id: 'evelyn', name: 'Evelyn Immanuella', role: 'GA Officer', title: 'General Affair Officer', initials: 'EI' },
  { id: 'aulia', name: 'Aulia Fitriana', role: 'GA Officer', title: 'General Affair Officer', initials: 'AF' },
  { id: 'norhayati', name: 'Norhayati', role: 'GA Officer', title: 'General Affair Officer', initials: 'NH' },
  { id: 'erni', name: 'Erni Mulia Sari', role: 'GA Officer', title: 'General Affair Officer', initials: 'EM' },
  { id: 'ayuni', name: 'Ayuni Pangastuti', role: 'GA Officer', title: 'General Affair Officer', initials: 'AP' },
  { id: 'asep', name: 'Asep Mursalim', role: 'GA Officer', title: 'General Affair Officer', initials: 'AS' }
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
  { code: 'INT', label: 'Internal (INT)' },
  { code: 'EXT', label: 'Eksternal (EXT)' },
  { code: 'BA', label: 'Berita Acara (BA)' },
  { code: 'MEMO', label: 'Memo Internal (MEMO)' },
  { code: 'ST', label: 'Surat Tugas (ST)' },
  { code: 'SPK', label: 'Perjanjian / SPK (SPK)' }
];
