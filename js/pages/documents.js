/**
 * JG-GA Holding Command Center — Module 2: Document Auto-Numbering & Archive (v2.0)
 *
 * Power-User Features for Syahrul:
 * - Zero-cursor-jump live search (decoupled filter shell vs table region)
 * - Clickable column sorting + client-side pagination
 * - Bulk checkbox selection (batch status change, copy selected TSV, bulk delete with Undo)
 * - 1-click "Duplikat" row template with fresh conflict-free sequence number
 * - 1-click "Slip" official printable Disposisi / Bukti Nomor Surat
 */

import {
  getCollection,
  upsertRecord,
  bulkUpdateRecords,
  getUnitShort,
  getUnitLabel,
  getActiveUser
} from '../storage.js';
import { DOC_TYPES, FIELD_STAFF_SUGGESTIONS } from '../config.js';
import {
  esc,
  formatDateID,
  todayISO,
  buildTSV,
  copyToClipboard
} from '../utils/format.js';
import { generateNextDocNumber, isDuplicateDocNumber } from '../utils/numbering.js';
import { checkDocumentAnomalies } from '../utils/anomaly.js';
import {
  sortItems,
  renderSortTh,
  bindSortHeaders,
  paginateItems,
  renderPaginationBar,
  bindPaginationBar,
  confirmAction,
  openOfficialDocumentPreview,
  renderDatalist
} from '../utils/ui.js';

const viewState = {
  searchQ: '',
  filterUnit: 'all',
  filterType: 'all',
  filterStatus: 'all',
  sort: { key: 'doc_date', dir: 'desc' },
  page: 1,
  pageSize: 25,
  selectedIds: new Set()
};

const STATUS_META = {
  draft: { label: 'Draft', cls: 'badge-neutral' },
  issued: { label: 'Terbit', cls: 'badge-success' },
  archived: { label: 'Arsip', cls: 'badge-info' },
  cancelled: { label: 'Batal', cls: 'badge-danger' }
};

