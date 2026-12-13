import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { AuthLayout, PasswordInput, Spinner } from '../components.jsx';

// Public sign-up is for students only. Teachers are added by the admin.
export default function Register({ onLogin }) {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // One change handler for all inputs (uses the input's "name" attribute)
  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api('/auth/register', { method: 'POST', body: form });
      onLogin(data);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Free for students. Get your first AI study plan in a minute."
      footer={
        <>
          Already have an account? <Link to="/login">Log in</Link>
          <div className="small" style={{ marginTop: 8 }}>Teachers: ask your admin to create your account.</div>
        </>
      }
    >
      <form className="form" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="name">Full name</label>
          <input id="name" name="name" autoComplete="name" autoFocus placeholder="Jane Doe" value={form.name} onChange={handleChange} required />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" placeholder="you@school.com" value={form.email} onChange={handleChange} required />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <PasswordInput id="password" name="password" autoComplete="new-password" placeholder="At least 6 characters" value={form.password} onChange={handleChange} minLength={6} required />
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        <button className="btn btn-gradient btn-lg btn-block" type="submit" disabled={loading}>
          {loading && <Spinner />} Create student account
        </button>
      </form>
    </AuthLayout>
  );
}
