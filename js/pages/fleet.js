/**
 * JG-GA Holding Command Center — Module 3: Rental Fleet Tracking & Driver Administration
 * Tracks vehicle contracts, vendors, drivers (Dony Krisdiyanto, Kasiran, Agus Sutikno, etc.),
 * monthly cost rollup per business unit, H-30/H-7 expiry alerts, maintenance log, Smart Import & Salin TSV.
 */

import {
  getCollection,
  upsertRecord,
  deleteRecord,
  getUnitShort,
  getUnitLabel
} from '../storage.js';
import {
  esc,
  formatRupiah,
  formatDateID,
  todayISO,
  daysUntil,
  buildTSV,
  copyToClipboard
} from '../utils/format.js';

let searchQ = '';
let filterUnit = 'all';
let filterStatus = 'all';
let activeSubTab = 'vehicles'; // 'vehicles' | 'rollup'

const FLEET_STATUS = {
  active: { label: 'Aktif', cls: 'badge-success' },
  maintenance: { label: 'Perawatan', cls: 'badge-warning' },
  inactive: { label: 'Nonaktif', cls: 'badge-neutral' }
};

function openFleetModal(existing, ctx) {
  const units = getCollection('units');
  const isEdit = Boolean(existing);

  const bodyHtml = `
    <form id="fleetForm" class="form-grid">
      <div class="form-group">
        <label class="form-label">Nomor Polisi / Plat <span class="req">*</span></label>
        <input type="text" id="fltPlate" class="input mono" value="${esc(existing?.plate_number || '')}" placeholder="DA 1482 JG" required />
      </div>
      <div class="form-group">
        <label class="form-label">Unit Bisnis Pengguna</label>
        <select id="fltUnit" class="select">
          <option value="">— Pilih Unit Bisnis —</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${existing?.unit_id === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label">Model / Tipe Kendaraan <span class="req">*</span></label>
        <input type="text" id="fltModel" class="input" value="${esc(existing?.vehicle_model || '')}" placeholder="Contoh: Toyota Innova Zenix 2.0 Q HV" required />
      </div>
      <div class="form-group">
        <label class="form-label">Vendor / Perusahaan Rental</label>
        <input type="text" id="fltVendor" class="input" value="${esc(existing?.vendor_name || '')}" placeholder="PT Mitra Armada Nusantara" />
      </div>
      <div class="form-group">
        <label class="form-label">Nama Driver Ditugaskan</label>
        <input type="text" id="fltDriver" class="input" value="${esc(existing?.driver_name || '')}" placeholder="Dony Krisdiyanto / Kasiran / Agus Sutikno" />
      </div>
      <div class="form-group">
        <label class="form-label">Mulai Kontrak</label>
        <input type="date" id="fltStart" class="input" value="${esc(existing?.contract_start || todayISO())}" />
      </div>
      <div class="form-group">
        <label class="form-label">Akhir Kontrak (Jatuh Tempo)</label>
        <input type="date" id="fltEnd" class="input" value="${esc(existing?.contract_end || '')}" />
      </div>
      <div class="form-group">
        <label class="form-label">Biaya Sewa / Bulan (Rp)</label>
        <input type="number" id="fltCost" class="input tabular-nums" min="0" step="1000" value="${Number(existing?.monthly_cost) || 0}" />
      </div>
      <div class="form-group">
        <label class="form-label">Status Armada</label>
        <select id="fltStatus" class="select">
          <option value="active" ${(existing?.status || 'active') === 'active' ? 'selected' : ''}>Aktif</option>
          <option value="maintenance" ${existing?.status === 'maintenance' ? 'selected' : ''}>Perawatan / Servis</option>
          <option value="inactive" ${existing?.status === 'inactive' ? 'selected' : ''}>Nonaktif / Kontrak Berakhir</option>
        </select>
      </div>
      <div class="form-group full">
        <label class="form-label">Catatan Penugasan</label>
        <textarea id="fltNotes" class="textarea" rows="2">${esc(existing?.notes || '')}</textarea>
      </div>
    </form>
  `;

  ctx.openModal({
    title: isEdit ? `Edit Armada — ${existing.plate_number}` : 'Tambah Kendaraan Sewa & Penugasan Driver',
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
    const dup = allFleet.some((f) => f.id !== existing?.id && f.plate_number.toUpperCase() === plate);
    if (dup) {
      ctx.showToast(`Nomor Polisi "${plate}" sudah terdaftar di sistem.`, 'danger');
      return;
    }

    const payload = {
      id: existing?.id,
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
            <label class="form-label">Tanggal Servis <span class="req">*</span></label>
            <input type="date" id="mntDate" class="input input-sm" value="${todayISO()}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Jenis Servis / Perbaikan <span class="req">*</span></label>
            <input type="text" id="mntType" class="input input-sm" placeholder="Servis berkala 20.000 km / Ganti ban" required />
          </div>
          <div class="form-group">
            <label class="form-label">Bengkel / Workshop</label>
            <input type="text" id="mntShop" class="input input-sm" placeholder="Auto2000 Batulicin" />
          </div>
          <div class="form-group">
            <label class="form-label">Biaya (Rp)</label>
            <input type="number" id="mntCost" class="input input-sm tabular-nums" min="0" value="0" />
          </div>
          <div class="form-group">
            <label class="form-label">Jadwal Servis Berikutnya</label>
            <input type="date" id="mntNext" class="input input-sm" />
          </div>
          <div class="form-group">
            <label class="form-label">Status Servis</label>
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

    document.getElementById('mntCloseBtn')?.addEventListener('click', ctx.closeModal);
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
        deleteRecord('fleet_maintenance', b.dataset.delMnt, { logSummary: `Hapus log servis ${vehicle.plate_number}` });
        draw();
      });
    });
  }

  draw();
}

