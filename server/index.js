// The Express server: every API route lives in this file.
import express from 'express';
import { db, transaction } from './db.js';
import { register, login, requireAuth, requireRole, createUser } from './auth.js';
import { generateStudyPlan, adaptPlan } from './ai.js';

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is missing. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const app = express();
app.use(express.json());

// Sends a friendly error when Gemini fails
function sendAIError(res, err) {
  console.error('Gemini error:', err.message);
  if (err.status === 429 || /429|quota|RESOURCE_EXHAUSTED/i.test(err.message)) {
    return res.status(429).json({ error: 'AI is busy (free limit reached). Wait a minute and try again.' });
  }
  if (err.status === 503) {
    return res.status(503).json({ error: 'AI servers are busy right now. Please try again in a moment.' });
  }
  return res.status(502).json({ error: 'AI failed to create the plan. Please try again.' });
}

// ---------- Auth ----------
app.post('/api/auth/register', register);
app.post('/api/auth/login', login);

app.get('/api/me', requireAuth, (req, res) => {
  res.json(req.user);
});

// ---------- Admin (manages teachers) ----------

app.get('/api/admin/stats', requireAuth, requireRole('admin'), (req, res) => {
  const count = (sql) => db.prepare(sql).get().n;
  res.json({
    teachers: count("SELECT COUNT(*) AS n FROM users WHERE role = 'teacher'"),
    students: count("SELECT COUNT(*) AS n FROM users WHERE role = 'student'"),
    curricula: count('SELECT COUNT(*) AS n FROM curricula'),
    enrollments: count('SELECT COUNT(*) AS n FROM enrollments')
  });
});

app.get('/api/admin/teachers', requireAuth, requireRole('admin'), (req, res) => {
  const rows = db
    .prepare(`SELECT u.id, u.name, u.email, u.created_at, COUNT(c.id) AS curricula_count
              FROM users u LEFT JOIN curricula c ON c.teacher_id = u.id
              WHERE u.role = 'teacher'
              GROUP BY u.id ORDER BY u.created_at DESC`)
    .all();
  res.json(rows);
});

app.post('/api/admin/teachers', requireAuth, requireRole('admin'), async (req, res) => {
  const { user, error } = await createUser(req.body || {}, 'teacher');
  if (error) return res.status(400).json({ error });
  res.status(201).json({ ...user, curricula_count: 0 });
});

// "AND role = 'teacher'" makes sure this route can never delete an admin or a student
app.delete('/api/admin/teachers/:id', requireAuth, requireRole('admin'), (req, res) => {
  const result = db.prepare("DELETE FROM users WHERE id = ? AND role = 'teacher'").run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Teacher not found' });
  res.json({ ok: true });
});

// ---------- Curricula ----------

const CURRICULA_SQL = `
  SELECT c.*, u.name AS teacher_name,
    (SELECT COUNT(*) FROM study_plans p WHERE p.curriculum_id = c.id) AS adjusted_count,
    (SELECT COUNT(*) FROM enrollments e WHERE e.curriculum_id = c.id) AS students_count
  FROM curricula c JOIN users u ON u.id = c.teacher_id`;

// Turns the plan JSON string into an object (or null if there is no plan yet)
function curriculumFromRow(row) {
  return { ...row, plan: row.plan ? JSON.parse(row.plan) : null };
}

function getCurriculum(id) {
  return curriculumFromRow(db.prepare(CURRICULA_SQL + ' WHERE c.id = ?').get(id));
}

