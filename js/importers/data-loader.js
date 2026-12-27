/**
 * JG-GA Holding Command Center — Smart Excel / CSV / TSV Auto-Mapping Data Loader
 *
 * Reusable across all 5 core modules:
 *   - units, documents, fleet, payment_plans, stock_opname
 *
 * Features:
 * - Reads .xlsx/.xls (SheetJS CDN with graceful fallback), .csv, .tsv, and direct clipboard paste.
 * - Auto-detects delimiter (',', ';', '\t'), Excel sheets, and real header row (skipping corporate titles/blank rows).
 * - Smart Indonesian + English synonym auto-mapping with confidence badges.
 * - Automatic data cleaning (Rp / Indonesian number formats, Excel serial dates & DD/MM/YYYY -> ISO YYYY-MM-DD, unit lookup).
 * - Interactive mapping UI + 10-row validation preview highlighting missing required fields, duplicates, and bad values.
 * - Upsert vs Append import modes + saved mapping profiles in localStorage.
 * - Built-in "Load Sample Template" & downloadable blank CSV template per module.
 */

import {
  esc,
  parseCleanNumber,
  normalizeDateISO,
  buildCSV,
  downloadFile,
  formatRupiah
} from '../utils/format.js';
import {
  getCollection,
  bulkImportRecords,
  resolveUnitId,
  getImportProfiles,
  saveImportProfile,
  getActiveUser
} from '../storage.js';
import { generateNextDocNumber, generateNextPlanCode } from '../utils/numbering.js';

/* ============================================================================
   Module Schemas, Synonyms, Blank Templates & Sample Corporate Data
   ============================================================================ */

