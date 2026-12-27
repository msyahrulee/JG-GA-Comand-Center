/**
 * JG-GA Holding Command Center — Cross-Module Activity & Audit Log (v2.0)
 * Zero-cursor-jump live search, pagination, and one-click Salin TSV.
 */

import { getCollection } from '../storage.js';
import { esc, formatDateTimeID, buildTSV, copyToClipboard } from '../utils/format.js';
import { paginateItems, renderPaginationBar, bindPaginationBar } from '../utils/ui.js';

const viewState = {
  searchQ: '',
  filterModule: 'all',
  page: 1,
  pageSize: 50
};

function getFilteredLogs(logs) {
  const q = viewState.searchQ.trim().toLowerCase();
  return logs.filter((l) => {
    if (viewState.filterModule !== 'all' && l.module !== viewState.filterModule) return false;
    if (q) {
      const hay = `${l.actor} ${l.module} ${l.action} ${l.summary}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function renderActivity(container, ctx) {
  const logsInit = getCollection('activity_log');
  const modules = Array.from(new Set(logsInit.map((l) => l.module).filter(Boolean)));

  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Log Aktivitas &amp; Audit Trail Lintas Modul</h1>
        <p class="page-subtitle">Jejak audit otomatis setiap penambahan, pembaruan, verifikasi, impor Excel, backup, dan sinkronisasi oleh Syahrul.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary btn-sm" id="actCopyTsvBtn">Salin TSV</button>
        <button class="btn btn-secondary btn-sm" id="actPrintBtn">Cetak Audit</button>
      </div>
    </div>

    <section class="panel">
      <div class="filter-bar">
        <input type="search" id="actSearch" class="input input-sm search-input" placeholder="Cari modul, aksi, nomor referensi, atau uraian..." value="${esc(viewState.searchQ)}" aria-label="Cari log aktivitas" />
        <select id="actFilterMod" class="select select-sm" aria-label="Filter Modul">
          <option value="all">Semua Modul</option>
          ${modules.map((m) => `<option value="${esc(m)}" ${viewState.filterModule === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
        </select>
        <span class="text-muted tabular-nums" id="actCountSummary" style="margin-left:auto;font-size:12.5px;"></span>
      </div>

      <div id="actTableRegion"></div>
    </section>
  `;

  function updateTableRegion() {
    const logs = getCollection('activity_log');
    const filtered = getFilteredLogs(logs);
    const paged = paginateItems(filtered, viewState.page, viewState.pageSize);
    viewState.page = paged.page;

    const countEl = container.querySelector('#actCountSummary');
    if (countEl) countEl.innerHTML = `Total <strong>${filtered.length}</strong> log`;

    const tableRegion = container.querySelector('#actTableRegion');
    tableRegion.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Waktu</th>
              <th>Operator</th>
              <th>Modul</th>
              <th>Aksi</th>
              <th>Ringkasan Aktivitas</th>
            </tr>
          </thead>
          <tbody>
            ${paged.items.length === 0
              ? `<tr><td colspan="5"><div class="empty-state">Belum ada log aktivitas yang cocok.</div></td></tr>`
              : paged.items.map((l) => {
                  const actionCls =
                    l.action === 'DELETE' ? 'badge-danger' :
                    l.action === 'IMPORT' || l.action === 'SYNC_PUSH' || l.action === 'SYNC_PULL' ? 'badge-info' :
                    l.action === 'VERIFY' || l.action === 'BACKUP' || l.action === 'BULK_UPDATE' ? 'badge-success' : 'badge-neutral';
                  return `
                    <tr>
                      <td class="tabular-nums text-muted" style="white-space:nowrap;">${formatDateTimeID(l.timestamp)}</td>
                      <td class="fw-600" style="white-space:nowrap;">${esc(l.actor || 'Syahrul')}</td>
                      <td><span class="mono">${esc(l.module)}</span></td>
                      <td><span class="badge ${actionCls} badge-no-dot mono">${esc(l.action)}</span></td>
                      <td>${esc(l.summary)}</td>
                    </tr>
                  `;
                }).join('')
            }
          </tbody>
        </table>
      </div>
      ${renderPaginationBar(paged, viewState.pageSize)}
    `;

    bindPaginationBar(tableRegion, viewState, updateTableRegion);
  }

  container.querySelector('#actSearch')?.addEventListener('input', (e) => {
    viewState.searchQ = e.target.value;
    viewState.page = 1;
    updateTableRegion();
  });
  container.querySelector('#actFilterMod')?.addEventListener('change', (e) => {
    viewState.filterModule = e.target.value;
    viewState.page = 1;
    updateTableRegion();
  });
  container.querySelector('#actPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelector('#actCopyTsvBtn')?.addEventListener('click', async () => {
    const filtered = getFilteredLogs(getCollection('activity_log'));
    const tsv = buildTSV(
      ['Waktu', 'Operator', 'Modul', 'Aksi', 'Ringkasan'],
      filtered.map((l) => [l.timestamp, l.actor || 'Syahrul', l.module, l.action, l.summary])
    );
    const ok = await copyToClipboard(tsv);
    ctx.showToast(ok ? `${filtered.length} baris log audit disalin sebagai TSV.` : 'Gagal menyalin.', ok ? 'success' : 'danger');
  });

  updateTableRegion();
}
