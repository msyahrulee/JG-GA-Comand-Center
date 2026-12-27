/**
 * JG-GA Holding Command Center — Module 2: Document Auto-Numbering & Archive
 * Conflict-free sequence generator (001/JG-GA/EXT/XII/2026), classification tags,
 * status tracking, duplicate & anomaly checker, Smart Import, printable register, and Salin TSV.
 */

import {
  getCollection,
  upsertRecord,
  deleteRecord,
  getUnitShort,
  getUnitLabel,
  getActiveUser
} from '../storage.js';
import { DOC_TYPES } from '../config.js';
import {
  esc,
  formatDateID,
  todayISO,
  buildTSV,
  copyToClipboard
} from '../utils/format.js';
import { generateNextDocNumber, isDuplicateDocNumber } from '../utils/numbering.js';
import { checkDocumentAnomalies } from '../utils/anomaly.js';

let searchQ = '';
let filterUnit = 'all';
let filterType = 'all';
let filterStatus = 'all';

const STATUS_META = {
  draft: { label: 'Draft', cls: 'badge-neutral' },
  issued: { label: 'Terbit', cls: 'badge-success' },
  archived: { label: 'Arsip', cls: 'badge-info' },
  cancelled: { label: 'Batal', cls: 'badge-danger' }
};

