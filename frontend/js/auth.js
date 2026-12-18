document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('loginForm');
  const submitBtn = document.getElementById('loginSubmitBtn');
  const emailInput = document.getElementById('email');
  const passwordInput = document.getElementById('password');
  const togglePasswordBtn = document.getElementById('togglePasswordBtn');
  const eyeIconShow = document.getElementById('eyeIconShow');
  const eyeIconHide = document.getElementById('eyeIconHide');
  const roleInputs = document.querySelectorAll('input[name="loginRole"]');
  const demoStudentBox = document.getElementById('demoStudentBox');
  const demoFacultyBox = document.getElementById('demoFacultyBox');
  const demoAdminBox = document.getElementById('demoAdminBox');

  const ALLOWED_ROLES = ['student', 'faculty', 'admin'];
  const ROLE_LABELS = {
    student: 'Student Login',
    faculty: 'Faculty Login',
    admin: 'Admin Login',
  };

  let selectedRole = null;

  function setPasswordVisibility(visible) {
    if (!passwordInput) return;
    passwordInput.type = visible ? 'text' : 'password';
    if (togglePasswordBtn) {
      togglePasswordBtn.setAttribute('aria-pressed', String(visible));
      togglePasswordBtn.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    }
    if (eyeIconShow) eyeIconShow.classList.toggle('hidden', visible);
    if (eyeIconHide) eyeIconHide.classList.toggle('hidden', !visible);
  }

  function syncRoleUI(role) {
    selectedRole = ALLOWED_ROLES.includes(role) ? role : null;
    if (demoStudentBox) {
      demoStudentBox.classList.toggle('hidden', selectedRole !== 'student');
    }
    if (demoFacultyBox) {
      demoFacultyBox.classList.toggle('hidden', selectedRole !== 'faculty');
    }
    if (demoAdminBox) {
      demoAdminBox.classList.toggle('hidden', selectedRole !== 'admin');
    }
  }

  roleInputs.forEach((input) => {
    if (input.checked) {
      syncRoleUI(input.value);
    }
    input.addEventListener('change', () => {
      Utils.clearAlert('loginAlert');
      if (selectedRole !== input.value) {
        if (emailInput) emailInput.value = '';
        if (passwordInput) passwordInput.value = '';
        setPasswordVisibility(false);
      }
      syncRoleUI(input.value);
    });
  });

  if (togglePasswordBtn && passwordInput) {
    togglePasswordBtn.addEventListener('click', () => {
      setPasswordVisibility(passwordInput.type === 'password');
    });
  }

  // Redirect immediately if user already has a valid session
  try {
    const me = await Api.get('/api/auth/me');
    if (me && me.user) {
      window.location.href = Layout.getDashboardUrl(me.user.role);
      return;
    }
  } catch {
    // Not signed in; stay on login page
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    Utils.clearAlert('loginAlert');

    const checkedRoleInput = document.querySelector('input[name="loginRole"]:checked');
    const roleChoice = checkedRoleInput ? checkedRoleInput.value : selectedRole;

    if (!roleChoice || !ALLOWED_ROLES.includes(roleChoice)) {
      Utils.showAlert(
        'loginAlert',
        'Please select Student, Faculty, or Admin Login before signing in.',
        'error'
      );
      return;
    }

    const email = form.email.value.trim();
    const password = form.password.value;

    if (!email || !password) {
      Utils.showAlert('loginAlert', 'Please enter both email and password.', 'error');
      return;
    }

    try {
      Utils.setButtonBusy(submitBtn, true, 'Signing in...');
      const result = await Api.post('/api/auth/login', { email, password });

      if (!result.user || result.user.role !== roleChoice) {
        try {
          await Api.post('/api/auth/logout');
        } catch {
          // Best-effort cookie cleanup if role does not match
        }
        const selectedLabel = ROLE_LABELS[roleChoice] || roleChoice;
        Utils.showAlert(
          'loginAlert',
          `Access denied: this account does not match the selected ${selectedLabel}.`,
          'error'
        );
        return;
      }

      window.location.href = Layout.getDashboardUrl(result.user.role);
    } catch (err) {
      Utils.showAlert('loginAlert', err.message, 'error');
    } finally {
      Utils.setButtonBusy(submitBtn, false);
    }
  });
});