export const MODULE_SCHEMAS = {
  units: {
    title: 'Master Unit Bisnis & Departemen',
    collection: 'units',
    matchField: 'code',
    matchLabel: 'Kode Unit (code)',
    fields: [
      { key: 'code', label: 'Kode Unit', required: true, type: 'text', unique: true, synonyms: ['kode', 'code', 'kode unit', 'unit code', 'singkatan', 'inisial'] },
      { key: 'name', label: 'Nama Unit / Entitas', required: true, type: 'text', synonyms: ['nama', 'name', 'unit', 'unit bisnis', 'entitas', 'pt', 'perusahaan', 'nama unit', 'company', 'departemen'] },
      { key: 'category', label: 'Kategori', required: false, type: 'text', defaultVal: 'Holding', synonyms: ['kategori', 'category', 'grup', 'sektor', 'sector', 'jenis', 'tipe'] },
      { key: 'is_active', label: 'Status Aktif', required: false, type: 'boolean', defaultVal: true, synonyms: ['aktif', 'active', 'status', 'is_active'] }
    ],
    sampleRows: [
      ['PT JHONLIN GROUP — DAFTAR UNIT BISNIS TAMBAHAN', '', '', ''],
      ['Diperbarui: 27/12/2026', '', '', ''],
      ['Kode Unit', 'Nama Entitas / PT', 'Sektor / Kategori', 'Status'],
      ['JLOG', 'PT Jhonlin Logistik Mandiri', 'Marine & Aviation', 'Aktif'],
      ['JAGR', 'PT Jhonlin Agri Utama', 'Agro & Plantation', 'Aktif'],
      ['PRV-VLA', 'Private Villa & Guest House', 'Private Department', 'Aktif']
    ]
  },

  documents: {
    title: 'Penomoran Dokumen & Arsip Surat',
    collection: 'documents',
    matchField: 'doc_number',
    matchLabel: 'Nomor Surat (doc_number)',
    fields: [
      { key: 'doc_number', label: 'No. Surat / Dokumen', required: false, type: 'text', unique: true, synonyms: ['no surat', 'no. surat', 'nomor', 'nomor surat', 'doc no', 'doc_number', 'no dokumen', 'ref', 'reference', 'nomor dokumen'] },
      { key: 'unit_id', label: 'Unit Bisnis / Entitas', required: false, type: 'unit', synonyms: ['unit', 'unit bisnis', 'entitas', 'pt', 'perusahaan', 'unit_id', 'divisi', 'departemen'] },
      { key: 'doc_type', label: 'Klasifikasi (INT/EXT/BA/MEMO/ST/SPK)', required: false, type: 'doc_type', defaultVal: 'EXT', synonyms: ['jenis', 'tipe', 'klasifikasi', 'doc_type', 'kategori', 'type', 'jenis surat'] },
      { key: 'subject', label: 'Perihal / Subjek', required: true, type: 'text', synonyms: ['perihal', 'subjek', 'subject', 'judul', 'keterangan', 'tentang', 'uraian', 'deskripsi'] },
      { key: 'recipient', label: 'Tujuan / Penerima', required: false, type: 'text', synonyms: ['tujuan', 'penerima', 'recipient', 'kepada', 'to', 'vendor', 'instansi'] },
      { key: 'pic_name', label: 'PIC / Pembuat', required: false, type: 'text', synonyms: ['pic', 'pic_name', 'pembuat', 'staff', 'officer', 'penanggung jawab', 'oleh'] },
      { key: 'doc_date', label: 'Tanggal Surat', required: false, type: 'date', synonyms: ['tanggal', 'tgl', 'tgl surat', 'tanggal surat', 'date', 'doc_date'] },
      { key: 'status', label: 'Status (draft/issued/archived/cancelled)', required: false, type: 'doc_status', defaultVal: 'issued', synonyms: ['status', 'kondisi', 'tahap'] },
      { key: 'notes', label: 'Catatan', required: false, type: 'text', synonyms: ['catatan', 'notes', 'note', 'ket', 'remarks'] }
    ],
    sampleRows: [
      ['LAPORAN REGISTER SURAT GENERAL AFFAIRS — DESEMBER 2026', '', '', '', '', '', '', ''],
      ['', '', '', '', '', '', '', ''],
      ['No. Surat', 'Entitas / PT', 'Klasifikasi', 'Perihal', 'Kepada / Penerima', 'PIC', 'Tanggal', 'Status'],
      ['003/JG-GA/EXT/XII/2026', 'PT Jhonlin Baratama', 'Eksternal', 'Koordinasi Perizinan Parkir Armada Site Batulicin', 'Dinas Perhubungan Tanah Bumbu', 'Syahrul', '26/12/2026', 'Terbit'],
      ['002/JG-GA/BA/XII/2026', 'PT Jhonlin Lestari', 'Berita Acara', 'Berita Acara Serah Terima Perbaikan Genset Mess', 'CV Karya Teknik Kalimantan', 'Asep Mursalim', '27/12/2026', 'Terbit'],
      ['', 'Lantai 7 Executive Office', 'Memo', 'Pemberitahuan Jadwal General Cleaning Tahun Baru', 'Seluruh PIC Lantai 7', 'Erni Mulia Sari', '28-12-2026', 'Draft']
    ]
  },

  fleet: {
    title: 'Rental Fleet & Administrasi Driver',
    collection: 'fleet',
    matchField: 'plate_number',
    matchLabel: 'Nomor Polisi (plate_number)',
    fields: [
      { key: 'plate_number', label: 'No. Polisi / Plat', required: true, type: 'plate', unique: true, synonyms: ['nopol', 'plat', 'no polisi', 'no. polisi', 'nomor polisi', 'plate', 'plate_number', 'plat nomor'] },
      { key: 'unit_id', label: 'Unit Bisnis Pengguna', required: false, type: 'unit', synonyms: ['unit', 'unit bisnis', 'entitas', 'pt', 'pengguna', 'user', 'unit_id', 'departemen'] },
      { key: 'vehicle_model', label: 'Tipe / Model Kendaraan', required: true, type: 'text', synonyms: ['kendaraan', 'model', 'tipe', 'unit kendaraan', 'vehicle', 'vehicle_model', 'merk', 'jenis mobil', 'mobil'] },
      { key: 'vendor_name', label: 'Vendor / Perusahaan Rental', required: false, type: 'text', synonyms: ['vendor', 'rekanan', 'supplier', 'rental', 'vendor_name', 'pemilik'] },
      { key: 'driver_name', label: 'Nama Driver', required: false, type: 'text', synonyms: ['driver', 'sopir', 'supir', 'pengemudi', 'driver_name', 'nama driver'] },
      { key: 'contract_start', label: 'Mulai Kontrak', required: false, type: 'date', synonyms: ['mulai', 'awal kontrak', 'contract_start', 'tgl mulai', 'start', 'start date'] },
      { key: 'contract_end', label: 'Akhir Kontrak / Jatuh Tempo', required: false, type: 'date', synonyms: ['akhir', 'akhir kontrak', 'jatuh tempo', 'expired', 'contract_end', 'tgl selesai', 'end', 'end date'] },
      { key: 'monthly_cost', label: 'Biaya Sewa / Bulan (Rp)', required: false, type: 'currency', defaultVal: 0, synonyms: ['biaya', 'biaya sewa', 'harga sewa', 'nominal', 'tarif', 'monthly_cost', 'sewa per bulan', 'harga', 'nilai'] },
      { key: 'status', label: 'Status (active/maintenance/inactive)', required: false, type: 'fleet_status', defaultVal: 'active', synonyms: ['status', 'kondisi'] },
      { key: 'notes', label: 'Catatan', required: false, type: 'text', synonyms: ['catatan', 'notes', 'keterangan', 'ket', 'remarks'] }
    ],
    sampleRows: [
      ['REKAP ARMADA SEWA PT JHONLIN GROUP (CONTOH IMPOR EXCEL)', '', '', '', '', '', '', '', ''],
      ['Nopol', 'Entitas / PT', 'Model Kendaraan', 'Vendor Rental', 'Driver', 'Mulai Kontrak', 'Akhir Kontrak', 'Biaya Sewa (Rp)', 'Status'],
      ['DA 4412 JG', 'PT Jhonlin Air Transport', 'Toyota Innova Reborn 2.4 V', 'PT Mitra Armada Nusantara', 'Budi Santoso', '01/03/2026', '28/02/2027', 'Rp 13.500.000', 'Aktif'],
      ['DA 8831 BM', 'PT Jhonlin Batu Mandiri', 'Mitsubishi Pajero Sport 4x4', 'PT Borneo Rental Mandiri', 'Suryadi', '15/01/2026', '15/01/2027', 'Rp 22.000.000,00', 'Aktif'],
      ['DA 6120 JL', 'Rumah Plajau Operations', 'Toyota HiAce Commuter', 'CV Sarana Niaga Kalsel', 'Dony Krisdiyanto', '01/02/2026', '31/01/2027', '16.800.000', 'Perawatan']
    ]
  },

  payment_plans: {
    title: 'Administrasi Payment Plan',
    collection: 'payment_plans',
    matchField: 'plan_code',
    matchLabel: 'Kode Pengajuan (plan_code)',
    fields: [
      { key: 'plan_code', label: 'ID / Kode Pengajuan', required: false, type: 'text', unique: true, synonyms: ['id pengajuan', 'kode', 'plan_code', 'no pengajuan', 'no pp', 'nomor', 'ref', 'kode pp', 'no invoice'] },
      { key: 'unit_id', label: 'Unit Bisnis', required: false, type: 'unit', synonyms: ['unit', 'unit bisnis', 'entitas', 'pt', 'perusahaan', 'unit_id', 'departemen'] },
      { key: 'vendor_name', label: 'Vendor / Penerima', required: true, type: 'text', synonyms: ['vendor', 'rekanan', 'supplier', 'penerima', 'vendor_name', 'nama vendor', 'mitra', 'bayar ke'] },
      { key: 'description', label: 'Deskripsi / Uraian Pembayaran', required: true, type: 'text', synonyms: ['deskripsi', 'uraian', 'keterangan', 'description', 'perihal', 'keperluan', 'item'] },
      { key: 'amount', label: 'Nominal / Jumlah (Rp)', required: true, type: 'currency', synonyms: ['nominal', 'nilai', 'total', 'jumlah', 'jumlah (rp)', 'amount', 'harga', 'tagihan', 'rp', 'total (rp)'] },
      { key: 'due_date', label: 'Tanggal Jatuh Tempo', required: false, type: 'date', synonyms: ['jatuh tempo', 'due date', 'due_date', 'tgl jatuh tempo', 'tanggal', 'deadline', 'batas bayar'] },
      { key: 'status', label: 'Status (draft/submitted/verified/paid)', required: false, type: 'pp_status', defaultVal: 'draft', synonyms: ['status', 'tahap', 'progress', 'kondisi'] },
      { key: 'notes', label: 'Catatan', required: false, type: 'text', synonyms: ['catatan', 'notes', 'remarks', 'ket'] }
    ],
    sampleRows: [
      ['PENGAJUAN PAYMENT PLAN GENERAL AFFAIRS — BATCH AKHIR DESEMBER 2026', '', '', '', '', '', ''],
      ['Sumber: Rekap Excel GA Officer', '', '', '', '', '', ''],
      ['No PP', 'PT / Unit Bisnis', 'Vendor / Rekanan', 'Uraian Tagihan', 'Jumlah (Rp)', 'Jatuh Tempo', 'Status'],
      ['PP-2026-007', 'PT Jhonlin Agro Raya Tbk', 'PT Borneo Rental Mandiri', 'Sewa Hilux 4x4 Operasional Kebun Desember 2026', 'Rp 17.900.000', '31/12/2026', 'Submitted'],
      ['PP-2026-008', 'Rumah Banjar Operations', 'CV Tirta Kalsel Sejahtera', 'Pengadaan Air Bersih & Laundry Linen Desember 2026', 'Rp 9.450.000,00', '03/01/2027', 'Draft'],
      ['', 'Lantai 7 Executive Office', 'PT Sarana ATK Nusantara', 'Pembelian Toner & Kertas Operasional Holding Q1', '12.250.000', '08-01-2027', 'Verified']
    ]
  },

  stock_opname: {
    title: 'Stock Opname & Inventaris Multi-Lokasi',
    collection: 'stock_opname',
    matchField: 'item_code',
    matchLabel: 'Kode Barang (item_code)',
    fields: [
      { key: 'location', label: 'Lokasi Opname', required: true, type: 'text', synonyms: ['lokasi', 'location', 'tempat', 'gudang', 'area', 'site', 'ruangan'] },
      { key: 'item_code', label: 'Kode Barang / SKU', required: false, type: 'text', unique: true, synonyms: ['kode', 'kode barang', 'sku', 'item_code', 'no aset', 'kode aset', 'id barang'] },
      { key: 'item_name', label: 'Nama Barang / Aset', required: true, type: 'text', synonyms: ['nama barang', 'barang', 'item', 'item_name', 'nama aset', 'uraian', 'deskripsi', 'perlengkapan'] },
      { key: 'category', label: 'Kategori', required: false, type: 'text', defaultVal: 'Umum', synonyms: ['kategori', 'category', 'jenis', 'kelompok'] },
      { key: 'system_qty', label: 'Stok Sistem', required: true, type: 'integer', synonyms: ['stok sistem', 'sistem', 'system_qty', 'saldo sistem', 'saldo buku', 'qty sistem', 'book qty'] },
      { key: 'physical_qty', label: 'Stok Fisik / Aktual', required: true, type: 'integer', synonyms: ['stok fisik', 'fisik', 'aktual', 'physical_qty', 'hasil hitung', 'qty fisik', 'actual', 'count'] },
      { key: 'unit_measure', label: 'Satuan (pcs/rim/dus)', required: false, type: 'text', defaultVal: 'pcs', synonyms: ['satuan', 'uom', 'unit_measure', 'unit', 'kemasan'] },
      { key: 'counted_by', label: 'Petugas Hitung', required: false, type: 'text', synonyms: ['petugas', 'counted_by', 'penghitung', 'pic', 'oleh', 'staff'] },
      { key: 'notes', label: 'Catatan Selisih', required: false, type: 'text', synonyms: ['catatan', 'notes', 'keterangan', 'alasan', 'remarks'] }
    ],
    sampleRows: [
      ['FORM HASIL HITUNG FISIK STOCK OPNAME GA — DESEMBER 2026', '', '', '', '', '', '', ''],
      ['Lokasi', 'Kode Barang', 'Nama Barang', 'Kategori', 'Stok Sistem', 'Stok Fisik', 'Satuan', 'Petugas'],
      ['Rumah Plajau', 'GS-PLJ-019', 'Tissue Kotak Facial 250s', 'General Services', '40', '37', 'kotak', 'Evelyn Immanuella'],
      ['Hanggar', 'GS-HGR-012', 'Kopi Arabika Premium (Pack 500g)', 'Hospitality', '15', '15', 'pack', 'Ayuni Pangastuti'],
      ['Lantai 7', 'ATK-LT7-031', 'Binder Clip Joyko No. 200 (Box)', 'ATK', '24', '21', 'box', 'Erni Mulia Sari']
    ]
  }
};

