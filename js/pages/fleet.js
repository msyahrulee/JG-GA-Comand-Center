/**
 * JG-GA Holding Command Center — Module 3: Rental Fleet Tracking & Driver Admin (v2.0)
 *
 * Power-User Features for Syahrul:
 * - Zero-cursor-jump live search
 * - Quick expiry filter chips (Semua, Kritis <= H-7, H-30, Servis)
 * - Clickable column sorting + pagination
 * - 3 analytical views: Daftar Armada, Rekap Biaya per Unit Bisnis, & Rekap Biaya per Vendor
 * - 1-click Duplicate row, Driver autocomplete datalist, Maintenance Log modal, & Undo delete
 */

import {
  getCollection,
  upsertRecord,
  deleteRecords,
  getUnitShort,
  getUnitLabel
} from '../storage.js';
import { DRIVER_SUGGESTIONS } from '../config.js';
import {
  esc,
  formatRupiah,
  formatDateID,
  todayISO,
  daysUntil,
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
  renderDatalist
} from '../utils/ui.js';

const viewState = {
  searchQ: '',
  filterUnit: 'all',
  filterStatus: 'all',
  expiryChip: 'all', // 'all' | 'h7' | 'h30' | 'maint'
  subTab: 'vehicles', // 'vehicles' | 'rollup_unit' | 'rollup_vendor'
  sort: { key: 'contract_end', dir: 'asc' },
  page: 1,
  pageSize: 25
};

const FLEET_STATUS = {
  active: { label: 'Aktif', cls: 'badge-success' },
  maintenance: { label: 'Perawatan', cls: 'badge-warning' },
  inactive: { label: 'Nonaktif', cls: 'badge-neutral' }
};

