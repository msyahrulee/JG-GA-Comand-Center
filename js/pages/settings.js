/**
 * JG-GA Holding Command Center — Module 6: Settings, Master Data (27 Units + 8 Private Depts),
 * Supabase Sync Console, Full JSON Backup/Restore, Clean Start Mode & Unified Export All (v2.0).
 */

import {
  getSupabaseConfig,
  saveSupabaseConfig,
  isSupabaseConfigured,
  UNIT_CATEGORIES
} from '../config.js';
import {
  getCollection,
  upsertRecord,
  getUnitLabel,
  getSyncQueue,
  getLastSyncAt,
  getLastBackupAt,
  exportFullBackupJSON,
  restoreFullBackupJSON,
  clearSampleDataKeepUnits,
  resetToDemoData,
  getBackupFilename
} from '../storage.js';
import {
  testSupabaseConnection,
  pushAllToSupabase,
  pullAllFromSupabase
} from '../sync/supabase-sync.js';
import {
  esc,
  formatDateTimeID,
  timeAgoID,
  todayISO,
  buildTSV,
  copyToClipboard,
  downloadFile
} from '../utils/format.js';
import {
  sortItems,
  renderSortTh,
  bindSortHeaders,
  confirmAction,
  withButtonLoading,
  flashCopiedButton,
  renderSkeletonRows
} from '../utils/ui.js';

const viewState = {
  activeTab: 'units', // 'units' | 'supabase' | 'backup'
  unitSearch: '',
  unitCategoryFilter: 'all',
  sort: { key: 'code', dir: 'asc' }
};

