import {
  api, requireRole, renderTopbar, heroHtml, emptyHtml, skeletonHtml, planHtml, spinnerHtml,
  esc, formatDate, topicList, firstName, greeting, colorFor, toast, confirmDialog, showAiProgress
} from './common.js';

// The three difficulty options. "standard" = the teacher's original plan.
const LEVELS = {
  easier: { icon: '🌱', label: 'Easier', hint: 'Smaller steps, more basics, worked examples and revision.' },
  standard: { icon: '📘', label: 'Standard', hint: "Your teacher's original plan." },
  harder: { icon: '🔥', label: 'Harder', hint: 'Deeper topics, challenging problems and mini-projects.' }
};

// ---------- Data (the "state" of the page) ----------
let tab = 'mine';        // 'mine' = My programs, 'browse' = Browse programs
let courses = [];        // all open programs (each has an "enrolled" true/false)
let myPlans = [];        // my easier/harder versions of plans
let search = '';
let selectedId = null;   // program open in "My programs"
let adjusting = null;    // difficulty the AI is working on right now
let busyId = null;       // program being enrolled in right now
let stopProgress = null; // stops the "AI is working" animation

// ---------- Elements on the page ----------
const content = document.querySelector('#content');

// ---------- Small helpers ----------
const enrolledCourses = () => courses.filter((c) => c.enrolled);
const myPlanFor = (courseId) => myPlans.find((p) => p.curriculum_id === courseId);
function selectedCourse() {
  const enrolled = enrolledCourses();
  return enrolled.find((c) => c.id === selectedId) || enrolled[0];
}

// ---------- Start ----------
const user = requireRole('student');
if (user) {
  renderTopbar(user);
  renderHero();
  content.innerHTML = skeletonHtml(2, 160);
  loadData();
}