function getFilteredFleet(allFleet) {
  const q = viewState.searchQ.trim().toLowerCase();
  const filtered = allFleet.filter((f) => {
    if (viewState.filterUnit !== 'all' && f.unit_id !== viewState.filterUnit) return false;
    if (viewState.filterStatus !== 'all' && f.status !== viewState.filterStatus) return false;

    const left = daysUntil(f.contract_end);
    if (viewState.expiryChip === 'h7' && !(f.status !== 'inactive' && left !== null && left <= 7)) return false;
    if (viewState.expiryChip === 'h30' && !(f.status !== 'inactive' && left !== null && left <= 30)) return false;
    if (viewState.expiryChip === 'maint' && f.status !== 'maintenance') return false;

    if (q) {
      const hay = `${f.plate_number} ${f.vehicle_model} ${f.vendor_name} ${f.driver_name} ${getUnitLabel(f.unit_id)} ${f.notes || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return sortItems(filtered, viewState.sort.key, viewState.sort.dir, {
    plate_number: (f) => f.plate_number || '',
    vehicle_model: (f) => f.vehicle_model || '',
    unit: (f) => getUnitShort(f.unit_id),
    driver_name: (f) => f.driver_name || '',
    contract_end: (f) => f.contract_end || '9999-12-31',
    monthly_cost: (f) => Number(f.monthly_cost) || 0,
    status: (f) => f.status || ''
  });
}

function openFleetModal(existing, ctx, { isDuplicate = false } = {}) {
  const units = getCollection('units');
  const isEdit = Boolean(existing) && !isDuplicate;

  const bodyHtml = `
    <form id="fleetForm" class="form-grid">
      <div class="form-group">
        <label class="form-label" for="fltPlate">Nomor Polisi / Plat <span class="req">*</span></label>
        <input type="text" id="fltPlate" class="input mono fw-600" value="${esc(isEdit ? existing.plate_number : '')}" placeholder="DA 1482 JG" required />
      </div>
      <div class="form-group">
        <label class="form-label" for="fltUnit">Unit Bisnis Pengguna</label>
        <select id="fltUnit" class="select">
          <option value="">— Pilih Unit Bisnis —</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${existing?.unit_id === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label" for="fltModel">Model / Tipe Kendaraan <span class="req">*</span></label>
        <input type="text" id="fltModel" class="input" value="${esc(existing?.vehicle_model || '')}" placeholder="Contoh: Toyota Innova Zenix 2.0 Q HV" required />
      </div>
      <div class="form-group">
        <label class="form-label" for="fltVendor">Vendor / Perusahaan Rental</label>
        <input type="text" id="fltVendor" class="input" value="${esc(existing?.vendor_name || '')}" placeholder="PT Mitra Armada Nusantara" />
      </div>
      <div class="form-group">
        <label class="form-label" for="fltDriver">Nama Driver Ditugaskan</label>
        <input type="text" id="fltDriver" list="fltDriverList" class="input" value="${esc(isEdit ? (existing?.driver_name || '') : '')}" placeholder="Dony Krisdiyanto / Kasiran / Agus Sutikno" />
        ${renderDatalist('fltDriverList', DRIVER_SUGGESTIONS)}
      </div>
      <div class="form-group">
        <label class="form-label" for="fltStart">Mulai Kontrak</label>
        <input type="date" id="fltStart" class="input" value="${esc(existing?.contract_start || todayISO())}" />
      </div>
      <div class="form-group">
        <label class="form-label" for="fltEnd">Akhir Kontrak (Jatuh Tempo)</label>
        <input type="date" id="fltEnd" class="input" value="${esc(existing?.contract_end || '')}" />
      </div>
      <div class="form-group">
        <label class="form-label" for="fltCost">Biaya Sewa / Bulan (Rp)</label>
        <input type="number" id="fltCost" class="input tabular-nums" min="0" step="1000" value="${Number(existing?.monthly_cost) || 0}" />
      </div>
      <div class="form-group">
        <label class="form-label" for="fltStatus">Status Armada</label>
        <select id="fltStatus" class="select">
          <option value="active" ${(existing?.status || 'active') === 'active' ? 'selected' : ''}>Aktif</option>
          <option value="maintenance" ${existing?.status === 'maintenance' ? 'selected' : ''}>Perawatan / Servis</option>
          <option value="inactive" ${existing?.status === 'inactive' ? 'selected' : ''}>Nonaktif / Kontrak Berakhir</option>
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label" for="fltNotes">Catatan Penugasan</label>
        <textarea id="fltNotes" class="textarea" rows="2">${esc(existing?.notes || '')}</textarea>
      </div>
    </form>
  `;

  ctx.openModal({
    title: isEdit
      ? `Edit Armada — ${existing.plate_number}`
      : isDuplicate
        ? `Duplikat Kontrak Armada (${existing.vehicle_model})`
        : 'Tambah Kendaraan Sewa & Penugasan Driver',
    bodyHtml,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="fltCancelBtn">Batal</button>
      <button type="submit" form="fleetForm" class="btn btn-primary">${isEdit ? 'Simpan Perubahan' : 'Simpan Armada'}</button>
    `
  });

  document.getElementById('fltCancelBtn')?.addEventListener('click', ctx.closeModal);
  document.getElementById('fleetForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const plate = document.getElementById('fltPlate').value.trim().toUpperCase().replace(/\s+/g, ' ');
    const allFleet = getCollection('fleet');
    const dup = allFleet.some((f) => f.id !== (isEdit ? existing.id : null) && f.plate_number.toUpperCase() === plate);
    if (dup) {
      ctx.showToast(`Nomor Polisi "${plate}" sudah terdaftar di sistem.`, 'danger');
      return;
    }

    const payload = {
      id: isEdit ? existing.id : undefined,
      plate_number: plate,
      unit_id: document.getElementById('fltUnit').value,
      vehicle_model: document.getElementById('fltModel').value.trim(),
      vendor_name: document.getElementById('fltVendor').value.trim(),
      driver_name: document.getElementById('fltDriver').value.trim(),
      contract_start: document.getElementById('fltStart').value,
      contract_end: document.getElementById('fltEnd').value,
      monthly_cost: Number(document.getElementById('fltCost').value) || 0,
      status: document.getElementById('fltStatus').value,
      notes: document.getElementById('fltNotes').value.trim()
    };

    upsertRecord('fleet', payload, {
      logSummary: `${isEdit ? 'Perbarui' : 'Tambah'} armada ${payload.plate_number} (${payload.vehicle_model}, Driver: ${payload.driver_name || '—'})`
    });
    ctx.closeModal();
    ctx.showToast(`Armada ${payload.plate_number} berhasil disimpan.`, 'success');
    ctx.rerender();
  });
}

function openMaintenanceModal(vehicle, ctx) {
  function draw() {
    const logs = getCollection('fleet_maintenance')
      .filter((m) => m.fleet_id === vehicle.id || m.plate_number === vehicle.plate_number)
      .sort((a, b) => String(b.service_date || '').localeCompare(String(a.service_date || '')));
    const totalMaintCost = logs.reduce((s, l) => s + (Number(l.cost) || 0), 0);

    ctx.openModal({
      title: `Log Perawatan & Servis — ${vehicle.plate_number} (${vehicle.vehicle_model})`,
      size: 'lg',
      bodyHtml: `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px;">
          <div class="text-secondary" style="font-size:13px;">Driver: <strong>${esc(vehicle.driver_name || '—')}</strong> · Vendor: <strong>${esc(vehicle.vendor_name || '—')}</strong></div>
          <span class="badge badge-info tabular-nums">Total Biaya Servis: ${formatRupiah(totalMaintCost)}</span>
        </div>

        <form id="maintForm" class="form-grid" style="padding:14px;background:var(--bg-surface-subtle);border:1px solid var(--border-subtle);border-radius:var(--radius-sm);margin-bottom:16px;">
          <div class="form-group">
            <label class="form-label" for="mntDate">Tanggal Servis <span class="req">*</span></label>
            <input type="date" id="mntDate" class="input input-sm" value="${todayISO()}" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="mntType">Jenis Servis / Perbaikan <span class="req">*</span></label>
            <input type="text" id="mntType" class="input input-sm" placeholder="Servis berkala 20.000 km / Ganti ban" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="mntShop">Bengkel / Workshop</label>
            <input type="text" id="mntShop" class="input input-sm" placeholder="Auto2000 Batulicin" />
          </div>
          <div class="form-group">
            <label class="form-label" for="mntCost">Biaya (Rp)</label>
            <input type="number" id="mntCost" class="input input-sm tabular-nums" min="0" value="0" />
          </div>
          <div class="form-group">
            <label class="form-label" for="mntNext">Jadwal Servis Berikutnya</label>
            <input type="date" id="mntNext" class="input input-sm" />
          </div>
          <div class="form-group">
            <label class="form-label" for="mntStatus">Status Servis</label>
            <select id="mntStatus" class="select select-sm">
              <option value="in_progress">Sedang Dikerjakan</option>
              <option value="completed" selected>Selesai</option>
            </select>
          </div>
          <div class="form-group full" style="flex-direction:row;justify-content:flex-end;">
            <button type="submit" class="btn btn-primary btn-sm">+ Catat Log Servis</button>
          </div>
        </form>

        <div class="table-wrap" style="border:1px solid var(--border-subtle);border-radius:var(--radius-sm);">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Pekerjaan</th>
                <th>Bengkel</th>
                <th class="text-right">Biaya</th>
                <th>Servis Berikut</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${logs.length === 0
                ? `<tr><td colspan="7" class="text-center text-muted" style="padding:20px;">Belum ada riwayat servis untuk kendaraan ini.</td></tr>`
                : logs.map((l) => `
                  <tr>
                    <td class="tabular-nums">${formatDateID(l.service_date)}</td>
                    <td class="fw-600">${esc(l.service_type)}</td>
                    <td>${esc(l.workshop || '—')}</td>
                    <td class="text-right tabular-nums">${formatRupiah(l.cost)}</td>
                    <td class="tabular-nums">${formatDateID(l.next_service_date)}</td>
                    <td><span class="badge ${l.status === 'completed' ? 'badge-success' : 'badge-warning'}">${l.status === 'completed' ? 'Selesai' : 'Proses'}</span></td>
                    <td class="text-right"><button class="btn btn-ghost btn-xs text-danger" data-del-mnt="${esc(l.id)}">Hapus</button></td>
                  </tr>
                `).join('')
              }
            </tbody>
          </table>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-secondary" id="mntCloseBtn">Tutup</button>`
    });

    document.getElementById('mntCloseBtn')?.addEventListener('click', () => {
      ctx.closeModal();
      ctx.rerender();
    });
    document.getElementById('maintForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const rec = {
        fleet_id: vehicle.id,
        plate_number: vehicle.plate_number,
        service_date: document.getElementById('mntDate').value,
        service_type: document.getElementById('mntType').value.trim(),
        workshop: document.getElementById('mntShop').value.trim(),
        cost: Number(document.getElementById('mntCost').value) || 0,
        next_service_date: document.getElementById('mntNext').value,
        status: document.getElementById('mntStatus').value
      };
      upsertRecord('fleet_maintenance', rec, {
        logSummary: `Catat servis ${vehicle.plate_number}: ${rec.service_type} (${formatRupiah(rec.cost)})`
      });
      ctx.showToast('Log servis kendaraan ditambahkan.', 'success');
      draw();
    });

    document.querySelectorAll('[data-del-mnt]').forEach((b) => {
      b.addEventListener('click', () => {
        deleteRecords('fleet_maintenance', [b.dataset.delMnt], { logSummary: `Hapus log servis ${vehicle.plate_number}` });
        draw();
      });
    });
  }

  draw();
}

