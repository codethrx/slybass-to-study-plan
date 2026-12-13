import {
  api, requireRole, renderTopbar, heroHtml, emptyHtml, skeletonHtml, avatarHtml, planHtml,
  esc, formatDate, topicList, firstName, greeting, colorFor, toast, confirmDialog, setLoading, showAiProgress
} from './common.js';

const LEVEL_BADGES = { easier: '🌱 Easier', standard: '📘 Standard', harder: '🔥 Harder' };

// ---------- Data (the "state" of the page) ----------
let curricula = [];
let editingId = null;      // curriculum being edited in the form (null = creating a new one)
let generateForId = null;  // card showing the "generate with AI" panel
let planForm = { weeks: 4, hoursPerWeek: 6, notes: '' };
let generating = false;
let stopProgress = null;   // stops the "AI is working" animation
let viewingId = null;      // card showing its plan
let studentsForId = null;  // card showing its enrolled students
let students = null;       // null = still loading

// ---------- Elements on the page ----------
const list = document.querySelector('#list');
const search = document.querySelector('#search');
const form = document.querySelector('#curriculum-form');
const formError = document.querySelector('#form-error');
const fields = {
  title: document.querySelector('#title'),
  subject: document.querySelector('#subject'),
  description: document.querySelector('#description'),
  topics: document.querySelector('#topics')
};

// ---------- Start ----------
const user = requireRole('teacher');
if (user) {
  renderTopbar(user);
  renderHero();
  list.innerHTML = skeletonHtml(3, 150);
  loadCurricula();
}

