const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { toCsv } = require('../utils/csvExporter');
const {
  DEFAULT_ATTENDANCE_THRESHOLD,
  cleanString,
  isValidDateString,
  parsePositiveInt,
  parseOptionalPositiveInt,
  normalizeAttendanceStatus,
} = require('../utils/validators');

async function verifyCourseAssignment(courseId, facultyId) {
  const [rows] = await pool.query(
    `SELECT c.id, c.course_code AS courseCode, c.course_name AS courseName,
            c.department, c.semester, c.academic_year AS academicYear
     FROM courses c
     JOIN faculty_courses fc ON fc.course_id = c.id
     WHERE c.id = ? AND fc.faculty_id = ?`,
    [courseId, facultyId]
  );

  if (rows.length === 0) {
    throw new AppError('Course not found or not assigned to you.', 404);
  }
  return rows[0];
}

async function saveCourseAttendance({ courseId, facultyId, changedBy, attendanceDate, records }) {
  if (!Array.isArray(records) || records.length === 0) {
    throw new AppError('At least one student attendance record is required.', 400);
  }

  const seenStudents = new Set();
  const normalizedRecords = records.map((item) => {
    const studentId = parsePositiveInt(item.studentId, 'Student ID');
    if (seenStudents.has(studentId)) {
      throw new AppError(`Duplicate student ID ${studentId} in attendance submission.`, 400);
    }
    seenStudents.add(studentId);

    const status = normalizeAttendanceStatus(item.status);
    const remarks = item.remarks ? cleanString(item.remarks).slice(0, 255) : null;
    return { studentId, status, remarks: remarks || null };
  });

  // Verify each target user is an active student enrolled in the selected course
  const [enrolledRows] = await pool.query(
    `SELECT e.student_id
     FROM enrollments e
     JOIN users u ON u.id = e.student_id
     WHERE e.course_id = ? AND u.role = 'student' AND u.is_active = 1`,
    [courseId]
  );
  const enrolledSet = new Set(enrolledRows.map((row) => row.student_id));

  for (const record of normalizedRecords) {
    if (!enrolledSet.has(record.studentId)) {
      throw new AppError(
        `Student ID ${record.studentId} is not an active enrolled student for this course.`,
        400
      );
    }
  }

  const connection = await pool.getConnection();
  let insertedCount = 0;
  let updatedCount = 0;
  let auditLoggedCount = 0;

  try {
    await connection.beginTransaction();

    for (const record of normalizedRecords) {
      const [existingRows] = await connection.query(
        `SELECT id, status
         FROM attendance
         WHERE student_id = ? AND course_id = ? AND attendance_date = ?
         FOR UPDATE`,
        [record.studentId, courseId, attendanceDate]
      );

      if (existingRows.length === 0) {
        await connection.query(
          `INSERT INTO attendance (student_id, course_id, faculty_id, attendance_date, status, remarks)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [record.studentId, courseId, facultyId, attendanceDate, record.status, record.remarks]
        );
        insertedCount += 1;
      } else {
        const existing = existingRows[0];
        await connection.query(
          `UPDATE attendance
           SET status = ?, remarks = ?, faculty_id = ?
           WHERE id = ?`,
          [record.status, record.remarks, facultyId, existing.id]
        );
        updatedCount += 1;

        // Only log when status actually changes to prevent duplicate/no-op audit entries
        if (existing.status !== record.status) {
          await connection.query(
            `INSERT INTO attendance_audit_logs (attendance_id, changed_by, old_status, new_status)
             VALUES (?, ?, ?, ?)`,
            [existing.id, changedBy, existing.status, record.status]
          );
          auditLoggedCount += 1;
        }
      }
    }

    await connection.commit();
    return { insertedCount, updatedCount, auditLoggedCount };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

const getOverview = asyncHandler(async (req, res) => {
  const facultyId = req.user.id;
  const minThreshold = DEFAULT_ATTENDANCE_THRESHOLD;

  const [courseStats] = await pool.query(
    `
    SELECT
      c.id AS courseId,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      c.department,
      c.semester,
      c.academic_year AS academicYear,
      COUNT(DISTINCT e.student_id) AS enrolledCount,
      COUNT(DISTINCT a.attendance_date) AS sessionsCount,
      COUNT(a.id) AS totalRecords,
      COALESCE(SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END), 0) AS attendedCount,
      COALESCE(
        ROUND((SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END) / NULLIF(COUNT(a.id), 0)) * 100, 1),
        0
      ) AS attendanceRate
    FROM courses c
    JOIN faculty_courses fc ON fc.course_id = c.id
    LEFT JOIN enrollments e ON e.course_id = c.id
    LEFT JOIN attendance a ON a.course_id = c.id
    WHERE fc.faculty_id = ?
    GROUP BY c.id
    ORDER BY c.course_code ASC
  `,
    [facultyId]
  );

  const [[defaulterCountRow]] = await pool.query(
    `
    SELECT COUNT(*) AS defaultersCount FROM (
      SELECT
        e.student_id,
        e.course_id,
        ROUND((SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END) / COUNT(a.id)) * 100, 1) AS pct
      FROM enrollments e
      JOIN faculty_courses fc ON fc.course_id = e.course_id
      JOIN attendance a ON a.course_id = e.course_id AND a.student_id = e.student_id
      WHERE fc.faculty_id = ?
      GROUP BY e.student_id, e.course_id
      HAVING COUNT(a.id) > 0 AND pct < ?
    ) AS d
  `,
    [facultyId, minThreshold]
  );

  const [recentSessions] = await pool.query(
    `
    SELECT
      a.course_id AS courseId,
      a.attendance_date AS attendanceDate,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      COUNT(a.id) AS totalMarked,
      SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS presentCount,
      SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) AS lateCount,
      SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absentCount
    FROM attendance a
    JOIN courses c ON c.id = a.course_id
    JOIN faculty_courses fc ON fc.course_id = c.id
    WHERE fc.faculty_id = ?
    GROUP BY a.course_id, a.attendance_date, c.course_code, c.course_name
    ORDER BY a.attendance_date DESC, a.course_id ASC
    LIMIT 8
  `,
    [facultyId]
  );

  const totalSessionsConducted = courseStats.reduce(
    (sum, c) => sum + Number(c.sessionsCount || 0),
    0
  );
  const totalRecords = courseStats.reduce(
    (sum, c) => sum + Number(c.totalRecords || 0),
    0
  );
  const totalAttended = courseStats.reduce(
    (sum, c) => sum + Number(c.attendedCount || 0),
    0
  );
  const averageAttendanceRate =
    totalRecords > 0 ? Number(((totalAttended / totalRecords) * 100).toFixed(1)) : 0;

  res.json({
    success: true,
    overview: {
      assignedCoursesCount: courseStats.length,
      totalSessionsConducted,
      averageAttendanceRate,
      defaultersCount: defaulterCountRow.defaultersCount || 0,
      minThreshold,
      courseStats,
      recentSessions,
    },
  });
});

const listAssignedCourses = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `
    SELECT
      c.id,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      c.department,
      c.semester,
      c.academic_year AS academicYear,
      COUNT(DISTINCT e.student_id) AS enrolledCount,
      COUNT(DISTINCT a.attendance_date) AS sessionCount
    FROM courses c
    JOIN faculty_courses fc ON fc.course_id = c.id
    LEFT JOIN enrollments e ON e.course_id = c.id
    LEFT JOIN attendance a ON a.course_id = c.id
    WHERE fc.faculty_id = ?
    GROUP BY c.id
    ORDER BY c.course_code ASC
  `,
    [req.user.id]
  );

  res.json({ success: true, courses: rows });
});

const getCourseStudentsForAttendance = asyncHandler(async (req, res) => {
  const courseId = parsePositiveInt(req.params.courseId, 'Course ID');
  const course = await verifyCourseAssignment(courseId, req.user.id);

  const date = cleanString(req.query.date);
  if (date && !isValidDateString(date)) {
    throw new AppError('Invalid date format. Use YYYY-MM-DD.', 400);
  }

  const [students] = await pool.query(
    `
    SELECT
      u.id,
      u.full_name AS fullName,
      u.registration_number AS registrationNumber,
      u.email,
      u.department,
      a.id AS attendanceId,
      a.status AS existingStatus,
      a.remarks AS existingRemarks
    FROM enrollments e
    JOIN users u ON u.id = e.student_id
    LEFT JOIN attendance a
      ON a.student_id = u.id AND a.course_id = e.course_id AND a.attendance_date = ?
    WHERE e.course_id = ? AND u.role = 'student' AND u.is_active = 1
    ORDER BY u.registration_number ASC
  `,
    [date || '1900-01-01', courseId]
  );

  res.json({
    success: true,
    course,
    attendanceDate: date || null,
    students,
  });
});

const markAttendance = asyncHandler(async (req, res) => {
  const courseId = parsePositiveInt(req.body.courseId, 'Course ID');
  await verifyCourseAssignment(courseId, req.user.id);

  const attendanceDate = cleanString(req.body.attendanceDate);
  if (!isValidDateString(attendanceDate)) {
    throw new AppError('Valid attendanceDate (YYYY-MM-DD) is required.', 400);
  }

  const summary = await saveCourseAttendance({
    courseId,
    facultyId: req.user.id,
    changedBy: req.user.id,
    attendanceDate,
    records: req.body.records,
  });

  res.status(201).json({
    success: true,
    message: 'Attendance saved successfully.',
    ...summary,
  });
});

const updateAttendanceRecord = asyncHandler(async (req, res) => {
  const attendanceId = parsePositiveInt(req.params.attendanceId, 'Attendance ID');
  const newStatus = normalizeAttendanceStatus(req.body.status);
  const remarks = req.body.remarks !== undefined
    ? cleanString(req.body.remarks).slice(0, 255) || null
    : undefined;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT a.id, a.course_id, a.status, a.remarks
       FROM attendance a
       JOIN faculty_courses fc ON fc.course_id = a.course_id
       WHERE a.id = ? AND fc.faculty_id = ?
       FOR UPDATE`,
      [attendanceId, req.user.id]
    );

    if (rows.length === 0) {
      throw new AppError('Attendance record not found or not assigned to you.', 404);
    }

    const existing = rows[0];
    const nextRemarks = remarks !== undefined ? remarks : existing.remarks;

    await connection.query(
      `UPDATE attendance
       SET status = ?, remarks = ?, faculty_id = ?
       WHERE id = ?`,
      [newStatus, nextRemarks, req.user.id, attendanceId]
    );

    let auditLogged = false;
    if (existing.status !== newStatus) {
      await connection.query(
        `INSERT INTO attendance_audit_logs (attendance_id, changed_by, old_status, new_status)
         VALUES (?, ?, ?, ?)`,
        [attendanceId, req.user.id, existing.status, newStatus]
      );
      auditLogged = true;
    }

    await connection.commit();
    res.json({
      success: true,
      message: 'Attendance record updated successfully.',
      auditLogged,
    });
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
});

