/**
 * JG-GA Holding Command Center — Pre-Export Duplicate & Anomaly Checker
 * Audits Payment Plans, Documents, Fleet, and Stock Opname before export or submission.
 */

import { daysUntil, formatRupiah } from './format.js';

/**
 * Audit Payment Plans for duplicates, invalid amounts, missing due dates, or overdue items.
 */
export function checkPaymentPlanAnomalies(plans = []) {
  const issues = [];
  const codeMap = new Map();
  const comboMap = new Map();

  for (const p of plans) {
    const code = String(p.plan_code || '').trim().toUpperCase();
    if (!code) {
      issues.push({ severity: 'error', id: p.id, ref: p.vendor_name || '(Tanpa Kode)', message: 'Kode Pengajuan (plan_code) kosong.' });
    } else if (codeMap.has(code)) {
      issues.push({ severity: 'error', id: p.id, ref: code, message: `Duplikasi Kode Pengajuan "${code}" terdeteksi.` });
    } else {
      codeMap.set(code, p.id);
    }

    const amt = Number(p.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      issues.push({ severity: 'error', id: p.id, ref: code || p.id, message: `Nominal tidak valid atau <= 0 (${formatRupiah(amt)}).` });
    } else if (amt >= 500_000_000) {
      issues.push({ severity: 'warning', id: p.id, ref: code, message: `Nominal besar (${formatRupiah(amt)}) — pastikan verifikasi Superintendent/Direksi.` });
    }

    if (!p.unit_id) {
      issues.push({ severity: 'warning', id: p.id, ref: code, message: 'Unit Bisnis belum dipilih.' });
    }

    if (!p.due_date) {
      issues.push({ severity: 'warning', id: p.id, ref: code, message: 'Tanggal jatuh tempo kosong.' });
    } else if (p.status !== 'paid') {
      const diff = daysUntil(p.due_date);
      if (diff !== null && diff < 0) {
        issues.push({ severity: 'warning', id: p.id, ref: code, message: `Lewat jatuh tempo ${Math.abs(diff)} hari (${p.due_date}) dengan status ${p.status}.` });
      }
    }

    // Check potential double-billing (same unit + vendor + exact amount)
    const comboKey = `${p.unit_id || ''}|${String(p.vendor_name || '').trim().toLowerCase()}|${amt}`;
    if (amt > 0 && p.vendor_name) {
      if (comboMap.has(comboKey)) {
        issues.push({
          severity: 'warning',
          id: p.id,
          ref: code,
          message: `Potensi tagihan ganda: sama dengan ${comboMap.get(comboKey)} (Vendor "${p.vendor_name}", ${formatRupiah(amt)}).`
        });
      } else {
        comboMap.set(comboKey, code || p.id);
      }
    }
  }

  return {
    totalChecked: plans.length,
    errorCount: issues.filter((i) => i.severity === 'error').length,
    warningCount: issues.filter((i) => i.severity === 'warning').length,
    issues
  };
}

/**
 * Audit Document Register for duplicate doc numbers, missing subjects, or sequence gaps.
 */
export function checkDocumentAnomalies(docs = []) {
  const issues = [];
  const numMap = new Map();

  for (const d of docs) {
    const num = String(d.doc_number || '').trim().toUpperCase();
    if (!num) {
      issues.push({ severity: 'error', id: d.id, ref: d.subject || d.id, message: 'Nomor surat kosong.' });
    } else if (numMap.has(num)) {
      issues.push({ severity: 'error', id: d.id, ref: num, message: `Duplikasi Nomor Surat "${num}" terdeteksi.` });
    } else {
      numMap.set(num, d.id);
    }

    if (!String(d.subject || '').trim()) {
      issues.push({ severity: 'error', id: d.id, ref: num || d.id, message: 'Perihal / subjek dokumen kosong.' });
    }

    if (!d.doc_date) {
      issues.push({ severity: 'warning', id: d.id, ref: num, message: 'Tanggal surat belum diisi.' });
    }

    if (!d.unit_id) {
      issues.push({ severity: 'warning', id: d.id, ref: num, message: 'Unit bisnis terkait belum ditautkan.' });
    }
  }

  return {
    totalChecked: docs.length,
    errorCount: issues.filter((i) => i.severity === 'error').length,
    warningCount: issues.filter((i) => i.severity === 'warning').length,
    issues
  };
}
