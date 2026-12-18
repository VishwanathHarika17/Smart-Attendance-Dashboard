const AppError = require('./AppError');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_ROLES = ['admin', 'faculty', 'student'];
const ALLOWED_STATUSES = ['Present', 'Absent', 'Late'];
const ALLOWED_LEAVE_STATUSES = ['Pending', 'Approved', 'Rejected'];
const ALLOWED_ANNOUNCEMENT_TARGETS = ['all', 'admin', 'faculty', 'student'];
const DEFAULT_ATTENDANCE_THRESHOLD = 75;

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_REGEX.test(email.trim());
}

function isValidDateString(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_REGEX.test(dateStr)) {
    return false;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function parsePositiveInt(value, fieldName = 'ID') {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(`${fieldName} must be a valid positive integer.`, 400);
  }
  return num;
}

function parseOptionalPositiveInt(value, fieldName = 'ID') {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  return parsePositiveInt(value, fieldName);
}

function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new AppError('Password must be at least 8 characters long.', 400);
  }
}

function validateRole(role) {
  if (!ALLOWED_ROLES.includes(role)) {
    throw new AppError(`Invalid role. Must be one of: ${ALLOWED_ROLES.join(', ')}.`, 400);
  }
}

/**
 * Normalizes and validates attendance status against ENUM('Present', 'Absent', 'Late').
 */
function normalizeAttendanceStatus(status) {
  const cleaned = cleanString(status).toLowerCase();
  const match = ALLOWED_STATUSES.find((allowed) => allowed.toLowerCase() === cleaned);
  if (!match) {
    throw new AppError(
      `Invalid attendance status "${status}". Must be Present, Absent, or Late.`,
      400
    );
  }
  return match;
}

function normalizeFromList(value, allowedList, fieldLabel) {
  const cleaned = cleanString(value).toLowerCase();
  const match = allowedList.find((allowed) => allowed.toLowerCase() === cleaned);
  if (!match) {
    throw new AppError(
      `Invalid ${fieldLabel}. Must be one of: ${allowedList.join(', ')}.`,
      400
    );
  }
  return match;
}

module.exports = {
  ALLOWED_ROLES,
  ALLOWED_STATUSES,
  ALLOWED_LEAVE_STATUSES,
  ALLOWED_ANNOUNCEMENT_TARGETS,
  DEFAULT_ATTENDANCE_THRESHOLD,
  cleanString,
  isValidEmail,
  isValidDateString,
  parsePositiveInt,
  parseOptionalPositiveInt,
  validatePasswordStrength,
  validateRole,
  normalizeAttendanceStatus,
  normalizeFromList,
};
