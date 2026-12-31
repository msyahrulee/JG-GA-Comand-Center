/**
 * JG-GA Holding Command Center — Main Application Orchestrator (v2.0)
 * Dedicated Single-Operator Edition for Syahrul (General Affair Admin).
 *
 * Handles:
 * - Hash Router & Alt+1..7 Keyboard Module Switching
 * - Collapsible Desktop Sidebar (`[` shortcut) & Light/Dark Theme Toggle
 * - Slide-Over "Meja Kerja Harian Syahrul" (To-Do Follow-ups, Scratchpad, 1-Click WA Briefing)
 * - Global Command Palette (`Ctrl+K`) with full `↑`/`↓`/`Enter` keyboard navigation
 * - Accessible Modal Manager (focus return & Escape handling) + Undo-enabled Toast stack
 * - PWA Service Worker update banner
 */

import { isSupabaseConfigured } from './config.js';
import {
  initStore,
  subscribe,
  getCollection,
  upsertRecord,
  deleteRecords,
  undoLastDelete,
  getActiveUser,
  getSyncQueue,
  getLastBackupAt,
  getUnitShort,
  getScratchpad,
  saveScratchpad,
  getThemePreference,
  setThemePreference,
  getSidebarCollapsed,
  setSidebarCollapsed,
  exportFullBackupJSON,
  getBackupFilename
} from './storage.js';
import {
  esc,
  daysUntil,
  todayISO,
  formatDateID,
  formatDateTimeID,
  formatRupiah,
  copyToClipboard,
  downloadFile
} from './utils/format.js';
import { buildDailyBriefingText, flashCopiedButton } from './utils/ui.js';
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

const ROUTE_KEYS = Object.keys(ROUTES);

let currentRoute = 'dashboard';
let waitingServiceWorker = null;
let lastModalTrigger = null;

// Command Palette keyboard selection state
let cmdkActions = [];
let cmdkSelectedIndex = 0;

/* ============================================================================
   Toast Notifications (Supports optional Action / Undo button)
   ============================================================================ */

const TOAST_ICONS = {
  success: '✓',
  warning: '!',
  danger: '×',
  info: 'i'
};

export function showToast(message, type = 'info', { duration = 4200, actionLabel = '', onAction = null } = {}) {
  const stack = document.getElementById('toastStack');
  if (!stack) return;

  // Keep UI clean by capping simultaneous toasts at 4
  while (stack.children.length >= 4) {
    stack.firstElementChild?.remove();
  }

  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.style.setProperty('--toast-duration', `${duration}ms`);

  const body = document.createElement('div');
  body.className = 'toast-body';

  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = TOAST_ICONS[type] || TOAST_ICONS.info;
  body.appendChild(icon);

  const msgSpan = document.createElement('span');
  msgSpan.textContent = message;
  body.appendChild(msgSpan);
  el.appendChild(body);

  if (actionLabel && typeof onAction === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action-btn';
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      onAction();
      el.remove();
    });
    el.appendChild(btn);
  }

  const progress = document.createElement('div');
  progress.className = 'toast-progress';
  progress.setAttribute('aria-hidden', 'true');
  el.appendChild(progress);

  stack.appendChild(el);
  setTimeout(() => {
    if (!el.isConnected) return;
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'opacity 160ms ease, transform 160ms ease';
    setTimeout(() => el.remove(), 180);
  }, duration);
}

/**
 * Helper to delete record(s) and offer instant 1-click Undo toast.
 */
export function deleteWithUndo(col, ids, label) {
  const arr = Array.isArray(ids) ? ids : [ids];
  const removed = deleteRecords(col, arr, { logSummary: `Hapus ${label}` });
  if (removed > 0) {
    showToast(`${label} dihapus.`, 'warning', {
      duration: 6000,
      actionLabel: 'Urungkan (Undo)',
      onAction: () => {
        const res = undoLastDelete();
        if (res) {
          showToast(`${res.count} data berhasil dipulihkan.`, 'success');
          renderCurrentRoute();
        }
      }
    });
    renderCurrentRoute();
  }
}

/* ============================================================================
   Accessible Modal Dialog Manager (Focus Return + Escape)
   ============================================================================ */

