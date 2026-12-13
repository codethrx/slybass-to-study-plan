import { useEffect, useState } from 'react';
import { api, formatDate } from '../api.js';
import { Hero, EmptyState, Skeleton, Spinner, PlanView, AIProgress, colorFor, firstName, greeting, useUI } from '../components.jsx';

// The three difficulty options. "standard" = the teacher's original plan.
const LEVELS = {
  easier: { icon: '🌱', label: 'Easier', hint: 'Smaller steps, more basics, worked examples and revision.' },
  standard: { icon: '📘', label: 'Standard', hint: "Your teacher's original plan." },
  harder: { icon: '🔥', label: 'Harder', hint: 'Deeper topics, challenging problems and mini-projects.' }
};

function topicList(topics) {
  return topics.split('\n').map((t) => t.trim()).filter(Boolean);
}

export default function StudentDashboard({ user }) {
  const { toast, confirm } = useUI();
  const [tab, setTab] = useState('mine'); // 'mine' = My programs, 'browse' = Browse programs
  const [courses, setCourses] = useState([]); // all open programs (with an "enrolled" flag)
  const [myPlans, setMyPlans] = useState([]); // my easier/harder versions
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [adjusting, setAdjusting] = useState(null); // level being generated right now
  const [busyId, setBusyId] = useState(null); // program being enrolled in right now

  async function loadData() {
    try {
      const [c, p] = await Promise.all([api('/curricula'), api('/plans')]);
      setCourses(c);
      setMyPlans(p);
      if (!c.some((x) => x.enrolled)) setTab('browse'); // nothing joined yet → show the catalog
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const enrolled = courses.filter((c) => c.enrolled);
  const selected = enrolled.find((c) => c.id === selectedId) || enrolled[0];
  const myPlan = selected && myPlans.find((p) => p.curriculum_id === selected.id);
  const currentLevel = myPlan ? myPlan.level : 'standard';

  // ----- Enroll / leave -----

  async function enroll(course) {
    setBusyId(course.id);
    try {
      const updated = await api('/enrollments', { method: 'POST', body: { curriculumId: course.id } });
      setCourses(courses.map((c) => (c.id === course.id ? updated : c)));
      setSelectedId(course.id);
      setTab('mine');
      toast(`You're enrolled in ${course.title} 🎉`);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function leave(course) {
    const ok = await confirm({
      title: `Leave ${course.title}?`,
      message: 'You can enroll again later. Your easier/harder version of the plan will be removed.',
      confirmText: 'Leave program'
    });
    if (!ok) return;
    try {
      await api(`/enrollments/${course.id}`, { method: 'DELETE' });
      setCourses(courses.map((c) => (c.id === course.id ? { ...c, enrolled: false, plan: null } : c)));
      setMyPlans(myPlans.filter((p) => p.curriculum_id !== course.id));
      setSelectedId(null);
      toast(`You left ${course.title}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ----- Difficulty -----

  async function changeLevel(level) {
    if (adjusting || (level === currentLevel && !myPlan?.outdated)) return;

    // Standard = delete my version and show the teacher's plan again (no AI needed)
    if (level === 'standard') {
      try {
        await api(`/plans/${myPlan.id}`, { method: 'DELETE' });
        setMyPlans(myPlans.filter((p) => p.id !== myPlan.id));
        toast("Back to your teacher's plan");
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    // Easier / Harder = ask the AI to rewrite the teacher's plan
    setAdjusting(level);
    try {
      const newPlan = await api('/plans', { method: 'POST', body: { curriculumId: selected.id, level } });
      setMyPlans([newPlan, ...myPlans.filter((p) => p.curriculum_id !== selected.id)]);
      toast(`Your ${LEVELS[level].label.toLowerCase()} plan is ready ${LEVELS[level].icon}`);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setAdjusting(null);
    }
  }

  const q = search.toLowerCase();
  const catalog = courses.filter((c) =>
    (c.title + ' ' + c.subject + ' ' + c.teacher_name + ' ' + c.topics).toLowerCase().includes(q)
  );

  return (
    <>
      <Hero
        eyebrow={`${greeting()}, ${firstName(user.name)} 👋`}
        title="Your study programs"
        text="Enroll in a program to get your teacher's study plan. Too easy or too hard? Change the difficulty and AI will adjust it for you."
      >
        <div className="hero-pill"><strong>{enrolled.length}</strong><span>Enrolled</span></div>
        <div className="hero-pill"><strong>{courses.length}</strong><span>Available</span></div>
      </Hero>

      <div className="tabs no-print">
        <button className={tab === 'mine' ? 'active' : ''} onClick={() => setTab('mine')}>
          🎒 My programs <span className="count">{enrolled.length}</span>
        </button>
        <button className={tab === 'browse' ? 'active' : ''} onClick={() => setTab('browse')}>
          🔎 Browse programs <span className="count">{courses.length}</span>
        </button>
      </div>

      {loading ? (
        <Skeleton count={2} height={160} />
      ) : tab === 'browse' ? (
        /* ================= Browse programs ================= */
        courses.length === 0 ? (
          <div className="card">
            <EmptyState icon="📭" title="No programs yet" text="Your teachers haven't opened any programs. Check back soon!" />
          </div>
        ) : (
          <>
            <input className="search" style={{ maxWidth: 360, marginBottom: 18 }} placeholder="Search by name, subject, teacher or topic…"
              value={search} onChange={(e) => setSearch(e.target.value)} />
            {catalog.length === 0 && <div className="card"><EmptyState icon="🔍" title="No matches" text={`Nothing matches "${search}".`} /></div>}

            <div className="program-grid">
              {catalog.map((c) => {
                const topics = topicList(c.topics);
                return (
                  <div key={c.id} className="card program" style={colorFor(c.subject)}>
                    <div className="program-top">
                      <span className="icon-bubble">{c.subject[0].toUpperCase()}</span>
                      {c.enrolled && <span className="program-enrolled">✓ Enrolled</span>}
                    </div>
                    <div className="program-body">
                      <span className="badge badge-soft" style={{ alignSelf: 'flex-start' }}>{c.subject}</span>
                      <div className="item-title">{c.title}</div>
                      {c.description && <p className="muted">{c.description}</p>}
                      <div className="chips">
                        {topics.slice(0, 5).map((t, i) => <span key={i} className="chip">{t}</span>)}
                        {topics.length > 5 && <span className="chip">+{topics.length - 5} more</span>}
                      </div>
                      <div className="item-meta">
                        <span>🗓️ {c.plan_weeks} weeks</span>
                        <span className="dot">⏱️ {c.plan_hours} h/week</span>
                        <span className="dot">👥 {c.students_count} enrolled</span>
                      </div>
                      <div className="program-footer">
                        <span className="muted small">by {c.teacher_name}</span>
                        {c.enrolled ? (
                          <button className="btn btn-ghost btn-sm" onClick={() => { setSelectedId(c.id); setTab('mine'); }}>
                            Open plan →
                          </button>
                        ) : (
                          <button className="btn btn-gradient btn-sm" disabled={busyId === c.id} onClick={() => enroll(c)}>
                            {busyId === c.id ? <Spinner /> : '+'} Enroll
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )
      ) : enrolled.length === 0 ? (
        /* ================= My programs (empty) ================= */
        <div className="card">
          <EmptyState icon="🎒" title="You haven't joined any programs" text="Browse the programs your teachers offer and enroll to get a study plan." />
          <div style={{ textAlign: 'center', paddingBottom: 32 }}>
            <button className="btn btn-gradient" onClick={() => setTab('browse')}>🔎 Browse programs</button>
          </div>
        </div>
      ) : (
        /* ================= My programs ================= */
        <div className="layout">
          <div className="sticky no-print">
            <div className="courses">
              {enrolled.map((c) => {
                const mine = myPlans.find((p) => p.curriculum_id === c.id);
                return (
                  <button
                    type="button"
                    key={c.id}
                    className={`course ${selected.id === c.id ? 'selected' : ''}`}
                    style={colorFor(c.subject)}
                    onClick={() => setSelectedId(c.id)}
                    disabled={Boolean(adjusting)}
                  >
                    <span className="icon-bubble">{c.subject[0].toUpperCase()}</span>
                    <span style={{ flex: 1 }}>
                      <div className="course-title">{c.title}</div>
                      <div className="course-meta">{c.subject} · {c.plan_weeks} weeks · by {c.teacher_name}</div>
                    </span>
                    {mine && <span className="badge badge-soft">{LEVELS[mine.level].icon} {LEVELS[mine.level].label}</span>}
                  </button>
                );
              })}
            </div>
            <button className="btn btn-ghost btn-block" style={{ marginTop: 12 }} onClick={() => setTab('browse')}>
              + Join another program
            </button>
          </div>

          <div className="card" style={colorFor(selected.subject)}>
            <div className="plan-head">
              <div>
                <span className="badge badge-soft">{selected.subject}</span>
                <h2 style={{ marginTop: 10 }}>{selected.title}</h2>
                <div className="item-meta">
                  <span>{selected.plan_weeks} weeks</span>
                  <span className="dot">{selected.plan_hours} h/week</span>
                  <span className="dot">{topicList(selected.topics).length} topics</span>
                  <span className="dot">by {selected.teacher_name}</span>
                </div>
              </div>
              <div className="row wrap">
                <span className={`badge ${myPlan ? 'badge-student' : 'badge-teacher'}`} style={{ textTransform: 'none' }}>
                  {myPlan ? `Adjusted for you · ${formatDate(myPlan.created_at)}` : "Teacher's plan"}
                </span>
                <button className="btn btn-ghost btn-sm no-print" onClick={() => window.print()}>🖨️ Print</button>
                <button className="btn btn-danger btn-sm no-print" disabled={Boolean(adjusting)} onClick={() => leave(selected)}>Leave</button>
              </div>
            </div>

            {/* Difficulty switch */}
            <div className="difficulty no-print">
              <div>
                <div className="label">Difficulty</div>
                <div className="hint">{LEVELS[adjusting || currentLevel].hint}</div>
              </div>
              <div className="segmented">
                {Object.entries(LEVELS).map(([level, info]) => (
                  <button
                    type="button"
                    key={level}
                    className={(adjusting || currentLevel) === level ? 'active' : ''}
                    disabled={Boolean(adjusting)}
                    onClick={() => changeLevel(level)}
                  >
                    {info.icon} {info.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="card-body">
              {myPlan?.outdated && !adjusting && (
                <div className="notice" style={{ marginBottom: 18 }}>
                  <span>⚠️ Your teacher updated this plan after you adjusted it.</span>
                  <button className="btn btn-ghost btn-sm" onClick={() => changeLevel(myPlan.level)}>
                    Update my {LEVELS[myPlan.level].label.toLowerCase()} version
                  </button>
                </div>
              )}

              {adjusting ? (
                <AIProgress title={`AI is making your plan ${LEVELS[adjusting].label.toLowerCase()} ${LEVELS[adjusting].icon}`} />
              ) : (
                <PlanView plan={myPlan ? myPlan.plan : selected.plan} hoursPerWeek={selected.plan_hours} />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
