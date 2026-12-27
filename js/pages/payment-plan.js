/**
 * JG-GA Holding Command Center — Module 4: Payment Plan Administration (v2.0)
 *
 * Dedicated Single-Operator Edition for Syahrul:
 * - Zero-cursor-jump search & Finance Cross-Check input
 * - Full unlocked lifecycle (Draft -> Submitted -> Verified -> Paid)
 * - Bulk checkbox selection with live Selected Rupiah Sum, Batch TSV Copy, Batch Status, & Official Batch Printout
 * - 1-click "Duplikat" for recurring monthly vendor invoices
 * - Sortable columns, pagination, Vendor Breakdown, Due-Date Calendar, & Pre-Export Anomaly Audit
 * - Strictly NO auto-allocate feature
 */

import {
  getCollection,
  upsertRecord,
  bulkUpdateRecords,
  getUnitShort,
  getUnitLabel
} from '../storage.js';
import {
  esc,
  formatRupiah,
  formatDateID,
  todayISO,
  daysUntil,
  parseCleanNumber,
  buildTSV,
  buildCSV,
  copyToClipboard,
  downloadFile
} from '../utils/format.js';
import { generateNextPlanCode } from '../utils/numbering.js';
import { checkPaymentPlanAnomalies } from '../utils/anomaly.js';
import {
  sortItems,
  renderSortTh,
  bindSortHeaders,
  paginateItems,
  renderPaginationBar,
  bindPaginationBar,
  confirmAction,
  openOfficialDocumentPreview
} from '../utils/ui.js';

const viewState = {
  searchQ: '',
  filterUnit: 'all',
  filterStatus: 'all',
  activeTab: 'list', // 'list' | 'vendor' | 'calendar'
  controlTotalInput: '',
  sort: { key: 'due_date', dir: 'asc' },
  page: 1,
  pageSize: 25,
  selectedIds: new Set()
};

const PP_STATUS = {
  draft: { label: 'Draft', cls: 'badge-neutral', next: 'submitted', nextLabel: 'Submit' },
  submitted: { label: 'Submitted', cls: 'badge-warning', next: 'verified', nextLabel: 'Verifikasi' },
  verified: { label: 'Verified', cls: 'badge-info', next: 'paid', nextLabel: 'Set Paid' },
  paid: { label: 'Paid', cls: 'badge-success', next: null, nextLabel: '' }
};

