/**
 * JG-GA Holding Command Center — Module 5: Stock Opname & Multi-Location Inventory
 * Tracks assets & General Services inventory across Rumah Plajau, Rumah Banjar,
 * Jhonlin Lestari, Hanggar, Lantai 7, Private Garden & Nursery, Private Dining Hall.
 *
 * STRICT CONSTRAINT:
 * - NO automated "auto allocate" feature!
 * - Final stock adjustments and verification MUST be explicitly and manually
 *   confirmed by Admin or Superintendent via the manual confirmation dialog.
 */

import {
  getCollection,
  upsertRecord,
  deleteRecord,
  getActiveUser,
  canApproveOrVerify
} from '../storage.js';
import { OPNAME_LOCATIONS } from '../config.js';
import {
  esc,
  formatNumber,
  formatDateTimeID,
  buildTSV,
  copyToClipboard
} from '../utils/format.js';

let searchQ = '';
let filterLocation = 'all';
let filterStatus = 'all';
let activeTab = 'all'; // 'all' | 'variance'

function openOpnameModal(existing, ctx) {
  const activeUser = getActiveUser();
  const isEdit = Boolean(existing);

  const bodyHtml = `
    <form id="opnForm" class="form-grid">
      <div class="form-group">
        <label class="form-label">Lokasi Stock Opname <span class="req">*</span></label>
        <select id="opnLoc" class="select" required>
          ${OPNAME_LOCATIONS.map((loc) => `<option value="${esc(loc)}" ${existing?.location === loc ? 'selected' : ''}>${esc(loc)}</option>`).join('')}
          ${existing?.location && !OPNAME_LOCATIONS.includes(existing.location) ? `<option value="${esc(existing.location)}" selected>${esc(existing.location)}</option>` : ''}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Kode Barang / SKU</label>
        <input type="text" id="opnCode" class="input mono" value="${esc(existing?.item_code || '')}" placeholder="GS-PLJ-001" />
      </div>
      <div class="form-group full">
        <label class="form-label">Nama Barang / Aset <span class="req">*</span></label>
        <input type="text" id="opnName" class="input" value="${esc(existing?.item_name || '')}" placeholder="Contoh: Kertas HVS A4 80gsm / APAR 6 Kg" required />
      </div>
      <div class="form-group">
        <label class="form-label">Kategori</label>
        <input type="text" id="opnCat" class="input" value="${esc(existing?.category || 'General Services')}" placeholder="ATK / General Services / Aset / Hospitality" />
      </div>
      <div class="form-group">
        <label class="form-label">Satuan</label>
        <input type="text" id="opnUnit" class="input" value="${esc(existing?.unit_measure || 'pcs')}" placeholder="pcs / rim / dus / sak / tabung" />
      </div>
      <div class="form-group">
        <label class="form-label">Stok Sistem <span class="req">*</span></label>
        <input type="number" id="opnSys" class="input tabular-nums" value="${Number(existing?.system_qty ?? 0)}" required />
      </div>
      <div class="form-group">
        <label class="form-label">Hasil Hitung Fisik <span class="req">*</span></label>
        <input type="number" id="opnPhys" class="input tabular-nums" value="${Number(existing?.physical_qty ?? 0)}" required />
      </div>
      <div class="form-group">
        <label class="form-label">Selisih Otomatis (Delta)</label>
        <input type="text" id="opnDeltaPreview" class="input mono tabular-nums fw-700" readonly value="${(Number(existing?.physical_qty ?? 0) - Number(existing?.system_qty ?? 0))}" />
      </div>
      <div class="form-group">
        <label class="form-label">Petugas Hitung</label>
        <input type="text" id="opnBy" class="input" value="${esc(existing?.counted_by || activeUser.name)}" />
      </div>
      <div class="form-group full">
        <label class="form-label">Catatan Temuan / Penyebab Selisih</label>
        <textarea id="opnNotes" class="textarea" rows="2" placeholder="Jelaskan alasan selisih jika ada...">${esc(existing?.notes || '')}</textarea>
      </div>
    </form>
  `;

  ctx.openModal({
    title: isEdit ? `Edit Item Opname — ${existing.item_name}` : 'Catat Item Stock Opname Baru',
    bodyHtml,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="opnCancelBtn">Batal</button>
      <button type="submit" form="opnForm" class="btn btn-primary">Simpan Hasil Hitung (Status Pending)</button>
    `
  });

  const sysEl = document.getElementById('opnSys');
  const physEl = document.getElementById('opnPhys');
  const deltaEl = document.getElementById('opnDeltaPreview');

  const updateDelta = () => {
    const d = (Number(physEl.value) || 0) - (Number(sysEl.value) || 0);
    deltaEl.value = d > 0 ? `+${d}` : String(d);
    deltaEl.style.color = d < 0 ? 'var(--danger-text)' : (d > 0 ? 'var(--info-text)' : 'var(--success-text)');
  };
  sysEl.addEventListener('input', updateDelta);
  physEl.addEventListener('input', updateDelta);
  updateDelta();

  document.getElementById('opnCancelBtn')?.addEventListener('click', ctx.closeModal);
  document.getElementById('opnForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const payload = {
      id: existing?.id,
      location: document.getElementById('opnLoc').value,
      item_code: document.getElementById('opnCode').value.trim(),
      item_name: document.getElementById('opnName').value.trim(),
      category: document.getElementById('opnCat').value.trim() || 'Umum',
      unit_measure: document.getElementById('opnUnit').value.trim() || 'pcs',
      system_qty: Math.round(Number(sysEl.value) || 0),
      physical_qty: Math.round(Number(physEl.value) || 0),
      counted_by: document.getElementById('opnBy').value.trim() || activeUser.name,
      counted_at: new Date().toISOString(),
      status: 'pending', // Always requires explicit manual verification after count edits
      notes: document.getElementById('opnNotes').value.trim()
    };

    const delta = payload.physical_qty - payload.system_qty;
    upsertRecord('stock_opname', payload, {
      logSummary: `${isEdit ? 'Perbarui' : 'Input'} opname ${payload.location}: ${payload.item_name} (Sistem ${payload.system_qty}, Fisik ${payload.physical_qty}, Delta ${delta > 0 ? `+${delta}` : delta})`
    });
    ctx.closeModal();
    ctx.showToast(`Hasil hitung "${payload.item_name}" disimpan (Menunggu Konfirmasi Manual).`, 'success');
    ctx.rerender();
  });
}

/**
 * Explicit Manual Confirmation Modal (NO Auto-Allocate!)
 */
function openManualConfirmModal(item, ctx) {
  if (!canApproveOrVerify()) {
    ctx.showToast('Konfirmasi final Stock Opname hanya dapat dilakukan oleh Admin (Syahrul) atau Superintendent (Agil Megiansah).', 'warning');
    return;
  }
  const user = getActiveUser();
  const delta = (Number(item.physical_qty) || 0) - (Number(item.system_qty) || 0);

  ctx.openModal({
    title: 'Konfirmasi Manual Penyesuaian Stock Opname',
    bodyHtml: `
      <div class="alert-box info">
        <div>
          <strong>Verifikasi Eksplisit (Tanpa Auto-Allocate):</strong><br/>
          Pastikan hasil hitung fisik telah dicek ulang sebelum mengesahkan selisih stok untuk <strong>${esc(item.location)}</strong>.
        </div>
      </div>

      <table class="data-table" style="border:1px solid var(--border-subtle);margin-bottom:14px;">
        <tbody>
          <tr><td class="text-muted">Lokasi</td><td class="fw-600">${esc(item.location)}</td></tr>
          <tr><td class="text-muted">Kode &amp; Nama Barang</td><td class="fw-600"><span class="mono">${esc(item.item_code || '—')}</span> · ${esc(item.item_name)}</td></tr>
          <tr><td class="text-muted">Stok Sistem</td><td class="tabular-nums fw-600">${formatNumber(item.system_qty)} ${esc(item.unit_measure)}</td></tr>
          <tr><td class="text-muted">Hasil Hitung Fisik</td><td class="tabular-nums fw-600">${formatNumber(item.physical_qty)} ${esc(item.unit_measure)}</td></tr>
          <tr>
            <td class="text-muted">Selisih (Delta)</td>
            <td class="tabular-nums fw-700 ${delta < 0 ? 'text-danger' : (delta > 0 ? 'text-success' : '')}">${delta > 0 ? `+${delta}` : delta} ${esc(item.unit_measure)}</td>
          </tr>
          <tr><td class="text-muted">Dihitung Oleh</td><td>${esc(item.counted_by || '—')}</td></tr>
        </tbody>
      </table>

      <div class="form-group" style="margin-bottom:12px;">
        <label class="form-label">Catatan Persetujuan Manual (${esc(user.name)} — ${esc(user.role)})</label>
        <textarea id="confirmNote" class="textarea" rows="2" placeholder="Catatan berita acara / alasan persetujuan selisih...">${esc(item.notes || '')}</textarea>
      </div>

      <label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;cursor:pointer;">
        <input type="checkbox" id="confirmManualCheck" style="margin-top:3px;" />
        <span>Saya (<strong>${esc(user.name)}</strong>) mengonfirmasi secara manual bahwa hasil hitung fisik di atas sudah akurat dan menyetujui pencatatan selisih ini.</span>
      </label>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="cfmCancel">Batal</button>
      <button type="button" class="btn btn-success" id="cfmSubmit" disabled>Sahkan &amp; Verifikasi Manual</button>
    `
  });

  const chk = document.getElementById('confirmManualCheck');
  const submitBtn = document.getElementById('cfmSubmit');
  chk?.addEventListener('change', () => { submitBtn.disabled = !chk.checked; });
  document.getElementById('cfmCancel')?.addEventListener('click', ctx.closeModal);

  submitBtn?.addEventListener('click', () => {
    const finalNotes = document.getElementById('confirmNote')?.value.trim() || item.notes || '';
    upsertRecord('stock_opname', {
      ...item,
      status: 'verified',
      notes: finalNotes
    }, {
      logSummary: `Konfirmasi manual Stock Opname ${item.location}: ${item.item_name} (Delta ${delta > 0 ? `+${delta}` : delta} ${item.unit_measure})`
    });
    ctx.closeModal();
    ctx.showToast(`Stock Opname "${item.item_name}" telah diverifikasi secara manual.`, 'success');
    ctx.rerender();
  });
}

export function renderStockOpname(container, ctx) {
  const allItems = getCollection('stock_opname');
  const locations = Array.from(new Set([...OPNAME_LOCATIONS, ...allItems.map((i) => i.location).filter(Boolean)]));
  const approver = canApproveOrVerify();

  const filtered = allItems.filter((item) => {
    if (filterLocation !== 'all' && item.location !== filterLocation) return false;
    if (filterStatus !== 'all' && item.status !== filterStatus) return false;
    if (activeTab === 'variance' && ((Number(item.physical_qty) || 0) - (Number(item.system_qty) || 0)) === 0) {
      return false;
    }
    if (searchQ) {
      const hay = `${item.location} ${item.item_code} ${item.item_name} ${item.category} ${item.counted_by} ${item.notes}`.toLowerCase();
      if (!hay.includes(searchQ.toLowerCase())) return false;
    }
    return true;
  });

  const pendingCount = allItems.filter((i) => i.status !== 'verified').length;
  const varianceItems = allItems.filter((i) => (Number(i.physical_qty) - Number(i.system_qty)) !== 0);
  const shortageUnits = varianceItems.reduce((s, i) => {
    const d = Number(i.physical_qty) - Number(i.system_qty);
    return d < 0 ? s + Math.abs(d) : s;
  }, 0);
  const surplusUnits = varianceItems.reduce((s, i) => {
    const d = Number(i.physical_qty) - Number(i.system_qty);
    return d > 0 ? s + d : s;
  }, 0);

  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Stock Opname &amp; Inventaris Multi-Lokasi</h1>
        <p class="page-subtitle">Rumah Plajau, Rumah Banjar, Jhonlin Lestari, Hanggar, Lantai 7 &amp; fasilitas privat · Konfirmasi penyesuaian stok 100% manual.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary btn-sm" id="opnImportBtn">Impor Excel / CSV</button>
        <button class="btn btn-secondary btn-sm" id="opnCopyTsvBtn">Salin TSV</button>
        <button class="btn btn-secondary btn-sm" id="opnPrintBtn">Cetak Laporan</button>
        <button class="btn btn-primary btn-sm" id="opnAddBtn">+ Tambah Item Opname</button>
      </div>
    </div>

    <section class="kpi-grid">
      <article class="kpi-card">
        <div class="kpi-label"><span>Total Item Tercatat</span></div>
        <div class="kpi-value">${allItems.length}</div>
        <div class="kpi-meta">Tersebar di ${new Set(allItems.map((i) => i.location)).size} lokasi aktif</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-label"><span>Menunggu Verifikasi Manual</span></div>
        <div class="kpi-value ${pendingCount > 0 ? 'text-warning' : 'text-success'}">${pendingCount}</div>
        <div class="kpi-meta">${allItems.length - pendingCount} sudah diverifikasi</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-label"><span>Item Memiliki Selisih</span></div>
        <div class="kpi-value">${varianceItems.length}</div>
        <div class="kpi-meta">Perlu audit fisik / BA selisih</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-label"><span>Akumulasi Variansi</span></div>
        <div class="kpi-value tabular-nums"><span class="text-danger">-${shortageUnits}</span> / <span class="text-success">+${surplusUnits}</span></div>
        <div class="kpi-meta">Total kurang vs surplus (lintas satuan)</div>
      </article>
    </section>

    <section class="panel">
      <div class="tab-bar">
        <button class="tab-btn ${activeTab === 'all' ? 'active' : ''}" data-opn-tab="all">Semua Inventaris (${allItems.length})</button>
        <button class="tab-btn ${activeTab === 'variance' ? 'active' : ''}" data-opn-tab="variance">Laporan Selisih / Variance Report (${varianceItems.length})</button>
      </div>

      <div class="filter-bar">
        <input type="search" id="opnSearch" class="input input-sm search-input" placeholder="Cari lokasi, kode barang, nama item, petugas..." value="${esc(searchQ)}" />
        <select id="opnFilterLoc" class="select select-sm">
          <option value="all">Semua Lokasi (${locations.length})</option>
          ${locations.map((loc) => `<option value="${esc(loc)}" ${filterLocation === loc ? 'selected' : ''}>${esc(loc)}</option>`).join('')}
        </select>
        <select id="opnFilterStatus" class="select select-sm">
          <option value="all">Semua Status</option>
          <option value="pending" ${filterStatus === 'pending' ? 'selected' : ''}>Pending Konfirmasi</option>
          <option value="verified" ${filterStatus === 'verified' ? 'selected' : ''}>Terverifikasi</option>
        </select>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Lokasi</th>
              <th>Kode &amp; Nama Barang</th>
              <th>Kategori</th>
              <th class="text-right">Stok Sistem</th>
              <th class="text-right">Stok Fisik</th>
              <th class="text-right">Selisih (Delta)</th>
              <th>Petugas &amp; Waktu</th>
              <th>Status</th>
              <th class="text-right col-actions">Aksi Manual</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.length === 0
              ? `<tr><td colspan="9"><div class="empty-state"><h3>Tidak ada item opname ditemukan</h3>Tambah hasil hitung fisik baru atau impor daftar stok dari Excel.</div></td></tr>`
              : filtered.map((o) => {
                  const delta = (Number(o.physical_qty) || 0) - (Number(o.system_qty) || 0);
                  const deltaCls = delta < 0 ? 'badge-danger' : (delta > 0 ? 'badge-info' : 'badge-success');
                  const isVerified = o.status === 'verified';
                  return `
                    <tr>
                      <td class="fw-600" style="white-space:nowrap;">${esc(o.location)}</td>
                      <td>
                        <div class="fw-600">${esc(o.item_name)}</div>
                        <div class="text-muted" style="font-size:12px;"><span class="mono">${esc(o.item_code || '—')}</span>${o.notes ? ` · ${esc(o.notes)}` : ''}</div>
                      </td>
                      <td><span class="badge badge-neutral badge-no-dot">${esc(o.category || 'Umum')}</span></td>
                      <td class="text-right tabular-nums">${formatNumber(o.system_qty)} <span class="text-muted" style="font-size:11.5px;">${esc(o.unit_measure)}</span></td>
                      <td class="text-right tabular-nums fw-700">${formatNumber(o.physical_qty)} <span class="text-muted" style="font-size:11.5px;font-weight:400;">${esc(o.unit_measure)}</span></td>
                      <td class="text-right tabular-nums">
                        <span class="badge ${deltaCls} badge-no-dot tabular-nums">${delta > 0 ? `+${delta}` : delta} ${esc(o.unit_measure)}</span>
                      </td>
                      <td style="font-size:12.5px;white-space:nowrap;">
                        <div>${esc(o.counted_by || '—')}</div>
                        <div class="text-muted" style="font-size:11px;">${formatDateTimeID(o.counted_at)}</div>
                      </td>
                      <td>
                        <span class="badge ${isVerified ? 'badge-success' : 'badge-warning'}">${isVerified ? 'Verified' : 'Pending'}</span>
                      </td>
                      <td class="col-actions">
                        <div class="row-actions">
                          ${!isVerified ? `<button class="btn ${approver ? 'btn-success' : 'btn-secondary'} btn-xs" data-verify="${esc(o.id)}">Konfirmasi</button>` : ''}
                          <button class="btn btn-ghost btn-xs" data-edit="${esc(o.id)}">Edit</button>
                          <button class="btn btn-ghost btn-xs text-danger" data-del="${esc(o.id)}">Hapus</button>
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
  container.querySelectorAll('[data-opn-tab]').forEach((b) => {
    b.addEventListener('click', () => { activeTab = b.dataset.opnTab; renderStockOpname(container, ctx); });
  });
  container.querySelector('#opnSearch')?.addEventListener('input', (e) => {
    searchQ = e.target.value;
    renderStockOpname(container, ctx);
    const el = container.querySelector('#opnSearch');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });
  container.querySelector('#opnFilterLoc')?.addEventListener('change', (e) => { filterLocation = e.target.value; renderStockOpname(container, ctx); });
  container.querySelector('#opnFilterStatus')?.addEventListener('change', (e) => { filterStatus = e.target.value; renderStockOpname(container, ctx); });

  container.querySelector('#opnAddBtn')?.addEventListener('click', () => openOpnameModal(null, ctx));
  container.querySelector('#opnPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelector('#opnImportBtn')?.addEventListener('click', () => {
    ctx.openDataLoader('stock_opname', () => ctx.rerender());
  });

  container.querySelector('#opnCopyTsvBtn')?.addEventListener('click', async () => {
    const headers = ['Lokasi', 'Kode Barang', 'Nama Barang', 'Kategori', 'Stok Sistem', 'Stok Fisik', 'Delta', 'Satuan', 'Petugas', 'Status', 'Catatan'];
    const rows = filtered.map((o) => [
      o.location, o.item_code, o.item_name, o.category,
      o.system_qty, o.physical_qty, (Number(o.physical_qty) - Number(o.system_qty)),
      o.unit_measure, o.counted_by, o.status, o.notes
    ]);
    const ok = await copyToClipboard(buildTSV(headers, rows));
    ctx.showToast(ok ? `${filtered.length} baris Stock Opname disalin sebagai TSV.` : 'Gagal menyalin TSV.', ok ? 'success' : 'danger');
  });

  container.querySelectorAll('[data-verify]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = allItems.find((x) => x.id === b.dataset.verify);
      if (target) openManualConfirmModal(target, ctx);
    });
  });

  container.querySelectorAll('[data-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = allItems.find((x) => x.id === b.dataset.edit);
      if (target) openOpnameModal(target, ctx);
    });
  });

  container.querySelectorAll('[data-del]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = allItems.find((x) => x.id === b.dataset.del);
      if (target && confirm(`Hapus item opname "${target.item_name}" di ${target.location}?`)) {
        deleteRecord('stock_opname', target.id, { logSummary: `Hapus opname ${target.location}: ${target.item_name}` });
        ctx.showToast(`Item "${target.item_name}" dihapus.`, 'warning');
        ctx.rerender();
      }
    });
  });
}
