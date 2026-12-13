// Shared code used by every page:
//   1. talking to the server        4. small helpers (dates, colors…)
//   2. login state                  5. pieces of HTML used on many pages
//   3. safe HTML (esc)              6. toasts, confirm dialog, AI progress

// ======================= 1. Talking to the server =======================

// One helper for every request. It adds the login token and turns errors into JS errors.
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

  // Token expired or invalid → log out
  if (res.status === 401 && localStorage.getItem('token')) logout();

  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// ======================= 2. Login state =======================

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem('user'));
  } catch {
    return null;
  }
}

export function saveLogin({ token, user }) {
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(user));
}

export function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  location.href = '/';
}

// Each role has its own page: /admin.html, /teacher.html, /student.html
export function homeFor(user) {
  return `/${user.role}.html`;
}

// Call at the top of a dashboard page. Sends the visitor away if they
// aren't logged in with the right role. (Real security is on the server.)
export function requireRole(role) {
  const user = getUser();
  if (!user) {
    location.href = '/';
    return null;
  }
  if (user.role !== role) {
    location.href = homeFor(user);
    return null;
  }
  return user;
}

// ======================= 3. Safe HTML =======================

// ALWAYS wrap text from users or the AI in esc() before putting it into innerHTML.
// It turns characters like < and > into harmless text, so nobody can inject HTML/scripts.
export function esc(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, (ch) => map[ch]);
}

// ======================= 4. Small helpers =======================

