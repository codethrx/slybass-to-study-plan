import { useEffect, useState } from 'react';
import { api, formatDate } from '../api.js';
import { Hero, Avatar, EmptyState, Skeleton, Spinner, colorAt, firstName, greeting, useUI } from '../components.jsx';

const EMPTY_FORM = { name: '', email: '', password: '' };

// Makes an easy-to-type password like "kiwi-4821"
function randomPassword() {
  const words = ['maple', 'river', 'tiger', 'cloud', 'lemon', 'piano', 'comet', 'olive', 'cedar', 'kiwi'];
  return words[Math.floor(Math.random() * words.length)] + '-' + (1000 + Math.floor(Math.random() * 9000));
}

export default function AdminDashboard({ user }) {
  const { toast, confirm } = useUI();
  const [stats, setStats] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null); // login details of the teacher just added
  const [saving, setSaving] = useState(false);

  async function loadData() {
    try {
      const [s, t] = await Promise.all([api('/admin/stats'), api('/admin/teachers')]);
      setStats(s);
      setTeachers(t);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleAdd(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const teacher = await api('/admin/teachers', { method: 'POST', body: form });
      setCreated({ name: teacher.name, email: teacher.email, password: form.password });
      toast(`${teacher.name} was added`);
      setForm(EMPTY_FORM);
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function copyCredentials() {
    const text = `StudyPath login\nURL: ${window.location.origin}\nEmail: ${created.email}\nPassword: ${created.password}`;
    try {
      await navigator.clipboard.writeText(text);
      toast('Login details copied');
    } catch {
      toast('Could not copy. Please copy them by hand.', 'error');
    }
  }

  async function handleDelete(t) {
    const ok = await confirm({
      title: `Remove ${t.name}?`,
      message: `Their ${t.curricula_count} curricula and every student plan made from them will be deleted.`,
      confirmText: 'Remove teacher'
    });
    if (!ok) return;
    try {
      await api(`/admin/teachers/${t.id}`, { method: 'DELETE' });
      toast(`${t.name} was removed`);
      loadData();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const statCards = [
    { label: 'Teachers', value: stats?.teachers, icon: '👩‍🏫' },
    { label: 'Students', value: stats?.students, icon: '🎓' },
    { label: 'Curricula', value: stats?.curricula, icon: '📚' },
    { label: 'Enrollments', value: stats?.enrollments, icon: '🎒' }
  ];

  const q = search.toLowerCase();
  const shown = teachers.filter((t) => t.name.toLowerCase().includes(q) || t.email.includes(q));

  return (
    <>
      <Hero
        eyebrow={`${greeting()}, ${firstName(user.name)}`}
        title="Admin dashboard"
        text="Add teachers so they can publish curricula for your students."
      />

      <div className="stats">
        {statCards.map((s, i) => (
          <div key={s.label} className="card stat" style={colorAt(i)}>
            <div className="icon-bubble">{s.icon}</div>
            <div>
              <div className="stat-label">{s.label}</div>
              <div className="stat-value">{s.value ?? '–'}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="layout">
        <div className="card sticky">
          <div className="card-header">
            <div>
              <h3>Add a teacher</h3>
              <div className="sub">They'll log in with these details.</div>
            </div>
          </div>
          <div className="card-body">
            <form className="form" onSubmit={handleAdd}>
              <div className="field">
                <label htmlFor="name">Full name</label>
                <input id="name" name="name" placeholder="Ahmed Khan" value={form.name} onChange={handleChange} required />
              </div>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input id="email" name="email" type="email" placeholder="teacher@school.com" value={form.email} onChange={handleChange} required />
              </div>
              <div className="field">
                <label htmlFor="password">Temporary password</label>
                <div className="input-group">
                  <input id="password" name="password" placeholder="At least 6 characters" value={form.password} onChange={handleChange} minLength={6} required />
                  <button type="button" className="input-addon" onClick={() => setForm({ ...form, password: randomPassword() })}>
                    Generate
                  </button>
                </div>
              </div>
              {error && <div className="alert alert-error">{error}</div>}
              <button className="btn btn-primary" type="submit" disabled={saving}>
                {saving && <Spinner />} Add teacher
              </button>
            </form>

            {created && (
              <div className="credentials" style={{ marginTop: 18 }}>
                <strong>✅ {created.name} can now log in</strong>
                <div style={{ margin: '8px 0 12px', lineHeight: 1.9 }}>
                  Email: <code>{created.email}</code><br />
                  Password: <code>{created.password}</code>
                </div>
                <div className="row">
                  <button className="btn btn-ghost btn-sm" onClick={copyCredentials}>📋 Copy details</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setCreated(null)}>Dismiss</button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="section-title">
              Teachers <span className="count">{teachers.length}</span>
            </div>
            {teachers.length > 0 && (
              <input className="search" placeholder="Search teachers…" value={search} onChange={(e) => setSearch(e.target.value)} />
            )}
          </div>

          {loading ? (
            <div className="card-body"><Skeleton count={3} height={52} /></div>
          ) : teachers.length === 0 ? (
            <EmptyState icon="👩‍🏫" title="No teachers yet" text="Add your first teacher using the form." />
          ) : shown.length === 0 ? (
            <EmptyState icon="🔍" title="No matches" text={`Nobody matches "${search}".`} />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Teacher</th>
                    <th>Curricula</th>
                    <th>Added</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <div className="person">
                          <Avatar name={t.name} />
                          <div>
                            <div style={{ fontWeight: 600 }}>{t.name}</div>
                            <div className="muted small">{t.email}</div>
                          </div>
                        </div>
                      </td>
                      <td><span className="badge badge-teacher">{t.curricula_count}</span></td>
                      <td className="muted">{formatDate(t.created_at)}</td>
                      <td>
                        <button className="btn btn-danger btn-sm" onClick={() => handleDelete(t)}>Remove</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