export function openModal({ title = '', bodyHtml = '', footerHtml = '', size = 'md' }) {
  const backdrop = document.getElementById('appModal');
  const dialog = document.getElementById('appModalDialog');
  const titleEl = document.getElementById('appModalTitle');
  const bodyEl = document.getElementById('appModalBody');
  const footerEl = document.getElementById('appModalFooter');

  if (!backdrop.classList.contains('open')) {
    lastModalTrigger = document.activeElement;
  }

  dialog.className = 'modal-dialog';
  if (size === 'lg') dialog.classList.add('modal-lg');
  if (size === 'xl') dialog.classList.add('modal-xl');

  titleEl.textContent = title;
  bodyEl.innerHTML = bodyHtml;
  footerEl.innerHTML = footerHtml;
  footerEl.style.display = footerHtml ? 'flex' : 'none';

  backdrop.classList.add('open');

  setTimeout(() => {
    const firstInput = dialog.querySelector('input:not([type="hidden"]):not([readonly]), select, textarea, .modal-footer .btn-primary, .modal-close');
    firstInput?.focus();
  }, 20);
}

export function closeModal() {
  const backdrop = document.getElementById('appModal');
  if (!backdrop || !backdrop.classList.contains('open')) return;
  backdrop.classList.remove('open');
  if (lastModalTrigger && typeof lastModalTrigger.focus === 'function') {
    lastModalTrigger.focus();
  }
  lastModalTrigger = null;
}

/* ============================================================================
   Theme & Collapsible Sidebar Controls
   ============================================================================ */

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const sun = document.getElementById('themeIconSun');
  const moon = document.getElementById('themeIconMoon');
  if (sun && moon) {
    sun.style.display = theme === 'dark' ? 'block' : 'none';
    moon.style.display = theme === 'dark' ? 'none' : 'block';
  }
}

export function toggleTheme() {
  const next = getThemePreference() === 'dark' ? 'light' : 'dark';
  setThemePreference(next);
  applyTheme(next);
  showToast(`Mode tampilan diubah ke ${next === 'dark' ? 'Gelap (Dark Mode)' : 'Terang (Light Mode)'}.`, 'info');
}

export function toggleSidebarCollapse() {
  const next = !document.body.classList.contains('sidebar-collapsed');
  document.body.classList.toggle('sidebar-collapsed', next);
  setSidebarCollapsed(next);
}

/* ============================================================================
   Slide-Over Drawer: "Meja Kerja Harian Syahrul"
   ============================================================================ */

export function openWorkbenchDrawer() {
  const backdrop = document.getElementById('workbenchBackdrop');
  if (!backdrop) return;
  backdrop.classList.add('open');
  renderWorkbenchBody();
  setTimeout(() => document.getElementById('wbTaskTitle')?.focus(), 20);
}

export function closeWorkbenchDrawer() {
  document.getElementById('workbenchBackdrop')?.classList.remove('open');
}

