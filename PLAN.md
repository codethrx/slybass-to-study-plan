# Syllabus → Study Plan: Implementation Plan

## 1. What we are building

A web app with two kinds of users:

- **Teacher**: signs up, then creates, edits and deletes **curricula**. A curriculum is a course title, a subject, and a list of topics or units.
- **Student**: signs up, browses the curricula, picks one, and enters a few preferences (hours per week, deadline, current level). **Gemini AI** turns the curriculum into a **personal week-by-week study plan**. The student can view and delete their saved plans.

**Tech:** React (Vite) for the frontend, Node + Express for the backend, SQLite for the database, Google Gemini (free tier) for AI. Everything lives in **one repo with one `package.json`**.

---

## 2. Folder structure (kept small on purpose)

```
slybass-to-study-plan/
├── package.json          ← one file for all dependencies and scripts
├── vite.config.js        ← tells Vite the React app is in /client and proxies /api to the server
├── .env                  ← secrets (NOT committed)
├── .env.example          ← template of .env (committed)
├── .gitignore
│
├── server/
│   ├── index.js          ← Express app: all API routes live here
│   ├── db.js             ← opens SQLite and creates the tables
│   ├── auth.js           ← register/login helpers + auth middleware
│   └── ai.js             ← one function that talks to Gemini
│
└── client/
    ├── index.html
    └── src/
        ├── main.jsx      ← React entry point
        ├── App.jsx       ← routes + navbar + "who is logged in"
        ├── api.js        ← small fetch() wrapper that adds the token
        └── pages/
            ├── Login.jsx
            ├── Register.jsx
            ├── TeacherDashboard.jsx   ← list/create/edit/delete curricula
            └── StudentDashboard.jsx   ← pick a curriculum, generate and view plans
```

That is **4 server files and 7 client files**. Don't add more until one of them gets too long (more than about 300 lines).

---

## 3. Dependencies

```bash
npm init -y
npm install express better-sqlite3 bcryptjs jsonwebtoken @google/genai
npm install react react-dom react-router-dom
npm install -D vite @vitejs/plugin-react concurrently
```

| Package | Why |
|---|---|
| `express` | HTTP server and routes |
| `better-sqlite3` | SQLite with a simple, synchronous API (no async/await needed for queries) |
| `bcryptjs` | Hashes passwords (pure JS, so it installs cleanly on Windows) |
| `jsonwebtoken` | Creates and verifies login tokens (JWT) |
| `@google/genai` | Official Google Gemini SDK |
| `react-router-dom` | Pages and URLs in React |
| `vite` | Runs and builds the React app |
| `concurrently` | Starts the server and the client with one command |

You need **Node 20.6 or newer**, so that `--env-file` works and you don't need `dotenv`.

### `package.json` scripts

```json
"type": "module",
"scripts": {
  "dev": "concurrently \"npm:server\" \"npm:client\"",
  "server": "node --env-file=.env --watch server/index.js",
  "client": "vite",
  "build": "vite build",
  "start": "node --env-file=.env server/index.js"
}
```

### `vite.config.js`

```js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'client',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },          // → client/dist
  server: { proxy: { '/api': 'http://localhost:3001' } } // frontend calls /api/... and Vite forwards it
});
```

### `.env.example`

```
PORT=3001
JWT_SECRET=change-me-to-a-long-random-string
GEMINI_API_KEY=your-key-from-aistudio.google.com
```

Get a free Gemini key at **https://aistudio.google.com/apikey**.

### `.gitignore`

```
node_modules
.env
*.db
client/dist
```

---

## 4. Database (`server/db.js`)

Three tables are all we need:

```sql
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('teacher', 'student')),
  created_at    TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS curricula (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  subject     TEXT NOT NULL,
  description TEXT,
  topics      TEXT NOT NULL,          -- plain text, one topic or unit per line
  created_at  TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS study_plans (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  curriculum_id INTEGER NOT NULL REFERENCES curricula(id) ON DELETE CASCADE,
  preferences   TEXT NOT NULL,        -- JSON string: { hoursPerWeek, weeks, level, notes }
  plan          TEXT NOT NULL,        -- JSON string returned by Gemini
  created_at    TEXT DEFAULT CURRENT_TIMESTAMP
);
```

`db.js` opens `app.db`, runs `PRAGMA foreign_keys = ON`, executes the SQL above, and exports `db`.

