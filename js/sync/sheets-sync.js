/**
 * JG-GA Holding Command Center — Google Sheets 2-Way Sync Client (v2.5)
 * Connects directly to Google Apps Script Web App attached to:
 * "Sistem Document Control & Log Surat GA" (MASTER_KODE + LOG_SURAT).
 */

import { getSheetsSyncConfig, isSheetsSyncConfigured } from '../config.js';
import { getCollection, upsertRecord } from '../storage.js';

const SHEET_STATUS_TO_APP = {
  terkirim: 'issued',
  selesai: 'issued',
  disetujui: 'issued',
  aktif: 'issued',
  draft: 'draft',
  proses: 'draft',
  'dalam proses': 'draft',
  arsip: 'archived',
  batal: 'cancelled',
  dibatalkan: 'cancelled'
};

const APP_STATUS_TO_SHEET = {
  issued: 'Terkirim',
  draft: 'Proses',
  archived: 'Arsip',
  cancelled: 'Dibatalkan'
};

const CODE_LABELS = {
  NS: 'Surat Umum',
  BA: 'Berita Acara',
  BAST: 'Berita Acara Serah Terima',
  BAP: 'Berita Acara Pemeriksaan',
  BAK: 'Berita Acara Kerusakan',
  MEMO: 'Memo Internal',
  EV: 'Meeting Evaluasi'
};

function mapSheetRowToDoc(row, units) {
  const docNumber = String(row.NOMOR_SURAT || '').trim();
  const sheetLogId = String(row.ID_LOG || '').trim();
  if (!docNumber && !sheetLogId) return null;

  const rawStatus = String(row.STATUS_DOKUMEN || '').trim().toLowerCase();
  const status = SHEET_STATUS_TO_APP[rawStatus] || 'issued';
  const defaultUnit = units.find((u) => u.code === 'JGH') || units[0];
  const deptStr = String(row.DEPT || 'JG-GA').trim();
  const matchedUnit = units.find((u) => u.code === deptStr || deptStr.includes(u.code)) || defaultUnit;

  return {
    id: sheetLogId ? `sheet_${sheetLogId}` : `sheet_${docNumber.replace(/[^a-zA-Z0-9]/g, '_')}`,
    sheet_log_id: sheetLogId,
    doc_number: docNumber,
    doc_type: String(row.KODE || 'NS').trim().toUpperCase(),
    doc_date: String(row.TANGGAL_SURAT || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
    unit_id: matchedUnit ? matchedUnit.id : 'jgh',
    subject: String(row.PERIHAL || '-').trim(),
    recipient: String(row.TUJUAN || '-').trim(),
    pic_name: String(row.PIC || 'Syahrul').trim(),
    status,
    link_file: String(row.LINK_FILE || '').trim(),
    notes: String(row.KETERANGAN || '').trim()
  };
}

function mapDocToSheetRecord(doc) {
  const code = String(doc.doc_type || 'NS').trim().toUpperCase();
  const seqMatch = String(doc.doc_number || '').match(/^(\d+)/);
  return {
    ID_LOG: doc.sheet_log_id || '',
    TANGGAL_SURAT: String(doc.doc_date || '').slice(0, 10),
    KODE: code,
    NAMA_DOKUMEN: CODE_LABELS[code] || code,
    PERIHAL: doc.subject || '-',
    NO_URUT: seqMatch ? parseInt(seqMatch[1], 10) : '',
    DEPT: 'JG-GA',
    NOMOR_SURAT: doc.doc_number || '',
    TUJUAN: doc.recipient || '-',
    PIC: doc.pic_name || 'Syahrul',
    STATUS_DOKUMEN: APP_STATUS_TO_SHEET[doc.status] || 'Terkirim',
    LINK_FILE: doc.link_file || '',
    KETERANGAN: doc.notes || ''
  };
}

/**
 * Pull latest LOG_SURAT rows from Google Sheets into local JG-GA store (idempotent by doc_number / sheet_log_id).
 */
export async function pullDocumentsFromSheets() {
  if (!isSheetsSyncConfigured()) {
    throw new Error('URL Google Apps Script Web App belum diatur. Isi di menu Master Data & Sistem.');
  }
  const { webAppUrl } = getSheetsSyncConfig();
  const res = await fetch(webAppUrl, { method: 'GET', cache: 'no-store' });
  if (!res.ok) throw new Error(`Gagal menghubungi Google Sheets (HTTP ${res.status}).`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Respons Apps Script tidak valid.');

  const units = getCollection('units');
  const existingDocs = getCollection('documents');
  const byNumber = new Map(existingDocs.map((d) => [String(d.doc_number || '').trim(), d]));
  const bySheetId = new Map(existingDocs.filter((d) => d.sheet_log_id).map((d) => [d.sheet_log_id, d]));

  let imported = 0;
  let updated = 0;

  for (const row of (data.logs || [])) {
    const mapped = mapSheetRowToDoc(row, units);
    if (!mapped) continue;
    const existing = (mapped.sheet_log_id && bySheetId.get(mapped.sheet_log_id)) || byNumber.get(mapped.doc_number);
    if (existing) {
      upsertRecord('documents', { ...existing, ...mapped, id: existing.id }, { skipLog: true });
      updated += 1;
    } else {
      upsertRecord('documents', mapped, { skipLog: true });
      imported += 1;
    }
  }

  return {
    spreadsheetName: data.spreadsheetName || 'Sistem Document Control & Log Surat GA',
    totalRemote: (data.logs || []).length,
    imported,
    updated,
    syncedAt: data.syncedAt || new Date().toISOString()
  };
}

/**
 * Push a single document (or all local docs) to Google Sheets LOG_SURAT.
 * Uses text/plain content-type to avoid CORS preflight failures on Apps Script Web Apps.
 */
export async function pushDocumentsToSheets(docsArray = null) {
  if (!isSheetsSyncConfigured()) {
    throw new Error('URL Google Apps Script Web App belum diatur. Isi di menu Master Data & Sistem.');
  }
  const { webAppUrl } = getSheetsSyncConfig();
  const docs = Array.isArray(docsArray) ? docsArray : getCollection('documents');
  if (!docs.length) return { inserted: 0, updated: 0 };

  const payload = {
    action: 'upsert_batch',
    records: docs.map(mapDocToSheetRecord)
  };

  const res = await fetch(webAppUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });

  if (!res.ok) throw new Error(`Gagal mengirim ke Google Sheets (HTTP ${res.status}).`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Gagal menyimpan ke LOG_SURAT.');
  return data;
}

/**
 * Full 2-Way Sync: Push local documents -> Pull latest from Google Sheets.
 */
export async function syncDocumentsTwoWay() {
  const pushRes = await pushDocumentsToSheets();
  const pullRes = await pullDocumentsFromSheets();
  return { pushRes, pullRes };
}
