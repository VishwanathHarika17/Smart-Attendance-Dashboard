const express = require('express');
const leaveController = require('../controllers/leaveController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { requireBodyFields, validateIdParam } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

router.post(
  '/',
  authorizeRoles('student'),
  requireBodyFields(['startDate', 'endDate', 'reason']),
  leaveController.submitLeaveRequest
);

router.get(
  '/',
  authorizeRoles('student', 'faculty', 'admin'),
  leaveController.listLeaveRequests
);

router.patch(
  '/:id/review',
  authorizeRoles('admin', 'faculty'),
  validateIdParam('id'),
  requireBodyFields(['status']),
  leaveController.reviewLeaveRequest
);

module.exports = router;
