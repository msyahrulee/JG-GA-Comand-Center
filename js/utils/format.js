/**
 * JG-GA Holding Command Center — Formatting, Parsing, Sanitizing & Export Utilities
 */

const ID_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTH_NAME_MAP = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, agt: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, november: 11,
  des: 12, desember: 12, dec: 12, december: 12
};

/**
 * Safely escapes HTML entities to prevent XSS when rendering user/imported strings.
 */
export function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Format numeric amount as Indonesian Rupiah (tabular-friendly).
 */
export function formatRupiah(value, { compact = false } = {}) {
  const num = Number(value) || 0;
  if (compact) {
    const abs = Math.abs(num);
    const sign = num < 0 ? '-' : '';
    if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toFixed(2).replace('.', ',')} M`;
    if (abs >= 1_000_000) return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')} Jt`;
  }
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(num);
}

/**
 * Format integer/decimal numbers with Indonesian thousands separators.
 */
export function formatNumber(value) {
  return new Intl.NumberFormat('id-ID').format(Number(value) || 0);
}

/**
 * Format ISO date (YYYY-MM-DD or ISO timestamp) to readable Indonesian date (e.g., 27 Des 2026).
 */
export function formatDateID(isoDate) {
  if (!isoDate) return '—';
  const str = String(isoDate).trim();
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return str;
  const [, y, m, d] = match;
  const monthIdx = parseInt(m, 10) - 1;
  if (monthIdx < 0 || monthIdx > 11) return str;
  return `${d} ${ID_MONTHS_SHORT[monthIdx]} ${y}`;
}

/**
 * Format ISO timestamp to readable Indonesian date + time.
 */