---

## 5. Authentication and authorization (`server/auth.js`)

**Authentication** answers "who are you?". **Authorization** answers "are you allowed to do this?".

### How login works
1. **Register** (`POST /api/auth/register`): the request carries name, email, password and role. Hash the password with `bcrypt.hash(password, 10)`, insert the user, and return a token.
2. **Login** (`POST /api/auth/login`): find the user by email and check the password with `bcrypt.compare`. On success, return a token.
3. **Token** = `jwt.sign({ id, role, name }, JWT_SECRET, { expiresIn: '7d' })`.
4. The frontend stores the token in `localStorage` and sends it on every request as `Authorization: Bearer <token>`.

### Two middleware functions do all the protection

```js
export function requireAuth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Not logged in' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET); // { id, role, name }
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireRole(role) {
  return (req, res, next) =>
    req.user.role === role ? next() : res.status(403).json({ error: 'Forbidden' });
}
```

### Authorization rules
| Rule | Where it is enforced |
|---|---|
| Only teachers can create, edit or delete curricula | `requireRole('teacher')` on those routes |
| A teacher can only edit or delete **their own** curricula | SQL: `WHERE id = ? AND teacher_id = ?` (`req.user.id`). If no row changes, return 404 |
| Only students can generate plans | `requireRole('student')` |
| A student can only see or delete **their own** plans | SQL: `WHERE student_id = ?` (`req.user.id`) |
| Any logged-in user can list and view curricula | `requireAuth` only |

> **Important:** never trust `role` or `teacher_id` sent from the frontend. Always use `req.user` from the verified token.
> At registration, check that the role is exactly `'teacher'` or `'student'`. (Optional later: require an invite code for teacher sign-ups.)

---

## 6. API routes (all in `server/index.js`)

| Method | URL | Who | What it does |
|---|---|---|---|
| POST | `/api/auth/register` | anyone | Create an account and return `{ token, user }` |
| POST | `/api/auth/login` | anyone | Return `{ token, user }` |
| GET | `/api/me` | logged in | Return the current user (from the token) |
| GET | `/api/curricula` | logged in | List all curricula (teachers can add `?mine=1`) |
| GET | `/api/curricula/:id` | logged in | Get one curriculum |
| POST | `/api/curricula` | teacher | Create a curriculum |
| PUT | `/api/curricula/:id` | teacher (owner) | Update a curriculum |
| DELETE | `/api/curricula/:id` | teacher (owner) | Delete a curriculum |
| POST | `/api/plans` | student | Body `{ curriculumId, hoursPerWeek, weeks, level, notes }`. Calls Gemini, saves the plan and returns it |
| GET | `/api/plans` | student | List my plans |
| GET | `/api/plans/:id` | student (owner) | Get one plan |
| DELETE | `/api/plans/:id` | student (owner) | Delete my plan |

Example of how the middleware is chained:

```js
app.post('/api/curricula', requireAuth, requireRole('teacher'), (req, res) => { ... });
```

For production (`npm start`), `index.js` also serves the built React app:

```js
app.use(express.static('client/dist'));
app.get('*', (req, res) => res.sendFile(path.resolve('client/dist/index.html')));
```

Add this **after** all the `/api` routes.

---

## 7. AI (`server/ai.js`)

The Gemini API key stays **only on the server**. The browser never sees it.

```js
import { GoogleGenAI } from '@google/genai';
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function generateStudyPlan(curriculum, prefs) {
  const prompt = `
You are a study coach. Create a study plan for a student.
Course: ${curriculum.title} (${curriculum.subject})
Description: ${curriculum.description || '-'}
Topics (one per line):
${curriculum.topics}

Student level: ${prefs.level}
Hours available per week: ${prefs.hoursPerWeek}
Number of weeks: ${prefs.weeks}
Extra notes: ${prefs.notes || '-'}

Cover every topic. Put the topics in a sensible order and keep each week within the hours limit.
Return ONLY JSON in this shape:
{ "summary": string,
  "weeks": [ { "week": number, "goal": string,
               "tasks": [ { "topic": string, "activity": string, "hours": number } ] } ],
  "tips": [string] }`;

  const res = await ai.models.generateContent({
    model: 'gemini-2.5-flash',   // free-tier model; check AI Studio for the current Flash model name
    contents: prompt,
    config: { responseMimeType: 'application/json' }
  });
  return JSON.parse(res.text);
}
```