export function renderFleet(container, ctx) {
  const units = getCollection('units');
  const allFleet = getCollection('fleet');
  const maintLogs = getCollection('fleet_maintenance');

  const filtered = allFleet.filter((f) => {
    if (filterUnit !== 'all' && f.unit_id !== filterUnit) return false;
    if (filterStatus !== 'all' && f.status !== filterStatus) return false;
    if (searchQ) {
      const hay = `${f.plate_number} ${f.vehicle_model} ${f.vendor_name} ${f.driver_name} ${getUnitLabel(f.unit_id)}`.toLowerCase();
      if (!hay.includes(searchQ.toLowerCase())) return false;
    }
    return true;
  });

  const activeTotalCost = filtered.filter((f) => f.status !== 'inactive').reduce((s, f) => s + (Number(f.monthly_cost) || 0), 0);
  const h7Count = allFleet.filter((f) => {
    const d = daysUntil(f.contract_end);
    return f.status !== 'inactive' && d !== null && d <= 7;
  }).length;
  const h30Count = allFleet.filter((f) => {
    const d = daysUntil(f.contract_end);
    return f.status !== 'inactive' && d !== null && d > 7 && d <= 30;
  }).length;

  // Monthly Cost Rollup per Business Unit
  const rollupMap = new Map();
  for (const f of allFleet.filter((x) => x.status !== 'inactive')) {
    const key = f.unit_id || '__unassigned__';
    if (!rollupMap.has(key)) {
      rollupMap.set(key, {
        unit_id: f.unit_id,
        label: f.unit_id ? getUnitLabel(f.unit_id) : 'Belum Ditautkan ke Unit',
        count: 0,
        monthly_cost: 0,
        annual_est: 0
      });
    }
    const row = rollupMap.get(key);
    row.count += 1;
    row.monthly_cost += Number(f.monthly_cost) || 0;
    row.annual_est = row.monthly_cost * 12;
  }
  const rollupRows = Array.from(rollupMap.values()).sort((a, b) => b.monthly_cost - a.monthly_cost);
  const grandMonthlyRollup = rollupRows.reduce((s, r) => s + r.monthly_cost, 0);

  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Rental Fleet Tracking &amp; Administrasi Driver</h1>
        <p class="page-subtitle">Monitoring kontrak armada sewa, penugasan driver, log servis, dan beban biaya bulanan per unit bisnis.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary btn-sm" id="fltImportBtn">Impor Excel / CSV</button>
        <button class="btn btn-secondary btn-sm" id="fltCopyTsvBtn">Salin TSV</button>
        <button class="btn btn-secondary btn-sm" id="fltPrintBtn">Cetak</button>
        <button class="btn btn-primary btn-sm" id="fltAddBtn">+ Tambah Armada</button>
      </div>
    </div>

    <section class="kpi-grid">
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
        <div class="kpi-label"><span>Kontrak Kritis (≤ H-7)</span></div>
        <div class="kpi-value ${h7Count > 0 ? 'text-danger' : ''}">${h7Count}</div>
        <div class="kpi-meta">Segera perpanjang / serah terima</div>
      </article>
      <article class="kpi-card">
        <div class="kpi-label"><span>Peringatan H-30</span></div>
        <div class="kpi-value ${h30Count > 0 ? 'text-warning' : ''}">${h30Count}</div>
        <div class="kpi-meta">Berakhir dalam 8–30 hari ke depan</div>
      </article>
    </section>

    <section class="panel">
      <div class="tab-bar">
        <button class="tab-btn ${activeSubTab === 'vehicles' ? 'active' : ''}" data-flt-tab="vehicles">Daftar Armada &amp; Driver (${filtered.length})</button>
        <button class="tab-btn ${activeSubTab === 'rollup' ? 'active' : ''}" data-flt-tab="rollup">Rekap Biaya Bulanan per Unit Bisnis (${rollupRows.length})</button>
      </div>

      ${activeSubTab === 'vehicles' ? `
        <div class="filter-bar">
          <input type="search" id="fltSearch" class="input input-sm search-input" placeholder="Cari nopol, model, driver (Dony, Kasiran...), vendor..." value="${esc(searchQ)}" />
          <select id="fltFilterUnit" class="select select-sm">
            <option value="all">Semua Unit</option>
            ${units.map((u) => `<option value="${esc(u.id)}" ${filterUnit === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
          </select>
          <select id="fltFilterStatus" class="select select-sm">
            <option value="all">Semua Status</option>
            <option value="active" ${filterStatus === 'active' ? 'selected' : ''}>Aktif</option>
            <option value="maintenance" ${filterStatus === 'maintenance' ? 'selected' : ''}>Perawatan</option>
            <option value="inactive" ${filterStatus === 'inactive' ? 'selected' : ''}>Nonaktif</option>
          </select>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>No. Polisi</th>
                <th>Kendaraan &amp; Vendor</th>
                <th>Unit Bisnis</th>
                <th>Driver</th>
                <th>Periode Kontrak</th>
                <th class="text-right">Biaya / Bulan</th>
                <th>Status</th>
                <th class="text-right col-actions">Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0
                ? `<tr><td colspan="8"><div class="empty-state"><h3>Belum ada armada cocok</h3>Tambah kendaraan baru atau impor daftar sewa Excel.</div></td></tr>`
                : filtered.map((f) => {
                    const st = FLEET_STATUS[f.status] || FLEET_STATUS.active;
                    const left = daysUntil(f.contract_end);
                    let expiryBadge = '';
                    if (f.status !== 'inactive' && left !== null) {
                      if (left < 0) expiryBadge = `<span class="badge badge-danger" style="margin-top:4px;">Expired ${Math.abs(left)} hr</span>`;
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
                <td colspan="5">Total Komitmen Sewa Bulanan (Armada Aktif &amp; Servis dalam tampilan)</td>
                <td class="text-right tabular-nums">${formatRupiah(activeTotalCost)}</td>
                <td colspan="2"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Unit Bisnis / Departemen</th>
                <th class="text-right">Jumlah Armada Aktif</th>
                <th class="text-right">Biaya Sewa / Bulan</th>
                <th class="text-right">Estimasi Tahunan (12 Bln)</th>
                <th class="text-right">Porsi Biaya</th>
              </tr>
            </thead>
            <tbody>
              ${rollupRows.map((r) => {
                const share = grandMonthlyRollup > 0 ? ((r.monthly_cost / grandMonthlyRollup) * 100).toFixed(1) : '0.0';
                return `
                  <tr>
                    <td class="fw-600">${esc(r.label)}</td>
                    <td class="text-right tabular-nums">${r.count} unit</td>
                    <td class="text-right tabular-nums fw-600">${formatRupiah(r.monthly_cost)}</td>
                    <td class="text-right tabular-nums text-secondary">${formatRupiah(r.annual_est)}</td>
                    <td class="text-right tabular-nums">${share}%</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
            <tfoot>
              <tr>
                <td>TOTAL HOLDING</td>
                <td class="text-right tabular-nums">${rollupRows.reduce((s, r) => s + r.count, 0)} unit</td>
                <td class="text-right tabular-nums">${formatRupiah(grandMonthlyRollup)}</td>
                <td class="text-right tabular-nums">${formatRupiah(grandMonthlyRollup * 12)}</td>
                <td class="text-right tabular-nums">100,0%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      `}
    </section>
  `;

  // Wire events
  container.querySelectorAll('[data-flt-tab]').forEach((t) => {
    t.addEventListener('click', () => { activeSubTab = t.dataset.fltTab; renderFleet(container, ctx); });
  });
  container.querySelector('#fltSearch')?.addEventListener('input', (e) => {
    searchQ = e.target.value;
    renderFleet(container, ctx);
    const el = container.querySelector('#fltSearch');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });
  container.querySelector('#fltFilterUnit')?.addEventListener('change', (e) => { filterUnit = e.target.value; renderFleet(container, ctx); });
  container.querySelector('#fltFilterStatus')?.addEventListener('change', (e) => { filterStatus = e.target.value; renderFleet(container, ctx); });

  container.querySelector('#fltAddBtn')?.addEventListener('click', () => openFleetModal(null, ctx));
  container.querySelector('#fltPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelector('#fltImportBtn')?.addEventListener('click', () => {
    ctx.openDataLoader('fleet', () => ctx.rerender());
  });

  container.querySelector('#fltCopyTsvBtn')?.addEventListener('click', async () => {
    let tsv = '';
    if (activeSubTab === 'rollup') {
      tsv = buildTSV(
        ['Unit Bisnis', 'Jumlah Armada', 'Biaya Bulanan (Rp)', 'Estimasi Tahunan (Rp)'],
        rollupRows.map((r) => [r.label, r.count, r.monthly_cost, r.annual_est])
      );
    } else {
      tsv = buildTSV(
        ['No. Polisi', 'Unit Bisnis', 'Model Kendaraan', 'Vendor', 'Driver', 'Mulai Kontrak', 'Akhir Kontrak', 'Biaya Bulanan (Rp)', 'Status', 'Catatan'],
        filtered.map((f) => [
          f.plate_number, getUnitLabel(f.unit_id), f.vehicle_model, f.vendor_name,
          f.driver_name, f.contract_start, f.contract_end, f.monthly_cost, f.status, f.notes
        ])
      );
    }
    const ok = await copyToClipboard(tsv);
    ctx.showToast(ok ? 'Data Rental Fleet disalin sebagai TSV (siap paste ke Excel/Sheets).' : 'Gagal menyalin TSV.', ok ? 'success' : 'danger');
  });

  container.querySelectorAll('[data-maint]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = allFleet.find((x) => x.id === b.dataset.maint);
      if (target) openMaintenanceModal(target, ctx);
    });
  });
  container.querySelectorAll('[data-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = allFleet.find((x) => x.id === b.dataset.edit);
      if (target) openFleetModal(target, ctx);
    });
  });
  container.querySelectorAll('[data-del]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = allFleet.find((x) => x.id === b.dataset.del);
      if (target && confirm(`Hapus armada "${target.plate_number}"?`)) {
        deleteRecord('fleet', target.id, { logSummary: `Hapus armada ${target.plate_number}` });
        ctx.showToast(`Armada ${target.plate_number} dihapus.`, 'warning');
        ctx.rerender();
      }
    });
  });
}