function openDocModal(existingDoc, ctx) {
  const units = getCollection('units');
  const allDocs = getCollection('documents');
  const activeUser = getActiveUser();
  const isEdit = Boolean(existingDoc);
  const initType = existingDoc?.doc_type || 'EXT';
  const initDate = existingDoc?.doc_date || todayISO();
  const autoNum = isEdit ? existingDoc.doc_number : generateNextDocNumber(allDocs, initType, initDate);

  const bodyHtml = `
    <form id="docForm" class="form-grid">
      <div class="form-group">
        <label class="form-label">Klasifikasi Dokumen <span class="req">*</span></label>
        <select id="docType" class="select" required>
          ${DOC_TYPES.map((t) => `<option value="${t.code}" ${initType === t.code ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Tanggal Surat <span class="req">*</span></label>
        <input type="date" id="docDate" class="input" value="${esc(initDate)}" required />
      </div>
      <div class="form-group full">
        <label class="form-label">Nomor Surat Otomatis (Conflict-Free) <span class="req">*</span></label>
        <div style="display:flex;gap:8px;">
          <input type="text" id="docNumber" class="input mono" style="flex:1;font-weight:700;" value="${esc(autoNum)}" required />
          <button type="button" class="btn btn-secondary btn-sm" id="docRegenBtn" title="Generate ulang nomor urut berikutnya">Generate Ulang</button>
        </div>
        <span class="form-hint" id="docNumHint">Format standar: 001/JG-GA/EXT/XII/2026 · Validasi anti-duplikat aktif.</span>
      </div>
      <div class="form-group">
        <label class="form-label">Unit Bisnis / Departemen</label>
        <select id="docUnit" class="select">
          <option value="">— Pilih Unit Bisnis —</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${existingDoc?.unit_id === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Status Dokumen</label>
        <select id="docStatus" class="select">
          <option value="issued" ${(existingDoc?.status || 'issued') === 'issued' ? 'selected' : ''}>Terbit (Issued)</option>
          <option value="draft" ${existingDoc?.status === 'draft' ? 'selected' : ''}>Draft / Konsep</option>
          <option value="archived" ${existingDoc?.status === 'archived' ? 'selected' : ''}>Arsip (Archived)</option>
          <option value="cancelled" ${existingDoc?.status === 'cancelled' ? 'selected' : ''}>Dibatalkan (Cancelled)</option>
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label">Perihal / Subjek Dokumen <span class="req">*</span></label>
        <input type="text" id="docSubject" class="input" value="${esc(existingDoc?.subject || '')}" placeholder="Contoh: Perpanjangan Kontrak Sewa Kendaraan Operasional..." required />
      </div>
      <div class="form-group">
        <label class="form-label">Tujuan / Penerima</label>
        <input type="text" id="docRecipient" class="input" value="${esc(existingDoc?.recipient || '')}" placeholder="Nama vendor / instansi / PIC" />
      </div>
      <div class="form-group">
        <label class="form-label">PIC Pembuat</label>
        <input type="text" id="docPic" class="input" value="${esc(existingDoc?.pic_name || activeUser.name)}" />
      </div>
      <div class="form-group full">
        <label class="form-label">Catatan Tambahan</label>
        <textarea id="docNotes" class="textarea" rows="2" placeholder="Nomor referensi terkait, lampiran, atau instruksi...">${esc(existingDoc?.notes || '')}</textarea>
      </div>
    </form>
  `;

  ctx.openModal({
    title: isEdit ? `Edit Dokumen — ${existingDoc.doc_number}` : 'Buat Nomor Dokumen Baru (Auto-Numbering)',
    bodyHtml,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="docCancelBtn">Batal</button>
      <button type="submit" form="docForm" class="btn btn-primary">${isEdit ? 'Simpan Perubahan' : 'Terbitkan & Simpan'}</button>
    `
  });

  const typeEl = document.getElementById('docType');
  const dateEl = document.getElementById('docDate');
  const numEl = document.getElementById('docNumber');
  const hintEl = document.getElementById('docNumHint');

  const refreshAutoNumber = () => {
    numEl.value = generateNextDocNumber(allDocs, typeEl.value, dateEl.value);
    checkDupLive();
  };

  const checkDupLive = () => {
    const dup = isDuplicateDocNumber(allDocs, numEl.value, existingDoc?.id || null);
    if (dup) {
      hintEl.textContent = 'PERINGATAN: Nomor surat ini sudah terdaftar! Gunakan tombol Generate Ulang.';
      hintEl.style.color = 'var(--danger-text)';
    } else {
      hintEl.textContent = 'Nomor surat unik dan siap diterbitkan.';
      hintEl.style.color = 'var(--success-text)';
    }
  };

  if (!isEdit) {
    typeEl.addEventListener('change', refreshAutoNumber);
    dateEl.addEventListener('change', refreshAutoNumber);
  }
  numEl.addEventListener('input', checkDupLive);
  document.getElementById('docRegenBtn')?.addEventListener('click', refreshAutoNumber);
  document.getElementById('docCancelBtn')?.addEventListener('click', ctx.closeModal);

  document.getElementById('docForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const docNum = numEl.value.trim();
    if (isDuplicateDocNumber(allDocs, docNum, existingDoc?.id || null)) {
      ctx.showToast(`Nomor surat "${docNum}" sudah digunakan. Klik Generate Ulang.`, 'danger');
      return;
    }

    const payload = {
      id: existingDoc?.id,
      doc_number: docNum,
      doc_type: typeEl.value,
      doc_date: dateEl.value,
      unit_id: document.getElementById('docUnit').value,
      status: document.getElementById('docStatus').value,
      subject: document.getElementById('docSubject').value.trim(),
      recipient: document.getElementById('docRecipient').value.trim(),
      pic_name: document.getElementById('docPic').value.trim(),
      notes: document.getElementById('docNotes').value.trim()
    };

    upsertRecord('documents', payload, {
      logSummary: `${isEdit ? 'Perbarui' : 'Terbitkan'} surat ${payload.doc_number}: ${payload.subject}`
    });
    ctx.closeModal();
    ctx.showToast(`Dokumen ${payload.doc_number} berhasil disimpan.`, 'success');
    ctx.rerender();
  });
}

