/**
 * JG-GA Holding Command Center — Main Application Orchestrator
 * Handles: Hash Router, Unified Store Boot, Role/PIC Switcher, Backup-Age Badge,
 * Sidebar Live Badges & Sync Indicator, Global Command Palette (Ctrl+K),
 * Modal Dialogs, Toast Notifications, Print Letterhead, and PWA SW Updates.
 */

import { PIC_ROSTER, isSupabaseConfigured } from './config.js';
import {
  initStore,
  subscribe,
  getCollection,
  getActiveUser,
  setActiveUser,
  getSyncQueue,
  getLastBackupAt,
  getUnitShort
} from './storage.js';
import { esc, daysUntil, formatDateTimeID, formatRupiah } from './utils/format.js';
import { openSmartDataLoader } from './importers/data-loader.js';

import { renderDashboard } from './pages/dashboard.js';
import { renderDocuments } from './pages/documents.js';
import { renderFleet } from './pages/fleet.js';
import { renderPaymentPlan } from './pages/payment-plan.js';
import { renderStockOpname } from './pages/stock-opname.js';
import { renderActivity } from './pages/activity.js';
import { renderSettings } from './pages/settings.js';

const ROUTES = {
  dashboard: { title: 'Dashboard Holding', render: renderDashboard },
  documents: { title: 'Penomoran Dokumen', render: renderDocuments },
  fleet: { title: 'Rental Fleet & Driver', render: renderFleet },
  'payment-plan': { title: 'Payment Plan', render: renderPaymentPlan },
  'stock-opname': { title: 'Stock Opname', render: renderStockOpname },
  activity: { title: 'Log Aktivitas & Audit', render: renderActivity },
  settings: { title: 'Master Data & Sistem', render: renderSettings }
};

let currentRoute = 'dashboard';
let waitingServiceWorker = null;

/* ============================================================================
   Toast Notifications
   ============================================================================ */

export function showToast(message, type = 'info', duration = 3600) {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'opacity 180ms ease, transform 180ms ease';
    setTimeout(() => el.remove(), 200);
  }, duration);
}

/* ============================================================================
   Reusable Modal Dialog Manager
   ============================================================================ */

export function openModal({ title = '', bodyHtml = '', footerHtml = '', size = 'md' }) {
  const backdrop = document.getElementById('appModal');
  const dialog = document.getElementById('appModalDialog');
  const titleEl = document.getElementById('appModalTitle');
  const bodyEl = document.getElementById('appModalBody');
  const footerEl = document.getElementById('appModalFooter');

  dialog.className = 'modal-dialog';
  if (size === 'lg') dialog.classList.add('modal-lg');
  if (size === 'xl') dialog.classList.add('modal-xl');

  titleEl.textContent = title;
  bodyEl.innerHTML = bodyHtml;
  footerEl.innerHTML = footerHtml;
  footerEl.style.display = footerHtml ? 'flex' : 'none';

  backdrop.classList.add('open');
}

export function closeModal() {
  document.getElementById('appModal')?.classList.remove('open');
}

/* ============================================================================
   Global App Context Passed to Page Modules
   ============================================================================ */

const appCtx = {
  navigate,
  rerender: () => renderCurrentRoute(),
  updateChrome: () => updateChromeUI(),
  openModal,
  closeModal,
  showToast,
  openDataLoader: (moduleKey, onComplete) => {
    openSmartDataLoader(moduleKey, {
      onComplete: (res) => {
        updateChromeUI();
        if (typeof onComplete === 'function') onComplete(res);
      },
      openModal,
      closeModal,
      showToast
    });
  }
};

/* ============================================================================
   Router
   ============================================================================ */

function getRouteFromHash() {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').trim();
  return ROUTES[raw] ? raw : 'dashboard';
}

export function navigate(route) {
  if (!ROUTES[route]) route = 'dashboard';
  currentRoute = route;
  if (window.location.hash !== `#${route}`) {
    window.location.hash = `#${route}`;
  } else {
    renderCurrentRoute();
  }
  closeMobileSidebar();
}

function renderCurrentRoute() {
  const main = document.getElementById('appMain');
  const routeObj = ROUTES[currentRoute] || ROUTES.dashboard;

  // Update active nav item
  document.querySelectorAll('.nav-item[data-route]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === currentRoute);
  });

  document.title = `${routeObj.title} — JG-GA Holding Command Center`;
  routeObj.render(main, appCtx);
  updateChromeUI();
  updatePrintHeader();
}

/* ============================================================================
   Chrome UI: Sidebar Badges, Backup Age Badge, Sync Pill, Active Role Switcher
   ============================================================================ */

