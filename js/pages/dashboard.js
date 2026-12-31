/**
 * JG-GA Holding Command Center — Module 1: Dashboard Holding (v2.4 Industrial Executive Edition)
 * Personal Precision Command Center for Syahrul (GA Admin).
 *
 * Visual & Functional Architecture:
 * - Preserves 100% of JG-GA operational capabilities & zero-fictitious-data integrity
 * - Asymmetric Bento Grid layout with sharp 1px slate borders (#CBD5E1)
 * - 4px colored left-stripe status cards (Deep Teal #0F766E, Industrial Amber #D97706, Crimson #DC2626)
 * - Interactive 14-day SVG Telemetry Matrix & per-module Barcode Sparklines
 * - JetBrains Mono tabular numerals for all currency totals, plates, document codes, & stock deltas
 * - Direct visibility of Unit Cost Exposure, Payment Plan Donut, Urgent Alerts, Workbench Tasks, & Audit Log
 */

import { getCollection, upsertRecord, getUnitShort } from '../storage.js';
import { esc, formatRupiah, formatNumber, formatDateID, daysUntil, timeAgoID } from '../utils/format.js';

let filterUnit = 'all';
let filterPeriod = 'all';
let priorityTab = 'all'; // 'all' | 'alerts' | 'tasks'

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
 * Builds real 14-day operational distribution buckets from actual JG-GA records.
 */
function buildReal14DaySlots({ docs, plans, opname, activity }) {
  const days = [];
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const shortLabel = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
    days.push({ iso, label: shortLabel, count: 0, isToday: i === 0 });
  }
  const map = new Map(days.map((d) => [d.iso, d]));

  const bump = (dateVal) => {
    if (!dateVal) return;
    const key = String(dateVal).slice(0, 10);
    const slot = map.get(key);
    if (slot) slot.count += 1;
  };

  docs.forEach((d) => bump(d.doc_date || d.created_at));
  plans.forEach((p) => bump(p.created_at || p.due_date));
  opname.forEach((o) => bump(o.opname_date || o.created_at));
  activity.forEach((a) => bump(a.timestamp));

  return days;
}

/**
 * Mounts interactive SVG Precision Dot-Matrix Telemetry (Deep Teal + Industrial Amber beacon)
 */
