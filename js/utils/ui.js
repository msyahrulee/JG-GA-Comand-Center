/**
 * JG-GA Holding Command Center — Reusable Power-User UI Utilities (v2.0)
 *
 * Centralizes:
 * - Sortable table headers & multi-type comparator
 * - Client-side pagination controls
 * - Modern accessible Confirm Dialog (replaces window.confirm)
 * - Printable Official Slip / Berita Acara / Rekap window for Syahrul
 * - Daily WhatsApp / Email Executive Briefing formatter
 */

import { esc, formatDateID, formatDateTimeID, formatRupiah, daysUntil } from './format.js';
import { getActiveUser, getUnitShort, getUnitLabel } from '../storage.js';

/**
 * Sorts an array of records using field extractor map.
 */
export function sortItems(items, sortKey, sortDir = 'asc', extractors = {}) {
  if (!sortKey) return items;
  const getter = extractors[sortKey] || ((item) => item[sortKey]);
  const dir = sortDir === 'desc' ? -1 : 1;

  return [...items].sort((a, b) => {
    const va = getter(a);
    const vb = getter(b);

    if (typeof va === 'number' && typeof vb === 'number') {
      return (va - vb) * dir;
    }
    const na = Number(va);
    const nb = Number(vb);
    if (va !== '' && vb !== '' && !Number.isNaN(na) && !Number.isNaN(nb) && typeof va !== 'string') {
      return (na - nb) * dir;
    }
    const sa = String(va ?? '');
    const sb = String(vb ?? '');
    return sa.localeCompare(sb, 'id-ID', { numeric: true, sensitivity: 'base' }) * dir;
  });
}

/**
 * Renders a clickable `<th>` with active sort direction indicator.
 */
export function renderSortTh(label, key, sortState, { align = 'left' } = {}) {
  const isActive = sortState.key === key;
  const arrow = isActive ? (sortState.dir === 'asc' ? '↑' : '↓') : '↕';
  const alignCls = align === 'right' ? 'text-right' : '';
  return `
    <th class="${alignCls}">
      <button type="button" class="th-sort-btn ${isActive ? 'active' : ''} ${align === 'right' ? 'align-right' : ''}" data-sort-key="${esc(key)}" aria-label="Urutkan berdasarkan ${esc(label)}">
        <span>${esc(label)}</span>
        <span class="sort-indicator" aria-hidden="true">${arrow}</span>
      </button>
    </th>
  `;
}

/**
 * Wires `.th-sort-btn` click events inside a container.
 */
export function bindSortHeaders(container, sortState, onSortChange) {
  container.querySelectorAll('[data-sort-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const clickedKey = btn.dataset.sortKey;
      if (sortState.key === clickedKey) {
        sortState.dir = sortState.dir === 'asc' ? 'desc' : 'asc';
      } else {
        sortState.key = clickedKey;
        sortState.dir = 'asc';
      }
      onSortChange();
    });
  });
}

/**
 * Slices items for pagination and returns metadata.
 */
export function paginateItems(items, page = 1, pageSize = 25) {
  const total = items.length;
  if (!pageSize || pageSize <= 0 || pageSize >= 99999) {
    return { items, page: 1, totalPages: 1, total, start: total ? 1 : 0, end: total };
  }
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const sliced = items.slice(startIdx, startIdx + pageSize);
  return {
    items: sliced,
    page: safePage,
    totalPages,
    total,
    start: total ? startIdx + 1 : 0,
    end: Math.min(startIdx + pageSize, total)
  };
}

/**
 * Renders footer pagination bar.
 */
export function renderPaginationBar(meta, pageSize) {
  if (meta.total <= 10) return '';
  return `
    <div class="pagination-bar no-print">
      <div class="pagination-info tabular-nums">
        Menampilkan <strong>${meta.start}–${meta.end}</strong> dari <strong>${meta.total}</strong> data
      </div>
      <div class="pagination-controls">
        <label class="pagination-size-label">
          <span>Baris:</span>
          <select class="select select-sm" data-page-size>
            ${[25, 50, 100, 99999].map((sz) => `<option value="${sz}" ${Number(pageSize) === sz ? 'selected' : ''}>${sz === 99999 ? 'Semua' : sz}</option>`).join('')}
          </select>
        </label>
        <button type="button" class="btn btn-secondary btn-xs" data-page-go="${meta.page - 1}" ${meta.page <= 1 ? 'disabled' : ''} aria-label="Halaman sebelumnya">&lsaquo; Sblm</button>
        <span class="pagination-page-indicator tabular-nums">Hal ${meta.page} / ${meta.totalPages}</span>
        <button type="button" class="btn btn-secondary btn-xs" data-page-go="${meta.page + 1}" ${meta.page >= meta.totalPages ? 'disabled' : ''} aria-label="Halaman berikutnya">Brkt &rsaquo;</button>
      </div>
    </div>
  `;
}

