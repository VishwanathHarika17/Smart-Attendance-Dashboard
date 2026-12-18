document.addEventListener('DOMContentLoaded', async () => {
  const currentUser = await Layout.requireAuth('student');
  if (!currentUser) return;

  const nav = Layout.initNavigation(async (sectionId) => {
    Utils.clearAlert('globalAlert');
    if (sectionId === 'overview') await loadOverview();
    if (sectionId === 'courses') await loadCourses();
    if (sectionId === 'history') await loadAttendanceLog();
    if (sectionId === 'leaves') await loadLeaveRequests();
    if (sectionId === 'announcements') await loadAnnouncements();
    if (sectionId === 'notifications') await loadNotifications();
  });

  const topbarNotifBtn = document.getElementById('topbarNotifBtn');
  if (topbarNotifBtn) {
    topbarNotifBtn.addEventListener('click', () => nav.activate('notifications'));
  }

  const leaveStartInput = document.getElementById('leaveStartDate');
  const leaveEndInput = document.getElementById('leaveEndDate');
  if (leaveStartInput && !leaveStartInput.value) leaveStartInput.value = Utils.todayIso();
  if (leaveEndInput && !leaveEndInput.value) leaveEndInput.value = Utils.todayIso();

  await Promise.all([loadOverview(), loadCourses(), loadNotifications()]);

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

  // -------------------- Overview & 75% Warning --------------------
  async function loadOverview() {
    try {
      const { overview } = await Api.get('/api/student/overview');

      const warningEl = document.getElementById('studentAttendanceWarning');
      if (warningEl) {
        const shortageCourses = (overview.courseBreakdown || []).filter(
          (c) => c.standing === 'Shortage'
        );
        const hasOverallShortage =
          overview.totalConducted > 0 &&
          Number(overview.overallPercentage) < Number(overview.minThreshold);

        if (hasOverallShortage || shortageCourses.length > 0) {
          const courseCodes = shortageCourses.map((c) => c.courseCode).join(', ');
          const parts = [];
          if (hasOverallShortage) {
            parts.push(
              `Your overall attendance (${overview.overallPercentage}%) is below the ${overview.minThreshold}% requirement.`
            );
          }
          if (shortageCourses.length > 0) {
            parts.push(
              `${shortageCourses.length} course(s) below ${overview.minThreshold}%: ${courseCodes}.`
            );
          }
          warningEl.textContent = `Attendance Warning: ${parts.join(' ')}`;
          warningEl.classList.remove('hidden');
        } else {
          warningEl.classList.add('hidden');
          warningEl.textContent = '';
        }
      }

      const grid = document.getElementById('studentStatsGrid');
      const standingLabel =
        overview.totalConducted === 0
          ? 'No classes recorded'
          : overview.overallPercentage >= overview.minThreshold
          ? `Above ${overview.minThreshold}% requirement`
          : `Below ${overview.minThreshold}% requirement`;

      grid.innerHTML = `
        <div class="stat-card">
          <div class="stat-label">Overall Attendance</div>
          <div class="stat-value">${overview.overallPercentage}%</div>
          <div class="stat-sub">${standingLabel}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Classes Attended</div>
          <div class="stat-value">${overview.totalAttended} / ${overview.totalConducted}</div>
          <div class="stat-sub">${overview.presentCount} Present · ${overview.lateCount} Late</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Enrolled Courses</div>
          <div class="stat-value">${overview.enrolledCoursesCount}</div>
          <div class="stat-sub">${overview.absentCount} total absences</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Shortage Alerts</div>
          <div class="stat-value">${overview.shortageCoursesCount}</div>
          <div class="stat-sub">Courses under ${overview.minThreshold}%</div>
        </div>
      `;

      Charts.renderBarChart('studentSubjectChart', {
        labels: overview.courseBreakdown.map((c) => c.courseCode),
        data: overview.courseBreakdown.map((c) => Number(c.attendancePercentage)),
      });

      Charts.renderDoughnutChart('studentStatusChart', {
        labels: ['Present', 'Late', 'Absent'],
        data: [overview.presentCount, overview.lateCount, overview.absentCount],
      });

      const tbody = document.getElementById('studentRecentBody');
      if (overview.recentRecords.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No attendance records yet.</td></tr>';
      } else {
        tbody.innerHTML = overview.recentRecords
          .map(
            (r) => `
            <tr>
              <td>${Utils.formatDate(r.attendanceDate)}</td>
              <td><strong>${Utils.escapeHtml(r.courseCode)}</strong> ${Utils.escapeHtml(r.courseName)}</td>
              <td>${Utils.escapeHtml(r.facultyName || '-')}</td>
              <td>${Utils.statusBadge(r.status)}</td>
              <td>${Utils.escapeHtml(r.remarks || '-')}</td>
            </tr>
          `
          )
          .join('');
      }
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // -------------------- Course-wise Attendance --------------------
  async function loadCourses() {
    try {
      const { courses } = await Api.get('/api/student/courses');

      const logCourseFilter = document.getElementById('logCourseFilter');
      if (logCourseFilter) {
        const previousVal = logCourseFilter.value;
        const options = courses
          .map(
            (c) =>
              `<option value="${c.courseId}">${Utils.escapeHtml(c.courseCode)} - ${Utils.escapeHtml(c.courseName)}</option>`
          )
          .join('');
        logCourseFilter.innerHTML = `<option value="">All Courses</option>${options}`;
        if (previousVal) logCourseFilter.value = previousVal;
      }

      const tbody = document.getElementById('studentCoursesBody');
      if (courses.length === 0) {
        tbody.innerHTML =
          '<tr><td colspan="9" class="empty-state">You are not enrolled in any courses yet.</td></tr>';
        return;
      }

      tbody.innerHTML = courses
        .map(
          (c) => `
          <tr>
            <td><strong>${Utils.escapeHtml(c.courseCode)}</strong></td>
            <td>${Utils.escapeHtml(c.courseName)}</td>
            <td>${Utils.escapeHtml(c.facultyNames || 'Unassigned')}</td>
            <td>${c.totalConducted}</td>
            <td>${c.presentCount}</td>
            <td>${c.lateCount}</td>
            <td>${c.absentCount}</td>
            <td><strong>${c.attendancePercentage}%</strong></td>
            <td>${Utils.statusBadge(c.standing)}</td>
          </tr>
        `
        )
        .join('');
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // -------------------- Attendance History --------------------
  document.getElementById('filterLogBtn').addEventListener('click', loadAttendanceLog);

  async function loadAttendanceLog() {
    try {
      const query = Utils.buildQuery({
        courseId: document.getElementById('logCourseFilter').value,
        status: document.getElementById('logStatusFilter').value,
        startDate: document.getElementById('logStartDate').value,
        endDate: document.getElementById('logEndDate').value,
      });

      const { records } = await Api.get(`/api/student/records${query}`);
      const tbody = document.getElementById('studentLogBody');

      if (records.length === 0) {
        tbody.innerHTML =
          '<tr><td colspan="5" class="empty-state">No attendance records match your filters.</td></tr>';
        return;
      }

      tbody.innerHTML = records
        .map(
          (r) => `
          <tr>
            <td>${Utils.formatDate(r.attendanceDate)}</td>
            <td><strong>${Utils.escapeHtml(r.courseCode)}</strong> ${Utils.escapeHtml(r.courseName)}</td>
            <td>${Utils.escapeHtml(r.facultyName || '-')}</td>
            <td>${Utils.statusBadge(r.status)}</td>
            <td>${Utils.escapeHtml(r.remarks || '-')}</td>
          </tr>
        `
        )
        .join('');
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // -------------------- Leave Requests --------------------
  const leaveForm = document.getElementById('leaveRequestForm');
  const submitLeaveBtn = document.getElementById('submitLeaveBtn');

  leaveForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    Utils.clearAlert('leaveFormAlert');

    const startDate = document.getElementById('leaveStartDate').value;
    const endDate = document.getElementById('leaveEndDate').value;
    const reason = document.getElementById('leaveReason').value.trim();

    if (!startDate || !endDate) {
      Utils.showAlert('leaveFormAlert', 'Please select both start and end dates.', 'error');
      return;
    }
    if (endDate < startDate) {
      Utils.showAlert('leaveFormAlert', 'End date cannot be earlier than start date.', 'error');
      return;
    }
    if (reason.length < 3) {
      Utils.showAlert('leaveFormAlert', 'Reason must be at least 3 characters.', 'error');
      return;
    }

    try {
      Utils.setButtonBusy(submitLeaveBtn, true, 'Submitting...');
      const res = await Api.post('/api/leaves', { startDate, endDate, reason });
      Utils.showAlert('leaveFormAlert', res.message || 'Leave request submitted.', 'success');
      document.getElementById('leaveReason').value = '';
      await loadLeaveRequests();
    } catch (err) {
      Utils.showAlert('leaveFormAlert', err.message, 'error');
    } finally {
      Utils.setButtonBusy(submitLeaveBtn, false);
    }
  });

  document.getElementById('filterLeavesBtn').addEventListener('click', loadLeaveRequests);

  async function loadLeaveRequests() {
    try {
      const query = Utils.buildQuery({
        status: document.getElementById('leaveStatusFilter').value,
      });
      const { leaveRequests } = await Api.get(`/api/leaves${query}`);
      const tbody = document.getElementById('studentLeavesBody');

      if (leaveRequests.length === 0) {
        tbody.innerHTML =
          '<tr><td colspan="6" class="empty-state">No leave requests found.</td></tr>';
        return;
      }

      tbody.innerHTML = leaveRequests
        .map(
          (lr) => `
          <tr>
            <td>${Utils.formatDate(lr.startDate)}</td>
            <td>${Utils.formatDate(lr.endDate)}</td>
            <td>${Utils.escapeHtml(lr.reason)}</td>
            <td>${Utils.statusBadge(lr.status)}</td>
            <td>${Utils.escapeHtml(lr.reviewedByName || '-')}</td>
            <td>${formatTimestampDate(lr.createdAt)}</td>
          </tr>
        `
        )
        .join('');
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    }
  }

  // -------------------- Announcements --------------------
  document
    .getElementById('filterAnnouncementsBtn')
    .addEventListener('click', loadAnnouncements);

  async function loadAnnouncements() {
    try {
      const query = Utils.buildQuery({
        targetRole: document.getElementById('announcementTargetFilter').value,
      });
      const { announcements } = await Api.get(`/api/announcements${query}`);
      const tbody = document.getElementById('studentAnnouncementsBody');

      if (announcements.length === 0) {
        tbody.innerHTML =
          '<tr><td colspan="5" class="empty-state">No announcements available.</td></tr>';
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
  document
    .getElementById('filterNotificationsBtn')
    .addEventListener('click', loadNotifications);

  document.getElementById('markAllReadBtn').addEventListener('click', async () => {
    Utils.clearAlert('globalAlert');
    const btn = document.getElementById('markAllReadBtn');
    try {
      Utils.setButtonBusy(btn, true, 'Updating...');
      await Api.patch('/api/notifications/read-all');
      await loadNotifications();
    } catch (err) {
      Utils.showAlert('globalAlert', err.message, 'error');
    } finally {
      Utils.setButtonBusy(btn, false);
    }
  });

  async function loadNotifications() {
    try {
      const query = Utils.buildQuery({
        unreadOnly: document.getElementById('notifUnreadFilter').value,
      });
      const { unreadCount, notifications } = await Api.get(`/api/notifications${query}`);
      updateNotificationBadges(unreadCount);

      const markAllBtn = document.getElementById('markAllReadBtn');
      if (markAllBtn) {
        markAllBtn.disabled = Number(unreadCount || 0) === 0;
      }

      const tbody = document.getElementById('studentNotificationsBody');
      if (!tbody) return;

      if (notifications.length === 0) {
        tbody.innerHTML =
          '<tr><td colspan="4" class="empty-state">No notifications found.</td></tr>';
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
                : `<button type="button" class="btn btn-secondary btn-sm" data-mark-read="${n.id}">Mark Read</button>`
            }</td>
          </tr>
        `
        )
        .join('');

      tbody.querySelectorAll('[data-mark-read]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          Utils.clearAlert('globalAlert');
          try {
            Utils.setButtonBusy(btn, true, 'Updating...');
            await Api.patch(`/api/notifications/${btn.dataset.markRead}/read`);
            await loadNotifications();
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
});
