const { pool, closePool } = require('../backend/config/db');

/**
 * Applies idempotent, non-destructive schema updates to smart_attendance_db:
 * 1. Creates the `departments` table if missing and backfills existing distinct department strings.
 * 2. Adds `users.semester` (nullable TINYINT UNSIGNED, 1..12 check) if missing.
 */
async function applyMigrations() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS departments (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_departments_name (name)
    ) ENGINE=InnoDB
  `);

  await pool.query(`
    INSERT IGNORE INTO departments (name)
    SELECT DISTINCT TRIM(department)
    FROM courses
    WHERE department IS NOT NULL AND TRIM(department) <> ''
  `);

  await pool.query(`
    INSERT IGNORE INTO departments (name)
    SELECT DISTINCT TRIM(department)
    FROM users
    WHERE department IS NOT NULL AND TRIM(department) <> ''
  `);

  const [semCols] = await pool.query(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'users'
       AND COLUMN_NAME = 'semester'`
  );

  if (semCols.length === 0) {
    await pool.query(`
      ALTER TABLE users
        ADD COLUMN semester TINYINT UNSIGNED NULL DEFAULT NULL AFTER department,
        ADD CONSTRAINT chk_users_semester CHECK (semester IS NULL OR semester BETWEEN 1 AND 12)
    `);
    console.log('Added nullable semester column to users table.');
  } else {
    console.log('users.semester column already exists; skipping ALTER TABLE.');
  }

  console.log('Non-destructive migration completed successfully.');
}

if (require.main === module) {
  applyMigrations()
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool();
    });
}

module.exports = { applyMigrations };