export function bindPaginationBar(container, stateObj, onChange) {
  container.querySelector('[data-page-size]')?.addEventListener('change', (e) => {
    stateObj.pageSize = Number(e.target.value) || 25;
    stateObj.page = 1;
    onChange();
  });
  container.querySelectorAll('[data-page-go]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stateObj.page = Number(btn.dataset.pageGo) || 1;
      onChange();
    });
  });
}

/**
 * Modern non-blocking confirmation modal (replaces native browser confirm()).
 */
export function confirmAction(ctx, {
  title = 'Konfirmasi Tindakan',
  message = 'Apakah Anda yakin ingin melanjutkan tindakan ini?',
  confirmLabel = 'Ya, Lanjutkan',
  danger = true,
  onConfirm
}) {
  ctx.openModal({
    title,
    bodyHtml: `
      <p class="confirm-dialog-message">${esc(message)}</p>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="uiConfirmCancel">Batal</button>
      <button type="button" class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" id="uiConfirmOk">${esc(confirmLabel)}</button>
    `
  });

  document.getElementById('uiConfirmCancel')?.addEventListener('click', ctx.closeModal);
  const okBtn = document.getElementById('uiConfirmOk');
  okBtn?.focus();
  okBtn?.addEventListener('click', () => {
    ctx.closeModal();
    if (typeof onConfirm === 'function') onConfirm();
  });
}

/**
 * Renders an official printable corporate document / slip / Berita Acara preview modal.
 */