function openAnomalyModal(docs, ctx) {
  const report = checkDocumentAnomalies(docs);
  ctx.openModal({
    title: 'Pemeriksa Duplikasi & Anomali Register Dokumen',
    size: 'lg',
    bodyHtml: `
      <div style="display:flex;gap:10px;margin-bottom:14px;flex-wrap:wrap;">
        <span class="badge badge-neutral">${report.totalChecked} Dokumen Diperiksa</span>
        <span class="badge ${report.errorCount > 0 ? 'badge-danger' : 'badge-success'}">${report.errorCount} Error Kritis</span>
        <span class="badge ${report.warningCount > 0 ? 'badge-warning' : 'badge-success'}">${report.warningCount} Peringatan</span>
      </div>
      ${report.issues.length === 0
        ? `<div class="alert-box success"><strong>Register bersih!</strong> Tidak ditemukan duplikasi nomor surat atau kolom wajib kosong. Siap diekspor ke Excel/TSV.</div>`
        : `<div class="table-wrap" style="border:1px solid var(--border-subtle);border-radius:var(--radius-sm);">
            <table class="data-table">
              <thead><tr><th>Tingkat</th><th>Referensi</th><th>Temuan Audit</th></tr></thead>
              <tbody>
                ${report.issues.map((i) => `
                  <tr>
                    <td><span class="badge ${i.severity === 'error' ? 'badge-danger' : 'badge-warning'}">${i.severity === 'error' ? 'Error' : 'Peringatan'}</span></td>
                    <td class="mono fw-600">${esc(i.ref)}</td>
                    <td>${esc(i.message)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>`
      }
    `,
    footerHtml: `<button class="btn btn-primary" id="closeAnomBtn">Tutup</button>`
  });
  document.getElementById('closeAnomBtn')?.addEventListener('click', ctx.closeModal);
}

export function renderDocuments(container, ctx) {
  const units = getCollection('units');
  const allDocs = getCollection('documents').sort((a, b) => String(b.doc_date || '').localeCompare(String(a.doc_date || '')));

  const filtered = allDocs.filter((d) => {
    if (filterUnit !== 'all' && d.unit_id !== filterUnit) return false;
    if (filterType !== 'all' && d.doc_type !== filterType) return false;
    if (filterStatus !== 'all' && d.status !== filterStatus) return false;
    if (searchQ) {
      const hay = `${d.doc_number} ${d.subject} ${d.recipient} ${d.pic_name} ${getUnitLabel(d.unit_id)}`.toLowerCase();
      if (!hay.includes(searchQ.toLowerCase())) return false;
    }
    return true;
  });

  const nextPreview = generateNextDocNumber(allDocs, filterType === 'all' ? 'EXT' : filterType, todayISO());

  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Penomoran Dokumen &amp; Arsip Surat</h1>
        <p class="page-subtitle">Generator nomor surat anti-duplikasi lintas 27 unit bisnis · Nomor berikutnya: <strong class="mono">${esc(nextPreview)}</strong></p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary btn-sm" id="docAnomalyBtn">Cek Duplikat</button>
        <button class="btn btn-secondary btn-sm" id="docImportBtn">Impor Excel / CSV</button>
        <button class="btn btn-secondary btn-sm" id="docCopyTsvBtn">Salin TSV</button>
        <button class="btn btn-secondary btn-sm" id="docPrintBtn">Cetak</button>
        <button class="btn btn-primary btn-sm" id="docAddBtn">+ Buat Nomor Surat</button>
      </div>
    </div>

    <section class="panel">
      <div class="filter-bar">
        <input type="search" id="docSearch" class="input input-sm search-input" placeholder="Cari nomor surat, perihal, tujuan, PIC..." value="${esc(searchQ)}" />
        <select id="docFilterUnit" class="select select-sm">
          <option value="all">Semua Unit</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${filterUnit === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
        <select id="docFilterType" class="select select-sm">
          <option value="all">Semua Klasifikasi</option>
          ${DOC_TYPES.map((t) => `<option value="${t.code}" ${filterType === t.code ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
        </select>
        <select id="docFilterStatus" class="select select-sm">
          <option value="all">Semua Status</option>
          <option value="issued" ${filterStatus === 'issued' ? 'selected' : ''}>Terbit</option>
          <option value="draft" ${filterStatus === 'draft' ? 'selected' : ''}>Draft</option>
          <option value="archived" ${filterStatus === 'archived' ? 'selected' : ''}>Arsip</option>
          <option value="cancelled" ${filterStatus === 'cancelled' ? 'selected' : ''}>Batal</option>
        </select>
        <span class="text-muted" style="margin-left:auto;font-size:12.5px;">Menampilkan <strong>${filtered.length}</strong> dari ${allDocs.length} dokumen</span>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Nomor Surat</th>
              <th>Klasifikasi</th>
              <th>Tanggal</th>
              <th>Unit Bisnis</th>
              <th>Perihal &amp; Penerima</th>
              <th>PIC</th>
              <th>Status</th>
              <th class="text-right col-actions">Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.length === 0
              ? `<tr><td colspan="8"><div class="empty-state"><h3>Belum ada dokumen cocok dengan filter</h3>Klik "+ Buat Nomor Surat" atau "Impor Excel / CSV" untuk mulai mencatat register surat.</div></td></tr>`
              : filtered.map((d) => {
                  const st = STATUS_META[d.status] || STATUS_META.issued;
                  return `
                    <tr>
                      <td class="mono fw-700" style="white-space:nowrap;">${esc(d.doc_number)}</td>
                      <td><span class="badge badge-info badge-no-dot">${esc(d.doc_type)}</span></td>
                      <td class="tabular-nums" style="white-space:nowrap;">${formatDateID(d.doc_date)}</td>
                      <td title="${esc(getUnitLabel(d.unit_id))}"><span class="fw-600">${esc(getUnitShort(d.unit_id))}</span></td>
                      <td>
                        <div class="fw-600">${esc(d.subject)}</div>
                        <div class="text-muted" style="font-size:12px;">Kepada: ${esc(d.recipient || '—')}${d.notes ? ` · ${esc(d.notes)}` : ''}</div>
                      </td>
                      <td style="white-space:nowrap;">
                        <div>${esc(d.pic_name || '—')}</div>
                        <div class="text-muted" style="font-size:11px;">Upd: ${esc(d.updated_by || '—')}</div>
                      </td>
                      <td><span class="badge ${st.cls}">${st.label}</span></td>
                      <td class="col-actions">
                        <div class="row-actions">
                          <button class="btn btn-ghost btn-xs" data-copy-num="${esc(d.doc_number)}" title="Salin nomor surat">Salin No</button>
                          <button class="btn btn-ghost btn-xs" data-edit="${esc(d.id)}">Edit</button>
                          <button class="btn btn-ghost btn-xs text-danger" data-del="${esc(d.id)}">Hapus</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')
            }
          </tbody>
        </table>
      </div>
    </section>
  `;

  // Wire listeners
  container.querySelector('#docSearch')?.addEventListener('input', (e) => {
    searchQ = e.target.value;
    renderDocuments(container, ctx);
    const el = container.querySelector('#docSearch');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });
  container.querySelector('#docFilterUnit')?.addEventListener('change', (e) => { filterUnit = e.target.value; renderDocuments(container, ctx); });
  container.querySelector('#docFilterType')?.addEventListener('change', (e) => { filterType = e.target.value; renderDocuments(container, ctx); });
  container.querySelector('#docFilterStatus')?.addEventListener('change', (e) => { filterStatus = e.target.value; renderDocuments(container, ctx); });

  container.querySelector('#docAddBtn')?.addEventListener('click', () => openDocModal(null, ctx));
  container.querySelector('#docPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelector('#docAnomalyBtn')?.addEventListener('click', () => openAnomalyModal(filtered, ctx));
  container.querySelector('#docImportBtn')?.addEventListener('click', () => {
    ctx.openDataLoader('documents', () => ctx.rerender());
  });

  container.querySelector('#docCopyTsvBtn')?.addEventListener('click', async () => {
    const headers = ['Nomor Surat', 'Klasifikasi', 'Tanggal', 'Unit Bisnis', 'Perihal', 'Penerima', 'PIC', 'Status', 'Catatan'];
    const rows = filtered.map((d) => [
      d.doc_number, d.doc_type, d.doc_date, getUnitLabel(d.unit_id),
      d.subject, d.recipient, d.pic_name, d.status, d.notes
    ]);
    const ok = await copyToClipboard(buildTSV(headers, rows));
    ctx.showToast(ok ? `${filtered.length} baris dokumen disalin sebagai TSV (siap paste ke Excel/Sheets).` : 'Gagal menyalin ke clipboard.', ok ? 'success' : 'danger');
  });

  container.querySelectorAll('[data-copy-num]').forEach((b) => {
    b.addEventListener('click', async () => {
      await copyToClipboard(b.dataset.copyNum);
      ctx.showToast(`Nomor "${b.dataset.copyNum}" disalin.`, 'success');
    });
  });

  container.querySelectorAll('[data-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = allDocs.find((x) => x.id === b.dataset.edit);
      if (target) openDocModal(target, ctx);
    });
  });

  container.querySelectorAll('[data-del]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = allDocs.find((x) => x.id === b.dataset.del);
      if (target && confirm(`Hapus dokumen "${target.doc_number}" dari register?`)) {
        deleteRecord('documents', target.id, { logSummary: `Hapus surat ${target.doc_number}` });
        ctx.showToast(`Dokumen ${target.doc_number} dihapus.`, 'warning');
        ctx.rerender();
      }
    });
  });
}
