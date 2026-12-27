/**
 * JG-GA Holding Command Center — Conflict-Free Document Auto-Numbering Engine
 * Standard format: 001/JG-GA/EXT/XII/2026
 */

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export function toRomanMonth(month1to12) {
  const idx = Number(month1to12) - 1;
  return ROMAN_MONTHS[idx] || 'I';
}

/**
 * Parses sequence integer from a document number like "014/JG-GA/EXT/XII/2026".
 */
export function extractSequence(docNumber) {
  if (!docNumber) return 0;
  const match = String(docNumber).trim().match(/^(\d{1,5})\//);
  return match ? parseInt(match[1], 10) : 0;
}

/**
 * Generates the next conflict-free document number for a given classification & date.
 * Format: {SEQ3}/JG-GA/{TYPE}/{ROMAN_MONTH}/{YEAR}
 * Guarantees uniqueness against all existing documents in the unified store.
 */
export function generateNextDocNumber(existingDocs = [], docType = 'EXT', docDateISO = '') {
  const dateObj = docDateISO ? new Date(`${docDateISO}T00:00:00`) : new Date();
  const year = Number.isNaN(dateObj.getTime()) ? new Date().getFullYear() : dateObj.getFullYear();
  const month = Number.isNaN(dateObj.getTime()) ? (new Date().getMonth() + 1) : (dateObj.getMonth() + 1);
  const roman = toRomanMonth(month);
  const cleanType = String(docType || 'EXT').toUpperCase().replace(/[^A-Z0-9-]/g, '');

  const existingSet = new Set(
    existingDocs.map((d) => String(d.doc_number || '').trim().toUpperCase())
  );

  // Find max sequence within the same year & classification
  let maxSeq = 0;
  for (const doc of existingDocs) {
    const num = String(doc.doc_number || '').trim().toUpperCase();
    const parts = num.split('/');
    // Match either same year+type or fallback to doc_date year & doc_type
    const docYear = parts[4] ? Number(parts[4]) : (doc.doc_date ? Number(String(doc.doc_date).slice(0, 4)) : 0);
    const dType = (parts[2] || doc.doc_type || '').toUpperCase();
    if (docYear === year && dType === cleanType) {
      const seq = extractSequence(num);
      if (seq > maxSeq) maxSeq = seq;
    }
  }

  let candidateSeq = maxSeq + 1;
  let candidate = '';
  do {
    const padded = String(candidateSeq).padStart(3, '0');
    candidate = `${padded}/JG-GA/${cleanType}/${roman}/${year}`;
    candidateSeq += 1;
  } while (existingSet.has(candidate.toUpperCase()));

  return candidate;
}

/**
 * Generates the next Payment Plan code: PP-2026-001
 */
export function generateNextPlanCode(existingPlans = [], refDateISO = '') {
  const year = refDateISO ? String(refDateISO).slice(0, 4) : String(new Date().getFullYear());
  const existingSet = new Set(
    existingPlans.map((p) => String(p.plan_code || '').trim().toUpperCase())
  );

  let maxSeq = 0;
  const regex = new RegExp(`^PP-${year}-(\\d+)$`, 'i');
  for (const plan of existingPlans) {
    const m = String(plan.plan_code || '').trim().match(regex);
    if (m) {
      const seq = parseInt(m[1], 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }

  let next = maxSeq + 1;
  let code = '';
  do {
    code = `PP-${year}-${String(next).padStart(3, '0')}`;
    next += 1;
  } while (existingSet.has(code));

  return code;
}

/**
 * Check if a document number already exists (excluding optional record id).
 */
export function isDuplicateDocNumber(existingDocs, docNumber, excludeId = null) {
  const target = String(docNumber || '').trim().toUpperCase();
  if (!target) return false;
  return existingDocs.some(
    (d) => d.id !== excludeId && String(d.doc_number || '').trim().toUpperCase() === target
  );
}