function mountPrecisionTelemetrySVG(container, slots) {
  const svg = container.querySelector('#execDotMatrixSvg');
  const tooltip = container.querySelector('#execDotTooltip');
  const tDate = container.querySelector('#execTooltipDate');
  const tVal = container.querySelector('#execTooltipVal');
  if (!svg || !tooltip) return;

  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };

  svg.innerHTML = '';
  const width = 560;
  const height = 122;
  const padL = 10;
  const padR = 10;
  const padT = 8;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxRows = 9;
  const count = slots.length;
  const maxCount = Math.max(...slots.map((s) => s.count), 1);
  const colStep = plotW / count;
  const rowStep = plotH / maxRows;
  const dotR = 2.9;

  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('preserveAspectRatio', 'none');

  // Baseline hairline
  svg.appendChild(el('line', {
    x1: padL, y1: padT + plotH + 3, x2: width - padR, y2: padT + plotH + 3,
    stroke: 'var(--border-subtle)', 'stroke-width': 1
  }));

  const indicatorG = el('g', {});
  const dotsG = el('g', {});
  const axisG = el('g', {});
  const hitG = el('g', {});
  svg.append(indicatorG, dotsG, axisG, hitG);

  const coords = [];
  slots.forEach((slot, i) => {
    const cx = padL + colStep * (i + 0.5);
    const numDots = slot.count === 0 ? 1 : Math.max(1, Math.min(maxRows, Math.round((slot.count / maxCount) * maxRows)));
    const colG = el('g', {});
    let topY = padT + plotH;

    for (let r = 0; r < numDots; r++) {
      const cy = padT + plotH - (r + 0.5) * rowStep;
      if (r === numDots - 1) topY = cy;
      const isTopToday = slot.isToday && r === numDots - 1;
      const isEmptyDot = slot.count === 0;
      colG.appendChild(el('circle', {
        cx: cx.toFixed(2),
        cy: cy.toFixed(2),
        r: isTopToday ? (dotR + 1.3).toFixed(2) : dotR.toFixed(2),
        fill: isTopToday ? '#D97706' : (isEmptyDot ? 'var(--border-strong)' : '#0F766E'),
        stroke: isTopToday ? '#FEF3C7' : 'none',
        'stroke-width': isTopToday ? 1.3 : 0
      }));
    }

    dotsG.appendChild(colG);
    coords.push({ cx, topY, slot, colG });

    if (i === 0 || i === 4 || i === 9 || i === count - 1) {
      const txt = el('text', {
        x: cx.toFixed(2),
        y: height - 4,
        'text-anchor': i === 0 ? 'start' : (i === count - 1 ? 'end' : 'middle'),
        fill: 'var(--text-muted)',
        'font-size': 10,
        'font-family': 'JetBrains Mono, monospace'
      });
      txt.textContent = slot.isToday ? 'HARI INI' : slot.label.toUpperCase();
      axisG.appendChild(txt);
    }

    const hit = el('rect', {
      x: (padL + colStep * i).toFixed(2),
      y: 0,
      width: colStep.toFixed(2),
      height: height - padB + 3,
      fill: 'transparent',
      style: 'cursor: crosshair;'
    });
    hit.addEventListener('mouseenter', () => focusCol(i, true));
    hitG.appendChild(hit);
  });

  const activeLine = el('line', {
    x1: 0, y1: 0, x2: 0, y2: padT + plotH + 3,
    stroke: '#D97706', 'stroke-width': 1, 'stroke-dasharray': '2.5 2.5'
  });
  const activeHalo = el('circle', {
    cx: 0, cy: 0, r: dotR + 3.4,
    fill: 'rgba(217, 119, 6, 0.22)', stroke: '#D97706', 'stroke-width': 1.1
  });
  indicatorG.append(activeLine, activeHalo);

  function focusCol(idx, isHover) {
    const item = coords[idx];
    if (!item) return;
    activeLine.setAttribute('x1', item.cx.toFixed(2));
    activeLine.setAttribute('x2', item.cx.toFixed(2));
    activeHalo.setAttribute('cx', item.cx.toFixed(2));
    activeHalo.setAttribute('cy', item.topY.toFixed(2));
    coords.forEach((c, i) => {
      c.colG.style.opacity = isHover ? (i === idx ? '1' : '0.4') : '1';
    });
    const pct = Math.max(18, Math.min(76, (item.cx / width) * 100));
    tooltip.style.left = `${pct}%`;
    tDate.textContent = item.slot.isToday ? `${item.slot.label} · HARI INI` : item.slot.label;
    tVal.textContent = `${item.slot.count} entri`;
  }

  focusCol(count - 1, false);
  svg.onmouseleave = () => focusCol(count - 1, false);
}

function renderBarcodeSVG(counts, hasAlert) {
  const maxVal = Math.max(...counts, 1);
  const step = 108 / counts.length;
  const lines = counts.map((v, idx) => {
    const x = (idx * step + step * 0.5).toFixed(1);
    const h = v === 0 ? 3 : Math.max(5, Math.round((v / maxVal) * 18));
    const y1 = (19 - h).toFixed(1);
    let color = 'var(--border-subtle)';
    if (v > 0) {
      color = (hasAlert && idx >= counts.length - 2) ? '#D97706' : (idx >= counts.length - 3 ? '#0F766E' : '#64748B');
    }
    return `<line x1="${x}" y1="${y1}" x2="${x}" y2="19" stroke="${color}" stroke-width="2" stroke-linecap="round"><title>Hari #${idx + 1}: ${v} entri</title></line>`;
  }).join('');
  return `<svg class="exec-barcode-svg" viewBox="0 0 108 20" aria-hidden="true">${lines}</svg>`;
}

function getModule14DaySeries(items, dateGetter) {
  const now = new Date();
  const buckets = new Array(14).fill(0);
  const keys = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    keys.push(d.toISOString().slice(0, 10));
  }
  const idxMap = new Map(keys.map((k, i) => [k, i]));
  items.forEach((item) => {
    const raw = dateGetter(item);
    if (!raw) return;
    const idx = idxMap.get(String(raw).slice(0, 10));
    if (idx !== undefined) buckets[idx] += 1;
  });
  return buckets;
}

