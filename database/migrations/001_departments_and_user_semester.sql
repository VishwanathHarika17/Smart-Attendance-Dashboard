-- Safe, non-destructive migration for departments table and users.semester column
-- Compatible with MySQL 8. Run via: node database/applyMigrations.js

USE smart_attendance_db;

-- 1. Persistent departments directory table
CREATE TABLE IF NOT EXISTS departments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_departments_name (name)
) ENGINE=InnoDB;

-- 2. Backfill distinct existing department values without altering users or courses
INSERT IGNORE INTO departments (name)
SELECT DISTINCT TRIM(department)
FROM courses
WHERE department IS NOT NULL AND TRIM(department) <> '';

INSERT IGNORE INTO departments (name)
SELECT DISTINCT TRIM(department)
FROM users
WHERE department IS NOT NULL AND TRIM(department) <> '';