function updateChromeUI() {
  const docs = getCollection('documents');
  const fleet = getCollection('fleet');
  const plans = getCollection('payment_plans');
  const opname = getCollection('stock_opname');

  // Documents count
  const bDocs = document.getElementById('badge-documents');
  if (bDocs) bDocs.textContent = String(docs.length);

  // Fleet expiring <= 30 days alert badge
  const fleetAlertCount = fleet.filter((f) => {
    const d = daysUntil(f.contract_end);
    return f.status !== 'inactive' && d !== null && d <= 30;
  }).length;
  const bFleet = document.getElementById('badge-fleet');
  if (bFleet) {
    bFleet.textContent = fleetAlertCount > 0 ? `${fleetAlertCount} !` : String(fleet.length);
    bFleet.classList.toggle('alert', fleetAlertCount > 0);
  }

  // Payment plans unpaid or overdue badge
  const ppOverdueCount = plans.filter((p) => p.status !== 'paid' && daysUntil(p.due_date) !== null && daysUntil(p.due_date) < 0).length;
  const bPP = document.getElementById('badge-payment-plan');
  if (bPP) {
    bPP.textContent = ppOverdueCount > 0 ? `${ppOverdueCount} !` : String(plans.filter((p) => p.status !== 'paid').length);
    bPP.classList.toggle('alert', ppOverdueCount > 0);
  }

  // Stock opname pending count
  const pendingOpn = opname.filter((o) => o.status !== 'verified').length;
  const bOpn = document.getElementById('badge-stock-opname');
  if (bOpn) {
    bOpn.textContent = String(pendingOpn);
    bOpn.classList.toggle('alert', pendingOpn > 0);
  }

  // Sync pill
  const queue = getSyncQueue();
  const configured = isSupabaseConfigured();
  const dot = document.getElementById('syncDot');
  const label = document.getElementById('syncLabel');
  const qCount = document.getElementById('syncQueueCount');
  if (dot && label && qCount) {
    qCount.textContent = `${queue.length}`;
    if (!configured) {
      dot.className = 'sync-dot offline';
      label.textContent = 'Lokal (Offline-First)';
    } else if (!navigator.onLine) {
      dot.className = 'sync-dot pending';
      label.textContent = 'Offline · Antre Sync';
    } else if (queue.length > 0) {
      dot.className = 'sync-dot pending';
      label.textContent = 'Supabase · Siap Push';
    } else {
      dot.className = 'sync-dot';
      label.textContent = 'Supabase Tersinkron';
    }
  }

  // Network indicator
  const netLabel = document.getElementById('networkStatusLabel');
  if (netLabel) {
    netLabel.textContent = navigator.onLine ? 'Online' : 'Offline';
    netLabel.style.color = navigator.onLine ? '#34D399' : '#FBBF24';
  }

  // Backup-age reminder badge
  const lastBackup = getLastBackupAt();
  const bkBadge = document.getElementById('backupAgeBadge');
  const bkText = document.getElementById('backupAgeText');
  if (bkBadge && bkText) {
    if (!lastBackup) {
      bkBadge.className = 'backup-age-badge warn';
      bkText.textContent = 'Belum Backup';
    } else {
      const ageDays = Math.floor((Date.now() - new Date(lastBackup).getTime()) / 86400000);
      if (ageDays >= 7) {
        bkBadge.className = 'backup-age-badge warn';
        bkText.textContent = `Backup ${ageDays} hr lalu`;
      } else {
        bkBadge.className = 'backup-age-badge ok';
        bkText.textContent = ageDays === 0 ? 'Backup Hari Ini' : `Backup ${ageDays} hr lalu`;
      }
    }
  }
}

function initRoleSwitcher() {
  const sel = document.getElementById('activeUserSelect');
  const avatar = document.getElementById('activeUserAvatar');
  if (!sel || !avatar) return;

  const active = getActiveUser();
  sel.innerHTML = PIC_ROSTER.map(
    (u) => `<option value="${esc(u.id)}" ${u.id === active.id ? 'selected' : ''}>${esc(u.name)} (${esc(u.role)})</option>`
  ).join('');
  avatar.textContent = active.initials;

  sel.addEventListener('change', (e) => {
    const chosen = setActiveUser(e.target.value);
    avatar.textContent = chosen.initials;
    updatePrintHeader();
    showToast(`PIC aktif diganti ke ${chosen.name} (${chosen.role}).`, 'info');
    renderCurrentRoute();
  });
}