function getFilteredDocs(allDocs) {
  const q = viewState.searchQ.trim().toLowerCase();
  const filtered = allDocs.filter((d) => {
    if (viewState.filterUnit !== 'all' && d.unit_id !== viewState.filterUnit) return false;
    if (viewState.filterType !== 'all' && d.doc_type !== viewState.filterType) return false;
    if (viewState.filterStatus !== 'all' && d.status !== viewState.filterStatus) return false;
    if (q) {
      const hay = `${d.doc_number} ${d.subject} ${d.recipient} ${d.pic_name} ${getUnitLabel(d.unit_id)} ${d.notes || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return sortItems(filtered, viewState.sort.key, viewState.sort.dir, {
    doc_number: (d) => d.doc_number || '',
    doc_type: (d) => d.doc_type || '',
    doc_date: (d) => d.doc_date || '',
    unit: (d) => getUnitShort(d.unit_id),
    subject: (d) => d.subject || '',
    pic_name: (d) => d.pic_name || '',
    status: (d) => d.status || ''
  });
}

function openDocModal(existingDoc, ctx, { isDuplicate = false } = {}) {
  const units = getCollection('units');
  const allDocs = getCollection('documents');
  const activeUser = getActiveUser();
  const isEdit = Boolean(existingDoc) && !isDuplicate;
  const initType = existingDoc?.doc_type || (viewState.filterType !== 'all' ? viewState.filterType : 'EXT');
  const initDate = isEdit ? (existingDoc.doc_date || todayISO()) : todayISO();
  const autoNum = isEdit ? existingDoc.doc_number : generateNextDocNumber(allDocs, initType, initDate);

  const bodyHtml = `
    <form id="docForm" class="form-grid">
      <div class="form-group">
        <label class="form-label" for="docType">Klasifikasi Dokumen <span class="req">*</span></label>
        <select id="docType" class="select" required>
          ${DOC_TYPES.map((t) => `<option value="${t.code}" ${initType === t.code ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="docDate">Tanggal Surat <span class="req">*</span></label>
        <input type="date" id="docDate" class="input" value="${esc(initDate)}" required />
      </div>
      <div class="form-group full">
        <label class="form-label" for="docNumber">Nomor Surat Otomatis (Anti-Duplikat) <span class="req">*</span></label>
        <div style="display:flex;gap:8px;">
          <input type="text" id="docNumber" class="input mono" style="flex:1;font-weight:700;" value="${esc(autoNum)}" required />
          <button type="button" class="btn btn-secondary btn-sm" id="docRegenBtn" title="Generate ulang nomor urut berikutnya">Generate Ulang</button>
        </div>
        <span class="form-hint" id="docNumHint">Format standar: 001/JG-GA/EXT/XII/2026 · Validasi anti-duplikat aktif.</span>
      </div>
      <div class="form-group">
        <label class="form-label" for="docUnit">Unit Bisnis / Departemen</label>
        <select id="docUnit" class="select">
          <option value="">— Pilih Unit Bisnis —</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${existingDoc?.unit_id === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="docStatus">Status Dokumen</label>
        <select id="docStatus" class="select">
          <option value="issued" ${(existingDoc?.status || 'issued') === 'issued' ? 'selected' : ''}>Terbit (Issued)</option>
          <option value="draft" ${existingDoc?.status === 'draft' ? 'selected' : ''}>Draft / Konsep</option>
          <option value="archived" ${existingDoc?.status === 'archived' ? 'selected' : ''}>Arsip (Archived)</option>
          <option value="cancelled" ${existingDoc?.status === 'cancelled' ? 'selected' : ''}>Dibatalkan (Cancelled)</option>
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label" for="docSubject">Perihal / Subjek Dokumen <span class="req">*</span></label>
        <input type="text" id="docSubject" class="input" value="${esc(existingDoc?.subject || '')}" placeholder="Contoh: Perpanjangan Kontrak Sewa Kendaraan Operasional..." required />
      </div>
      <div class="form-group">
        <label class="form-label" for="docRecipient">Tujuan / Penerima</label>
        <input type="text" id="docRecipient" class="input" value="${esc(existingDoc?.recipient || '')}" placeholder="Nama vendor / instansi / divisi" />
      </div>
      <div class="form-group">
        <label class="form-label" for="docPic">PIC / Penanggung Jawab</label>
        <input type="text" id="docPic" list="docStaffList" class="input" value="${esc(existingDoc?.pic_name || activeUser.name)}" />
        ${renderDatalist('docStaffList', FIELD_STAFF_SUGGESTIONS)}
      </div>
      <div class="form-group full">
        <label class="form-label" for="docNotes">Catatan Tambahan</label>
        <textarea id="docNotes" class="textarea" rows="2" placeholder="Nomor referensi terkait, lampiran, atau keterangan...">${esc(existingDoc?.notes || '')}</textarea>
      </div>
    </form>
  `;

  ctx.openModal({
    title: isEdit
      ? `Edit Dokumen — ${existingDoc.doc_number}`
      : isDuplicate
        ? `Duplikat Surat Baru (Nomor Berikutnya: ${autoNum})`
        : 'Buat Nomor Dokumen Baru (Auto-Numbering)',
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

  const checkDupLive = () => {
    const dup = isDuplicateDocNumber(allDocs, numEl.value, isEdit ? existingDoc.id : null);
    if (dup) {
      hintEl.textContent = 'PERINGATAN: Nomor surat ini sudah terdaftar! Klik Generate Ulang.';
      hintEl.style.color = 'var(--danger-text)';
    } else {
      hintEl.textContent = 'Nomor surat unik dan siap diterbitkan.';
      hintEl.style.color = 'var(--success-text)';
    }
  };

  const refreshAutoNumber = () => {
    numEl.value = generateNextDocNumber(allDocs, typeEl.value, dateEl.value);
    checkDupLive();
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
    if (isDuplicateDocNumber(allDocs, docNum, isEdit ? existingDoc.id : null)) {
      ctx.showToast(`Nomor surat "${docNum}" sudah digunakan. Klik Generate Ulang.`, 'danger');
      return;
    }

    const payload = {
      id: isEdit ? existingDoc.id : undefined,
      doc_number: docNum,
      doc_type: typeEl.value,
      doc_date: dateEl.value,
      unit_id: document.getElementById('docUnit').value,
      status: document.getElementById('docStatus').value,
      subject: document.getElementById('docSubject').value.trim(),
      recipient: document.getElementById('docRecipient').value.trim(),
      pic_name: document.getElementById('docPic').value.trim() || activeUser.name,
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

function openDocSlip(doc, ctx) {
  const st = STATUS_META[doc.status] || STATUS_META.issued;
  const typeObj = DOC_TYPES.find((t) => t.code === doc.doc_type);
  openOfficialDocumentPreview(ctx, {
    title: 'BUKTI REGISTRASI & DISPOSISI DOKUMEN GA',
    subtitle: `Nomor Surat: ${doc.doc_number}`,
    rightSignerTitle: 'Penerima / Pihak Terkait',
    metaRows: [
      ['Nomor Dokumen Resmi', doc.doc_number],
      ['Klasifikasi', typeObj ? typeObj.label : doc.doc_type],
      ['Tanggal Dokumen', formatDateID(doc.doc_date)],
      ['Unit Bisnis / Departemen', getUnitLabel(doc.unit_id)],
      ['Perihal / Subjek', doc.subject],
      ['Tujuan / Penerima', doc.recipient || '—'],
      ['PIC Pencatat', doc.pic_name || 'Syahrul'],
      ['Status Register', st.label],
      ['Catatan / Lampiran', doc.notes || '—']
    ],
    footerNote: 'Dokumen ini tercatat secara resmi dalam sistem JG-GA Holding Command Center PT Jhonlin Group.'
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
  const allDocsInitial = getCollection('documents');
  const nextPreviewInitial = generateNextDocNumber(allDocsInitial, viewState.filterType === 'all' ? 'NS' : viewState.filterType, todayISO());

  // Render static outer shell ONCE so typing in #docSearch NEVER loses cursor focus
  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Penomoran Dokumen &amp; Arsip Surat</h1>
        <p class="page-subtitle">Generator nomor surat anti-duplikasi lintas 27 unit bisnis · Nomor berikutnya: <strong class="mono" id="docNextPreview">${esc(nextPreviewInitial)}</strong></p>
      </div>
      <div class="page-actions">
        <button class="btn btn-amber btn-sm" id="docSheetsSyncBtn" title="Sinkronisasi 2-Arah dengan Sistem Document Control & Log Surat GA">Sync Sheets</button>
        <button class="btn btn-secondary btn-sm" id="docAnomalyBtn">Cek Duplikat</button>
        <button class="btn btn-secondary btn-sm" id="docImportBtn">Impor Excel / CSV</button>
        <button class="btn btn-secondary btn-sm" id="docCopyTsvBtn">Salin TSV</button>
        <button class="btn btn-secondary btn-sm" id="docPrintBtn">Cetak</button>
        <button class="btn btn-primary btn-sm" id="docAddBtn">+ Buat Nomor Surat</button>
      </div>
    </div>

    <section class="panel">
      <div class="filter-bar">
        <input type="search" id="docSearch" class="input input-sm search-input" placeholder="Cari nomor surat, perihal, tujuan, PIC..." value="${esc(viewState.searchQ)}" aria-label="Cari dokumen" />
        <select id="docFilterUnit" class="select select-sm" aria-label="Filter Unit Bisnis">
          <option value="all">Semua Unit</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${viewState.filterUnit === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
        <select id="docFilterType" class="select select-sm" aria-label="Filter Klasifikasi">
          <option value="all">Semua Klasifikasi</option>
          ${DOC_TYPES.map((t) => `<option value="${t.code}" ${viewState.filterType === t.code ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
        </select>
        <select id="docFilterStatus" class="select select-sm" aria-label="Filter Status">
          <option value="all">Semua Status</option>
          <option value="issued" ${viewState.filterStatus === 'issued' ? 'selected' : ''}>Terbit</option>
          <option value="draft" ${viewState.filterStatus === 'draft' ? 'selected' : ''}>Draft</option>
          <option value="archived" ${viewState.filterStatus === 'archived' ? 'selected' : ''}>Arsip</option>
          <option value="cancelled" ${viewState.filterStatus === 'cancelled' ? 'selected' : ''}>Batal</option>
        </select>
        <span class="text-muted tabular-nums" id="docCountSummary" style="margin-left:auto;font-size:12.5px;"></span>
      </div>

      <div id="docBulkRegion"></div>
      <div id="docTableRegion"></div>
    </section>
  `;

  function updateTableRegion() {
    const allDocs = getCollection('documents');
    const filtered = getFilteredDocs(allDocs);
    const paged = paginateItems(filtered, viewState.page, viewState.pageSize);
    viewState.page = paged.page;

    // Clean stale selected IDs
    const validIdSet = new Set(allDocs.map((d) => d.id));
    for (const id of [...viewState.selectedIds]) {
      if (!validIdSet.has(id)) viewState.selectedIds.delete(id);
    }

    const nextEl = container.querySelector('#docNextPreview');
    if (nextEl) {
      nextEl.textContent = generateNextDocNumber(allDocs, viewState.filterType === 'all' ? 'EXT' : viewState.filterType, todayISO());
    }
    const countEl = container.querySelector('#docCountSummary');
    if (countEl) {
      countEl.innerHTML = `Total <strong>${filtered.length}</strong> dari ${allDocs.length} dokumen`;
    }

    // Bulk bar
    const bulkEl = container.querySelector('#docBulkRegion');
    if (viewState.selectedIds.size > 0) {
      bulkEl.innerHTML = `
        <div class="bulk-bar no-print">
          <div><strong>${viewState.selectedIds.size}</strong> dokumen dipilih</div>
          <div class="bulk-bar-actions">
            <button type="button" class="btn btn-secondary btn-xs" data-bulk-status="issued">Set Terbit</button>
            <button type="button" class="btn btn-secondary btn-xs" data-bulk-status="archived">Set Arsip</button>
            <button type="button" class="btn btn-secondary btn-xs" id="docBulkTsvBtn">Salin TSV Terpilih</button>
            <button type="button" class="btn btn-danger btn-xs" id="docBulkDelBtn">Hapus Terpilih</button>
            <button type="button" class="btn btn-ghost btn-xs" id="docBulkClearBtn">Batal Pilih</button>
          </div>
        </div>
      `;
    } else {
      bulkEl.innerHTML = '';
    }

    const allPageSelected = paged.items.length > 0 && paged.items.every((d) => viewState.selectedIds.has(d.id));
    const tableRegion = container.querySelector('#docTableRegion');

    tableRegion.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th class="col-check"><input type="checkbox" class="row-check" id="docSelectAllPage" ${allPageSelected ? 'checked' : ''} aria-label="Pilih semua di halaman ini" /></th>
              ${renderSortTh('Nomor Surat', 'doc_number', viewState.sort)}
              ${renderSortTh('Klasifikasi', 'doc_type', viewState.sort)}
              ${renderSortTh('Tanggal', 'doc_date', viewState.sort)}
              ${renderSortTh('Unit', 'unit', viewState.sort)}
              ${renderSortTh('Perihal & Penerima', 'subject', viewState.sort)}
              ${renderSortTh('PIC', 'pic_name', viewState.sort)}
              ${renderSortTh('Status', 'status', viewState.sort)}
              <th class="text-right col-actions">Aksi Cepat</th>
            </tr>
          </thead>
          <tbody>
            ${paged.items.length === 0
              ? `<tr><td colspan="9"><div class="empty-state"><h3>Belum ada dokumen cocok dengan filter</h3>Klik "+ Buat Nomor Surat" atau "Impor Excel / CSV" untuk mulai mencatat register surat.</div></td></tr>`
              : paged.items.map((d) => {
                  const st = STATUS_META[d.status] || STATUS_META.issued;
                  const checked = viewState.selectedIds.has(d.id);
                  return `
                    <tr class="${checked ? 'row-selected' : ''}">
                      <td class="col-check"><input type="checkbox" class="row-check" data-row-check="${esc(d.id)}" ${checked ? 'checked' : ''} aria-label="Pilih ${esc(d.doc_number)}" /></td>
                      <td class="mono fw-700" style="white-space:nowrap;">${esc(d.doc_number)}</td>
                      <td><span class="badge badge-info badge-no-dot">${esc(d.doc_type)}</span></td>
                      <td class="tabular-nums" style="white-space:nowrap;">${formatDateID(d.doc_date)}</td>
                      <td title="${esc(getUnitLabel(d.unit_id))}"><span class="fw-600">${esc(getUnitShort(d.unit_id))}</span></td>
                      <td>
                        <div class="fw-600">${esc(d.subject)}</div>
                        <div class="text-muted" style="font-size:12px;">Kepada: ${esc(d.recipient || '—')}${d.notes ? ` · ${esc(d.notes)}` : ''}</div>
                      </td>
                      <td style="white-space:nowrap;">${esc(d.pic_name || 'Syahrul')}</td>
                      <td><span class="badge ${st.cls}">${st.label}</span></td>
                      <td class="col-actions">
                        <div class="row-actions">
                          <button class="btn btn-ghost btn-xs" data-copy-num="${esc(d.doc_number)}" title="Salin nomor surat">Salin No</button>
                          <button class="btn btn-ghost btn-xs" data-slip="${esc(d.id)}" title="Cetak slip bukti registrasi surat">Slip</button>
                          <button class="btn btn-ghost btn-xs" data-dup="${esc(d.id)}" title="Duplikat menjadi surat baru dengan nomor urut berikutnya">Duplikat</button>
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
      ${renderPaginationBar(paged, viewState.pageSize)}
    `;

    bindSortHeaders(tableRegion, viewState.sort, updateTableRegion);
    bindPaginationBar(tableRegion, viewState, updateTableRegion);

    // Checkboxes
    tableRegion.querySelector('#docSelectAllPage')?.addEventListener('change', (e) => {
      paged.items.forEach((d) => {
        if (e.target.checked) viewState.selectedIds.add(d.id);
        else viewState.selectedIds.delete(d.id);
      });
      updateTableRegion();
    });
    tableRegion.querySelectorAll('[data-row-check]').forEach((chk) => {
      chk.addEventListener('change', () => {
        if (chk.checked) viewState.selectedIds.add(chk.dataset.rowCheck);
        else viewState.selectedIds.delete(chk.dataset.rowCheck);
        updateTableRegion();
      });
    });

    // Bulk bar actions
    bulkEl.querySelectorAll('[data-bulk-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSt = btn.dataset.bulkStatus;
        const n = bulkUpdateRecords('documents', [...viewState.selectedIds], { status: nextSt }, {
          logSummary: `Ubah status massal ${viewState.selectedIds.size} surat menjadi ${nextSt}`
        });
        viewState.selectedIds.clear();
        ctx.showToast(`${n} dokumen diubah ke status ${STATUS_META[nextSt]?.label || nextSt}.`, 'success');
        updateTableRegion();
      });
    });
    bulkEl.querySelector('#docBulkTsvBtn')?.addEventListener('click', async () => {
      const selDocs = filtered.filter((d) => viewState.selectedIds.has(d.id));
      const headers = ['Nomor Surat', 'Klasifikasi', 'Tanggal', 'Unit Bisnis', 'Perihal', 'Penerima', 'PIC', 'Status', 'Catatan'];
      const rows = selDocs.map((d) => [d.doc_number, d.doc_type, d.doc_date, getUnitLabel(d.unit_id), d.subject, d.recipient, d.pic_name, d.status, d.notes]);
      const ok = await copyToClipboard(buildTSV(headers, rows));
      ctx.showToast(ok ? `${selDocs.length} dokumen terpilih disalin sebagai TSV.` : 'Gagal menyalin.', ok ? 'success' : 'danger');
    });
    bulkEl.querySelector('#docBulkDelBtn')?.addEventListener('click', () => {
      const ids = [...viewState.selectedIds];
      confirmAction(ctx, {
        title: 'Hapus Dokumen Terpilih',
        message: `Hapus ${ids.length} dokumen terpilih dari register? Anda masih dapat menekan tombol Undo setelah dihapus.`,
        confirmLabel: `Hapus ${ids.length} Dokumen`,
        onConfirm: () => {
          viewState.selectedIds.clear();
          ctx.deleteWithUndo('documents', ids, `${ids.length} dokumen`);
        }
      });
    });
    bulkEl.querySelector('#docBulkClearBtn')?.addEventListener('click', () => {
      viewState.selectedIds.clear();
      updateTableRegion();
    });

    // Row actions
    tableRegion.querySelectorAll('[data-copy-num]').forEach((b) => {
      b.addEventListener('click', async () => {
        await copyToClipboard(b.dataset.copyNum);
        ctx.showToast(`Nomor "${b.dataset.copyNum}" disalin ke clipboard.`, 'success');
      });
    });
    tableRegion.querySelectorAll('[data-slip]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = allDocs.find((x) => x.id === b.dataset.slip);
        if (target) openDocSlip(target, ctx);
      });
    });
    tableRegion.querySelectorAll('[data-dup]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = allDocs.find((x) => x.id === b.dataset.dup);
        if (target) openDocModal(target, ctx, { isDuplicate: true });
      });
    });
    tableRegion.querySelectorAll('[data-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = allDocs.find((x) => x.id === b.dataset.edit);
        if (target) openDocModal(target, ctx);
      });
    });
    tableRegion.querySelectorAll('[data-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = allDocs.find((x) => x.id === b.dataset.del);
        if (!target) return;
        confirmAction(ctx, {
          title: 'Hapus Dokumen',
          message: `Hapus surat "${target.doc_number} — ${target.subject}" dari register?`,
          confirmLabel: 'Hapus Surat',
          onConfirm: () => ctx.deleteWithUndo('documents', [target.id], `Surat ${target.doc_number}`)
        });
      });
    });
  }

  // Wire static toolbar controls (never re-rendered on keystroke!)
  container.querySelector('#docSearch')?.addEventListener('input', (e) => {
    viewState.searchQ = e.target.value;
    viewState.page = 1;
    updateTableRegion();
  });
  container.querySelector('#docFilterUnit')?.addEventListener('change', (e) => {
    viewState.filterUnit = e.target.value;
    viewState.page = 1;
    updateTableRegion();
  });
  container.querySelector('#docFilterType')?.addEventListener('change', (e) => {
    viewState.filterType = e.target.value;
    viewState.page = 1;
    updateTableRegion();
  });
  container.querySelector('#docFilterStatus')?.addEventListener('change', (e) => {
    viewState.filterStatus = e.target.value;
    viewState.page = 1;
    updateTableRegion();
  });

  container.querySelector('#docAddBtn')?.addEventListener('click', () => openDocModal(null, ctx));
  container.querySelector('#docPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelector('#docAnomalyBtn')?.addEventListener('click', () => openAnomalyModal(getFilteredDocs(getCollection('documents')), ctx));
  container.querySelector('#docSheetsSyncBtn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!isSheetsSyncConfigured()) {
      const cfg = getSheetsSyncConfig();
      ctx.openModal({
        title: 'Hubungkan Google Sheets (Sync 2-Arah)',
        bodyHtml: `
          <p class="text-secondary" style="margin-top:0;font-size:13px;">
            Tempel <strong>Web app URL</strong> dari Google Apps Script yang dipasang di spreadsheet
            <strong>Sistem Document Control &amp; Log Surat GA</strong> (kode siap pakai ada di file <code>google-apps-script/Code.gs</code>).
          </p>
          <div class="form-group">
            <label class="form-label" for="sheetsUrlInput">Apps Script Web App URL (berakhiran /exec)</label>
            <input type="url" id="sheetsUrlInput" class="input mono" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(cfg.webAppUrl)}" />
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" id="sheetsCancelBtn">Batal</button>
          <button type="button" class="btn btn-primary" id="sheetsSaveSyncBtn">Simpan &amp; Sync Sekarang</button>
        `
      });
      document.getElementById('sheetsCancelBtn')?.addEventListener('click', ctx.closeModal);
      document.getElementById('sheetsSaveSyncBtn')?.addEventListener('click', async () => {
        const url = document.getElementById('sheetsUrlInput')?.value.trim() || '';
        if (!url || !url.startsWith('https://')) {
          ctx.showToast('Masukkan URL Google Apps Script Web App yang valid (https://...).', 'warning');
          return;
        }
        saveSheetsSyncConfig({ webAppUrl: url });
        ctx.closeModal();
        try {
          ctx.showToast('Menyinkronkan data dengan Google Sheets...', 'info');
          const { pushRes, pullRes } = await syncDocumentsTwoWay();
          ctx.showToast(`Sync 2-arah selesai! Pull: ${pullRes.imported} baru, ${pullRes.updated} diperbarui · Push: ${pushRes.inserted} baru, ${pushRes.updated} diperbarui.`, 'success', { duration: 6000 });
          ctx.rerender();
        } catch (err) {
          ctx.showToast(`Gagal sync Google Sheets: ${err.message}`, 'danger', { duration: 6500 });
        }
      });
      return;
    }

    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Sync...';
    try {
      const { pushRes, pullRes } = await syncDocumentsTwoWay();
      ctx.showToast(`Sync 2-arah selesai! Pull: ${pullRes.imported} baru, ${pullRes.updated} diperbarui · Push: ${pushRes.inserted} baru, ${pushRes.updated} diperbarui.`, 'success', { duration: 6000 });
      ctx.rerender();
    } catch (err) {
      ctx.showToast(`Gagal sync Google Sheets: ${err.message}`, 'danger', { duration: 6500 });
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  });
  container.querySelector('#docImportBtn')?.addEventListener('click', () => {
    ctx.openDataLoader('documents', () => ctx.rerender());
  });
  container.querySelector('#docCopyTsvBtn')?.addEventListener('click', async () => {
    const filtered = getFilteredDocs(getCollection('documents'));
    const headers = ['Nomor Surat', 'Klasifikasi', 'Tanggal', 'Unit Bisnis', 'Perihal', 'Penerima', 'PIC', 'Status', 'Catatan'];
    const rows = filtered.map((d) => [
      d.doc_number, d.doc_type, d.doc_date, getUnitLabel(d.unit_id),
      d.subject, d.recipient, d.pic_name, d.status, d.notes
    ]);
    const ok = await copyToClipboard(buildTSV(headers, rows));
    ctx.showToast(ok ? `${filtered.length} baris dokumen disalin sebagai TSV (siap paste ke Excel/Sheets).` : 'Gagal menyalin ke clipboard.', ok ? 'success' : 'danger');
  });

  updateTableRegion();
}
