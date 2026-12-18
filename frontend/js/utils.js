const Utils = (() => {
  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatDate(dateStr) {
    if (!dateStr) return '-';
    const parts = String(dateStr).split('T')[0].split('-');
    if (parts.length !== 3) return escapeHtml(dateStr);
    const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  function showAlert(containerId, message, type = 'error') {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.className = `alert alert-${type}`;
    el.textContent = message;
    el.classList.remove('hidden');
  }

  function clearAlert(containerId) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.className = 'alert hidden';
    el.textContent = '';
  }

  function statusBadge(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'present' || s === 'safe' || s === 'active' || s === 'approved') {
      return `<span class="badge badge-success">${escapeHtml(s)}</span>`;
    }
    if (s === 'late' || s === 'warning' || s === 'pending') {
      return `<span class="badge badge-warning">${escapeHtml(s)}</span>`;
    }
    if (s === 'absent' || s === 'shortage' || s === 'inactive' || s === 'rejected') {
      return `<span class="badge badge-danger">${escapeHtml(s)}</span>`;
    }
    return `<span class="badge badge-neutral">${escapeHtml(status || '-')}</span>`;
  }

  function setButtonBusy(btn, isBusy, busyText = 'Saving...') {
    if (!btn) return;
    if (isBusy) {
      btn.dataset.originalText = btn.textContent;
      btn.textContent = busyText;
      btn.disabled = true;
    } else {
      btn.textContent = btn.dataset.originalText || btn.textContent;
      btn.disabled = false;
    }
  }

  function buildQuery(params) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        qs.set(key, String(value).trim());
      }
    });
    const str = qs.toString();
    return str ? `?${str}` : '';
  }

  return {
    escapeHtml,
    todayIso,
    formatDate,
    showAlert,
    clearAlert,
    statusBadge,
    setButtonBusy,
    buildQuery,
  };
})();