function getFilteredPlans(allPlans) {
  const q = viewState.searchQ.trim().toLowerCase();
  const filtered = allPlans.filter((p) => {
    if (viewState.filterUnit !== 'all' && p.unit_id !== viewState.filterUnit) return false;
    if (viewState.filterStatus !== 'all' && p.status !== viewState.filterStatus) return false;
    if (q) {
      const hay = `${p.plan_code} ${p.vendor_name} ${p.description} ${getUnitLabel(p.unit_id)} ${p.notes || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return sortItems(filtered, viewState.sort.key, viewState.sort.dir, {
    plan_code: (p) => p.plan_code || '',
    unit: (p) => getUnitShort(p.unit_id),
    vendor_name: (p) => p.vendor_name || '',
    amount: (p) => Number(p.amount) || 0,
    due_date: (p) => p.due_date || '9999-12-31',
    status: (p) => p.status || ''
  });
}

function openPaymentModal(existing, ctx, { isDuplicate = false } = {}) {
  const units = getCollection('units');
  const allPlans = getCollection('payment_plans');
  const isEdit = Boolean(existing) && !isDuplicate;
  const defaultCode = isEdit ? existing.plan_code : generateNextPlanCode(allPlans, todayISO());

  const bodyHtml = `
    <form id="ppForm" class="form-grid">
      <div class="form-group">
        <label class="form-label" for="ppCode">ID / Kode Pengajuan <span class="req">*</span></label>
        <input type="text" id="ppCode" class="input mono fw-600" value="${esc(defaultCode)}" required />
      </div>
      <div class="form-group">
        <label class="form-label" for="ppUnit">Unit Bisnis / Departemen <span class="req">*</span></label>
        <select id="ppUnit" class="select" required>
          <option value="">— Pilih Unit Bisnis —</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${existing?.unit_id === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label" for="ppVendor">Vendor / Penerima Pembayaran <span class="req">*</span></label>
        <input type="text" id="ppVendor" class="input" value="${esc(existing?.vendor_name || '')}" placeholder="Nama PT / CV / Rekanan" required />
      </div>
      <div class="form-group full">
        <label class="form-label" for="ppDesc">Deskripsi / Uraian Tagihan <span class="req">*</span></label>
        <input type="text" id="ppDesc" class="input" value="${esc(existing?.description || '')}" placeholder="Uraian invoice, periode, nomor SPK/PO" required />
      </div>
      <div class="form-group">
        <label class="form-label" for="ppAmount">Nominal (Rp) <span class="req">*</span></label>
        <input type="number" id="ppAmount" class="input tabular-nums" min="1" step="1" value="${Number(existing?.amount) || ''}" placeholder="0" required />
      </div>
      <div class="form-group">
        <label class="form-label" for="ppDue">Tanggal Jatuh Tempo</label>
        <input type="date" id="ppDue" class="input" value="${esc(isEdit ? (existing.due_date || todayISO()) : todayISO())}" />
      </div>
      <div class="form-group">
        <label class="form-label" for="ppStatus">Status Lifecycle</label>
        <select id="ppStatus" class="select">
          <option value="draft" ${(!isEdit || existing?.status === 'draft') ? 'selected' : ''}>Draft</option>
          <option value="submitted" ${isEdit && existing?.status === 'submitted' ? 'selected' : ''}>Submitted (Diajukan)</option>
          <option value="verified" ${isEdit && existing?.status === 'verified' ? 'selected' : ''}>Verified (Siap Bayar)</option>
          <option value="paid" ${isEdit && existing?.status === 'paid' ? 'selected' : ''}>Paid (Lunas)</option>
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label" for="ppNotes">Catatan / Nomor Faktur / Bukti Transfer</label>
        <textarea id="ppNotes" class="textarea" rows="2">${esc(existing?.notes || '')}</textarea>
      </div>
    </form>
  `;

  ctx.openModal({
    title: isEdit
      ? `Edit Payment Plan — ${existing.plan_code}`
      : isDuplicate
        ? `Duplikat Tagihan Baru (${defaultCode})`
        : 'Tambah Pengajuan Payment Plan Baru',
    bodyHtml,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="ppCancelBtn">Batal</button>
      <button type="submit" form="ppForm" class="btn btn-primary">${isEdit ? 'Simpan Perubahan' : 'Simpan Pengajuan'}</button>
    `
  });

  document.getElementById('ppCancelBtn')?.addEventListener('click', ctx.closeModal);
  document.getElementById('ppForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = document.getElementById('ppCode').value.trim().toUpperCase();
    const amount = Number(document.getElementById('ppAmount').value);
    if (!Number.isFinite(amount) || amount <= 0) {
      ctx.showToast('Nominal Payment Plan wajib lebih besar dari Rp 0.', 'danger');
      return;
    }
    const dup = allPlans.some((p) => p.id !== (isEdit ? existing.id : null) && String(p.plan_code).toUpperCase() === code);
    if (dup) {
      ctx.showToast(`Kode Pengajuan "${code}" sudah terdaftar.`, 'danger');
      return;
    }

    const payload = {
      id: isEdit ? existing.id : undefined,
      plan_code: code,
      unit_id: document.getElementById('ppUnit').value,
      vendor_name: document.getElementById('ppVendor').value.trim(),
      description: document.getElementById('ppDesc').value.trim(),
      amount: Math.round(amount * 100) / 100,
      due_date: document.getElementById('ppDue').value,
      status: document.getElementById('ppStatus').value,
      notes: document.getElementById('ppNotes').value.trim()
    };

    upsertRecord('payment_plans', payload, {
      logSummary: `${isEdit ? 'Perbarui' : 'Ajukan'} Payment Plan ${payload.plan_code} (${payload.vendor_name} — ${formatRupiah(payload.amount)})`
    });
    ctx.closeModal();
    ctx.showToast(`Payment Plan ${payload.plan_code} tersimpan.`, 'success');
    ctx.rerender();
  });
}

function openBatchPrintPreview(plans, ctx) {
  const total = plans.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  openOfficialDocumentPreview(ctx, {
    title: 'REKAPITULASI PENGAJUAN PAYMENT PLAN GA',
    subtitle: `Jumlah Pengajuan: ${plans.length} Item | Total Nominal: ${formatRupiah(total)}`,
    rightSignerTitle: 'Disetujui / Finance Holding',
    metaRows: [
      ['Total Baris Pengajuan', `${plans.length} Pengajuan`],
      ['Total Nilai Pengajuan', formatRupiah(total)]
    ],
    tableHeaders: ['Kode PP', 'Unit', 'Vendor / Penerima', 'Uraian', 'Jatuh Tempo', 'Status', 'Nominal (Rp)'],
    tableRows: plans.map((p) => [
      p.plan_code,
      getUnitShort(p.unit_id),
      p.vendor_name,
      p.description,
      formatDateID(p.due_date),
      (PP_STATUS[p.status]?.label || p.status),
      formatRupiah(p.amount)
    ]),
    footerNote: 'Seluruh nilai nominal telah melalui validasi silang (audit cross-check) pada sistem JG-GA Holding Command Center.'
  });
}

function openAnomalyAuditModal(plans, ctx, onProceedExport = null) {
  const report = checkPaymentPlanAnomalies(plans);
  const sum = plans.reduce((s, p) => s + (Number(p.amount) || 0), 0);

  ctx.openModal({
    title: 'Audit Duplikasi & Anomali Payment Plan (Pra-Ekspor)',
    size: 'lg',
    bodyHtml: `
      <div style="display:flex;gap:10px;margin-bottom:14px;flex-wrap:wrap;align-items:center;">
        <span class="badge badge-neutral">${report.totalChecked} Baris Diperiksa</span>
        <span class="badge badge-info tabular-nums">Total Terhitung: ${formatRupiah(sum)}</span>
        <span class="badge ${report.errorCount > 0 ? 'badge-danger' : 'badge-success'}">${report.errorCount} Error Kritis</span>
        <span class="badge ${report.warningCount > 0 ? 'badge-warning' : 'badge-success'}">${report.warningCount} Peringatan</span>
      </div>
      ${report.issues.length === 0
        ? `<div class="alert-box success"><strong>Audit Lulus!</strong> Tidak ada duplikasi kode, potensi tagihan ganda, atau nominal tidak valid. Total nominal tervalidasi secara ketat.</div>`
        : `<div class="table-wrap" style="border:1px solid var(--border-subtle);border-radius:var(--radius-sm);">
            <table class="data-table">
              <thead><tr><th>Tingkat</th><th>Kode PP</th><th>Temuan Audit</th></tr></thead>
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
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="ppAuditClose">Tutup</button>
      ${onProceedExport ? `<button type="button" class="btn btn-primary" id="ppAuditProceed">Lanjut Ekspor</button>` : ''}
    `
  });

  document.getElementById('ppAuditClose')?.addEventListener('click', ctx.closeModal);
  document.getElementById('ppAuditProceed')?.addEventListener('click', () => {
    ctx.closeModal();
    onProceedExport();
  });
}

export function renderPaymentPlan(container, ctx) {
  const units = getCollection('units');

  // Render static toolbar & cross-check input ONCE so typing never jumps cursor
  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Administrasi Payment Plan (27 Unit Bisnis)</h1>
        <p class="page-subtitle">Kontrol penuh siklus tagihan (Draft &rarr; Submitted &rarr; Verified &rarr; Paid) dengan kalkulator batch &amp; cross-check audit ketat.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary btn-sm" id="ppAuditBtn">Cek Anomali</button>
        <button class="btn btn-secondary btn-sm" id="ppImportBtn">Impor Excel / CSV</button>
        <button class="btn btn-secondary btn-sm" id="ppCopyTsvBtn">Salin TSV</button>
        <button class="btn btn-secondary btn-sm" id="ppCsvBtn">Unduh CSV</button>
        <button class="btn btn-secondary btn-sm" id="ppSlipBtn">Rekap Resmi</button>
        <button class="btn btn-primary btn-sm" id="ppAddBtn">+ Ajukan Payment Plan</button>
      </div>
    </div>

    <section class="panel">
      <div class="audit-strip">
        <div id="ppAuditMetricsRegion" style="display:flex;flex-wrap:wrap;gap:20px;flex:1;"></div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <input type="text" id="ppControlTotal" class="input input-sm tabular-nums" style="width:190px;" placeholder="Cross-Check Total (Rp)..." value="${esc(viewState.controlTotalInput)}" aria-label="Cross-Check Total Rupiah" title="Masukkan total pembanding dari Excel Finance untuk cross-check audit" />
          <span id="ppControlBadge"></span>
        </div>
      </div>

      <div class="tab-bar" id="ppTabBar"></div>

      <div class="filter-bar">
        <input type="search" id="ppSearch" class="input input-sm search-input" placeholder="Cari kode PP, vendor, deskripsi, unit..." value="${esc(viewState.searchQ)}" aria-label="Cari payment plan" />
        <select id="ppFilterUnit" class="select select-sm" aria-label="Filter Unit Bisnis">
          <option value="all">Semua Unit</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${viewState.filterUnit === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
        <select id="ppFilterStatus" class="select select-sm" aria-label="Filter Status">
          <option value="all">Semua Status</option>
          <option value="draft" ${viewState.filterStatus === 'draft' ? 'selected' : ''}>Draft</option>
          <option value="submitted" ${viewState.filterStatus === 'submitted' ? 'selected' : ''}>Submitted</option>
          <option value="verified" ${viewState.filterStatus === 'verified' ? 'selected' : ''}>Verified</option>
          <option value="paid" ${viewState.filterStatus === 'paid' ? 'selected' : ''}>Paid</option>
        </select>
      </div>

      <div id="ppBulkRegion"></div>
      <div id="ppTableRegion"></div>
    </section>
  `;

  function computeVendorAndCalendar(filtered) {
    const vendorMap = new Map();
    const byDueDate = new Map();
    for (const p of filtered) {
      const vName = (p.vendor_name || 'Tanpa Vendor').trim();
      if (!vendorMap.has(vName)) {
        vendorMap.set(vName, { vendor: vName, count: 0, unpaid: 0, paid: 0, total: 0 });
      }
      const row = vendorMap.get(vName);
      const amt = Number(p.amount) || 0;
      row.count += 1;
      row.total += amt;
      if (p.status === 'paid') row.paid += amt;
      else row.unpaid += amt;

      const k = p.due_date || 'Tanpa Tanggal';
      if (!byDueDate.has(k)) byDueDate.set(k, []);
      byDueDate.get(k).push(p);
    }
    return {
      vendorRows: [...vendorMap.values()].sort((a, b) => b.total - a.total),
      dueDateEntries: [...byDueDate.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    };
  }

  function updateRegions() {
    const allPlans = getCollection('payment_plans');
    const filtered = getFilteredPlans(allPlans);
    const { vendorRows, dueDateEntries } = computeVendorAndCalendar(filtered);

    const validIds = new Set(allPlans.map((p) => p.id));
    for (const id of [...viewState.selectedIds]) {
      if (!validIds.has(id)) viewState.selectedIds.delete(id);
    }

    // Strict integer-cents audit calculation
    const sumByStatus = { draft: 0, submitted: 0, verified: 0, paid: 0 };
    let grandCents = 0;
    for (const p of filtered) {
      const cents = Math.round((Number(p.amount) || 0) * 100);
      grandCents += cents;
      if (p.status in sumByStatus) sumByStatus[p.status] += cents;
    }
    const bucketCheckCents = sumByStatus.draft + sumByStatus.submitted + sumByStatus.verified + sumByStatus.paid;
    const grandTotal = grandCents / 100;
    const internalCrossCheckOK = grandCents === bucketCheckCents;

    const controlParsed = viewState.controlTotalInput.trim() ? parseCleanNumber(viewState.controlTotalInput) : NaN;
    const hasControlSum = !Number.isNaN(controlParsed);
    const controlDiff = hasControlSum ? (grandTotal - controlParsed) : 0;

    container.querySelector('#ppAuditMetricsRegion').innerHTML = `
      <div class="audit-metric">
        <span class="audit-metric-label">Draft</span>
        <span class="audit-metric-val">${formatRupiah(sumByStatus.draft / 100)}</span>
      </div>
      <div class="audit-metric">
        <span class="audit-metric-label">Submitted</span>
        <span class="audit-metric-val text-warning">${formatRupiah(sumByStatus.submitted / 100)}</span>
      </div>
      <div class="audit-metric">
        <span class="audit-metric-label">Verified (Siap Bayar)</span>
        <span class="audit-metric-val" style="color:var(--brand-accent);">${formatRupiah(sumByStatus.verified / 100)}</span>
      </div>
      <div class="audit-metric">
        <span class="audit-metric-label">Paid (Lunas)</span>
        <span class="audit-metric-val text-success">${formatRupiah(sumByStatus.paid / 100)}</span>
      </div>
      <div class="audit-metric">
        <span class="audit-metric-label">Total Audit (${filtered.length} Item)</span>
        <span class="audit-metric-val">${formatRupiah(grandTotal)}</span>
      </div>
    `;

    container.querySelector('#ppControlBadge').innerHTML = hasControlSum
      ? (Math.abs(controlDiff) < 0.01
        ? `<span class="badge badge-success">COCOK (Selisih Rp 0)</span>`
        : `<span class="badge badge-danger tabular-nums">SELISIH ${formatRupiah(controlDiff)}</span>`)
      : `<span class="badge ${internalCrossCheckOK ? 'badge-success' : 'badge-danger'}">${internalCrossCheckOK ? 'Audit Sum Balanced' : 'Mismatch!'}</span>`;

    // Tabs
    const tabBar = container.querySelector('#ppTabBar');
    tabBar.innerHTML = `
      <button class="tab-btn ${viewState.activeTab === 'list' ? 'active' : ''}" data-pp-tab="list">Daftar Payment Plan (${filtered.length})</button>
      <button class="tab-btn ${viewState.activeTab === 'vendor' ? 'active' : ''}" data-pp-tab="vendor">Rekap per Vendor (${vendorRows.length})</button>
      <button class="tab-btn ${viewState.activeTab === 'calendar' ? 'active' : ''}" data-pp-tab="calendar">Jadwal Jatuh Tempo (${dueDateEntries.length} Tgl)</button>
    `;
    tabBar.querySelectorAll('[data-pp-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        viewState.activeTab = b.dataset.ppTab;
        updateRegions();
      });
    });

    // Bulk Bar with live Selected Amount Calculator
    const bulkEl = container.querySelector('#ppBulkRegion');
    if (viewState.activeTab === 'list' && viewState.selectedIds.size > 0) {
      const selectedPlans = allPlans.filter((p) => viewState.selectedIds.has(p.id));
      const selectedSum = selectedPlans.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      bulkEl.innerHTML = `
        <div class="bulk-bar no-print">
          <div class="tabular-nums">
            <strong>${selectedPlans.length}</strong> tagihan dipilih · Total Batch: <strong>${formatRupiah(selectedSum)}</strong>
          </div>
          <div class="bulk-bar-actions">
            <button type="button" class="btn btn-secondary btn-xs" data-pp-bulk-st="submitted">Set Submitted</button>
            <button type="button" class="btn btn-accent btn-xs" data-pp-bulk-st="verified">Set Verified</button>
            <button type="button" class="btn btn-success btn-xs" data-pp-bulk-st="paid">Set Paid</button>
            <button type="button" class="btn btn-secondary btn-xs" id="ppBulkSlipBtn">Cetak Batch</button>
            <button type="button" class="btn btn-secondary btn-xs" id="ppBulkTsvBtn">Salin TSV Batch</button>
            <button type="button" class="btn btn-danger btn-xs" id="ppBulkDelBtn">Hapus</button>
            <button type="button" class="btn btn-ghost btn-xs" id="ppBulkClearBtn">Batal</button>
          </div>
        </div>
      `;
    } else {
      bulkEl.innerHTML = '';
    }

    const tableRegion = container.querySelector('#ppTableRegion');

    if (viewState.activeTab === 'list') {
      const paged = paginateItems(filtered, viewState.page, viewState.pageSize);
      viewState.page = paged.page;
      const allPageSelected = paged.items.length > 0 && paged.items.every((p) => viewState.selectedIds.has(p.id));

      tableRegion.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="col-check"><input type="checkbox" class="row-check" id="ppSelectAllPage" ${allPageSelected ? 'checked' : ''} aria-label="Pilih semua di halaman ini" /></th>
                ${renderSortTh('Kode PP', 'plan_code', viewState.sort)}
                ${renderSortTh('Unit', 'unit', viewState.sort)}
                ${renderSortTh('Vendor & Deskripsi', 'vendor_name', viewState.sort)}
                ${renderSortTh('Nominal (Rp)', 'amount', viewState.sort, { align: 'right' })}
                ${renderSortTh('Jatuh Tempo', 'due_date', viewState.sort)}
                ${renderSortTh('Status', 'status', viewState.sort)}
                <th class="text-right col-actions">Aksi &amp; Workflow</th>
              </tr>
            </thead>
            <tbody>
              ${paged.items.length === 0
                ? `<tr><td colspan="8"><div class="empty-state"><h3>Belum ada pengajuan Payment Plan</h3>Tambah pengajuan baru atau impor dari file Excel rekap vendor.</div></td></tr>`
                : paged.items.map((p) => {
                    const st = PP_STATUS[p.status] || PP_STATUS.draft;
                    const diff = daysUntil(p.due_date);
                    let dueTag = '';
                    if (p.status !== 'paid' && diff !== null) {
                      if (diff < 0) dueTag = `<span class="badge badge-danger" style="margin-top:3px;">Lewat ${Math.abs(diff)} hr</span>`;
                      else if (diff <= 5) dueTag = `<span class="badge badge-warning" style="margin-top:3px;">H-${diff}</span>`;
                    }
                    const checked = viewState.selectedIds.has(p.id);
                    return `
                      <tr class="${checked ? 'row-selected' : ''}">
                        <td class="col-check"><input type="checkbox" class="row-check" data-pp-check="${esc(p.id)}" ${checked ? 'checked' : ''} aria-label="Pilih ${esc(p.plan_code)}" /></td>
                        <td class="mono fw-700" style="white-space:nowrap;">${esc(p.plan_code)}</td>
                        <td title="${esc(getUnitLabel(p.unit_id))}"><span class="fw-600">${esc(getUnitShort(p.unit_id))}</span></td>
                        <td>
                          <div class="fw-600">${esc(p.vendor_name)}</div>
                          <div class="text-secondary" style="font-size:12.5px;">${esc(p.description)}</div>
                          ${p.notes ? `<div class="text-muted" style="font-size:11.5px;">${esc(p.notes)}</div>` : ''}
                        </td>
                        <td class="text-right tabular-nums fw-700" style="white-space:nowrap;">${formatRupiah(p.amount)}</td>
                        <td class="tabular-nums" style="white-space:nowrap;">
                          <div>${formatDateID(p.due_date)}</div>
                          ${dueTag}
                        </td>
                        <td><span class="badge ${st.cls}">${st.label}</span></td>
                        <td class="col-actions">
                          <div class="row-actions">
                            ${st.next ? `<button class="btn btn-accent btn-xs" data-advance="${esc(p.id)}">${esc(st.nextLabel)}</button>` : ''}
                            <button class="btn btn-ghost btn-xs" data-dup="${esc(p.id)}" title="Duplikat untuk tagihan periode berikutnya">Duplikat</button>
                            <button class="btn btn-ghost btn-xs" data-edit="${esc(p.id)}">Edit</button>
                            <button class="btn btn-ghost btn-xs text-danger" data-del="${esc(p.id)}">Hapus</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('')
              }
            </tbody>
            <tfoot>
              <tr>
                <td colspan="4">TOTAL PAYMENT PLAN (${filtered.length} pengajuan)</td>
                <td class="text-right tabular-nums">${formatRupiah(grandTotal)}</td>
                <td colspan="3"></td>
              </tr>
            </tfoot>
          </table>
        </div>
        ${renderPaginationBar(paged, viewState.pageSize)}
      `;

      bindSortHeaders(tableRegion, viewState.sort, updateRegions);
      bindPaginationBar(tableRegion, viewState, updateRegions);

      tableRegion.querySelector('#ppSelectAllPage')?.addEventListener('change', (e) => {
        paged.items.forEach((p) => {
          if (e.target.checked) viewState.selectedIds.add(p.id);
          else viewState.selectedIds.delete(p.id);
        });
        updateRegions();
      });
      tableRegion.querySelectorAll('[data-pp-check]').forEach((chk) => {
        chk.addEventListener('change', () => {
          if (chk.checked) viewState.selectedIds.add(chk.dataset.ppCheck);
          else viewState.selectedIds.delete(chk.dataset.ppCheck);
          updateRegions();
        });
      });

      // Bulk bar listeners
      bulkEl.querySelectorAll('[data-pp-bulk-st]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextSt = btn.dataset.ppBulkSt;
          const n = bulkUpdateRecords('payment_plans', [...viewState.selectedIds], { status: nextSt }, {
            logSummary: `Ubah status massal ${viewState.selectedIds.size} Payment Plan -> ${nextSt.toUpperCase()}`
          });
          viewState.selectedIds.clear();
          ctx.showToast(`${n} Payment Plan diperbarui ke ${nextSt.toUpperCase()}.`, 'success');
          updateRegions();
        });
      });
      bulkEl.querySelector('#ppBulkSlipBtn')?.addEventListener('click', () => {
        const sel = filtered.filter((p) => viewState.selectedIds.has(p.id));
        openBatchPrintPreview(sel, ctx);
      });
      bulkEl.querySelector('#ppBulkTsvBtn')?.addEventListener('click', async () => {
        const sel = filtered.filter((p) => viewState.selectedIds.has(p.id));
        const selTotal = sel.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const headers = ['Kode Pengajuan', 'Unit Bisnis', 'Vendor / Penerima', 'Deskripsi', 'Nominal (Rp)', 'Jatuh Tempo', 'Status', 'Catatan'];
        const rows = sel.map((p) => [p.plan_code, getUnitLabel(p.unit_id), p.vendor_name, p.description, p.amount, p.due_date, p.status, p.notes || '']);
        const ok = await copyToClipboard(buildTSV(headers, rows));
        ctx.showToast(ok ? `${sel.length} baris terpilih disalin ke TSV (Total: ${formatRupiah(selTotal)}).` : 'Gagal menyalin.', ok ? 'success' : 'danger');
      });
      bulkEl.querySelector('#ppBulkDelBtn')?.addEventListener('click', () => {
        const ids = [...viewState.selectedIds];
        confirmAction(ctx, {
          title: 'Hapus Payment Plan Terpilih',
          message: `Hapus ${ids.length} pengajuan Payment Plan terpilih?`,
          confirmLabel: `Hapus ${ids.length} Item`,
          onConfirm: () => {
            viewState.selectedIds.clear();
            ctx.deleteWithUndo('payment_plans', ids, `${ids.length} Payment Plan`);
          }
        });
      });
      bulkEl.querySelector('#ppBulkClearBtn')?.addEventListener('click', () => {
        viewState.selectedIds.clear();
        updateRegions();
      });

      // Row listeners
      tableRegion.querySelectorAll('[data-advance]').forEach((b) => {
        b.addEventListener('click', () => {
          const target = allPlans.find((x) => x.id === b.dataset.advance);
          if (!target) return;
          const st = PP_STATUS[target.status];
          if (!st || !st.next) return;
          upsertRecord('payment_plans', { ...target, status: st.next }, {
            logSummary: `Ubah status Payment Plan ${target.plan_code} (${target.vendor_name}) -> ${st.next.toUpperCase()} (${formatRupiah(target.amount)})`
          });
          ctx.showToast(`Status ${target.plan_code} diperbarui menjadi ${st.next.toUpperCase()}.`, 'success');
          updateRegions();
        });
      });
      tableRegion.querySelectorAll('[data-dup]').forEach((b) => {
        b.addEventListener('click', () => {
          const target = allPlans.find((x) => x.id === b.dataset.dup);
          if (target) openPaymentModal(target, ctx, { isDuplicate: true });
        });
      });
      tableRegion.querySelectorAll('[data-edit]').forEach((b) => {
        b.addEventListener('click', () => {
          const target = allPlans.find((x) => x.id === b.dataset.edit);
          if (target) openPaymentModal(target, ctx);
        });
      });
      tableRegion.querySelectorAll('[data-del]').forEach((b) => {
        b.addEventListener('click', () => {
          const target = allPlans.find((x) => x.id === b.dataset.del);
          if (!target) return;
          confirmAction(ctx, {
            title: 'Hapus Payment Plan',
            message: `Hapus pengajuan "${target.plan_code} — ${target.vendor_name}" (${formatRupiah(target.amount)})?`,
            confirmLabel: 'Hapus Pengajuan',
            onConfirm: () => ctx.deleteWithUndo('payment_plans', [target.id], `Payment Plan ${target.plan_code}`)
          });
        });
      });
    } else if (viewState.activeTab === 'vendor') {
      tableRegion.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Vendor / Rekanan</th>
                <th class="text-right">Jumlah Tagihan</th>
                <th class="text-right">Belum Lunas</th>
                <th class="text-right">Sudah Paid</th>
                <th class="text-right">Total Nominal</th>
              </tr>
            </thead>
            <tbody>
              ${vendorRows.map((v) => `
                <tr>
                  <td class="fw-600">${esc(v.vendor)}</td>
                  <td class="text-right tabular-nums">${v.count}</td>
                  <td class="text-right tabular-nums text-warning fw-600">${formatRupiah(v.unpaid)}</td>
                  <td class="text-right tabular-nums text-success">${formatRupiah(v.paid)}</td>
                  <td class="text-right tabular-nums fw-700">${formatRupiah(v.total)}</td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr>
                <td>GRAND TOTAL (${vendorRows.length} Vendor)</td>
                <td class="text-right tabular-nums">${filtered.length}</td>
                <td class="text-right tabular-nums">${formatRupiah(vendorRows.reduce((s, v) => s + v.unpaid, 0))}</td>
                <td class="text-right tabular-nums">${formatRupiah(vendorRows.reduce((s, v) => s + v.paid, 0))}</td>
                <td class="text-right tabular-nums">${formatRupiah(grandTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      `;
    } else {
      tableRegion.innerHTML = `
        <div class="panel-body">
          <div class="due-calendar-grid">
            ${dueDateEntries.map(([dateKey, items]) => {
              const diff = daysUntil(dateKey);
              const hasOverdue = items.some((i) => i.status !== 'paid') && diff !== null && diff < 0;
              const daySum = items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
              return `
                <div class="due-date-card ${hasOverdue ? 'overdue' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--border-subtle);">
                    <strong class="tabular-nums">${formatDateID(dateKey)}</strong>
                    <span class="tabular-nums fw-700" style="font-size:12.5px;">${formatRupiah(daySum, { compact: true })}</span>
                  </div>
                  <div style="display:flex;flex-direction:column;gap:8px;">
                    ${items.map((p) => {
                      const st = PP_STATUS[p.status] || PP_STATUS.draft;
                      return `
                        <div style="font-size:12.5px;">
                          <div style="display:flex;justify-content:space-between;gap:6px;">
                            <span class="mono fw-600">${esc(p.plan_code)}</span>
                            <span class="badge ${st.cls}" style="font-size:10.5px;">${st.label}</span>
                          </div>
                          <div class="fw-600" style="margin-top:2px;">${esc(p.vendor_name)}</div>
                          <div class="text-muted tabular-nums">${esc(getUnitShort(p.unit_id))} · ${formatRupiah(p.amount)}</div>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }
  }

  // Static listeners (never destroy input focus!)
  container.querySelector('#ppSearch')?.addEventListener('input', (e) => {
    viewState.searchQ = e.target.value;
    viewState.page = 1;
    updateRegions();
  });
  container.querySelector('#ppControlTotal')?.addEventListener('input', (e) => {
    viewState.controlTotalInput = e.target.value;
    updateRegions();
  });
  container.querySelector('#ppFilterUnit')?.addEventListener('change', (e) => {
    viewState.filterUnit = e.target.value;
    viewState.page = 1;
    updateRegions();
  });
  container.querySelector('#ppFilterStatus')?.addEventListener('change', (e) => {
    viewState.filterStatus = e.target.value;
    viewState.page = 1;
    updateRegions();
  });

  container.querySelector('#ppAddBtn')?.addEventListener('click', () => openPaymentModal(null, ctx));
  container.querySelector('#ppAuditBtn')?.addEventListener('click', () => openAnomalyAuditModal(getFilteredPlans(getCollection('payment_plans')), ctx));
  container.querySelector('#ppSlipBtn')?.addEventListener('click', () => openBatchPrintPreview(getFilteredPlans(getCollection('payment_plans')), ctx));
  container.querySelector('#ppImportBtn')?.addEventListener('click', () => {
    ctx.openDataLoader('payment_plans', () => ctx.rerender());
  });

  const buildRowsForExport = (plans) => ({
    headers: ['Kode Pengajuan', 'Unit Bisnis', 'Vendor / Penerima', 'Deskripsi', 'Nominal (Rp)', 'Jatuh Tempo', 'Status', 'PIC Update', 'Catatan'],
    rows: plans.map((p) => [
      p.plan_code, getUnitLabel(p.unit_id), p.vendor_name, p.description,
      p.amount, p.due_date, p.status, p.updated_by || 'Syahrul', p.notes || ''
    ])
  });

  container.querySelector('#ppCopyTsvBtn')?.addEventListener('click', () => {
    const filtered = getFilteredPlans(getCollection('payment_plans'));
    const grandTotal = filtered.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const doCopy = async () => {
      let tsv = '';
      if (viewState.activeTab === 'vendor') {
        const { vendorRows } = computeVendorAndCalendar(filtered);
        tsv = buildTSV(['Vendor', 'Jumlah Tagihan', 'Belum Lunas (Rp)', 'Paid (Rp)', 'Total (Rp)'], vendorRows.map((v) => [v.vendor, v.count, v.unpaid, v.paid, v.total]));
      } else {
        const exp = buildRowsForExport(filtered);
        tsv = buildTSV(exp.headers, exp.rows);
      }
      const ok = await copyToClipboard(tsv);
      ctx.showToast(ok ? `${filtered.length} baris Payment Plan disalin sebagai TSV (Total: ${formatRupiah(grandTotal)}).` : 'Gagal menyalin TSV.', ok ? 'success' : 'danger');
    };
    const anom = checkPaymentPlanAnomalies(filtered);
    if (anom.errorCount > 0) openAnomalyAuditModal(filtered, ctx, doCopy);
    else doCopy();
  });

  container.querySelector('#ppCsvBtn')?.addEventListener('click', () => {
    const filtered = getFilteredPlans(getCollection('payment_plans'));
    const grandTotal = filtered.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const doCsv = () => {
      const exp = buildRowsForExport(filtered);
      downloadFile(`jg-ga-payment-plan-${todayISO()}.csv`, buildCSV(exp.headers, exp.rows), 'text/csv;charset=utf-8');
      ctx.showToast(`File CSV Payment Plan diunduh (Total: ${formatRupiah(grandTotal)}).`, 'success');
    };
    const anom = checkPaymentPlanAnomalies(filtered);
    if (anom.errorCount > 0) openAnomalyAuditModal(filtered, ctx, doCsv);
    else doCsv();
  });

  updateRegions();
}
