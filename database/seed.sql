-- Smart Attendance Dashboard - Sample Seed Data
-- Database: smart_attendance_db
--
-- Security notes:
--   * Each seeded user has a unique bcrypt password hash.
--   * No plaintext passwords are stored in this file.
--   * Uses INSERT IGNORE so re-running does not overwrite existing records.

USE smart_attendance_db;

-- 1. Users (1 initial Admin, 3 Faculty, 6 Students)
INSERT IGNORE INTO users (id, full_name, email, password_hash, role, department, registration_number, is_active) VALUES
  (1,  'System Administrator', 'admin@college.edu',         '$2b$10$JHFAslG1XxLLzMbTs1mHm.y7GaUAKzc.vHH4vL1yizxz6WX28DeXW', 'admin',   'Administration',             'ADM-2026-001', 1),
  (2,  'Dr. Ananya Sharma',    'ananya.sharma@college.edu', '$2b$10$MzKCffPHKK7Vc4.a2jZYtu3IGXKMDXrvkxoRdfd6NsiOh5c3SQ2qS', 'faculty', 'Computer Science',           'FAC-CS-101',   1),
  (3,  'Prof. Rajesh Verma',   'rajesh.verma@college.edu',  '$2b$10$ljffs3Igg6SIltTY3RzOZ.orAavY29xsp6GRuZ6gdaVddXcat00gq', 'faculty', 'Computer Science',           'FAC-CS-102',   1),
  (4,  'Dr. Meera Nair',       'meera.nair@college.edu',    '$2b$10$PGV01ftPqKx9XRlbEIOZq.BuHCJMrxDmj8wgVGEM57xZIYior1jqG', 'faculty', 'Electronics & Communication','FAC-EC-201',   1),
  (5,  'Aarav Patel',          'aarav.patel@college.edu',   '$2b$10$Y4qTNfbiTmK2EYQkwzefQO4a8Wkta0S0Ry9wwRWh9.8lV/U0K87RK', 'student', 'Computer Science',           'CS2024001',    1),
  (6,  'Diya Krishnan',        'diya.krishnan@college.edu', '$2b$10$.eIdRegyKvHB9kKmxul4quuMLKgLYSFAv5NPC/raMK9BiMytCbtdS', 'student', 'Computer Science',           'CS2024002',    1),
  (7,  'Rohan Kulkarni',       'rohan.kulkarni@college.edu','$2b$10$ojZ.UBoEH1Hf1UEh1vSLPugFqynNbw0e0ltT27SjjKAmVcI8E0YTe', 'student', 'Computer Science',           'CS2024003',    1),
  (8,  'Sneha Gupta',          'sneha.gupta@college.edu',   '$2b$10$Np..MKbf.l5J/bV/FlaaOe0jTf0SjIPlTwiirGEJbEQ6MlIVRyx8y', 'student', 'Computer Science',           'CS2024004',    1),
  (9,  'Vikram Singh',         'vikram.singh@college.edu',  '$2b$10$XpdNtf3d29.h3hqXVyF7HOIPt0.M1crOhNWdlQdntU04Wq7tDjmu.', 'student', 'Electronics & Communication','EC2024001',    1),
  (10, 'Priya Menon',          'priya.menon@college.edu',   '$2b$10$IBXYx0vi26N.Xw.Qa/7G3.GS7xfFq6.zkp7jTm2hA8wdccA03DLwe', 'student', 'Electronics & Communication','EC2024002',    1);

-- 2. Courses
INSERT IGNORE INTO courses (id, course_code, course_name, department, semester, academic_year) VALUES
  (1, 'CS401', 'Database Management Systems',    'Computer Science',            4, '2026-2027'),
  (2, 'CS402', 'Operating Systems',              'Computer Science',            4, '2026-2027'),
  (3, 'CS403', 'Computer Networks',              'Computer Science',            4, '2026-2027'),
  (4, 'EC401', 'Digital Signal Processing',      'Electronics & Communication', 4, '2026-2027'),
  (5, 'EC402', 'Microcontrollers & Interfacing', 'Electronics & Communication', 4, '2026-2027');

-- 3. Faculty-Course Assignments
INSERT IGNORE INTO faculty_courses (faculty_id, course_id) VALUES
  (2, 1),
  (2, 2),
  (3, 3),
  (4, 4),
  (4, 5);

-- 4. Student Enrollments
INSERT IGNORE INTO enrollments (student_id, course_id) VALUES
  (5, 1), (6, 1), (7, 1), (8, 1),
  (5, 2), (6, 2), (7, 2), (8, 2),
  (5, 3), (6, 3), (7, 3), (8, 3),
  (9, 4), (10, 4),
  (9, 5), (10, 5);