const listSessions = asyncHandler(async (req, res) => {
  const courseId = parseOptionalPositiveInt(req.query.courseId, 'Course ID');
  const startDate = cleanString(req.query.startDate);
  const endDate = cleanString(req.query.endDate);

  const conditions = ['fc.faculty_id = ?'];
  const params = [req.user.id];

  if (courseId) {
    conditions.push('a.course_id = ?');
    params.push(courseId);
  }
  if (startDate) {
    if (!isValidDateString(startDate)) {
      throw new AppError('Invalid startDate format. Use YYYY-MM-DD.', 400);
    }
    conditions.push('a.attendance_date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    if (!isValidDateString(endDate)) {
      throw new AppError('Invalid endDate format. Use YYYY-MM-DD.', 400);
    }
    conditions.push('a.attendance_date <= ?');
    params.push(endDate);
  }

  const [sessions] = await pool.query(
    `
    SELECT
      a.course_id AS courseId,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      a.attendance_date AS attendanceDate,
      COUNT(a.id) AS totalMarked,
      SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS presentCount,
      SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) AS lateCount,
      SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absentCount
    FROM attendance a
    JOIN courses c ON c.id = a.course_id
    JOIN faculty_courses fc ON fc.course_id = c.id
    WHERE ${conditions.join(' AND ')}
    GROUP BY a.course_id, a.attendance_date, c.course_code, c.course_name
    ORDER BY a.attendance_date DESC, c.course_code ASC
  `,
    params
  );

  res.json({ success: true, sessions });
});