async function loadData() {
  try {
    [courses, myPlans] = await Promise.all([api('/curricula'), api('/plans')]);
    if (enrolledCourses().length === 0) tab = 'browse'; // nothing joined yet → show the catalog
    render();
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ======================= Drawing =======================

function render() {
  renderHero();
  renderTabs();
  if (tab === 'browse') renderBrowse();
  else renderMine();
}

function renderHero() {
  document.querySelector('#hero').innerHTML = heroHtml({
    eyebrow: `${greeting()}, ${firstName(user.name)} 👋`,
    title: 'Your study programs',
    text: "Enroll in a program to get your teacher's study plan. Too easy or too hard? Change the difficulty and AI will adjust it for you.",
    pills: [[enrolledCourses().length, 'Enrolled'], [courses.length, 'Available']]
  });
}

function renderTabs() {
  document.querySelector('#mine-count').textContent = enrolledCourses().length;
  document.querySelector('#browse-count').textContent = courses.length;
  document.querySelectorAll('[data-tab]').forEach((button) => {
    button.classList.toggle('active', button.dataset.tab === tab);
  });
}

// ---------- Browse programs ----------

function renderBrowse() {
  if (courses.length === 0) {
    content.innerHTML = `<div class="card">${emptyHtml('📭', 'No programs yet', "Your teachers haven't opened any programs. Check back soon!")}</div>`;
    return;
  }
  content.innerHTML = `
    <input class="search" id="catalog-search" style="max-width:360px;margin-bottom:18px"
      placeholder="Search by name, subject, teacher or topic…" value="${esc(search)}" />
    <div id="catalog"></div>`;

  // Typing only re-draws the cards, so the search box keeps its focus
  content.querySelector('#catalog-search').addEventListener('input', (e) => {
    search = e.target.value;
    renderCatalog();
  });
  renderCatalog();
}

function renderCatalog() {
  const q = search.toLowerCase();
  const shown = courses.filter((c) =>
    (c.title + ' ' + c.subject + ' ' + c.teacher_name + ' ' + c.topics).toLowerCase().includes(q)
  );
  const catalog = content.querySelector('#catalog');

  if (shown.length === 0) {
    catalog.innerHTML = `<div class="card">${emptyHtml('🔍', 'No matches', `Nothing matches "${search}".`)}</div>`;
    return;
  }
  catalog.innerHTML = `<div class="program-grid">${shown.map(programCardHtml).join('')}</div>`;
}

function programCardHtml(c) {
  const topics = topicList(c.topics);
  const button = c.enrolled
    ? `<button class="btn btn-ghost btn-sm" data-action="open" data-id="${c.id}">Open plan →</button>`
    : `<button class="btn btn-gradient btn-sm" data-action="enroll" data-id="${c.id}" ${busyId === c.id ? 'disabled' : ''}>
         ${busyId === c.id ? spinnerHtml : '+'} Enroll</button>`;

  return `
    <div class="card program" style="${colorFor(c.subject)}">
      <div class="program-top">
        <span class="icon-bubble">${esc(c.subject[0].toUpperCase())}</span>
        ${c.enrolled ? '<span class="program-enrolled">✓ Enrolled</span>' : ''}
      </div>
      <div class="program-body">
        <span class="badge badge-soft" style="align-self:flex-start">${esc(c.subject)}</span>
        <div class="item-title">${esc(c.title)}</div>
        ${c.description ? `<p class="muted">${esc(c.description)}</p>` : ''}
        <div class="chips">
          ${topics.slice(0, 5).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}
          ${topics.length > 5 ? `<span class="chip">+${topics.length - 5} more</span>` : ''}
        </div>
        <div class="item-meta">
          <span>🗓️ ${c.plan_weeks} weeks</span>
          <span class="dot">⏱️ ${c.plan_hours} h/week</span>
          <span class="dot">👥 ${c.students_count} enrolled</span>
        </div>
        <div class="program-footer">
          <span class="muted small">by ${esc(c.teacher_name)}</span>
          ${button}
        </div>
      </div>
    </div>`;
}

// ---------- My programs ----------

function renderMine() {
  const enrolled = enrolledCourses();
  if (enrolled.length === 0) {
    content.innerHTML = `
      <div class="card">
        ${emptyHtml('🎒', "You haven't joined any programs", 'Browse the programs your teachers offer and enroll to get a study plan.')}
        <div style="text-align:center;padding-bottom:32px">
          <button class="btn btn-gradient" data-action="browse">🔎 Browse programs</button>
        </div>
      </div>`;
    return;
  }

  const course = selectedCourse();
  const myPlan = myPlanFor(course.id);
  const currentLevel = adjusting || (myPlan ? myPlan.level : 'standard');
  const disabled = adjusting ? 'disabled' : '';

  // Left: list of my programs
  const courseButtons = enrolled.map((c) => {
    const mine = myPlanFor(c.id);
    return `
      <button type="button" class="course ${c.id === course.id ? 'selected' : ''}" style="${colorFor(c.subject)}"
        data-action="select" data-id="${c.id}" ${disabled}>
        <span class="icon-bubble">${esc(c.subject[0].toUpperCase())}</span>
        <span style="flex:1">
          <div class="course-title">${esc(c.title)}</div>
          <div class="course-meta">${esc(c.subject)} · ${c.plan_weeks} weeks · by ${esc(c.teacher_name)}</div>
        </span>
        ${mine ? `<span class="badge badge-soft">${LEVELS[mine.level].icon} ${LEVELS[mine.level].label}</span>` : ''}
      </button>`;
  });

  // Difficulty buttons
  const levelButtons = Object.entries(LEVELS).map(([level, info]) => `
    <button type="button" class="${currentLevel === level ? 'active' : ''}" data-action="level" data-level="${level}" ${disabled}>
      ${info.icon} ${info.label}
    </button>`);

  // Warning when the teacher changed the plan after the student adjusted it
  const outdatedNotice = myPlan?.outdated && !adjusting
    ? `<div class="notice" style="margin-bottom:18px">
         <span>⚠️ Your teacher updated this plan after you adjusted it.</span>
         <button class="btn btn-ghost btn-sm" data-action="level" data-level="${myPlan.level}">
           Update my ${LEVELS[myPlan.level].label.toLowerCase()} version
         </button>
       </div>`
    : '';

  content.innerHTML = `
    <div class="layout">
      <div class="sticky no-print">
        <div class="courses">${courseButtons.join('')}</div>
        <button class="btn btn-ghost btn-block" style="margin-top:12px" data-action="browse">+ Join another program</button>
      </div>

      <div class="card" style="${colorFor(course.subject)}">
        <div class="plan-head">
          <div>
            <span class="badge badge-soft">${esc(course.subject)}</span>
            <h2 style="margin-top:10px">${esc(course.title)}</h2>
            <div class="item-meta">
              <span>${course.plan_weeks} weeks</span>
              <span class="dot">${course.plan_hours} h/week</span>
              <span class="dot">${topicList(course.topics).length} topics</span>
              <span class="dot">by ${esc(course.teacher_name)}</span>
            </div>
          </div>
          <div class="row wrap">
            <span class="badge ${myPlan ? 'badge-student' : 'badge-teacher'}" style="text-transform:none">
              ${myPlan ? `Adjusted for you · ${formatDate(myPlan.created_at)}` : "Teacher's plan"}
            </span>
            <button class="btn btn-ghost btn-sm no-print" data-action="print">🖨️ Print</button>
            <button class="btn btn-danger btn-sm no-print" data-action="leave" ${disabled}>Leave</button>
          </div>
        </div>

        <div class="difficulty no-print">
          <div>
            <div class="label">Difficulty</div>
            <div class="hint">${LEVELS[currentLevel].hint}</div>
          </div>
          <div class="segmented">${levelButtons.join('')}</div>
        </div>

        <div class="card-body">
          ${outdatedNotice}
          <div id="plan-body">${adjusting ? '' : planHtml(myPlan ? myPlan.plan : course.plan, course.plan_hours)}</div>
        </div>
      </div>
    </div>`;

  if (adjusting) {
    const info = LEVELS[adjusting];
    stopProgress = showAiProgress(content.querySelector('#plan-body'), `AI is making your plan ${info.label.toLowerCase()} ${info.icon}`);
  }
}

// ======================= Actions =======================

async function enroll(course) {
  busyId = course.id;
  renderCatalog();
  try {
    const updated = await api('/enrollments', { method: 'POST', body: { curriculumId: course.id } });
    courses = courses.map((c) => (c.id === course.id ? updated : c));
    selectedId = course.id;
    tab = 'mine';
    toast(`You're enrolled in ${course.title} 🎉`);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    busyId = null;
    render();
  }
}

async function leave(course) {
  const ok = await confirmDialog({
    title: `Leave ${course.title}?`,
    message: 'You can enroll again later. Your easier/harder version of the plan will be removed.',
    confirmText: 'Leave program'
  });
  if (!ok) return;
  try {
    await api(`/enrollments/${course.id}`, { method: 'DELETE' });
    courses = courses.map((c) => (c.id === course.id ? { ...c, enrolled: false, plan: null } : c));
    myPlans = myPlans.filter((p) => p.curriculum_id !== course.id);
    selectedId = null;
    toast(`You left ${course.title}`);
    render();
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function changeLevel(level) {
  const course = selectedCourse();
  const myPlan = myPlanFor(course.id);
  const currentLevel = myPlan ? myPlan.level : 'standard';
  if (adjusting || (level === currentLevel && !myPlan?.outdated)) return;

  // Standard = delete my version and show the teacher's plan again (no AI needed)
  if (level === 'standard') {
    try {
      await api(`/plans/${myPlan.id}`, { method: 'DELETE' });
      myPlans = myPlans.filter((p) => p.id !== myPlan.id);
      toast("Back to your teacher's plan");
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
    return;
  }

  // Easier / Harder = ask the AI to rewrite the teacher's plan
  adjusting = level;
  render();
  try {
    const newPlan = await api('/plans', { method: 'POST', body: { curriculumId: course.id, level } });
    myPlans = [newPlan, ...myPlans.filter((p) => p.curriculum_id !== course.id)];
    toast(`Your ${LEVELS[level].label.toLowerCase()} plan is ready ${LEVELS[level].icon}`);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    adjusting = null;
    if (stopProgress) stopProgress();
    render();
  }
}

// ======================= Events =======================

// Tabs at the top
document.querySelectorAll('[data-tab]').forEach((button) => {
  button.addEventListener('click', () => {
    tab = button.dataset.tab;
    render();
  });
});

// One click listener for every button inside #content (event delegation).
// Each button says what it does with data-action="..." (and data-id / data-level).
content.addEventListener('click', (e) => {
  const button = e.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const course = courses.find((c) => c.id === Number(button.dataset.id));

  switch (button.dataset.action) {
    case 'enroll':
      enroll(course);
      break;
    case 'open':
    case 'select':
      selectedId = course.id;
      tab = 'mine';
      render();
      break;
    case 'browse':
      tab = 'browse';
      render();
      break;
    case 'leave':
      leave(selectedCourse());
      break;
    case 'level':
      changeLevel(button.dataset.level);
      break;
    case 'print':
      window.print();
      break;
  }
});
