document.addEventListener('DOMContentLoaded', async () => {
  const currentUser = await Layout.requireAuth('admin');
  if (!currentUser) return;

  const state = {
    departments: [],
    departmentDirectory: [],
    facultyUsers: [],
    users: [],
    courses: [],
    departmentsLoaded: false,
    coursesLoaded: false,
    facultyLoaded: false,
    usersLoaded: false,
    activeEnrollmentCourseId: null,
    activeFacultyCourseId: null,
  };

  const nav = Layout.initNavigation(async (sectionId) => {
    Utils.clearAlert('globalAlert');
    if (sectionId === 'overview') await loadOverview();
    if (sectionId === 'departments') await loadDepartments();
    if (sectionId === 'users') await loadUsers();
    if (sectionId === 'subjects') await loadCourses();
    if (sectionId === 'reports') await loadReports();
    if (sectionId === 'leaves') await loadAdminLeaves();
    if (sectionId === 'announcements') await loadAdminAnnouncements();
    if (sectionId === 'notifications') await loadAdminNotifications();
    if (sectionId === 'settings') await loadSettings();
  });

  const topbarNotifBtn = document.getElementById('topbarNotifBtn');
  if (topbarNotifBtn) {
    topbarNotifBtn.addEventListener('click', () => nav.activate('notifications'));
  }

  function formatTimestampDate(value) {
    if (!value) return '-';
    const datePart = String(value).split(/[T ]/)[0];
    return Utils.formatDate(datePart);
  }

  function updateNotificationBadges(unreadCount) {
    const count = Number(unreadCount || 0);
    ['sidebarNotifCount', 'topbarNotifCount'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = String(count);
      el.classList.toggle('hidden', count <= 0);
    });
  }

  // Initial load
  await Promise.all([loadOverview(), refreshReferenceData(), loadAdminNotifications()]);

  // -------------------- Reference Data --------------------
  function deriveUniqueDepartments(departmentDirectory, courses, users, facultyUsers) {
    const deptMap = new Map();
    const addDept = (value) => {
      if (typeof value !== 'string') return;
      const cleaned = value.trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (!deptMap.has(key)) {
        deptMap.set(key, cleaned);
      }
    };

    (departmentDirectory || []).forEach((d) => addDept(d.name));
    (courses || []).forEach((c) => addDept(c.department));
    (users || []).forEach((u) => addDept(u.department));
    (facultyUsers || []).forEach((f) => addDept(f.department));

    return Array.from(deptMap.values()).sort((a, b) => a.localeCompare(b));
  }

  async function refreshReferenceData() {
    const [deptsResult, coursesResult, facultyResult, usersResult] = await Promise.allSettled([
      Api.get('/api/admin/departments'),
      Api.get('/api/admin/courses'),
      Api.get('/api/admin/users?role=faculty&isActive=1'),
      Api.get('/api/admin/users'),
    ]);

    const errors = [];

    if (deptsResult.status === 'fulfilled') {
      state.departmentDirectory = deptsResult.value.departments || [];
      state.departmentsLoaded = true;
    } else {
      state.departmentsLoaded = false;
      errors.push(`Departments: ${deptsResult.reason?.message || 'Failed to load departments'}`);
    }

    if (coursesResult.status === 'fulfilled') {
      state.courses = coursesResult.value.courses || [];
      state.coursesLoaded = true;
    } else {
      state.coursesLoaded = false;
      errors.push(`Courses: ${coursesResult.reason?.message || 'Failed to load courses'}`);
    }

    if (facultyResult.status === 'fulfilled') {
      state.facultyUsers = facultyResult.value.users || [];
      state.facultyLoaded = true;
    } else {
      state.facultyLoaded = false;
      errors.push(`Faculty: ${facultyResult.reason?.message || 'Failed to load active faculty'}`);
    }

    if (usersResult.status === 'fulfilled') {
      state.users = usersResult.value.users || [];
      state.usersLoaded = true;
    } else {
      state.usersLoaded = false;
      errors.push(`Users: ${usersResult.reason?.message || 'Failed to load users'}`);
    }

    state.departments = deriveUniqueDepartments(
      state.departmentDirectory,
      state.courses,
      state.users,
      state.facultyUsers
    );

    populateDepartmentSelects();
    populateCourseSelect();
    renderDepartmentDirectory();
    renderSettingsReferenceSummary();

    if (errors.length > 0) {
      Utils.showAlert('globalAlert', errors.join(' | '), 'error');
    }
  }

  function setSelectOptionsPreservingValue(selectEl, defaultLabel, optionMarkup) {
    if (!selectEl) return;
    const prevValue = selectEl.value;
    selectEl.innerHTML = `<option value="">${defaultLabel}</option>${optionMarkup}`;
    if (prevValue && Array.from(selectEl.options).some((opt) => opt.value === prevValue)) {
      selectEl.value = prevValue;
    }
  }

  function populateDepartmentSelects() {
    const deptOptions = state.departments
      .map((dept) => `<option value="${Utils.escapeHtml(dept)}">${Utils.escapeHtml(dept)}</option>`)
      .join('');

    setSelectOptionsPreservingValue(document.getElementById('userDepartment'), 'None / N/A', deptOptions);
    setSelectOptionsPreservingValue(document.getElementById('filterUserDept'), 'All Departments', deptOptions);
    setSelectOptionsPreservingValue(document.getElementById('subjectDepartment'), 'Select Department', deptOptions);
    setSelectOptionsPreservingValue(document.getElementById('reportDept'), 'All Departments', deptOptions);
  }

  function populateCourseSelect() {
    const reportCourse = document.getElementById('reportSubject');
    if (!reportCourse) return;
    const options = state.courses
      .map((c) => `<option value="${c.id}">${Utils.escapeHtml(c.courseCode)} - ${Utils.escapeHtml(c.courseName)}</option>`)
      .join('');
    setSelectOptionsPreservingValue(reportCourse, 'All Courses', options);
  }

  // -------------------- Overview --------------------
  async function loadOverview() {
    try {
      const { overview } = await Api.get('/api/admin/overview');
      const grid = document.getElementById('adminStatsGrid');
      grid.innerHTML = `
        <div class="stat-card">
          <div class="stat-label">Active Students</div>
          <div class="stat-value">${overview.totalStudents}</div>
          <div class="stat-sub">${overview.totalDepartments} Departments</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Active Faculty</div>
          <div class="stat-value">${overview.totalFaculty}</div>
          <div class="stat-sub">${overview.totalCourses} Courses</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Overall Attendance</div>
          <div class="stat-value">${overview.overallAttendanceRate}%</div>
          <div class="stat-sub">Today: ${overview.todayAttendanceRate}% (${overview.todaySessionsCount} sessions)</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Below ${overview.minThreshold}% Threshold</div>
          <div class="stat-value">${overview.lowAttendanceStudentsCount}</div>
          <div class="stat-sub">Students needing attention</div>
        </div>
      `;

      Charts.renderBarChart('deptAttendanceChart', {
        labels: overview.departmentAttendance.map((d) => d.department),
        data: overview.departmentAttendance.map((d) => Number(d.attendanceRate)),
      });

      Charts.renderLineChart('dailyTrendChart', {
        labels: overview.dailyTrend.map((d) => Utils.formatDate(d.attendanceDate)),
        data: overview.dailyTrend.map((d) => Number(d.attendanceRate)),
      });

      const tbody = document.getElementById('recentSessionsBody');
      if (overview.recentSessions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No attendance sessions recorded yet.</td></tr>';
      } else {
        tbody.innerHTML = overview.recentSessions
          .map(
            (s) => `
            <tr>
              <td>${Utils.formatDate(s.attendanceDate)}</td>
              <td><strong>${Utils.escapeHtml(s.courseCode)}</strong> ${Utils.escapeHtml(s.courseName)}</td>
              <td>${Utils.escapeHtml(s.facultyName || 'Unassigned')}</td>
              <td><span class="badge badge-success">${s.presentCount || 0}</span></td>
              <td><span class="badge badge-warning">${s.lateCount || 0}</span></td>
              <td><span class="badge badge-danger">${s.absentCount || 0}</span></td>
            </tr>
          `
          )
          .join('');
      }
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // -------------------- Department Directory --------------------
  const addDepartmentCard = document.getElementById('addDepartmentCard');
  const addDepartmentForm = document.getElementById('addDepartmentForm');
  const toggleAddDeptBtn = document.getElementById('toggleAddDeptBtn');
  const cancelAddDeptBtn = document.getElementById('cancelAddDeptBtn');
  const newDeptNameInput = document.getElementById('newDeptName');
  const saveDeptBtn = document.getElementById('saveDeptBtn');
  const refreshDeptDirectoryBtn = document.getElementById('refreshDeptDirectoryBtn');

  function showAddDepartmentForm() {
    if (!addDepartmentCard) return;
    addDepartmentCard.classList.remove('hidden');
    if (newDeptNameInput) newDeptNameInput.focus();
  }

  function hideAddDepartmentForm() {
    if (addDepartmentForm) addDepartmentForm.reset();
    if (addDepartmentCard) addDepartmentCard.classList.add('hidden');
  }

  if (toggleAddDeptBtn) {
    toggleAddDeptBtn.addEventListener('click', () => {
      Utils.clearAlert('globalAlert');
      if (addDepartmentCard && addDepartmentCard.classList.contains('hidden')) {
        showAddDepartmentForm();
      } else {
        hideAddDepartmentForm();
      }
    });
  }

  if (cancelAddDeptBtn) {
    cancelAddDeptBtn.addEventListener('click', hideAddDepartmentForm);
  }

  if (addDepartmentForm) {
    addDepartmentForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      Utils.clearAlert('globalAlert');

      const name = newDeptNameInput ? newDeptNameInput.value.trim() : '';
      if (name.length < 2 || name.length > 100) {
        Utils.showAlert('globalAlert', 'Department name must be between 2 and 100 characters.', 'error');
        return;
      }

      const duplicate = state.departments.some(
        (existing) => existing.trim().toLowerCase() === name.toLowerCase()
      );
      if (duplicate) {
        Utils.showAlert('globalAlert', 'A department with this name already exists.', 'error');
        return;
      }

      if (saveDeptBtn) saveDeptBtn.disabled = true;
      try {
        const res = await Api.post('/api/admin/departments', { name });
        hideAddDepartmentForm();
        Utils.showAlert('globalAlert', res.message || 'Department added successfully.', 'success');
        await refreshReferenceData();
      } catch (err) {
        Utils.showAlert('globalAlert', err.message, 'error');
      } finally {
        if (saveDeptBtn) saveDeptBtn.disabled = false;
      }
    });
  }

  if (refreshDeptDirectoryBtn) {
    refreshDeptDirectoryBtn.addEventListener('click', async () => {
      Utils.clearAlert('globalAlert');
      await loadDepartments();
    });
  }

  function buildDepartmentDirectoryRows() {
    if (state.departmentsLoaded && state.departmentDirectory.length > 0) {
      return state.departmentDirectory.map((d) => ({
        name: d.name,
        studentCount: Number(d.studentCount || 0),
        facultyCount: Number(d.facultyCount || 0),
        courseCount: Number(d.courseCount || 0),
        hasStudentCounts: true,
        hasFacultyCounts: true,
        hasCourseCounts: true,
      }));
    }

    const directoryMap = new Map();

    const ensureEntry = (deptName) => {
      if (typeof deptName !== 'string') return null;
      const cleaned = deptName.trim();
      if (!cleaned) return null;
      const key = cleaned.toLowerCase();
      if (!directoryMap.has(key)) {
        directoryMap.set(key, {
          name: cleaned,
          studentCount: 0,
          facultyCount: 0,
          courseCount: 0,
          hasStudentCounts: state.usersLoaded,
          hasFacultyCounts: state.usersLoaded || state.facultyLoaded,
          hasCourseCounts: state.coursesLoaded,
        });
      }
      return directoryMap.get(key);
    };

    state.departments.forEach((dept) => ensureEntry(dept));

    state.courses.forEach((course) => {
      const entry = ensureEntry(course.department);
      if (entry) entry.courseCount += 1;
    });

    if (state.usersLoaded) {
      state.users.forEach((user) => {
        if (user.isActive === false) return;
        const entry = ensureEntry(user.department);
        if (!entry) return;
        if (user.role === 'student') entry.studentCount += 1;
        if (user.role === 'faculty') entry.facultyCount += 1;
      });
    } else if (state.facultyLoaded) {
      state.facultyUsers.forEach((faculty) => {
        const entry = ensureEntry(faculty.department);
        if (entry) entry.facultyCount += 1;
      });
    }

    return Array.from(directoryMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  function renderDepartmentDirectory() {
    const tbody = document.getElementById('departmentsBody');
    if (!tbody) return;

    const departments = buildDepartmentDirectoryRows();

    if (departments.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty-state">No departments found. Click Add Department to create one.</td></tr>';
      return;
    }

    tbody.innerHTML = departments
      .map(
        (d) => `
        <tr>
          <td><strong>${Utils.escapeHtml(d.name)}</strong></td>
          <td>${d.hasStudentCounts ? d.studentCount : '-'}</td>
          <td>${d.hasFacultyCounts ? d.facultyCount : '-'}</td>
          <td>${d.hasCourseCounts ? d.courseCount : '-'}</td>
        </tr>
      `
      )
      .join('');
  }

  async function loadDepartments() {
    await refreshReferenceData();
    renderDepartmentDirectory();
  }

  // -------------------- Users --------------------
  const userForm = document.getElementById('userForm');
  const cancelUserEditBtn = document.getElementById('cancelUserEditBtn');
  const userRoleSelect = document.getElementById('userRole');
  const userSemesterInput = document.getElementById('userSemester');
  const userDeptSelect = document.getElementById('userDepartment');

  function syncRoleFields() {
    const role = userRoleSelect.value;
    const isStudent = role === 'student';
    userSemesterInput.disabled = !isStudent;
    if (!isStudent) userSemesterInput.value = '';
    if (userDeptSelect) {
      userDeptSelect.required = role === 'student' || role === 'faculty';
    }
  }

  userRoleSelect.addEventListener('change', syncRoleFields);
  syncRoleFields();

  function resetUserForm() {
    userForm.reset();
    document.getElementById('userId').value = '';
    document.getElementById('userFormTitle').textContent = 'Add User';
    document.getElementById('passwordHint').textContent = '(min 8 chars)';
    cancelUserEditBtn.classList.add('hidden');
    syncRoleFields();
  }

  cancelUserEditBtn.addEventListener('click', resetUserForm);

  userForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    Utils.clearAlert('globalAlert');
    const id = document.getElementById('userId').value;
    const role = userRoleSelect.value;
    const isStudent = role === 'student';
    const rawSemester = userSemesterInput.value.trim();

    const payload = {
      fullName: document.getElementById('userFullName').value.trim(),
      email: document.getElementById('userEmail').value.trim(),
      role,
      registrationNumber: document.getElementById('userIdentifier').value.trim().toUpperCase(),
      department: userDeptSelect.value || null,
      semester: isStudent && rawSemester !== '' ? Number(rawSemester) : null,
      password: document.getElementById('userPassword').value,
      isActive: document.getElementById('userActive').value === '1',
    };

    try {
      if (id) {
        await Api.put(`/api/admin/users/${id}`, payload);
        Utils.showAlert('globalAlert', 'User updated successfully.', 'success');
      } else {
        await Api.post('/api/admin/users', payload);
        Utils.showAlert('globalAlert', 'User created successfully.', 'success');
      }
      resetUserForm();
      await Promise.all([loadUsers(), refreshReferenceData()]);
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  });

  document.getElementById('applyUserFilterBtn').addEventListener('click', loadUsers);

  async function loadUsers() {
    try {
      const query = Utils.buildQuery({
        role: document.getElementById('filterUserRole').value,
        department: document.getElementById('filterUserDept').value,
        search: document.getElementById('filterUserSearch').value,
      });

      const { users } = await Api.get(`/api/admin/users${query}`);
      const tbody = document.getElementById('usersBody');

      if (users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No users match the selected filters.</td></tr>';
        return;
      }

      tbody.innerHTML = users
        .map((u) => {
          const semDisplay =
            u.role === 'student' && u.semester !== null && u.semester !== undefined
              ? Utils.escapeHtml(String(u.semester))
              : 'N/A';

          return `
        <tr>
          <td><strong>${Utils.escapeHtml(u.registrationNumber || 'N/A')}</strong></td>
          <td>${Utils.escapeHtml(u.fullName)}</td>
          <td>${Utils.escapeHtml(u.email)}</td>
          <td><span class="badge badge-neutral">${Utils.escapeHtml(u.role)}</span></td>
          <td>${Utils.escapeHtml(u.department || 'N/A')}</td>
          <td>${semDisplay}</td>
          <td>${Utils.statusBadge(u.isActive ? 'active' : 'inactive')}</td>
          <td>
            <div class="actions-row">
              <button class="btn btn-secondary btn-sm" data-edit-user="${u.id}">Edit</button>
              ${
                u.isActive && u.id !== currentUser.id
                  ? `<button class="btn btn-secondary btn-sm" data-deactivate-user="${u.id}">Deactivate</button>`
                  : ''
              }
              <button class="btn btn-danger btn-sm" data-del-user="${u.id}">Delete</button>
            </div>
          </td>
        </tr>
      `;
        })
        .join('');

      tbody.querySelectorAll('[data-edit-user]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const user = users.find((u) => String(u.id) === btn.dataset.editUser);
          if (!user) return;
          document.getElementById('userId').value = user.id;
          document.getElementById('userFullName').value = user.fullName;
          document.getElementById('userEmail').value = user.email;
          userRoleSelect.value = user.role;
          document.getElementById('userIdentifier').value = user.registrationNumber || '';
          userDeptSelect.value = user.department || '';
          userSemesterInput.value =
            user.role === 'student' && user.semester !== null && user.semester !== undefined
              ? String(user.semester)
              : '';
          document.getElementById('userPassword').value = '';
          document.getElementById('userActive').value = user.isActive ? '1' : '0';
          document.getElementById('userFormTitle').textContent = 'Edit User';
          document.getElementById('passwordHint').textContent = '(leave blank to keep current)';
          cancelUserEditBtn.classList.remove('hidden');
          syncRoleFields();
        });
      });

      tbody.querySelectorAll('[data-deactivate-user]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Deactivate this user account? Historical records remain preserved.')) return;
          try {
            const res = await Api.patch(`/api/admin/users/${btn.dataset.deactivateUser}/deactivate`);
            Utils.showAlert('globalAlert', res.message || 'User deactivated.', 'success');
            await Promise.all([loadUsers(), refreshReferenceData()]);
          } catch (err) {
            Utils.showAlert('globalAlert', err.message, 'error');
          }
        });
      });

      tbody.querySelectorAll('[data-del-user]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Remove or deactivate this user? Users with academic history are deactivated safely.')) return;
          try {
            const res = await Api.del(`/api/admin/users/${btn.dataset.delUser}`);
            Utils.showAlert('globalAlert', res.message || 'User removed.', 'success');
            await Promise.all([loadUsers(), refreshReferenceData()]);
          } catch (err) {
            Utils.showAlert('globalAlert', err.message, 'error');
          }
        });
      });
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // -------------------- Courses, Faculty Assignments & Enrollments --------------------
  const courseForm = document.getElementById('subjectForm');
  const cancelCourseEditBtn = document.getElementById('cancelSubjectEditBtn');

  function resetCourseForm() {
    courseForm.reset();
    document.getElementById('subjectId').value = '';
    document.getElementById('subjectFormTitle').textContent = 'Add Course';
    cancelCourseEditBtn.classList.add('hidden');
  }

  cancelCourseEditBtn.addEventListener('click', resetCourseForm);

  courseForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    Utils.clearAlert('globalAlert');
    const id = document.getElementById('subjectId').value;
    const payload = {
      courseCode: document.getElementById('subjectCode').value.trim().toUpperCase(),
      courseName: document.getElementById('subjectName').value.trim(),
      department: document.getElementById('subjectDepartment').value.trim(),
      semester: Number(document.getElementById('subjectSemester').value),
      academicYear: document.getElementById('subjectAcademicYear').value.trim(),
    };

    try {
      if (id) {
        await Api.put(`/api/admin/courses/${id}`, payload);
        Utils.showAlert('globalAlert', 'Course updated successfully.', 'success');
      } else {
        await Api.post('/api/admin/courses', payload);
        Utils.showAlert('globalAlert', 'Course created successfully.', 'success');
      }
      resetCourseForm();
      await Promise.all([loadCourses(), refreshReferenceData()]);
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  });

  async function loadCourses() {
    try {
      const { courses } = await Api.get('/api/admin/courses');
      const tbody = document.getElementById('subjectsBody');

      if (!courses || courses.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="empty-state">No courses found.</td></tr>';
        return;
      }

      tbody.innerHTML = courses
        .map(
          (c) => `
          <tr>
            <td><strong>${Utils.escapeHtml(c.courseCode)}</strong></td>
            <td>${Utils.escapeHtml(c.courseName)}</td>
            <td>${Utils.escapeHtml(c.department)}</td>
            <td>Sem ${c.semester}</td>
            <td>${Utils.escapeHtml(c.academicYear)}</td>
            <td>${Utils.escapeHtml(c.facultyNames || 'Unassigned')}</td>
            <td>${Number(c.enrolledCount || 0)}</td>
            <td>${Number(c.sessionCount || 0)}</td>
            <td>
              <div class="actions-row">
                <button class="btn btn-secondary btn-sm" data-faculty-course="${c.id}">Faculty</button>
                <button class="btn btn-primary btn-sm" data-enroll-course="${c.id}">Enrollments</button>
                <button class="btn btn-secondary btn-sm" data-edit-course="${c.id}">Edit</button>
                <button class="btn btn-danger btn-sm" data-del-course="${c.id}">Delete</button>
              </div>
            </td>
          </tr>
        `
        )
        .join('');

      tbody.querySelectorAll('[data-edit-course]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const course = courses.find((c) => String(c.id) === btn.dataset.editCourse);
          if (!course) return;
          document.getElementById('subjectId').value = course.id;
          document.getElementById('subjectCode').value = course.courseCode;
          document.getElementById('subjectName').value = course.courseName;
          document.getElementById('subjectDepartment').value = course.department || '';
          document.getElementById('subjectSemester').value = course.semester;
          document.getElementById('subjectAcademicYear').value = course.academicYear || '';
          document.getElementById('subjectFormTitle').textContent = 'Edit Course';
          cancelCourseEditBtn.classList.remove('hidden');
        });
      });

      tbody.querySelectorAll('[data-del-course]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Delete this course? Courses with enrollments, faculty assignments, or attendance cannot be deleted.')) return;
          try {
            const res = await Api.del(`/api/admin/courses/${btn.dataset.delCourse}`);
            Utils.showAlert('globalAlert', res.message || 'Course deleted.', 'success');
            await Promise.all([loadCourses(), refreshReferenceData()]);
          } catch (err) {
            Utils.showAlert('globalAlert', err.message, 'error');
          }
        });
      });

      tbody.querySelectorAll('[data-enroll-course]').forEach((btn) => {
        btn.addEventListener('click', () => openEnrollmentModal(Number(btn.dataset.enrollCourse)));
      });

      tbody.querySelectorAll('[data-faculty-course]').forEach((btn) => {
        btn.addEventListener('click', () => openFacultyModal(Number(btn.dataset.facultyCourse)));
      });
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // Enrollment Modal
  const enrollmentModal = document.getElementById('enrollmentModal');
  document.getElementById('closeEnrollmentModalBtn').addEventListener('click', async () => {
    enrollmentModal.classList.add('hidden');
    await Promise.all([loadCourses(), refreshReferenceData()]);
  });

  async function openEnrollmentModal(courseId) {
    state.activeEnrollmentCourseId = courseId;
    Utils.clearAlert('enrollmentModalAlert');
    enrollmentModal.classList.remove('hidden');
    await refreshEnrollmentModalData();
  }

  async function refreshEnrollmentModalData() {
    const courseId = state.activeEnrollmentCourseId;
    if (!courseId) return;

    try {
      const { course, enrolled, available } = await Api.get(
        `/api/admin/courses/${courseId}/enrollments`
      );

      document.getElementById('enrollmentModalTitle').textContent =
        `Enrollments: ${course.courseCode} - ${course.courseName} (Sem ${course.semester}, ${course.academicYear})`;

      const select = document.getElementById('enrollStudentSelect');
      if (!available || available.length === 0) {
        select.innerHTML = '<option value="">All active students are already enrolled</option>';
      } else {
        select.innerHTML = available
          .map(
            (st) =>
              `<option value="${st.id}">${Utils.escapeHtml(st.registrationNumber || 'N/A')} - ${Utils.escapeHtml(st.fullName)} (${Utils.escapeHtml(st.department || 'N/A')})</option>`
          )
          .join('');
      }

      const tbody = document.getElementById('enrolledStudentsBody');
      if (!enrolled || enrolled.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="empty-state">No students enrolled yet.</td></tr>';
      } else {
        tbody.innerHTML = enrolled
          .map(
            (st) => `
            <tr>
              <td><strong>${Utils.escapeHtml(st.registrationNumber || 'N/A')}</strong></td>
              <td>${Utils.escapeHtml(st.fullName)}</td>
              <td>${Utils.escapeHtml(st.department || 'N/A')}</td>
              <td>
                <button class="btn btn-danger btn-sm" data-unenroll-id="${st.id}">Remove</button>
              </td>
            </tr>
          `
          )
          .join('');

        tbody.querySelectorAll('[data-unenroll-id]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            Utils.clearAlert('enrollmentModalAlert');
            try {
              const res = await Api.del(
                `/api/admin/courses/${courseId}/enrollments/${btn.dataset.unenrollId}`
              );
              Utils.showAlert('enrollmentModalAlert', res.message || 'Student removed from course.', 'success');
              await refreshEnrollmentModalData();
            } catch (err) {
              Utils.showAlert('enrollmentModalAlert', err.message, 'error');
            }
          });
        });
      }
    } catch (err) {
      Utils.showAlert('enrollmentModalAlert', err.message, 'error');
    }
  }

  document.getElementById('singleEnrollForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    Utils.clearAlert('enrollmentModalAlert');
    const studentId = document.getElementById('enrollStudentSelect').value;
    if (!studentId) return;

    try {
      const res = await Api.post(
        `/api/admin/courses/${state.activeEnrollmentCourseId}/enrollments`,
        { studentIds: [Number(studentId)] }
      );
      Utils.showAlert('enrollmentModalAlert', res.message, 'success');
      await refreshEnrollmentModalData();
    } catch (err) {
      Utils.showAlert('enrollmentModalAlert', err.message, 'error');
    }
  });

  // Faculty Assignment Modal
  const facultyModal = document.getElementById('facultyModal');
  document.getElementById('closeFacultyModalBtn').addEventListener('click', async () => {
    facultyModal.classList.add('hidden');
    await Promise.all([loadCourses(), refreshReferenceData()]);
  });

  async function openFacultyModal(courseId) {
    state.activeFacultyCourseId = courseId;
    Utils.clearAlert('facultyModalAlert');
    facultyModal.classList.remove('hidden');
    await refreshFacultyModalData();
  }

  async function refreshFacultyModalData() {
    const courseId = state.activeFacultyCourseId;
    if (!courseId) return;

    try {
      const { course, assigned, available } = await Api.get(
        `/api/admin/courses/${courseId}/faculty`
      );

      document.getElementById('facultyModalTitle').textContent =
        `Faculty Assignments: ${course.courseCode} - ${course.courseName} (Sem ${course.semester})`;

      const select = document.getElementById('assignFacultySelect');
      if (!available || available.length === 0) {
        select.innerHTML = '<option value="">All active faculty members are already assigned</option>';
      } else {
        select.innerHTML = available
          .map(
            (f) =>
              `<option value="${f.id}">${Utils.escapeHtml(f.registrationNumber || 'N/A')} - ${Utils.escapeHtml(f.fullName)} (${Utils.escapeHtml(f.department || 'N/A')})</option>`
          )
          .join('');
      }

      const tbody = document.getElementById('assignedFacultyBody');
      if (!assigned || assigned.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="empty-state">No faculty assigned yet.</td></tr>';
      } else {
        tbody.innerHTML = assigned
          .map(
            (f) => `
            <tr>
              <td><strong>${Utils.escapeHtml(f.registrationNumber || 'N/A')}</strong></td>
              <td>${Utils.escapeHtml(f.fullName)}</td>
              <td>${Utils.escapeHtml(f.department || 'N/A')}</td>
              <td>
                <button class="btn btn-danger btn-sm" data-unassign-faculty-id="${f.id}">Remove</button>
              </td>
            </tr>
          `
          )
          .join('');

        tbody.querySelectorAll('[data-unassign-faculty-id]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            Utils.clearAlert('facultyModalAlert');
            try {
              const res = await Api.del(
                `/api/admin/courses/${courseId}/faculty/${btn.dataset.unassignFacultyId}`
              );
              Utils.showAlert('facultyModalAlert', res.message || 'Faculty assignment removed.', 'success');
              await refreshFacultyModalData();
            } catch (err) {
              Utils.showAlert('facultyModalAlert', err.message, 'error');
            }
          });
        });
      }
    } catch (err) {
      Utils.showAlert('facultyModalAlert', err.message, 'error');
    }
  }

  document.getElementById('assignFacultyForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    Utils.clearAlert('facultyModalAlert');
    const facultyId = document.getElementById('assignFacultySelect').value;
    if (!facultyId) return;

    try {
      const res = await Api.post(
        `/api/admin/courses/${state.activeFacultyCourseId}/faculty`,
        { facultyId: Number(facultyId) }
      );
      Utils.showAlert('facultyModalAlert', res.message, 'success');
      await refreshFacultyModalData();
    } catch (err) {
      Utils.showAlert('facultyModalAlert', err.message, 'error');
    }
  });

  // -------------------- Reports --------------------
  function getReportQueryString() {
    return Utils.buildQuery({
      department: document.getElementById('reportDept').value,
      courseId: document.getElementById('reportSubject').value,
      startDate: document.getElementById('reportStartDate').value,
      endDate: document.getElementById('reportEndDate').value,
      search: document.getElementById('reportSearch').value,
    });
  }

  document.getElementById('applyReportFilterBtn').addEventListener('click', loadReports);
  document.getElementById('exportAdminCsvBtn').addEventListener('click', () => {
    window.location.href = `/api/admin/reports/attendance/export${getReportQueryString()}`;
  });

  async function loadReports() {
    try {
      const { records } = await Api.get(`/api/admin/reports/attendance${getReportQueryString()}`);
      const tbody = document.getElementById('reportsBody');

      if (!records || records.length === 0) {
        tbody.innerHTML = '<tr><td colspan="10" class="empty-state">No records found for selected filters.</td></tr>';
        return;
      }

      tbody.innerHTML = records
        .map((r) => {
          const rollNoDisplay = r.registrationNumber ? Utils.escapeHtml(r.registrationNumber) : 'N/A';
          const studentDisplay = r.studentName ? Utils.escapeHtml(r.studentName) : 'N/A';
          const deptText = r.department ? Utils.escapeHtml(r.department) : 'N/A';
          const semText =
            r.semester !== null && r.semester !== undefined && r.semester !== ''
              ? `Sem ${Utils.escapeHtml(String(r.semester))}`
              : 'N/A';

          let courseDisplay = 'N/A';
          if (r.courseCode && r.courseName) {
            courseDisplay = `${Utils.escapeHtml(r.courseCode)} - ${Utils.escapeHtml(r.courseName)}`;
          } else if (r.courseCode || r.courseName) {
            courseDisplay = Utils.escapeHtml(r.courseCode || r.courseName);
          }

          return `
          <tr>
            <td><strong>${rollNoDisplay}</strong></td>
            <td>${studentDisplay}</td>
            <td>${deptText} · ${semText}</td>
            <td>${courseDisplay}</td>
            <td>${r.totalConducted}</td>
            <td>${r.presentCount}</td>
            <td>${r.lateCount}</td>
            <td>${r.absentCount}</td>
            <td><strong>${r.attendancePercentage}%</strong></td>
            <td>${
              r.totalConducted === 0
                ? Utils.statusBadge('No Sessions')
                : Utils.statusBadge(r.belowThreshold ? 'shortage' : 'safe')
            }</td>
          </tr>
        `;
        })
        .join('');
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // -------------------- Leave Requests --------------------
  document.getElementById('filterAdminLeavesBtn').addEventListener('click', loadAdminLeaves);

  async function loadAdminLeaves() {
    try {
      const query = Utils.buildQuery({
        status: document.getElementById('adminLeaveStatusFilter').value,
      });
      const { leaveRequests } = await Api.get(`/api/leaves${query}`);
      const tbody = document.getElementById('adminLeavesBody');
      if (!tbody) return;

      if (!leaveRequests || leaveRequests.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="empty-state">No leave requests found.</td></tr>';
        return;
      }

      tbody.innerHTML = leaveRequests
        .map((lr) => {
          const isPending = lr.status === 'Pending';
          return `
          <tr>
            <td><strong>${Utils.escapeHtml(lr.registrationNumber || 'N/A')}</strong></td>
            <td>${Utils.escapeHtml(lr.studentName)}</td>
            <td>${Utils.escapeHtml(lr.department || 'N/A')}</td>
            <td>${Utils.formatDate(lr.startDate)}</td>
            <td>${Utils.formatDate(lr.endDate)}</td>
            <td>${Utils.escapeHtml(lr.reason)}</td>
            <td>${Utils.statusBadge(lr.status)}</td>
            <td>${Utils.escapeHtml(lr.reviewedByName || '-')}</td>
            <td>
              ${
                isPending
                  ? `<div class="actions-row">
                      <button type="button" class="btn btn-primary btn-sm" data-review-leave="${lr.id}" data-decision="Approved">Approve</button>
                      <button type="button" class="btn btn-danger btn-sm" data-review-leave="${lr.id}" data-decision="Rejected">Reject</button>
                    </div>`
                  : '-'
              }
            </td>
          </tr>
        `;
        })
        .join('');

      tbody.querySelectorAll('[data-review-leave]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          Utils.clearAlert('globalAlert');
          const leaveId = btn.dataset.reviewLeave;
          const decision = btn.dataset.decision;
          try {
            Utils.setButtonBusy(btn, true, 'Saving...');
            const res = await Api.patch(`/api/leaves/${leaveId}/review`, { status: decision });
            Utils.showAlert('globalAlert', res.message || `Leave request ${decision.toLowerCase()}.`, 'success');
            await loadAdminLeaves();
          } catch (err) {
            Utils.showAlert('globalAlert', err.message, 'error');
            Utils.setButtonBusy(btn, false);
          }
        });
      });
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // -------------------- Announcements --------------------
  const adminAnnouncementForm = document.getElementById('adminAnnouncementForm');
  if (adminAnnouncementForm) {
    adminAnnouncementForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      Utils.clearAlert('adminAnnouncementAlert');
      const publishBtn = document.getElementById('publishAdminAnnBtn');
      const title = document.getElementById('adminAnnTitle').value.trim();
      const targetRole = document.getElementById('adminAnnTarget').value;
      const message = document.getElementById('adminAnnMessage').value.trim();

      if (title.length < 3 || message.length < 3) {
        Utils.showAlert('adminAnnouncementAlert', 'Title and message must each be at least 3 characters.', 'error');
        return;
      }

      try {
        Utils.setButtonBusy(publishBtn, true, 'Publishing...');
        const res = await Api.post('/api/announcements', { title, targetRole, message });
        Utils.showAlert('adminAnnouncementAlert', res.message || 'Announcement published.', 'success');
        adminAnnouncementForm.reset();
        await loadAdminAnnouncements();
      } catch (err) {
        Utils.showAlert('adminAnnouncementAlert', err.message, 'error');
      } finally {
        Utils.setButtonBusy(publishBtn, false);
      }
    });
  }

  document.getElementById('filterAdminAnnBtn').addEventListener('click', loadAdminAnnouncements);

  async function loadAdminAnnouncements() {
    try {
      const query = Utils.buildQuery({
        targetRole: document.getElementById('adminAnnFilter').value,
      });
      const { announcements } = await Api.get(`/api/announcements${query}`);
      const tbody = document.getElementById('adminAnnouncementsBody');
      if (!tbody) return;

      if (!announcements || announcements.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No announcements found.</td></tr>';
        return;
      }

      tbody.innerHTML = announcements
        .map(
          (a) => `
          <tr>
            <td>${formatTimestampDate(a.createdAt)}</td>
            <td><strong>${Utils.escapeHtml(a.title)}</strong></td>
            <td>${Utils.escapeHtml(a.message)}</td>
            <td><span class="badge badge-neutral">${Utils.escapeHtml(a.targetRole)}</span></td>
            <td>${Utils.escapeHtml(a.createdByName || '-')}</td>
          </tr>
        `
        )
        .join('');
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // -------------------- Notifications --------------------
  document.getElementById('filterAdminNotifBtn').addEventListener('click', loadAdminNotifications);
  document.getElementById('adminMarkAllReadBtn').addEventListener('click', async () => {
    Utils.clearAlert('globalAlert');
    const btn = document.getElementById('adminMarkAllReadBtn');
    try {
      Utils.setButtonBusy(btn, true, 'Updating...');
      await Api.patch('/api/notifications/read-all');
      await loadAdminNotifications();
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    } finally {
      Utils.setButtonBusy(btn, false);
    }
  });

  async function loadAdminNotifications() {
    try {
      const filterEl = document.getElementById('adminNotifUnreadFilter');
      const query = Utils.buildQuery({
        unreadOnly: filterEl ? filterEl.value : '',
      });
      const { unreadCount, notifications } = await Api.get(`/api/notifications${query}`);
      updateNotificationBadges(unreadCount);

      const markAllBtn = document.getElementById('adminMarkAllReadBtn');
      if (markAllBtn) {
        markAllBtn.disabled = Number(unreadCount || 0) === 0;
      }

      const tbody = document.getElementById('adminNotificationsBody');
      if (!tbody) return;

      if (!notifications || notifications.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="empty-state">No notifications found.</td></tr>';
        return;
      }

      tbody.innerHTML = notifications
        .map(
          (n) => `
          <tr>
            <td>${formatTimestampDate(n.createdAt)}</td>
            <td class="${n.isRead ? 'text-muted' : 'font-medium'}">${Utils.escapeHtml(n.message)}</td>
            <td>${
              n.isRead
                ? '<span class="badge badge-neutral">Read</span>'
                : '<span class="badge badge-primary">Unread</span>'
            }</td>
            <td>${
              n.isRead
                ? '-'
                : `<button type="button" class="btn btn-secondary btn-sm" data-admin-mark-read="${n.id}">Mark Read</button>`
            }</td>
          </tr>
        `
        )
        .join('');

      tbody.querySelectorAll('[data-admin-mark-read]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          Utils.clearAlert('globalAlert');
          try {
            Utils.setButtonBusy(btn, true, 'Updating...');
            await Api.patch(`/api/notifications/${btn.dataset.adminMarkRead}/read`);
            await loadAdminNotifications();
          } catch (err) {
            Utils.showAlert('globalAlert', err.message, 'error');
            Utils.setButtonBusy(btn, false);
          }
        });
      });
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // -------------------- Settings (Policy, Account & Audit Logs) --------------------
  const settingsChangePasswordBtn = document.getElementById('settingsChangePasswordBtn');
  if (settingsChangePasswordBtn) {
    settingsChangePasswordBtn.addEventListener('click', () => {
      const topbarPwdBtn = document.getElementById('openPasswordModalBtn');
      if (topbarPwdBtn) topbarPwdBtn.click();
    });
  }

  const refreshAuditLogsBtn = document.getElementById('refreshAuditLogsBtn');
  if (refreshAuditLogsBtn) {
    refreshAuditLogsBtn.addEventListener('click', () => loadAuditLogs());
  }

  function renderAdminAccountDetails() {
    const container = document.getElementById('adminAccountDetails');
    if (!container) return;
    container.innerHTML = `
      <div class="form-group">
        <span class="form-label">Full Name</span>
        <div class="font-medium">${Utils.escapeHtml(currentUser.fullName || 'N/A')}</div>
      </div>
      <div class="form-group">
        <span class="form-label">Email</span>
        <div>${Utils.escapeHtml(currentUser.email || 'N/A')}</div>
      </div>
      <div class="form-group">
        <span class="form-label">Role</span>
        <div><span class="badge badge-primary">${Utils.escapeHtml(currentUser.role || 'admin')}</span></div>
      </div>
      <div class="form-group">
        <span class="form-label">Department</span>
        <div>${Utils.escapeHtml(currentUser.department || 'N/A')}</div>
      </div>
      <div class="form-group">
        <span class="form-label">Registration Number</span>
        <div><strong>${Utils.escapeHtml(currentUser.registrationNumber || 'N/A')}</strong></div>
      </div>
    `;
  }

  function renderSettingsReferenceSummary() {
    const departmentsBody = document.getElementById('settingsDepartmentsBody');
    const usersContainer = document.getElementById('settingsUserSummary');
    const semestersBody = document.getElementById('settingsSemestersBody');

    const users = state.users || [];
    const courses = state.courses || [];

    const isActive = (user) =>
      user.isActive !== false &&
      user.isActive !== 0 &&
      user.isActive !== '0';

    // Department Overview
    if (departmentsBody) {
      if (!state.departmentsLoaded || !state.usersLoaded || !state.coursesLoaded) {
        departmentsBody.innerHTML =
          '<tr><td colspan="4" class="empty-state">Department data unavailable.</td></tr>';
      } else {
        const departments = state.departments.map((department) => {
          const departmentUsers = users.filter(
            (user) =>
              String(user.department || '').toLowerCase() === department.toLowerCase()
          );

          return {
            name: department,
            students: departmentUsers.filter((user) => user.role === 'student').length,
            faculty: departmentUsers.filter((user) => user.role === 'faculty').length,
            courses: courses.filter(
              (course) =>
                String(course.department || '').toLowerCase() === department.toLowerCase()
            ).length,
          };
        });

        departmentsBody.innerHTML = departments.length
          ? departments.map((department) => `
            <tr>
              <td><strong>${Utils.escapeHtml(department.name)}</strong></td>
              <td>${department.students}</td>
              <td>${department.faculty}</td>
              <td>${department.courses}</td>
            </tr>
          `).join('')
          : '<tr><td colspan="4" class="empty-state">No departments available.</td></tr>';
      }
    }

    // User Overview
    if (usersContainer) {
      if (!state.usersLoaded) {
        usersContainer.innerHTML =
          '<div class="empty-state">User data unavailable.</div>';
      } else {
        const roles = ['student', 'faculty', 'admin'];

        usersContainer.innerHTML = roles.map((role) => {
          const roleUsers = users.filter((user) => user.role === role);
          const activeCount = roleUsers.filter(isActive).length;
          const inactiveCount = roleUsers.length - activeCount;

          return `
          <div class="stat-card">
            <div class="stat-label">${role.charAt(0).toUpperCase() + role.slice(1)}</div>
            <div class="stat-value">${roleUsers.length}</div>
            <div class="text-sm text-muted">
              Active: ${activeCount} | Inactive: ${inactiveCount}
            </div>
          </div>
        `;
        }).join('');
      }
    }

    // Semester Overview
    if (semestersBody) {
      if (!state.coursesLoaded) {
        semestersBody.innerHTML =
          '<tr><td colspan="3" class="empty-state">Course data unavailable.</td></tr>';
      } else {
        const semesters = [...new Set(
          courses
            .map((course) => course.semester)
            .filter((semester) => semester !== null && semester !== undefined && semester !== '')
        )].sort((a, b) => Number(a) - Number(b));

        semestersBody.innerHTML = semesters.length
          ? semesters.map((semester) => {
            const semesterCourses = courses.filter(
              (course) => String(course.semester) === String(semester)
            );

            const departments = [...new Set(
              semesterCourses
                .map((course) => course.department)
                .filter(Boolean)
            )];

            return `
              <tr>
                <td><strong>Semester ${Utils.escapeHtml(String(semester))}</strong></td>
                <td>${departments.map((department) => Utils.escapeHtml(department)).join(', ') || 'N/A'}</td>
                <td>${semesterCourses.length}</td>
              </tr>
            `;
          }).join('')
          : '<tr><td colspan="3" class="empty-state">No semester data available.</td></tr>';
      }
    }
  }


  async function loadPolicySummary() {
    const thresholdInput = document.getElementById('policyThresholdDisplay');
    const statsContainer = document.getElementById('policyOverviewStats');
    try {
      const { overview } = await Api.get('/api/admin/overview');
      const threshold = overview && overview.minThreshold !== undefined ? overview.minThreshold : 75;
      if (thresholdInput) thresholdInput.value = `${threshold}%`;
      if (statsContainer && overview) {
        statsContainer.innerHTML = `
          <div class="stat-card">
            <div class="stat-label">Below ${threshold}% Threshold</div>
            <div class="stat-value">${overview.lowAttendanceStudentsCount}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Total Students</div>
            <div class="stat-value">${overview.totalStudents}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Total Faculty</div>
            <div class="stat-value">${overview.totalFaculty}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Courses / Depts</div>
            <div class="stat-value">${overview.totalCourses} / ${overview.totalDepartments}</div>
          </div>
        `;
      }
    } catch (err) {
      if (thresholdInput) thresholdInput.value = '75%';
      Utils.showAlert('globalAlert', err.message || 'Failed to load attendance policy summary.', 'error');
    }
  }

  async function loadAuditLogs() {
    const tbody = document.getElementById('auditLogsBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Loading audit logs...</td></tr>';

    try {
      const { logs } = await Api.get('/api/admin/audit-logs');
      if (!logs || logs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No attendance audit logs recorded yet.</td></tr>';
        return;
      }

      tbody.innerHTML = logs
        .map(
          (log) => `
          <tr>
            <td><strong>${Utils.escapeHtml(log.studentRegistrationNumber || 'N/A')}</strong> ${Utils.escapeHtml(log.studentName || '')}</td>
            <td><strong>${Utils.escapeHtml(log.courseCode)}</strong> ${Utils.escapeHtml(log.courseName)}</td>
            <td>${Utils.formatDate(log.attendanceDate)}</td>
            <td>${Utils.escapeHtml(log.changedByName || 'N/A')} (${Utils.escapeHtml(log.changedByRole || '-')})</td>
            <td>${Utils.statusBadge(log.oldStatus)}</td>
            <td>${Utils.statusBadge(log.newStatus)}</td>
            <td>${formatTimestampDate(log.changedAt)}</td>
          </tr>
        `
        )
        .join('');
    } catch (err) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Unable to load audit logs.</td></tr>';
      Utils.showAlert('globalAlert', err.message || 'Failed to load audit logs.', 'error');
    }
  }

  async function loadSettings() {
    renderAdminAccountDetails();

    await Promise.all([
      refreshReferenceData(),
      loadPolicySummary(),
      loadAuditLogs()
    ]);

    renderSettingsReferenceSummary();
  }
});
