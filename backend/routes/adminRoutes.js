const express = require('express');
const adminController = require('../controllers/adminController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { requireBodyFields, validateIdParam } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate, authorizeRoles('admin'));

// Overview
router.get('/overview', adminController.getOverview);

// Departments
router.get('/departments', adminController.listDepartments);
router.post(
  '/departments',
  requireBodyFields(['name']),
  adminController.createDepartment
);

// Users
router.get('/users', adminController.listUsers);
router.post(
  '/users',
  requireBodyFields(['fullName', 'email', 'password', 'role', 'registrationNumber']),
  adminController.createUser
);
router.put(
  '/users/:id',
  validateIdParam('id'),
  requireBodyFields(['fullName', 'email', 'role', 'registrationNumber']),
  adminController.updateUser
);
router.patch(
  '/users/:id/deactivate',
  validateIdParam('id'),
  adminController.deactivateUser
);
router.delete('/users/:id', validateIdParam('id'), adminController.deleteUser);

// Courses, Faculty Assignments & Enrollments
router.get('/courses', adminController.listCourses);
router.post(
  '/courses',
  requireBodyFields(['courseCode', 'courseName', 'department', 'semester', 'academicYear']),
  adminController.createCourse
);
router.put(
  '/courses/:id',
  validateIdParam('id'),
  requireBodyFields(['courseCode', 'courseName', 'department', 'semester', 'academicYear']),
  adminController.updateCourse
);
router.delete('/courses/:id', validateIdParam('id'), adminController.deleteCourse);

router.get(
  '/courses/:id/faculty',
  validateIdParam('id'),
  adminController.getCourseFaculty
);
router.post(
  '/courses/:id/faculty',
  validateIdParam('id'),
  requireBodyFields(['facultyId']),
  adminController.assignFacultyToCourse
);
router.delete(
  '/courses/:id/faculty/:facultyId',
  validateIdParam('id'),
  validateIdParam('facultyId'),
  adminController.removeFacultyFromCourse
);

router.get(
  '/courses/:id/enrollments',
  validateIdParam('id'),
  adminController.getCourseEnrollments
);
router.post(
  '/courses/:id/enrollments',
  validateIdParam('id'),
  adminController.enrollStudents
);
router.delete(
  '/courses/:id/enrollments/:studentId',
  validateIdParam('id'),
  validateIdParam('studentId'),
  adminController.unenrollStudent
);

// Reports & Audit Logs
router.get('/reports/attendance', adminController.getAttendanceReport);
router.get('/reports/attendance/export', adminController.exportAttendanceReport);
router.get('/audit-logs', adminController.getAuditLogs);

module.exports = router;