function updatePrintHeader() {
  const uEl = document.getElementById('printUser');
  const tEl = document.getElementById('printTimestamp');
  const user = getActiveUser();
  if (uEl) uEl.textContent = `${user.name} (${user.role})`;
  if (tEl) tEl.textContent = formatDateTimeID(new Date().toISOString());
}

/* ============================================================================
   Global Command Palette (Ctrl + K)
   ============================================================================ */

function openCommandPalette() {
  const backdrop = document.getElementById('cmdkBackdrop');
  const input = document.getElementById('cmdkInput');
  if (!backdrop || !input) return;
  backdrop.classList.add('open');
  input.value = '';
  renderCmdkResults('');
  setTimeout(() => input.focus(), 20);
}

function closeCommandPalette() {
  document.getElementById('cmdkBackdrop')?.classList.remove('open');
}

function renderCmdkResults(query) {
  const resEl = document.getElementById('cmdkResults');
  if (!resEl) return;
  const q = query.trim().toLowerCase();

  const groups = [];

  // 1. Navigation & Quick Actions
  const navItems = [
    { label: 'Buka Dashboard Holding', hint: 'Ringkasan 27 Unit', action: () => navigate('dashboard') },
    { label: 'Buka Penomoran Dokumen', hint: 'Auto-Numbering', action: () => navigate('documents') },
    { label: 'Buka Rental Fleet & Driver', hint: 'Armada Sewa', action: () => navigate('fleet') },
    { label: 'Buka Payment Plan', hint: 'Audit & Lifecycle', action: () => navigate('payment-plan') },
    { label: 'Buka Stock Opname', hint: 'Multi-Lokasi', action: () => navigate('stock-opname') },
    { label: 'Buka Log Aktivitas & Audit', hint: 'Audit Trail', action: () => navigate('activity') },
    { label: 'Buka Master Data & Supabase', hint: 'Pengaturan', action: () => navigate('settings') },
    { label: 'Smart Import Excel / CSV — Payment Plan', hint: 'Data Loader', action: () => appCtx.openDataLoader('payment_plans', () => renderCurrentRoute()) },
    { label: 'Smart Import Excel / CSV — Rental Fleet', hint: 'Data Loader', action: () => appCtx.openDataLoader('fleet', () => renderCurrentRoute()) },
    { label: 'Smart Import Excel / CSV — Dokumen', hint: 'Data Loader', action: () => appCtx.openDataLoader('documents', () => renderCurrentRoute()) }
  ].filter((i) => !q || i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q));

  if (navItems.length) groups.push({ title: 'Navigasi & Aksi Cepat', items: navItems.slice(0, q ? 6 : 7) });

  // 2. Live Search across Records when typing
  if (q.length >= 1) {
    const unitHits = getCollection('units')
      .filter((u) => `${u.code} ${u.name} ${u.category}`.toLowerCase().includes(q))
      .slice(0, 5)
      .map((u) => ({
        label: `${u.code} — ${u.name}`,
        hint: u.category,
        action: () => navigate('settings')
      }));
    if (unitHits.length) groups.push({ title: 'Unit Bisnis & Departemen', items: unitHits });

    const docHits = getCollection('documents')
      .filter((d) => `${d.doc_number} ${d.subject} ${d.recipient}`.toLowerCase().includes(q))
      .slice(0, 5)
      .map((d) => ({
        label: `${d.doc_number} · ${d.subject}`,
        hint: getUnitShort(d.unit_id),
        action: () => navigate('documents')
      }));
    if (docHits.length) groups.push({ title: 'Dokumen & Surat', items: docHits });

    const fleetHits = getCollection('fleet')
      .filter((f) => `${f.plate_number} ${f.vehicle_model} ${f.driver_name} ${f.vendor_name}`.toLowerCase().includes(q))
      .slice(0, 5)
      .map((f) => ({
        label: `${f.plate_number} — ${f.vehicle_model}`,
        hint: `Driver: ${f.driver_name || '—'}`,
        action: () => navigate('fleet')
      }));
    if (fleetHits.length) groups.push({ title: 'Rental Fleet & Driver', items: fleetHits });

    const ppHits = getCollection('payment_plans')
      .filter((p) => `${p.plan_code} ${p.vendor_name} ${p.description}`.toLowerCase().includes(q))
      .slice(0, 5)
      .map((p) => ({
        label: `${p.plan_code} · ${p.vendor_name}`,
        hint: `${formatRupiah(p.amount, { compact: true })} (${p.status})`,
        action: () => navigate('payment-plan')
      }));
    if (ppHits.length) groups.push({ title: 'Payment Plan', items: ppHits });

    const opnHits = getCollection('stock_opname')
      .filter((o) => `${o.location} ${o.item_code} ${o.item_name}`.toLowerCase().includes(q))
      .slice(0, 4)
      .map((o) => ({
        label: `${o.location}: ${o.item_name}`,
        hint: `Fisik ${o.physical_qty} / Sistem ${o.system_qty}`,
        action: () => navigate('stock-opname')
      }));
    if (opnHits.length) groups.push({ title: 'Stock Opname', items: opnHits });
  }

  if (groups.length === 0) {
    resEl.innerHTML = `<div class="empty-state" style="padding:24px;">Tidak ditemukan hasil untuk "<strong>${esc(query)}</strong>".</div>`;
    return;
  }

  const actions = [];
  resEl.innerHTML = groups.map((g) => `
    <div class="cmdk-group-title">${esc(g.title)}</div>
    ${g.items.map((item) => {
      const idx = actions.length;
      actions.push(item.action);
      return `
        <button type="button" class="cmdk-item" data-cmdk-idx="${idx}">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(item.label)}</span>
          <span class="text-muted" style="font-size:12px;flex-shrink:0;">${esc(item.hint)}</span>
        </button>
      `;
    }).join('')}
  `).join('');

  resEl.querySelectorAll('[data-cmdk-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeCommandPalette();
      const fn = actions[Number(btn.dataset.cmdkIdx)];
      if (typeof fn === 'function') fn();
    });
  });
}

