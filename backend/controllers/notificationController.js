const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { parsePositiveInt } = require('../utils/validators');

const listNotifications = asyncHandler(async (req, res) => {
  const unreadOnly = req.query.unreadOnly === 'true' || req.query.unreadOnly === '1';

  const conditions = ['user_id = ?'];
  const params = [req.user.id];

  if (unreadOnly) {
    conditions.push('is_read = 0');
  }

  const [rows] = await pool.query(
    `
    SELECT
      id,
      user_id AS userId,
      message,
      is_read AS isRead,
      created_at AS createdAt
    FROM notifications
    WHERE ${conditions.join(' AND ')}
    ORDER BY is_read ASC, created_at DESC, id DESC
  `,
    params
  );

  const [[unreadRow]] = await pool.query(
    'SELECT COUNT(*) AS unreadCount FROM notifications WHERE user_id = ? AND is_read = 0',
    [req.user.id]
  );

  res.json({
    success: true,
    unreadCount: Number(unreadRow.unreadCount || 0),
    notifications: rows.map((row) => ({ ...row, isRead: Boolean(row.isRead) })),
  });
});

const markNotificationRead = asyncHandler(async (req, res) => {
  const notificationId = parsePositiveInt(req.params.id, 'Notification ID');

  const [rows] = await pool.query(
    'SELECT id, user_id AS userId, is_read AS isRead FROM notifications WHERE id = ?',
    [notificationId]
  );

  if (rows.length === 0) {
    throw new AppError('Notification not found.', 404);
  }

  const notification = rows[0];
  if (Number(notification.userId) !== Number(req.user.id)) {
    throw new AppError('You do not have permission to access this notification.', 403);
  }

  if (!notification.isRead) {
    await pool.query(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [notificationId, req.user.id]
    );
  }

  res.json({
    success: true,
    message: 'Notification marked as read.',
    notification: {
      id: notificationId,
      isRead: true,
    },
  });
});

const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const [result] = await pool.query(
    'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0',
    [req.user.id]
  );

  res.json({
    success: true,
    message: 'All notifications marked as read.',
    updatedCount: result.affectedRows,
  });
});

module.exports = {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
