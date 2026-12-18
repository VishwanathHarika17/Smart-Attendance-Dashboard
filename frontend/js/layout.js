const Layout = (() => {
  async function requireAuth(expectedRole) {
    try {
      const result = await Api.get('/api/auth/me');
      const user = result.user;

      if (expectedRole && user.role !== expectedRole) {
        window.location.href = getDashboardUrl(user.role);
        return null;
      }

      populateHeader(user);
      initSidebar();
      initLogout();
      initPasswordModal();
      return user;
    } catch {
      window.location.href = '/index.html';
      return null;
    }
  }

  function getDashboardUrl(role) {
    if (role === 'admin') return '/pages/admin.html';
    if (role === 'faculty') return '/pages/faculty.html';
    return '/pages/student.html';
  }

  function populateHeader(user) {
    const nameEl = document.getElementById('headerUserName');
    const roleEl = document.getElementById('headerUserRole');
    const idEl = document.getElementById('sidebarUserInfo');

    if (nameEl) nameEl.textContent = user.fullName;
    if (roleEl) roleEl.textContent = user.role;
    if (idEl) {
      const reg = user.registrationNumber || '';
      const dept = user.department ? ` · ${user.department}` : '';
      idEl.textContent = `${reg}${dept}` || 'Portal';
    }
  }

  function initSidebar() {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    const toggleBtn = document.getElementById('menuToggleBtn');

    function closeDrawer() {
      if (sidebar) sidebar.classList.remove('open');
      if (backdrop) backdrop.classList.remove('open');
    }

    if (toggleBtn && sidebar && backdrop) {
      toggleBtn.addEventListener('click', () => {
        sidebar.classList.toggle('open');
        backdrop.classList.toggle('open');
      });
      backdrop.addEventListener('click', closeDrawer);
    }

    return { closeDrawer };
  }

  function initNavigation(onSectionChange) {
    const navButtons = document.querySelectorAll('.nav-item[data-section]');
    const sections = document.querySelectorAll('.dashboard-section');
    const pageTitle = document.getElementById('pageTitle');
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');

    function activate(sectionId) {
      navButtons.forEach((btn) => {
        const isMatch = btn.dataset.section === sectionId;
        btn.classList.toggle('active', isMatch);
        if (isMatch && pageTitle) {
          pageTitle.textContent = btn.dataset.title || btn.textContent.trim();
        }
      });

      sections.forEach((sec) => {
        sec.classList.toggle('hidden', sec.id !== `section-${sectionId}`);
      });

      if (sidebar) sidebar.classList.remove('open');
      if (backdrop) backdrop.classList.remove('open');

      if (typeof onSectionChange === 'function') {
        onSectionChange(sectionId);
      }
    }

    navButtons.forEach((btn) => {
      btn.addEventListener('click', () => activate(btn.dataset.section));
    });

    return { activate };
  }

  function initLogout() {
    const logoutBtn = document.getElementById('logoutBtn');
    if (!logoutBtn) return;

    logoutBtn.addEventListener('click', async () => {
      try {
        await Api.post('/api/auth/logout');
      } finally {
        window.location.href = '/index.html';
      }
    });
  }

  function initPasswordModal() {
    const openBtn = document.getElementById('openPasswordModalBtn');
    const modal = document.getElementById('passwordModal');
    const closeBtns = document.querySelectorAll('[data-close-password-modal]');
    const form = document.getElementById('changePasswordForm');

    if (!openBtn || !modal || !form) return;

    openBtn.addEventListener('click', () => {
      form.reset();
      Utils.clearAlert('passwordModalAlert');
      modal.classList.remove('hidden');
    });

    closeBtns.forEach((btn) => {
      btn.addEventListener('click', () => modal.classList.add('hidden'));
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      Utils.clearAlert('passwordModalAlert');
      const submitBtn = form.querySelector('button[type="submit"]');
      const currentPassword = form.currentPassword.value;
      const newPassword = form.newPassword.value;
      const confirmPassword = form.confirmPassword.value;

      if (newPassword !== confirmPassword) {
        Utils.showAlert('passwordModalAlert', 'New password and confirmation do not match.', 'error');
        return;
      }

      try {
        Utils.setButtonBusy(submitBtn, true, 'Updating...');
        await Api.put('/api/auth/change-password', { currentPassword, newPassword });
        Utils.showAlert('passwordModalAlert', 'Password updated successfully.', 'success');
        form.reset();
      } catch (err) {
        Utils.showAlert('passwordModalAlert', err.message, 'error');
      } finally {
        Utils.setButtonBusy(submitBtn, false);
      }
    });
  }

  return {
    requireAuth,
    getDashboardUrl,
    initNavigation,
  };
})();
