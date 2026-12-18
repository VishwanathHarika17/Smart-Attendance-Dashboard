const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const {
  ALLOWED_LEAVE_STATUSES,
  cleanString,
  isValidDateString,
  parsePositiveInt,
  parseOptionalPositiveInt,
  normalizeFromList,
} = require('../utils/validators');

const submitLeaveRequest = asyncHandler(async (req, res) => {
  const studentId = req.user.id;
  const startDate = cleanString(req.body.startDate);
  const endDate = cleanString(req.body.endDate);
  const reason = cleanString(req.body.reason);

  if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
    throw new AppError('Valid startDate and endDate (YYYY-MM-DD) are required.', 400);
  }
  if (endDate < startDate) {
    throw new AppError('endDate cannot be earlier than startDate.', 400);
  }
  if (reason.length < 3 || reason.length > 2000) {
    throw new AppError('Reason must be between 3 and 2000 characters.', 400);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [insertResult] = await connection.query(
      `INSERT INTO leave_requests (student_id, start_date, end_date, reason, status)
       VALUES (?, ?, ?, ?, 'Pending')`,
      [studentId, startDate, endDate, reason]
    );

    const leaveId = insertResult.insertId;

    // Notify faculty members teaching courses in which this student is enrolled
    const [facultyRows] = await connection.query(
      `SELECT DISTINCT fc.faculty_id
       FROM enrollments e
       JOIN faculty_courses fc ON fc.course_id = e.course_id
       JOIN users u ON u.id = fc.faculty_id
       WHERE e.student_id = ? AND u.role = 'faculty' AND u.is_active = 1`,
      [studentId]
    );

    if (facultyRows.length > 0) {
      const noteMsg = `New leave request from ${req.user.full_name} (${startDate} to ${endDate}) awaiting review.`;
      const notifValues = facultyRows.map((row) => [row.faculty_id, noteMsg]);
      await connection.query(
        'INSERT INTO notifications (user_id, message) VALUES ?',
        [notifValues]
      );
    }

    await connection.commit();

    res.status(201).json({
      success: true,
      message: 'Leave request submitted successfully.',
      leaveRequest: {
        id: leaveId,
        studentId,
        startDate,
        endDate,
        reason,
        status: 'Pending',
      },
    });
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
});

const listLeaveRequests = asyncHandler(async (req, res) => {
  const statusParam = cleanString(req.query.status);
  const studentIdParam = parseOptionalPositiveInt(req.query.studentId, 'Student ID');

  const conditions = [];
  const params = [];

  if (statusParam) {
    const normalizedStatus = normalizeFromList(
      statusParam,
      ALLOWED_LEAVE_STATUSES,
      'leave status'
    );
    conditions.push('lr.status = ?');
    params.push(normalizedStatus);
  }

  if (req.user.role === 'student') {
    conditions.push('lr.student_id = ?');
    params.push(req.user.id);
  } else if (req.user.role === 'faculty') {
    conditions.push(`EXISTS (
      SELECT 1
      FROM enrollments e
      JOIN faculty_courses fc ON fc.course_id = e.course_id
      WHERE e.student_id = lr.student_id AND fc.faculty_id = ?
    )`);
    params.push(req.user.id);
    if (studentIdParam) {
      conditions.push('lr.student_id = ?');
      params.push(studentIdParam);
    }
  } else if (req.user.role === 'admin' && studentIdParam) {
    conditions.push('lr.student_id = ?');
    params.push(studentIdParam);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [rows] = await pool.query(
    `
    SELECT
      lr.id,
      lr.student_id AS studentId,
      su.full_name AS studentName,
      su.registration_number AS registrationNumber,
      su.department,
      lr.start_date AS startDate,
      lr.end_date AS endDate,
      lr.reason,
      lr.status,
      lr.reviewed_by AS reviewedBy,
      ru.full_name AS reviewedByName,
      lr.created_at AS createdAt
    FROM leave_requests lr
    JOIN users su ON su.id = lr.student_id
    LEFT JOIN users ru ON ru.id = lr.reviewed_by
    ${whereClause}
    ORDER BY (lr.status = 'Pending') DESC, lr.created_at DESC, lr.id DESC
  `,
    params
  );

  res.json({ success: true, leaveRequests: rows });
});

const reviewLeaveRequest = asyncHandler(async (req, res) => {
  const leaveId = parsePositiveInt(req.params.id, 'Leave Request ID');
  const decision = normalizeFromList(
    req.body.status,
    ['Approved', 'Rejected'],
    'review status'
  );

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT lr.id, lr.student_id, lr.start_date, lr.end_date, lr.status
       FROM leave_requests lr
       WHERE lr.id = ?
       FOR UPDATE`,
      [leaveId]
    );

    if (rows.length === 0) {
      throw new AppError('Leave request not found.', 404);
    }

    const leave = rows[0];

    if (req.user.role === 'faculty') {
      const [relRows] = await connection.query(
        `SELECT 1
         FROM enrollments e
         JOIN faculty_courses fc ON fc.course_id = e.course_id
         WHERE e.student_id = ? AND fc.faculty_id = ?
         LIMIT 1`,
        [leave.student_id, req.user.id]
      );
      if (relRows.length === 0) {
        throw new AppError(
          'You are not authorized to review leave requests for students outside your assigned courses.',
          403
        );
      }
    }

    if (leave.status !== 'Pending') {
      throw new AppError(`Leave request has already been ${leave.status.toLowerCase()}.`, 409);
    }

    await connection.query(
      `UPDATE leave_requests
       SET status = ?, reviewed_by = ?
       WHERE id = ?`,
      [decision, req.user.id, leaveId]
    );

    const notificationMessage = `Your leave request (${leave.start_date} to ${leave.end_date}) has been ${decision.toLowerCase()} by ${req.user.full_name}.`;
    await connection.query(
      'INSERT INTO notifications (user_id, message) VALUES (?, ?)',
      [leave.student_id, notificationMessage]
    );

    await connection.commit();

    res.json({
      success: true,
      message: `Leave request ${decision.toLowerCase()} successfully.`,
      leaveRequest: {
        id: leaveId,
        studentId: leave.student_id,
        status: decision,
        reviewedBy: req.user.id,
      },
    });
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
});

module.exports = {
  submitLeaveRequest,
  listLeaveRequests,
  reviewLeaveRequest,
};