export function formatDateTimeID(isoStr) {
  if (!isoStr) return '—';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return String(isoStr);
  const d = String(dt.getDate()).padStart(2, '0');
  const m = ID_MONTHS_SHORT[dt.getMonth()];
  const y = dt.getFullYear();
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${d} ${m} ${y}, ${hh}:${mm}`;
}

/**
 * Return today's date as YYYY-MM-DD in local timezone.
 */
export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Compute day difference from today: (targetDate - today) in whole days.
 * Negative = overdue/past, 0 = today, Positive = days remaining.
 */
export function daysUntil(isoDate) {
  if (!isoDate) return null;
  const match = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86400000);
}

/**
 * Parse currency / formatted number string (Indonesian or International) into a finite Number.
 * Handles: "Rp 12.500.000,00", "Rp12.500.000", "12,500,000.50", "(450.000)", "-1.200", 500000.
 * Returns NaN if unparseable.
 */
export function parseCleanNumber(raw) {
  if (raw === null || raw === undefined || raw === '') return NaN;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;

  let s = String(raw).trim();
  if (!s) return NaN;

  let isNeg = false;
  if (/^\(.*\)$/.test(s)) {
    isNeg = true;
    s = s.slice(1, -1).trim();
  }
  // Remove currency prefixes, spaces, NBSP
  s = s.replace(/^(rp\.?|idr)\s*/i, '').replace(/[\s\u00A0]/g, '');
  if (s.startsWith('-')) {
    isNeg = !isNeg;
    s = s.slice(1);
  }
  s = s.replace(/[^0-9.,]/g, '');
  if (!s) return NaN;

  const hasDot = s.includes('.');
  const hasComma = s.includes(',');

  if (hasDot && hasComma) {
    // Whichever appears last is the decimal separator
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      // Indonesian format: 12.500.000,50
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // US format: 12,500,000.50
      s = s.replace(/,/g, '');
    }
  } else if (hasDot) {
    // Check if dot is thousands separator (e.g. 12.500.000 or 150.000) vs decimal (12.5)
    const parts = s.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length >= 1)) {
      s = s.replace(/\./g, '');
    }
  } else if (hasComma) {
    const parts = s.split(',');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length >= 1)) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
  }

  const num = Number(s);
  if (!Number.isFinite(num)) return NaN;
  return isNeg ? -num : num;
}

/**
 * Normalize Excel serial date numbers, DD/MM/YYYY, DD-MM-YYYY, DD Mon YYYY, or ISO strings into YYYY-MM-DD.
 * Returns '' if empty, or null if invalid.
 */
export function normalizeDateISO(raw) {
  if (raw === null || raw === undefined || raw === '') return '';

  // Native Date object (from SheetJS cellDates)
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Excel serial date number (typically 20000 - 70000 -> years 1954 - 2091)
  if (typeof raw === 'number' || (/^\d{5}(\.\d+)?$/.test(String(raw).trim()))) {
    const serial = Number(raw);
    if (serial > 20000 && serial < 90000) {
      // Excel epoch is 1899-12-30 (accounting for Excel's 1900 leap year bug)
      const utcMs = Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000;
      const dt = new Date(utcMs);
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }

  const s = String(raw).trim();
  if (!s) return '';

  // Already ISO YYYY-MM-DD (optionally with time)
  let match = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (match) {
    return buildValidatedISO(Number(match[1]), Number(match[2]), Number(match[3]));
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (Indonesian standard)
  match = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (match) {
    let day = Number(match[1]);
    let month = Number(match[2]);
    let year = Number(match[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    // If month > 12 and day <= 12, assume MM/DD/YYYY
    if (month > 12 && day <= 12) {
      [day, month] = [month, day];
    }
    return buildValidatedISO(year, month, day);
  }

  // DD Mon YYYY (Indonesian or English, e.g., "15 Des 2026" or "15-Mei-2026")
  match = s.match(/^(\d{1,2})[\s\-,.]+([a-zA-Z]+)[\s\-,.]+(\d{2,4})$/);
  if (match) {
    const day = Number(match[1]);
    const monthKey = match[2].toLowerCase();
    let year = Number(match[3]);
    if (year < 100) year += 2000;
    const month = MONTH_NAME_MAP[monthKey];
    if (month) return buildValidatedISO(year, month, day);
  }

  // Fallback JS Date parser for standard RFC strings
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 1970 && parsed.getFullYear() <= 2100) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return null;
}

function buildValidatedISO(year, month, day) {
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Build a Tab-Separated Values (TSV) string safe for instant paste into Excel/Google Sheets.
 */
export function buildTSV(headers, rows) {
  const cleanCell = (val) => {
    if (val === null || val === undefined) return '';
    return String(val).replace(/\t/g, ' ').replace(/\r?\n/g, ' ').trim();
  };
  const lines = [headers.map(cleanCell).join('\t')];
  for (const row of rows) {
    lines.push(row.map(cleanCell).join('\t'));
  }
  return lines.join('\n');
}

/**
 * Build an RFC-4180 CSV string with UTF-8 BOM for clean Excel opening.
 */
export function buildCSV(headers, rows) {
  const escapeCsv = (val) => {
    const s = val === null || val === undefined ? '' : String(val);
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [headers.map(escapeCsv).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsv).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

/**
 * Copy text to clipboard with execCommand fallback for restricted corporate browsers.
 */
export async function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      // Fallback below
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (_) {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

/**
 * Trigger a browser file download.
 */
export function downloadFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generate a compact unique ID with prefix.
 */
export function uid(prefix = 'id') {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${ts}_${rand}`;
}

/**
 * Relative time label in Indonesian (e.g., "Baru saja", "3 jam lalu", "5 hari lalu").
 */
export function timeAgoID(isoStr) {
  if (!isoStr) return 'Belum pernah';
  const diffMs = Date.now() - new Date(isoStr).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Baru saja';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Baru saja';
  if (mins < 60) return `${mins} mnt lalu`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} jam lalu`;
  const days = Math.floor(hrs / 24);
  return `${days} hari lalu`;
}