async function loadCurricula() {
  try {
    curricula = await api('/curricula?mine=1');
    renderHero();
    renderList();
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ======================= Drawing =======================

function renderHero() {
  const plansReady = curricula.filter((c) => c.plan).length;
  const enrollments = curricula.reduce((n, c) => n + c.students_count, 0);
  document.querySelector('#hero').innerHTML = heroHtml({
    eyebrow: `${greeting()}, ${firstName(user.name)}`,
    title: 'Your curricula',
    text: 'Add a curriculum, then let AI turn it into a week-by-week study plan for your students.',
    pills: [[curricula.length, 'Curricula'], [plansReady, 'Plans ready'], [enrollments, 'Enrollments']]
  });
}

// Live preview of the topics as colored chips, under the textarea
function renderTopicPreview() {
  const topics = topicList(fields.topics.value);
  document.querySelector('#topic-count').textContent = `${topics.length} topics`;
  const preview = document.querySelector('#topic-preview');
  preview.style.cssText = colorFor(fields.subject.value) + ';margin-top:4px';
  preview.innerHTML = topics.map((t) => `<span class="chip">${esc(t)}</span>`).join('');
}

function renderList() {
  document.querySelector('#count').textContent = curricula.length;
  search.hidden = curricula.length === 0;

  const q = search.value.toLowerCase();
  const shown = curricula.filter((c) => (c.title + ' ' + c.subject).toLowerCase().includes(q));

  if (curricula.length === 0) {
    list.innerHTML = `<div class="card">${emptyHtml('📘', 'No curricula yet', 'Fill in the form to add your first course.')}</div>`;
    return;
  }
  if (shown.length === 0) {
    list.innerHTML = `<div class="card">${emptyHtml('🔍', 'No matches', `Nothing matches "${search.value}".`)}</div>`;
    return;
  }

  list.innerHTML = `<div class="stack">${shown.map(cardHtml).join('')}</div>`;

  // The AI progress box was just re-drawn, so start its animation again
  if (stopProgress) stopProgress();
  const progressBox = list.querySelector('#ai-progress');
  if (progressBox) stopProgress = showAiProgress(progressBox, 'AI is writing the study plan');
}

// One curriculum card
function cardHtml(c) {
  const topics = topicList(c.topics);
  return `
    <div class="card color-card" style="${colorFor(c.subject)}">
      <div class="inner">
        <div class="row between" style="align-items:flex-start">
          <div class="row" style="gap:12px;align-items:flex-start">
            <div class="icon-bubble" style="font-weight:800">${esc(c.subject[0].toUpperCase())}</div>
            <div>
              <div class="item-title">${esc(c.title)}</div>
              <div class="item-meta">
                <span>${esc(c.subject)}</span>
                <span class="dot">${topics.length} topics</span>
                <span class="dot">${formatDate(c.created_at)}</span>
              </div>
            </div>
          </div>
          <div class="row">
            <button class="btn btn-ghost btn-sm" data-action="edit" data-id="${c.id}">Edit</button>
            <button class="btn btn-danger btn-sm" data-action="delete" data-id="${c.id}">Delete</button>
          </div>
        </div>

        ${c.description ? `<p style="margin-top:12px;color:var(--text-2)">${esc(c.description)}</p>` : ''}
        <div class="chips" style="margin-top:12px">
          ${topics.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}
        </div>

        ${planStripHtml(c)}
        ${generateForId === c.id ? generatePanelHtml(c) : ''}
        ${studentsForId === c.id ? studentsPanelHtml(c) : ''}
        ${viewingId === c.id && c.plan ? `<div class="panel panel-white">${planHtml(c.plan, c.plan_hours)}</div>` : ''}
      </div>
    </div>`;
}

// Green "plan ready" bar or yellow "no plan yet" bar, with buttons
function planStripHtml(c) {
  const text = c.plan
    ? `✅ <strong>Open for enrollment</strong> · ${c.plan_weeks} weeks · ${c.plan_hours} h/week · plan updated ${formatDate(c.plan_updated_at)}`
    : `⚠️ <strong>No study plan yet.</strong> Students can't enroll until you generate one.`;

  const buttons = [];
  if (c.plan || c.students_count > 0) {
    buttons.push(`<button class="btn btn-ghost btn-sm" data-action="students" data-id="${c.id}">👥 Students (${c.students_count})</button>`);
  }
  if (c.plan) {
    buttons.push(`<button class="btn btn-ghost btn-sm" data-action="view" data-id="${c.id}">${viewingId === c.id ? 'Hide plan' : 'View plan'}</button>`);
  }
  if (generateForId !== c.id) {
    buttons.push(`<button class="btn btn-sm ${c.plan ? 'btn-ghost' : 'btn-gradient'}" data-action="open-generate" data-id="${c.id}" ${generating ? 'disabled' : ''}>
      ${c.plan ? '↻ Regenerate' : '✨ Generate with AI'}</button>`);
  }

  return `
    <div class="plan-strip ${c.plan ? 'ready' : 'missing'}">
      <span>${text}</span>
      <div class="row wrap">${buttons.join('')}</div>
    </div>`;
}

// Panel with sliders to generate the plan with AI
function generatePanelHtml(c) {
  if (generating) {
    return `
      <div class="panel">
        <div class="section-title" style="margin-bottom:14px">✨ Generate study plan with AI</div>
        <div id="ai-progress"></div>
      </div>`;
  }
  return `
    <div class="panel">
      <div class="section-title" style="margin-bottom:14px">✨ Generate study plan with AI</div>
      <div class="form">
        <div class="field-row">
          <div class="field">
            <div class="label-row"><label>Number of weeks</label><span class="label-value" data-value-for="weeks">${planForm.weeks} weeks</span></div>
            <input type="range" min="1" max="52" value="${planForm.weeks}" data-plan-field="weeks" />
          </div>
          <div class="field">
            <div class="label-row"><label>Hours per week</label><span class="label-value" data-value-for="hoursPerWeek">${planForm.hoursPerWeek} h</span></div>
            <input type="range" min="1" max="40" value="${planForm.hoursPerWeek}" data-plan-field="hoursPerWeek" />
          </div>
        </div>
        <div class="field">
          <label>Instructions for the AI <span class="muted">(optional)</span></label>
          <textarea rows="2" maxlength="500" data-plan-field="notes"
            placeholder="e.g. Midterm in week 3, include weekly quizzes, focus on practice">${esc(planForm.notes)}</textarea>
        </div>
        ${c.plan && c.adjusted_count > 0
          ? `<div class="notice">${c.adjusted_count} student(s) made an easier/harder version. They'll be asked to update it.</div>`
          : ''}
        <div class="row">
          <button class="btn btn-gradient" data-action="generate" data-id="${c.id}">✨ ${c.plan ? 'Regenerate plan' : 'Generate plan'}</button>
          <button class="btn btn-ghost" data-action="close-generate">Cancel</button>
        </div>
      </div>
    </div>`;
}

// Table of enrolled students
function studentsPanelHtml(c) {
  let body;
  if (students === null) {
    body = skeletonHtml(2, 44);
  } else if (students.length === 0) {
    body = '<p class="muted">No students have enrolled yet.</p>';
  } else {
    body = `
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Student</th><th>Difficulty</th><th>Enrolled</th></tr></thead>
          <tbody>
            ${students.map((s) => `
              <tr>
                <td>
                  <div class="person">
                    ${avatarHtml(s.name)}
                    <div>
                      <div style="font-weight:600">${esc(s.name)}</div>
                      <div class="muted small">${esc(s.email)}</div>
                    </div>
                  </div>
                </td>
                <td><span class="badge badge-soft" style="text-transform:none">${LEVEL_BADGES[s.level]}</span></td>
                <td class="muted">${formatDate(s.enrolled_at)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }
  return `
    <div class="panel panel-white">
      <div class="section-title" style="margin-bottom:12px">👥 Enrolled students <span class="count">${c.students_count}</span></div>
      ${body}
    </div>`;
}

// ======================= Curriculum form =======================

// Switch the form between "new curriculum" and "edit curriculum"
function setEditing(curriculum) {
  editingId = curriculum ? curriculum.id : null;
  document.querySelector('#form-title').textContent = curriculum ? 'Edit curriculum' : 'New curriculum';
  document.querySelector('#form-sub').textContent = curriculum ? 'Update the details below.' : 'Step 1: describe the course.';
  document.querySelector('#editing-badge').hidden = !curriculum;
  document.querySelector('#cancel-btn').hidden = !curriculum;
  document.querySelector('#save-btn').textContent = curriculum ? 'Save changes' : 'Save curriculum';

  fields.title.value = curriculum ? curriculum.title : '';
  fields.subject.value = curriculum ? curriculum.subject : '';
  fields.description.value = curriculum ? curriculum.description || '' : '';
  fields.topics.value = curriculum ? curriculum.topics : '';
  formError.hidden = true;
  renderTopicPreview();
}

fields.topics.addEventListener('input', renderTopicPreview);
fields.subject.addEventListener('input', renderTopicPreview);
document.querySelector('#cancel-btn').addEventListener('click', () => setEditing(null));

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formError.hidden = true;
  const button = document.querySelector('#save-btn');
  setLoading(button, true);

  const body = {
    title: fields.title.value,
    subject: fields.subject.value,
    description: fields.description.value,
    topics: fields.topics.value
  };

  try {
    if (editingId) {
      const old = curricula.find((c) => c.id === editingId);
      await api(`/curricula/${editingId}`, { method: 'PUT', body });
      const topicsChanged = old.plan && old.topics.trim() !== body.topics.trim();
      toast(topicsChanged ? 'Saved. Topics changed, so regenerate the study plan.' : 'Changes saved');
    } else {
      const created = await api('/curricula', { method: 'POST', body });
      toast('Curriculum saved. Now generate its study plan ✨');
      openGenerate(created); // next step for the teacher
    }
    setLoading(button, false);
    setEditing(null);
    loadCurricula();
  } catch (err) {
    formError.textContent = err.message;
    formError.hidden = false;
    setLoading(button, false);
  }
});

// ======================= Buttons inside the list =======================

function openGenerate(c) {
  generateForId = c.id;
  viewingId = null;
  studentsForId = null;
  planForm = { weeks: c.plan_weeks || 4, hoursPerWeek: c.plan_hours || 6, notes: '' };
}

async function generatePlan(c) {
  generating = true;
  renderList();
  try {
    const updated = await api(`/curricula/${c.id}/plan`, { method: 'POST', body: planForm });
    curricula = curricula.map((x) => (x.id === updated.id ? updated : x));
    generateForId = null;
    viewingId = c.id; // show the new plan right away
    toast(`Study plan for "${c.title}" is ready. Students can enroll now 🎉`);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    generating = false;
    if (stopProgress) stopProgress();
    renderHero();
    renderList();
  }
}

async function toggleStudents(c) {
  if (studentsForId === c.id) {
    studentsForId = null;
    return renderList();
  }
  studentsForId = c.id;
  viewingId = null;
  students = null;
  renderList();
  try {
    students = await api(`/curricula/${c.id}/students`);
  } catch (err) {
    toast(err.message, 'error');
    studentsForId = null;
  }
  renderList();
}

async function deleteCurriculum(c) {
  const ok = await confirmDialog({
    title: `Delete "${c.title}"?`,
    message: c.students_count > 0
      ? `${c.students_count} enrolled student(s) will lose access to this program and its study plan.`
      : 'Its study plan will also be deleted.',
    confirmText: 'Delete curriculum'
  });
  if (!ok) return;
  try {
    await api(`/curricula/${c.id}`, { method: 'DELETE' });
    if (editingId === c.id) setEditing(null);
    toast('Curriculum deleted');
    loadCurricula();
  } catch (err) {
    toast(err.message, 'error');
  }
}

// One click listener for every button in the list (event delegation).
// Each button says what it does with data-action="..." and which curriculum with data-id="...".
list.addEventListener('click', (e) => {
  const button = e.target.closest('[data-action]');
  if (!button) return;
  const c = curricula.find((x) => x.id === Number(button.dataset.id));

  switch (button.dataset.action) {
    case 'edit':
      setEditing(c);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    case 'delete':
      deleteCurriculum(c);
      break;
    case 'students':
      toggleStudents(c);
      break;
    case 'view':
      viewingId = viewingId === c.id ? null : c.id;
      studentsForId = null;
      renderList();
      break;
    case 'open-generate':
      openGenerate(c);
      renderList();
      break;
    case 'close-generate':
      generateForId = null;
      renderList();
      break;
    case 'generate':
      generatePlan(c);
      break;
  }
});

// Sliders and notes in the generate panel: save the value without re-drawing
// (re-drawing while dragging a slider would interrupt the drag)
list.addEventListener('input', (e) => {
  const field = e.target.dataset.planField;
  if (!field) return;
  planForm[field] = field === 'notes' ? e.target.value : Number(e.target.value);
  const label = list.querySelector(`[data-value-for="${field}"]`);
  if (label) label.textContent = field === 'weeks' ? `${planForm.weeks} weeks` : `${planForm.hoursPerWeek} h`;
});

search.addEventListener('input', renderList);