**Handle errors in the route:**
- Wrap the call in `try/catch`. If Gemini fails or returns bad JSON, respond with `502 { error: 'AI failed, try again' }`.
- The free tier has rate limits. A `429` error means "too many requests", so show a friendly "wait a minute" message.
- Check the inputs before calling Gemini: `hoursPerWeek` from 1 to 60, `weeks` from 1 to 52. This keeps prompts small and the quota safe.

---

## 8. Frontend (`client/src`)

### `api.js`: one helper for every request
```js
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${localStorage.getItem('token') || ''}`
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}
```

### `App.jsx`
- Keeps `user` in state. It is loaded from `localStorage` on start, set on login, and cleared on logout.
- Routes:
  - `/login`, `/register`
  - `/teacher`: shows `TeacherDashboard` only if `user.role === 'teacher'`; otherwise redirects
  - `/student`: shows `StudentDashboard` only if `user.role === 'student'`
  - `/`: redirects to the right dashboard based on the role, or to `/login`
- A simple navbar with the user's name and a **Logout** button.

> Hiding pages in React only improves the user experience. It is **not** security. The real protection is the server middleware in section 5.

### Pages
- **Login / Register**: plain forms. Register has a role dropdown (Teacher or Student). On success, save `token` and `user`, then redirect.
- **TeacherDashboard**: a form (title, subject, description, and a topics textarea with one topic per line), plus a list of "My curricula" with Edit and Delete buttons.
- **StudentDashboard**:
  1. A dropdown of all curricula.
  2. Inputs for hours per week, number of weeks, a level dropdown (beginner/intermediate/advanced) and notes.
  3. A **Generate plan** button that shows "Generating…" while it waits, then shows the plan as week cards (goal plus a task list with hours) and the tips.
  4. A "My plans" list to reopen or delete earlier plans.

Use plain CSS (one `<style>` or `index.css`) or a classless CSS library such as **Pico.css** from a CDN, so you don't have to learn a UI framework too.

---

## 9. Build order (do it in this sequence, and test after each step)

| Step | Task | You're done when… |
|---|---|---|
| 1 | `npm init`, install packages, add scripts, `vite.config.js`, `.gitignore`, `.env` | `npm run dev` starts both processes |
| 2 | `db.js` with the 3 tables | `app.db` file appears with the tables |
| 3 | Register and login routes + `auth.js` | You can register and log in with Thunder Client or Postman and get a token back |
| 4 | `requireAuth` and `requireRole` + `/api/me` | `/api/me` returns 401 without a token and your user with one |
| 5 | Curricula CRUD routes with owner checks | A teacher can create a curriculum; a student gets 403 on POST; a second teacher can't delete the first teacher's curriculum |
| 6 | `ai.js` + `POST /api/plans` | Calling it as a student returns a JSON plan and saves it in the DB |
| 7 | Remaining plan routes (list/get/delete) | A student only sees their own plans |
| 8 | React: `api.js`, `App.jsx`, Login and Register | You can log in from the browser and land on the right dashboard |
| 9 | TeacherDashboard | Full create/edit/delete from the UI |
| 10 | StudentDashboard | Generate and view a plan from the UI |
| 11 | Polish: loading states, error messages, empty states | No blank screens or raw errors |
| 12 | `npm run build` then `npm start` | The app works on `http://localhost:3001` from a single server |

**Commit to git after each step** with a clear message, for example `step 5: curricula CRUD`.

---

## 10. Manual test checklist

- [ ] A wrong password shows an error and no token is issued
- [ ] A student can't open `/teacher`, and calling `POST /api/curricula` directly returns 403
- [ ] Teacher B can't edit or delete Teacher A's curriculum (404 or 403)
- [ ] Student B can't read Student A's plan via `/api/plans/:id`
- [ ] An expired or edited token returns 401, and the UI logs out
- [ ] Gemini errors (wrong key, rate limit) show a friendly message, not a crash
- [ ] The `.env` file and `app.db` are not committed

---

## 11. Optional extras (only after everything above works)

- Teacher pastes a raw syllabus and Gemini splits it into a clean topic list.
- Students tick tasks as done and track progress (needs a `done` flag stored inside the plan JSON).
- Teachers see how many students made plans from each curriculum.
- Export a plan as PDF (with the browser's print dialog: `window.print()`).
