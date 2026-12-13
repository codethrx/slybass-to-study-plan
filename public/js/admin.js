import {
  api, requireRole, renderTopbar, heroHtml, emptyHtml, skeletonHtml, avatarHtml,
  esc, formatDate, firstName, greeting, colorAt, toast, confirmDialog, setLoading
} from './common.js';

// ---------- Data ----------
let stats = null;
let teachers = [];
let lastCreated = null; // login details of the teacher just added

// ---------- Elements on the page ----------
const statsBox = document.querySelector('#stats');
const list = document.querySelector('#teacher-list');
const search = document.querySelector('#search');
const form = document.querySelector('#teacher-form');
const formError = document.querySelector('#form-error');
const credentials = document.querySelector('#credentials');

// ---------- Start ----------
const user = requireRole('admin');
if (user) {
  renderTopbar(user);
  document.querySelector('#hero').innerHTML = heroHtml({
    eyebrow: `${greeting()}, ${firstName(user.name)}`,
    title: 'Admin dashboard',
    text: 'Add teachers so they can publish curricula for your students.'
  });
  renderStats();
  list.innerHTML = `<div class="card-body">${skeletonHtml(3, 52)}</div>`;
  loadData();
}

async function loadData() {
  try {
    [stats, teachers] = await Promise.all([api('/admin/stats'), api('/admin/teachers')]);
    renderStats();
    renderTeachers();
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ---------- Drawing ----------

function renderStats() {
  const cards = [
    ['Teachers', 'teachers', '👩‍🏫'],
    ['Students', 'students', '🎓'],
    ['Curricula', 'curricula', '📚'],
    ['Enrollments', 'enrollments', '🎒']
  ];
  statsBox.innerHTML = cards
    .map(([label, key, icon], i) => `
      <div class="card stat" style="${colorAt(i)}">
        <div class="icon-bubble">${icon}</div>
        <div>
          <div class="stat-label">${label}</div>
          <div class="stat-value">${stats ? stats[key] : '–'}</div>
        </div>
      </div>`)
    .join('');
}

function renderTeachers() {
  document.querySelector('#teacher-count').textContent = teachers.length;
  search.hidden = teachers.length === 0;

  const q = search.value.toLowerCase();
  const shown = teachers.filter((t) => t.name.toLowerCase().includes(q) || t.email.includes(q));

  if (teachers.length === 0) {
    list.innerHTML = emptyHtml('👩‍🏫', 'No teachers yet', 'Add your first teacher using the form.');
    return;
  }
  if (shown.length === 0) {
    list.innerHTML = emptyHtml('🔍', 'No matches', `Nobody matches "${search.value}".`);
    return;
  }

  list.innerHTML = `
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>Teacher</th><th>Curricula</th><th>Added</th><th></th></tr></thead>
        <tbody>
          ${shown.map((t) => `
            <tr>
              <td>
                <div class="person">
                  ${avatarHtml(t.name)}
                  <div>
                    <div style="font-weight:600">${esc(t.name)}</div>
                    <div class="muted small">${esc(t.email)}</div>
                  </div>
                </div>
              </td>
              <td><span class="badge badge-teacher">${t.curricula_count}</span></td>
              <td class="muted">${formatDate(t.created_at)}</td>
              <td><button class="btn btn-danger btn-sm" data-remove="${t.id}">Remove</button></td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderCredentials() {
  credentials.hidden = !lastCreated;
  if (!lastCreated) return;
  credentials.innerHTML = `
    <strong>✅ ${esc(lastCreated.name)} can now log in</strong>
    <div style="margin:8px 0 12px;line-height:1.9">
      Email: <code>${esc(lastCreated.email)}</code><br />
      Password: <code>${esc(lastCreated.password)}</code>
    </div>
    <div class="row">
      <button class="btn btn-ghost btn-sm" data-action="copy">📋 Copy details</button>
      <button class="btn btn-ghost btn-sm" data-action="dismiss">Dismiss</button>
    </div>`;
}

// ---------- Events ----------

search.addEventListener('input', renderTeachers);

// "Generate" makes an easy-to-type password like "kiwi-4821"
document.querySelector('#generate-password').addEventListener('click', () => {
  const words = ['maple', 'river', 'tiger', 'cloud', 'lemon', 'piano', 'comet', 'olive', 'cedar', 'kiwi'];
  const word = words[Math.floor(Math.random() * words.length)];
  document.querySelector('#password').value = `${word}-${1000 + Math.floor(Math.random() * 9000)}`;
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formError.hidden = true;
  const button = form.querySelector('button[type="submit"]');
  setLoading(button, true);

  const details = {
    name: document.querySelector('#name').value,
    email: document.querySelector('#email').value,
    password: document.querySelector('#password').value
  };

  try {
    const teacher = await api('/admin/teachers', { method: 'POST', body: details });
    lastCreated = { name: teacher.name, email: teacher.email, password: details.password };
    renderCredentials();
    toast(`${teacher.name} was added`);
    form.reset();
    loadData();
  } catch (err) {
    formError.textContent = err.message;
    formError.hidden = false;
  } finally {
    setLoading(button, false);
  }
});

credentials.addEventListener('click', async (e) => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'dismiss') {
    lastCreated = null;
    renderCredentials();
  }
  if (action === 'copy') {
    const text = `StudyPath login\nURL: ${location.origin}\nEmail: ${lastCreated.email}\nPassword: ${lastCreated.password}`;
    try {
      await navigator.clipboard.writeText(text);
      toast('Login details copied');
    } catch {
      toast('Could not copy. Please copy them by hand.', 'error');
    }
  }
});

// One click listener for all "Remove" buttons in the table (event delegation)
list.addEventListener('click', async (e) => {
  const button = e.target.closest('[data-remove]');
  if (!button) return;
  const teacher = teachers.find((t) => t.id === Number(button.dataset.remove));

  const ok = await confirmDialog({
    title: `Remove ${teacher.name}?`,
    message: `Their ${teacher.curricula_count} curricula and every student plan made from them will be deleted.`,
    confirmText: 'Remove teacher'
  });
  if (!ok) return;

  try {
    await api(`/admin/teachers/${teacher.id}`, { method: 'DELETE' });
    toast(`${teacher.name} was removed`);
    loadData();
  } catch (err) {
    toast(err.message, 'error');
  }
});