// SQLite gives dates like "2026-12-13 10:30:00" (UTC). This turns them into "Dec 13, 2026".
export function formatDate(sqliteDate) {
  return new Date(sqliteDate.replace(' ', 'T') + 'Z').toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

// "Loops\nFunctions\n" -> ["Loops", "Functions"]
export function topicList(topics) {
  return topics.split('\n').map((t) => t.trim()).filter(Boolean);
}

export function initials(name = '') {
  return name.split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

export function firstName(name = '') {
  return name.split(' ')[0];
}

export function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const COLORS = [
  ['#4f46e5', '#eef2ff'], // indigo
  ['#db2777', '#fdf2f8'], // pink
  ['#059669', '#ecfdf5'], // green
  ['#ea580c', '#fff7ed'], // orange
  ['#7c3aed', '#f5f3ff'], // violet
  ['#0284c7', '#f0f9ff'], // sky
  ['#ca8a04', '#fefce8'], // amber
  ['#0d9488', '#f0fdfa']  // teal
];

// Color number i, as a CSS style string for style="...". The CSS uses var(--c) and var(--c-soft).
export function colorAt(i) {
  const [c, soft] = COLORS[i % COLORS.length];
  return `--c:${c};--c-soft:${soft}`;
}

// The same text always gets the same color (e.g. every "Math" course is green)
export function colorFor(text = '') {
  let hash = 0;
  for (const ch of text.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return colorAt(hash);
}

// ======================= 5. Pieces of HTML =======================

export const spinnerHtml = '<span class="spinner"></span>';

export function avatarHtml(name) {
  return `<span class="avatar" style="${colorFor(name)}">${esc(initials(name))}</span>`;
}

export function emptyHtml(icon, title, text = '') {
  return `
    <div class="empty">
      <div class="empty-icon">${icon}</div>
      <div class="empty-title">${esc(title)}</div>
      ${text ? `<p>${esc(text)}</p>` : ''}
    </div>`;
}

// Grey shimmering boxes shown while data loads
export function skeletonHtml(count = 3, height = 88) {
  const box = `<div class="skeleton" style="height:${height}px"></div>`;
  return `<div class="stack">${box.repeat(count)}</div>`;
}

// Colorful banner at the top of each dashboard. pills = [[number, label], ...]
export function heroHtml({ eyebrow, title, text, pills = [] }) {
  return `
    <section class="hero">
      <div class="hero-content">
        <div class="hero-eyebrow">${esc(eyebrow)}</div>
        <h1>${esc(title)}</h1>
        <p>${esc(text)}</p>
      </div>
      ${pills.length ? `<div class="hero-side">
        ${pills.map(([value, label]) => `<div class="hero-pill"><strong>${value}</strong><span>${esc(label)}</span></div>`).join('')}
      </div>` : ''}
    </section>`;
}

// A study plan (from Gemini) as colorful week cards
export function planHtml(plan, hoursPerWeek) {
  const { summary, weeks = [], tips = [] } = plan;

  const weekCards = weeks.map((week, index) => {
    const tasks = week.tasks || [];
    const total = tasks.reduce((sum, t) => sum + (Number(t.hours) || 0), 0);
    const percent = Math.min(100, (total / hoursPerWeek) * 100);
    return `
      <div class="week" style="${colorAt(index)}">
        <div class="week-head">
          <span class="week-num">Week ${esc(week.week ?? index + 1)}</span>
          <span class="task-hours">${total} / ${hoursPerWeek} h</span>
        </div>
        <div class="hours-bar"><div style="width:${percent}%"></div></div>
        <div class="week-goal">${esc(week.goal)}</div>
        ${tasks.map((t) => `
          <div class="task">
            <div class="row between" style="align-items:flex-start">
              <span class="task-topic">${esc(t.topic)}</span>
              <span class="task-hours">${esc(t.hours)} h</span>
            </div>
            <div class="task-activity">${esc(t.activity)}</div>
          </div>`).join('')}
      </div>`;
  });

  return `
    ${summary ? `<p class="plan-summary">${esc(summary)}</p>` : ''}
    <div class="weeks">${weekCards.join('')}</div>
    ${tips.length ? `
      <div class="tips">
        <h4>💡 Tips for success</h4>
        <ul>${tips.map((tip) => `<li>${esc(tip)}</li>`).join('')}</ul>
      </div>` : ''}`;
}

// Fills <header id="topbar"> with the logo, the user's name and a Log out button
export function renderTopbar(user) {
  const topbar = document.querySelector('#topbar');
  topbar.innerHTML = `
    <div class="topbar-inner">
      <a class="brand" href="/">
        <img src="/favicon.svg" width="34" height="34" alt="" />
        <span>Study<span class="brand-accent">Path</span></span>
      </a>
      <div class="user-menu">
        <span class="badge badge-${user.role}">${user.role}</span>
        ${avatarHtml(user.name)}
        <span class="user-name">${esc(user.name)}</span>
        <button class="btn btn-ghost btn-sm" id="logout-btn">Log out</button>
      </div>
    </div>`;
  topbar.querySelector('#logout-btn').addEventListener('click', logout);
}

// Shows a spinner in a button while waiting (and disables it)
export function setLoading(button, isLoading) {
  if (isLoading) {
    button.dataset.label = button.innerHTML;
    button.innerHTML = `${spinnerHtml} ${button.textContent.trim()}`;
    button.disabled = true;
  } else {
    button.innerHTML = button.dataset.label;
    button.disabled = false;
  }
}

// ======================= 6. Toasts, confirm dialog, AI progress =======================

// Small message in the bottom-right corner that disappears after 3.5 seconds
export function toast(message, type = 'success') {
  let box = document.querySelector('.toasts');
  if (!box) {
    box = document.createElement('div');
    box.className = 'toasts';
    document.body.append(box);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `<span class="toast-icon">${type === 'error' ? '✕' : '✓'}</span>${esc(message)}`;
  box.append(el);
  setTimeout(() => el.remove(), 3500);
}

// A nicer version of confirm(). Usage:  if (await confirmDialog({ title: 'Delete?' })) { ... }
export function confirmDialog({ title, message = '', confirmText = 'Delete' }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-icon">⚠️</div>
        <h3>${esc(title)}</h3>
        ${message ? `<p>${esc(message)}</p>` : ''}
        <div class="modal-actions">
          <button class="btn btn-ghost" data-answer="no">Cancel</button>
          <button class="btn btn-danger-solid" data-answer="yes">${esc(confirmText)}</button>
        </div>
      </div>`;

    function close(answer) {
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
      resolve(answer);
    }
    function onKey(e) {
      if (e.key === 'Escape') close(false);
    }

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) return close(false); // clicked outside the box
      const button = e.target.closest('[data-answer]');
      if (button) close(button.dataset.answer === 'yes');
    });
    document.addEventListener('keydown', onKey);
    document.body.append(backdrop);
    backdrop.querySelector('[data-answer="yes"]').focus();
  });
}

// Shows "AI is working…" with a message that changes every 2.5 seconds.
// Returns a function you call to stop the timer.
const AI_STEPS = [
  'Reading the curriculum…',
  'Putting topics in a smart order…',
  'Fitting tasks into the weekly hours…',
  'Writing activities and practice…',
  'Almost there…'
];

export function showAiProgress(container, title) {
  container.innerHTML = `
    <div class="generating">
      <div class="orb"></div>
      <div>
        <strong>${esc(title)}</strong>
        <div class="small" data-step>${AI_STEPS[0]}</div>
      </div>
    </div>`;
  let step = 0;
  const timer = setInterval(() => {
    step = Math.min(step + 1, AI_STEPS.length - 1);
    const el = container.querySelector('[data-step]');
    if (el) el.textContent = AI_STEPS[step];
  }, 2500);
  return () => clearInterval(timer);
}

// Every "Show" button next to a password field (data-toggle-password) shows/hides the password
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-toggle-password]');
  if (!button) return;
  const input = button.parentElement.querySelector('input');
  input.type = input.type === 'password' ? 'text' : 'password';
  button.textContent = input.type === 'password' ? 'Show' : 'Hide';
});