/* ============================================================================
   Parsing Engine (Delimiter Detection, RFC-4180 CSV/TSV, SheetJS, Header Detection)
   ============================================================================ */

export function detectDelimiter(text) {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 15);

  if (lines.length === 0) return ',';
  const candidates = ['\t', ';', ','];
  let bestDelim = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = lines.map((line) => splitDelimitedLine(line, delim).length);
    const multiColLines = counts.filter((c) => c > 1);
    if (multiColLines.length === 0) continue;
    const avg = multiColLines.reduce((a, b) => a + b, 0) / multiColLines.length;
    // Reward consistency of column counts and higher prevalence of multi-column rows
    const modeCount = mostFrequent(multiColLines);
    const consistentLines = multiColLines.filter((c) => c === modeCount).length;
    const score = consistentLines * 3 + avg + (delim === '\t' ? 2 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }
  return bestDelim;
}

function mostFrequent(arr) {
  const freq = {};
  let best = arr[0];
  let max = 0;
  for (const x of arr) {
    freq[x] = (freq[x] || 0) + 1;
    if (freq[x] > max) {
      max = freq[x];
      best = x;
    }
  }
  return best;
}

function splitDelimitedLine(line, delim) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/**
 * Full quote-aware delimited parser returning a 2D array of strings.
 */
export function parseDelimitedText(rawText, forcedDelim = null) {
  const clean = String(rawText || '').replace(/^\uFEFF/, '');
  const delim = forcedDelim || detectDelimiter(clean);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      row.push(cell.trim());
      cell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);

  return { rows, delimiter: delim };
}

/**
 * Automatically detects the real header row (skipping corporate titles, logos, blank rows).
 */