function renderWorkbenchBody() {
  const body = document.getElementById('workbenchBody');
  if (!body) return;

  const units = getCollection('units');
  const tasks = getCollection('tasks').sort((a, b) => {
    if (a.status !== b.status) return a.status === 'todo' ? -1 : 1;
    if (a.priority !== b.priority) return a.priority === 'high' ? -1 : 1;
    return String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'));
  });
  const scratch = getScratchpad();

  body.innerHTML = `
    <!-- 1-Click WA / Email Daily Briefing -->
    <div style="padding:12px 14px;background:var(--brand-accent-soft);border:1px solid var(--brand-accent-border);border-radius:var(--radius-md);display:flex;align-items:center;justify-content:space-between;gap:10px;">
      <div>
        <div class="fw-700" style="font-size:13px;">Ringkasan Operasional WA / Email</div>
        <div class="text-secondary" style="font-size:11.5px;">Salin laporan otomatis tagihan, armada &amp; opname hari ini.</div>
      </div>
      <button type="button" class="btn btn-accent btn-sm" id="wbCopyBriefingBtn">Salin Laporan</button>
    </div>

    <!-- Quick Add Task Form -->
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong style="font-size:13.5px;">Tindak Lanjut &amp; To-Do GA (${tasks.filter((t) => t.status !== 'done').length} Aktif)</strong>
        ${tasks.some((t) => t.status === 'done') ? `<button type="button" class="btn btn-ghost btn-xs" id="wbClearDoneBtn">Bersihkan Selesai</button>` : ''}
      </div>

      <form id="wbTaskForm" style="display:flex;flex-direction:column;gap:8px;padding:12px;background:var(--bg-surface-subtle);border:1px solid var(--border-subtle);border-radius:var(--radius-sm);margin-bottom:10px;">
        <input type="text" id="wbTaskTitle" class="input input-sm" placeholder="Catat tindak lanjut baru (mis. Cek BAST vendor)..." required />
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <select id="wbTaskPrio" class="select select-sm" style="width:115px;">
            <option value="high">Prioritas</option>
            <option value="normal" selected>Normal</option>
          </select>
          <input type="date" id="wbTaskDue" class="input input-sm" value="${todayISO()}" style="width:138px;" />
          <input type="text" id="wbTaskRef" class="input input-sm mono" placeholder="Ref (PP / Nopol)" style="flex:1;min-width:100px;" />
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <select id="wbTaskUnit" class="select select-sm" style="flex:1;min-width:0;">
            <option value="">— Unit Terkait (Opsional) —</option>
            ${units.map((u) => `<option value="${esc(u.id)}">${esc(u.code)} — ${esc(u.name)}</option>`).join('')}
          </select>
          <button type="submit" class="btn btn-primary btn-sm" style="flex-shrink:0;">+ Tambah</button>
        </div>
      </form>

      <div style="border:1px solid var(--border-subtle);border-radius:var(--radius-sm);max-height:250px;overflow-y:auto;">
        ${tasks.length === 0
          ? `<div class="empty-state" style="padding:20px;font-size:12.5px;">Belum ada daftar tindak lanjut.</div>`
          : tasks.map((t) => `
            <div class="task-item ${t.status === 'done' ? 'done' : ''}">
              <input type="checkbox" class="row-check" style="margin-top:2px;" data-wb-toggle="${esc(t.id)}" ${t.status === 'done' ? 'checked' : ''} aria-label="Tandai selesai" />
              <div style="flex:1;min-width:0;">
                <div class="task-title">${esc(t.title)}</div>
                <div class="task-meta">
                  ${t.priority === 'high' ? '<span class="badge badge-danger badge-no-dot" style="padding:0 6px;font-size:10px;">Prioritas</span>' : ''}
                  ${t.unit_id ? `<span>${esc(getUnitShort(t.unit_id))}</span>` : ''}
                  ${t.linked_ref ? `<span class="mono">${esc(t.linked_ref)}</span>` : ''}
                  ${t.due_date ? `<span class="tabular-nums">Target: ${formatDateID(t.due_date)}</span>` : ''}
                </div>
              </div>
              <button type="button" class="btn btn-ghost btn-xs text-danger" data-wb-del="${esc(t.id)}" aria-label="Hapus tugas">&times;</button>
            </div>
          `).join('')
        }
      </div>
    </div>

    <!-- Auto-Saved Quick Scratchpad -->
    <div style="display:flex;flex-direction:column;gap:6px;flex:1;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <label for="wbScratchpad" style="font-size:13.5px;font-weight:700;">Catatan Cepat (Scratchpad Lokal)</label>
        <span id="wbScratchStatus" class="text-muted" style="font-size:11px;">Tersimpan otomatis</span>
      </div>
      <textarea id="wbScratchpad" class="textarea mono" rows="6" style="flex:1;font-size:12.5px;" placeholder="Tulis nomor kontak vendor, hitungan sementara, draft pesan, atau catatan rapat di sini...">${esc(scratch)}</textarea>
    </div>
  `;

  body.querySelector('#wbCopyBriefingBtn')?.addEventListener('click', (e) => copyDailyBriefingAction(e.currentTarget));

  body.querySelector('#wbTaskForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = body.querySelector('#wbTaskTitle').value.trim();
    if (!title) return;
    upsertRecord('tasks', {
      title,
      priority: body.querySelector('#wbTaskPrio').value,
      due_date: body.querySelector('#wbTaskDue').value,
      linked_ref: body.querySelector('#wbTaskRef').value.trim(),
      unit_id: body.querySelector('#wbTaskUnit').value,
      status: 'todo'
    }, { logSummary: `Tambah tindak lanjut: ${title}` });
    renderWorkbenchBody();
    if (currentRoute === 'dashboard') renderCurrentRoute();
  });

  // Optimistic UI: update row state instantly before persistence completes, rollback on error
  body.querySelectorAll('[data-wb-toggle]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const target = tasks.find((t) => t.id === chk.dataset.wbToggle);
      if (!target) return;
      const rowEl = chk.closest('.task-item');
      const nextStatus = chk.checked ? 'done' : 'todo';

      rowEl?.classList.toggle('done', chk.checked);
      rowEl?.classList.add('is-optimistic');

      Promise.resolve().then(() => {
        try {
          upsertRecord('tasks', { ...target, status: nextStatus }, {
            logSummary: `${nextStatus === 'done' ? 'Selesaikan' : 'Buka kembali'} tugas: ${target.title}`
          });
          rowEl?.classList.remove('is-optimistic');
          renderWorkbenchBody();
          if (currentRoute === 'dashboard') renderCurrentRoute();
        } catch (err) {
          // Rollback UI immediately if storage fails
          chk.checked = !chk.checked;
          rowEl?.classList.toggle('done', chk.checked);
          rowEl?.classList.remove('is-optimistic');
          showToast(`Gagal memperbarui tugas: ${err.message}`, 'danger');
        }
      });
    });
  });

  body.querySelectorAll('[data-wb-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deleteRecords('tasks', [btn.dataset.wbDel], { logSummary: 'Hapus item tindak lanjut' });
      renderWorkbenchBody();
      if (currentRoute === 'dashboard') renderCurrentRoute();
    });
  });

  body.querySelector('#wbClearDoneBtn')?.addEventListener('click', () => {
    const doneIds = tasks.filter((t) => t.status === 'done').map((t) => t.id);
    if (doneIds.length) {
      deleteRecords('tasks', doneIds, { logSummary: `Bersihkan ${doneIds.length} tugas selesai` });
      renderWorkbenchBody();
      if (currentRoute === 'dashboard') renderCurrentRoute();
    }
  });

  const sp = body.querySelector('#wbScratchpad');
  const st = body.querySelector('#wbScratchStatus');
  sp?.addEventListener('input', () => {
    saveScratchpad(sp.value);
    if (st) st.textContent = 'Tersimpan ✓';
  });
}