const getDefaulters = asyncHandler(async (req, res) => {
  const minThreshold = DEFAULT_ATTENDANCE_THRESHOLD;
  const courseId = parseOptionalPositiveInt(req.query.courseId, 'Course ID');

  const conditions = ['fc.faculty_id = ?', "u.role = 'student'", 'u.is_active = 1'];
  const params = [req.user.id];

  if (courseId) {
    conditions.push('c.id = ?');
    params.push(courseId);
  }

  params.push(minThreshold);

  const [defaulters] = await pool.query(
    `
    SELECT
      u.id AS studentId,
      u.registration_number AS registrationNumber,
      u.full_name AS studentName,
      u.email,
      c.id AS courseId,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      COUNT(a.id) AS totalConducted,
      SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END) AS attendedCount,
      SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absentCount,
      ROUND((SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END) / COUNT(a.id)) * 100, 1) AS attendancePercentage
    FROM enrollments e
    JOIN users u ON u.id = e.student_id
    JOIN courses c ON c.id = e.course_id
    JOIN faculty_courses fc ON fc.course_id = c.id
    JOIN attendance a ON a.course_id = c.id AND a.student_id = u.id
    WHERE ${conditions.join(' AND ')}
    GROUP BY u.id, c.id
    HAVING COUNT(a.id) > 0 AND attendancePercentage < ?
    ORDER BY attendancePercentage ASC, u.registration_number ASC
  `,
    params
  );

  res.json({
    success: true,
    minThreshold,
    defaulters,
  });
});