function computeRollups(allFleet) {
  const unitMap = new Map();
  const vendorMap = new Map();
  for (const f of allFleet.filter((x) => x.status !== 'inactive')) {
    const uKey = f.unit_id || '__unassigned__';
    if (!unitMap.has(uKey)) {
      unitMap.set(uKey, { label: f.unit_id ? getUnitLabel(f.unit_id) : 'Belum Ditautkan ke Unit', count: 0, monthly_cost: 0 });
    }
    const uRow = unitMap.get(uKey);
    uRow.count += 1;
    uRow.monthly_cost += Number(f.monthly_cost) || 0;

    const vKey = (f.vendor_name || 'Tanpa Vendor').trim();
    if (!vendorMap.has(vKey)) {
      vendorMap.set(vKey, { label: vKey, count: 0, monthly_cost: 0 });
    }
    const vRow = vendorMap.get(vKey);
    vRow.count += 1;
    vRow.monthly_cost += Number(f.monthly_cost) || 0;
  }
  const byUnit = [...unitMap.values()].sort((a, b) => b.monthly_cost - a.monthly_cost);
  const byVendor = [...vendorMap.values()].sort((a, b) => b.monthly_cost - a.monthly_cost);
  return { byUnit, byVendor };
}

export function renderFleet(container, ctx) {
  const units = getCollection('units');

  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Rental Fleet Tracking &amp; Administrasi Driver</h1>
        <p class="page-subtitle">Monitoring kontrak armada sewa, penugasan driver, log servis, serta rekap biaya per unit bisnis &amp; vendor.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary btn-sm" id="fltImportBtn">Impor Excel / CSV</button>
        <button class="btn btn-secondary btn-sm" id="fltCopyTsvBtn">Salin TSV</button>
        <button class="btn btn-secondary btn-sm" id="fltPrintBtn">Cetak</button>
        <button class="btn btn-primary btn-sm" id="fltAddBtn">+ Tambah Armada</button>
      </div>
    </div>

    <section class="kpi-grid" id="fltKpiRegion"></section>

    <section class="panel">
      <div class="tab-bar" id="fltTabBar"></div>

      <div class="filter-bar" id="fltFilterBar">
        <input type="search" id="fltSearch" class="input input-sm search-input" placeholder="Cari nopol, model, driver (Dony, Kasiran...), vendor..." value="${esc(viewState.searchQ)}" aria-label="Cari armada" />
        <select id="fltFilterUnit" class="select select-sm" aria-label="Filter Unit Bisnis">
          <option value="all">Semua Unit</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${viewState.filterUnit === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
        <select id="fltFilterStatus" class="select select-sm" aria-label="Filter Status">
          <option value="all">Semua Status</option>
          <option value="active" ${viewState.filterStatus === 'active' ? 'selected' : ''}>Aktif</option>
          <option value="maintenance" ${viewState.filterStatus === 'maintenance' ? 'selected' : ''}>Perawatan</option>
          <option value="inactive" ${viewState.filterStatus === 'inactive' ? 'selected' : ''}>Nonaktif</option>
        </select>
        <div class="chip-group" id="fltChipGroup">
          <button type="button" class="filter-chip" data-chip="all">Semua</button>
          <button type="button" class="filter-chip" data-chip="h7">Kritis &le; H-7</button>
          <button type="button" class="filter-chip" data-chip="h30">&le; H-30</button>
          <button type="button" class="filter-chip" data-chip="maint">Servis</button>
        </div>
      </div>

      <div id="fltTableRegion"></div>
    </section>
  `;

  function updateRegions() {
    const allFleet = getCollection('fleet');
    const maintLogs = getCollection('fleet_maintenance');
    const filtered = getFilteredFleet(allFleet);
    const rollups = computeRollups(allFleet);

    const activeTotalCost = filtered.filter((f) => f.status !== 'inactive').reduce((s, f) => s + (Number(f.monthly_cost) || 0), 0);
    const h7Count = allFleet.filter((f) => {
      const d = daysUntil(f.contract_end);
      return f.status !== 'inactive' && d !== null && d <= 7;
    }).length;
    const h30Count = allFleet.filter((f) => {
      const d = daysUntil(f.contract_end);
      return f.status !== 'inactive' && d !== null && d > 7 && d <= 30;
    }).length;

    // KPIs
    container.querySelector('#fltKpiRegion').innerHTML = `
      <article class="kpi-card">
        <div class="kpi-label"><span>Total Armada (Filter)</span></div>
        <div class="kpi-value">${filtered.length}</div>
        <div class="kpi-meta">${filtered.filter((f) => f.status === 'active').length} aktif · ${filtered.filter((f) => f.status === 'maintenance').length} perawatan</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-label"><span>Biaya Sewa / Bulan</span></div>
        <div class="kpi-value">${formatRupiah(activeTotalCost, { compact: true })}</div>
        <div class="kpi-meta tabular-nums">${formatRupiah(activeTotalCost)}</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-label"><span>Kontrak Kritis (&le; H-7)</span></div>
        <div class="kpi-value ${h7Count > 0 ? 'text-danger' : ''}">${h7Count}</div>
        <div class="kpi-meta">Segera perpanjang / tarik unit</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-label"><span>Peringatan H-30</span></div>
        <div class="kpi-value ${h30Count > 0 ? 'text-warning' : ''}">${h30Count}</div>
        <div class="kpi-meta">Berakhir dalam 8–30 hari</div>
      </article>
    `;

    // Tabs
    const tabBar = container.querySelector('#fltTabBar');
    tabBar.innerHTML = `
      <button class="tab-btn ${viewState.subTab === 'vehicles' ? 'active' : ''}" data-flt-tab="vehicles">Daftar Armada &amp; Driver (${filtered.length})</button>
      <button class="tab-btn ${viewState.subTab === 'rollup_unit' ? 'active' : ''}" data-flt-tab="rollup_unit">Rekap per Unit Bisnis (${rollups.byUnit.length})</button>
      <button class="tab-btn ${viewState.subTab === 'rollup_vendor' ? 'active' : ''}" data-flt-tab="rollup_vendor">Rekap per Vendor Rental (${rollups.byVendor.length})</button>
    `;
    tabBar.querySelectorAll('[data-flt-tab]').forEach((t) => {
      t.addEventListener('click', () => {
        viewState.subTab = t.dataset.fltTab;
        updateRegions();
      });
    });

    // Toggle filter bar visibility & chip highlight
    const filterBar = container.querySelector('#fltFilterBar');
    filterBar.style.display = viewState.subTab === 'vehicles' ? 'flex' : 'none';
    container.querySelectorAll('[data-chip]').forEach((c) => {
      c.classList.toggle('active', c.dataset.chip === viewState.expiryChip);
    });

    const tableRegion = container.querySelector('#fltTableRegion');

    if (viewState.subTab === 'vehicles') {
      const paged = paginateItems(filtered, viewState.page, viewState.pageSize);
      viewState.page = paged.page;

      tableRegion.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                ${renderSortTh('No. Polisi', 'plate_number', viewState.sort)}
                ${renderSortTh('Kendaraan & Vendor', 'vehicle_model', viewState.sort)}
                ${renderSortTh('Unit', 'unit', viewState.sort)}
                ${renderSortTh('Driver', 'driver_name', viewState.sort)}
                ${renderSortTh('Periode Kontrak', 'contract_end', viewState.sort)}
                ${renderSortTh('Biaya / Bulan', 'monthly_cost', viewState.sort, { align: 'right' })}
                ${renderSortTh('Status', 'status', viewState.sort)}
                <th class="text-right col-actions">Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${paged.items.length === 0
                ? `<tr><td colspan="8"><div class="empty-state"><h3>Belum ada armada cocok</h3>Tambah kendaraan baru atau impor daftar sewa Excel.</div></td></tr>`
                : paged.items.map((f) => {
                    const st = FLEET_STATUS[f.status] || FLEET_STATUS.active;
                    const left = daysUntil(f.contract_end);
                    let expiryBadge = '';
                    if (f.status !== 'inactive' && left !== null) {
                      if (left < 0) expiryBadge = `<span class="badge badge-danger" style="margin-top:4px;">Lewat ${Math.abs(left)} hr</span>`;
                      else if (left <= 7) expiryBadge = `<span class="badge badge-danger" style="margin-top:4px;">Kritis H-${left}</span>`;
                      else if (left <= 30) expiryBadge = `<span class="badge badge-warning" style="margin-top:4px;">H-${left}</span>`;
                    }
                    const svcCount = maintLogs.filter((m) => m.fleet_id === f.id || m.plate_number === f.plate_number).length;
                    return `
                      <tr>
                        <td class="mono fw-700" style="white-space:nowrap;">${esc(f.plate_number)}</td>
                        <td>
                          <div class="fw-600">${esc(f.vehicle_model)}</div>
                          <div class="text-muted" style="font-size:12px;">Vendor: ${esc(f.vendor_name || '—')}</div>
                        </td>
                        <td title="${esc(getUnitLabel(f.unit_id))}"><span class="fw-600">${esc(getUnitShort(f.unit_id))}</span></td>
                        <td>${esc(f.driver_name || '—')}</td>
                        <td class="tabular-nums" style="white-space:nowrap;">
                          <div>${formatDateID(f.contract_start)} – ${formatDateID(f.contract_end)}</div>
                          ${expiryBadge}
                        </td>
                        <td class="text-right tabular-nums fw-600">${formatRupiah(f.monthly_cost)}</td>
                        <td><span class="badge ${st.cls}">${st.label}</span></td>
                        <td class="col-actions">
                          <div class="row-actions">
                            <button class="btn btn-ghost btn-xs" data-maint="${esc(f.id)}">Servis (${svcCount})</button>
                            <button class="btn btn-ghost btn-xs" data-dup="${esc(f.id)}" title="Duplikat kontrak untuk nopol baru">Duplikat</button>
                            <button class="btn btn-ghost btn-xs" data-edit="${esc(f.id)}">Edit</button>
                            <button class="btn btn-ghost btn-xs text-danger" data-del="${esc(f.id)}">Hapus</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('')
              }
            </tbody>
            <tfoot>
              <tr>
                <td colspan="5">Total Komitmen Sewa Bulanan (Armada Aktif &amp; Servis Terfilter)</td>
                <td class="text-right tabular-nums">${formatRupiah(activeTotalCost)}</td>
                <td colspan="2"></td>
              </tr>
            </tfoot>
          </table>
        </div>
        ${renderPaginationBar(paged, viewState.pageSize)}
      `;

      bindSortHeaders(tableRegion, viewState.sort, updateRegions);
      bindPaginationBar(tableRegion, viewState, updateRegions);

      tableRegion.querySelectorAll('[data-maint]').forEach((b) => {
        b.addEventListener('click', () => {
          const target = allFleet.find((x) => x.id === b.dataset.maint);
          if (target) openMaintenanceModal(target, ctx);
        });
      });
      tableRegion.querySelectorAll('[data-dup]').forEach((b) => {
        b.addEventListener('click', () => {
          const target = allFleet.find((x) => x.id === b.dataset.dup);
          if (target) openFleetModal(target, ctx, { isDuplicate: true });
        });
      });
      tableRegion.querySelectorAll('[data-edit]').forEach((b) => {
        b.addEventListener('click', () => {
          const target = allFleet.find((x) => x.id === b.dataset.edit);
          if (target) openFleetModal(target, ctx);
        });
      });
      tableRegion.querySelectorAll('[data-del]').forEach((b) => {
        b.addEventListener('click', () => {
          const target = allFleet.find((x) => x.id === b.dataset.del);
          if (!target) return;
          confirmAction(ctx, {
            title: 'Hapus Armada',
            message: `Hapus kendaraan "${target.plate_number} — ${target.vehicle_model}"?`,
            confirmLabel: 'Hapus Armada',
            onConfirm: () => ctx.deleteWithUndo('fleet', [target.id], `Armada ${target.plate_number}`)
          });
        });
      });
    } else {
      const rows = viewState.subTab === 'rollup_unit' ? rollups.byUnit : rollups.byVendor;
      const colLabel = viewState.subTab === 'rollup_unit' ? 'Unit Bisnis / Departemen' : 'Vendor / Perusahaan Rental';
      const grand = rows.reduce((s, r) => s + r.monthly_cost, 0);

      tableRegion.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${colLabel}</th>
                <th class="text-right">Jumlah Armada Aktif</th>
                <th class="text-right">Biaya Sewa / Bulan</th>
                <th class="text-right">Estimasi Tahunan (12 Bln)</th>
                <th class="text-right">Porsi Biaya</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r) => {
                const share = grand > 0 ? ((r.monthly_cost / grand) * 100).toFixed(1) : '0.0';
                return `
                  <tr>
                    <td class="fw-600">${esc(r.label)}</td>
                    <td class="text-right tabular-nums">${r.count} unit</td>
                    <td class="text-right tabular-nums fw-600">${formatRupiah(r.monthly_cost)}</td>
                    <td class="text-right tabular-nums text-secondary">${formatRupiah(r.monthly_cost * 12)}</td>
                    <td class="text-right tabular-nums">${share}%</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
            <tfoot>
              <tr>
                <td>TOTAL HOLDING</td>
                <td class="text-right tabular-nums">${rows.reduce((s, r) => s + r.count, 0)} unit</td>
                <td class="text-right tabular-nums">${formatRupiah(grand)}</td>
                <td class="text-right tabular-nums">${formatRupiah(grand * 12)}</td>
                <td class="text-right tabular-nums">100,0%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      `;
    }
  }

  // Static filter wiring (no cursor loss!)
  container.querySelector('#fltSearch')?.addEventListener('input', (e) => {
    viewState.searchQ = e.target.value;
    viewState.page = 1;
    updateRegions();
  });
  container.querySelector('#fltFilterUnit')?.addEventListener('change', (e) => {
    viewState.filterUnit = e.target.value;
    viewState.page = 1;
    updateRegions();
  });
  container.querySelector('#fltFilterStatus')?.addEventListener('change', (e) => {
    viewState.filterStatus = e.target.value;
    viewState.page = 1;
    updateRegions();
  });
  container.querySelectorAll('[data-chip]').forEach((c) => {
    c.addEventListener('click', () => {
      viewState.expiryChip = c.dataset.chip;
      viewState.page = 1;
      updateRegions();
    });
  });

  container.querySelector('#fltAddBtn')?.addEventListener('click', () => openFleetModal(null, ctx));
  container.querySelector('#fltPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelector('#fltImportBtn')?.addEventListener('click', () => {
    ctx.openDataLoader('fleet', () => ctx.rerender());
  });
  container.querySelector('#fltCopyTsvBtn')?.addEventListener('click', async () => {
    const allFleet = getCollection('fleet');
    const rollups = computeRollups(allFleet);
    let tsv = '';
    if (viewState.subTab === 'rollup_unit') {
      tsv = buildTSV(['Unit Bisnis', 'Jumlah Armada', 'Biaya Bulanan (Rp)', 'Estimasi Tahunan (Rp)'], rollups.byUnit.map((r) => [r.label, r.count, r.monthly_cost, r.monthly_cost * 12]));
    } else if (viewState.subTab === 'rollup_vendor') {
      tsv = buildTSV(['Vendor Rental', 'Jumlah Armada', 'Biaya Bulanan (Rp)', 'Estimasi Tahunan (Rp)'], rollups.byVendor.map((r) => [r.label, r.count, r.monthly_cost, r.monthly_cost * 12]));
    } else {
      const filtered = getFilteredFleet(allFleet);
      tsv = buildTSV(
        ['No. Polisi', 'Unit Bisnis', 'Model Kendaraan', 'Vendor', 'Driver', 'Mulai Kontrak', 'Akhir Kontrak', 'Biaya Bulanan (Rp)', 'Status', 'Catatan'],
        filtered.map((f) => [f.plate_number, getUnitLabel(f.unit_id), f.vehicle_model, f.vendor_name, f.driver_name, f.contract_start, f.contract_end, f.monthly_cost, f.status, f.notes])
      );
    }
    const ok = await copyToClipboard(tsv);
    ctx.showToast(ok ? 'Data Rental Fleet disalin sebagai TSV (siap paste ke Excel/Sheets).' : 'Gagal menyalin TSV.', ok ? 'success' : 'danger');
  });

  updateRegions();
}
