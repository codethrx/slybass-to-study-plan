# Syllabus → Study Plan (StudyPath)

Teachers add curricula and generate a week-by-week study plan with AI. Students enroll in programs and can make the plan easier or harder.

**Stack:** plain HTML/CSS/JavaScript (no framework, no build step) · Node + Express · SQLite (Node's built-in `node:sqlite`) · Google Gemini (free tier)

## Run it

1. Install **Node 22.13 or newer** (it has SQLite built in, so nothing needs compiling), then run:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in:
   - `JWT_SECRET`: any long random string
   - `GEMINI_API_KEY`: a free key from https://aistudio.google.com/apikey
3. Create your admin account (only needed once):
   ```bash
   npm run create-admin
   ```
   It asks for a name, email and password. You can also pass them directly:
   `npm run create-admin -- "Admin Name" admin@school.com secret123`
4. Start the app:
   ```bash
   npm run dev
   ```
   Open http://localhost:3001

`npm run dev` restarts the server when you change a file in `server/`. After changing a file in `public/`, just refresh the browser.

The database file `app.db` is created automatically the first time you run the app. Delete it to start fresh.

## Who does what

| Role | How they get an account | What they can do |
|---|---|---|
| **Admin** | `npm run create-admin` | Add and remove teachers, and see stats |
| **Teacher** | Added by the admin | Create curricula, **generate the study plan with AI**, and see enrolled students |
| **Student** | Signs up on the Register page | **Enroll in programs**, view the plan, and **change the difficulty** (Easier / Standard / Harder). AI rewrites the plan to match |

A curriculum opens for enrollment once its study plan is generated. Students only see the full plan after they enroll.

**AI model:** set with `GEMINI_MODEL` in `.env`. If that model is busy, the app automatically tries a backup model. If you get a "model not available" error, Google retired it; pick a newer one from https://ai.google.dev/gemini-api/docs/models

## Where things are

```
server/                  ← the back end (Node)
  index.js               all API routes (/api/...)
  db.js                  SQLite tables
  auth.js                register/login + requireAuth / requireRole
  ai.js                  the Gemini prompts
  create-admin.js        terminal script that creates an admin

public/                  ← the website (sent to the browser as-is)
  index.html             login page
  register.html          student sign-up
  admin.html             admin dashboard
  teacher.html           teacher dashboard
  student.html           student dashboard
  css/style.css          all styles (change the colors at the top)
  js/common.js           shared helpers: api(), login state, esc(), toasts, confirm dialog…
  js/<page>.js           the code for each page
```

### How each page works

Every page follows the same simple pattern:

1. **HTML** has the fixed parts (forms, headings) and empty boxes like `<div id="list"></div>`.
2. **JS** keeps the data in plain variables (`let curricula = []`) and has `render…()` functions that build HTML strings and put them into those boxes with `innerHTML`.
3. When something changes (a button click, data from the server), update the variable, then call `render…()` again.
4. Buttons inside lists use `data-action="..."` and `data-id="..."`. One click listener on the list reads them ("event delegation"), so you don't need a listener per button.

**Safety:** always wrap user or AI text in `esc()` before putting it into `innerHTML`. That stops anyone from injecting HTML or scripts.

📖 **New to the code?** Read [LEARNING_GUIDE.md](LEARNING_GUIDE.md). It explains everything simply and lists questions a teacher might ask.

See [PLAN.md](PLAN.md) for the original design notes.
