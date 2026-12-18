# Smart Attendance Dashboard

A full-stack college attendance management system built with Node.js, Express.js, MySQL 8 (`mysql2/promise`), `bcrypt`, `jsonwebtoken`, and Chart.js.

## Database Schema (`smart_attendance_db`)

Defined in [database/schema.sql](database/schema.sql) with safe `CREATE IF NOT EXISTS` initialization (no destructive `DROP TABLE` statements):

1. **`users`** — Admin, faculty, and student accounts (`id`, `full_name`, `email`, `password_hash`, `role`, `department`, `registration_number`, `is_active`, `created_at`).
2. **`courses`** — Academic courses (`course_code`, `course_name`, `department`, `semester`, `academic_year`).
3. **`faculty_courses`** — Maps active faculty members to assigned courses without duplicates.
4. **`enrollments`** — Maps active students to courses with `UNIQUE KEY uq_enrollments_student_course (student_id, course_id)`.
5. **`attendance`** — Daily attendance records with `UNIQUE KEY uq_attendance_student_course_date (student_id, course_id, attendance_date)`, composite foreign key `fk_attendance_enrollment (student_id, course_id)` referencing `enrollments`, `ON DELETE RESTRICT` to preserve history, and `updated_at`.
6. **`leave_requests`** — Student leave requests (`Pending`, `Approved`, `Rejected`) with `end_date >= start_date` check constraint.
7. **`announcements`** — Role-targeted announcements (`all`, `admin`, `faculty`, `student`).
8. **`notifications`** — Per-user read/unread notifications.
9. **`attendance_audit_logs`** — Audit trail recording `attendance_id`, `changed_by`, `old_status`, `new_status`, and `changed_at` with `old_status <> new_status` check constraint.
10. **`departments`** — Stores department names and supports department management and student/faculty department summaries.

---

## Database Setup & Environment Configuration

### 1. Install Dependencies

```bash
npm install
```

### 2. Import SQL Scripts into MySQL 8

#### Option A: MySQL Command Line

```powershell
# Windows PowerShell
Get-Content database/schema.sql | mysql -u root -p
Get-Content database/seed.sql | mysql -u root -p
```

```bash
# macOS / Linux / Git Bash
mysql -u root -p < database/schema.sql
mysql -u root -p < database/seed.sql
```

#### Option B: MySQL Workbench

1. Open **MySQL Workbench** and connect to your MySQL 8 server.
2. Open **File → Open SQL Script...**, choose `database/schema.sql`, and click **Execute**.
3. Open **File → Open SQL Script...**, choose `database/seed.sql`, and click **Execute**.
4. Refresh the Schemas sidebar and confirm smart_attendance_db contains all 10 tables, including departments.
5. Run the database migration to add department and user semester support:
   node database/applyMigrations.js

### 3. Configure `.env`

Copy `.env.example` to `.env` (already excluded by `.gitignore`):

```powershell
Copy-Item .env.example .env
```

Set all required variables in `.env`:

```env
PORT=5000
NODE_ENV=development

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password_here
DB_NAME=smart_attendance_db
DB_POOL_LIMIT=10

JWT_SECRET=replace_with_a_strong_random_secret_key
JWT_EXPIRES_IN=8h
```

`backend/config/env.js` validates all required database variables (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_POOL_LIMIT`) and rejects invalid numeric values on startup.

### 4. Verify the `mysql2` Connection

```bash
npm run db:test
```

### 5. Seeded Accounts & Local Password Setup

`database/seed.sql` creates sample Admin (`admin@college.edu`), Faculty, and Student accounts with unique `bcrypt` password hashes and no plaintext passwords. To set a local development password for any seeded account, generate a `bcrypt` hash and update `users.password_hash` in MySQL:

```bash
node -e "require('bcrypt').hash(process.argv[1], 10).then(console.log)" "YOUR_NEW_PASSWORD"
```
