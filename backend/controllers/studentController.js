const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const {
  DEFAULT_ATTENDANCE_THRESHOLD,
  cleanString,
  isValidDateString,
  parseOptionalPositiveInt,
  normalizeAttendanceStatus,
} = require('../utils/validators');

async function queryStudentCourseBreakdown(studentId, minThreshold = DEFAULT_ATTENDANCE_THRESHOLD) {
  const [rows] = await pool.query(
    `
    SELECT
      c.id AS courseId,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      c.department,
      c.semester,
      c.academic_year AS academicYear,
      GROUP_CONCAT(DISTINCT fu.full_name ORDER BY fu.full_name SEPARATOR ', ') AS facultyNames,
      COUNT(a.id) AS totalConducted,
      COALESCE(SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END), 0) AS presentCount,
      COALESCE(SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END), 0) AS lateCount,
      COALESCE(SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absentCount,
      COALESCE(SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END), 0) AS attendedCount,
      COALESCE(
        ROUND((SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END) / NULLIF(COUNT(a.id), 0)) * 100, 1),
        0
      ) AS attendancePercentage
    FROM enrollments e
    JOIN courses c ON c.id = e.course_id
    LEFT JOIN faculty_courses fc ON fc.course_id = c.id
    LEFT JOIN users fu ON fu.id = fc.faculty_id
    LEFT JOIN attendance a ON a.course_id = c.id AND a.student_id = e.student_id
    WHERE e.student_id = ?
    GROUP BY c.id
    ORDER BY c.course_code ASC
  `,
    [studentId]
  );

  return rows.map((row) => {
    const conducted = Number(row.totalConducted || 0);
    const pct = Number(row.attendancePercentage || 0);
    let standing = 'No Sessions';
    if (conducted > 0) {
      standing = pct >= minThreshold ? 'Safe' : 'Shortage';
    }
    return {
      ...row,
      totalConducted: conducted,
      presentCount: Number(row.presentCount || 0),
      lateCount: Number(row.lateCount || 0),
      absentCount: Number(row.absentCount || 0),
      attendedCount: Number(row.attendedCount || 0),
      attendancePercentage: pct,
      standing,
    };
  });
}

const getOverview = asyncHandler(async (req, res) => {
  const studentId = req.user.id;
  const minThreshold = DEFAULT_ATTENDANCE_THRESHOLD;

  const courseBreakdown = await queryStudentCourseBreakdown(studentId, minThreshold);

  const totals = courseBreakdown.reduce(
    (acc, item) => {
      acc.totalConducted += item.totalConducted;
      acc.totalAttended += item.attendedCount;
      acc.presentCount += item.presentCount;
      acc.lateCount += item.lateCount;
      acc.absentCount += item.absentCount;
      if (item.standing === 'Shortage') {
        acc.shortageCoursesCount += 1;
      }
      return acc;
    },
    {
      totalConducted: 0,
      totalAttended: 0,
      presentCount: 0,
      lateCount: 0,
      absentCount: 0,
      shortageCoursesCount: 0,
    }
  );

  const overallPercentage =
    totals.totalConducted > 0
      ? Number(((totals.totalAttended / totals.totalConducted) * 100).toFixed(1))
      : 0;

  const [recentRecords] = await pool.query(
    `
    SELECT
      a.id,
      a.attendance_date AS attendanceDate,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      fu.full_name AS facultyName,
      a.status,
      a.remarks
    FROM attendance a
    JOIN courses c ON c.id = a.course_id
    JOIN users fu ON fu.id = a.faculty_id
    WHERE a.student_id = ?
    ORDER BY a.attendance_date DESC, a.id DESC
    LIMIT 10
  `,
    [studentId]
  );

  res.json({
    success: true,
    overview: {
      enrolledCoursesCount: courseBreakdown.length,
      ...totals,
      overallPercentage,
      minThreshold,
      courseBreakdown,
      recentRecords,
    },
  });
});

const getCourses = asyncHandler(async (req, res) => {
  const minThreshold = DEFAULT_ATTENDANCE_THRESHOLD;
  const courses = await queryStudentCourseBreakdown(req.user.id, minThreshold);

  res.json({
    success: true,
    minThreshold,
    courses,
  });
});

const getAttendanceRecords = asyncHandler(async (req, res) => {
  const courseId = parseOptionalPositiveInt(req.query.courseId, 'Course ID');
  const rawStatus = cleanString(req.query.status);
  const startDate = cleanString(req.query.startDate);
  const endDate = cleanString(req.query.endDate);

  const conditions = ['a.student_id = ?'];
  const params = [req.user.id];

  if (courseId) {
    conditions.push('c.id = ?');
    params.push(courseId);
  }
  if (rawStatus) {
    const normalizedStatus = normalizeAttendanceStatus(rawStatus);
    conditions.push('a.status = ?');
    params.push(normalizedStatus);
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

  const [records] = await pool.query(
    `
    SELECT
      a.id,
      a.attendance_date AS attendanceDate,
      c.id AS courseId,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      fu.full_name AS facultyName,
      a.status,
      a.remarks,
      a.updated_at AS updatedAt
    FROM attendance a
    JOIN courses c ON c.id = a.course_id
    JOIN users fu ON fu.id = a.faculty_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY a.attendance_date DESC, a.id DESC
  `,
    params
  );

  res.json({ success: true, records });
});

module.exports = {
  getOverview,
  getCourses,
  getAttendanceRecords,
};
