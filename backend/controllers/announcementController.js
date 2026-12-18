const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const {
  ALLOWED_ANNOUNCEMENT_TARGETS,
  cleanString,
  normalizeFromList,
} = require('../utils/validators');

const createAnnouncement = asyncHandler(async (req, res) => {
  const title = cleanString(req.body.title);
  const message = cleanString(req.body.message);
  const rawTargetRole = req.body.targetRole !== undefined ? cleanString(req.body.targetRole) : 'all';
  const targetRole = normalizeFromList(
    rawTargetRole || 'all',
    ALLOWED_ANNOUNCEMENT_TARGETS,
    'targetRole'
  );

  if (title.length < 3 || title.length > 200) {
    throw new AppError('Announcement title must be between 3 and 200 characters.', 400);
  }
  if (message.length < 3 || message.length > 5000) {
    throw new AppError('Announcement message must be between 3 and 5000 characters.', 400);
  }

  // Faculty may target students or everyone, but not admin-only or faculty-only channels
  if (req.user.role === 'faculty' && !['student', 'all'].includes(targetRole)) {
    throw new AppError(
      'Faculty can only create announcements targeting students or all users.',
      403
    );
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [insertResult] = await connection.query(
      `INSERT INTO announcements (title, message, created_by, target_role)
       VALUES (?, ?, ?, ?)`,
      [title, message, req.user.id, targetRole]
    );

    const announcementId = insertResult.insertId;

    // Determine active recipients matching target_role (excluding creator)
    const recipientConditions = ['is_active = 1', 'id <> ?'];
    const recipientParams = [req.user.id];

    if (targetRole !== 'all') {
      recipientConditions.push('role = ?');
      recipientParams.push(targetRole);
    }

    const [recipients] = await connection.query(
      `SELECT id FROM users WHERE ${recipientConditions.join(' AND ')}`,
      recipientParams
    );

    if (recipients.length > 0) {
      const notifText = `Announcement: ${title}`.slice(0, 500);
      const notifValues = recipients.map((u) => [u.id, notifText]);
      await connection.query(
        'INSERT INTO notifications (user_id, message) VALUES ?',
        [notifValues]
      );
    }

    await connection.commit();

    res.status(201).json({
      success: true,
      message: 'Announcement created successfully.',
      announcement: {
        id: announcementId,
        title,
        message,
        targetRole,
        createdBy: req.user.id,
        notifiedUsersCount: recipients.length,
      },
    });
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
});

const listAnnouncements = asyncHandler(async (req, res) => {
  const rawTargetRole = cleanString(req.query.targetRole);
  let targetRoleFilter = null;

  if (rawTargetRole) {
    targetRoleFilter = normalizeFromList(
      rawTargetRole,
      ALLOWED_ANNOUNCEMENT_TARGETS,
      'targetRole'
    );
  }

  const conditions = [];
  const params = [];

  if (req.user.role === 'admin') {
    if (targetRoleFilter) {
      conditions.push('a.target_role = ?');
      params.push(targetRoleFilter);
    }
  } else {
    // Non-admins must never view announcements targeted exclusively at other roles
    if (
      targetRoleFilter &&
      targetRoleFilter !== 'all' &&
      targetRoleFilter !== req.user.role
    ) {
      throw new AppError(
        'You do not have permission to view announcements for that role.',
        403
      );
    }

    if (targetRoleFilter) {
      conditions.push('a.target_role = ?');
      params.push(targetRoleFilter);
    } else {
      conditions.push("(a.target_role IN ('all', ?) OR a.created_by = ?)");
      params.push(req.user.role, req.user.id);
    }
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [rows] = await pool.query(
    `
    SELECT
      a.id,
      a.title,
      a.message,
      a.target_role AS targetRole,
      a.created_by AS createdBy,
      u.full_name AS createdByName,
      u.role AS createdByRole,
      a.created_at AS createdAt
    FROM announcements a
    JOIN users u ON u.id = a.created_by
    ${whereClause}
    ORDER BY a.created_at DESC, a.id DESC
  `,
    params
  );

  res.json({ success: true, announcements: rows });
});

module.exports = {
  createAnnouncement,
  listAnnouncements,
};