export function detectHeaderRowIndex(matrix, schema) {
  const scanLimit = Math.min(matrix.length, 15);
  if (scanLimit === 0) return 0;

  let bestIdx = 0;
  let bestScore = -Infinity;

  for (let r = 0; r < scanLimit; r += 1) {
    const row = matrix[r] || [];
    const nonEmpty = row.filter((c) => String(c ?? '').trim() !== '');
    if (nonEmpty.length < 2) continue;

    // Count how many cells match known schema synonyms
    let synonymHits = 0;
    let textCells = 0;
    for (const rawCell of nonEmpty) {
      const s = String(rawCell).trim();
      if (Number.isNaN(Number(s.replace(/[.,]/g, '')))) textCells += 1;
      const match = matchHeaderToField(s, schema);
      if (match.fieldKey && match.confidence !== 'none') {
        synonymHits += match.confidence === 'high' ? 5 : 3;
      }
    }

    // Bonus if the next row has similar or matching column width (data row follows header)
    const nextRow = matrix[r + 1] || [];
    const nextNonEmpty = nextRow.filter((c) => String(c ?? '').trim() !== '').length;
    const widthBonus = nextNonEmpty >= Math.max(2, nonEmpty.length - 2) ? 3 : 0;

    const score = synonymHits + textCells * 1.2 + widthBonus - r * 0.15;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }

  return bestIdx;
}

