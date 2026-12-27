/**
 * JG-GA Holding Command Center — Module 1: Dashboard Holding (v2.0)
 * Personal Executive Command Center for Syahrul (GA Admin).
 * Includes: Daily Briefing Banner + 1-Click WA Report, Clickable KPIs,
 * Dark-mode-ready SVG Charts, Urgent Alerts, Live Meja Kerja To-Do Widget, and Audit Feed.
 */

import { getCollection, upsertRecord, getUnitShort } from '../storage.js';
import { esc, formatRupiah, formatNumber, formatDateID, daysUntil, timeAgoID } from '../utils/format.js';

let filterUnit = 'all';
let filterPeriod = 'all';

function matchesPeriod(dateStr) {
  if (filterPeriod === 'all' || !dateStr) return true;
  const s = String(dateStr).slice(0, 10);
  if (filterPeriod === 'this_month') {
    const ym = new Date().toISOString().slice(0, 7);
    return s.startsWith(ym);
  }
  if (filterPeriod === 'last_30') {
    const diff = daysUntil(s);
    return diff !== null && diff >= -30 && diff <= 30;
  }
  return true;
}

function renderPaymentDonutSVG(breakdown) {
  const total = breakdown.reduce((acc, item) => acc + item.amount, 0);
  const size = 168;
  const stroke = 24;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  if (total <= 0) {
    return `<div class="empty-state" style="padding:24px;">Belum ada nominal Payment Plan untuk filter ini.</div>`;
  }

  let offset = 0;
  const segments = breakdown
    .filter((b) => b.amount > 0)
    .map((b) => {
      const pct = b.amount / total;
      const dash = pct * circ;
      const seg = `<circle
        cx="${size / 2}" cy="${size / 2}" r="${r}"
        fill="none" stroke="${b.color}" stroke-width="${stroke}"
        stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}"
        transform="rotate(-90 ${size / 2} ${size / 2})"
      ><title>${esc(b.label)}: ${formatRupiah(b.amount)} (${(pct * 100).toFixed(1)}%)</title></circle>`;
      offset += dash;
      return seg;
    })
    .join('');

  return `
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:22px;">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--bg-surface-muted)" stroke-width="${stroke}" />
        ${segments}
        <text x="50%" y="46%" text-anchor="middle" fill="var(--text-muted)" font-size="10.5" font-weight="600">Total Plan</text>
        <text x="50%" y="59%" text-anchor="middle" fill="var(--text-primary)" font-size="13.5" font-weight="700" style="font-variant-numeric:tabular-nums;">${esc(formatRupiah(total, { compact: true }))}</text>
      </svg>
      <div style="flex:1;min-width:190px;display:flex;flex-direction:column;gap:9px;">
        ${breakdown.map((b) => {
          const pct = total > 0 ? ((b.amount / total) * 100).toFixed(1) : '0.0';
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;">
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="width:10px;height:10px;border-radius:3px;background:${b.color};flex-shrink:0;"></span>
                <span class="fw-600">${esc(b.label)}</span>
                <span class="text-muted">(${b.count})</span>
              </div>
              <div class="tabular-nums fw-600">
                ${formatRupiah(b.amount, { compact: true })} <span class="text-muted" style="font-weight:400;">(${pct}%)</span>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function renderUnitExposureSVG(unitRows) {
  if (!unitRows.length) {
    return `<div class="empty-state" style="padding:24px;">Belum ada komitmen biaya lintas unit.</div>`;
  }
  const top = unitRows.slice(0, 6);
  const maxVal = Math.max(...top.map((r) => r.total), 1);

  return `
    <div class="bar-list">
      ${top.map((r) => {
        const pct = Math.max(4, Math.round((r.total / maxVal) * 100));
        return `
          <div>
            <div class="bar-item-head">
              <span class="fw-600" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:65%;" title="${esc(r.name)}">${esc(r.code)} — ${esc(r.name)}</span>
              <span class="tabular-nums fw-600">${formatRupiah(r.total)}</span>
            </div>
            <div class="bar-track" title="Sewa Armada: ${formatRupiah(r.fleet)} | Payment Plan: ${formatRupiah(r.pp)}">
              <div class="bar-fill accent" style="width:${pct}%;"></div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

export function renderDashboard(container, ctx) {
  const units = getCollection('units');
  const allDocs = getCollection('documents');
  const allFleet = getCollection('fleet');
  const allPlans = getCollection('payment_plans');
  const allOpname = getCollection('stock_opname');
  const allTasks = getCollection('tasks');
  const activity = getCollection('activity_log').slice(0, 6);

  const docs = allDocs.filter((d) => (filterUnit === 'all' || d.unit_id === filterUnit) && matchesPeriod(d.doc_date));
  const fleet = allFleet.filter((f) => filterUnit === 'all' || f.unit_id === filterUnit);
  const plans = allPlans.filter((p) => (filterUnit === 'all' || p.unit_id === filterUnit) && matchesPeriod(p.due_date));
  const openTasks = allTasks
    .filter((t) => t.status !== 'done' && (filterUnit === 'all' || !t.unit_id || t.unit_id === filterUnit))
    .sort((a, b) => (a.priority === b.priority ? 0 : a.priority === 'high' ? -1 : 1));

  const businessUnitCount = units.filter((u) => u.category !== 'Private Department' && u.is_active !== false).length;
  const privateDeptCount = units.filter((u) => u.category === 'Private Department' && u.is_active !== false).length;

  const activeFleet = fleet.filter((f) => f.status === 'active');
  const maintFleet = fleet.filter((f) => f.status === 'maintenance');
  const monthlyFleetBurn = fleet.filter((f) => f.status !== 'inactive').reduce((s, f) => s + (Number(f.monthly_cost) || 0), 0);

  const fleetAlerts = fleet
    .filter((f) => f.status !== 'inactive' && f.contract_end)
    .map((f) => ({ ...f, daysLeft: daysUntil(f.contract_end) }))
    .filter((f) => f.daysLeft !== null && f.daysLeft <= 30)
    .sort((a, b) => a.daysLeft - b.daysLeft);
  const fleetCriticalCount = fleetAlerts.filter((f) => f.daysLeft <= 7).length;

  const ppTotal = plans.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const ppUnpaid = plans.filter((p) => p.status !== 'paid');
  const ppOverdue = ppUnpaid
    .map((p) => ({ ...p, daysLeft: daysUntil(p.due_date) }))
    .filter((p) => p.daysLeft !== null && p.daysLeft < 0)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const ppBreakdown = [
    { key: 'draft', label: 'Draft', color: '#94A3B8' },
    { key: 'submitted', label: 'Submitted', color: '#F59E0B' },
    { key: 'verified', label: 'Verified', color: '#0284C7' },
    { key: 'paid', label: 'Paid', color: '#10B981' }
  ].map((st) => {
    const items = plans.filter((p) => p.status === st.key);
    return {
      ...st,
      count: items.length,
      amount: items.reduce((s, p) => s + (Number(p.amount) || 0), 0)
    };
  });

  const pendingOpname = allOpname.filter((o) => o.status !== 'verified');
  const pendingWithDelta = pendingOpname.filter((o) => (Number(o.physical_qty) - Number(o.system_qty)) !== 0);

  const unitMap = new Map(units.map((u) => [u.id, { id: u.id, code: u.code, name: u.name, fleet: 0, pp: 0, total: 0 }]));
  for (const f of fleet.filter((x) => x.status !== 'inactive')) {
    const u = unitMap.get(f.unit_id);
    if (u) {
      u.fleet += Number(f.monthly_cost) || 0;
      u.total += Number(f.monthly_cost) || 0;
    }
  }
  for (const p of plans) {
    const u = unitMap.get(p.unit_id);
    if (u) {
      u.pp += Number(p.amount) || 0;
      u.total += Number(p.amount) || 0;
    }
  }
  const unitRows = Array.from(unitMap.values()).filter((u) => u.total > 0).sort((a, b) => b.total - a.total);

  container.innerHTML = `
    <div class="page-header">
      <div class="page-title-group">
        <h1>Dashboard Holding — General Affairs</h1>
        <p class="page-subtitle">Pusat kendali operasional harian Syahrul · <strong>${businessUnitCount} Unit Bisnis</strong> &amp; <strong>${privateDeptCount} Departemen Privat</strong></p>
      </div>
      <div class="page-actions">
        <select id="dashUnitFilter" class="select select-sm" aria-label="Filter Unit Bisnis">
          <option value="all">Semua Unit (${units.length})</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${filterUnit === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>
        <select id="dashPeriodFilter" class="select select-sm" aria-label="Filter Periode">
          <option value="all" ${filterPeriod === 'all' ? 'selected' : ''}>Semua Periode</option>
          <option value="this_month" ${filterPeriod === 'this_month' ? 'selected' : ''}>Bulan Berjalan</option>
          <option value="last_30" ${filterPeriod === 'last_30' ? 'selected' : ''}>±30 Hari Terdekat</option>
        </select>
        <button class="btn btn-secondary btn-sm" id="dashPrintBtn">Cetak Ringkasan</button>
      </div>
    </div>

    <!-- Personal Executive Briefing Strip for Syahrul -->
    <section class="briefing-banner no-print" aria-label="Fokus Harian Syahrul">
      <div>
        <div class="briefing-title">Fokus Operasional Hari Ini — Syahrul</div>
        <div class="briefing-sub">
          <strong>${ppOverdue.length}</strong> tagihan lewat jatuh tempo ·
          <strong>${fleetCriticalCount}</strong> kontrak armada kritis (&le; H-7) ·
          <strong>${pendingOpname.length}</strong> item opname menunggu konfirmasi ·
          <strong>${openTasks.length}</strong> tindak lanjut aktif
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;">
        <button type="button" class="btn btn-secondary btn-sm" id="dashOpenWorkbenchBtn">Meja Kerja (${openTasks.length})</button>
        <button type="button" class="btn btn-accent btn-sm" id="dashCopyBriefingBtn">Salin Laporan Harian WA</button>
      </div>
    </section>

    <!-- Quick Actions -->
    <div class="quick-actions no-print">
      <button class="btn btn-primary btn-sm" data-goto="documents">+ Buat Nomor Surat</button>
      <button class="btn btn-secondary btn-sm" data-goto="fleet">+ Armada &amp; Driver</button>
      <button class="btn btn-secondary btn-sm" data-goto="payment-plan">+ Ajukan Payment Plan</button>
      <button class="btn btn-secondary btn-sm" data-goto="stock-opname">+ Input Stock Opname</button>
      <button class="btn btn-secondary btn-sm" id="dashQuickImportBtn">Impor Excel / CSV Cepat</button>
    </div>

    <!-- 4 Clickable Executive KPI Cards -->
    <section class="kpi-grid" aria-label="Ringkasan KPI">
      <article class="kpi-card clickable" data-goto="documents" role="button" tabindex="0">
        <div class="kpi-label"><span>Dokumen Terbit</span><span class="badge badge-info badge-no-dot">Register</span></div>
        <div class="kpi-value">${formatNumber(docs.length)}</div>
        <div class="kpi-meta">${docs.filter((d) => d.status === 'issued').length} terbit · ${docs.filter((d) => d.status === 'draft').length} draft</div>
      </article>

      <article class="kpi-card clickable" data-goto="fleet" role="button" tabindex="0">
        <div class="kpi-label"><span>Armada Sewa Aktif</span><span class="badge ${fleetAlerts.length > 0 ? 'badge-warning' : 'badge-success'} badge-no-dot">${fleetAlerts.length} Alert</span></div>
        <div class="kpi-value">${activeFleet.length} <span style="font-size:15px;font-weight:500;color:var(--text-muted);">/ ${fleet.length}</span></div>
        <div class="kpi-meta tabular-nums">${formatRupiah(monthlyFleetBurn, { compact: true })}/bln · ${maintFleet.length} servis</div>
      </article>

      <article class="kpi-card clickable" data-goto="payment-plan" role="button" tabindex="0">
        <div class="kpi-label"><span>Total Payment Plan</span><span class="badge ${ppOverdue.length > 0 ? 'badge-danger' : 'badge-success'} badge-no-dot">${ppOverdue.length} Overdue</span></div>
        <div class="kpi-value">${formatRupiah(ppTotal, { compact: true })}</div>
        <div class="kpi-meta">${ppUnpaid.length} belum lunas · ${plans.filter((p) => p.status === 'verified').length} siap bayar</div>
      </article>

      <article class="kpi-card clickable" data-goto="stock-opname" role="button" tabindex="0">
        <div class="kpi-label"><span>Stock Opname Pending</span><span class="badge ${pendingWithDelta.length > 0 ? 'badge-warning' : 'badge-success'} badge-no-dot">${pendingWithDelta.length} Selisih</span></div>
        <div class="kpi-value">${pendingOpname.length}</div>
        <div class="kpi-meta">${allOpname.filter((o) => o.status === 'verified').length} terverifikasi · ${allOpname.length} item</div>
      </article>
    </section>

    <!-- Charts Row -->
    <div class="grid-asym">
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Komitmen Biaya Lintas Unit Bisnis (Armada + Payment Plan)</h2>
          <span class="text-muted" style="font-size:12px;">Top 6 Unit</span>
        </div>
        <div class="panel-body">
          ${renderUnitExposureSVG(unitRows)}
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Distribusi Status Payment Plan</h2>
          <button class="btn btn-ghost btn-xs" data-goto="payment-plan">Buka Modul</button>
        </div>
        <div class="panel-body">
          ${renderPaymentDonutSVG(ppBreakdown)}
        </div>
      </section>
    </div>

    <!-- 3 Operational Priority Columns: Alerts, Meja Kerja Tasks, & Pending Opname -->
    <div class="grid-3">
      <!-- Column 1: Due Date Alerts -->
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Jatuh Tempo Kritis</h2>
          <span class="badge ${fleetAlerts.length + ppOverdue.length > 0 ? 'badge-danger' : 'badge-success'}">${fleetAlerts.length + ppOverdue.length} Item</span>
        </div>
        <div class="alert-list">
          ${fleetAlerts.length === 0 && ppOverdue.length === 0
            ? `<div class="empty-state" style="padding:26px;">Tidak ada kontrak armada atau tagihan kritis saat ini.</div>`
            : `
              ${ppOverdue.slice(0, 3).map((p) => `
                <div class="alert-row">
                  <div style="min-width:0;">
                    <div class="fw-600">${esc(p.plan_code)} · ${esc(p.vendor_name)}</div>
                    <div class="text-muted" style="font-size:12px;">${esc(getUnitShort(p.unit_id))} · JT ${formatDateID(p.due_date)} · <span class="tabular-nums fw-600">${formatRupiah(p.amount)}</span></div>
                  </div>
                  <span class="badge badge-danger">Overdue ${Math.abs(p.daysLeft)}h</span>
                </div>
              `).join('')}
              ${fleetAlerts.slice(0, 4).map((f) => {
                const isCrit = f.daysLeft <= 7;
                const label = f.daysLeft < 0 ? `Lewat ${Math.abs(f.daysLeft)}h` : (f.daysLeft === 0 ? 'Hari Ini' : `H-${f.daysLeft}`);
                return `
                  <div class="alert-row">
                    <div style="min-width:0;">
                      <div class="fw-600"><span class="mono">${esc(f.plate_number)}</span> · ${esc(f.vehicle_model)}</div>
                      <div class="text-muted" style="font-size:12px;">${esc(getUnitShort(f.unit_id))} · ${esc(f.driver_name || '—')} · ${formatDateID(f.contract_end)}</div>
                    </div>
                    <span class="badge ${isCrit ? 'badge-danger' : 'badge-warning'}">${label}</span>
                  </div>
                `;
              }).join('')}
            `
          }
        </div>
      </section>

      <!-- Column 2: Tindak Lanjut Prioritas (Meja Kerja Syahrul) -->
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Tindak Lanjut Prioritas</h2>
          <button class="btn btn-ghost btn-xs" id="dashAddTaskTrigger">+ Kelola</button>
        </div>
        <div class="alert-list">
          ${openTasks.length === 0
            ? `<div class="empty-state" style="padding:26px;">Semua daftar tindak lanjut sudah beres!</div>`
            : openTasks.slice(0, 5).map((t) => `
                <div class="task-item">
                  <input type="checkbox" class="row-check" style="margin-top:2px;" data-dash-task="${esc(t.id)}" aria-label="Selesaikan tugas" />
                  <div style="min-width:0;flex:1;">
                    <div class="task-title">${esc(t.title)}</div>
                    <div class="task-meta">
                      ${t.priority === 'high' ? '<span class="badge badge-danger badge-no-dot" style="padding:0 6px;font-size:10px;">Prioritas</span>' : ''}
                      ${t.unit_id ? `<span>${esc(getUnitShort(t.unit_id))}</span>` : ''}
                      ${t.linked_ref ? `<span class="mono">${esc(t.linked_ref)}</span>` : ''}
                      ${t.due_date ? `<span class="tabular-nums">${formatDateID(t.due_date)}</span>` : ''}
                    </div>
                  </div>
                </div>
              `).join('')
          }
        </div>
      </section>

      <!-- Column 3: Pending Stock Opname Deltas -->
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Selisih Stock Opname</h2>
          <button class="btn btn-ghost btn-xs" data-goto="stock-opname">Verifikasi</button>
        </div>
        <div class="alert-list">
          ${pendingOpname.length === 0
            ? `<div class="empty-state" style="padding:26px;">Seluruh item stock opname telah dikonfirmasi.</div>`
            : pendingOpname.slice(0, 5).map((o) => {
                const delta = (Number(o.physical_qty) || 0) - (Number(o.system_qty) || 0);
                const badgeCls = delta < 0 ? 'badge-danger' : (delta > 0 ? 'badge-info' : 'badge-neutral');
                return `
                  <div class="alert-row">
                    <div style="min-width:0;">
                      <div class="fw-600">${esc(o.item_name)}</div>
                      <div class="text-muted" style="font-size:12px;">${esc(o.location)} · Sistem ${o.system_qty} vs Fisik ${o.physical_qty} ${esc(o.unit_measure)}</div>
                    </div>
                    <span class="badge ${badgeCls} badge-no-dot tabular-nums">${delta > 0 ? `+${delta}` : delta} ${esc(o.unit_measure)}</span>
                  </div>
                `;
              }).join('')
          }
        </div>
      </section>
    </div>

    <!-- Recent Cross-Module Activity -->
    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Jejak Aktivitas Terbaru</h2>
        <button class="btn btn-ghost btn-xs" data-goto="activity">Log Lengkap</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Waktu</th>
              <th>Modul</th>
              <th>Aksi</th>
              <th>Ringkasan Aktivitas</th>
            </tr>
          </thead>
          <tbody>
            ${activity.map((a) => `
              <tr>
                <td class="tabular-nums text-muted" style="white-space:nowrap;">${esc(timeAgoID(a.timestamp))}</td>
                <td><span class="badge badge-neutral badge-no-dot">${esc(a.module)}</span></td>
                <td><span class="mono fw-600">${esc(a.action)}</span></td>
                <td>${esc(a.summary)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  container.querySelector('#dashUnitFilter')?.addEventListener('change', (e) => {
    filterUnit = e.target.value;
    renderDashboard(container, ctx);
  });
  container.querySelector('#dashPeriodFilter')?.addEventListener('change', (e) => {
    filterPeriod = e.target.value;
    renderDashboard(container, ctx);
  });
  container.querySelector('#dashPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelector('#dashCopyBriefingBtn')?.addEventListener('click', () => ctx.copyDailyBriefing());
  container.querySelector('#dashOpenWorkbenchBtn')?.addEventListener('click', () => ctx.openWorkbenchDrawer());
  container.querySelector('#dashAddTaskTrigger')?.addEventListener('click', () => ctx.openWorkbenchDrawer());

  container.querySelectorAll('[data-dash-task]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const target = allTasks.find((t) => t.id === chk.dataset.dashTask);
      if (target) {
        upsertRecord('tasks', { ...target, status: 'done' }, { logSummary: `Selesaikan tindak lanjut: ${target.title}` });
        ctx.showToast(`Tindak lanjut "${target.title}" selesai.`, 'success');
        renderDashboard(container, ctx);
      }
    });
  });

  container.querySelectorAll('[data-goto]').forEach((el) => {
    el.addEventListener('click', () => ctx.navigate(el.dataset.goto));
    if (el.tagName === 'ARTICLE') {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          ctx.navigate(el.dataset.goto);
        }
      });
    }
  });

  container.querySelector('#dashQuickImportBtn')?.addEventListener('click', () => {
    ctx.openModal({
      title: 'Pilih Modul Tujuan — Smart Excel/CSV Importer',
      bodyHtml: `
        <p class="text-secondary" style="margin-top:0;">Pilih modul data yang ingin Anda impor dari file Excel (.xlsx), CSV, TSV, atau tempel langsung dari Spreadsheet:</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
          <button class="btn btn-secondary" data-imp="documents">Penomoran Dokumen</button>
          <button class="btn btn-secondary" data-imp="fleet">Rental Fleet &amp; Driver</button>
          <button class="btn btn-secondary" data-imp="payment_plans">Payment Plan</button>
          <button class="btn btn-secondary" data-imp="stock_opname">Stock Opname</button>
          <button class="btn btn-secondary" data-imp="units">Master Unit Bisnis</button>
        </div>
      `,
      footerHtml: `<button class="btn btn-secondary" id="closeQuickImp">Tutup</button>`
    });
    document.getElementById('closeQuickImp')?.addEventListener('click', ctx.closeModal);
    document.querySelectorAll('[data-imp]').forEach((b) => {
      b.addEventListener('click', () => {
        ctx.openDataLoader(b.dataset.imp, () => ctx.rerender());
      });
    });
  });
}
