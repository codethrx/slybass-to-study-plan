# Syllabus → Study Plan

Teachers add curricula. Students pick one, and Gemini AI turns it into a personal week-by-week study plan.

**Stack:** React (Vite) · Node + Express · SQLite · Google Gemini (free tier)

## Run it

1. Install Node 20.6 or newer, then run:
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
4. Start the server and the client:
   ```bash
   npm run dev
   ```
   Open http://localhost:5173

## Who does what

| Role | How they get an account | What they can do |
|---|---|---|
| **Admin** | `npm run create-admin` | Add and remove teachers, and see stats |
| **Teacher** | Added by the admin | Create curricula, **generate the study plan with AI**, and see enrolled students |
| **Student** | Signs up on the Register page | **Enroll in programs**, view the plan, and **change the difficulty** (Easier / Standard / Harder). AI rewrites the plan to match |

A curriculum opens for enrollment once its study plan is generated. Students only see the full plan after they enroll.

**AI model:** set with `GEMINI_MODEL` in `.env`. If that model is busy, the app automatically tries a backup model. If you get a "model not available" error, Google retired it; pick a newer one from https://ai.google.dev/gemini-api/docs/models

**Production:** run `npm run build`, then `npm start`. Then open http://localhost:3001.

The database file `app.db` is created automatically the first time you run the app. Delete it to start fresh.

## Where things are

| File | What it does |
|---|---|
| `server/index.js` | All API routes |
| `server/db.js` | SQLite tables |
| `server/auth.js` | Register/login + `requireAuth` / `requireRole` middleware |
| `server/ai.js` | The Gemini prompt |
| `server/create-admin.js` | Terminal script that creates an admin |
| `client/src/index.css` | All styles. Change the colors at the top |
| `client/src/components.jsx` | Shared UI: logo, banners, toasts, confirm dialog, password field |
| `client/public/favicon.svg` | Browser tab icon |
| `client/src/App.jsx` | Pages, navbar, login state |
| `client/src/api.js` | `fetch` helper that sends the token |
| `client/src/pages/*` | Login, Register, Teacher and Student dashboards |

See [PLAN.md](PLAN.md) for the full design.