function normalizeHeaderToken(h) {
  return String(h || '')
    .toLowerCase()
    .replace(/\(rp\)|\(idr\)/g, 'rp')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Smart Synonym Matcher (ID & EN) with confidence scoring.
 */
export function matchHeaderToField(rawHeader, schema) {
  const norm = normalizeHeaderToken(rawHeader);
  if (!norm) return { fieldKey: '', confidence: 'none' };

  // Pass 1: Exact match against field key or synonym
  for (const f of schema.fields) {
    if (norm === f.key.replace(/_/g, ' ') || norm === f.key) {
      return { fieldKey: f.key, confidence: 'high' };
    }
    for (const syn of f.synonyms || []) {
      if (norm === normalizeHeaderToken(syn)) {
        return { fieldKey: f.key, confidence: 'high' };
      }
    }
  }

  // Pass 2: Substring / fuzzy token overlap
  let bestField = '';
  let bestScore = 0;
  for (const f of schema.fields) {
    for (const syn of f.synonyms || []) {
      const nSyn = normalizeHeaderToken(syn);
      if (!nSyn) continue;
      if (norm.includes(nSyn) || nSyn.includes(norm)) {
        const score = Math.min(norm.length, nSyn.length) / Math.max(norm.length, nSyn.length);
        if (score > bestScore && score >= 0.45) {
          bestScore = score;
          bestField = f.key;
        }
      }
    }
  }

  if (bestField) {
    return { fieldKey: bestField, confidence: 'fuzzy' };
  }
  return { fieldKey: '', confidence: 'none' };
}

/**
 * Builds auto-mapping array, checking saved localStorage profile first.
 */
function buildInitialMapping(headers, schema, moduleKey, sheetName = 'default') {
  const sig = `${moduleKey}::${sheetName}::${headers.map(normalizeHeaderToken).join('|')}`;
  const profiles = getImportProfiles();
  const savedProfile = profiles[sig];

  const usedFields = new Set();
  const mapping = headers.map((hdr, idx) => {
    if (savedProfile && savedProfile.mapping && savedProfile.mapping[hdr] !== undefined) {
      const target = savedProfile.mapping[hdr];
      if (target) usedFields.add(target);
      return {
        colIndex: idx,
        header: hdr || `Kolom ${idx + 1}`,
        fieldKey: target,
        confidence: target ? 'profile' : 'ignored'
      };
    }

    const res = matchHeaderToField(hdr, schema);
    if (res.fieldKey && !usedFields.has(res.fieldKey)) {
      usedFields.add(res.fieldKey);
      return {
        colIndex: idx,
        header: hdr || `Kolom ${idx + 1}`,
        fieldKey: res.fieldKey,
        confidence: res.confidence
      };
    }
    return {
      colIndex: idx,
      header: hdr || `Kolom ${idx + 1}`,
      fieldKey: '',
      confidence: 'review'
    };
  });

  return { mapping, profileSig: sig, usedSavedProfile: Boolean(savedProfile) };
}

/* ============================================================================
   Value Cleaning & Row Validation Engine
   ============================================================================ */

function cleanFieldValue(rawVal, field, context) {
  const trimmed = rawVal === null || rawVal === undefined ? '' : String(rawVal).trim();

  if (trimmed === '') {
    if (field.defaultVal !== undefined) return { value: field.defaultVal, warn: null, error: null };
    if (field.required) return { value: '', warn: null, error: `${field.label} wajib diisi` };
    return { value: '', warn: null, error: null };
  }

  switch (field.type) {
    case 'currency': {
      const num = parseCleanNumber(rawVal);
      if (Number.isNaN(num)) {
        return { value: 0, warn: null, error: `Nominal tidak valid ("${trimmed}")` };
      }
      if (num < 0) {
        return { value: num, warn: 'Nominal bernilai negatif', error: null };
      }
      return { value: Math.round(num * 100) / 100, warn: null, error: null };
    }

    case 'integer': {
      const num = parseCleanNumber(rawVal);
      if (Number.isNaN(num)) {
        return { value: 0, warn: null, error: `Angka tidak valid ("${trimmed}")` };
      }
      return { value: Math.round(num), warn: null, error: null };
    }

    case 'date': {
      const iso = normalizeDateISO(rawVal);
      if (iso === null) {
        return { value: '', warn: null, error: `Format tanggal tidak dikenali ("${trimmed}")` };
      }
      return { value: iso, warn: null, error: null };
    }

    case 'unit': {
      const resolved = resolveUnitId(trimmed);
      if (!resolved) {
        return { value: '', warn: `Unit "${trimmed}" belum cocok dengan 27+8 master unit`, error: null };
      }
      return { value: resolved, warn: null, error: null };
    }

    case 'plate': {
      return { value: trimmed.toUpperCase().replace(/\s+/g, ' '), warn: null, error: null };
    }

    case 'boolean': {
      const l = trimmed.toLowerCase();
      const val = !['false', '0', 'no', 'tidak', 'nonaktif', 'inactive'].includes(l);
      return { value: val, warn: null, error: null };
    }

    case 'doc_type': {
      const l = trimmed.toLowerCase();
      if (l.includes('int')) return { value: 'INT', warn: null, error: null };
      if (l.includes('eks') || l.includes('ext')) return { value: 'EXT', warn: null, error: null };
      if (l.includes('ba') || l.includes('berita')) return { value: 'BA', warn: null, error: null };
      if (l.includes('memo')) return { value: 'MEMO', warn: null, error: null };
      if (l.includes('tugas') || l === 'st') return { value: 'ST', warn: null, error: null };
      if (l.includes('spk') || l.includes('perjanjian') || l.includes('kontrak')) return { value: 'SPK', warn: null, error: null };
      return { value: trimmed.toUpperCase().slice(0, 6), warn: null, error: null };
    }

    case 'doc_status': {
      const l = trimmed.toLowerCase();
      if (l.includes('draft') || l.includes('konsep')) return { value: 'draft', warn: null, error: null };
      if (l.includes('arsip') || l.includes('archiv')) return { value: 'archived', warn: null, error: null };
      if (l.includes('batal') || l.includes('cancel')) return { value: 'cancelled', warn: null, error: null };
      return { value: 'issued', warn: null, error: null };
    }

    case 'fleet_status': {
      const l = trimmed.toLowerCase();
      if (l.includes('rawat') || l.includes('serv') || l.includes('maint') || l.includes('bengkel')) {
        return { value: 'maintenance', warn: null, error: null };
      }
      if (l.includes('non') || l.includes('inact') || l.includes('selesai') || l.includes('off')) {
        return { value: 'inactive', warn: null, error: null };
      }
      return { value: 'active', warn: null, error: null };
    }

    case 'pp_status': {
      const l = trimmed.toLowerCase();
      if (l.includes('paid') || l.includes('lunas') || l.includes('bayar') || l.includes('selesai')) return { value: 'paid', warn: null, error: null };
      if (l.includes('verif') || l.includes('setuju') || l.includes('approv')) return { value: 'verified', warn: null, error: null };
      if (l.includes('subm') || l.includes('aju') || l.includes('tunggu') || l.includes('pend')) return { value: 'submitted', warn: null, error: null };
      return { value: 'draft', warn: null, error: null };
    }

    default:
      return { value: trimmed, warn: null, error: null };
  }
}

/**
 * Transform & validate all data rows against target schema + existing records.
 */
function transformAndValidate(dataRows, mapping, schema, mode) {
  const existing = getCollection(schema.collection);
  const existingKeys = new Set(
    existing
      .map((r) => String(r[schema.matchField] || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const batchKeys = new Set();
  const activeUser = getActiveUser();

  // Keep running lists for auto-numbering empty doc_number / plan_code
  const tempDocs = schema.collection === 'documents' ? [...existing] : [];
  const tempPlans = schema.collection === 'payment_plans' ? [...existing] : [];

  const results = [];
  let validCount = 0;
  let errorRowCount = 0;
  let warnRowCount = 0;
  let duplicateMatchCount = 0;

  for (let rIdx = 0; rIdx < dataRows.length; rIdx += 1) {
    const rawRow = dataRows[rIdx] || [];
    if (!rawRow.some((c) => String(c ?? '').trim() !== '')) continue;

    const record = {};
    const cellErrors = {};
    const cellWarns = {};

    // Map each schema field
    for (const field of schema.fields) {
      const mapEntry = mapping.find((m) => m.fieldKey === field.key);
      const rawVal = mapEntry ? rawRow[mapEntry.colIndex] : '';
      const cleaned = cleanFieldValue(rawVal, field, { schema });
      record[field.key] = cleaned.value;
      if (cleaned.error) cellErrors[field.key] = cleaned.error;
      if (cleaned.warn) cellWarns[field.key] = cleaned.warn;
    }

    // Module-specific smart defaults
    if (schema.collection === 'documents') {
      if (!record.doc_date) record.doc_date = new Date().toISOString().slice(0, 10);
      if (!record.pic_name) record.pic_name = activeUser.name;
      if (!record.doc_number) {
        record.doc_number = generateNextDocNumber(tempDocs, record.doc_type || 'EXT', record.doc_date);
        cellWarns.doc_number = 'Auto-generated';
      }
      tempDocs.push({ doc_number: record.doc_number, doc_type: record.doc_type, doc_date: record.doc_date });
    } else if (schema.collection === 'payment_plans') {
      if (!record.plan_code) {
        record.plan_code = generateNextPlanCode(tempPlans, record.due_date);
        cellWarns.plan_code = 'Auto-generated';
      }
      tempPlans.push({ plan_code: record.plan_code });
    } else if (schema.collection === 'stock_opname') {
      if (!record.counted_by) record.counted_by = activeUser.name;
      record.counted_at = new Date().toISOString();
      record.status = 'pending'; // Never auto-verify or auto-allocate!
    }

    // Duplicate & key checks
    const matchVal = String(record[schema.matchField] || '').trim().toLowerCase();
    let isExistingMatch = false;
    if (matchVal) {
      if (batchKeys.has(matchVal)) {
        cellErrors[schema.matchField] = `Duplikat di dalam file (${record[schema.matchField]})`;
      } else {
        batchKeys.add(matchVal);
      }

      if (existingKeys.has(matchVal)) {
        isExistingMatch = true;
        duplicateMatchCount += 1;
        if (mode === 'append') {
          cellWarns[schema.matchField] = `Sudah ada di database (Mode Append akan menambah baris baru)`;
        } else {
          cellWarns[schema.matchField] = `Akan memperbarui data existing (Upsert)`;
        }
      }
    }

    const hasError = Object.keys(cellErrors).length > 0;
    const hasWarn = Object.keys(cellWarns).length > 0;
    if (hasError) errorRowCount += 1;
    else validCount += 1;
    if (hasWarn) warnRowCount += 1;

    results.push({
      rowNumber: rIdx + 1,
      record,
      cellErrors,
      cellWarns,
      hasError,
      isExistingMatch
    });
  }

  return {
    rows: results,
    validCount,
    errorRowCount,
    warnRowCount,
    duplicateMatchCount
  };
}

/* ============================================================================
   Interactive Smart Data Loader Modal UI
   ============================================================================ */

export function openSmartDataLoader(moduleKey, { onComplete, openModal, closeModal, showToast }) {
  const schema = MODULE_SCHEMAS[moduleKey];
  if (!schema) {
    showToast(`Skema impor untuk modul "${moduleKey}" tidak ditemukan.`, 'danger');
    return;
  }

  // Local wizard state
  const wiz = {
    sourceTab: 'file', // 'file' | 'paste'
    sourceLabel: '',
    workbook: null,
    sheetNames: [],
    activeSheet: '',
    rawMatrix: [],
    delimiter: ',',
    headerRowIndex: 0,
    mapping: [],
    profileSig: '',
    usedSavedProfile: false,
    mode: 'upsert', // 'upsert' | 'append'
    skipInvalid: true
  };

  function loadMatrix(matrix, { sheetName = 'default', sourceLabel = 'Clipboard', delimiter = null } = {}) {
    wiz.rawMatrix = matrix;
    wiz.activeSheet = sheetName;
    wiz.sourceLabel = sourceLabel;
    if (delimiter) wiz.delimiter = delimiter;
    wiz.headerRowIndex = detectHeaderRowIndex(matrix, schema);
    recomputeMapping();
    render();
  }

  function recomputeMapping() {
    const hdrRow = (wiz.rawMatrix[wiz.headerRowIndex] || []).map((c, idx) => String(c ?? '').trim() || `Kolom ${idx + 1}`);
    const built = buildInitialMapping(hdrRow, schema, moduleKey, wiz.activeSheet || 'default');
    wiz.mapping = built.mapping;
    wiz.profileSig = built.profileSig;
    wiz.usedSavedProfile = built.usedSavedProfile;
  }

  function handleFileUpload(file) {
    if (!file) return;
    const name = file.name || 'file';
    const ext = name.split('.').pop().toLowerCase();

    if (ext === 'xlsx' || ext === 'xls') {
      if (typeof window.XLSX === 'undefined') {
        showToast('Library SheetJS sedang offline. Silakan copy-paste langsung dari Excel ke tab "Tempel dari Excel" atau simpan sebagai .CSV.', 'warning');
        wiz.sourceTab = 'paste';
        render();
        return;
      }
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const wb = window.XLSX.read(data, { type: 'array', cellDates: false });
          wiz.workbook = wb;
          wiz.sheetNames = wb.SheetNames || [];
          const firstSheet = wiz.sheetNames[0];
          const ws = wb.Sheets[firstSheet];
          const matrix = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
          loadMatrix(matrix, { sheetName: firstSheet, sourceLabel: name });
        } catch (err) {
          showToast(`Gagal membaca file Excel: ${err.message}`, 'danger');
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        const text = String(e.target.result || '');
        const parsed = parseDelimitedText(text);
        wiz.workbook = null;
        wiz.sheetNames = [];
        loadMatrix(parsed.rows, { sheetName: 'csv', sourceLabel: name, delimiter: parsed.delimiter });
      };
      reader.readAsText(file, 'UTF-8');
    }
  }

  function switchExcelSheet(sheetName) {
    if (!wiz.workbook || !wiz.workbook.Sheets[sheetName]) return;
    const ws = wiz.workbook.Sheets[sheetName];
    const matrix = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
    loadMatrix(matrix, { sheetName, sourceLabel: wiz.sourceLabel });
  }

  function downloadBlankTemplate() {
    const headers = schema.fields.map((f) => f.label);
    const csv = buildCSV(headers, []);
    downloadFile(`template-${moduleKey}-jg-ga.csv`, csv, 'text/csv;charset=utf-8');
    showToast(`Template kosong CSV untuk ${schema.title} berhasil diunduh.`, 'success');
  }

  function loadSampleData() {
    wiz.workbook = null;
    wiz.sheetNames = [];
    loadMatrix(schema.sampleRows.map((r) => [...r]), {
      sheetName: 'sample_template',
      sourceLabel: `Contoh Laporan ${schema.title}`
    });
    showToast('Contoh laporan Excel/CSV dimuat! Header otomatis terdeteksi melewati judul laporan.', 'success');
  }

  function render() {
    const hasData = wiz.rawMatrix.length > 0;
    const dataRows = hasData ? wiz.rawMatrix.slice(wiz.headerRowIndex + 1) : [];
    const validation = hasData ? transformAndValidate(dataRows, wiz.mapping, schema, wiz.mode) : null;
    const mappedFields = schema.fields.filter((f) => wiz.mapping.some((m) => m.fieldKey === f.key) || f.required);

    const delimLabel = wiz.delimiter === '\t' ? 'Tab (TSV)' : wiz.delimiter === ';' ? 'Titik Koma (;)' : 'Koma (,)';

    const bodyHtml = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn ${wiz.sourceTab === 'file' ? 'btn-primary' : 'btn-secondary'} btn-sm" id="sdlTabFile">Unggah File (.xlsx / .csv / .tsv)</button>
          <button type="button" class="btn ${wiz.sourceTab === 'paste' ? 'btn-primary' : 'btn-secondary'} btn-sm" id="sdlTabPaste">Tempel dari Excel / Sheets</button>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" id="sdlLoadSample">Muat Contoh Data (Sample)</button>
          <button type="button" class="btn btn-secondary btn-sm" id="sdlDownloadTpl">Unduh Template .CSV</button>
        </div>
      </div>

      ${wiz.sourceTab === 'file' ? `
        <div class="dropzone" id="sdlDropzone">
          <input type="file" id="sdlFileInput" accept=".xlsx,.xls,.csv,.tsv,.txt" style="display:none;" />
          <div style="font-weight:700;font-size:14.5px;color:var(--text-primary);margin-bottom:4px;">
            Tarik & letakkan file Excel / CSV / TSV di sini, atau klik untuk memilih file
          </div>
          <div style="font-size:12.5px;color:var(--text-muted);">
            Mendukung <code>.xlsx</code>, <code>.xls</code>, <code>.csv</code>, <code>.tsv</code> · Deteksi otomatis baris header, mata uang Rp, dan format tanggal Excel
          </div>
          ${wiz.sourceLabel ? `<div style="margin-top:10px;"><span class="badge badge-info">Sumber aktif: ${esc(wiz.sourceLabel)} (${wiz.rawMatrix.length} baris mentah)</span></div>` : ''}
        </div>
      ` : `
        <div class="form-group" style="margin-bottom:12px;">
          <label class="form-label">Salin tabel langsung dari Microsoft Excel atau Google Sheets lalu tempel (Ctrl+V) di bawah ini:</label>
          <textarea id="sdlPasteArea" class="textarea mono" rows="5" placeholder="Contoh:\nNo. Surat\tUnit\tPerihal\tTanggal\n005/JG-GA/EXT/XII/2026\tPT Jhonlin Baratama\tUndangan Rapat\t27/12/2026"></textarea>
          <div style="display:flex;justify-content:flex-end;margin-top:6px;">
            <button type="button" class="btn btn-accent btn-sm" id="sdlParsePasteBtn">Analisis & Petakan Kolom</button>
          </div>
        </div>
      `}

      ${hasData ? `
        <!-- Auto-Detection Control Bar -->
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin:16px 0 12px;padding:12px 14px;background:var(--bg-surface-subtle);border:1px solid var(--border-subtle);border-radius:var(--radius-sm);">
          ${wiz.sheetNames.length > 1 ? `
            <div style="display:flex;align-items:center;gap:6px;">
              <label class="form-label" style="margin:0;">Sheet Excel:</label>
              <select id="sdlSheetSelect" class="select select-sm">
                ${wiz.sheetNames.map((s) => `<option value="${esc(s)}" ${s === wiz.activeSheet ? 'selected' : ''}>${esc(s)}</option>`).join('')}
              </select>
            </div>
          ` : ''}

          <div style="display:flex;align-items:center;gap:6px;">
            <label class="form-label" style="margin:0;">Baris Header:</label>
            <select id="sdlHeaderRowSelect" class="select select-sm">
              ${wiz.rawMatrix.slice(0, Math.min(15, wiz.rawMatrix.length)).map((row, idx) => {
                const preview = row.filter((c) => String(c ?? '').trim() !== '').slice(0, 3).join(' | ').slice(0, 48);
                return `<option value="${idx}" ${idx === wiz.headerRowIndex ? 'selected' : ''}>Baris ${idx + 1}: ${esc(preview || '(kosong)')}</option>`;
              }).join('')}
            </select>
          </div>

          ${!wiz.workbook ? `<span class="badge badge-neutral badge-no-dot">Pemisah: ${delimLabel}</span>` : ''}
          ${wiz.usedSavedProfile ? `<span class="badge badge-success">Profil Mapping Tersimpan Diterapkan</span>` : ''}
          <span class="badge badge-info badge-no-dot" style="margin-left:auto;">${validation.rows.length} baris data terdeteksi</span>
        </div>

        <!-- Column Mapping Grid -->
        <div style="margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;">
          <strong style="font-size:13.5px;">1. Pemetaan Kolom Otomatis (Auto-Mapping)</strong>
          <span class="text-muted" style="font-size:12px;">Kolom bertanda * wajib terpetakan</span>
        </div>
        <div class="mapping-grid">
          ${wiz.mapping.map((m, idx) => {
            const sampleCell = (dataRows[0] && dataRows[0][m.colIndex] !== undefined) ? String(dataRows[0][m.colIndex]).trim() : '—';
            const badgeHtml =
              m.confidence === 'profile' ? '<span class="badge badge-success">Profil</span>' :
              m.confidence === 'high' ? '<span class="badge badge-success">Auto-Matched</span>' :
              m.confidence === 'fuzzy' ? '<span class="badge badge-info">Auto (Fuzzy)</span>' :
              m.fieldKey ? '<span class="badge badge-info">Manual</span>' :
              '<span class="badge badge-warning">Perlu Review</span>';
            const cardClass = m.fieldKey ? 'matched' : 'needs-review';
            return `
              <div class="mapping-card ${cardClass}">
                <div class="mapping-source">
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(m.header)}">${esc(m.header)}</span>
                  ${badgeHtml}
                </div>
                <div class="mapping-sample" title="${esc(sampleCell)}">Contoh: ${esc(sampleCell || '—')}</div>
                <select class="select select-sm sdl-map-select" data-map-idx="${idx}">
                  <option value="">— Abaikan Kolom Ini —</option>
                  ${schema.fields.map((f) => `<option value="${f.key}" ${m.fieldKey === f.key ? 'selected' : ''}>${esc(f.label)}${f.required ? ' *' : ''}</option>`).join('')}
                </select>
              </div>
            `;
          }).join('')}
        </div>

        <!-- Import Mode Selection -->
        <div style="margin-bottom:8px;"><strong style="font-size:13.5px;">2. Mode Impor Data</strong></div>
        <div class="mode-toggle-group" style="margin-bottom:16px;">
          <label class="mode-option ${wiz.mode === 'upsert' ? 'selected' : ''}">
            <input type="radio" name="sdlMode" value="upsert" ${wiz.mode === 'upsert' ? 'checked' : ''} />
            <div>
              <div class="fw-700" style="font-size:13px;">Upsert (Perbarui + Tambah Baru)</div>
              <div style="font-size:12px;color:var(--text-muted);">Mencocokkan berdasarkan <strong>${esc(schema.matchLabel)}</strong>; perbarui jika sudah ada, tambah jika baru.</div>
            </div>
          </label>
          <label class="mode-option ${wiz.mode === 'append' ? 'selected' : ''}">
            <input type="radio" name="sdlMode" value="append" ${wiz.mode === 'append' ? 'checked' : ''} />
            <div>
              <div class="fw-700" style="font-size:13px;">Append (Tambah Semua Sebagai Baru)</div>
              <div style="font-size:12px;color:var(--text-muted);">Semua baris valid dimasukkan sebagai catatan baru tanpa menimpa data lama.</div>
            </div>
          </label>
        </div>

        <!-- Validation Summary + 10-Row Preview -->
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
          <strong style="font-size:13.5px;">3. Pratinjau Validasi (Menampilkan maks. 10 dari ${validation.rows.length} baris)</strong>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <span class="badge badge-success">${validation.validCount} Valid</span>
            ${validation.errorRowCount > 0 ? `<span class="badge badge-danger">${validation.errorRowCount} Error</span>` : ''}
            ${validation.duplicateMatchCount > 0 ? `<span class="badge badge-warning">${validation.duplicateMatchCount} Cocok dgn DB</span>` : ''}
          </div>
        </div>

        ${validation.errorRowCount > 0 ? `
          <div class="alert-box warning" style="margin-bottom:10px;">
            <div>
              <strong>Ditemukan ${validation.errorRowCount} baris dengan kesalahan validasi</strong> (disorot merah di bawah).
              <label style="display:inline-flex;align-items:center;gap:6px;margin-left:10px;cursor:pointer;">
                <input type="checkbox" id="sdlSkipInvalid" ${wiz.skipInvalid ? 'checked' : ''} />
                <span>Lewati baris error dan impor ${validation.validCount} baris valid saja</span>
              </label>
            </div>
          </div>
        ` : ''}

        <div class="table-wrap" style="border:1px solid var(--border-subtle);border-radius:var(--radius-sm);max-height:290px;">
          <table class="data-table">
            <thead>
              <tr>
                <th>#</th>
                ${mappedFields.map((f) => `<th>${esc(f.label)}${f.required ? ' *' : ''}</th>`).join('')}
                <th>Status Validasi</th>
              </tr>
            </thead>
            <tbody>
              ${validation.rows.slice(0, 10).map((r) => `
                <tr>
                  <td class="mono text-muted">${r.rowNumber}</td>
                  ${mappedFields.map((f) => {
                    const err = r.cellErrors[f.key];
                    const warn = r.cellWarns[f.key];
                    const val = r.record[f.key];
                    const formatted = f.type === 'currency' ? formatRupiah(val) : String(val ?? '—');
                    const cls = err ? 'preview-cell-error' : (warn ? 'preview-cell-warn' : '');
                    const title = err || warn || '';
                    return `<td class="${cls} ${f.type === 'currency' || f.type === 'integer' ? 'tabular-nums text-right' : ''}" title="${esc(title)}">
                      ${esc(formatted || '—')}
                      ${err ? `<div style="font-size:10.5px;">${esc(err)}</div>` : ''}
                      ${!err && warn ? `<div style="font-size:10.5px;">${esc(warn)}</div>` : ''}
                    </td>`;
                  }).join('')}
                  <td>
                    ${r.hasError
                      ? '<span class="badge badge-danger">Error</span>'
                      : r.isExistingMatch && wiz.mode === 'upsert'
                        ? '<span class="badge badge-info">Update</span>'
                        : '<span class="badge badge-success">Baru</span>'
                    }
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : ''}
    `;

    const canCommit = Boolean(
      hasData &&
      validation &&
      validation.validCount > 0 &&
      (validation.errorRowCount === 0 || wiz.skipInvalid)
    );

    const footerHtml = `
      <span style="margin-right:auto;font-size:12px;color:var(--text-muted);">
        Profil mapping akan disimpan otomatis untuk laporan berulang berikutnya.
      </span>
      <button type="button" class="btn btn-secondary" id="sdlCancelBtn">Batal</button>
      <button type="button" class="btn btn-primary" id="sdlConfirmBtn" ${canCommit ? '' : 'disabled'}>
        Impor ${validation ? validation.validCount : 0} Baris Valid (${wiz.mode === 'upsert' ? 'Upsert' : 'Append'})
      </button>
    `;

    openModal({
      title: `Smart Data Loader — ${schema.title}`,
      size: 'xl',
      bodyHtml,
      footerHtml
    });

    // Wire events
    document.getElementById('sdlTabFile')?.addEventListener('click', () => { wiz.sourceTab = 'file'; render(); });
    document.getElementById('sdlTabPaste')?.addEventListener('click', () => { wiz.sourceTab = 'paste'; render(); });
    document.getElementById('sdlLoadSample')?.addEventListener('click', loadSampleData);
    document.getElementById('sdlDownloadTpl')?.addEventListener('click', downloadBlankTemplate);
    document.getElementById('sdlCancelBtn')?.addEventListener('click', closeModal);

    // Dropzone & File Input
    const dz = document.getElementById('sdlDropzone');
    const fi = document.getElementById('sdlFileInput');
    if (dz && fi) {
      dz.addEventListener('click', () => fi.click());
      fi.addEventListener('change', () => {
        if (fi.files && fi.files[0]) handleFileUpload(fi.files[0]);
      });
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('drag-over'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('drag-over');
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
          handleFileUpload(e.dataTransfer.files[0]);
        }
      });
    }

    // Paste handler
    document.getElementById('sdlParsePasteBtn')?.addEventListener('click', () => {
      const text = document.getElementById('sdlPasteArea')?.value || '';
      if (!text.trim()) {
        showToast('Silakan tempel data tabel terlebih dahulu.', 'warning');
        return;
      }
      const parsed = parseDelimitedText(text);
      wiz.workbook = null;
      wiz.sheetNames = [];
      loadMatrix(parsed.rows, { sheetName: 'clipboard', sourceLabel: 'Tempel Clipboard Excel/Sheets', delimiter: parsed.delimiter });
    });

    // Sheet selector
    document.getElementById('sdlSheetSelect')?.addEventListener('change', (e) => {
      switchExcelSheet(e.target.value);
    });

    // Header row override
    document.getElementById('sdlHeaderRowSelect')?.addEventListener('change', (e) => {
      wiz.headerRowIndex = Number(e.target.value) || 0;
      recomputeMapping();
      render();
    });

    // Column mapping selects
    document.querySelectorAll('.sdl-map-select').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const idx = Number(sel.dataset.mapIdx);
        const val = e.target.value;
        // Clear duplicate assignment to same target field
        if (val) {
          wiz.mapping.forEach((m, i) => {
            if (i !== idx && m.fieldKey === val) {
              m.fieldKey = '';
              m.confidence = 'review';
            }
          });
        }
        wiz.mapping[idx].fieldKey = val;
        wiz.mapping[idx].confidence = val ? 'manual' : 'review';
        render();
      });
    });

    // Import mode radios
    document.querySelectorAll('input[name="sdlMode"]').forEach((rad) => {
      rad.addEventListener('change', (e) => {
        wiz.mode = e.target.value;
        render();
      });
    });

    // Skip invalid checkbox
    document.getElementById('sdlSkipInvalid')?.addEventListener('change', (e) => {
      wiz.skipInvalid = e.target.checked;
      render();
    });

    // Confirm import
    document.getElementById('sdlConfirmBtn')?.addEventListener('click', () => {
      if (!validation) return;
      const toImport = validation.rows.filter((r) => !r.hasError).map((r) => r.record);
      if (toImport.length === 0) {
        showToast('Tidak ada baris valid untuk diimpor.', 'warning');
        return;
      }

      // Save mapping profile for recurring corporate Excel reports
      if (wiz.profileSig) {
        const mapObj = {};
        wiz.mapping.forEach((m) => { mapObj[m.header] = m.fieldKey; });
        saveImportProfile(wiz.profileSig, mapObj);
      }

      const res = bulkImportRecords(schema.collection, toImport, {
        mode: wiz.mode,
        matchField: schema.matchField,
        sourceLabel: wiz.sourceLabel || 'Smart Loader'
      });

      closeModal();
      showToast(`Impor berhasil: ${res.inserted} baru, ${res.updated} diperbarui ke ${schema.title}.`, 'success');
      if (typeof onComplete === 'function') onComplete(res);
    });
  }

  render();
}
