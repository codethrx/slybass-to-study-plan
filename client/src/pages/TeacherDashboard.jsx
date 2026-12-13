import { useEffect, useState } from 'react';
import { api, formatDate } from '../api.js';
import {
  Hero, EmptyState, Skeleton, Spinner, PlanView, AIProgress, RangeField, Avatar,
  colorFor, firstName, greeting, useUI
} from '../components.jsx';

const LEVEL_BADGES = { easier: '🌱 Easier', standard: '📘 Standard', harder: '🔥 Harder' };

const EMPTY_FORM = { title: '', subject: '', description: '', topics: '' };

// "Loops\nFunctions\n" -> ["Loops", "Functions"]
function topicList(topics) {
  return topics.split('\n').map((t) => t.trim()).filter(Boolean);
}

export default function TeacherDashboard({ user }) {
  const { toast, confirm } = useUI();
  const [curricula, setCurricula] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Curriculum form (left side)
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null); // null = creating a new one
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // AI plan generation
  const [generateForId, setGenerateForId] = useState(null); // which card shows the "generate" panel
  const [planForm, setPlanForm] = useState({ weeks: 4, hoursPerWeek: 6, notes: '' });
  const [generating, setGenerating] = useState(false);
  const [viewingId, setViewingId] = useState(null); // which card shows its plan

  // Enrolled students
  const [studentsForId, setStudentsForId] = useState(null); // which card shows its students
  const [students, setStudents] = useState(null); // null = still loading

  async function loadCurricula() {
    try {
      setCurricula(await api('/curricula?mine=1'));
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCurricula();
  }, []);

  // ----- Curriculum form -----

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (editingId) {
        const old = curricula.find((c) => c.id === editingId);
        await api(`/curricula/${editingId}`, { method: 'PUT', body: form });
        const topicsChanged = old.plan && old.topics.trim() !== form.topics.trim();
        toast(topicsChanged ? 'Saved. Topics changed, so regenerate the study plan.' : 'Changes saved');
      } else {
        const created = await api('/curricula', { method: 'POST', body: form });
        toast('Curriculum saved. Now generate its study plan ✨');
        openGenerate(created); // next step for the teacher
      }
      cancelEdit();
      loadCurricula();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function startEdit(c) {
    setEditingId(c.id);
    setError('');
    setForm({ title: c.title, subject: c.subject, description: c.description || '', topics: c.topics });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  async function handleDelete(c) {
    const ok = await confirm({
      title: `Delete "${c.title}"?`,
      message: c.students_count > 0
        ? `${c.students_count} enrolled student(s) will lose access to this program and its study plan.`
        : 'Its study plan will also be deleted.',
      confirmText: 'Delete curriculum'
    });
    if (!ok) return;
    try {
      await api(`/curricula/${c.id}`, { method: 'DELETE' });
      if (editingId === c.id) cancelEdit();
      toast('Curriculum deleted');
      loadCurricula();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ----- Enrolled students -----

  async function toggleStudents(c) {
    if (studentsForId === c.id) return setStudentsForId(null);
    setStudentsForId(c.id);
    setViewingId(null);
    setStudents(null);
    try {
      setStudents(await api(`/curricula/${c.id}/students`));
    } catch (err) {
      toast(err.message, 'error');
      setStudentsForId(null);
    }
  }

  // ----- AI study plan -----

  function openGenerate(c) {
    setGenerateForId(c.id);
    setViewingId(null);
    setStudentsForId(null);
    setPlanForm({ weeks: c.plan_weeks || 4, hoursPerWeek: c.plan_hours || 6, notes: '' });
  }

  async function handleGenerate(c) {
    setGenerating(true);
    try {
      const updated = await api(`/curricula/${c.id}/plan`, { method: 'POST', body: planForm });
      setCurricula(curricula.map((x) => (x.id === updated.id ? updated : x)));
      setGenerateForId(null);
      setViewingId(c.id); // show the new plan right away
      toast(`Study plan for "${c.title}" is ready. Students can see it now 🎉`);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setGenerating(false);
    }
  }

  const formTopics = topicList(form.topics);
  const readyCount = curricula.filter((c) => c.plan).length;
  const enrolledCount = curricula.reduce((n, c) => n + c.students_count, 0);

  const q = search.toLowerCase();
  const shown = curricula.filter((c) => (c.title + ' ' + c.subject).toLowerCase().includes(q));

  return (
    <>
      <Hero
        eyebrow={`${greeting()}, ${firstName(user.name)}`}
        title="Your curricula"
        text="Add a curriculum, then let AI turn it into a week-by-week study plan for your students."
      >
        <div className="hero-pill"><strong>{curricula.length}</strong><span>Curricula</span></div>
        <div className="hero-pill"><strong>{readyCount}</strong><span>Plans ready</span></div>
        <div className="hero-pill"><strong>{enrolledCount}</strong><span>Enrollments</span></div>
      </Hero>

      <div className="layout">
        {/* ---------- Left: curriculum form ---------- */}
        <div className="card sticky">
          <div className="card-header">
            <div>
              <h3>{editingId ? 'Edit curriculum' : 'New curriculum'}</h3>
              <div className="sub">{editingId ? 'Update the details below.' : 'Step 1: describe the course.'}</div>
            </div>
            {editingId && <span className="badge badge-teacher">Editing</span>}
          </div>
          <div className="card-body">
            <form className="form" onSubmit={handleSubmit}>
              <div className="field">
                <label htmlFor="title">Title</label>
                <input id="title" name="title" placeholder="Intro to Python" value={form.title} onChange={handleChange} required />
              </div>
              <div className="field">
                <label htmlFor="subject">Subject</label>
                <input id="subject" name="subject" placeholder="Computer Science" value={form.subject} onChange={handleChange} required />
              </div>
              <div className="field">
                <label htmlFor="description">Description <span className="muted">(optional)</span></label>
                <textarea id="description" name="description" rows={2} placeholder="What will students learn?" value={form.description} onChange={handleChange} />
              </div>
              <div className="field">
                <div className="label-row">
                  <label htmlFor="topics">Topics</label>
                  <span className="hint">{formTopics.length} topics</span>
                </div>
                <textarea
                  id="topics"
                  name="topics"
                  rows={6}
                  placeholder={'Variables and data types\nLoops\nFunctions'}
                  value={form.topics}
                  onChange={handleChange}
                  required
                />
                <span className="hint">One topic per line, in teaching order.</span>
                {formTopics.length > 0 && (
                  <div className="chips" style={{ ...colorFor(form.subject), marginTop: 4 }}>
                    {formTopics.map((t, i) => <span key={i} className="chip">{t}</span>)}
                  </div>
                )}
              </div>
              {error && <div className="alert alert-error">{error}</div>}
              <div className="row">
                <button className="btn btn-primary" type="submit" disabled={saving}>
                  {saving && <Spinner />} {editingId ? 'Save changes' : 'Save curriculum'}
                </button>
                {editingId && <button type="button" className="btn btn-ghost" onClick={cancelEdit}>Cancel</button>}
              </div>
            </form>
          </div>
        </div>

        {/* ---------- Right: list of curricula ---------- */}
        <div>
          <div className="section-head">
            <div className="section-title">
              My curricula <span className="count">{curricula.length}</span>
            </div>
            {curricula.length > 0 && (
              <input className="search" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
            )}
          </div>

          {loading ? (
            <Skeleton count={3} height={150} />
          ) : curricula.length === 0 ? (
            <div className="card">
              <EmptyState icon="📘" title="No curricula yet" text="Fill in the form to add your first course." />
            </div>
          ) : shown.length === 0 ? (
            <div className="card"><EmptyState icon="🔍" title="No matches" text={`Nothing matches "${search}".`} /></div>
          ) : (
            <div className="stack">
              {shown.map((c) => {
                const topics = topicList(c.topics);
                return (
                  <div key={c.id} className="card color-card" style={colorFor(c.subject)}>
                    <div className="inner">
                      <div className="row between" style={{ alignItems: 'flex-start' }}>
                        <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                          <div className="icon-bubble" style={{ fontWeight: 800 }}>{c.subject[0].toUpperCase()}</div>
                          <div>
                            <div className="item-title">{c.title}</div>
                            <div className="item-meta">
                              <span>{c.subject}</span>
                              <span className="dot">{topics.length} topics</span>
                              <span className="dot">{formatDate(c.created_at)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="row">
                          <button className="btn btn-ghost btn-sm" onClick={() => startEdit(c)}>Edit</button>
                          <button className="btn btn-danger btn-sm" onClick={() => handleDelete(c)}>Delete</button>
                        </div>
                      </div>

                      {c.description && <p style={{ marginTop: 12, color: 'var(--text-2)' }}>{c.description}</p>}
                      <div className="chips" style={{ marginTop: 12 }}>
                        {topics.map((t, i) => <span key={i} className="chip">{t}</span>)}
                      </div>

                      {/* ----- Study plan status ----- */}
                      <div className={`plan-strip ${c.plan ? 'ready' : 'missing'}`}>
                        {c.plan ? (
                          <span>
                            ✅ <strong>Open for enrollment</strong> · {c.plan_weeks} weeks · {c.plan_hours} h/week · plan updated{' '}
                            {formatDate(c.plan_updated_at)}
                          </span>
                        ) : (
                          <span>⚠️ <strong>No study plan yet.</strong> Students can't enroll until you generate one.</span>
                        )}
                        <div className="row wrap">
                          {(c.plan || c.students_count > 0) && (
                            <button className="btn btn-ghost btn-sm" onClick={() => toggleStudents(c)}>
                              👥 Students ({c.students_count})
                            </button>
                          )}
                          {c.plan && (
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => { setViewingId(viewingId === c.id ? null : c.id); setStudentsForId(null); }}
                            >
                              {viewingId === c.id ? 'Hide plan' : 'View plan'}
                            </button>
                          )}
                          {generateForId !== c.id && (
                            <button
                              className={`btn btn-sm ${c.plan ? 'btn-ghost' : 'btn-gradient'}`}
                              disabled={generating}
                              onClick={() => openGenerate(c)}
                            >
                              {c.plan ? '↻ Regenerate' : '✨ Generate with AI'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* ----- Generate panel ----- */}
                      {generateForId === c.id && (
                        <div className="panel">
                          <div className="section-title" style={{ marginBottom: 14 }}>✨ Generate study plan with AI</div>
                          {generating ? (
                            <AIProgress title="AI is writing the study plan" />
                          ) : (
                            <div className="form">
                              <div className="field-row">
                                <RangeField id={`weeks-${c.id}`} label="Number of weeks" min={1} max={52} unit="weeks"
                                  value={planForm.weeks} onChange={(v) => setPlanForm({ ...planForm, weeks: v })} />
                                <RangeField id={`hours-${c.id}`} label="Hours per week" min={1} max={40} unit="h"
                                  value={planForm.hoursPerWeek} onChange={(v) => setPlanForm({ ...planForm, hoursPerWeek: v })} />
                              </div>
                              <div className="field">
                                <label htmlFor={`notes-${c.id}`}>Instructions for the AI <span className="muted">(optional)</span></label>
                                <textarea id={`notes-${c.id}`} rows={2} maxLength={500}
                                  placeholder="e.g. Midterm in week 3, include weekly quizzes, focus on practice"
                                  value={planForm.notes} onChange={(e) => setPlanForm({ ...planForm, notes: e.target.value })} />
                              </div>
                              {c.plan && c.adjusted_count > 0 && (
                                <div className="notice">
                                  {c.adjusted_count} student(s) made an easier/harder version. They'll be asked to update it.
                                </div>
                              )}
                              <div className="row">
                                <button className="btn btn-gradient" onClick={() => handleGenerate(c)}>
                                  ✨ {c.plan ? 'Regenerate plan' : 'Generate plan'}
                                </button>
                                <button className="btn btn-ghost" onClick={() => setGenerateForId(null)}>Cancel</button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* ----- Enrolled students ----- */}
                      {studentsForId === c.id && (
                        <div className="panel panel-white">
                          <div className="section-title" style={{ marginBottom: 12 }}>
                            👥 Enrolled students <span className="count">{c.students_count}</span>
                          </div>
                          {students === null ? (
                            <Skeleton count={2} height={44} />
                          ) : students.length === 0 ? (
                            <p className="muted">No students have enrolled yet.</p>
                          ) : (
                            <div className="table-wrap">
                              <table className="table">
                                <thead>
                                  <tr><th>Student</th><th>Difficulty</th><th>Enrolled</th></tr>
                                </thead>
                                <tbody>
                                  {students.map((s) => (
                                    <tr key={s.id}>
                                      <td>
                                        <div className="person">
                                          <Avatar name={s.name} />
                                          <div>
                                            <div style={{ fontWeight: 600 }}>{s.name}</div>
                                            <div className="muted small">{s.email}</div>
                                          </div>
                                        </div>
                                      </td>
                                      <td><span className="badge badge-soft" style={{ textTransform: 'none' }}>{LEVEL_BADGES[s.level]}</span></td>
                                      <td className="muted">{formatDate(s.enrolled_at)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}

                      {/* ----- Plan preview ----- */}
                      {viewingId === c.id && c.plan && (
                        <div className="panel panel-white">
                          <PlanView plan={c.plan} hoursPerWeek={c.plan_hours} />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
