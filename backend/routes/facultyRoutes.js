const express = require('express');
const facultyController = require('../controllers/facultyController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { requireBodyFields, validateIdParam } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate, authorizeRoles('faculty'));

router.get('/overview', facultyController.getOverview);
router.get('/courses', facultyController.listAssignedCourses);
router.get(
  '/courses/:courseId/students',
  validateIdParam('courseId'),
  facultyController.getCourseStudentsForAttendance
);

router.post(
  '/attendance',
  requireBodyFields(['courseId', 'attendanceDate', 'records']),
  facultyController.markAttendance
);
router.put(
  '/attendance/:attendanceId',
  validateIdParam('attendanceId'),
  requireBodyFields(['status']),
  facultyController.updateAttendanceRecord
);

router.get('/sessions', facultyController.listSessions);
router.get('/defaulters', facultyController.getDefaulters);
router.get('/reports/export', facultyController.exportFacultyReport);

module.exports = router;
