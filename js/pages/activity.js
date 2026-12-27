/**
 * JG-GA Holding Command Center — Cross-Module Activity & Audit Log
 * Displays complete chronological trail of who added, edited, verified,
 * imported, synced, or deleted records across all modules.
 */

import { getCollection } from '../storage.js';
import { esc, formatDateTimeID, buildTSV, copyToClipboard } from '../utils/format.js';

let searchQ = '';
let filterModule = 'all';

export function renderActivity(container, ctx) {
  const logs = getCollection('activity_log');
  const modules = Array.from(new Set(logs.map((l) => l.module).filter(Boolean)));

  const filtered = logs.filter((l) => {
    if (filterModule !== 'all' && l.module !== filterModule) return false;
    if (searchQ) {
      const hay = `${l.actor} ${l.actor_role} ${l.module} ${l.action} ${l.summary}`.toLowerCase();
      if (!hay.includes(searchQ.toLowerCase())) return false;
    }
    return true;
  });

  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Log Aktivitas &amp; Audit Trail Lintas Modul</h1>
        <p class="page-subtitle">Jejak audit otomatis setiap penambahan, pembaruan, verifikasi, impor Excel, backup, dan sinkronisasi.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary btn-sm" id="actCopyTsvBtn">Salin TSV</button>
        <button class="btn btn-secondary btn-sm" id="actPrintBtn">Cetak Audit</button>
      </div>
    </div>

    <section class="panel">
      <div class="filter-bar">
        <input type="search" id="actSearch" class="input input-sm search-input" placeholder="Cari PIC, modul, aksi, atau uraian..." value="${esc(searchQ)}" />
        <select id="actFilterMod" class="select select-sm">
          <option value="all">Semua Modul</option>
          ${modules.map((m) => `<option value="${esc(m)}" ${filterModule === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
        </select>
        <span class="text-muted" style="margin-left:auto;font-size:12.5px;">Menampilkan <strong>${filtered.length}</strong> log terbaru</span>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Waktu</th>
              <th>PIC / Pengguna</th>
              <th>Peran</th>
              <th>Modul</th>
              <th>Aksi</th>
              <th>Ringkasan Aktivitas</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.length === 0
              ? `<tr><td colspan="6"><div class="empty-state">Belum ada log aktivitas yang cocok.</div></td></tr>`
              : filtered.map((l) => {
                  const actionCls =
                    l.action === 'DELETE' ? 'badge-danger' :
                    l.action === 'IMPORT' || l.action === 'SYNC_PUSH' || l.action === 'SYNC_PULL' ? 'badge-info' :
                    l.action === 'VERIFY' || l.action === 'BACKUP' ? 'badge-success' : 'badge-neutral';
                  return `
                    <tr>
                      <td class="tabular-nums text-muted" style="white-space:nowrap;">${formatDateTimeID(l.timestamp)}</td>
                      <td class="fw-600" style="white-space:nowrap;">${esc(l.actor)}</td>
                      <td><span class="badge badge-neutral badge-no-dot">${esc(l.actor_role)}</span></td>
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
    </section>
  `;

  container.querySelector('#actSearch')?.addEventListener('input', (e) => {
    searchQ = e.target.value;
    renderActivity(container, ctx);
    const el = container.querySelector('#actSearch');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });
  container.querySelector('#actFilterMod')?.addEventListener('change', (e) => {
    filterModule = e.target.value;
    renderActivity(container, ctx);
  });
  container.querySelector('#actPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelector('#actCopyTsvBtn')?.addEventListener('click', async () => {
    const tsv = buildTSV(
      ['Waktu', 'PIC', 'Peran', 'Modul', 'Aksi', 'Ringkasan'],
      filtered.map((l) => [l.timestamp, l.actor, l.actor_role, l.module, l.action, l.summary])
    );
    const ok = await copyToClipboard(tsv);
    ctx.showToast(ok ? `${filtered.length} baris log audit disalin sebagai TSV.` : 'Gagal menyalin.', ok ? 'success' : 'danger');
  });
}
