/**
 * JG-GA Holding Command Center — Module 1: Dashboard Holding
 * Cross-unit KPI summary (27 business units + 8 private departments),
 * due-date alerts (Fleet H-30/H-7, Payment Plan overdue), pending Stock Opname deltas,
 * interactive pure-SVG charts, quick actions, and recent audit trail.
 */

import { getCollection, getUnitShort, getUnitLabel } from '../storage.js';
import { esc, formatRupiah, formatNumber, formatDateID, daysUntil, timeAgoID } from '../utils/format.js';

let filterUnit = 'all';
let filterPeriod = 'all'; // 'all' | 'this_month' | 'q4_2026'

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

/**
 * Pure SVG Donut Chart for Payment Plan Status Distribution.
 */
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
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#F1F5F9" stroke-width="${stroke}" />
        ${segments}
        <text x="50%" y="47%" text-anchor="middle" fill="#64748B" font-size="10.5" font-weight="600">TOTAL PLAN</text>
        <text x="50%" y="59%" text-anchor="middle" fill="#0F172A" font-size="13.5" font-weight="700" style="font-variant-numeric:tabular-nums;">${esc(formatRupiah(total, { compact: true }))}</text>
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

/**
 * Pure SVG Horizontal Bar Chart for Top Business Units Exposure (Fleet + Payment Plan).
 */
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
  const activity = getCollection('activity_log').slice(0, 6);

  const docs = allDocs.filter((d) => (filterUnit === 'all' || d.unit_id === filterUnit) && matchesPeriod(d.doc_date));
  const fleet = allFleet.filter((f) => filterUnit === 'all' || f.unit_id === filterUnit);
  const plans = allPlans.filter((p) => (filterUnit === 'all' || p.unit_id === filterUnit) && matchesPeriod(p.due_date));

  const businessUnitCount = units.filter((u) => u.category !== 'Private Department' && u.is_active !== false).length;
  const privateDeptCount = units.filter((u) => u.category === 'Private Department' && u.is_active !== false).length;

  // Fleet KPIs & Expiry Alerts
  const activeFleet = fleet.filter((f) => f.status === 'active');
  const maintFleet = fleet.filter((f) => f.status === 'maintenance');
  const monthlyFleetBurn = fleet.filter((f) => f.status !== 'inactive').reduce((s, f) => s + (Number(f.monthly_cost) || 0), 0);

  const fleetAlerts = fleet
    .filter((f) => f.status !== 'inactive' && f.contract_end)
    .map((f) => ({ ...f, daysLeft: daysUntil(f.contract_end) }))
    .filter((f) => f.daysLeft !== null && f.daysLeft <= 30)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  // Payment Plan KPIs & Overdue Alerts
  const ppTotal = plans.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const ppUnpaid = plans.filter((p) => p.status !== 'paid');
  const ppOverdue = ppUnpaid
    .map((p) => ({ ...p, daysLeft: daysUntil(p.due_date) }))
    .filter((p) => p.daysLeft !== null && p.daysLeft < 0)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const ppBreakdown = [
    { key: 'draft', label: 'Draft', color: '#94A3B8' },
    { key: 'submitted', label: 'Submitted', color: '#D97706' },
    { key: 'verified', label: 'Verified', color: '#0369A1' },
    { key: 'paid', label: 'Paid', color: '#059669' }
  ].map((st) => {
    const items = plans.filter((p) => p.status === st.key);
    return {
      ...st,
      count: items.length,
      amount: items.reduce((s, p) => s + (Number(p.amount) || 0), 0)
    };
  });

  // Stock Opname Pending Deltas
  const pendingOpname = allOpname.filter((o) => o.status !== 'verified');
  const pendingWithDelta = pendingOpname.filter((o) => (Number(o.physical_qty) - Number(o.system_qty)) !== 0);

  // Unit Exposure Rollup (Fleet + Active Payment Plans)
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
        <p class="page-subtitle">Ringkasan operasional terpusat PT Jhonlin Group · <strong>${businessUnitCount} Unit Bisnis</strong> &amp; <strong>${privateDeptCount} Departemen Privat</strong></p>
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

    <!-- Quick Actions -->
    <div class="quick-actions no-print">
      <button class="btn btn-primary btn-sm" data-goto="documents">+ Buat Nomor Surat</button>
      <button class="btn btn-secondary btn-sm" data-goto="fleet">+ Armada &amp; Driver</button>
      <button class="btn btn-secondary btn-sm" data-goto="payment-plan">+ Ajukan Payment Plan</button>
      <button class="btn btn-secondary btn-sm" data-goto="stock-opname">+ Input Stock Opname</button>
      <button class="btn btn-accent btn-sm" id="dashQuickImportBtn">Impor Excel / CSV Cepat</button>
    </div>

    <!-- 4 Executive KPI Cards -->
    <section class="kpi-grid" aria-label="Ringkasan KPI">
      <article class="kpi-card">
        <div class="kpi-label"><span>Dokumen Terbit</span><span class="badge badge-info badge-no-dot">Register</span></div>
        <div class="kpi-value">${formatNumber(docs.length)}</div>
        <div class="kpi-meta">${docs.filter((d) => d.status === 'issued').length} terbit · ${docs.filter((d) => d.status === 'draft').length} draft</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-label"><span>Armada Sewa Aktif</span><span class="badge ${fleetAlerts.length > 0 ? 'badge-warning' : 'badge-success'} badge-no-dot">${fleetAlerts.length} Alert</span></div>
        <div class="kpi-value">${activeFleet.length} <span style="font-size:15px;font-weight:500;color:var(--text-muted);">/ ${fleet.length}</span></div>
        <div class="kpi-meta tabular-nums">${formatRupiah(monthlyFleetBurn, { compact: true })}/bln · ${maintFleet.length} servis</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-label"><span>Total Payment Plan</span><span class="badge ${ppOverdue.length > 0 ? 'badge-danger' : 'badge-success'} badge-no-dot">${ppOverdue.length} Overdue</span></div>
        <div class="kpi-value">${formatRupiah(ppTotal, { compact: true })}</div>
        <div class="kpi-meta">${ppUnpaid.length} belum lunas · ${plans.filter((p) => p.status === 'verified').length} siap bayar</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-label"><span>Stock Opname Pending</span><span class="badge ${pendingWithDelta.length > 0 ? 'badge-warning' : 'badge-success'} badge-no-dot">${pendingWithDelta.length} Selisih</span></div>
        <div class="kpi-value">${pendingOpname.length}</div>
        <div class="kpi-meta">${allOpname.filter((o) => o.status === 'verified').length} terverifikasi manual · ${allOpname.length} item</div>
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
          <button class="btn btn-ghost btn-xs" data-goto="payment-plan">Lihat Semua &rarr;</button>
        </div>
        <div class="panel-body">
          ${renderPaymentDonutSVG(ppBreakdown)}
        </div>
      </section>
    </div>

    <!-- Critical Alerts & Pending Opname Row -->
    <div class="grid-2">
      <!-- Due Date Alerts (Fleet H-30/H-7 + Payment Plan Overdue) -->
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Peringatan Jatuh Tempo (Fleet H-30/H-7 &amp; Payment Overdue)</h2>
          <span class="badge ${fleetAlerts.length + ppOverdue.length > 0 ? 'badge-danger' : 'badge-success'}">${fleetAlerts.length + ppOverdue.length} Item</span>
        </div>
        <div class="alert-list">
          ${fleetAlerts.length === 0 && ppOverdue.length === 0
            ? `<div class="empty-state" style="padding:28px;">Tidak ada kontrak armada atau tagihan Payment Plan yang kritis saat ini.</div>`
            : `
              ${ppOverdue.map((p) => `
                <div class="alert-row">
                  <div style="min-width:0;">
                    <div class="fw-600">${esc(p.plan_code)} · ${esc(p.vendor_name)}</div>
                    <div class="text-muted" style="font-size:12px;">${esc(getUnitShort(p.unit_id))} · Jatuh tempo ${formatDateID(p.due_date)} · <span class="tabular-nums fw-600">${formatRupiah(p.amount)}</span></div>
                  </div>
                  <span class="badge badge-danger">Overdue ${Math.abs(p.daysLeft)} hr</span>
                </div>
              `).join('')}
              ${fleetAlerts.map((f) => {
                const isCrit = f.daysLeft <= 7;
                const label = f.daysLeft < 0 ? `Expired ${Math.abs(f.daysLeft)} hr` : (f.daysLeft === 0 ? 'Hari Ini' : `H-${f.daysLeft}`);
                return `
                  <div class="alert-row">
                    <div style="min-width:0;">
                      <div class="fw-600"><span class="mono">${esc(f.plate_number)}</span> · ${esc(f.vehicle_model)}</div>
                      <div class="text-muted" style="font-size:12px;">${esc(getUnitShort(f.unit_id))} · Driver: ${esc(f.driver_name || '—')} · Akhir ${formatDateID(f.contract_end)}</div>
                    </div>
                    <span class="badge ${isCrit ? 'badge-danger' : 'badge-warning'}">${label}</span>
                  </div>
                `;
              }).join('')}
            `
          }
        </div>
      </section>

      <!-- Pending Stock Opname Deltas + Recent Activity -->
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Selisih Stock Opname Menunggu Konfirmasi Manual</h2>
          <button class="btn btn-ghost btn-xs" data-goto="stock-opname">Verifikasi &rarr;</button>
        </div>
        <div class="alert-list">
          ${pendingOpname.length === 0
            ? `<div class="empty-state" style="padding:28px;">Seluruh item stock opname telah dikonfirmasi manual.</div>`
            : pendingOpname.slice(0, 5).map((o) => {
                const delta = (Number(o.physical_qty) || 0) - (Number(o.system_qty) || 0);
                const badgeCls = delta < 0 ? 'badge-danger' : (delta > 0 ? 'badge-info' : 'badge-neutral');
                return `
                  <div class="alert-row">
                    <div style="min-width:0;">
                      <div class="fw-600">${esc(o.item_name)}</div>
                      <div class="text-muted" style="font-size:12px;">${esc(o.location)} · Sistem ${o.system_qty} vs Fisik ${o.physical_qty} ${esc(o.unit_measure)} · Oleh ${esc(o.counted_by || '—')}</div>
                    </div>
                    <span class="badge ${badgeCls} tabular-nums">${delta > 0 ? `+${delta}` : delta} ${esc(o.unit_measure)}</span>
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
        <h2 class="panel-title">Aktivitas &amp; Audit Trail Terbaru</h2>
        <button class="btn btn-ghost btn-xs" data-goto="activity">Buka Log Lengkap &rarr;</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Waktu</th>
              <th>PIC / Role</th>
              <th>Modul</th>
              <th>Aksi</th>
              <th>Ringkasan Aktivitas</th>
            </tr>
          </thead>
          <tbody>
            ${activity.map((a) => `
              <tr>
                <td class="tabular-nums text-muted" style="white-space:nowrap;">${esc(timeAgoID(a.timestamp))}</td>
                <td><strong>${esc(a.actor)}</strong> <span class="text-muted" style="font-size:11.5px;">(${esc(a.actor_role)})</span></td>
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

  // Wire filters & shortcuts
  container.querySelector('#dashUnitFilter')?.addEventListener('change', (e) => {
    filterUnit = e.target.value;
    renderDashboard(container, ctx);
  });
  container.querySelector('#dashPeriodFilter')?.addEventListener('change', (e) => {
    filterPeriod = e.target.value;
    renderDashboard(container, ctx);
  });
  container.querySelector('#dashPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.navigate(btn.dataset.goto));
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
