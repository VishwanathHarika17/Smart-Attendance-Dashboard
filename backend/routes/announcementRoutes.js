const express = require('express');
const announcementController = require('../controllers/announcementController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { requireBodyFields } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);

router.post(
  '/',
  authorizeRoles('admin', 'faculty'),
  requireBodyFields(['title', 'message']),
  announcementController.createAnnouncement
);

router.get(
  '/',
  authorizeRoles('admin', 'faculty', 'student'),
  announcementController.listAnnouncements
);

module.exports = router;
