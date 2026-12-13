# StudyPath: Learning Guide

This guide explains **how StudyPath works**, in simple words.
Read it from top to bottom once. At the end there are **questions a teacher might ask you**, with short answers.

---

## 1. What does the app do?

StudyPath turns a course syllabus into a **week-by-week study plan** using AI.

There are three kinds of users:

| Role | What they do |
|---|---|
| 👑 **Admin** | Creates teacher accounts |
| 👩‍🏫 **Teacher** | Writes a curriculum (a course and its list of topics), then clicks a button so **AI creates the study plan** |
| 🎓 **Student** | Signs up, **enrolls** in a program, reads the plan, and can make it **Easier** or **Harder** (AI rewrites it) |

---

## 2. The big picture

The app has **4 parts** that talk to each other:

```
   ┌────────────┐   fetch('/api/...')   ┌────────────┐    SQL     ┌────────────┐
   │  BROWSER   │ ───────────────────▶ │   SERVER   │ ─────────▶ │  DATABASE  │
   │ HTML/CSS/JS│ ◀─────────────────── │  Node.js + │ ◀───────── │  SQLite    │
   │ (public/)  │      JSON answer      │  Express   │            │  (app.db)  │
   └────────────┘                       └─────┬──────┘            └────────────┘
                                              │ prompt
                                              ▼
                                        ┌────────────┐
                                        │ GOOGLE     │
                                        │ GEMINI (AI)│
                                        └────────────┘
```

- **Browser (front end):** what the user sees. Files in `public/`.
- **Server (back end):** receives requests, checks who you are, reads and writes the database, and asks the AI. Files in `server/`.
- **Database:** stores everything (users, curricula, plans) in one file, `app.db`.
- **Gemini:** Google's AI. Only the **server** talks to it, because the API key is secret.

> 💡 **Key idea:** the browser **never** touches the database or the AI directly. It always asks the server.

---

## 3. Folder tour

```
server/
  index.js         ← all the API routes (the "menu" of the server)
  db.js            ← creates the database tables
  auth.js          ← sign-up, login, and the security checks
  ai.js            ← the messages (prompts) we send to Gemini
  create-admin.js  ← a small script to create the first admin

public/            ← everything the browser downloads
  index.html       ← login page
  register.html    ← student sign-up page
  admin.html, teacher.html, student.html   ← one page per role
  css/style.css    ← all the design (colors, layout)
  js/common.js     ← helpers used by every page
  js/admin.js, teacher.js, student.js, login.js, register.js

.env               ← SECRETS (API key, JWT secret). Never upload this!
package.json       ← the list of libraries and the npm commands
```

---

## 4. Main ideas, one by one

### 4.1 Client, server and API

- The **client** is the browser. The **server** is our Node.js program.
- They talk using **HTTP requests**. Each request has:
  - a **method**: `GET` (read), `POST` (create), `PUT` (update) or `DELETE` (remove)
  - a **URL**, e.g. `/api/curricula`
  - sometimes a **body** with data, in **JSON** format
- The list of URLs the server understands is called the **API**.

Example from `public/js/common.js`. Every page uses this one function to talk to the server:

```js
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${localStorage.getItem('token') || ''}`  // the login token
    },
    body: body ? JSON.stringify(body) : undefined
  });
  ...
}
```

### 4.2 Express routes (the server side)

**Express** is a library that makes it easy to write a server. A **route** says: *"when this URL is called with this method, run this function."*

```js
app.post('/api/curricula', requireAuth, requireRole('teacher'), (req, res) => {
  // req = the request (what the browser sent)
  // res = the response (what we send back)
  ...
  res.status(201).json(newCurriculum);
});
```

The functions in the middle (`requireAuth`, `requireRole('teacher')`) are **middleware**. They run **first**, like security guards at a door. If a check fails, the guard sends an error and the real function never runs.

### 4.3 The database (SQLite)

The database has **4 tables**:

| Table | What it stores |
|---|---|
| `users` | name, email, **hashed** password, role (admin / teacher / student) |
| `curricula` | title, subject, topics, the teacher who owns it, and the AI study plan |
| `enrollments` | which student joined which program |
| `study_plans` | a student's **easier/harder** version of a plan |

Important words:

- **Primary key** (`id`): a unique number for each row.
- **Foreign key** (`teacher_id REFERENCES users(id)`): links one table to another.
- **`ON DELETE CASCADE`**: if a teacher is deleted, their curricula are deleted automatically too.

We write SQL with `?` placeholders:

```js
db.prepare('SELECT * FROM users WHERE email = ?').get(email);
```

> 🔒 The `?` keeps us safe from **SQL injection**. The library inserts the value safely, so a hacker can't type SQL code into the email box.

### 4.4 Passwords: hashing

We **never** save the real password. We save a **hash**: a scrambled version that can't be turned back into the password.

```js
const hash = await bcrypt.hash(password, 10);           // when signing up
const ok = await bcrypt.compare(password, user.password_hash);  // when logging in
```

If someone steals the database, they still don't know anyone's password.

### 4.5 Authentication: "Who are you?"

1. The user logs in with email and password.
2. The server checks the password, then creates a **JWT token**, a signed "ID card":
   ```js
   jwt.sign({ id: user.id, name: user.name, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
   ```
3. The browser saves the token in **localStorage**.
4. Every later request sends it in the header: `Authorization: Bearer <token>`.
5. The middleware `requireAuth` checks the token's signature. A fake or changed token is rejected with **401**.

### 4.6 Authorization: "Are you allowed to do this?"

Being logged in is not enough. We also check **permissions**, in two ways.

**1) By role**, with `requireRole`:

```js
app.post('/api/curricula', requireAuth, requireRole('teacher'), ...)  // only teachers
```

A student who tries this gets **403 Forbidden**.

**2) By ownership**, inside the SQL:

```js
DELETE FROM curricula WHERE id = ? AND teacher_id = ?   -- teacher_id = the logged-in user
```

So teacher A can **never** delete teacher B's curriculum, even if they know its id.

> ⚠️ The front end also hides pages (for example, a student is redirected away from `teacher.html`). But that is **only for a nice experience**. Anyone can change JavaScript in their browser, so **real security must be on the server**.

### 4.7 The AI part (Gemini)

The file `server/ai.js` sends a **prompt** (a message) to Gemini. We ask it to answer **only in JSON**, in a fixed shape:

```json
{
  "summary": "...",
  "weeks": [ { "week": 1, "goal": "...", "tasks": [ { "topic": "...", "activity": "...", "hours": 2 } ] } ],
  "tips": ["..."]
}
```

Because the shape is always the same, the front end knows how to draw it as week cards.

There are two prompts:

| Function | Who uses it | What it does |
|---|---|---|
| `generateStudyPlan` | Teacher | Creates the official plan from the topics, weeks and hours per week |
| `adaptPlan` | Student | Rewrites the teacher's plan to be **easier** or **harder**, keeping the same weeks and topics |

**Backup models:** free AI models are sometimes busy (error **503**). Then the code tries the next model in a list, so the user doesn't see an error.

**The API key** lives in `.env` and is only used on the server. If it were in the browser, anyone could steal it.

### 4.8 The front end: how a page works

Every page follows the same 4-step pattern:

1. The **HTML** has empty boxes, like `<div id="list"></div>`.
2. The **JS** keeps the data in variables: `let curricula = [];`
3. A **render function** builds HTML text and puts it in the box:
   ```js
   list.innerHTML = curricula.map(cardHtml).join('');
   ```
4. When something changes (a click, or new data from the server), **update the variable, then call render again**.

**Event delegation:** instead of adding a click listener to every button, we add **one** listener to the list. Each button has `data-action` and `data-id`:

```html
<button data-action="delete" data-id="7">Delete</button>
```
```js
list.addEventListener('click', (e) => {
  const button = e.target.closest('[data-action]');
  if (button.dataset.action === 'delete') { ... }
});
```

### 4.9 Safety in the browser: `esc()` and XSS

If a teacher types a title like `<script>steal()</script>` and we put it straight into `innerHTML`, the browser would **run it**. This attack is called **XSS** (Cross-Site Scripting).

So we always wrap user text and AI text in `esc()`:

```js
`<div class="item-title">${esc(c.title)}</div>`
```

`esc()` turns `<` into `&lt;` and so on, so the text is **shown, not run**.

### 4.10 `async` / `await` and `try` / `catch`

Talking to the server or the AI **takes time**. `await` means *"wait here for the answer, without freezing the page."*

```js
try {
  const plan = await api('/plans', { method: 'POST', body: { curriculumId, level: 'harder' } });
  // success → show the plan
} catch (err) {
  toast(err.message, 'error');   // failure → show a red message
}
```

---

## 5. One full example, step by step

**A student clicks "🔥 Harder".** Here is everything that happens:

1. **Browser** (`student.js`): `changeLevel('harder')` runs. It sets `adjusting = 'harder'` and redraws the page, which shows "AI is making your plan harder…".
2. **Browser** sends `POST /api/plans` with `{ curriculumId: 1, level: "harder" }` and the token.
3. **Server** runs `requireAuth`: is the token valid? ✅
4. **Server** runs `requireRole('student')`: is this user a student? ✅
5. **Server** checks the level is `easier` or `harder`, that the curriculum exists and has a plan, and that **this student is enrolled**. ✅
6. **Server** calls `adaptPlan(...)` in `ai.js` → Gemini returns a new JSON plan.
7. **Server** deletes the student's old version (if any) and saves the new one, both inside one **transaction** (all or nothing).
8. **Server** answers `201 Created` with the new plan as JSON.
9. **Browser** saves it in `myPlans`, sets `adjusting = null`, redraws the page, and shows the toast "Your harder plan is ready 🔥".

---

## 6. HTTP status codes used in this app

| Code | Meaning | Example |
|---|---|---|
| **200** | OK | Got the list of curricula |
| **201** | Created | A new curriculum was saved |
| **400** | Bad request (your data is wrong) | Password shorter than 6 characters |
| **401** | Not logged in / bad token | No token sent |
| **403** | Logged in, but **not allowed** | A student tries to create a curriculum |
| **404** | Not found | Curriculum doesn't exist, or isn't yours |
| **429** | Too many requests | Free AI limit reached |
| **502 / 503** | AI failed / AI busy | Gemini had a problem |

---

## 7. Questions a teacher might ask (with answers)

### 🟢 Basics

1. **What problem does your app solve?**
   It turns a course's topic list into a clear week-by-week study plan using AI. Students can also make it easier or harder for their level.

2. **What technologies did you use?**
   HTML, CSS and plain JavaScript for the front end; Node.js with Express for the server; SQLite for the database; Google Gemini for AI.

3. **What is the difference between front end and back end?**
   The front end runs in the user's browser (what they see). The back end runs on the server (logic, database, secrets).

4. **What is an API?**
   A list of URLs the server understands, like `POST /api/enrollments`. The front end uses them to ask the server to do things.

5. **What is JSON?**
   A text format for data, like `{ "name": "Sam", "role": "student" }`. Browser and server send data to each other as JSON.

6. **What do GET, POST, PUT and DELETE mean?**
   Read, create, update and delete.

7. **What is `npm` and what is `package.json`?**
   npm installs libraries. `package.json` lists the libraries we need and our commands, like `npm run dev`.

### 🗄️ Database

8. **Why SQLite?**
   It's simple: the whole database is one file, with no separate database server to install. It's even **built into Node.js** (`node:sqlite`), so we don't need an extra library. That's perfect for a small project.

   *Extra fact:* we first used a library called `better-sqlite3`, but it has to be **compiled** with Visual Studio C++ tools on Windows, and `npm install` failed on computers without them. Switching to the built-in SQLite fixed that.

9. **Name your tables and what they store.**
   `users`, `curricula`, `enrollments`, `study_plans` (see section 4.3).

10. **What is a foreign key?**
    A column that points to a row in another table. For example, `curricula.teacher_id` points to `users.id`.

11. **What does `ON DELETE CASCADE` do?**
    When the parent row is deleted, the child rows are deleted too. If a teacher is removed, their curricula disappear.

12. **Why does `enrollments` have a primary key of `(student_id, curriculum_id)`?**
    So a student can enroll in the same program only once.

13. **What is a transaction, and where do you use one?**
    A group of database steps that either all happen or none happen. We use one when a student changes difficulty (delete old version + insert new one), and when a student leaves a program.

14. **How do you stop SQL injection?**
    With `?` placeholders in `db.prepare(...)`. User input is never glued directly into the SQL text.

### 🔒 Security

15. **What is the difference between authentication and authorization?**
    Authentication = *who are you?* (login, token). Authorization = *what are you allowed to do?* (roles, ownership).

16. **How are passwords stored?**
    As **bcrypt hashes**, never as plain text.

17. **What is a JWT and what is inside yours?**
    A signed token that proves who you are. Ours contains the user's `id`, `name` and `role`, and expires after 7 days.

18. **Can a user change their role inside the token to "admin"?**
    No. The token is **signed** with `JWT_SECRET`. If anyone changes it, the signature check fails and the server returns 401. Also, `requireAuth` loads the user's real role from the database.

19. **What is middleware? Give examples.**
    Functions that run before the route's main code. `requireAuth` and `requireRole` are our middleware.

20. **How do you stop teacher A from deleting teacher B's curriculum?**
    The SQL includes `AND teacher_id = ?` with the logged-in teacher's id. If it isn't theirs, nothing is deleted and we return 404.

21. **Why can't a student register as a teacher?**
    The register route **always** creates a `student`, whatever the browser sends. Only the admin can create teachers.

22. **If you hide the teacher page from students in JavaScript, is that enough?**
    No. Front-end checks can be bypassed. The **server** checks every request.

23. **What is XSS and how did you prevent it?**
    It's when someone injects HTML or JavaScript into a page. We pass all user and AI text through `esc()` before using `innerHTML`.

24. **Why is the Gemini API key in `.env` and not in the JavaScript files?**
    Files in `public/` are sent to every visitor, so anyone could read and steal the key. `.env` stays on the server and is in `.gitignore`.

25. **What happens if a teacher is deleted while still logged in?**
    `requireAuth` looks up the user in the database on every request. The user no longer exists, so they get 401 immediately.

### 🤖 AI

26. **How does the AI create a plan?**
    The server sends Gemini a prompt with the course title, topics, weeks and hours per week, plus rules, and asks for JSON in a fixed shape.

27. **Why do you ask the AI for JSON instead of normal text?**
    So the program can read it reliably and draw week cards, hours and tips.

28. **What is the difference between the teacher's prompt and the student's prompt?**
    The teacher's prompt creates a new plan from the topics. The student's prompt takes the teacher's plan and rewrites it easier or harder, with the same weeks and topics.

29. **What happens if Gemini is busy?**
    On error 503, 500 or 404, the code tries the next model in the list. If all of them fail, the user sees a friendly error.

30. **What if the AI returns something wrong?**
    We check that `plan.weeks` is an array. If not, we throw an error and the user is asked to try again.

31. **How do students know if the teacher changed the plan after they adjusted it?**
    We compare dates. If the student's version is older than `plan_updated_at`, it is marked `outdated` and a warning is shown.

### 🖥️ Front end

32. **How does a page show data from the server?**
    It calls `api()`, saves the result in a variable, then a `render…()` function builds HTML and puts it on the page with `innerHTML`.

33. **What is event delegation and why use it?**
    One listener on a parent element handles clicks for all its buttons. It's simpler, and it still works after the HTML is redrawn.

34. **Where is the login token stored? Is that safe?**
    In `localStorage`. It's simple and fine for a student project. A more secure option is an `httpOnly` cookie, which JavaScript can't read.

35. **What does `async/await` do?**
    It waits for slow things (server, AI) without freezing the page, so the code reads top to bottom.

36. **What does `e.preventDefault()` do in a form?**
    It stops the browser from reloading the page when the form is submitted, so our JavaScript can handle it.

### 💭 Design and improvements

37. **Why did you not use React?**
    For a small project, plain JavaScript is easier to understand and needs no build step. Every line is visible.

38. **What would you improve next?**
    Ideas: students ticking off tasks to track progress; email password reset; letting teachers edit the AI plan by hand; tests; moving the token to an httpOnly cookie; rate limiting on login.

39. **What was the hardest part?**
    (Answer in your own words. For example: getting the AI to always return the right JSON, or making sure each user can only change their own data.)

40. **How would you deploy this online?**
    Put it on a Node hosting service, set the `.env` values there, and run `npm start`. SQLite needs a disk that is not wiped when the app restarts.

---

## 8. Practice tasks (to learn by doing)

Try these small changes. Each one teaches something:

1. **Easy:** change the main color in `public/css/style.css` (`--primary`). *(CSS variables)*
2. **Easy:** add a 4th tip rule to the teacher prompt in `server/ai.js`. *(prompts)*
3. **Medium:** show the number of topics on each program card in Browse. *(render functions)*
4. **Medium:** add a "phone number" field to sign-up: a new column, the route and the form. *(full stack)*
5. **Hard:** let students tick tasks as "done" and save that in the database. *(new table + new API route)*

---

## 9. Mini glossary

| Word | Simple meaning |
|---|---|
| **API** | The list of URLs a server understands |
| **Route** | One URL + method the server handles |
| **Middleware** | A check that runs before the route (like a door guard) |
| **JSON** | A text format for data |
| **Hash** | One-way scrambled text (for passwords) |
| **JWT / token** | A signed digital ID card the browser sends with each request |
| **Role** | The user type: admin, teacher or student |
| **Foreign key** | A column that points to another table |
| **Transaction** | Several database steps that succeed or fail together |
| **Prompt** | The message we send to the AI |
| **XSS** | An attack that injects code into a web page |
| **SQL injection** | An attack that injects SQL code through input boxes |
| **Event delegation** | One listener on a parent handles all child buttons |
| **`.env`** | A file for secrets that is never uploaded |
