// Opens the SQLite database file and makes sure all tables exist.
// We use the SQLite that is built into Node.js (node:sqlite), so nothing needs to be installed or compiled.
import { DatabaseSync } from 'node:sqlite';

export const db = new DatabaseSync('app.db');

// Runs several database steps as one "transaction": either ALL of them happen, or NONE do.
// Example: transaction(() => { deleteOldPlan(); insertNewPlan(); });
export function transaction(steps) {
  db.exec('BEGIN');
  try {
    const result = steps();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK'); // undo everything from this transaction
    throw err;
  }
}

const USERS_TABLE = `
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'student')),
    created_at    TEXT DEFAULT CURRENT_TIMESTAMP
  );`;

// Upgrade for older databases: they were created before the 'admin' role existed.
// SQLite can't change a CHECK rule, so we copy the users into a new table.
const oldUsers = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
if (oldUsers && !oldUsers.sql.includes("'admin'")) {
  db.exec('PRAGMA foreign_keys = OFF'); // so dropping the old table does NOT delete curricula/plans
  db.exec(`
    BEGIN;
    ${USERS_TABLE.replace('users', 'users_new')}
    INSERT INTO users_new SELECT id, name, email, password_hash, role, created_at FROM users;
    DROP TABLE users;
    ALTER TABLE users_new RENAME TO users;
    COMMIT;
  `);
}

db.exec('PRAGMA foreign_keys = ON'); // makes ON DELETE CASCADE work

db.exec(`
  ${USERS_TABLE}

  CREATE TABLE IF NOT EXISTS curricula (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    subject         TEXT NOT NULL,
    description     TEXT,
    topics          TEXT NOT NULL, -- one topic per line
    plan            TEXT,          -- the teacher's AI study plan (JSON), NULL until generated
    plan_weeks      INTEGER,
    plan_hours      INTEGER,       -- hours per week
    plan_updated_at TEXT,
    created_at      TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- Which students joined which program (curriculum)
  CREATE TABLE IF NOT EXISTS enrollments (
    student_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    curriculum_id INTEGER NOT NULL REFERENCES curricula(id) ON DELETE CASCADE,
    created_at    TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id, curriculum_id)   -- a student can join a program only once
  );

  -- A student's personal version of a teacher's plan (easier or harder).
  -- Each student has at most one version per curriculum.
  CREATE TABLE IF NOT EXISTS study_plans (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    curriculum_id INTEGER NOT NULL REFERENCES curricula(id) ON DELETE CASCADE,
    preferences   TEXT NOT NULL, -- JSON string: { "level": "easier" | "harder" }
    plan          TEXT NOT NULL, -- JSON string from Gemini
    created_at    TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// Upgrade for older databases: add the plan columns to curricula if they are missing
const curriculaColumns = db.prepare('PRAGMA table_info(curricula)').all().map((col) => col.name);
for (const [column, type] of [['plan', 'TEXT'], ['plan_weeks', 'INTEGER'], ['plan_hours', 'INTEGER'], ['plan_updated_at', 'TEXT']]) {
  if (!curriculaColumns.includes(column)) db.exec(`ALTER TABLE curricula ADD COLUMN ${column} ${type}`);
}

// Remove plans from the old version of the app (students used to generate plans from scratch)
db.exec("DELETE FROM study_plans WHERE json_extract(preferences, '$.level') NOT IN ('easier', 'harder')");

// Students who already adjusted a plan (before enrollments existed) are enrolled automatically
db.exec('INSERT OR IGNORE INTO enrollments (student_id, curriculum_id) SELECT student_id, curriculum_id FROM study_plans');
