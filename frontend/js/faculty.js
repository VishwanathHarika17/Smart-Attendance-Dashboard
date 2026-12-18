document.addEventListener('DOMContentLoaded', async () => {
  const currentUser = await Layout.requireAuth('faculty');
  if (!currentUser) return;

  const state = {
    courses: [],
    loadedRosterStudents: [],
    editingSession: null,
  };

  document.getElementById('markDateInput').value = Utils.todayIso();

  const nav = Layout.initNavigation(async (sectionId) => {
    Utils.clearAlert('globalAlert');
    if (sectionId === 'overview') await loadOverview();
    if (sectionId === 'courses') await loadCourses();
    if (sectionId === 'history') await loadSessionsHistory();
    if (sectionId === 'defaulters') await loadDefaulters();
    if (sectionId === 'leaves') await loadFacultyLeaves();
    if (sectionId === 'announcements') await loadFacultyAnnouncements();
    if (sectionId === 'notifications') await loadFacultyNotifications();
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

  await Promise.all([loadCourses(), loadOverview(), loadFacultyNotifications()]);

  // -------------------- Assigned Courses --------------------
  async function loadCourses() {
    try {
      const { courses } = await Api.get('/api/faculty/courses');
      state.courses = courses || [];

      const markSelect = document.getElementById('markSubjectSelect');
      const historySelect = document.getElementById('historySubjectFilter');
      const defaulterSelect = document.getElementById('defaulterSubjectFilter');

      const courseOptions = state.courses
        .map((c) => `<option value="${c.id}">${Utils.escapeHtml(c.courseCode)} - ${Utils.escapeHtml(c.courseName)}</option>`)
        .join('');

      if (markSelect) {
        markSelect.innerHTML =
          state.courses.length > 0
            ? courseOptions
            : '<option value="">No assigned courses</option>';
      }
      if (historySelect) {
        historySelect.innerHTML = `<option value="">All Assigned Courses</option>${courseOptions}`;
      }
      if (defaulterSelect) {
        defaulterSelect.innerHTML = `<option value="">All Assigned Courses</option>${courseOptions}`;
      }

      const coursesBody = document.getElementById('facultyCoursesBody');
      if (coursesBody) {
        if (state.courses.length === 0) {
          coursesBody.innerHTML =
            '<tr><td colspan="7" class="empty-state">No courses assigned yet.</td></tr>';
        } else {
          coursesBody.innerHTML = state.courses
            .map(
              (c) => `
              <tr>
                <td><strong>${Utils.escapeHtml(c.courseCode)}</strong></td>
                <td>${Utils.escapeHtml(c.courseName)}</td>
                <td>${Utils.escapeHtml(c.department || '-')}</td>
                <td>Sem ${Utils.escapeHtml(c.semester)}</td>
                <td>${Utils.escapeHtml(c.academicYear)}</td>
                <td>${c.enrolledCount}</td>
                <td>${c.sessionCount}</td>
              </tr>
            `
            )
            .join('');
        }
      }
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // -------------------- Overview --------------------
  async function loadOverview() {
    try {
      const { overview } = await Api.get('/api/faculty/overview');
      const grid = document.getElementById('facultyStatsGrid');
      grid.innerHTML = `
        <div class="stat-card">
          <div class="stat-label">Assigned Courses</div>
          <div class="stat-value">${overview.assignedCoursesCount}</div>
          <div class="stat-sub">Active courses</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Sessions Conducted</div>
          <div class="stat-value">${overview.totalSessionsConducted}</div>
          <div class="stat-sub">Across assigned courses</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Average Attendance</div>
          <div class="stat-value">${overview.averageAttendanceRate}%</div>
          <div class="stat-sub">Threshold: ${overview.minThreshold}%</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Below Threshold</div>
          <div class="stat-value">${overview.defaultersCount}</div>
          <div class="stat-sub">Student-course alerts</div>
        </div>
      `;

      const courseStats = overview.courseStats || [];
      Charts.renderBarChart('facultyCourseChart', {
        labels: courseStats.map((c) => c.courseCode),
        data: courseStats.map((c) => Number(c.attendanceRate)),
      });

      const courseStatsBody = document.getElementById('facultyCourseStatsBody');
      if (courseStatsBody) {
        if (courseStats.length === 0) {
          courseStatsBody.innerHTML =
            '<tr><td colspan="5" class="empty-state">No assigned courses found.</td></tr>';
        } else {
          courseStatsBody.innerHTML = courseStats
            .map(
              (c) => `
              <tr>
                <td><strong>${Utils.escapeHtml(c.courseCode)}</strong></td>
                <td>${Utils.escapeHtml(c.courseName)}</td>
                <td>${c.enrolledCount}</td>
                <td>${c.sessionsCount}</td>
                <td><strong>${c.attendanceRate}%</strong></td>
              </tr>
            `
            )
            .join('');
        }
      }

      const tbody = document.getElementById('facultyRecentSessionsBody');
      const recentSessions = overview.recentSessions || [];
      if (recentSessions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No sessions recorded yet.</td></tr>';
      } else {
        tbody.innerHTML = recentSessions
          .map(
            (s) => `
            <tr>
              <td>${Utils.formatDate(s.attendanceDate)}</td>
              <td><strong>${Utils.escapeHtml(s.courseCode)}</strong> ${Utils.escapeHtml(s.courseName)}</td>
              <td>${s.totalMarked || 0}</td>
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

  // -------------------- Mark Attendance --------------------
  function renderStatusRadioGroup(prefix, studentId, currentStatus = 'Present') {
    const statuses = ['Present', 'Late', 'Absent'];
    const activeStatus = String(currentStatus || 'Present').toLowerCase();
    return `
      <div class="status-toggle">
        ${statuses
          .map(
            (st) => `
          <label>
            <input type="radio" name="${prefix}_${studentId}" value="${st}" ${
              activeStatus === st.toLowerCase() ? 'checked' : ''
            } />
            <span>${st}</span>
          </label>
        `
          )
          .join('')}
      </div>
    `;
  }

  document.getElementById('loadRosterBtn').addEventListener('click', async () => {
    Utils.clearAlert('globalAlert');
    const loadBtn = document.getElementById('loadRosterBtn');
    const courseId = document.getElementById('markSubjectSelect').value;
    const date = document.getElementById('markDateInput').value;

    if (!courseId || !date) {
      Utils.showAlert('globalAlert', 'Select a course and attendance date first.', 'error');
      return;
    }

    try {
      Utils.setButtonBusy(loadBtn, true, 'Loading...');
      const query = Utils.buildQuery({ date });
      const data = await Api.get(`/api/faculty/courses/${courseId}/students${query}`);

      state.loadedRosterStudents = Array.isArray(data.students) ? data.students : [];
      const rosterCard = document.getElementById('rosterCard');
      rosterCard.classList.remove('hidden');

      const course = data.course || {};
      document.getElementById('rosterTitle').textContent =
        `${course.courseCode || ''} - ${course.courseName || 'Course Roster'}`;

      const hasExistingRecords = state.loadedRosterStudents.some(
        (st) => st.attendanceId !== null && st.attendanceId !== undefined
      );
      const displayDate = Utils.formatDate(data.attendanceDate || date);
      document.getElementById('rosterSubtitle').textContent = hasExistingRecords
        ? `Existing attendance records loaded for ${displayDate}. Saving will update records.`
        : `New attendance session for ${displayDate}.`;

      const tbody = document.getElementById('rosterBody');
      if (state.loadedRosterStudents.length === 0) {
        tbody.innerHTML =
          '<tr><td colspan="4" class="empty-state">No active students are enrolled in this course.</td></tr>';
        document.getElementById('saveAttendanceBtn').disabled = true;
        return;
      }

      document.getElementById('saveAttendanceBtn').disabled = false;
      tbody.innerHTML = state.loadedRosterStudents
        .map(
          (st) => `
          <tr>
            <td><strong>${Utils.escapeHtml(st.registrationNumber)}</strong></td>
            <td>${Utils.escapeHtml(st.fullName)}</td>
            <td>${renderStatusRadioGroup('markStatus', st.id, st.existingStatus || 'Present')}</td>
            <td>
              <input
                class="form-control"
                type="text"
                data-remark-for="${st.id}"
                value="${Utils.escapeHtml(st.existingRemarks || '')}"
                placeholder="Optional note"
              />
            </td>
          </tr>
        `
        )
        .join('');
    } catch (err) {
      document.getElementById('rosterCard').classList.add('hidden');
      Utils.showAlert(
        'globalAlert',
        err.message || 'Failed to load enrolled students for this course.',
        'error'
      );
    } finally {
      Utils.setButtonBusy(loadBtn, false);
    }
  });

  function setAllRosterStatus(statusValue) {
    state.loadedRosterStudents.forEach((st) => {
      const input = document.querySelector(
        `input[name="markStatus_${st.id}"][value="${statusValue}"]`
      );
      if (input) input.checked = true;
    });
  }

  document.getElementById('markAllPresentBtn').addEventListener('click', () => setAllRosterStatus('Present'));
  document.getElementById('markAllAbsentBtn').addEventListener('click', () => setAllRosterStatus('Absent'));

  let isSavingAttendance = false;

  document.getElementById('markAttendanceForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSavingAttendance) return;

    Utils.clearAlert('globalAlert');
    const saveBtn = document.getElementById('saveAttendanceBtn');

    const courseId = Number(document.getElementById('markSubjectSelect').value);
    const attendanceDate = document.getElementById('markDateInput').value.trim();

    if (!Number.isInteger(courseId) || courseId <= 0) {
      Utils.showAlert('globalAlert', 'Please select a valid course before saving attendance.', 'error');
      return;
    }
    if (!attendanceDate) {
      Utils.showAlert('globalAlert', 'Please select an attendance date before saving.', 'error');
      return;
    }
    if (!Array.isArray(state.loadedRosterStudents) || state.loadedRosterStudents.length === 0) {
      Utils.showAlert(
        'globalAlert',
        'Please load enrolled students before saving attendance.',
        'error'
      );
      return;
    }

    const allowedStatuses = new Set(['Present', 'Absent', 'Late']);
    const records = state.loadedRosterStudents.map((st) => {
      const checked = document.querySelector(`input[name="markStatus_${st.id}"]:checked`);
      const remarkInput = document.querySelector(`input[data-remark-for="${st.id}"]`);
      const rawStatus = checked ? checked.value : 'Present';
      const status = allowedStatuses.has(rawStatus) ? rawStatus : 'Present';
      return {
        studentId: st.id,
        status,
        remarks: remarkInput ? remarkInput.value.trim() : '',
      };
    });

    try {
      isSavingAttendance = true;
      Utils.setButtonBusy(saveBtn, true, 'Saving...');
      const res = await Api.post('/api/faculty/attendance', {
        courseId,
        attendanceDate,
        records,
      });
      Utils.showAlert(
        'globalAlert',
        res.message || 'Attendance saved successfully.',
        'success'
      );
      await Promise.all([loadOverview(), loadCourses()]);
    } catch (err) {
      Utils.showAlert(
        'globalAlert',
        err.message || 'Failed to save attendance.',
        'error'
      );
    } finally {
      isSavingAttendance = false;
      Utils.setButtonBusy(saveBtn, false);
    }
  });

  // -------------------- Session History & Edit Modal --------------------
  document.getElementById('filterHistoryBtn').addEventListener('click', loadSessionsHistory);

  async function loadSessionsHistory() {
    try {
      const query = Utils.buildQuery({
        courseId: document.getElementById('historySubjectFilter').value,
        startDate: document.getElementById('historyStartDate').value,
        endDate: document.getElementById('historyEndDate').value,
      });

      const { sessions } = await Api.get(`/api/faculty/sessions${query}`);
      const tbody = document.getElementById('sessionsHistoryBody');

      if (!sessions || sessions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No sessions found.</td></tr>';
        return;
      }

      tbody.innerHTML = sessions
        .map(
          (s) => `
          <tr>
            <td>${Utils.formatDate(s.attendanceDate)}</td>
            <td><strong>${Utils.escapeHtml(s.courseCode)}</strong> ${Utils.escapeHtml(s.courseName)}</td>
            <td>${s.totalMarked || 0}</td>
            <td><span class="badge badge-success">${s.presentCount || 0}</span></td>
            <td><span class="badge badge-warning">${s.lateCount || 0}</span></td>
            <td><span class="badge badge-danger">${s.absentCount || 0}</span></td>
            <td>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                data-edit-course-id="${s.courseId}"
                data-edit-date="${Utils.escapeHtml(s.attendanceDate)}"
              >Edit</button>
            </td>
          </tr>
        `
        )
        .join('');

      tbody.querySelectorAll('[data-edit-course-id]').forEach((btn) => {
        btn.addEventListener('click', () =>
          openEditSessionModal(Number(btn.dataset.editCourseId), btn.dataset.editDate)
        );
      });
    } catch (err) {
      Utils.showAlert('globalAlert', err.message || 'Failed to load session history.', 'error');
    }
  }

  const editSessionModal = document.getElementById('editSessionModal');
  function closeEditSessionModal() {
    editSessionModal.classList.add('hidden');
    state.editingSession = null;
  }

  document.getElementById('closeEditSessionModalBtn').addEventListener('click', closeEditSessionModal);
  document.getElementById('cancelEditSessionBtn').addEventListener('click', closeEditSessionModal);

  async function openEditSessionModal(courseId, attendanceDate) {
    state.editingSession = { courseId, attendanceDate };
    Utils.clearAlert('editSessionAlert');

    try {
      const query = Utils.buildQuery({ date: attendanceDate });
      const { course, students } = await Api.get(
        `/api/faculty/courses/${courseId}/students${query}`
      );

      state.editingSession.students = students || [];
      document.getElementById('editSessionTitle').textContent =
        `${course.courseCode} · ${Utils.formatDate(attendanceDate)}`;

      const tbody = document.getElementById('editSessionRecordsBody');
      if (state.editingSession.students.length === 0) {
        tbody.innerHTML =
          '<tr><td colspan="4" class="empty-state">No enrolled students found for this course.</td></tr>';
      } else {
        tbody.innerHTML = state.editingSession.students
          .map(
            (r) => `
            <tr data-edit-student-id="${r.id}">
              <td><strong>${Utils.escapeHtml(r.registrationNumber)}</strong></td>
              <td>${Utils.escapeHtml(r.fullName)}</td>
              <td>${renderStatusRadioGroup('editStatus', r.id, r.existingStatus || 'Absent')}</td>
              <td>
                <input
                  class="form-control"
                  type="text"
                  data-edit-remark="${r.id}"
                  value="${Utils.escapeHtml(r.existingRemarks || '')}"
                />
              </td>
            </tr>
          `
          )
          .join('');
      }

      editSessionModal.classList.remove('hidden');
    } catch (err) {
      Utils.showAlert('globalAlert', err.message || 'Failed to load session records.', 'error');
    }
  }

  document.getElementById('editSessionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.editingSession) return;
    Utils.clearAlert('editSessionAlert');

    const submitBtn = e.target.querySelector('button[type="submit"]');
    const allowedStatuses = new Set(['Present', 'Absent', 'Late']);
    const rows = document.querySelectorAll('#editSessionRecordsBody tr[data-edit-student-id]');
    const records = Array.from(rows).map((tr) => {
      const studentId = Number(tr.dataset.editStudentId);
      const checked = tr.querySelector(`input[name="editStatus_${studentId}"]:checked`);
      const remark = tr.querySelector(`input[data-edit-remark="${studentId}"]`);
      const rawStatus = checked ? checked.value : 'Absent';
      return {
        studentId,
        status: allowedStatuses.has(rawStatus) ? rawStatus : 'Absent',
        remarks: remark ? remark.value.trim() : '',
      };
    });

    if (records.length === 0) {
      Utils.showAlert('editSessionAlert', 'No student attendance records to update.', 'error');
      return;
    }

    try {
      Utils.setButtonBusy(submitBtn, true, 'Updating...');
      await Api.post('/api/faculty/attendance', {
        courseId: state.editingSession.courseId,
        attendanceDate: state.editingSession.attendanceDate,
        records,
      });
      closeEditSessionModal();
      Utils.showAlert('globalAlert', 'Session attendance updated.', 'success');
      await Promise.all([loadOverview(), loadSessionsHistory(), loadCourses()]);
    } catch (err) {
      Utils.showAlert('editSessionAlert', err.message || 'Failed to update attendance.', 'error');
    } finally {
      Utils.setButtonBusy(submitBtn, false);
    }
  });

  // -------------------- Defaulters & Export --------------------
  document.getElementById('filterDefaultersBtn').addEventListener('click', loadDefaulters);
  document.getElementById('exportFacultyCsvBtn').addEventListener('click', () => {
    const courseId = document.getElementById('defaulterSubjectFilter').value;
    window.location.href = `/api/faculty/reports/export${Utils.buildQuery({ courseId })}`;
  });

  async function loadDefaulters() {
    try {
      const courseId = document.getElementById('defaulterSubjectFilter').value;
      const { defaulters } = await Api.get(
        `/api/faculty/defaulters${Utils.buildQuery({ courseId })}`
      );
      const tbody = document.getElementById('defaultersBody');

      if (!defaulters || defaulters.length === 0) {
        tbody.innerHTML =
          '<tr><td colspan="6" class="empty-state">No students are below the minimum attendance threshold.</td></tr>';
        return;
      }

      tbody.innerHTML = defaulters
        .map(
          (d) => `
          <tr>
            <td><strong>${Utils.escapeHtml(d.registrationNumber)}</strong></td>
            <td>${Utils.escapeHtml(d.fullName || d.studentName)}</td>
            <td>${Utils.escapeHtml(d.email)}</td>
            <td>${Utils.escapeHtml(d.courseCode)} - ${Utils.escapeHtml(d.courseName)}</td>
            <td>${d.attendedCount} / ${d.totalConducted}</td>
            <td><span class="badge badge-danger">${d.attendancePercentage}%</span></td>
          </tr>
        `
        )
        .join('');
    } catch (err) {
      Utils.showAlert('globalAlert', err.message || 'Failed to load defaulters.', 'error');
    }
  }

  // -------------------- Leave Requests --------------------
  document.getElementById('filterFacultyLeavesBtn').addEventListener('click', loadFacultyLeaves);

  async function loadFacultyLeaves() {
    try {
      const query = Utils.buildQuery({
        status: document.getElementById('facultyLeaveStatusFilter').value,
      });
      const { leaveRequests } = await Api.get(`/api/leaves${query}`);
      const tbody = document.getElementById('facultyLeavesBody');
      if (!tbody) return;

      if (!leaveRequests || leaveRequests.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="empty-state">No leave requests found for your assigned students.</td></tr>';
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
                      <button type="button" class="btn btn-primary btn-sm" data-faculty-review-leave="${lr.id}" data-decision="Approved">Approve</button>
                      <button type="button" class="btn btn-danger btn-sm" data-faculty-review-leave="${lr.id}" data-decision="Rejected">Reject</button>
                    </div>`
                  : '-'
              }
            </td>
          </tr>
        `;
        })
        .join('');

      tbody.querySelectorAll('[data-faculty-review-leave]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          Utils.clearAlert('globalAlert');
          const leaveId = btn.dataset.facultyReviewLeave;
          const decision = btn.dataset.decision;
          try {
            Utils.setButtonBusy(btn, true, 'Saving...');
            const res = await Api.patch(`/api/leaves/${leaveId}/review`, { status: decision });
            Utils.showAlert('globalAlert', res.message || `Leave request ${decision.toLowerCase()}.`, 'success');
            await loadFacultyLeaves();
          } catch (err) {
            Utils.showAlert('globalAlert', err.message, 'error');
            Utils.setButtonBusy(btn, false);
          }
        });
      });
    } catch (err) {
      Utils.showAlert('globalAlert', err.message || 'Failed to load leave requests.', 'error');
    }
  }

  // -------------------- Announcements --------------------
  const facultyAnnouncementForm = document.getElementById('facultyAnnouncementForm');
  if (facultyAnnouncementForm) {
    facultyAnnouncementForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      Utils.clearAlert('facultyAnnouncementAlert');
      const publishBtn = document.getElementById('publishFacultyAnnBtn');
      const title = document.getElementById('facultyAnnTitle').value.trim();
      const targetRole = document.getElementById('facultyAnnTarget').value;
      const message = document.getElementById('facultyAnnMessage').value.trim();

      if (title.length < 3 || message.length < 3) {
        Utils.showAlert('facultyAnnouncementAlert', 'Title and message must each be at least 3 characters.', 'error');
        return;
      }

      try {
        Utils.setButtonBusy(publishBtn, true, 'Publishing...');
        const res = await Api.post('/api/announcements', { title, targetRole, message });
        Utils.showAlert('facultyAnnouncementAlert', res.message || 'Announcement published.', 'success');
        facultyAnnouncementForm.reset();
        await loadFacultyAnnouncements();
      } catch (err) {
        Utils.showAlert('facultyAnnouncementAlert', err.message, 'error');
      } finally {
        Utils.setButtonBusy(publishBtn, false);
      }
    });
  }

  document.getElementById('filterFacultyAnnBtn').addEventListener('click', loadFacultyAnnouncements);

  async function loadFacultyAnnouncements() {
    try {
      const query = Utils.buildQuery({
        targetRole: document.getElementById('facultyAnnFilter').value,
      });
      const { announcements } = await Api.get(`/api/announcements${query}`);
      const tbody = document.getElementById('facultyAnnouncementsBody');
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
      Utils.showAlert('globalAlert', err.message || 'Failed to load announcements.', 'error');
    }
  }

  // -------------------- Notifications --------------------
  document.getElementById('filterFacultyNotifBtn').addEventListener('click', loadFacultyNotifications);
  document.getElementById('facultyMarkAllReadBtn').addEventListener('click', async () => {
    Utils.clearAlert('globalAlert');
    const btn = document.getElementById('facultyMarkAllReadBtn');
    try {
      Utils.setButtonBusy(btn, true, 'Updating...');
      await Api.patch('/api/notifications/read-all');
      await loadFacultyNotifications();
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    } finally {
      Utils.setButtonBusy(btn, false);
    }
  });

  async function loadFacultyNotifications() {
    try {
      const filterEl = document.getElementById('facultyNotifUnreadFilter');
      const query = Utils.buildQuery({
        unreadOnly: filterEl ? filterEl.value : '',
      });
      const { unreadCount, notifications } = await Api.get(`/api/notifications${query}`);
      updateNotificationBadges(unreadCount);

      const markAllBtn = document.getElementById('facultyMarkAllReadBtn');
      if (markAllBtn) {
        markAllBtn.disabled = Number(unreadCount || 0) === 0;
      }

      const tbody = document.getElementById('facultyNotificationsBody');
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
                : `<button type="button" class="btn btn-secondary btn-sm" data-faculty-mark-read="${n.id}">Mark Read</button>`
            }</td>
          </tr>
        `
        )
        .join('');

      tbody.querySelectorAll('[data-faculty-mark-read]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          Utils.clearAlert('globalAlert');
          try {
            Utils.setButtonBusy(btn, true, 'Updating...');
            await Api.patch(`/api/notifications/${btn.dataset.facultyMarkRead}/read`);
            await loadFacultyNotifications();
          } catch (err) {
            Utils.showAlert('globalAlert', err.message, 'error');
            Utils.setButtonBusy(btn, false);
          }
        });
      });
    } catch (err) {
      Utils.showAlert('globalAlert', err.message || 'Failed to load notifications.', 'error');
    }
  }
});