export async function copyDailyBriefingAction(triggerBtn = null) {
  const text = buildDailyBriefingText({
    units: getCollection('units'),
    docs: getCollection('documents'),
    fleet: getCollection('fleet'),
    plans: getCollection('payment_plans'),
    opname: getCollection('stock_opname'),
    tasks: getCollection('tasks')
  });
  const ok = await copyToClipboard(text);
  if (ok && triggerBtn) flashCopiedButton(triggerBtn, 'Laporan Disalin!');
  showToast(
    ok ? 'Ringkasan Harian GA berhasil disalin! Siap ditempel ke WhatsApp / Email.' : 'Gagal menyalin laporan.',
    ok ? 'success' : 'danger'
  );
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
  deleteWithUndo,
  openWorkbenchDrawer,
  copyDailyBriefing: copyDailyBriefingAction,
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

  document.querySelectorAll('.nav-item[data-route], .rail-btn[data-route]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === currentRoute);
  });

  document.title = `${routeObj.title} — JG-GA Command Center (Syahrul)`;
  routeObj.render(main, appCtx);
  updateChromeUI();
  updatePrintHeader();
}

/* ============================================================================
   Chrome UI: Sidebar Badges, Workbench Counter, Backup Age, Sync Pill
   ============================================================================ */

function updateChromeUI() {
  const docs = getCollection('documents');
  const fleet = getCollection('fleet');
  const plans = getCollection('payment_plans');
  const opname = getCollection('stock_opname');
  const tasks = getCollection('tasks');

  const bDocs = document.getElementById('badge-documents');
  if (bDocs) bDocs.textContent = String(docs.length);

  const fleetAlertCount = fleet.filter((f) => {
    const d = daysUntil(f.contract_end);
    return f.status !== 'inactive' && d !== null && d <= 30;
  }).length;
  const bFleet = document.getElementById('badge-fleet');
  if (bFleet) {
    bFleet.textContent = fleetAlertCount > 0 ? `${fleetAlertCount}!` : String(fleet.length);
    bFleet.classList.toggle('alert', fleetAlertCount > 0);
  }

  const ppOverdueCount = plans.filter((p) => p.status !== 'paid' && daysUntil(p.due_date) !== null && daysUntil(p.due_date) < 0).length;
  const bPP = document.getElementById('badge-payment-plan');
  if (bPP) {
    bPP.textContent = ppOverdueCount > 0 ? `${ppOverdueCount}!` : String(plans.filter((p) => p.status !== 'paid').length);
    bPP.classList.toggle('alert', ppOverdueCount > 0);
  }

  const pendingOpn = opname.filter((o) => o.status !== 'verified').length;
  const bOpn = document.getElementById('badge-stock-opname');
  if (bOpn) {
    bOpn.textContent = String(pendingOpn);
    bOpn.classList.toggle('alert', pendingOpn > 0);
  }

  const openTaskCount = tasks.filter((t) => t.status !== 'done').length;
  const wbBadge = document.getElementById('workbenchTaskBadge');
  if (wbBadge) wbBadge.textContent = String(openTaskCount);

  const liveTaskEl = document.getElementById('liveTaskCount');
  if (liveTaskEl) {
    liveTaskEl.textContent = String(openTaskCount);
    liveTaskEl.classList.toggle('alert', openTaskCount > 0);
  }

  const criticalTotal = ppOverdueCount + fleetAlertCount;
  const liveCritEl = document.getElementById('liveCriticalCount');
  if (liveCritEl) {
    liveCritEl.textContent = String(criticalTotal);
    liveCritEl.classList.toggle('alert', criticalTotal > 0);
  }

  const railDot = document.getElementById('railTaskDot');
  if (railDot) railDot.hidden = (openTaskCount + criticalTotal) === 0;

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

  const netLabel = document.getElementById('networkStatusLabel');
  if (netLabel) {
    netLabel.textContent = navigator.onLine ? 'Online' : 'Offline';
    netLabel.style.color = navigator.onLine ? '#34D399' : '#FBBF24';
  }

  const lastBackup = getLastBackupAt();
  const bkBadge = document.getElementById('backupAgeBadge');
  const bkText = document.getElementById('backupAgeText');
  if (bkBadge && bkText) {
    if (!lastBackup) {
      bkBadge.className = 'backup-age-badge warn';
      bkText.textContent = 'Backup JSON';
    } else {
      const ageDays = Math.floor((Date.now() - new Date(lastBackup).getTime()) / 86400000);
      if (ageDays >= 7) {
        bkBadge.className = 'backup-age-badge warn';
        bkText.textContent = `Backup ${ageDays}h lalu`;
      } else {
        bkBadge.className = 'backup-age-badge ok';
        bkText.textContent = ageDays === 0 ? 'Backup Aman' : `Backup ${ageDays}h lalu`;
      }
    }
  }
}

