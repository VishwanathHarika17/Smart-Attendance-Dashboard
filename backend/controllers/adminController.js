const bcrypt = require('bcrypt');
const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { toCsv } = require('../utils/csvExporter');
const {
  DEFAULT_ATTENDANCE_THRESHOLD,
  cleanString,
  isValidEmail,
  isValidDateString,
  parsePositiveInt,
  parseOptionalPositiveInt,
  validatePasswordStrength,
  validateRole,
} = require('../utils/validators');

const BCRYPT_ROUNDS = 10;

// -------------------- Overview --------------------

const getOverview = asyncHandler(async (_req, res) => {
  const minThreshold = DEFAULT_ATTENDANCE_THRESHOLD;

  const [[counts]] = await pool.query(`
    SELECT
      (SELECT COUNT(*) FROM users WHERE role = 'student' AND is_active = 1) AS totalStudents,
      (SELECT COUNT(*) FROM users WHERE role = 'faculty' AND is_active = 1) AS totalFaculty,
      (SELECT COUNT(*) FROM courses) AS totalCourses,
      (SELECT COUNT(DISTINCT department) FROM courses) AS totalDepartments
  `);

  const [[overallStats]] = await pool.query(`
    SELECT
      COUNT(*) AS totalRecords,
      COALESCE(SUM(CASE WHEN status IN ('Present', 'Late') THEN 1 ELSE 0 END), 0) AS attendedRecords
    FROM attendance
  `);

  const [[todayStats]] = await pool.query(`
    SELECT
      COUNT(DISTINCT CONCAT(course_id, '-', attendance_date)) AS todaySessionsCount,
      COUNT(*) AS todayRecords,
      COALESCE(SUM(CASE WHEN status IN ('Present', 'Late') THEN 1 ELSE 0 END), 0) AS todayAttended
    FROM attendance
    WHERE attendance_date = CURDATE()
  `);

  const [[lowAttendance]] = await pool.query(
    `
    SELECT COUNT(*) AS lowCount FROM (
      SELECT
        u.id,
        ROUND(
          (SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END) / COUNT(a.id)) * 100,
          1
        ) AS pct
      FROM users u
      JOIN attendance a ON a.student_id = u.id
      WHERE u.role = 'student' AND u.is_active = 1
      GROUP BY u.id
      HAVING COUNT(a.id) > 0 AND pct < ?
    ) AS sub
  `,
    [minThreshold]
  );

  const [departmentAttendance] = await pool.query(`
    SELECT
      c.department,
      COUNT(a.id) AS totalRecords,
      COALESCE(SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END), 0) AS attendedCount,
      COALESCE(
        ROUND((SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END) / NULLIF(COUNT(a.id), 0)) * 100, 1),
        0
      ) AS attendanceRate
    FROM courses c
    LEFT JOIN attendance a ON a.course_id = c.id
    GROUP BY c.department
    ORDER BY c.department ASC
  `);

  const [dailyTrend] = await pool.query(`
    SELECT
      a.attendance_date AS attendanceDate,
      COUNT(a.id) AS totalRecords,
      COALESCE(SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END), 0) AS attendedCount,
      COALESCE(
        ROUND((SUM(CASE WHEN a.status IN ('Present', 'Late') THEN 1 ELSE 0 END) / NULLIF(COUNT(a.id), 0)) * 100, 1),
        0
      ) AS attendanceRate
    FROM attendance a
    GROUP BY a.attendance_date
    ORDER BY a.attendance_date DESC
    LIMIT 14
  `);

  const [recentSessions] = await pool.query(`
    SELECT
      a.course_id AS courseId,
      a.attendance_date AS attendanceDate,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      fu.full_name AS facultyName,
      COUNT(a.id) AS totalMarked,
      SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS presentCount,
      SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) AS lateCount,
      SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absentCount
    FROM attendance a
    JOIN courses c ON c.id = a.course_id
    JOIN users fu ON fu.id = a.faculty_id
    GROUP BY a.course_id, a.attendance_date, a.faculty_id, c.course_code, c.course_name, fu.full_name
    ORDER BY a.attendance_date DESC, a.course_id ASC
    LIMIT 8
  `);

  const overallRate =
    overallStats.totalRecords > 0
      ? Number(((overallStats.attendedRecords / overallStats.totalRecords) * 100).toFixed(1))
      : 0;

  const todayRate =
    todayStats.todayRecords > 0
      ? Number(((todayStats.todayAttended / todayStats.todayRecords) * 100).toFixed(1))
      : 0;

  res.json({
    success: true,
    overview: {
      ...counts,
      overallAttendanceRate: overallRate,
      todayAttendanceRate: todayRate,
      todaySessionsCount: todayStats.todaySessionsCount || 0,
      lowAttendanceStudentsCount: lowAttendance.lowCount || 0,
      minThreshold,
      departmentAttendance,
      dailyTrend: dailyTrend.reverse(),
      recentSessions,
    },
  });
});