-- 5. Attendance Records
INSERT IGNORE INTO attendance (id, student_id, course_id, faculty_id, attendance_date, status, remarks) VALUES
  -- CS401 (Dr. Ananya Sharma)
  (1,  5, 1, 2, DATE_SUB(CURDATE(), INTERVAL 6 DAY), 'Present', NULL),
  (2,  6, 1, 2, DATE_SUB(CURDATE(), INTERVAL 6 DAY), 'Present', NULL),
  (3,  7, 1, 2, DATE_SUB(CURDATE(), INTERVAL 6 DAY), 'Absent',  'Uninformed absence'),
  (4,  8, 1, 2, DATE_SUB(CURDATE(), INTERVAL 6 DAY), 'Present', NULL),

  (5,  5, 1, 2, DATE_SUB(CURDATE(), INTERVAL 4 DAY), 'Present', NULL),
  (6,  6, 1, 2, DATE_SUB(CURDATE(), INTERVAL 4 DAY), 'Late',    'Arrived 10 minutes late'),
  (7,  7, 1, 2, DATE_SUB(CURDATE(), INTERVAL 4 DAY), 'Absent',  NULL),
  (8,  8, 1, 2, DATE_SUB(CURDATE(), INTERVAL 4 DAY), 'Present', NULL),

  (9,  5, 1, 2, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'Present', NULL),
  (10, 6, 1, 2, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'Present', NULL),
  (11, 7, 1, 2, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'Present', NULL),
  (12, 8, 1, 2, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'Absent',  'Approved medical leave'),

  -- CS402 (Dr. Ananya Sharma)
  (13, 5, 2, 2, DATE_SUB(CURDATE(), INTERVAL 5 DAY), 'Present', NULL),
  (14, 6, 2, 2, DATE_SUB(CURDATE(), INTERVAL 5 DAY), 'Present', NULL),
  (15, 7, 2, 2, DATE_SUB(CURDATE(), INTERVAL 5 DAY), 'Absent',  NULL),
  (16, 8, 2, 2, DATE_SUB(CURDATE(), INTERVAL 5 DAY), 'Present', NULL),

  (17, 5, 2, 2, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'Present', NULL),
  (18, 6, 2, 2, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'Absent',  NULL),
  (19, 7, 2, 2, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'Absent',  NULL),
  (20, 8, 2, 2, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'Late',    'Lab overlap'),

  -- CS403 (Prof. Rajesh Verma)
  (21, 5, 3, 3, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 'Present', NULL),
  (22, 6, 3, 3, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 'Present', NULL),
  (23, 7, 3, 3, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 'Present', NULL),
  (24, 8, 3, 3, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 'Present', NULL),

  -- EC401 (Dr. Meera Nair)
  (25, 9,  4, 4, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 'Present', NULL),
  (26, 10, 4, 4, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 'Present', NULL),
  (27, 9,  4, 4, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'Absent',  'Family emergency'),
  (28, 10, 4, 4, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'Present', NULL);

-- 6. Leave Requests
INSERT IGNORE INTO leave_requests (id, student_id, start_date, end_date, reason, status, reviewed_by) VALUES
  (1, 8, DATE_SUB(CURDATE(), INTERVAL 2 DAY), DATE_SUB(CURDATE(), INTERVAL 2 DAY), 'Medical appointment and fever recovery', 'Approved', 2),
  (2, 9, DATE_SUB(CURDATE(), INTERVAL 1 DAY), DATE_SUB(CURDATE(), INTERVAL 1 DAY), 'Urgent family travel', 'Pending', NULL),
  (3, 7, DATE_ADD(CURDATE(), INTERVAL 2 DAY), DATE_ADD(CURDATE(), INTERVAL 3 DAY), 'Inter-college hackathon participation', 'Pending', NULL);

-- 7. Announcements
INSERT IGNORE INTO announcements (id, title, message, created_by, target_role) VALUES
  (1, 'Minimum 75% Attendance Policy Reminder', 'Students must maintain at least 75% attendance in each enrolled course to be eligible for end-semester examinations.', 1, 'student'),
  (2, 'Mid-Semester Attendance Lock Deadline', 'All faculty members are requested to finalize and verify attendance entries up to Week 8 by Friday 5:00 PM.', 1, 'faculty'),
  (3, 'CS401 Extra Tutorial Session', 'An optional SQL query optimization tutorial will be held this Saturday at 10:00 AM in Room 304.', 2, 'student');

-- 8. Notifications
INSERT IGNORE INTO notifications (id, user_id, message, is_read) VALUES
  (1, 7, 'Attendance alert: Your current attendance in CS401 and CS402 is below the 75% threshold.', 0),
  (2, 8, 'Your leave request for medical recovery has been approved by Dr. Ananya Sharma.', 1),
  (3, 2, 'New leave request submitted by Rohan Kulkarni awaiting review.', 0),
  (4, 4, 'New leave request submitted by Vikram Singh awaiting review.', 0);

-- 9. Attendance Audit Logs
INSERT IGNORE INTO attendance_audit_logs (id, attendance_id, changed_by, old_status, new_status) VALUES
  (1, 6,  2, 'Absent',  'Late'),
  (2, 12, 2, 'Present', 'Absent'),
  (3, 20, 2, 'Absent',  'Late');