function updatePrintHeader() {
  const uEl = document.getElementById('printUser');
  const tEl = document.getElementById('printTimestamp');
  const user = getActiveUser();
  if (uEl) uEl.textContent = `${user.name} (${user.title})`;
  if (tEl) tEl.textContent = formatDateTimeID(new Date().toISOString());
}

/* ============================================================================
   Global Command Palette (Ctrl + K) — Full Keyboard Arrow + Enter Navigation
   ============================================================================ */

function openCommandPalette() {
  const backdrop = document.getElementById('cmdkBackdrop');
  const input = document.getElementById('cmdkInput');
  if (!backdrop || !input) return;
  backdrop.classList.add('open');
  input.value = '';
  cmdkSelectedIndex = 0;
  renderCmdkResults('');
  setTimeout(() => input.focus(), 20);
}

function closeCommandPalette() {
  document.getElementById('cmdkBackdrop')?.classList.remove('open');
}

function updateCmdkActiveHighlight() {
  const resEl = document.getElementById('cmdkResults');
  if (!resEl) return;
  const items = resEl.querySelectorAll('.cmdk-item');
  items.forEach((el, idx) => {
    const active = idx === cmdkSelectedIndex;
    el.classList.toggle('active', active);
    if (active) el.scrollIntoView({ block: 'nearest' });
  });
}