const exportFacultyReport = asyncHandler(async (req, res) => {
  const courseId = parseOptionalPositiveInt(req.query.courseId, 'Course ID');
  const startDate = cleanString(req.query.startDate);
  const endDate = cleanString(req.query.endDate);

  if (startDate && !isValidDateString(startDate)) {
    throw new AppError('Invalid startDate format. Use YYYY-MM-DD.', 400);
  }
  if (endDate && !isValidDateString(endDate)) {
    throw new AppError('Invalid endDate format. Use YYYY-MM-DD.', 400);
  }

  const params = [];
  if (startDate) params.push(startDate);
  if (endDate) params.push(endDate);
  params.push(req.user.id);
  if (courseId) params.push(courseId);

  const [rows] = await pool.query(
    `
    SELECT
      u.registration_number AS registrationNumber,
      u.full_name AS studentName,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      COUNT(a.id) AS totalConducted,
      COALESCE(SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END), 0) AS presentCount,
      COALESCE(SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END), 0) AS lateCount,
      COALESCE(SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absentCount,
      COALESCE(
        ROUND((SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END) / NULLIF(COUNT(a.id), 0)) * 100, 1),
        0
      ) AS attendancePercentage
    FROM enrollments e
    JOIN users u ON u.id = e.student_id
    JOIN courses c ON c.id = e.course_id
    JOIN faculty_courses fc ON fc.course_id = c.id
    LEFT JOIN attendance a ON a.course_id = c.id
      AND a.student_id = u.id
      ${startDate ? 'AND a.attendance_date >= ?' : ''}
      ${endDate ? 'AND a.attendance_date <= ?' : ''}
    WHERE fc.faculty_id = ?
      ${courseId ? 'AND c.id = ?' : ''}
    GROUP BY u.id, c.id
    ORDER BY c.course_code ASC, u.registration_number ASC
  `,
    params
  );

  const csv = toCsv(
    [
      { key: 'registrationNumber', label: 'Registration Number' },
      { key: 'studentName', label: 'Student Name' },
      { key: 'courseCode', label: 'Course Code' },
      { key: 'courseName', label: 'Course Name' },
      { key: 'totalConducted', label: 'Total Classes' },
      { key: 'presentCount', label: 'Present' },
      { key: 'lateCount', label: 'Late' },
      { key: 'absentCount', label: 'Absent' },
      { key: 'attendancePercentage', label: 'Attendance %' },
    ],
    rows
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="faculty-attendance-report.csv"');
  res.status(200).send(csv);
});

module.exports = {
  getOverview,
  listAssignedCourses,
  getCourseStudentsForAttendance,
  markAttendance,
  updateAttendanceRecord,
  listSessions,
  getDefaulters,
  exportFacultyReport,
};
