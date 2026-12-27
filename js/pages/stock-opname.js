/**
 * JG-GA Holding Command Center — Module 5: Stock Opname & Multi-Location Inventory (v2.0)
 *
 * Dedicated Single-Operator Edition for Syahrul:
 * - Zero-cursor-jump live search, sortable columns, & pagination
 * - Inline quick-count (`Stok Fisik`) input directly in the table (resets status to Pending)
 * - Explicit Manual Confirmation by Syahrul (single or bulk review dialog) — STRICTLY NO AUTO-ALLOCATE
 * - 1-click Printable Official "Berita Acara Stock Opname" with signature blocks
 */

import {
  getCollection,
  upsertRecord,
  bulkUpdateRecords,
  getActiveUser
} from '../storage.js';
import { OPNAME_LOCATIONS, FIELD_STAFF_SUGGESTIONS } from '../config.js';
import {
  esc,
  formatNumber,
  formatDateTimeID,
  buildTSV,
  copyToClipboard
} from '../utils/format.js';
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
  filterLocation: 'all',
  filterStatus: 'all',
  activeTab: 'all', // 'all' | 'variance'
  sort: { key: 'location', dir: 'asc' },
  page: 1,
  pageSize: 25,
  selectedIds: new Set()
};

function getFilteredOpname(allItems) {
  const q = viewState.searchQ.trim().toLowerCase();
  const filtered = allItems.filter((item) => {
    if (viewState.filterLocation !== 'all' && item.location !== viewState.filterLocation) return false;
    if (viewState.filterStatus !== 'all' && item.status !== viewState.filterStatus) return false;
    if (viewState.activeTab === 'variance' && ((Number(item.physical_qty) || 0) - (Number(item.system_qty) || 0)) === 0) {
      return false;
    }
    if (q) {
      const hay = `${item.location} ${item.item_code} ${item.item_name} ${item.category} ${item.counted_by} ${item.notes || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return sortItems(filtered, viewState.sort.key, viewState.sort.dir, {
    location: (o) => o.location || '',
    item_name: (o) => o.item_name || '',
    category: (o) => o.category || '',
    system_qty: (o) => Number(o.system_qty) || 0,
    physical_qty: (o) => Number(o.physical_qty) || 0,
    delta: (o) => (Number(o.physical_qty) || 0) - (Number(o.system_qty) || 0),
    status: (o) => o.status || ''
  });
}

function openOpnameModal(existing, ctx) {
  const activeUser = getActiveUser();
  const isEdit = Boolean(existing);

  const bodyHtml = `
    <form id="opnForm" class="form-grid">
      <div class="form-group">
        <label class="form-label" for="opnLoc">Lokasi Stock Opname <span class="req">*</span></label>
        <select id="opnLoc" class="select" required>
          ${OPNAME_LOCATIONS.map((loc) => `<option value="${esc(loc)}" ${(existing?.location || (viewState.filterLocation !== 'all' ? viewState.filterLocation : '')) === loc ? 'selected' : ''}>${esc(loc)}</option>`).join('')}
          ${existing?.location && !OPNAME_LOCATIONS.includes(existing.location) ? `<option value="${esc(existing.location)}" selected>${esc(existing.location)}</option>` : ''}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label" for="opnCode">Kode Barang / SKU</label>
        <input type="text" id="opnCode" class="input mono" value="${esc(existing?.item_code || '')}" placeholder="GS-PLJ-001" />
      </div>
      <div class="form-group full">
        <label class="form-label" for="opnName">Nama Barang / Aset <span class="req">*</span></label>
        <input type="text" id="opnName" class="input" value="${esc(existing?.item_name || '')}" placeholder="Contoh: Kertas HVS A4 80gsm / APAR 6 Kg" required />
      </div>
      <div class="form-group">
        <label class="form-label" for="opnCat">Kategori</label>
        <input type="text" id="opnCat" class="input" value="${esc(existing?.category || 'General Services')}" placeholder="ATK / General Services / Aset / Hospitality" />
      </div>
      <div class="form-group">
        <label class="form-label" for="opnUnit">Satuan</label>
        <input type="text" id="opnUnit" class="input" value="${esc(existing?.unit_measure || 'pcs')}" placeholder="pcs / rim / dus / sak / tabung" />
      </div>
      <div class="form-group">
        <label class="form-label" for="opnSys">Stok Sistem <span class="req">*</span></label>
        <input type="number" id="opnSys" class="input tabular-nums" value="${Number(existing?.system_qty ?? 0)}" required />
      </div>
      <div class="form-group">
        <label class="form-label" for="opnPhys">Hasil Hitung Fisik <span class="req">*</span></label>
        <input type="number" id="opnPhys" class="input tabular-nums" value="${Number(existing?.physical_qty ?? 0)}" required />
      </div>
      <div class="form-group">
        <label class="form-label" for="opnDeltaPreview">Selisih Otomatis (Delta)</label>
        <input type="text" id="opnDeltaPreview" class="input mono tabular-nums fw-700" readonly value="${(Number(existing?.physical_qty ?? 0) - Number(existing?.system_qty ?? 0))}" />
      </div>
      <div class="form-group">
        <label class="form-label" for="opnBy">Petugas Hitung Lapangan</label>
        <input type="text" id="opnBy" list="opnStaffList" class="input" value="${esc(existing?.counted_by || activeUser.name)}" />
        ${renderDatalist('opnStaffList', FIELD_STAFF_SUGGESTIONS)}
      </div>
      <div class="form-group full">
        <label class="form-label" for="opnNotes">Catatan Temuan / Penyebab Selisih</label>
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
      status: 'pending',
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
 * Explicit Manual Confirmation Modal (Single or Bulk — ZERO Auto-Allocate!)
 */
function openManualConfirmModal(itemsToVerify, ctx, onVerified) {
  const list = Array.isArray(itemsToVerify) ? itemsToVerify : [itemsToVerify];
  const user = getActiveUser();

  ctx.openModal({
    title: list.length === 1
      ? 'Konfirmasi Manual Penyesuaian Stock Opname'
      : `Konfirmasi Manual ${list.length} Item Stock Opname`,
    size: list.length > 1 ? 'lg' : 'md',
    bodyHtml: `
      <div class="alert-box info">
        <div>
          <strong>Verifikasi Eksplisit (Tanpa Auto-Allocate):</strong><br/>
          Periksa kembali rincian stok sistem vs fisik di bawah ini sebelum disahkan secara manual oleh <strong>${esc(user.name)}</strong>.
        </div>
      </div>

      <div class="table-wrap" style="border:1px solid var(--border-subtle);border-radius:var(--radius-sm);margin-bottom:14px;max-height:240px;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Lokasi</th>
              <th>Barang</th>
              <th class="text-right">Sistem</th>
              <th class="text-right">Fisik</th>
              <th class="text-right">Delta</th>
            </tr>
          </thead>
          <tbody>
            ${list.map((item) => {
              const delta = (Number(item.physical_qty) || 0) - (Number(item.system_qty) || 0);
              return `
                <tr>
                  <td class="fw-600">${esc(item.location)}</td>
                  <td><span class="mono">${esc(item.item_code || '—')}</span> · ${esc(item.item_name)}</td>
                  <td class="text-right tabular-nums">${formatNumber(item.system_qty)} ${esc(item.unit_measure)}</td>
                  <td class="text-right tabular-nums fw-700">${formatNumber(item.physical_qty)} ${esc(item.unit_measure)}</td>
                  <td class="text-right tabular-nums fw-700 ${delta < 0 ? 'text-danger' : (delta > 0 ? 'text-success' : '')}">${delta > 0 ? `+${delta}` : delta} ${esc(item.unit_measure)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>

      ${list.length === 1 ? `
        <div class="form-group" style="margin-bottom:12px;">
          <label class="form-label" for="confirmNote">Catatan Pengesahan (${esc(user.name)})</label>
          <textarea id="confirmNote" class="textarea" rows="2" placeholder="Catatan berita acara / alasan persetujuan selisih...">${esc(list[0].notes || '')}</textarea>
        </div>
      ` : ''}

      <label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;cursor:pointer;">
        <input type="checkbox" id="confirmManualCheck" class="row-check" style="margin-top:2px;" />
        <span>Saya (<strong>${esc(user.name)}</strong>) telah memeriksa secara manual hasil hitung fisik di atas dan mengesahkan pencatatan selisih ini.</span>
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
    if (list.length === 1) {
      const item = list[0];
      const delta = (Number(item.physical_qty) || 0) - (Number(item.system_qty) || 0);
      const finalNotes = document.getElementById('confirmNote')?.value.trim() ?? (item.notes || '');
      upsertRecord('stock_opname', {
        ...item,
        status: 'verified',
        notes: finalNotes
      }, {
        logSummary: `Konfirmasi manual Stock Opname ${item.location}: ${item.item_name} (Delta ${delta > 0 ? `+${delta}` : delta} ${item.unit_measure})`
      });
    } else {
      bulkUpdateRecords('stock_opname', list.map((i) => i.id), { status: 'verified' }, {
        logSummary: `Konfirmasi manual ${list.length} item Stock Opname oleh ${user.name}`
      });
    }
    ctx.closeModal();
    ctx.showToast(`${list.length} item Stock Opname berhasil diverifikasi secara manual.`, 'success');
    if (typeof onVerified === 'function') onVerified();
  });
}

function openBeritaAcaraOpname(items, ctx) {
  const locTitle = viewState.filterLocation === 'all' ? 'Seluruh Lokasi Operasional GA' : viewState.filterLocation;
  const varianceCount = items.filter((i) => (Number(i.physical_qty) - Number(i.system_qty)) !== 0).length;

  openOfficialDocumentPreview(ctx, {
    title: 'BERITA ACARA STOCK OPNAME & INVENTARIS GA',
    subtitle: `Lokasi: ${locTitle} | Total Item: ${items.length} (${varianceCount} Item Berselisih)`,
    rightSignerTitle: 'Saksi / Petugas Lokasi',
    metaRows: [
      ['Cakupan Lokasi', locTitle],
      ['Jumlah Item Diperiksa', `${items.length} Item (${items.filter((i) => i.status === 'verified').length} Terverifikasi, ${items.filter((i) => i.status !== 'verified').length} Pending)`],
      ['Item Memiliki Selisih', `${varianceCount} Item`]
    ],
    tableHeaders: ['Lokasi', 'Kode', 'Nama Barang', 'Sistem', 'Fisik', 'Delta', 'Satuan', 'Petugas', 'Status'],
    tableRows: items.map((o) => {
      const d = (Number(o.physical_qty) || 0) - (Number(o.system_qty) || 0);
      return [
        o.location,
        o.item_code || '—',
        o.item_name,
        String(o.system_qty),
        String(o.physical_qty),
        d > 0 ? `+${d}` : String(d),
        o.unit_measure,
        o.counted_by || '—',
        o.status === 'verified' ? 'Verified' : 'Pending'
      ];
    }),
    footerNote: 'Berita Acara ini dibuat berdasarkan perhitungan fisik aktual tanpa alokasi otomatis (100% konfirmasi manual).'
  });
}

export function renderStockOpname(container, ctx) {
  const allItemsInit = getCollection('stock_opname');
  const locations = Array.from(new Set([...OPNAME_LOCATIONS, ...allItemsInit.map((i) => i.location).filter(Boolean)]));

  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Stock Opname &amp; Inventaris Multi-Lokasi</h1>
        <p class="page-subtitle">Rumah Plajau, Rumah Banjar, Jhonlin Lestari, Hanggar, Lantai 7 &amp; fasilitas privat · Konfirmasi stok 100% manual.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary btn-sm" id="opnImportBtn">Impor Excel / CSV</button>
        <button class="btn btn-secondary btn-sm" id="opnCopyTsvBtn">Salin TSV</button>
        <button class="btn btn-secondary btn-sm" id="opnBaBtn">Berita Acara</button>
        <button class="btn btn-primary btn-sm" id="opnAddBtn">+ Tambah Item Opname</button>
      </div>
    </div>

    <section class="kpi-grid" id="opnKpiRegion"></section>

    <section class="panel">
      <div class="tab-bar" id="opnTabBar"></div>

      <div class="filter-bar">
        <input type="search" id="opnSearch" class="input input-sm search-input" placeholder="Cari lokasi, kode barang, nama item, petugas..." value="${esc(viewState.searchQ)}" aria-label="Cari stock opname" />
        <select id="opnFilterLoc" class="select select-sm" aria-label="Filter Lokasi">
          <option value="all">Semua Lokasi (${locations.length})</option>
          ${locations.map((loc) => `<option value="${esc(loc)}" ${viewState.filterLocation === loc ? 'selected' : ''}>${esc(loc)}</option>`).join('')}
        </select>
        <select id="opnFilterStatus" class="select select-sm" aria-label="Filter Status">
          <option value="all">Semua Status</option>
          <option value="pending" ${viewState.filterStatus === 'pending' ? 'selected' : ''}>Pending Konfirmasi</option>
          <option value="verified" ${viewState.filterStatus === 'verified' ? 'selected' : ''}>Terverifikasi</option>
        </select>
      </div>

      <div id="opnBulkRegion"></div>
      <div id="opnTableRegion"></div>
    </section>
  `;

  function updateRegions() {
    const allItems = getCollection('stock_opname');
    const filtered = getFilteredOpname(allItems);

    const validIds = new Set(allItems.map((i) => i.id));
    for (const id of [...viewState.selectedIds]) {
      if (!validIds.has(id)) viewState.selectedIds.delete(id);
    }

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

    container.querySelector('#opnKpiRegion').innerHTML = `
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
    `;

    const tabBar = container.querySelector('#opnTabBar');
    tabBar.innerHTML = `
      <button class="tab-btn ${viewState.activeTab === 'all' ? 'active' : ''}" data-opn-tab="all">Semua Inventaris (${allItems.length})</button>
      <button class="tab-btn ${viewState.activeTab === 'variance' ? 'active' : ''}" data-opn-tab="variance">Laporan Selisih / Variance Report (${varianceItems.length})</button>
    `;
    tabBar.querySelectorAll('[data-opn-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        viewState.activeTab = b.dataset.opnTab;
        viewState.page = 1;
        updateRegions();
      });
    });

    const bulkEl = container.querySelector('#opnBulkRegion');
    if (viewState.selectedIds.size > 0) {
      const selItems = allItems.filter((i) => viewState.selectedIds.has(i.id));
      const pendingSel = selItems.filter((i) => i.status !== 'verified');
      bulkEl.innerHTML = `
        <div class="bulk-bar no-print">
          <div><strong>${selItems.length}</strong> item opname dipilih (${pendingSel.length} pending konfirmasi)</div>
          <div class="bulk-bar-actions">
            ${pendingSel.length > 0 ? `<button type="button" class="btn btn-success btn-xs" id="opnBulkVerifyBtn">Konfirmasi Manual (${pendingSel.length})</button>` : ''}
            <button type="button" class="btn btn-secondary btn-xs" id="opnBulkBaBtn">Berita Acara Terpilih</button>
            <button type="button" class="btn btn-secondary btn-xs" id="opnBulkTsvBtn">Salin TSV Terpilih</button>
            <button type="button" class="btn btn-danger btn-xs" id="opnBulkDelBtn">Hapus</button>
            <button type="button" class="btn btn-ghost btn-xs" id="opnBulkClearBtn">Batal</button>
          </div>
        </div>
      `;
    } else {
      bulkEl.innerHTML = '';
    }

    const paged = paginateItems(filtered, viewState.page, viewState.pageSize);
    viewState.page = paged.page;
    const allPageSelected = paged.items.length > 0 && paged.items.every((o) => viewState.selectedIds.has(o.id));
    const tableRegion = container.querySelector('#opnTableRegion');

    tableRegion.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th class="col-check"><input type="checkbox" class="row-check" id="opnSelectAllPage" ${allPageSelected ? 'checked' : ''} aria-label="Pilih semua di halaman ini" /></th>
              ${renderSortTh('Lokasi', 'location', viewState.sort)}
              ${renderSortTh('Kode & Nama Barang', 'item_name', viewState.sort)}
              ${renderSortTh('Kategori', 'category', viewState.sort)}
              ${renderSortTh('Stok Sistem', 'system_qty', viewState.sort, { align: 'right' })}
              ${renderSortTh('Stok Fisik (Edit Cepat)', 'physical_qty', viewState.sort, { align: 'right' })}
              ${renderSortTh('Delta', 'delta', viewState.sort, { align: 'right' })}
              <th>Petugas &amp; Waktu</th>
              ${renderSortTh('Status', 'status', viewState.sort)}
              <th class="text-right col-actions">Aksi Manual</th>
            </tr>
          </thead>
          <tbody>
            ${paged.items.length === 0
              ? `<tr><td colspan="10"><div class="empty-state"><h3>Tidak ada item opname ditemukan</h3>Tambah hasil hitung fisik baru atau impor daftar stok dari Excel.</div></td></tr>`
              : paged.items.map((o) => {
                  const delta = (Number(o.physical_qty) || 0) - (Number(o.system_qty) || 0);
                  const deltaCls = delta < 0 ? 'badge-danger' : (delta > 0 ? 'badge-info' : 'badge-success');
                  const isVerified = o.status === 'verified';
                  const checked = viewState.selectedIds.has(o.id);
                  return `
                    <tr class="${checked ? 'row-selected' : ''}">
                      <td class="col-check"><input type="checkbox" class="row-check" data-opn-check="${esc(o.id)}" ${checked ? 'checked' : ''} aria-label="Pilih ${esc(o.item_name)}" /></td>
                      <td class="fw-600" style="white-space:nowrap;">${esc(o.location)}</td>
                      <td>
                        <div class="fw-600">${esc(o.item_name)}</div>
                        <div class="text-muted" style="font-size:12px;"><span class="mono">${esc(o.item_code || '—')}</span>${o.notes ? ` · ${esc(o.notes)}` : ''}</div>
                      </td>
                      <td><span class="badge badge-neutral badge-no-dot">${esc(o.category || 'Umum')}</span></td>
                      <td class="text-right tabular-nums">${formatNumber(o.system_qty)} <span class="text-muted" style="font-size:11.5px;">${esc(o.unit_measure)}</span></td>
                      <td class="text-right" style="white-space:nowrap;">
                        <input type="number" class="input qty-inline-input" data-inline-phys="${esc(o.id)}" value="${Number(o.physical_qty)}" aria-label="Ubah stok fisik ${esc(o.item_name)}" title="Ubah cepat hasil hitung fisik (otomatis kembali ke status Pending untuk konfirmasi manual)" />
                        <span class="text-muted" style="font-size:11.5px;">${esc(o.unit_measure)}</span>
                      </td>
                      <td class="text-right tabular-nums">
                        <span class="badge ${deltaCls} badge-no-dot tabular-nums">${delta > 0 ? `+${delta}` : delta} ${esc(o.unit_measure)}</span>
                      </td>
                      <td style="font-size:12px;white-space:nowrap;">
                        <div>${esc(o.counted_by || 'Syahrul')}</div>
                        <div class="text-muted" style="font-size:11px;">${formatDateTimeID(o.counted_at)}</div>
                      </td>
                      <td>
                        <span class="badge ${isVerified ? 'badge-success' : 'badge-warning'}">${isVerified ? 'Verified' : 'Pending'}</span>
                      </td>
                      <td class="col-actions">
                        <div class="row-actions">
                          ${!isVerified ? `<button class="btn btn-success btn-xs" data-verify="${esc(o.id)}">Konfirmasi</button>` : ''}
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
      ${renderPaginationBar(paged, viewState.pageSize)}
    `;

    bindSortHeaders(tableRegion, viewState.sort, updateRegions);
    bindPaginationBar(tableRegion, viewState, updateRegions);

    // Inline physical count change (explicitly sets status back to 'pending' so manual verification remains mandatory!)
    tableRegion.querySelectorAll('[data-inline-phys]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const target = allItems.find((x) => x.id === inp.dataset.inlinePhys);
        if (!target) return;
        const newPhys = Math.round(Number(inp.value) || 0);
        if (newPhys === Number(target.physical_qty)) return;
        const d = newPhys - (Number(target.system_qty) || 0);
        upsertRecord('stock_opname', {
          ...target,
          physical_qty: newPhys,
          counted_at: new Date().toISOString(),
          status: 'pending'
        }, {
          logSummary: `Ubah cepat stok fisik ${target.location}: ${target.item_name} -> ${newPhys} (Delta ${d > 0 ? `+${d}` : d}, status Pending)`
        });
        ctx.showToast(`Stok fisik "${target.item_name}" diperbarui ke ${newPhys} (Status Pending Konfirmasi).`, 'info');
        updateRegions();
      });
    });

    // Checkboxes
    tableRegion.querySelector('#opnSelectAllPage')?.addEventListener('change', (e) => {
      paged.items.forEach((o) => {
        if (e.target.checked) viewState.selectedIds.add(o.id);
        else viewState.selectedIds.delete(o.id);
      });
      updateRegions();
    });
    tableRegion.querySelectorAll('[data-opn-check]').forEach((chk) => {
      chk.addEventListener('change', () => {
        if (chk.checked) viewState.selectedIds.add(chk.dataset.opnCheck);
        else viewState.selectedIds.delete(chk.dataset.opnCheck);
        updateRegions();
      });
    });

    // Bulk actions
    bulkEl.querySelector('#opnBulkVerifyBtn')?.addEventListener('click', () => {
      const pendingSel = allItems.filter((i) => viewState.selectedIds.has(i.id) && i.status !== 'verified');
      if (pendingSel.length) {
        openManualConfirmModal(pendingSel, ctx, () => {
          viewState.selectedIds.clear();
          updateRegions();
        });
      }
    });
    bulkEl.querySelector('#opnBulkBaBtn')?.addEventListener('click', () => {
      const sel = filtered.filter((i) => viewState.selectedIds.has(i.id));
      openBeritaAcaraOpname(sel, ctx);
    });
    bulkEl.querySelector('#opnBulkTsvBtn')?.addEventListener('click', async () => {
      const sel = filtered.filter((i) => viewState.selectedIds.has(i.id));
      const headers = ['Lokasi', 'Kode Barang', 'Nama Barang', 'Kategori', 'Stok Sistem', 'Stok Fisik', 'Delta', 'Satuan', 'Petugas', 'Status', 'Catatan'];
      const rows = sel.map((o) => [o.location, o.item_code, o.item_name, o.category, o.system_qty, o.physical_qty, Number(o.physical_qty) - Number(o.system_qty), o.unit_measure, o.counted_by, o.status, o.notes]);
      const ok = await copyToClipboard(buildTSV(headers, rows));
      ctx.showToast(ok ? `${sel.length} baris Stock Opname terpilih disalin ke TSV.` : 'Gagal menyalin.', ok ? 'success' : 'danger');
    });
    bulkEl.querySelector('#opnBulkDelBtn')?.addEventListener('click', () => {
      const ids = [...viewState.selectedIds];
      confirmAction(ctx, {
        title: 'Hapus Item Opname Terpilih',
        message: `Hapus ${ids.length} item Stock Opname terpilih?`,
        confirmLabel: `Hapus ${ids.length} Item`,
        onConfirm: () => {
          viewState.selectedIds.clear();
          ctx.deleteWithUndo('stock_opname', ids, `${ids.length} item opname`);
        }
      });
    });
    bulkEl.querySelector('#opnBulkClearBtn')?.addEventListener('click', () => {
      viewState.selectedIds.clear();
      updateRegions();
    });

    // Row actions
    tableRegion.querySelectorAll('[data-verify]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = allItems.find((x) => x.id === b.dataset.verify);
        if (target) openManualConfirmModal(target, ctx, updateRegions);
      });
    });
    tableRegion.querySelectorAll('[data-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = allItems.find((x) => x.id === b.dataset.edit);
        if (target) openOpnameModal(target, ctx);
      });
    });
    tableRegion.querySelectorAll('[data-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = allItems.find((x) => x.id === b.dataset.del);
        if (!target) return;
        confirmAction(ctx, {
          title: 'Hapus Item Stock Opname',
          message: `Hapus item "${target.item_name}" di lokasi ${target.location}?`,
          confirmLabel: 'Hapus Item',
          onConfirm: () => ctx.deleteWithUndo('stock_opname', [target.id], `Opname ${target.item_name}`)
        });
      });
    });
  }

  // Static listeners
  container.querySelector('#opnSearch')?.addEventListener('input', (e) => {
    viewState.searchQ = e.target.value;
    viewState.page = 1;
    updateRegions();
  });
  container.querySelector('#opnFilterLoc')?.addEventListener('change', (e) => {
    viewState.filterLocation = e.target.value;
    viewState.page = 1;
    updateRegions();
  });
  container.querySelector('#opnFilterStatus')?.addEventListener('change', (e) => {
    viewState.filterStatus = e.target.value;
    viewState.page = 1;
    updateRegions();
  });

  container.querySelector('#opnAddBtn')?.addEventListener('click', () => openOpnameModal(null, ctx));
  container.querySelector('#opnBaBtn')?.addEventListener('click', () => openBeritaAcaraOpname(getFilteredOpname(getCollection('stock_opname')), ctx));
  container.querySelector('#opnImportBtn')?.addEventListener('click', () => {
    ctx.openDataLoader('stock_opname', () => ctx.rerender());
  });
  container.querySelector('#opnCopyTsvBtn')?.addEventListener('click', async () => {
    const filtered = getFilteredOpname(getCollection('stock_opname'));
    const headers = ['Lokasi', 'Kode Barang', 'Nama Barang', 'Kategori', 'Stok Sistem', 'Stok Fisik', 'Delta', 'Satuan', 'Petugas', 'Status', 'Catatan'];
    const rows = filtered.map((o) => [
      o.location, o.item_code, o.item_name, o.category,
      o.system_qty, o.physical_qty, (Number(o.physical_qty) - Number(o.system_qty)),
      o.unit_measure, o.counted_by, o.status, o.notes
    ]);
    const ok = await copyToClipboard(buildTSV(headers, rows));
    ctx.showToast(ok ? `${filtered.length} baris Stock Opname disalin sebagai TSV.` : 'Gagal menyalin TSV.', ok ? 'success' : 'danger');
  });

  updateRegions();
}
