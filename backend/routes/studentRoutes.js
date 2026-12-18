const express = require('express');
const studentController = require('../controllers/studentController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate, authorizeRoles('student'));

router.get('/overview', studentController.getOverview);
router.get('/courses', studentController.getCourses);
router.get('/records', studentController.getAttendanceRecords);

module.exports = router;