function getFilteredUnits(units) {
  const q = viewState.unitSearch.trim().toLowerCase();
  const filtered = units.filter((u) => {
    if (viewState.unitCategoryFilter !== 'all' && u.category !== viewState.unitCategoryFilter) return false;
    if (q) {
      const hay = `${u.code} ${u.name} ${u.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return sortItems(filtered, viewState.sort.key, viewState.sort.dir, {
    code: (u) => u.code || '',
    name: (u) => u.name || '',
    category: (u) => u.category || '',
    status: (u) => (u.is_active !== false ? '1' : '0')
  });
}

function openUnitModal(existing, ctx) {
  const isEdit = Boolean(existing);

  ctx.openModal({
    title: isEdit ? `Edit Unit — ${existing.code}` : 'Tambah Unit Bisnis / Departemen Privat',
    bodyHtml: `
      <form id="unitForm" class="form-grid">
        <div class="form-group">
          <label class="form-label" for="uCode">Kode Unit <span class="req">*</span></label>
          <input type="text" id="uCode" class="input mono fw-600" value="${esc(existing?.code || '')}" placeholder="Contoh: JGH / JB / PRV-GRD" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="uCat">Kategori / Sektor <span class="req">*</span></label>
          <select id="uCat" class="select" required>
            ${UNIT_CATEGORIES.map((c) => `<option value="${esc(c)}" ${existing?.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group full">
          <label class="form-label" for="uName">Nama Resmi Entitas / Departemen <span class="req">*</span></label>
          <input type="text" id="uName" class="input" value="${esc(existing?.name || '')}" placeholder="Contoh: PT Jhonlin Baratama" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="uActive">Status</label>
          <select id="uActive" class="select">
            <option value="true" ${existing?.is_active !== false ? 'selected' : ''}>Aktif</option>
            <option value="false" ${existing?.is_active === false ? 'selected' : ''}>Nonaktif</option>
          </select>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="uCancel">Batal</button>
      <button type="submit" form="unitForm" class="btn btn-primary">${isEdit ? 'Simpan Perubahan' : 'Tambah Unit'}</button>
    `
  });

  document.getElementById('uCancel')?.addEventListener('click', ctx.closeModal);
  document.getElementById('unitForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = document.getElementById('uCode').value.trim().toUpperCase();
    const allUnits = getCollection('units');
    if (allUnits.some((u) => u.id !== existing?.id && u.code.toUpperCase() === code)) {
      ctx.showToast(`Kode unit "${code}" sudah terdaftar.`, 'danger');
      return;
    }

    const payload = {
      id: existing?.id,
      code,
      name: document.getElementById('uName').value.trim(),
      category: document.getElementById('uCat').value,
      is_active: document.getElementById('uActive').value === 'true'
    };

    upsertRecord('units', payload, {
      logSummary: `${isEdit ? 'Perbarui' : 'Tambah'} master unit ${payload.code} — ${payload.name}`
    });
    ctx.closeModal();
    ctx.showToast(`Unit ${payload.code} tersimpan.`, 'success');
    ctx.rerender();
  });
}

/**
 * Unified "Export All to Excel (.xlsx) / TSV" across all 6 collections.
 */
function exportAllModules(ctx) {
  const units = getCollection('units');
  const docs = getCollection('documents');
  const fleet = getCollection('fleet');
  const plans = getCollection('payment_plans');
  const opname = getCollection('stock_opname');
  const tasks = getCollection('tasks');

  if (typeof window.XLSX !== 'undefined') {
    const wb = window.XLSX.utils.book_new();
    const sheets = [
      {
        name: 'Units',
        rows: units.map((u) => ({ Kode: u.code, Nama: u.name, Kategori: u.category, Aktif: u.is_active ? 'Ya' : 'Tidak' }))
      },
      {
        name: 'Documents',
        rows: docs.map((d) => ({ No_Surat: d.doc_number, Klasifikasi: d.doc_type, Tanggal: d.doc_date, Unit: getUnitLabel(d.unit_id), Perihal: d.subject, Penerima: d.recipient, PIC: d.pic_name, Status: d.status }))
      },
      {
        name: 'Rental_Fleet',
        rows: fleet.map((f) => ({ Nopol: f.plate_number, Unit: getUnitLabel(f.unit_id), Kendaraan: f.vehicle_model, Vendor: f.vendor_name, Driver: f.driver_name, Mulai: f.contract_start, Akhir: f.contract_end, Biaya_Bulanan: f.monthly_cost, Status: f.status }))
      },
      {
        name: 'Payment_Plan',
        rows: plans.map((p) => ({ Kode_PP: p.plan_code, Unit: getUnitLabel(p.unit_id), Vendor: p.vendor_name, Deskripsi: p.description, Nominal: p.amount, Jatuh_Tempo: p.due_date, Status: p.status, Catatan: p.notes }))
      },
      {
        name: 'Stock_Opname',
        rows: opname.map((o) => ({ Lokasi: o.location, Kode: o.item_code, Barang: o.item_name, Kategori: o.category, Sistem: o.system_qty, Fisik: o.physical_qty, Delta: Number(o.physical_qty) - Number(o.system_qty), Satuan: o.unit_measure, Status: o.status }))
      },
      {
        name: 'Tindak_Lanjut_GA',
        rows: tasks.map((t) => ({ Judul: t.title, Prioritas: t.priority, Target: t.due_date, Referensi: t.linked_ref, Unit: getUnitLabel(t.unit_id), Status: t.status }))
      }
    ];

    for (const s of sheets) {
      const ws = window.XLSX.utils.json_to_sheet(s.rows.length ? s.rows : [{ Info: 'Kosong' }]);
      window.XLSX.utils.book_append_sheet(wb, ws, s.name);
    }
    window.XLSX.writeFile(wb, `JG-GA-Command-Center-All-${todayISO()}.xlsx`);
    ctx.showToast('Workbook Excel multi-sheet (6 modul) berhasil diunduh!', 'success');
  } else {
    const sections = [
      '=== PAYMENT PLAN ===\n' + buildTSV(['Kode', 'Unit', 'Vendor', 'Nominal', 'Jatuh Tempo', 'Status'], plans.map((p) => [p.plan_code, getUnitLabel(p.unit_id), p.vendor_name, p.amount, p.due_date, p.status])),
      '=== RENTAL FLEET ===\n' + buildTSV(['Nopol', 'Unit', 'Model', 'Vendor', 'Driver', 'Akhir Kontrak', 'Biaya'], fleet.map((f) => [f.plate_number, getUnitLabel(f.unit_id), f.vehicle_model, f.vendor_name, f.driver_name, f.contract_end, f.monthly_cost])),
      '=== DOCUMENTS ===\n' + buildTSV(['No Surat', 'Tipe', 'Tanggal', 'Unit', 'Perihal', 'PIC', 'Status'], docs.map((d) => [d.doc_number, d.doc_type, d.doc_date, getUnitLabel(d.unit_id), d.subject, d.pic_name, d.status])),
      '=== STOCK OPNAME ===\n' + buildTSV(['Lokasi', 'Kode', 'Barang', 'Sistem', 'Fisik', 'Delta', 'Status'], opname.map((o) => [o.location, o.item_code, o.item_name, o.system_qty, o.physical_qty, o.physical_qty - o.system_qty, o.status]))
    ].join('\n\n');
    downloadFile(`JG-GA-Command-Center-All-${todayISO()}.tsv`, sections, 'text/tab-separated-values;charset=utf-8');
    ctx.showToast('SheetJS offline — mengekspor seluruh modul ke file TSV terpadu.', 'info');
  }
}

export function renderSettings(container, ctx) {
  const units = getCollection('units');
  const cfg = getSupabaseConfig();
  const configured = isSupabaseConfigured();
  const syncQueue = getSyncQueue();
  const lastSync = getLastSyncAt();
  const lastBackup = getLastBackupAt();

  const businessUnitCount = units.filter((u) => u.category !== 'Private Department').length;
  const privateDeptCount = units.filter((u) => u.category === 'Private Department').length;

  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Master Data, Sinkronisasi Supabase &amp; Pemeliharaan Sistem</h1>
        <p class="page-subtitle">Kelola ${businessUnitCount} unit bisnis + ${privateDeptCount} departemen privat, sinkronisasi cloud Supabase (<code>jg_ga_*</code>), serta cadangan lokal JSON/Excel.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-accent btn-sm" id="setExportAllBtn">Ekspor Semua ke Excel / TSV</button>
      </div>
    </div>

    <section class="panel">
      <div class="tab-bar">
        <button class="tab-btn ${viewState.activeTab === 'units' ? 'active' : ''}" data-set-tab="units">Master Unit Bisnis (${units.length})</button>
        <button class="tab-btn ${viewState.activeTab === 'supabase' ? 'active' : ''}" data-set-tab="supabase">Supabase &amp; Sync Console (${syncQueue.length} Antrean)</button>
        <button class="tab-btn ${viewState.activeTab === 'backup' ? 'active' : ''}" data-set-tab="backup">Backup JSON &amp; Mode Kerja Nyata</button>
      </div>

      ${viewState.activeTab === 'units' ? `
        <div class="filter-bar">
          <input type="search" id="uSearch" class="input input-sm search-input" placeholder="Cari kode atau nama PT / departemen..." value="${esc(viewState.unitSearch)}" aria-label="Cari unit bisnis" />
          <select id="uCatFilter" class="select select-sm" aria-label="Filter Kategori Unit">
            <option value="all">Semua Kategori</option>
            ${UNIT_CATEGORIES.map((c) => `<option value="${esc(c)}" ${viewState.unitCategoryFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
          <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="uImportBtn">Impor Excel / CSV</button>
            <button class="btn btn-secondary btn-sm" id="uCopyTsvBtn">Salin TSV</button>
            <button class="btn btn-primary btn-sm" id="uAddBtn">+ Tambah Unit</button>
          </div>
        </div>
        <div id="uTableRegion"></div>
      ` : viewState.activeTab === 'supabase' ? `
        <div class="panel-body">
          <div class="alert-box info">
            <div>
              <strong>Konfigurasi Terpusat &amp; Aman Multi-App:</strong>
              Seluruh tabel menggunakan prefix <code>jg_ga_*</code> sehingga aman digabung dalam satu project Supabase gratis bersama aplikasi lain.
              Nilai kosong di <code>localStorage</code> tidak akan pernah menimpa nilai default yang dikonfigurasi di <code>js/config.js</code>.
            </div>
          </div>

          <div class="grid-2" style="margin-top:16px;">
            <form id="sbConfigForm" style="display:flex;flex-direction:column;gap:14px;">
              <div class="form-group">
                <label class="form-label" for="sbUrl">Supabase Project URL <span class="text-muted">(Sumber aktif: ${esc(cfg.sourceUrl)})</span></label>
                <input type="url" id="sbUrl" class="input mono" value="${esc(cfg.url)}" placeholder="https://xxxxx.supabase.co" />
              </div>
              <div class="form-group">
                <label class="form-label" for="sbKey">Publishable / Anon Key <span class="text-muted">(Sumber aktif: ${esc(cfg.sourceKey)})</span></label>
                <input type="password" id="sbKey" class="input mono" value="${esc(cfg.anonKey)}" placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..." />
                <span class="form-hint">Biarkan kosong untuk tetap menggunakan nilai default dari <code>js/config.js</code>.</span>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="submit" class="btn btn-primary btn-sm">Simpan Konfigurasi</button>
                <button type="button" class="btn btn-secondary btn-sm" id="sbTestBtn">Uji Koneksi REST</button>
              </div>
              <div id="sbTestResult" style="font-size:13px;"></div>
            </form>

            <div style="padding:16px;background:var(--bg-surface-subtle);border:1px solid var(--border-subtle);border-radius:var(--radius-md);display:flex;flex-direction:column;gap:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>Konsol Sinkronisasi Dua Arah</strong>
                <span class="badge ${configured ? 'badge-success' : 'badge-neutral'}">${configured ? 'Terkonfigurasi' : 'Mode Offline Lokal'}</span>
              </div>
              <div style="font-size:13px;color:var(--text-secondary);">
                <div>Antrean perubahan lokal belum disinkron: <strong class="tabular-nums">${syncQueue.length} item</strong></div>
                <div>Sinkronisasi terakhir: <strong>${lastSync ? formatDateTimeID(lastSync) : 'Belum pernah'}</strong></div>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">
                <button type="button" class="btn btn-accent btn-sm" id="sbPushBtn" ${configured ? '' : 'disabled'}>Push Lokal &rarr; Supabase</button>
                <button type="button" class="btn btn-secondary btn-sm" id="sbPullBtn" ${configured ? '' : 'disabled'}>Pull Supabase &rarr; Lokal</button>
              </div>
              <div id="sbSyncLog" class="mono" style="font-size:11.5px;color:var(--text-secondary);white-space:pre-wrap;"></div>
            </div>
          </div>

          ${syncQueue.length > 0 ? `
            <div style="margin-top:18px;">
              <h3 style="font-size:13.5px;margin:0 0 8px;">Daftar Antrean Perubahan Lokal (${syncQueue.length})</h3>
              <div class="table-wrap" style="border:1px solid var(--border-subtle);border-radius:var(--radius-sm);max-height:200px;">
                <table class="data-table">
                  <thead><tr><th>Tabel</th><th>Operasi</th><th>Record ID</th><th>Waktu Antre</th></tr></thead>
                  <tbody>
                    ${syncQueue.slice(-15).reverse().map((q) => `
                      <tr>
                        <td class="mono">jg_ga_${esc(q.collection)}</td>
                        <td><span class="badge ${q.op === 'delete' ? 'badge-danger' : 'badge-info'} badge-no-dot">${esc(q.op)}</span></td>
                        <td class="mono">${esc(q.record_id)}</td>
                        <td class="tabular-nums text-muted">${formatDateTimeID(q.queued_at)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}
        </div>
      ` : `
        <div class="panel-body">
          <div class="grid-2" style="margin-bottom:16px;">
            <div style="padding:18px;border:1px solid var(--border-subtle);border-radius:var(--radius-md);">
              <h3 style="margin:0 0 6px;font-size:15px;">Backup Lengkap JSON (Offline Vault)</h3>
              <p class="text-secondary" style="font-size:13px;margin:0 0 12px;">
                Unduh seluruh database lokal Syahrul (35 unit, surat, armada, servis, payment plan, opname, meja kerja, scratchpad, &amp; audit) dalam satu file JSON.
              </p>
              <div style="margin-bottom:12px;font-size:12.5px;">
                Backup terakhir: <strong>${lastBackup ? `${formatDateTimeID(lastBackup)} (${timeAgoID(lastBackup)})` : 'Belum pernah dilakukan'}</strong>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" id="bkDownloadBtn">Unduh Backup .JSON</button>
                <button type="button" class="btn btn-secondary btn-sm" id="bkExportAllBtn">Ekspor Semua ke Excel (.xlsx)</button>
              </div>
            </div>

            <div style="padding:18px;border:1px solid var(--border-subtle);border-radius:var(--radius-md);">
              <h3 style="margin:0 0 6px;font-size:15px;">Restore dari File Backup JSON</h3>
              <p class="text-secondary" style="font-size:13px;margin:0 0 12px;">
                Pulihkan seluruh data pada perangkat laptop baru atau setelah pembersihan cache browser.
              </p>
              <input type="file" id="bkRestoreInput" accept=".json" class="input input-sm" style="width:100%;margin-bottom:10px;" />
              <button type="button" class="btn btn-secondary btn-sm" id="bkRestoreBtn">Pulihkan Data JSON</button>
            </div>
          </div>

          <div style="padding:18px;border:1px solid var(--border-subtle);border-radius:var(--radius-md);background:var(--bg-surface-subtle);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;">
            <div style="max-width:680px;">
              <h3 style="margin:0 0 4px;font-size:14.5px;">Mode Kerja Nyata vs Data Contoh</h3>
              <p class="text-secondary" style="font-size:12.5px;margin:0;">
                Gunakan <strong>Mulai Kerja Nyata</strong> untuk mengosongkan seluruh surat/armada/tagihan/opname contoh sambil <strong>tetap mempertahankan 35 Master Unit Bisnis &amp; Departemen</strong> agar siap diisi data asli Anda.
              </p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-accent btn-sm" id="bkCleanStartBtn">Mulai Kerja Nyata (Simpan 35 Unit)</button>
              <button type="button" class="btn btn-danger btn-sm" id="bkResetDemoBtn">Reset ke Data Contoh</button>
            </div>
          </div>
        </div>
      `}
    </section>
  `;

  function updateUnitsTableRegion() {
    const region = container.querySelector('#uTableRegion');
    if (!region) return;
    const allUnits = getCollection('units');
    const filteredUnits = getFilteredUnits(allUnits);

    region.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              ${renderSortTh('Kode', 'code', viewState.sort)}
              ${renderSortTh('Nama Unit Bisnis / Departemen', 'name', viewState.sort)}
              ${renderSortTh('Kategori / Sektor', 'category', viewState.sort)}
              ${renderSortTh('Status', 'status', viewState.sort)}
              <th class="text-right col-actions">Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${filteredUnits.map((u) => `
              <tr>
                <td class="mono fw-700">${esc(u.code)}</td>
                <td class="fw-600">${esc(u.name)}</td>
                <td><span class="badge ${u.category === 'Private Department' ? 'badge-info' : 'badge-neutral'} badge-no-dot">${esc(u.category)}</span></td>
                <td><span class="badge ${u.is_active !== false ? 'badge-success' : 'badge-neutral'}">${u.is_active !== false ? 'Aktif' : 'Nonaktif'}</span></td>
                <td class="col-actions">
                  <div class="row-actions">
                    <button class="btn btn-ghost btn-xs" data-u-edit="${esc(u.id)}">Edit</button>
                    <button class="btn btn-ghost btn-xs text-danger" data-u-del="${esc(u.id)}">Hapus</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    bindSortHeaders(region, viewState.sort, updateUnitsTableRegion);

    region.querySelectorAll('[data-u-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = allUnits.find((u) => u.id === b.dataset.uEdit);
        if (target) openUnitModal(target, ctx);
      });
    });
    region.querySelectorAll('[data-u-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = allUnits.find((u) => u.id === b.dataset.uDel);
        if (!target) return;
        confirmAction(ctx, {
          title: 'Hapus Master Unit Bisnis',
          message: `Hapus unit "${target.code} — ${target.name}" dari master data?`,
          confirmLabel: 'Hapus Unit',
          onConfirm: () => ctx.deleteWithUndo('units', [target.id], `Unit ${target.code}`)
        });
      });
    });
  }

  // Wire tabs & export all
  container.querySelectorAll('[data-set-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      viewState.activeTab = b.dataset.setTab;
      renderSettings(container, ctx);
    });
  });
  container.querySelector('#setExportAllBtn')?.addEventListener('click', () => exportAllModules(ctx));

  // Units tab events (zero cursor loss!)
  if (viewState.activeTab === 'units') {
    container.querySelector('#uSearch')?.addEventListener('input', (e) => {
      viewState.unitSearch = e.target.value;
      updateUnitsTableRegion();
    });
    container.querySelector('#uCatFilter')?.addEventListener('change', (e) => {
      viewState.unitCategoryFilter = e.target.value;
      updateUnitsTableRegion();
    });
    container.querySelector('#uAddBtn')?.addEventListener('click', () => openUnitModal(null, ctx));
    container.querySelector('#uImportBtn')?.addEventListener('click', () => ctx.openDataLoader('units', () => ctx.rerender()));
    container.querySelector('#uCopyTsvBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const filteredUnits = getFilteredUnits(getCollection('units'));
      const tsv = buildTSV(
        ['Kode', 'Nama Entitas', 'Kategori', 'Status'],
        filteredUnits.map((u) => [u.code, u.name, u.category, u.is_active !== false ? 'Aktif' : 'Nonaktif'])
      );
      const ok = await copyToClipboard(tsv);
      if (ok) flashCopiedButton(btn, `${filteredUnits.length} Unit`);
      ctx.showToast(ok ? `${filteredUnits.length} unit bisnis disalin sebagai TSV.` : 'Gagal menyalin.', ok ? 'success' : 'danger');
    });
    updateUnitsTableRegion();
  }

  // Supabase tab events
  container.querySelector('#sbConfigForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = document.getElementById('sbUrl').value;
    const anonKey = document.getElementById('sbKey').value;
    saveSupabaseConfig({ url, anonKey });
    ctx.showToast('Konfigurasi Supabase tersimpan (default config.js tetap terlindungi jika kosong).', 'success');
    ctx.rerender();
  });

  container.querySelector('#sbTestBtn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const resEl = document.getElementById('sbTestResult');
    if (resEl) resEl.innerHTML = '<div class="skeleton" style="height:36px;width:100%;border-radius:var(--radius-sm);"></div>';
    await withButtonLoading(btn, 'Menguji...', async () => {
      const res = await testSupabaseConnection();
      if (resEl) {
        resEl.innerHTML = `<div class="alert-box ${res.ok ? 'success' : 'danger'}" style="margin:0;">${esc(res.message)}</div>`;
      }
    });
  });

  container.querySelector('#sbPushBtn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const logEl = document.getElementById('sbSyncLog');
    if (logEl) logEl.textContent = 'Mengirim data lokal ke Supabase (jg_ga_*)...';
    await withButtonLoading(btn, 'Mengirim...', async () => {
      try {
        const rep = await pushAllToSupabase();
        if (logEl) logEl.textContent = rep.map((r) => `✓ ${r.table}: ${r.count} baris (${r.status})`).join('\n');
        ctx.showToast('Push sinkronisasi ke Supabase berhasil!', 'success');
        ctx.updateChrome();
      } catch (err) {
        if (logEl) logEl.textContent = `✗ ${err.message}`;
        ctx.showToast(err.message, 'danger');
      }
    });
  });

  container.querySelector('#sbPullBtn')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    confirmAction(ctx, {
      title: 'Pull Data dari Supabase',
      message: 'Pull dari Supabase akan menggantikan data tabel lokal dengan data terbaru di server Supabase. Lanjutkan?',
      confirmLabel: 'Ya, Pull Sekarang',
      danger: false,
      onConfirm: async () => {
        const logEl = document.getElementById('sbSyncLog');
        if (logEl) logEl.innerHTML = `<table class="data-table"><tbody>${renderSkeletonRows(3, 3)}</tbody></table>`;
        await withButtonLoading(btn, 'Menarik...', async () => {
          try {
            const rep = await pullAllFromSupabase();
            if (logEl) logEl.textContent = rep.map((r) => `✓ ${r.table}: ${r.count} baris dimuat`).join('\n');
            ctx.showToast('Pull sinkronisasi dari Supabase berhasil!', 'success');
            ctx.rerender();
          } catch (err) {
            if (logEl) logEl.textContent = `✗ ${err.message}`;
            ctx.showToast(err.message, 'danger');
          }
        });
      }
    });
  });

  // Backup & Clean Start tab events
  container.querySelector('#bkDownloadBtn')?.addEventListener('click', () => {
    const json = exportFullBackupJSON();
    downloadFile(getBackupFilename(), json, 'application/json;charset=utf-8');
    ctx.showToast('Backup JSON lengkap berhasil diunduh.', 'success');
    ctx.rerender();
  });
  container.querySelector('#bkExportAllBtn')?.addEventListener('click', () => exportAllModules(ctx));
  container.querySelector('#bkRestoreBtn')?.addEventListener('click', () => {
    const input = document.getElementById('bkRestoreInput');
    const file = input?.files?.[0];
    if (!file) {
      ctx.showToast('Pilih file backup .json terlebih dahulu.', 'warning');
      return;
    }
    confirmAction(ctx, {
      title: 'Pulihkan Database dari File JSON',
      message: `Isi file "${file.name}" akan menggantikan data lokal saat ini. Lanjutkan pemulihan?`,
      confirmLabel: 'Pulihkan Sekarang',
      danger: false,
      onConfirm: () => {
        const reader = new FileReader();
        reader.onload = (e) => {
          try {
            const counts = restoreFullBackupJSON(String(e.target.result || ''));
            ctx.showToast(`Restore berhasil (${Object.keys(counts).length} koleksi dipulihkan).`, 'success');
            ctx.rerender();
          } catch (err) {
            ctx.showToast(`Gagal restore JSON: ${err.message}`, 'danger');
          }
        };
        reader.readAsText(file, 'UTF-8');
      }
    });
  });

  container.querySelector('#bkCleanStartBtn')?.addEventListener('click', () => {
    confirmAction(ctx, {
      title: 'Mulai Kerja Nyata (Bersihkan Data Contoh)',
      message: 'Seluruh surat, armada, payment plan, stock opname, dan tugas contoh akan dikosongkan, sedangkan 35 Master Unit Bisnis & Departemen tetap dipertahankan. Disarankan unduh Backup JSON terlebih dahulu jika sudah ada data penting. Lanjutkan?',
      confirmLabel: 'Kosongkan Data Contoh & Mulai',
      danger: true,
      onConfirm: () => {
        clearSampleDataKeepUnits();
        ctx.showToast('Siap bekerja! Data contoh dikosongkan dan 35 Master Unit Bisnis tetap tersimpan.', 'success');
        ctx.rerender();
      }
    });
  });

  container.querySelector('#bkResetDemoBtn')?.addEventListener('click', () => {
    confirmAction(ctx, {
      title: 'Reset ke Data Contoh Awal',
      message: 'Kembalikan seluruh database lokal ke data contoh awal (27 Unit Bisnis + 8 Departemen Privat + sampel surat, armada, payment plan, dan opname)?',
      confirmLabel: 'Reset Data Contoh',
      danger: true,
      onConfirm: () => {
        resetToDemoData();
        ctx.showToast('Database lokal dikembalikan ke data contoh awal.', 'info');
        ctx.rerender();
      }
    });
  });
}