function renderCmdkResults(query) {
  const resEl = document.getElementById('cmdkResults');
  if (!resEl) return;
  const q = query.trim().toLowerCase();

  const groups = [];

  const navItems = [
    { label: 'Buka Dashboard Holding', hint: 'Alt+1', action: () => navigate('dashboard') },
    { label: 'Buka Penomoran Dokumen & Surat', hint: 'Alt+2', action: () => navigate('documents') },
    { label: 'Buka Rental Fleet & Driver', hint: 'Alt+3', action: () => navigate('fleet') },
    { label: 'Buka Payment Plan', hint: 'Alt+4', action: () => navigate('payment-plan') },
    { label: 'Buka Stock Opname Multi-Lokasi', hint: 'Alt+5', action: () => navigate('stock-opname') },
    { label: 'Buka Meja Kerja Harian & Catatan Cepat', hint: 'To-Do Syahrul', action: () => openWorkbenchDrawer() },
    { label: 'Salin Ringkasan Laporan Harian WhatsApp / Email', hint: '1-Klik', action: () => copyDailyBriefingAction() },
    { label: 'Unduh Backup Lengkap .JSON Sekarang', hint: 'Backup', action: () => {
      const json = exportFullBackupJSON();
      downloadFile(getBackupFilename(), json, 'application/json;charset=utf-8');
      showToast('Backup JSON lengkap berhasil diunduh.', 'success');
      updateChromeUI();
    } },
    { label: 'Ganti Tema Terang / Gelap (Dark Mode)', hint: 'Tema', action: () => toggleTheme() },
    { label: 'Impor Excel / CSV — Payment Plan', hint: 'Data Loader', action: () => appCtx.openDataLoader('payment_plans', () => renderCurrentRoute()) },
    { label: 'Impor Excel / CSV — Rental Fleet', hint: 'Data Loader', action: () => appCtx.openDataLoader('fleet', () => renderCurrentRoute()) },
    { label: 'Impor Excel / CSV — Dokumen', hint: 'Data Loader', action: () => appCtx.openDataLoader('documents', () => renderCurrentRoute()) },
    { label: 'Buka Master Data & Konsol Supabase', hint: 'Alt+7', action: () => navigate('settings') }
  ].filter((i) => !q || i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q));

  if (navItems.length) groups.push({ title: 'Perintah & Navigasi Cepat', items: navItems.slice(0, q ? 7 : 8) });

  if (q.length >= 1) {
    const taskHits = getCollection('tasks')
      .filter((t) => `${t.title} ${t.linked_ref}`.toLowerCase().includes(q))
      .slice(0, 4)
      .map((t) => ({
        label: `[Tugas] ${t.title}`,
        hint: t.status === 'done' ? 'Selesai' : 'Aktif',
        action: () => openWorkbenchDrawer()
      }));
    if (taskHits.length) groups.push({ title: 'Meja Kerja Syahrul', items: taskHits });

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

    const unitHits = getCollection('units')
      .filter((u) => `${u.code} ${u.name} ${u.category}`.toLowerCase().includes(q))
      .slice(0, 4)
      .map((u) => ({
        label: `${u.code} — ${u.name}`,
        hint: u.category,
        action: () => navigate('settings')
      }));
    if (unitHits.length) groups.push({ title: 'Unit Bisnis & Departemen', items: unitHits });
  }

  cmdkActions = [];
  if (groups.length === 0) {
    resEl.innerHTML = `<div class="empty-state" style="padding:24px;">Tidak ditemukan hasil untuk "<strong>${esc(query)}</strong>".</div>`;
    return;
  }

  resEl.innerHTML = groups.map((g) => `
    <div class="cmdk-group-title">${esc(g.title)}</div>
    ${g.items.map((item) => {
      const idx = cmdkActions.length;
      cmdkActions.push(item.action);
      return `
        <button type="button" class="cmdk-item ${idx === 0 ? 'active' : ''}" data-cmdk-idx="${idx}">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(item.label)}</span>
          <span class="text-muted" style="font-size:12px;flex-shrink:0;">${esc(item.hint)}</span>
        </button>
      `;
    }).join('')}
  `).join('');

  cmdkSelectedIndex = 0;

  resEl.querySelectorAll('[data-cmdk-idx]').forEach((btn) => {
    btn.addEventListener('mouseenter', () => {
      cmdkSelectedIndex = Number(btn.dataset.cmdkIdx);
      updateCmdkActiveHighlight();
    });
    btn.addEventListener('click', () => {
      const fn = cmdkActions[Number(btn.dataset.cmdkIdx)];
      closeCommandPalette();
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
  applyTheme(getThemePreference());
  if (getSidebarCollapsed()) {
    document.body.classList.add('sidebar-collapsed');
  }
  initServiceWorker();

  // Sidebar & Floating Icon Rail navigation
  document.querySelectorAll('.nav-item[data-route], .rail-btn[data-route], .rail-brand[data-route], .rail-avatar[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });

  // Mobile & Desktop sidebar toggles
  document.getElementById('menuToggleBtn')?.addEventListener('click', openMobileSidebar);
  document.getElementById('sidebarOverlay')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('sidebarCollapseBtn')?.addEventListener('click', toggleSidebarCollapse);
  document.getElementById('railCollapseBtn')?.addEventListener('click', toggleSidebarCollapse);

  // Theme toggle
  document.getElementById('themeToggleBtn')?.addEventListener('click', toggleTheme);

  // Meja Kerja Syahrul Drawer
  document.getElementById('workbenchBtn')?.addEventListener('click', openWorkbenchDrawer);
  document.getElementById('railWorkbenchBtn')?.addEventListener('click', openWorkbenchDrawer);
  document.getElementById('navLiveTasks')?.addEventListener('click', () => {
    closeMobileSidebar();
    openWorkbenchDrawer();
  });
  document.getElementById('workbenchCloseBtn')?.addEventListener('click', closeWorkbenchDrawer);
  document.getElementById('workbenchBackdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeWorkbenchDrawer();
  });

  // 1-Click Quick JSON Backup from topbar pill
  document.getElementById('backupAgeBadge')?.addEventListener('click', () => {
    const json = exportFullBackupJSON();
    downloadFile(getBackupFilename(), json, 'application/json;charset=utf-8');
    showToast('Backup JSON lengkap berhasil diunduh ke laptop Anda.', 'success');
    updateChromeUI();
  });

  // Modal close handlers
  document.getElementById('appModalClose')?.addEventListener('click', closeModal);
  document.getElementById('appModal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });

  // Command Palette triggers & full keyboard navigation
  document.getElementById('cmdkTriggerBtn')?.addEventListener('click', openCommandPalette);
  document.getElementById('cmdkBackdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeCommandPalette();
  });
  const cmdkInput = document.getElementById('cmdkInput');
  cmdkInput?.addEventListener('input', (e) => renderCmdkResults(e.target.value));
  cmdkInput?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (cmdkActions.length > 0) {
        cmdkSelectedIndex = (cmdkSelectedIndex + 1) % cmdkActions.length;
        updateCmdkActiveHighlight();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdkActions.length > 0) {
        cmdkSelectedIndex = (cmdkSelectedIndex - 1 + cmdkActions.length) % cmdkActions.length;
        updateCmdkActiveHighlight();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const fn = cmdkActions[cmdkSelectedIndex];
      if (typeof fn === 'function') {
        closeCommandPalette();
        fn();
      }
    }
  });

  // Global keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
      return;
    }
    if (e.key === 'Escape') {
      closeCommandPalette();
      closeWorkbenchDrawer();
      closeModal();
      return;
    }
    // Ignore single-key / Alt shortcuts when typing inside inputs
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable;
    if (!isTyping && e.key === '[' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      toggleSidebarCollapse();
    } else if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= ROUTE_KEYS.length) {
        e.preventDefault();
        navigate(ROUTE_KEYS[num - 1]);
      }
    }
  });

  // Network online/offline listeners
  window.addEventListener('online', () => {
    updateChromeUI();
    showToast('Koneksi internet kembali online.', 'success');
  });
  window.addEventListener('offline', () => {
    updateChromeUI();
    showToast('Mode Offline aktif — semua perubahan tetap aman tersimpan di laptop.', 'warning');
  });

  window.addEventListener('hashchange', () => {
    currentRoute = getRouteFromHash();
    renderCurrentRoute();
  });

  subscribe(() => updateChromeUI());

  currentRoute = getRouteFromHash();
  renderCurrentRoute();
}

boot();