// Checks a number is a whole number between min and max
function isWholeNumber(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

// Checks the curriculum form. Returns an error message, or null if OK.
function validateCurriculum(body) {
  const { title, subject, topics } = body || {};
  if (!title?.trim() || !subject?.trim() || !topics?.trim()) {
    return 'Title, subject and topics are required';
  }
  return null;
}

// Teachers can ask for only their own with ?mine=1.
app.get('/api/curricula', requireAuth, (req, res) => {
  // Students get the program catalog: only curricula that have a study plan.
  // The full plan is only sent for programs the student is enrolled in.
  if (req.user.role === 'student') {
    const enrolledIds = new Set(
      db.prepare('SELECT curriculum_id FROM enrollments WHERE student_id = ?').all(req.user.id).map((r) => r.curriculum_id)
    );
    const rows = db.prepare(CURRICULA_SQL + ' WHERE c.plan IS NOT NULL ORDER BY c.created_at DESC').all();
    return res.json(
      rows.map((row) => {
        const enrolled = enrolledIds.has(row.id);
        return { ...curriculumFromRow(row), enrolled, plan: enrolled ? JSON.parse(row.plan) : null };
      })
    );
  }

  const mine = req.query.mine === '1';
  const rows = mine
    ? db.prepare(CURRICULA_SQL + ' WHERE c.teacher_id = ? ORDER BY c.created_at DESC').all(req.user.id)
    : db.prepare(CURRICULA_SQL + ' ORDER BY c.created_at DESC').all();
  res.json(rows.map(curriculumFromRow));
});

// TEACHER: list the students enrolled in one of MY curricula (and the difficulty they chose)
app.get('/api/curricula/:id/students', requireAuth, requireRole('teacher'), (req, res) => {
  const owns = db.prepare('SELECT id FROM curricula WHERE id = ? AND teacher_id = ?').get(req.params.id, req.user.id);
  if (!owns) return res.status(404).json({ error: 'Curriculum not found' });

  const students = db
    .prepare(`SELECT u.id, u.name, u.email, e.created_at AS enrolled_at,
                COALESCE(json_extract(p.preferences, '$.level'), 'standard') AS level
              FROM enrollments e
              JOIN users u ON u.id = e.student_id
              LEFT JOIN study_plans p ON p.student_id = e.student_id AND p.curriculum_id = e.curriculum_id
              WHERE e.curriculum_id = ?
              ORDER BY e.created_at DESC`)
    .all(owns.id);
  res.json(students);
});

app.post('/api/curricula', requireAuth, requireRole('teacher'), (req, res) => {
  const error = validateCurriculum(req.body);
  if (error) return res.status(400).json({ error });

  const { title, subject, description, topics } = req.body;
  const result = db
    .prepare('INSERT INTO curricula (teacher_id, title, subject, description, topics) VALUES (?, ?, ?, ?, ?)')
    .run(req.user.id, title.trim(), subject.trim(), description?.trim() || '', topics.trim());

  res.status(201).json(getCurriculum(result.lastInsertRowid));
});

// "AND teacher_id = ?" makes sure a teacher can only change their OWN curriculum
app.put('/api/curricula/:id', requireAuth, requireRole('teacher'), (req, res) => {
  const error = validateCurriculum(req.body);
  if (error) return res.status(400).json({ error });

  const { title, subject, description, topics } = req.body;
  const result = db
    .prepare(`UPDATE curricula SET title = ?, subject = ?, description = ?, topics = ?
              WHERE id = ? AND teacher_id = ?`)
    .run(title.trim(), subject.trim(), description?.trim() || '', topics.trim(), req.params.id, req.user.id);

  if (result.changes === 0) return res.status(404).json({ error: 'Curriculum not found' });
  res.json(getCurriculum(req.params.id));
});

app.delete('/api/curricula/:id', requireAuth, requireRole('teacher'), (req, res) => {
  const result = db
    .prepare('DELETE FROM curricula WHERE id = ? AND teacher_id = ?')
    .run(req.params.id, req.user.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Curriculum not found' });
  res.json({ ok: true });
});

// TEACHER: generate (or regenerate) the official AI study plan for a curriculum
app.post('/api/curricula/:id/plan', requireAuth, requireRole('teacher'), async (req, res) => {
  const curriculum = db
    .prepare('SELECT * FROM curricula WHERE id = ? AND teacher_id = ?')
    .get(req.params.id, req.user.id);
  if (!curriculum) return res.status(404).json({ error: 'Curriculum not found' });

  const weeks = Number(req.body?.weeks);
  const hoursPerWeek = Number(req.body?.hoursPerWeek);
  if (!isWholeNumber(weeks, 1, 52)) return res.status(400).json({ error: 'Weeks must be between 1 and 52' });
  if (!isWholeNumber(hoursPerWeek, 1, 60)) return res.status(400).json({ error: 'Hours per week must be between 1 and 60' });
  const notes = String(req.body?.notes || '').slice(0, 500);

  let plan;
  try {
    plan = await generateStudyPlan(curriculum, { weeks, hoursPerWeek, notes });
  } catch (err) {
    return sendAIError(res, err);
  }

  db.prepare(`UPDATE curricula SET plan = ?, plan_weeks = ?, plan_hours = ?, plan_updated_at = CURRENT_TIMESTAMP
              WHERE id = ?`)
    .run(JSON.stringify(plan), weeks, hoursPerWeek, curriculum.id);

  res.json(getCurriculum(curriculum.id));
});

// ---------- Enrollments (students join programs) ----------

function isEnrolled(studentId, curriculumId) {
  return Boolean(
    db.prepare('SELECT 1 FROM enrollments WHERE student_id = ? AND curriculum_id = ?').get(studentId, curriculumId)
  );
}

// STUDENT: enroll in a program
app.post('/api/enrollments', requireAuth, requireRole('student'), (req, res) => {
  const curriculumId = Number(req.body?.curriculumId) || 0; // 0 = "no such program" if it was missing
  const curriculum = db.prepare('SELECT id FROM curricula WHERE id = ? AND plan IS NOT NULL').get(curriculumId);
  if (!curriculum) return res.status(404).json({ error: 'Program not found or not open yet' });

  // OR IGNORE = enrolling twice does nothing instead of failing
  db.prepare('INSERT OR IGNORE INTO enrollments (student_id, curriculum_id) VALUES (?, ?)').run(req.user.id, curriculum.id);
  res.status(201).json({ ...getCurriculum(curriculum.id), enrolled: true });
});

// STUDENT: leave a program (also removes my easier/harder version of its plan)
app.delete('/api/enrollments/:curriculumId', requireAuth, requireRole('student'), (req, res) => {
  const result = transaction(() => {
    db.prepare('DELETE FROM study_plans WHERE student_id = ? AND curriculum_id = ?').run(req.user.id, req.params.curriculumId);
    return db.prepare('DELETE FROM enrollments WHERE student_id = ? AND curriculum_id = ?').run(req.user.id, req.params.curriculumId);
  });
  if (result.changes === 0) return res.status(404).json({ error: 'You are not enrolled in this program' });
  res.json({ ok: true });
});

// ---------- Student plan versions (easier / harder) ----------

// "outdated" = the teacher regenerated their plan after the student adjusted it
const PLAN_SQL = `
  SELECT p.*, (p.created_at < c.plan_updated_at) AS outdated
  FROM study_plans p JOIN curricula c ON c.id = p.curriculum_id`;

function planFromRow(row) {
  return {
    id: row.id,
    curriculum_id: row.curriculum_id,
    level: JSON.parse(row.preferences).level,
    plan: JSON.parse(row.plan),
    created_at: row.created_at,
    outdated: Boolean(row.outdated)
  };
}

// "WHERE p.student_id = ?" makes sure students only ever see their OWN plans
app.get('/api/plans', requireAuth, requireRole('student'), (req, res) => {
  const rows = db.prepare(PLAN_SQL + ' WHERE p.student_id = ? ORDER BY p.created_at DESC').all(req.user.id);
  res.json(rows.map(planFromRow));
});

// STUDENT: make the teacher's plan easier or harder (replaces any earlier version)
app.post('/api/plans', requireAuth, requireRole('student'), async (req, res) => {
  const level = req.body?.level;
  const curriculumId = Number(req.body?.curriculumId) || 0; // 0 = "no such program" if it was missing
  if (level !== 'easier' && level !== 'harder') {
    return res.status(400).json({ error: 'Level must be easier or harder' });
  }

  const curriculum = db.prepare('SELECT * FROM curricula WHERE id = ? AND plan IS NOT NULL').get(curriculumId);
  if (!curriculum) return res.status(404).json({ error: 'Course not found or it has no plan yet' });
  if (!isEnrolled(req.user.id, curriculum.id)) {
    return res.status(403).json({ error: 'Enroll in this program first' });
  }

  let plan;
  try {
    plan = await adaptPlan(curriculum, JSON.parse(curriculum.plan), level);
  } catch (err) {
    return sendAIError(res, err);
  }

  // Delete the old version and save the new one together (a transaction = all or nothing)
  const result = transaction(() => {
    db.prepare('DELETE FROM study_plans WHERE student_id = ? AND curriculum_id = ?').run(req.user.id, curriculum.id);
    return db
      .prepare('INSERT INTO study_plans (student_id, curriculum_id, preferences, plan) VALUES (?, ?, ?, ?)')
      .run(req.user.id, curriculum.id, JSON.stringify({ level }), JSON.stringify(plan));
  });

  res.status(201).json(planFromRow(db.prepare(PLAN_SQL + ' WHERE p.id = ?').get(result.lastInsertRowid)));
});

// STUDENT: delete my version = go back to the teacher's standard plan
app.delete('/api/plans/:id', requireAuth, requireRole('student'), (req, res) => {
  const result = db
    .prepare('DELETE FROM study_plans WHERE id = ? AND student_id = ?')
    .run(req.params.id, req.user.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Plan not found' });
  res.json({ ok: true });
});

// Unknown /api routes
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// ---------- The website (HTML, CSS and JS files in the "public" folder) ----------
app.use(express.static('public'));

// ---------- If any route crashes, answer with a clean error instead of an HTML error page ----------
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server' });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`StudyPath running on http://localhost:${PORT}`));