/* ============================================================================
   Mobile Sidebar Drawer
   ============================================================================ */

function openMobileSidebar() {
  document.getElementById('sidebar')?.classList.add('open');
  document.getElementById('sidebarOverlay')?.classList.add('open');
}

function closeMobileSidebar() {
  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebarOverlay')?.classList.remove('open');
}

/* ============================================================================
   PWA Service Worker Registration & In-App Update Banner
   ============================================================================ */

function initServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      const showUpdateBanner = (worker) => {
        waitingServiceWorker = worker;
        document.getElementById('pwaUpdateBanner')?.classList.add('visible');
      };

      if (reg.waiting) showUpdateBanner(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner(nw);
          }
        });
      });

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });
    } catch (err) {
      console.warn('[PWA] Service Worker registration skipped:', err.message);
    }
  });

  document.getElementById('pwaReloadBtn')?.addEventListener('click', () => {
    if (waitingServiceWorker) {
      waitingServiceWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  });
  document.getElementById('pwaDismissBtn')?.addEventListener('click', () => {
    document.getElementById('pwaUpdateBanner')?.classList.remove('visible');
  });
}

/* ============================================================================
   Bootstrap Application
   ============================================================================ */

function boot() {
  initStore();
  initRoleSwitcher();
  initServiceWorker();

  // Sidebar navigation
  document.querySelectorAll('.nav-item[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });

  // Mobile sidebar toggles
  document.getElementById('menuToggleBtn')?.addEventListener('click', openMobileSidebar);
  document.getElementById('sidebarOverlay')?.addEventListener('click', closeMobileSidebar);

  // Backup age badge shortcut -> Settings
  document.getElementById('backupAgeBadge')?.addEventListener('click', () => navigate('settings'));

  // Modal close handlers
  document.getElementById('appModalClose')?.addEventListener('click', closeModal);
  document.getElementById('appModal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });

  // Command Palette triggers & shortcuts (Ctrl+K / Cmd+K / Escape)
  document.getElementById('cmdkTriggerBtn')?.addEventListener('click', openCommandPalette);
  document.getElementById('cmdkBackdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeCommandPalette();
  });
  document.getElementById('cmdkInput')?.addEventListener('input', (e) => renderCmdkResults(e.target.value));

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
    } else if (e.key === 'Escape') {
      closeCommandPalette();
      closeModal();
    }
  });

  // Network online/offline listeners
  window.addEventListener('online', () => {
    updateChromeUI();
    showToast('Koneksi internet kembali online.', 'success');
  });
  window.addEventListener('offline', () => {
    updateChromeUI();
    showToast('Mode Offline aktif — semua perubahan tetap aman tersimpan di perangkat.', 'warning');
  });

  // Hash routing
  window.addEventListener('hashchange', () => {
    currentRoute = getRouteFromHash();
    renderCurrentRoute();
  });

  // Store change listener -> keep badges fresh
  subscribe(() => updateChromeUI());

  // Initial render
  currentRoute = getRouteFromHash();
  renderCurrentRoute();
}

boot();