function renderPaymentDonutSVG(breakdown) {
  const total = breakdown.reduce((acc, item) => acc + item.amount, 0);
  const size = 156;
  const stroke = 20;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  if (total <= 0) {
    return `<div class="empty-state" style="padding:28px 16px;">Belum ada nominal Payment Plan pada filter ini.</div>`;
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
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:20px;">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--bg-surface-muted)" stroke-width="${stroke}" />
        ${segments}
        <text x="50%" y="45%" text-anchor="middle" fill="var(--text-muted)" font-size="10" font-weight="700">TOTAL PLAN</text>
        <text x="50%" y="59%" text-anchor="middle" fill="var(--text-primary)" font-size="12.5" font-weight="700" font-family="JetBrains Mono, monospace">${esc(formatRupiah(total, { compact: true }))}</text>
      </svg>
      <div style="flex:1;min-width:175px;display:flex;flex-direction:column;gap:8px;">
        ${breakdown.map((b) => {
          const pct = total > 0 ? ((b.amount / total) * 100).toFixed(1) : '0.0';
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;">
              <div style="display:flex;align-items:center;gap:7px;">
                <span style="width:9px;height:9px;border-radius:2px;background:${b.color};flex-shrink:0;"></span>
                <span class="fw-600">${esc(b.label)}</span>
                <span class="mono text-muted">(${b.count})</span>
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
    return `<div class="empty-state" style="padding:28px 16px;">Belum ada komitmen biaya lintas unit (Armada + Payment Plan).</div>`;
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
              <span class="fw-600" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:64%;" title="${esc(r.name)}"><span class="mono">${esc(r.code)}</span> — ${esc(r.name)}</span>
              <span class="tabular-nums fw-700">${formatRupiah(r.total)}</span>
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
  const allActivity = getCollection('activity_log');
  const activity = allActivity.slice(0, 6);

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

  // Industrial Executive Palette for Payment Plan Donut (Zero Purple)
  const ppBreakdown = [
    { key: 'draft', label: 'Draft', color: '#94A3B8' },
    { key: 'submitted', label: 'Submitted', color: '#D97706' },
    { key: 'verified', label: 'Verified', color: '#0D9488' },
    { key: 'paid', label: 'Paid', color: '#0F172A' }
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

  const totalOperationalRecords = docs.length + fleet.length + plans.length + allOpname.length;
  const totalAlertsCount = ppOverdue.length + fleetAlerts.length + pendingWithDelta.length;
  const slots14 = buildReal14DaySlots({ docs, plans, opname: allOpname, activity: allActivity });

  const todayFormatted = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  }).format(new Date());

  // Core GA Operational Modules Matrix
  const moduleRows = [
    {
      route: 'documents',
      title: 'Penomoran Dokumen & Surat',
      desc: 'Register nomor surat resmi, memo internal, & BAST lintas unit holding',
      countLabel: `${docs.length} DOK · ${docs.filter((d) => d.status === 'issued').length} TERBIT`,
      series: getModule14DaySeries(docs, (d) => d.doc_date || d.created_at),
      status: docs.filter((d) => d.status === 'draft').length > 0 ? `${docs.filter((d) => d.status === 'draft').length} Draft` : 'Nominal',
      badgeCls: docs.filter((d) => d.status === 'draft').length > 0 ? 'badge-amber' : 'badge-teal',
      hasAlert: false,
      icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`
    },
    {
      route: 'fleet',
      title: 'Rental Fleet & Driver',
      desc: 'Monitoring masa kontrak sewa kendaraan, jadwal servis, & driver',
      countLabel: `${activeFleet.length}/${fleet.length} AKTIF · ${formatRupiah(monthlyFleetBurn, { compact: true })}`,
      series: getModule14DaySeries(fleet, (f) => f.created_at || f.contract_start),
      status: fleetAlerts.length > 0 ? `${fleetAlerts.length} Kontrak H-30` : 'Terkendali',
      badgeCls: fleetAlerts.length > 0 ? 'badge-amber-solid' : 'badge-teal',
      hasAlert: fleetAlerts.length > 0,
      icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2"/><circle cx="6.5" cy="16.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/></svg>`
    },
    {
      route: 'payment-plan',
      title: 'Payment Plan Vendor',
      desc: 'Pengajuan, verifikasi finance, & pelunasan tagihan operasional GA',
      countLabel: `${plans.length} PLAN · ${formatRupiah(ppTotal, { compact: true })}`,
      series: getModule14DaySeries(plans, (p) => p.created_at || p.due_date),
      status: ppOverdue.length > 0 ? `${ppOverdue.length} Overdue` : (ppUnpaid.length > 0 ? `${ppUnpaid.length} Proses` : 'Terkendali'),
      badgeCls: ppOverdue.length > 0 ? 'badge-danger' : (ppUnpaid.length > 0 ? 'badge-amber' : 'badge-teal'),
      hasAlert: ppOverdue.length > 0,
      icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`
    },
    {
      route: 'stock-opname',
      title: 'Stock Opname Multi-Lokasi',
      desc: 'Rekonsiliasi stok sistem vs fisik gudang & berita acara opname',
      countLabel: `${allOpname.length} SKU · ${pendingOpname.length} PENDING`,
      series: getModule14DaySeries(allOpname, (o) => o.opname_date || o.created_at),
      status: pendingWithDelta.length > 0 ? `${pendingWithDelta.length} Selisih` : (pendingOpname.length > 0 ? `${pendingOpname.length} Pending` : 'Terverifikasi'),
      badgeCls: pendingWithDelta.length > 0 ? 'badge-amber-solid' : 'badge-teal',
      hasAlert: pendingWithDelta.length > 0,
      icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>`
    }
  ];

  // Build 4px Colored Left-Stripe Status Cards for Right Asymmetric Bento Column
  const stripeCards = [];

  if (priorityTab === 'all' || priorityTab === 'alerts') {
    ppOverdue.slice(0, 3).forEach((p) => {
      stripeCards.push(`
        <div class="stripe-card stripe-danger">
          <div class="stripe-card-top">
            <span>PAYMENT PLAN · OVERDUE</span>
            <span class="badge badge-danger badge-no-dot mono">-${Math.abs(p.daysLeft)}H</span>
          </div>
          <div class="stripe-card-title"><span class="mono">${esc(p.plan_code)}</span> · ${esc(p.vendor_name)}</div>
          <div class="stripe-card-meta">
            <span>${esc(getUnitShort(p.unit_id))} · JT ${formatDateID(p.due_date)}</span>
            <strong class="tabular-nums">${formatRupiah(p.amount)}</strong>
          </div>
        </div>
      `);
    });

    fleetAlerts.slice(0, 3).forEach((f) => {
      const isCrit = f.daysLeft <= 7;
      const label = f.daysLeft < 0 ? `LEWAT ${Math.abs(f.daysLeft)}H` : (f.daysLeft === 0 ? 'HARI INI' : `H-${f.daysLeft}`);
      stripeCards.push(`
        <div class="stripe-card ${isCrit ? 'stripe-danger' : 'stripe-amber'}">
          <div class="stripe-card-top">
            <span>KONTRAK ARMADA SEWA</span>
            <span class="badge ${isCrit ? 'badge-danger' : 'badge-amber'} badge-no-dot mono">${label}</span>
          </div>
          <div class="stripe-card-title"><span class="mono">${esc(f.plate_number)}</span> — ${esc(f.vehicle_model)}</div>
          <div class="stripe-card-meta">
            <span>${esc(getUnitShort(f.unit_id))} · ${esc(f.driver_name || 'Tanpa Driver')}</span>
            <span class="mono">${formatDateID(f.contract_end)}</span>
          </div>
        </div>
      `);
    });
  }

  if (priorityTab === 'all' || priorityTab === 'tasks') {
    openTasks.slice(0, 3).forEach((t) => {
      stripeCards.push(`
        <div class="stripe-card ${t.priority === 'high' ? 'stripe-amber' : 'stripe-teal'}">
          <div style="display:flex;align-items:flex-start;gap:9px;">
            <input type="checkbox" class="row-check" style="margin-top:2px;" data-dash-task="${esc(t.id)}" aria-label="Selesaikan tugas" />
            <div style="min-width:0;flex:1;">
              <div class="stripe-card-top" style="margin-bottom:2px;">
                <span>MEJA KERJA SYAHRUL</span>
                ${t.priority === 'high' ? '<span class="badge badge-amber badge-no-dot" style="padding:0 6px;font-size:10px;">PRIORITAS</span>' : '<span class="mono">AKTIF</span>'}
              </div>
              <div class="stripe-card-title">${esc(t.title)}</div>
              <div class="stripe-card-meta" style="margin-top:3px;">
                <span>${t.unit_id ? esc(getUnitShort(t.unit_id)) : 'Holding GA'} ${t.linked_ref ? `· <span class="mono">${esc(t.linked_ref)}</span>` : ''}</span>
                <span class="mono">${t.due_date ? formatDateID(t.due_date) : ''}</span>
              </div>
            </div>
          </div>
        </div>
      `);
    });

    pendingOpname.slice(0, 2).forEach((o) => {
      const delta = (Number(o.physical_qty) || 0) - (Number(o.system_qty) || 0);
      stripeCards.push(`
        <div class="stripe-card ${delta !== 0 ? 'stripe-amber' : 'stripe-slate'}">
          <div class="stripe-card-top">
            <span>STOCK OPNAME · ${esc(o.location)}</span>
            <span class="badge ${delta !== 0 ? 'badge-amber' : 'badge-neutral'} badge-no-dot mono">${delta > 0 ? `+${delta}` : delta} ${esc(o.unit_measure)}</span>
          </div>
          <div class="stripe-card-title">${esc(o.item_name)}</div>
          <div class="stripe-card-meta">
            <span class="mono">SYS ${o.system_qty} / FIS ${o.physical_qty}</span>
            <button type="button" class="btn btn-ghost btn-xs" data-goto="stock-opname">Verifikasi →</button>
          </div>
        </div>
      `);
    });
  }

  // When clean / zero alerts, display precision 4px left-stripe status cards confirming operational readiness
  const priorityStackHtml = stripeCards.length > 0
    ? `<div style="display:flex;flex-direction:column;gap:10px;">${stripeCards.slice(0, 5).join('')}</div>`
    : `
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div class="stripe-card stripe-teal">
          <div class="stripe-card-top">
            <span>PAYMENT PLAN &amp; TAGIHAN</span>
            <span class="badge badge-teal badge-no-dot mono">0 OVERDUE</span>
          </div>
          <div class="stripe-card-title">Tidak ada tagihan vendor melewati jatuh tempo</div>
          <div class="stripe-card-meta">
            <span>Status pembayaran terkendali</span>
            <button type="button" class="btn btn-ghost btn-xs" data-goto="payment-plan">Buka Modul →</button>
          </div>
        </div>

        <div class="stripe-card stripe-amber">
          <div class="stripe-card-top">
            <span>RENTAL FLEET &amp; KONTRAK</span>
            <span class="badge badge-amber badge-no-dot mono">0 H-30 ALERT</span>
          </div>
          <div class="stripe-card-title">Kontrak sewa armada dalam batas aman</div>
          <div class="stripe-card-meta">
            <span>Monitoring H-30 &amp; jadwal servis siap</span>
            <button type="button" class="btn btn-ghost btn-xs" data-goto="fleet">Cek Armada →</button>
          </div>
        </div>

        <div class="stripe-card stripe-slate">
          <div class="stripe-card-top">
            <span>MEJA KERJA &amp; STOCK OPNAME</span>
            <span class="mono">0 ANTREAN</span>
          </div>
          <div class="stripe-card-title">Seluruh tindak lanjut &amp; verifikasi stok bersih</div>
          <div class="stripe-card-meta">
            <span>Catat tugas harian cepat untuk Syahrul</span>
            <button type="button" class="btn btn-ghost btn-xs" id="dashEmptyOpenWbBtn">+ Tugas Baru</button>
          </div>
        </div>
      </div>
    `;

  container.innerHTML = `
    <!-- Industrial Executive Top Page Header -->
    <div class="page-header">
      <div class="page-title-group">
        <div class="exec-eyebrow"><span class="exec-eyebrow-dot"></span>PT JHONLIN GROUP · GENERAL AFFAIRS COMMAND</div>
        <h1>Dashboard Holding — Operasional GA</h1>
        <p class="page-subtitle">${esc(todayFormatted)} · <strong>${businessUnitCount} Unit Bisnis</strong> &amp; <strong>${privateDeptCount} Departemen Privat</strong></p>
      </div>

      <div class="page-actions no-print">
        <select id="dashUnitFilter" class="select select-sm" aria-label="Filter Unit Bisnis">
          <option value="all">Semua Unit (${units.length})</option>
          ${units.map((u) => `<option value="${esc(u.id)}" ${filterUnit === u.id ? 'selected' : ''}>${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
        </select>

        <div class="exec-segmented" role="tablist" aria-label="Filter Periode">
          <button type="button" class="exec-seg-btn ${filterPeriod === 'all' ? 'active' : ''}" data-period="all">Semua</button>
          <button type="button" class="exec-seg-btn ${filterPeriod === 'this_month' ? 'active' : ''}" data-period="this_month">Bulan Ini</button>
          <button type="button" class="exec-seg-btn ${filterPeriod === 'last_30' ? 'active' : ''}" data-period="last_30">±30 Hari</button>
        </div>

        <button class="btn btn-secondary btn-sm" id="dashPrintBtn">Cetak Ringkasan</button>
        <button class="btn btn-primary btn-sm" data-goto="documents">+ Buat Nomor Surat</button>
      </div>
    </div>

    <!-- 4px Left-Stripe Executive Briefing & Quick Dispatch Strip -->
    <section class="exec-command-strip ${totalAlertsCount > 0 ? 'has-alerts' : ''} no-print" aria-label="Fokus Operasional Syahrul">
      <div>
        <div style="font-size:13.5px;font-weight:700;color:var(--text-primary);display:flex;align-items:center;gap:8px;">
          <span>Fokus Operasional Hari Ini — Syahrul</span>
          <span class="badge ${totalAlertsCount > 0 ? 'badge-amber-solid' : 'badge-teal'} badge-no-dot mono">${totalAlertsCount > 0 ? `${totalAlertsCount} PERLU ATENSI` : 'SISTEM NOMINAL'}</span>
        </div>
        <div class="text-secondary" style="font-size:12px;margin-top:3px;">
          <strong class="mono">${ppOverdue.length}</strong> overdue payment plan ·
          <strong class="mono">${fleetCriticalCount}</strong> armada kritis (&le; H-7) ·
          <strong class="mono">${pendingOpname.length}</strong> opname pending ·
          <strong class="mono">${openTasks.length}</strong> tindak lanjut aktif
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
        <button class="btn btn-secondary btn-xs" data-goto="fleet">+ Armada</button>
        <button class="btn btn-secondary btn-xs" data-goto="payment-plan">+ Payment Plan</button>
        <button class="btn btn-secondary btn-xs" data-goto="stock-opname">+ Opname</button>
        <button class="btn btn-secondary btn-xs" id="dashQuickImportBtn">Impor Excel/CSV</button>
        <button type="button" class="btn btn-secondary btn-xs" id="dashOpenWorkbenchBtn">Meja Kerja (<span class="mono">${openTasks.length}</span>)</button>
        <button type="button" class="btn btn-amber btn-sm" id="dashCopyBriefingBtn">Salin Laporan WA</button>
      </div>
    </section>

    <!-- 4 Clickable Precision KPI Cards with 4px Colored Left-Stripe -->
    <section class="kpi-grid" aria-label="Indikator Utama GA">
      <article class="kpi-card stripe-teal clickable" data-goto="documents" role="button" tabindex="0">
        <div class="kpi-label"><span>DOKUMEN TERBIT</span><span class="badge badge-teal badge-no-dot mono">REGISTER</span></div>
        <div class="kpi-value">${formatNumber(docs.length)}</div>
        <div class="kpi-meta"><span class="mono">${docs.filter((d) => d.status === 'issued').length}</span> terbit · <span class="mono">${docs.filter((d) => d.status === 'draft').length}</span> draft</div>
      </article>

      <article class="kpi-card ${fleetAlerts.length > 0 ? 'stripe-amber' : 'stripe-teal'} clickable" data-goto="fleet" role="button" tabindex="0">
        <div class="kpi-label"><span>ARMADA SEWA AKTIF</span><span class="badge ${fleetAlerts.length > 0 ? 'badge-amber-solid' : 'badge-teal'} badge-no-dot mono">${fleetAlerts.length} ALERT</span></div>
        <div class="kpi-value">${activeFleet.length}<span style="font-size:15px;font-weight:500;color:var(--text-muted);">/${fleet.length}</span></div>
        <div class="kpi-meta"><span class="tabular-nums">${formatRupiah(monthlyFleetBurn, { compact: true })}/bln</span> · <span class="mono">${maintFleet.length}</span> servis</div>
      </article>

      <article class="kpi-card ${ppOverdue.length > 0 ? 'stripe-danger' : (ppUnpaid.length > 0 ? 'stripe-amber' : 'stripe-teal')} clickable" data-goto="payment-plan" role="button" tabindex="0">
        <div class="kpi-label"><span>TOTAL PAYMENT PLAN</span><span class="badge ${ppOverdue.length > 0 ? 'badge-danger' : 'badge-amber'} badge-no-dot mono">${ppOverdue.length} OVERDUE</span></div>
        <div class="kpi-value">${formatRupiah(ppTotal, { compact: true })}</div>
        <div class="kpi-meta"><span class="mono">${ppUnpaid.length}</span> belum lunas · <span class="mono">${plans.filter((p) => p.status === 'verified').length}</span> siap bayar</div>
      </article>

      <article class="kpi-card ${pendingWithDelta.length > 0 ? 'stripe-amber' : 'stripe-teal'} clickable" data-goto="stock-opname" role="button" tabindex="0">
        <div class="kpi-label"><span>OPNAME PENDING</span><span class="badge ${pendingWithDelta.length > 0 ? 'badge-amber-solid' : 'badge-neutral'} badge-no-dot mono">${pendingWithDelta.length > 0 ? `Δ ${pendingWithDelta.length} SKU` : '0 SELISIH'}</span></div>
        <div class="kpi-value">${pendingOpname.length}</div>
        <div class="kpi-meta"><span class="mono">${allOpname.filter((o) => o.status === 'verified').length}</span> verified · <span class="mono">${allOpname.length}</span> total SKU</div>
      </article>
    </section>

    <!-- TIER 1 ASYMMETRIC BENTO GRID (1.62fr Telemetry & Module Matrix / 1fr 4px-Stripe Priority Alerts) -->
    <div class="bento-asym-top">
      <!-- Left Hero Panel -->
      <section class="panel" style="display:flex;flex-direction:column;">
        <div class="panel-header">
          <h2 class="panel-title">Telemetri Operasional 14 Hari &amp; Matriks Modul GA</h2>
          <span class="badge badge-teal mono">${units.length} UNIT AKTIF</span>
        </div>

        <div class="exec-telemetry-top">
          <div class="exec-telemetry-kpi">
            <div>
              <div class="text-muted" style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">Total Record Aktif</div>
              <div class="exec-kpi-hero" style="margin-top:4px;">${formatNumber(totalOperationalRecords)}</div>
            </div>
            <div class="exec-mini-ledger">
              <div class="exec-mini-ledger-row"><span class="text-muted">Komitmen Plan</span><strong class="tabular-nums">${formatRupiah(ppTotal, { compact: true })}</strong></div>
              <div class="exec-mini-ledger-row"><span class="text-muted">Beban Armada</span><strong class="tabular-nums">${formatRupiah(monthlyFleetBurn, { compact: true })}</strong></div>
              <div class="exec-mini-ledger-row"><span class="text-muted">Log Tercatat</span><strong class="mono">${allActivity.length} aksi</strong></div>
            </div>
          </div>

          <div class="exec-telemetry-chart">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--text-muted);">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Distribusi aktivitas harian riil (Surat, Plan, Opname, Audit)</span>
              <span class="mono" style="font-size:10.5px;white-space:nowrap;flex-shrink:0;"><span style="color:#0F766E;">●</span> TERCATAT &nbsp;<span style="color:#D97706;">◉</span> HARI INI</span>
            </div>
            <div class="exec-dm-stage">
              <div class="exec-dm-tooltip" id="execDotTooltip">
                <span class="exec-dm-date" id="execTooltipDate">HARI INI</span>
                <span style="opacity:.4;">|</span>
                <span id="execTooltipVal">0 entri</span>
              </div>
              <svg id="execDotMatrixSvg" class="exec-dm-svg" role="img" aria-label="Telemetri aktivitas operasional 14 hari"></svg>
            </div>
          </div>
        </div>

        <div style="flex:1;">
          ${moduleRows.map((m) => `
            <div class="exec-mod-row" data-goto="${m.route}" role="button" tabindex="0">
              <div class="exec-mod-main">
                <div class="exec-mod-icon" aria-hidden="true">${m.icon}</div>
                <div style="min-width:0;">
                  <div class="exec-mod-title">${esc(m.title)}</div>
                  <div class="exec-mod-desc">${esc(m.desc)}</div>
                </div>
              </div>
              <div class="exec-mod-spark">
                ${renderBarcodeSVG(m.series, m.hasAlert)}
                <div class="exec-mod-count">${esc(m.countLabel)}</div>
              </div>
              <div style="display:flex;justify-content:flex-end;">
                <span class="badge ${m.badgeCls}">${esc(m.status)}</span>
              </div>
            </div>
          `).join('')}
        </div>
      </section>

      <!-- Right Priority Alert Stack (4px Colored Left-Stripe Status Cards) -->
      <section class="panel" style="display:flex;flex-direction:column;">
        <div class="panel-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <h2 class="panel-title">Peringatan &amp; Antrean Tindakan</h2>
            <span class="badge ${totalAlertsCount + openTasks.length > 0 ? 'badge-amber-solid' : 'badge-neutral'} badge-no-dot mono">${totalAlertsCount + openTasks.length}</span>
          </div>
          <button class="btn btn-ghost btn-xs" id="dashAddTaskTrigger">+ Meja Kerja</button>
        </div>

        <div style="padding:10px 14px 0;">
          <div class="exec-segmented" style="width:100%;display:grid;grid-template-columns:repeat(3,1fr);" role="tablist">
            <button type="button" class="exec-seg-btn ${priorityTab === 'all' ? 'active' : ''}" data-prio-tab="all">Semua</button>
            <button type="button" class="exec-seg-btn ${priorityTab === 'alerts' ? 'active' : ''}" data-prio-tab="alerts">Kritis (${ppOverdue.length + fleetAlerts.length})</button>
            <button type="button" class="exec-seg-btn ${priorityTab === 'tasks' ? 'active' : ''}" data-prio-tab="tasks">Tugas (${openTasks.length + pendingOpname.length})</button>
          </div>
        </div>

        <div class="panel-body" style="padding:12px 14px 14px;flex:1;">
          ${priorityStackHtml}
        </div>
      </section>
    </div>

    <!-- TIER 2 ASYMMETRIC BENTO GRID (1.38fr Unit Cost Commitment / 1fr Payment Plan Donut) -->
    <div class="bento-asym-mid">
      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Komitmen Biaya Lintas Unit Bisnis (Armada + Payment Plan)</h2>
          <span class="mono text-muted" style="font-size:11.5px;">TOP 6 UNIT</span>
        </div>
        <div class="panel-body">
          ${renderUnitExposureSVG(unitRows)}
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Distribusi Status Payment Plan</h2>
          <button class="btn btn-ghost btn-xs" data-goto="payment-plan">Buka Modul →</button>
        </div>
        <div class="panel-body">
          ${renderPaymentDonutSVG(ppBreakdown)}
        </div>
      </section>
    </div>

    <!-- TIER 3: RECENT AUDIT & CROSS-MODULE ACTIVITY LOG -->
    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">Jejak Aktivitas &amp; Audit Terbaru</h2>
        <button class="btn btn-ghost btn-xs" data-goto="activity">Log Audit Lengkap →</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Waktu</th>
              <th>Modul</th>
              <th>Kode Aksi</th>
              <th>Ringkasan Aktivitas Operasional</th>
            </tr>
          </thead>
          <tbody>
            ${activity.length === 0
              ? `<tr><td colspan="4" class="empty-state" style="padding:26px;">Belum ada aktivitas tercatat. Setiap pembuatan surat, armada, payment plan, atau opname akan terekam otomatis.</td></tr>`
              : activity.map((a) => `
                <tr>
                  <td class="mono text-muted" style="white-space:nowrap;">${esc(timeAgoID(a.timestamp))}</td>
                  <td><span class="badge badge-neutral badge-no-dot mono">${esc(a.module)}</span></td>
                  <td><span class="mono fw-700" style="color:var(--brand-accent);">${esc(a.action)}</span></td>
                  <td>${esc(a.summary)}</td>
                </tr>
              `).join('')
            }
          </tbody>
        </table>
      </div>
    </section>
  `;

  mountPrecisionTelemetrySVG(container, slots14);

  // Event bindings
  container.querySelector('#dashUnitFilter')?.addEventListener('change', (e) => {
    filterUnit = e.target.value;
    renderDashboard(container, ctx);
  });

  container.querySelectorAll('[data-period]').forEach((btn) => {
    btn.addEventListener('click', () => {
      filterPeriod = btn.dataset.period;
      renderDashboard(container, ctx);
    });
  });

  container.querySelectorAll('[data-prio-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      priorityTab = btn.dataset.prioTab;
      renderDashboard(container, ctx);
    });
  });

  container.querySelector('#dashPrintBtn')?.addEventListener('click', () => window.print());
  container.querySelector('#dashCopyBriefingBtn')?.addEventListener('click', (e) => ctx.copyDailyBriefing(e.currentTarget));
  container.querySelector('#dashOpenWorkbenchBtn')?.addEventListener('click', () => ctx.openWorkbenchDrawer());
  container.querySelector('#dashAddTaskTrigger')?.addEventListener('click', () => ctx.openWorkbenchDrawer());
  container.querySelector('#dashEmptyOpenWbBtn')?.addEventListener('click', () => ctx.openWorkbenchDrawer());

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
    if (el.tagName === 'ARTICLE' || el.classList.contains('exec-mod-row')) {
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