export function openOfficialDocumentPreview(ctx, { title, subtitle, metaRows = [], tableHeaders = [], tableRows = [], footerNote = '', rightSignerTitle = 'Mengetahui / Penerima' }) {
  const user = getActiveUser();
  const printedAt = formatDateTimeID(new Date().toISOString());

  const html = `
    <div id="officialSlipArea" class="official-slip">
      <div class="official-slip-header">
        <div>
          <div class="official-slip-org">PT JHONLIN GROUP — GENERAL AFFAIRS HOLDING</div>
          <div class="official-slip-title">${esc(title)}</div>
          ${subtitle ? `<div class="official-slip-sub">${esc(subtitle)}</div>` : ''}
        </div>
        <div class="official-slip-stamp mono">
          Tanggal: ${esc(printedAt)}<br/>
          PIC GA: ${esc(user.name)}
        </div>
      </div>

      ${metaRows.length > 0 ? `
        <table class="official-meta-table">
          <tbody>
            ${metaRows.map(([k, v]) => `
              <tr>
                <td class="meta-k">${esc(k)}</td>
                <td class="meta-v">${esc(v)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : ''}

      ${tableHeaders.length > 0 ? `
        <table class="data-table" style="border:1px solid var(--border-strong);margin-top:12px;">
          <thead>
            <tr>${tableHeaders.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${tableRows.map((row) => `<tr>${row.map((cell) => `<td class="tabular-nums">${esc(cell)}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      ` : ''}

      ${footerNote ? `<p class="official-slip-note">${esc(footerNote)}</p>` : ''}

      <div class="official-signatures">
        <div class="sig-box">
          <div class="sig-role">Dibuat &amp; Diverifikasi Oleh,</div>
          <div class="sig-space"></div>
          <div class="sig-name">${esc(user.name)}</div>
          <div class="sig-title">${esc(user.title)}</div>
        </div>
        <div class="sig-box">
          <div class="sig-role">${esc(rightSignerTitle)},</div>
          <div class="sig-space"></div>
          <div class="sig-name">( ................................. )</div>
          <div class="sig-title">Tanda Tangan &amp; Nama Jelas</div>
        </div>
      </div>
    </div>
  `;

  ctx.openModal({
    title: `Pratinjau Dokumen Resmi — ${title}`,
    size: 'lg',
    bodyHtml: html,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="slipCloseBtn">Tutup</button>
      <button type="button" class="btn btn-primary" id="slipPrintBtn">Cetak / Simpan PDF</button>
    `
  });

  document.getElementById('slipCloseBtn')?.addEventListener('click', ctx.closeModal);
  document.getElementById('slipPrintBtn')?.addEventListener('click', () => {
    const area = document.getElementById('officialSlipArea');
    if (!area) return;
    const win = window.open('', '_blank', 'width=920,height=700');
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`<!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="UTF-8" />
        <title>${esc(title)} — PT Jhonlin Group</title>
        <style>
          body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0F172A; margin: 24px; font-size: 12.5px; line-height: 1.5; }
          .official-slip-header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0F172A; padding-bottom: 10px; margin-bottom: 16px; }
          .official-slip-org { font-size: 11px; font-weight: 700; letter-spacing: 0.04em; color: #475569; }
          .official-slip-title { font-size: 17px; font-weight: 700; margin-top: 2px; }
          .official-slip-sub { font-size: 12px; color: #475569; margin-top: 2px; }
          .official-slip-stamp { font-family: monospace; font-size: 11px; text-align: right; color: #334155; }
          .official-meta-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
          .official-meta-table td { padding: 6px 10px; border: 1px solid #CBD5E1; }
          .official-meta-table .meta-k { width: 210px; background: #F8FAFC; font-weight: 600; color: #334155; }
          table.data-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
          table.data-table th, table.data-table td { border: 1px solid #CBD5E1; padding: 7px 9px; text-align: left; font-variant-numeric: tabular-nums; }
          table.data-table th { background: #F1F5F9; font-weight: 700; }
          .official-slip-note { margin-top: 14px; font-size: 11.5px; color: #334155; }
          .official-signatures { display: flex; justify-content: space-between; margin-top: 32px; gap: 40px; }
          .sig-box { width: 240px; text-align: center; }
          .sig-space { height: 64px; }
          .sig-name { font-weight: 700; text-decoration: underline; }
          .sig-title { font-size: 11px; color: #475569; }
        </style>
      </head>
      <body>${area.innerHTML}</body>
      </html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 180);
  });
}

/**
 * Generates a ready-to-paste WhatsApp / Email Daily GA Briefing in Indonesian for Syahrul.
 */
export function buildDailyBriefingText({ units, docs, fleet, plans, opname, tasks }) {
  const user = getActiveUser();
  const dateStr = formatDateID(new Date().toISOString().slice(0, 10));

  const overduePlans = plans
    .filter((p) => p.status !== 'paid' && daysUntil(p.due_date) !== null && daysUntil(p.due_date) < 0)
    .sort((a, b) => daysUntil(a.due_date) - daysUntil(b.due_date));
  const verifiedPlans = plans.filter((p) => p.status === 'verified');
  const verifiedTotal = verifiedPlans.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const unpaidTotal = plans.filter((p) => p.status !== 'paid').reduce((s, p) => s + (Number(p.amount) || 0), 0);

  const fleetAlerts = fleet
    .filter((f) => f.status !== 'inactive' && f.contract_end && daysUntil(f.contract_end) !== null && daysUntil(f.contract_end) <= 30)
    .sort((a, b) => daysUntil(a.contract_end) - daysUntil(b.contract_end));

  const pendingOpname = opname.filter((o) => o.status !== 'verified');
  const openTasks = (tasks || []).filter((t) => t.status !== 'done');

  const lines = [
    `*RINGKASAN OPERASIONAL GENERAL AFFAIRS — PT JHONLIN GROUP*`,
    `Tanggal: ${dateStr} | PIC: ${user.name} (${user.title})`,
    `Cakupan: ${units.filter((u) => u.category !== 'Private Department').length} Unit Bisnis & ${units.filter((u) => u.category === 'Private Department').length} Dept. Privat`,
    ``,
    `*1. PAYMENT PLAN & TAGIHAN*`,
    `• Total Belum Lunas: ${formatRupiah(unpaidTotal)} (${plans.filter((p) => p.status !== 'paid').length} pengajuan)`,
    `• Siap Bayar (Verified): ${formatRupiah(verifiedTotal)} (${verifiedPlans.length} pengajuan)`,
    `• Overdue / Lewat Jatuh Tempo: ${overduePlans.length} item`
  ];

  for (const p of overduePlans.slice(0, 5)) {
    lines.push(`  - ${p.plan_code} | ${getUnitShort(p.unit_id)} | ${p.vendor_name}: ${formatRupiah(p.amount)} (JT: ${formatDateID(p.due_date)})`);
  }

  lines.push(
    ``,
    `*2. RENTAL FLEET & DRIVER*`,
    `• Armada Aktif: ${fleet.filter((f) => f.status === 'active').length} unit | Servis: ${fleet.filter((f) => f.status === 'maintenance').length} unit`,
    `• Kontrak Mendekati Jatuh Tempo (<= H-30): ${fleetAlerts.length} unit`
  );
  for (const f of fleetAlerts.slice(0, 5)) {
    const d = daysUntil(f.contract_end);
    const tag = d < 0 ? `Lewat ${Math.abs(d)} hr` : `H-${d}`;
    lines.push(`  - ${f.plate_number} (${f.vehicle_model}) | ${getUnitShort(f.unit_id)} | Driver: ${f.driver_name || '—'} [${tag}]`);
  }

  lines.push(
    ``,
    `*3. STOCK OPNAME & DOKUMEN*`,
    `• Register Surat Tercatat: ${docs.length} dokumen (${docs.filter((d) => d.status === 'issued').length} terbit)`,
    `• Stock Opname Menunggu Konfirmasi: ${pendingOpname.length} item`
  );
  for (const o of pendingOpname.slice(0, 4)) {
    const delta = (Number(o.physical_qty) || 0) - (Number(o.system_qty) || 0);
    lines.push(`  - ${o.location}: ${o.item_name} (Delta ${delta > 0 ? `+${delta}` : delta} ${o.unit_measure})`);
  }

  if (openTasks.length > 0) {
    lines.push(``, `*4. TINDAK LANJUT PRIORITAS (${openTasks.length})*`);
    for (const t of openTasks.slice(0, 5)) {
      lines.push(`• [${t.priority === 'high' ? 'PRIORITAS' : 'Normal'}] ${t.title}${t.linked_ref ? ` (${t.linked_ref})` : ''}`);
    }
  }

  return lines.join('\n');
}

/**
 * Helper to build HTML `<datalist>` for staff/driver autocomplete.
 */
export function renderDatalist(id, values = []) {
  return `<datalist id="${esc(id)}">${values.map((v) => `<option value="${esc(v)}"></option>`).join('')}</datalist>`;
}

/* ============================================================================
   v2.1 Micro-Interaction Helpers
   ============================================================================ */

let activeLoadingCount = 0;

/**
 * Toggles the slim global loading bar at the bottom of the viewport.
 */
export function setBottomLoading(active) {
  const bar = document.getElementById('bottomLoadingBar');
  if (!bar) return;
  if (active) activeLoadingCount += 1;
  else activeLoadingCount = Math.max(0, activeLoadingCount - 1);
  bar.classList.toggle('active', activeLoadingCount > 0);
}

/**
 * Wraps an async action with a crisp inline button spinner + disabled state
 * and activates the slim bottom loading bar until the promise settles.
 */
export async function withButtonLoading(btn, loadingText, asyncFn) {
  if (!btn || btn.classList.contains('is-loading')) return;
  const originalHtml = btn.innerHTML;
  const originalDisabled = btn.disabled;
  btn.disabled = true;
  btn.classList.add('is-loading');
  btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${esc(loadingText)}</span>`;
  setBottomLoading(true);
  try {
    return await asyncFn();
  } finally {
    setBottomLoading(false);
    btn.classList.remove('is-loading');
    btn.disabled = originalDisabled;
    btn.innerHTML = originalHtml;
  }
}

/**
 * Flashes a clicked copy button to "✓ Tersalin!" with emerald confirmation styling.
 */
export function flashCopiedButton(btn, label = 'Tersalin!') {
  if (!btn) return;
  if (btn.dataset.copyTimer) {
    clearTimeout(Number(btn.dataset.copyTimer));
  } else {
    btn.dataset.origHtml = btn.innerHTML;
  }
  btn.classList.add('is-copied');
  btn.textContent = `✓ ${label}`;
  const tid = setTimeout(() => {
    btn.classList.remove('is-copied');
    if (btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
    delete btn.dataset.copyTimer;
  }, 1600);
  btn.dataset.copyTimer = String(tid);
}

/**
 * Renders table-shaped skeleton shimmer rows for real async loading states.
 */
export function renderSkeletonRows(cols = 6, rows = 4) {
  const cells = Array.from({ length: cols })
    .map(() => `<td><div class="skeleton" style="height:14px;width:82%;"></div></td>`)
    .join('');
  return Array.from({ length: rows }).map(() => `<tr>${cells}</tr>`).join('');
}