// -------------------- Departments --------------------

const listDepartments = asyncHandler(async (_req, res) => {
  const [deptRows] = await pool.query(
    'SELECT id, name, created_at AS createdAt FROM departments ORDER BY name ASC'
  );
  const [userCounts] = await pool.query(`
    SELECT
      TRIM(department) AS department,
      role,
      COUNT(*) AS totalCount
    FROM users
    WHERE is_active = 1 AND department IS NOT NULL AND TRIM(department) <> ''
    GROUP BY TRIM(department), role
  `);
  const [courseCounts] = await pool.query(`
    SELECT
      TRIM(department) AS department,
      COUNT(*) AS totalCount
    FROM courses
    WHERE department IS NOT NULL AND TRIM(department) <> ''
    GROUP BY TRIM(department)
  `);

  const directoryMap = new Map();
  const ensureDept = (rawName, id = null, createdAt = null) => {
    const cleaned = cleanString(rawName);
    if (!cleaned) return null;
    const key = cleaned.toLowerCase();
    if (!directoryMap.has(key)) {
      directoryMap.set(key, {
        id,
        name: cleaned,
        studentCount: 0,
        facultyCount: 0,
        courseCount: 0,
        createdAt,
      });
    }
    return directoryMap.get(key);
  };

  deptRows.forEach((row) => ensureDept(row.name, row.id, row.createdAt));

  userCounts.forEach((row) => {
    const entry = ensureDept(row.department);
    if (!entry) return;
    if (row.role === 'student') entry.studentCount += Number(row.totalCount || 0);
    if (row.role === 'faculty') entry.facultyCount += Number(row.totalCount || 0);
  });

  courseCounts.forEach((row) => {
    const entry = ensureDept(row.department);
    if (!entry) return;
    entry.courseCount += Number(row.totalCount || 0);
  });

  const departments = Array.from(directoryMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  res.json({ success: true, departments });
});

const createDepartment = asyncHandler(async (req, res) => {
  const name = cleanString(req.body.name);

  if (name.length < 2 || name.length > 100) {
    throw new AppError('Department name must be between 2 and 100 characters.', 400);
  }

  const [existing] = await pool.query(
    `SELECT id FROM departments WHERE LOWER(TRIM(name)) = LOWER(?)
     UNION ALL
     SELECT id FROM users WHERE department IS NOT NULL AND LOWER(TRIM(department)) = LOWER(?)
     UNION ALL
     SELECT id FROM courses WHERE LOWER(TRIM(department)) = LOWER(?)
     LIMIT 1`,
    [name, name, name]
  );

  if (existing.length > 0) {
    throw new AppError('A department with this name already exists.', 409);
  }

  const [result] = await pool.query('INSERT INTO departments (name) VALUES (?)', [name]);

  res.status(201).json({
    success: true,
    message: 'Department created successfully.',
    department: {
      id: result.insertId,
      name,
      studentCount: 0,
      facultyCount: 0,
      courseCount: 0,
    },
  });
});

// -------------------- Users --------------------

const listUsers = asyncHandler(async (req, res) => {
  const role = cleanString(req.query.role);
  const department = cleanString(req.query.department);
  const search = cleanString(req.query.search);
  const isActive = req.query.isActive;

  const conditions = [];
  const params = [];

  if (role) {
    validateRole(role);
    conditions.push('role = ?');
    params.push(role);
  }
  if (department) {
    conditions.push('department = ?');
    params.push(department);
  }
  if (isActive === '0' || isActive === '1') {
    conditions.push('is_active = ?');
    params.push(Number(isActive));
  }
  if (search) {
    conditions.push('(full_name LIKE ? OR email LIKE ? OR registration_number LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [rows] = await pool.query(
    `
    SELECT
      id,
      full_name AS fullName,
      email,
      role,
      department,
      semester,
      registration_number AS registrationNumber,
      is_active AS isActive,
      created_at AS createdAt
    FROM users
    ${whereClause}
    ORDER BY role ASC, full_name ASC
  `,
    params
  );

  res.json({
    success: true,
    users: rows.map((row) => ({
      ...row,
      semester:
        row.role === 'student' && row.semester !== null && row.semester !== undefined
          ? Number(row.semester)
          : null,
      isActive: Boolean(row.isActive),
    })),
  });
});

function validateUserPayload(body, isCreate = true) {
  const fullName = cleanString(body.fullName);
  const email = cleanString(body.email).toLowerCase();
  const role = cleanString(body.role);
  const registrationNumber = cleanString(body.registrationNumber).toUpperCase();
  const department = cleanString(body.department) || null;
  const password = typeof body.password === 'string' ? body.password : '';

  if (fullName.length < 2 || fullName.length > 120) {
    throw new AppError('Full name must be between 2 and 120 characters.', 400);
  }
  if (!isValidEmail(email)) {
    throw new AppError('Please provide a valid email address.', 400);
  }
  validateRole(role);

  if (registrationNumber.length < 2 || registrationNumber.length > 50) {
    throw new AppError('Registration number must be between 2 and 50 characters.', 400);
  }
  if ((role === 'student' || role === 'faculty') && !department) {
    throw new AppError(`Department is required for ${role} accounts.`, 400);
  }

  let semester = null;
  if (role === 'student') {
    if (
      body.semester !== undefined &&
      body.semester !== null &&
      String(body.semester).trim() !== ''
    ) {
      const parsedSemester = parsePositiveInt(body.semester, 'Semester');
      if (parsedSemester > 12) {
        throw new AppError('Semester must be between 1 and 12.', 400);
      }
      semester = parsedSemester;
    }
  }

  if (isCreate || password.length > 0) {
    validatePasswordStrength(password);
  }

  const isActive =
    body.isActive === undefined
      ? 1
      : body.isActive === true || body.isActive === 1 || body.isActive === '1'
      ? 1
      : 0;

  return {
    fullName,
    email,
    role,
    registrationNumber,
    department,
    semester,
    password,
    isActive,
  };
}

const createUser = asyncHandler(async (req, res) => {
  const data = validateUserPayload(req.body, true);
  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);

  const [result] = await pool.query(
    `INSERT INTO users
      (full_name, email, password_hash, role, department, semester, registration_number, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.fullName,
      data.email,
      passwordHash,
      data.role,
      data.department,
      data.semester,
      data.registrationNumber,
      data.isActive,
    ]
  );

  res.status(201).json({
    success: true,
    message: 'User created successfully.',
    userId: result.insertId,
  });
});

const updateUser = asyncHandler(async (req, res) => {
  const id = parsePositiveInt(req.params.id, 'User ID');
  const data = validateUserPayload(req.body, false);

  if (id === req.user.id && data.isActive === 0) {
    throw new AppError('You cannot deactivate your own active admin account.', 400);
  }

  const fields = [
    'full_name = ?',
    'email = ?',
    'role = ?',
    'department = ?',
    'semester = ?',
    'registration_number = ?',
    'is_active = ?',
  ];
  const params = [
    data.fullName,
    data.email,
    data.role,
    data.department,
    data.semester,
    data.registrationNumber,
    data.isActive,
  ];

  if (data.password.length > 0) {
    const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    fields.push('password_hash = ?');
    params.push(passwordHash);
  }

  params.push(id);

  const [result] = await pool.query(
    `UPDATE users SET ${fields.join(', ')} WHERE id = ?`,
    params
  );

  if (result.affectedRows === 0) {
    throw new AppError('User not found.', 404);
  }

  res.json({ success: true, message: 'User updated successfully.' });
});

const deactivateUser = asyncHandler(async (req, res) => {
  const id = parsePositiveInt(req.params.id, 'User ID');
  if (id === req.user.id) {
    throw new AppError('You cannot deactivate your own active admin account.', 400);
  }

  const [result] = await pool.query(
    'UPDATE users SET is_active = 0 WHERE id = ?',
    [id]
  );
  if (result.affectedRows === 0) {
    throw new AppError('User not found.', 404);
  }

  res.json({
    success: true,
    message: 'User deactivated successfully. Historical records remain preserved.',
  });
});

/**
 * Protects historical and relational data (attendance, enrollments, faculty_courses,
 * leave_requests, notifications, announcements, and audit logs):
 * deactivates users who have any linked records instead of cascade-deleting data.
 */
const deleteUser = asyncHandler(async (req, res) => {
  const id = parsePositiveInt(req.params.id, 'User ID');
  if (id === req.user.id) {
    throw new AppError('You cannot delete or deactivate your own account.', 400);
  }

  const [[history]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM attendance WHERE student_id = ? OR faculty_id = ?) AS attendanceCount,
       (SELECT COUNT(*) FROM attendance_audit_logs WHERE changed_by = ?) AS auditCount,
       (SELECT COUNT(*) FROM announcements WHERE created_by = ?) AS announcementCount,
       (SELECT COUNT(*) FROM enrollments WHERE student_id = ?) AS enrollmentCount,
       (SELECT COUNT(*) FROM faculty_courses WHERE faculty_id = ?) AS facultyCourseCount,
       (SELECT COUNT(*) FROM leave_requests WHERE student_id = ? OR reviewed_by = ?) AS leaveRequestCount,
       (SELECT COUNT(*) FROM notifications WHERE user_id = ?) AS notificationCount`,
    [id, id, id, id, id, id, id, id, id]
  );

  const hasRecords =
    Number(history.attendanceCount) > 0 ||
    Number(history.auditCount) > 0 ||
    Number(history.announcementCount) > 0 ||
    Number(history.enrollmentCount) > 0 ||
    Number(history.facultyCourseCount) > 0 ||
    Number(history.leaveRequestCount) > 0 ||
    Number(history.notificationCount) > 0;

  if (hasRecords) {
    const [updateResult] = await pool.query(
      'UPDATE users SET is_active = 0 WHERE id = ?',
      [id]
    );
    if (updateResult.affectedRows === 0) {
      throw new AppError('User not found.', 404);
    }
    return res.json({
      success: true,
      deactivated: true,
      message: 'User has existing academic or historical records and was deactivated instead of deleted.',
    });
  }

  const [result] = await pool.query('DELETE FROM users WHERE id = ?', [id]);
  if (result.affectedRows === 0) {
    throw new AppError('User not found.', 404);
  }

  return res.json({
    success: true,
    deactivated: false,
    message: 'User deleted successfully.',
  });
});

// -------------------- Courses, Faculty Assignments & Enrollments --------------------

const listCourses = asyncHandler(async (req, res) => {
  const department = cleanString(req.query.department);
  const semester = parseOptionalPositiveInt(req.query.semester, 'Semester');
  const facultyId = parseOptionalPositiveInt(req.query.facultyId, 'Faculty ID');

  const conditions = [];
  const params = [];

  if (department) {
    conditions.push('c.department = ?');
    params.push(department);
  }
  if (semester) {
    conditions.push('c.semester = ?');
    params.push(semester);
  }
  if (facultyId) {
    conditions.push('fc.faculty_id = ?');
    params.push(facultyId);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [rows] = await pool.query(
    `
    SELECT
      c.id,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      c.department,
      c.semester,
      c.academic_year AS academicYear,
      GROUP_CONCAT(DISTINCT fu.full_name ORDER BY fu.full_name SEPARATOR ', ') AS facultyNames,
      COUNT(DISTINCT e.student_id) AS enrolledCount,
      COUNT(DISTINCT a.attendance_date) AS sessionCount
    FROM courses c
    LEFT JOIN faculty_courses fc ON fc.course_id = c.id
    LEFT JOIN users fu ON fu.id = fc.faculty_id
    LEFT JOIN enrollments e ON e.course_id = c.id
    LEFT JOIN attendance a ON a.course_id = c.id
    ${whereClause}
    GROUP BY c.id
    ORDER BY c.department ASC, c.semester ASC, c.course_code ASC
  `,
    params
  );

  res.json({ success: true, courses: rows });
});

function validateCoursePayload(body) {
  const courseCode = cleanString(body.courseCode).toUpperCase();
  const courseName = cleanString(body.courseName);
  const department = cleanString(body.department);
  const semester = parsePositiveInt(body.semester, 'Semester');
  const academicYear = cleanString(body.academicYear);

  if (courseCode.length < 2 || courseCode.length > 30) {
    throw new AppError('Course code must be between 2 and 30 characters.', 400);
  }
  if (courseName.length < 2 || courseName.length > 150) {
    throw new AppError('Course name must be between 2 and 150 characters.', 400);
  }
  if (department.length < 2 || department.length > 100) {
    throw new AppError('Department must be between 2 and 100 characters.', 400);
  }
  if (semester > 12) {
    throw new AppError('Semester must be between 1 and 12.', 400);
  }
  if (academicYear.length < 4 || academicYear.length > 20) {
    throw new AppError('Academic year is required (e.g. 2026-2027).', 400);
  }

  return { courseCode, courseName, department, semester, academicYear };
}

const createCourse = asyncHandler(async (req, res) => {
  const data = validateCoursePayload(req.body);
  const [result] = await pool.query(
    `INSERT INTO courses (course_code, course_name, department, semester, academic_year)
     VALUES (?, ?, ?, ?, ?)`,
    [data.courseCode, data.courseName, data.department, data.semester, data.academicYear]
  );

  res.status(201).json({
    success: true,
    message: 'Course created successfully.',
    courseId: result.insertId,
  });
});

const updateCourse = asyncHandler(async (req, res) => {
  const id = parsePositiveInt(req.params.id, 'Course ID');
  const data = validateCoursePayload(req.body);

  const [result] = await pool.query(
    `UPDATE courses
     SET course_code = ?, course_name = ?, department = ?, semester = ?, academic_year = ?
     WHERE id = ?`,
    [data.courseCode, data.courseName, data.department, data.semester, data.academicYear, id]
  );

  if (result.affectedRows === 0) {
    throw new AppError('Course not found.', 404);
  }

  res.json({ success: true, message: 'Course updated successfully.' });
});

const deleteCourse = asyncHandler(async (req, res) => {
  const id = parsePositiveInt(req.params.id, 'Course ID');
  const [[links]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM attendance WHERE course_id = ?) AS attendanceCount,
       (SELECT COUNT(*) FROM enrollments WHERE course_id = ?) AS enrollmentCount,
       (SELECT COUNT(*) FROM faculty_courses WHERE course_id = ?) AS facultyCount`,
    [id, id, id]
  );
  if (
    Number(links.attendanceCount) > 0 ||
    Number(links.enrollmentCount) > 0 ||
    Number(links.facultyCount) > 0
  ) {
    throw new AppError(
      'Cannot delete a course that has existing attendance, enrollments, or faculty assignments.',
      409
    );
  }

  const [result] = await pool.query('DELETE FROM courses WHERE id = ?', [id]);
  if (result.affectedRows === 0) {
    throw new AppError('Course not found.', 404);
  }

  res.json({ success: true, message: 'Course deleted successfully.' });
});

const getCourseFaculty = asyncHandler(async (req, res) => {
  const courseId = parsePositiveInt(req.params.id, 'Course ID');

  const [courseRows] = await pool.query(
    `SELECT id, course_code AS courseCode, course_name AS courseName,
            department, semester, academic_year AS academicYear
     FROM courses
     WHERE id = ?`,
    [courseId]
  );

  if (courseRows.length === 0) {
    throw new AppError('Course not found.', 404);
  }

  const [assigned] = await pool.query(
    `SELECT u.id, u.full_name AS fullName, u.registration_number AS registrationNumber,
            u.email, u.department, u.is_active AS isActive
     FROM faculty_courses fc
     JOIN users u ON u.id = fc.faculty_id
     WHERE fc.course_id = ?
     ORDER BY u.full_name ASC`,
    [courseId]
  );

  const [available] = await pool.query(
    `SELECT u.id, u.full_name AS fullName, u.registration_number AS registrationNumber, u.department
     FROM users u
     WHERE u.role = 'faculty'
       AND u.is_active = 1
       AND u.id NOT IN (SELECT faculty_id FROM faculty_courses WHERE course_id = ?)
     ORDER BY (u.department = ?) DESC, u.full_name ASC`,
    [courseId, courseRows[0].department]
  );

  res.json({
    success: true,
    course: courseRows[0],
    assigned: assigned.map((row) => ({ ...row, isActive: Boolean(row.isActive) })),
    available,
  });
});

const assignFacultyToCourse = asyncHandler(async (req, res) => {
  const courseId = parsePositiveInt(req.params.id, 'Course ID');
  const facultyId = parsePositiveInt(req.body.facultyId, 'Faculty ID');

  const [courseRows] = await pool.query('SELECT id FROM courses WHERE id = ?', [courseId]);
  if (courseRows.length === 0) {
    throw new AppError('Course not found.', 404);
  }

  const [facultyRows] = await pool.query(
    "SELECT id FROM users WHERE id = ? AND role = 'faculty' AND is_active = 1",
    [facultyId]
  );
  if (facultyRows.length === 0) {
    throw new AppError('Assigned user must be an active faculty member.', 400);
  }

  const [existingRows] = await pool.query(
    'SELECT id FROM faculty_courses WHERE faculty_id = ? AND course_id = ?',
    [facultyId, courseId]
  );
  if (existingRows.length > 0) {
    throw new AppError('This faculty member is already assigned to the course.', 409);
  }

  await pool.query(
    'INSERT INTO faculty_courses (faculty_id, course_id) VALUES (?, ?)',
    [facultyId, courseId]
  );

  res.status(201).json({
    success: true,
    message: 'Faculty assigned to course successfully.',
  });
});

const removeFacultyFromCourse = asyncHandler(async (req, res) => {
  const courseId = parsePositiveInt(req.params.id, 'Course ID');
  const facultyId = parsePositiveInt(req.params.facultyId, 'Faculty ID');

  const [[attRow]] = await pool.query(
    'SELECT COUNT(*) AS count FROM attendance WHERE course_id = ? AND faculty_id = ?',
    [courseId, facultyId]
  );

  const [result] = await pool.query(
    'DELETE FROM faculty_courses WHERE course_id = ? AND faculty_id = ?',
    [courseId, facultyId]
  );

  if (result.affectedRows === 0) {
    throw new AppError('Faculty course assignment not found.', 404);
  }

  res.json({
    success: true,
    message: 'Faculty assignment removed successfully. Historical attendance records remain preserved.',
    historicalAttendancePreservedCount: Number(attRow.count || 0),
  });
});

const getCourseEnrollments = asyncHandler(async (req, res) => {
  const courseId = parsePositiveInt(req.params.id, 'Course ID');

  const [courseRows] = await pool.query(
    `SELECT id, course_code AS courseCode, course_name AS courseName,
            department, semester, academic_year AS academicYear
     FROM courses
     WHERE id = ?`,
    [courseId]
  );

  if (courseRows.length === 0) {
    throw new AppError('Course not found.', 404);
  }

  const [enrolled] = await pool.query(
    `SELECT u.id, u.full_name AS fullName, u.registration_number AS registrationNumber,
            u.email, u.department, u.is_active AS isActive
     FROM enrollments e
     JOIN users u ON u.id = e.student_id
     WHERE e.course_id = ?
     ORDER BY u.registration_number ASC`,
    [courseId]
  );

  const [available] = await pool.query(
    `SELECT u.id, u.full_name AS fullName, u.registration_number AS registrationNumber, u.department
     FROM users u
     WHERE u.role = 'student'
       AND u.is_active = 1
       AND u.id NOT IN (SELECT student_id FROM enrollments WHERE course_id = ?)
     ORDER BY (u.department = ?) DESC, u.registration_number ASC`,
    [courseId, courseRows[0].department]
  );

  res.json({
    success: true,
    course: courseRows[0],
    enrolled,
    available,
  });
});

const enrollStudents = asyncHandler(async (req, res) => {
  const courseId = parsePositiveInt(req.params.id, 'Course ID');

  const [courseRows] = await pool.query('SELECT id FROM courses WHERE id = ?', [courseId]);
  if (courseRows.length === 0) {
    throw new AppError('Course not found.', 404);
  }

  if (!Array.isArray(req.body.studentIds) || req.body.studentIds.length === 0) {
    throw new AppError('Provide at least one student ID to enroll.', 400);
  }

  const studentIds = [...new Set(req.body.studentIds.map((id) => parsePositiveInt(id, 'Student ID')))];

  // Enforce student role and active account validation before enrolling
  const [validStudents] = await pool.query(
    `SELECT id FROM users
     WHERE id IN (?) AND role = 'student' AND is_active = 1`,
    [studentIds]
  );
  const validSet = new Set(validStudents.map((s) => s.id));
  const invalidIds = studentIds.filter((id) => !validSet.has(id));

  if (invalidIds.length > 0) {
    throw new AppError(
      `Only active users with role 'student' can be enrolled. Invalid ID(s): ${invalidIds.join(', ')}.`,
      400
    );
  }

  const values = studentIds.map((studentId) => [studentId, courseId]);
  const [result] = await pool.query(
    'INSERT IGNORE INTO enrollments (student_id, course_id) VALUES ?',
    [values]
  );

  res.status(201).json({
    success: true,
    message: `Enrolled ${result.affectedRows} student(s) successfully.`,
    addedCount: result.affectedRows,
  });
});

const unenrollStudent = asyncHandler(async (req, res) => {
  const courseId = parsePositiveInt(req.params.id, 'Course ID');
  const studentId = parsePositiveInt(req.params.studentId, 'Student ID');

  const [[attCount]] = await pool.query(
    'SELECT COUNT(*) AS count FROM attendance WHERE course_id = ? AND student_id = ?',
    [courseId, studentId]
  );
  if (Number(attCount.count) > 0) {
    throw new AppError(
      'Cannot unenroll student because attendance history exists for this course.',
      409
    );
  }

  const [result] = await pool.query(
    'DELETE FROM enrollments WHERE course_id = ? AND student_id = ?',
    [courseId, studentId]
  );

  if (result.affectedRows === 0) {
    throw new AppError('Enrollment record not found.', 404);
  }

  res.json({ success: true, message: 'Student removed from course.' });
});

// -------------------- Attendance Reports, Audit Logs & Export --------------------

async function fetchAttendanceReportRows(query) {
  const department = cleanString(query.department);
  const courseId = parseOptionalPositiveInt(query.courseId, 'Course ID');
  const startDate = cleanString(query.startDate);
  const endDate = cleanString(query.endDate);
  const search = cleanString(query.search);

  if (startDate && !isValidDateString(startDate)) {
    throw new AppError('Invalid startDate format. Use YYYY-MM-DD.', 400);
  }
  if (endDate && !isValidDateString(endDate)) {
    throw new AppError('Invalid endDate format. Use YYYY-MM-DD.', 400);
  }

  const params = [];
  if (startDate) params.push(startDate);
  if (endDate) params.push(endDate);
  if (department) params.push(department);
  if (courseId) params.push(courseId);
  if (search) {
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }

  const [rows] = await pool.query(
    `
    SELECT
      u.id AS studentId,
      u.registration_number AS registrationNumber,
      u.full_name AS studentName,
      u.department AS department,
      COALESCE(u.semester, c.semester) AS semester,
      c.id AS courseId,
      c.course_code AS courseCode,
      c.course_name AS courseName,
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
    JOIN users u ON u.id = e.student_id
    JOIN courses c ON c.id = e.course_id
    LEFT JOIN attendance a ON a.course_id = c.id
      AND a.student_id = u.id
      ${startDate ? 'AND a.attendance_date >= ?' : ''}
      ${endDate ? 'AND a.attendance_date <= ?' : ''}
    WHERE u.role = 'student'
      ${department ? 'AND u.department = ?' : ''}
      ${courseId ? 'AND c.id = ?' : ''}
      ${search ? 'AND (u.full_name LIKE ? OR u.registration_number LIKE ? OR c.course_code LIKE ? OR c.course_name LIKE ?)' : ''}
    GROUP BY u.id, c.id
    ORDER BY c.course_code ASC, u.registration_number ASC
  `,
    params
  );

  return rows;
}

const getAttendanceReport = asyncHandler(async (req, res) => {
  const minThreshold = DEFAULT_ATTENDANCE_THRESHOLD;
  const rows = await fetchAttendanceReportRows(req.query);

  res.json({
    success: true,
    minThreshold,
    records: rows.map((row) => ({
      ...row,
      belowThreshold: row.totalConducted > 0 && Number(row.attendancePercentage) < minThreshold,
    })),
  });
});

const exportAttendanceReport = asyncHandler(async (req, res) => {
  const rows = await fetchAttendanceReportRows(req.query);
  const csv = toCsv(
    [
      { key: 'registrationNumber', label: 'Registration Number' },
      { key: 'studentName', label: 'Student Name' },
      { key: 'department', label: 'Department' },
      { key: 'semester', label: 'Semester' },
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
  res.setHeader('Content-Disposition', 'attachment; filename="attendance-report.csv"');
  res.status(200).send(csv);
});

const getAuditLogs = asyncHandler(async (_req, res) => {
  const [logs] = await pool.query(`
    SELECT
      l.id,
      l.attendance_id AS attendanceId,
      a.attendance_date AS attendanceDate,
      c.course_code AS courseCode,
      c.course_name AS courseName,
      su.registration_number AS studentRegistrationNumber,
      su.full_name AS studentName,
      cu.full_name AS changedByName,
      cu.role AS changedByRole,
      l.old_status AS oldStatus,
      l.new_status AS newStatus,
      l.changed_at AS changedAt
    FROM attendance_audit_logs l
    JOIN attendance a ON a.id = l.attendance_id
    JOIN courses c ON c.id = a.course_id
    JOIN users su ON su.id = a.student_id
    JOIN users cu ON cu.id = l.changed_by
    ORDER BY l.changed_at DESC, l.id DESC
    LIMIT 100
  `);

  res.json({ success: true, logs });
});

module.exports = {
  getOverview,
  listDepartments,
  createDepartment,
  listUsers,
  createUser,
  updateUser,
  deactivateUser,
  deleteUser,
  listCourses,
  createCourse,
  updateCourse,
  deleteCourse,
  getCourseFaculty,
  assignFacultyToCourse,
  removeFacultyFromCourse,
  getCourseEnrollments,
  enrollStudents,
  unenrollStudent,
  getAttendanceReport,
  exportAttendanceReport,
  getAuditLogs,
};
