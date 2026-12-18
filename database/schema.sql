-- Smart Attendance Dashboard - MySQL 8 Database Schema
-- Database: smart_attendance_db
-- Safe initialization: uses CREATE IF NOT EXISTS and never drops existing tables.

CREATE DATABASE IF NOT EXISTS smart_attendance_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE smart_attendance_db;

-- 1. Users (Admin, Faculty, Student)
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'faculty', 'student') NOT NULL,
  department VARCHAR(100) NULL DEFAULT NULL,
  semester TINYINT UNSIGNED NULL DEFAULT NULL,
  registration_number VARCHAR(50) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_registration_number (registration_number),
  CONSTRAINT chk_users_semester CHECK (semester IS NULL OR semester BETWEEN 1 AND 12),
  INDEX idx_users_role (role),
  INDEX idx_users_department (department),
  INDEX idx_users_active (is_active)
) ENGINE=InnoDB;

-- 1b. Departments Directory
CREATE TABLE IF NOT EXISTS departments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_departments_name (name)
) ENGINE=InnoDB;

-- 2. Courses
CREATE TABLE IF NOT EXISTS courses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  course_code VARCHAR(30) NOT NULL,
  course_name VARCHAR(150) NOT NULL,
  department VARCHAR(100) NOT NULL,
  semester TINYINT UNSIGNED NOT NULL,
  academic_year VARCHAR(20) NOT NULL,
  UNIQUE KEY uq_courses_code_year (course_code, academic_year),
  CONSTRAINT chk_courses_semester CHECK (semester BETWEEN 1 AND 12),
  INDEX idx_courses_dept_sem (department, semester),
  INDEX idx_courses_academic_year (academic_year)
) ENGINE=InnoDB;

-- 3. Faculty-Course Assignments
CREATE TABLE IF NOT EXISTS faculty_courses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  faculty_id INT UNSIGNED NOT NULL,
  course_id INT UNSIGNED NOT NULL,
  UNIQUE KEY uq_faculty_course (faculty_id, course_id),
  CONSTRAINT fk_fc_faculty
    FOREIGN KEY (faculty_id) REFERENCES users(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  CONSTRAINT fk_fc_course
    FOREIGN KEY (course_id) REFERENCES courses(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  INDEX idx_fc_course (course_id)
) ENGINE=InnoDB;

-- 4. Student Course Enrollments
CREATE TABLE IF NOT EXISTS enrollments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_id INT UNSIGNED NOT NULL,
  course_id INT UNSIGNED NOT NULL,
  UNIQUE KEY uq_enrollments_student_course (student_id, course_id),
  CONSTRAINT fk_enrollments_student
    FOREIGN KEY (student_id) REFERENCES users(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  CONSTRAINT fk_enrollments_course
    FOREIGN KEY (course_id) REFERENCES courses(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  INDEX idx_enrollments_course (course_id)
) ENGINE=InnoDB;

-- 5. Attendance Records
-- Composite FK fk_attendance_enrollment guarantees attendance can only be recorded
-- for students enrolled in the course, while ON DELETE RESTRICT preserves history.
CREATE TABLE IF NOT EXISTS attendance (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_id INT UNSIGNED NOT NULL,
  course_id INT UNSIGNED NOT NULL,
  faculty_id INT UNSIGNED NOT NULL,
  attendance_date DATE NOT NULL,
  status ENUM('Present', 'Absent', 'Late') NOT NULL,
  remarks VARCHAR(255) NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_attendance_student_course_date (student_id, course_id, attendance_date),
  CONSTRAINT fk_attendance_enrollment
    FOREIGN KEY (student_id, course_id) REFERENCES enrollments(student_id, course_id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT fk_attendance_student
    FOREIGN KEY (student_id) REFERENCES users(id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT fk_attendance_course
    FOREIGN KEY (course_id) REFERENCES courses(id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT fk_attendance_faculty
    FOREIGN KEY (faculty_id) REFERENCES users(id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  INDEX idx_attendance_course_date (course_id, attendance_date),
  INDEX idx_attendance_student_date (student_id, attendance_date),
  INDEX idx_attendance_faculty (faculty_id),
  INDEX idx_attendance_status (status)
) ENGINE=InnoDB;

-- 6. Student Leave Requests
CREATE TABLE IF NOT EXISTS leave_requests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  student_id INT UNSIGNED NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status ENUM('Pending', 'Approved', 'Rejected') NOT NULL DEFAULT 'Pending',
  reviewed_by INT UNSIGNED NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_leave_dates CHECK (end_date >= start_date),
  CONSTRAINT fk_leave_student
    FOREIGN KEY (student_id) REFERENCES users(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  CONSTRAINT fk_leave_reviewer
    FOREIGN KEY (reviewed_by) REFERENCES users(id)
    ON DELETE SET NULL
    ON UPDATE CASCADE,
  INDEX idx_leave_student_status (student_id, status),
  INDEX idx_leave_dates (start_date, end_date)
) ENGINE=InnoDB;

-- 7. Announcements
CREATE TABLE IF NOT EXISTS announcements (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  target_role ENUM('all', 'admin', 'faculty', 'student') NOT NULL DEFAULT 'all',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_announcements_creator
    FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  INDEX idx_announcements_target_created (target_role, created_at)
) ENGINE=InnoDB;

-- 8. Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  message VARCHAR(500) NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notifications_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  INDEX idx_notifications_user_read (user_id, is_read, created_at)
) ENGINE=InnoDB;

-- 9. Attendance Audit Logs (preserves attendance modification history)
CREATE TABLE IF NOT EXISTS attendance_audit_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  attendance_id INT UNSIGNED NOT NULL,
  changed_by INT UNSIGNED NOT NULL,
  old_status ENUM('Present', 'Absent', 'Late') NOT NULL,
  new_status ENUM('Present', 'Absent', 'Late') NOT NULL,
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_audit_status_changed CHECK (old_status <> new_status),
  CONSTRAINT fk_audit_attendance
    FOREIGN KEY (attendance_id) REFERENCES attendance(id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT fk_audit_user
    FOREIGN KEY (changed_by) REFERENCES users(id)
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  INDEX idx_audit_attendance (attendance_id),
  INDEX idx_audit_changed_by (changed_by),
  INDEX idx_audit_changed_at (changed_at)
) ENGINE=InnoDB;
