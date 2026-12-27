/**
 * JG-GA Holding Command Center — Module 4: Payment Plan Administration
 * Full lifecycle (Draft -> Submitted -> Verified -> Paid), strict total-amount
 * cross-check / audit summary, vendor breakdown, due-date calendar view,
 * duplicate & anomaly checker, Smart Import, Salin TSV & CSV export.
 * Explicitly contains NO auto-allocate feature.
 */

import {
  getCollection,
  upsertRecord,
  deleteRecord,
  getUnitShort,
  getUnitLabel,
  getActiveUser,
  canApproveOrVerify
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

let searchQ = '';
let filterUnit = 'all';
let filterStatus = 'all';
let activeTab = 'list'; // 'list' | 'vendor' | 'calendar'
let controlTotalInput = ''; // Optional user-entered control sum for strict audit cross-check

const PP_STATUS = {
  draft: { label: 'Draft', cls: 'badge-neutral', next: 'submitted', nextLabel: 'Ajukan (Submit)' },
  submitted: { label: 'Submitted', cls: 'badge-warning', next: 'verified', nextLabel: 'Verifikasi', requiresApprover: true },
  verified: { label: 'Verified', cls: 'badge-info', next: 'paid', nextLabel: 'Tandai Lunas (Paid)', requiresApprover: true },
  paid: { label: 'Paid', cls: 'badge-success', next: null, nextLabel: '' }
};

function openPaymentModal(existing, ctx) {
  const units = getCollection('units');
  const allPlans = getCollection('payment_plans');
  const isEdit = Boolean(existing);
  const defaultCode = isEdit ? existing.plan_code : generateNextPlanCode(allPlans, todayISO());
  const approver = canApproveOrVerify();

  const bodyHtml = `
    <form id="ppForm" class="form-grid">
      <div class="form-group">
        <label class="form-label">ID / Kode Pengajuan <span class="req">*</span></label>
        <input type="text" id="ppCode" class="input mono fw-600" value="${esc(defaultCode)}" required />
      </div>
      <div class="form-group">
        <label class="form-label">Unit Bisnis / Departemen <span class="req">*</span></label>
        <select id="ppUnit" class="select" required>
          <option value="">— Pilih Unit Bisnis —</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${existing?.unit_id === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label">Vendor / Penerima Pembayaran <span class="req">*</span></label>
        <input type="text" id="ppVendor" class="input" value="${esc(existing?.vendor_name || '')}" placeholder="Nama PT / CV / Rekanan" required />
      </div>
      <div class="form-group full">
        <label class="form-label">Deskripsi / Uraian Tagihan <span class="req">*</span></label>
        <input type="text" id="ppDesc" class="input" value="${esc(existing?.description || '')}" placeholder="Uraian invoice, periode, nomor SPK/PO" required />
      </div>
      <div class="form-group">
        <label class="form-label">Nominal (Rp) <span class="req">*</span></label>
        <input type="number" id="ppAmount" class="input tabular-nums" min="1" step="1" value="${Number(existing?.amount) || ''}" placeholder="0" required />
      </div>
      <div class="form-group">
        <label class="form-label">Tanggal Jatuh Tempo</label>
        <input type="date" id="ppDue" class="input" value="${esc(existing?.due_date || todayISO())}" />
      </div>
      <div class="form-group">
        <label class="form-label">Status Lifecycle</label>
        <select id="ppStatus" class="select">
          <option value="draft" ${(existing?.status || 'draft') === 'draft' ? 'selected' : ''}>Draft</option>
          <option value="submitted" ${existing?.status === 'submitted' ? 'selected' : ''}>Submitted (Menunggu Verifikasi)</option>
          <option value="verified" ${existing?.status === 'verified' ? 'selected' : ''} ${!approver && existing?.status !== 'verified' ? 'disabled' : ''}>Verified (Disetujui)${!approver ? ' — Perlu Admin/Supt' : ''}</option>
          <option value="paid" ${existing?.status === 'paid' ? 'selected' : ''} ${!approver && existing?.status !== 'paid' ? 'disabled' : ''}>Paid (Lunas)${!approver ? ' — Perlu Admin/Supt' : ''}</option>
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label">Catatan / Nomor Faktur / Bukti Transfer</label>
        <textarea id="ppNotes" class="textarea" rows="2">${esc(existing?.notes || '')}</textarea>
      </div>
    </form>
  `;

  ctx.openModal({
    title: isEdit ? `Edit Payment Plan — ${existing.plan_code}` : 'Tambah Pengajuan Payment Plan Baru',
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
    const dup = allPlans.some((p) => p.id !== existing?.id && String(p.plan_code).toUpperCase() === code);
    if (dup) {
      ctx.showToast(`Kode Pengajuan "${code}" sudah terdaftar.`, 'danger');
      return;
    }

    const payload = {
      id: existing?.id,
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
  const allPlans = getCollection('payment_plans').sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')));
  const approver = canApproveOrVerify();

  const filtered = allPlans.filter((p) => {
    if (filterUnit !== 'all' && p.unit_id !== filterUnit) return false;
    if (filterStatus !== 'all' && p.status !== filterStatus) return false;
    if (searchQ) {
      const hay = `${p.plan_code} ${p.vendor_name} ${p.description} ${getUnitLabel(p.unit_id)} ${p.notes}`.toLowerCase();
      if (!hay.includes(searchQ.toLowerCase())) return false;
    }
    return true;
  });

  // Strict Audit Cross-Check Sums (calculated in integer cents to guarantee zero floating drift)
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

  // User-entered control sum check
  const controlParsed = controlTotalInput.trim() ? parseCleanNumber(controlTotalInput) : NaN;
  const hasControlSum = !Number.isNaN(controlParsed);
  const controlDiff = hasControlSum ? (grandTotal - controlParsed) : 0;

  // Vendor Breakdown
  const vendorMap = new Map();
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
  }
  const vendorRows = Array.from(vendorMap.values()).sort((a, b) => b.total - a.total);

  // Due-date grouping for Calendar/List tab
  const byDueDate = new Map();
  for (const p of filtered) {
    const k = p.due_date || 'Tanpa Tanggal';
    if (!byDueDate.has(k)) byDueDate.set(k, []);
    byDueDate.get(k).push(p);
  }
  const dueDateEntries = Array.from(byDueDate.entries()).sort((a, b) => a[0].localeCompare(b[0]));

  const buildRowsForExport = () => ({
    headers: ['Kode Pengajuan', 'Unit Bisnis', 'Vendor / Penerima', 'Deskripsi', 'Nominal (Rp)', 'Jatuh Tempo', 'Status', 'PIC Update', 'Catatan'],
    rows: filtered.map((p) => [
      p.plan_code, getUnitLabel(p.unit_id), p.vendor_name, p.description,
      p.amount, p.due_date, p.status, p.updated_by || p.created_by || '', p.notes || ''
    ])
  });

  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Administrasi Payment Plan (27 Unit Bisnis)</h1>
        <p class="page-subtitle">Kontrol siklus pengajuan (Draft &rarr; Submitted &rarr; Verified &rarr; Paid) dengan validasi silang total nominal ketat sebelum ekspor.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary btn-sm" id="ppAuditBtn">Cek Anomali</button>
        <button class="btn btn-secondary btn-sm" id="ppImportBtn">Impor Excel / CSV</button>
        <button class="btn btn-secondary btn-sm" id="ppCopyTsvBtn">Salin TSV</button>
        <button class="btn btn-secondary btn-sm" id="ppCsvBtn">Unduh CSV</button>
        <button class="btn btn-secondary btn-sm" id="ppPrintBtn">Cetak</button>
        <button class="btn btn-primary btn-sm" id="ppAddBtn">+ Ajukan Payment Plan</button>
      </div>
    </div>

    <!-- Strict Audit Cross-Check Panel -->
    <section class="panel">
      <div class="audit-strip">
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
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <input type="text" id="ppControlTotal" class="input input-sm tabular-nums" style="width:185px;" placeholder="Cross-Check Total (Rp)..." value="${esc(controlTotalInput)}" title="Masukkan total pembanding dari Excel Finance untuk cross-check audit" />
          ${hasControlSum
            ? (Math.abs(controlDiff) < 0.01
              ? `<span class="badge badge-success">COCOK (Selisih Rp 0)</span>`
              : `<span class="badge badge-danger tabular-nums">SELISIH ${formatRupiah(controlDiff)}</span>`)
            : `<span class="badge ${internalCrossCheckOK ? 'badge-success' : 'badge-danger'}">${internalCrossCheckOK ? 'Audit Sum Balanced' : 'Mismatch!'}</span>`
          }
        </div>
      </div>

      <div class="tab-bar">
        <button class="tab-btn ${activeTab === 'list' ? 'active' : ''}" data-pp-tab="list">Daftar Payment Plan (${filtered.length})</button>
        <button class="tab-btn ${activeTab === 'vendor' ? 'active' : ''}" data-pp-tab="vendor">Rekap per Vendor (${vendorRows.length})</button>
        <button class="tab-btn ${activeTab === 'calendar' ? 'active' : ''}" data-pp-tab="calendar">Jadwal Jatuh Tempo (${dueDateEntries.length} Tgl)</button>
      </div>

      <div class="filter-bar">
        <input type="search" id="ppSearch" class="input input-sm search-input" placeholder="Cari kode PP, vendor, deskripsi, unit..." value="${esc(searchQ)}" />
        <select id="ppFilterUnit" class="select select-sm">
          <option value="all">Semua Unit</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${filterUnit === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
        <select id="ppFilterStatus" class="select select-sm">
          <option value="all">Semua Status</option>
          <option value="draft" ${filterStatus === 'draft' ? 'selected' : ''}>Draft</option>
          <option value="submitted" ${filterStatus === 'submitted' ? 'selected' : ''}>Submitted</option>
          <option value="verified" ${filterStatus === 'verified' ? 'selected' : ''}>Verified</option>
          <option value="paid" ${filterStatus === 'paid' ? 'selected' : ''}>Paid</option>
        </select>
        ${!approver ? `<span class="text-muted" style="font-size:12px;margin-left:auto;">Mode <strong>${esc(getActiveUser().role)}</strong>: Verifikasi &amp; Pelunasan memerlukan Admin/Superintendent.</span>` : ''}
      </div>

      ${activeTab === 'list' ? `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Kode PP</th>
                <th>Unit</th>
                <th>Vendor &amp; Deskripsi</th>
                <th class="text-right">Nominal (Rp)</th>
                <th>Jatuh Tempo</th>
                <th>Status</th>
                <th class="text-right col-actions">Aksi &amp; Workflow</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0
                ? `<tr><td colspan="7"><div class="empty-state"><h3>Belum ada pengajuan Payment Plan</h3>Tambah pengajuan baru atau impor dari file Excel rekap vendor.</div></td></tr>`
                : filtered.map((p) => {
                    const st = PP_STATUS[p.status] || PP_STATUS.draft;
                    const diff = daysUntil(p.due_date);
                    let dueTag = '';
                    if (p.status !== 'paid' && diff !== null) {
                      if (diff < 0) dueTag = `<span class="badge badge-danger" style="margin-top:3px;">Lewat ${Math.abs(diff)} hr</span>`;
                      else if (diff <= 5) dueTag = `<span class="badge badge-warning" style="margin-top:3px;">H-${diff}</span>`;
                    }
                    const canAdvance = st.next && (!st.requiresApprover || approver);
                    return `
                      <tr>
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
                            ${st.next ? `<button class="btn ${canAdvance ? 'btn-accent' : 'btn-secondary'} btn-xs" data-advance="${esc(p.id)}" ${canAdvance ? '' : 'title="Ganti peran ke Admin/Superintendent untuk menyetujui"'}>${esc(st.nextLabel)}</button>` : ''}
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
                <td colspan="3">TOTAL PAYMENT PLAN (${filtered.length} pengajuan)</td>
                <td class="text-right tabular-nums">${formatRupiah(grandTotal)}</td>
                <td colspan="3"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      ` : activeTab === 'vendor' ? `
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
      ` : `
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
      `}
    </section>
  `;

  // Wire listeners
  container.querySelectorAll('[data-pp-tab]').forEach((b) => {
    b.addEventListener('click', () => { activeTab = b.dataset.ppTab; renderPaymentPlan(container, ctx); });
  });
  container.querySelector('#ppSearch')?.addEventListener('input', (e) => {
    searchQ = e.target.value;
    renderPaymentPlan(container, ctx);
    const el = container.querySelector('#ppSearch');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });
  container.querySelector('#ppControlTotal')?.addEventListener('input', (e) => {
    controlTotalInput = e.target.value;
    renderPaymentPlan(container, ctx);
    const el = container.querySelector('#ppControlTotal');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });
  container.querySelector('#ppFilterUnit')?.addEventListener('change', (e) => { filterUnit = e.target.value; renderPaymentPlan(container, ctx); });
  container.querySelector('#ppFilterStatus')?.addEventListener('change', (e) => { filterStatus = e.target.value; renderPaymentPlan(container, ctx); });

  container.querySelector('#ppAddBtn')?.addEventListener('click', () => openPaymentModal(null, ctx));
  container.querySelector('#ppPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelector('#ppAuditBtn')?.addEventListener('click', () => openAnomalyAuditModal(filtered, ctx));
  container.querySelector('#ppImportBtn')?.addEventListener('click', () => {
    ctx.openDataLoader('payment_plans', () => ctx.rerender());
  });

  const doCopyTsv = async () => {
    let tsv = '';
    if (activeTab === 'vendor') {
      tsv = buildTSV(
        ['Vendor', 'Jumlah Tagihan', 'Belum Lunas (Rp)', 'Paid (Rp)', 'Total (Rp)'],
        vendorRows.map((v) => [v.vendor, v.count, v.unpaid, v.paid, v.total])
      );
    } else {
      const exp = buildRowsForExport();
      tsv = buildTSV(exp.headers, exp.rows);
    }
    const ok = await copyToClipboard(tsv);
    ctx.showToast(ok ? `${filtered.length} baris Payment Plan disalin sebagai TSV (Total: ${formatRupiah(grandTotal)}).` : 'Gagal menyalin TSV.', ok ? 'success' : 'danger');
  };

  container.querySelector('#ppCopyTsvBtn')?.addEventListener('click', () => {
    const anom = checkPaymentPlanAnomalies(filtered);
    if (anom.errorCount > 0) {
      openAnomalyAuditModal(filtered, ctx, doCopyTsv);
    } else {
      doCopyTsv();
    }
  });

  container.querySelector('#ppCsvBtn')?.addEventListener('click', () => {
    const doCsv = () => {
      const exp = buildRowsForExport();
      downloadFile(`jg-ga-payment-plan-${todayISO()}.csv`, buildCSV(exp.headers, exp.rows), 'text/csv;charset=utf-8');
      ctx.showToast(`File CSV Payment Plan diunduh (Total: ${formatRupiah(grandTotal)}).`, 'success');
    };
    const anom = checkPaymentPlanAnomalies(filtered);
    if (anom.errorCount > 0) {
      openAnomalyAuditModal(filtered, ctx, doCsv);
    } else {
      doCsv();
    }
  });

  // Explicit Lifecycle Transition
  container.querySelectorAll('[data-advance]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = allPlans.find((x) => x.id === b.dataset.advance);
      if (!target) return;
      const st = PP_STATUS[target.status];
      if (!st || !st.next) return;
      if (st.requiresApprover && !canApproveOrVerify()) {
        ctx.showToast('Aksi Verifikasi / Pelunasan hanya diizinkan untuk Admin (Syahrul) atau Superintendent (Agil Megiansah).', 'warning');
        return;
      }
      upsertRecord('payment_plans', { ...target, status: st.next }, {
        logSummary: `Ubah status Payment Plan ${target.plan_code} (${target.vendor_name}) -> ${st.next.toUpperCase()} (${formatRupiah(target.amount)})`
      });
      ctx.showToast(`Status ${target.plan_code} diperbarui menjadi ${st.next.toUpperCase()}.`, 'success');
      ctx.rerender();
    });
  });

  container.querySelectorAll('[data-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = allPlans.find((x) => x.id === b.dataset.edit);
      if (target) openPaymentModal(target, ctx);
    });
  });

  container.querySelectorAll('[data-del]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = allPlans.find((x) => x.id === b.dataset.del);
      if (target && confirm(`Hapus Payment Plan "${target.plan_code}"?`)) {
        deleteRecord('payment_plans', target.id, { logSummary: `Hapus Payment Plan ${target.plan_code}` });
        ctx.showToast(`Payment Plan ${target.plan_code} dihapus.`, 'warning');
        ctx.rerender();
      }
    });
  });
}
