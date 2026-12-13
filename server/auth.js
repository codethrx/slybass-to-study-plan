// Authentication (who are you?) and authorization (are you allowed?).
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from './db.js';

// Creates a login token that contains the user's id, name and role.
function makeToken(user) {
  return jwt.sign({ id: user.id, name: user.name, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

// Creates a user with the given role. Used by: student sign-up, admin adding teachers,
// and the create-admin script. Returns { user } on success or { error } on failure.
export async function createUser({ name, email, password }, role) {
  if (!name?.trim() || !email?.trim() || !password) {
    return { error: 'Name, email and password are required' };
  }
  if (password.length < 6) {
    return { error: 'Password must be at least 6 characters' };
  }

  const cleanEmail = email.trim().toLowerCase();
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail)) {
    return { error: 'Email is already registered' };
  }

  const hash = await bcrypt.hash(password, 10);
  const result = db
    .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(name.trim(), cleanEmail, hash, role);

  // Never send password_hash to the browser
  const user = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(result.lastInsertRowid);
  return { user };
}

// POST /api/auth/register  — public sign-up is ALWAYS a student.
// Teachers are added by an admin, admins are created with `npm run create-admin`.
export async function register(req, res) {
  const { user, error } = await createUser(req.body || {}, 'student');
  if (error) return res.status(400).json({ error });
  res.status(201).json({ token: makeToken(user), user });
}

// POST /api/auth/login
export async function login(req, res) {
  const { email, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').trim().toLowerCase());

  // Same message for "no such user" and "wrong password" so attackers can't guess emails
  if (!user || !(await bcrypt.compare(password || '', user.password_hash))) {
    return res.status(401).json({ error: 'Wrong email or password' });
  }
  res.json({
    token: makeToken(user),
    user: { id: user.id, name: user.name, email: user.email, role: user.role }
  });
}

// Middleware: the request must carry a valid token. Puts the user in req.user.
export function requireAuth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Not logged in' });

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  // Load the user fresh from the DB, so deleted accounts are locked out immediately
  const user = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(payload.id);
  if (!user) return res.status(401).json({ error: 'Account no longer exists' });

  req.user = user;
  next();
}

// Middleware: the logged-in user must have this role. Use after requireAuth.
export function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) return res.status(403).json({ error: 'Forbidden' });
    next();
  };
}
