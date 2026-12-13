// Small reusable UI pieces used by all pages.
import { createContext, useCallback, useContext, useEffect, useId, useState } from 'react';

// ---------- Brand ----------

export function Logo({ size = 34 }) {
  const id = useId(); // unique gradient id, so several logos on one page don't clash
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="0.55" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#ec4899" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${id})`} />
      {/* open book */}
      <path d="M8 14c3.6-1.3 7.6-1 12 1.6V30c-4.4-2.6-8.4-2.9-12-1.6z" fill="#fff" />
      <path d="M32 14c-3.6-1.3-7.6-1-12 1.6V30c4.4-2.6 8.4-2.9 12-1.6z" fill="#fff" fillOpacity=".72" />
      {/* AI sparkle */}
      <path d="M29.5 4.5l1.1 2.7 2.7 1.1-2.7 1.1-1.1 2.7-1.1-2.7-2.7-1.1 2.7-1.1z" fill="#fde68a" />
    </svg>
  );
}

export function Brand({ light = false }) {
  return (
    <div className={`brand ${light ? 'brand-light' : ''}`}>
      <Logo />
      <span>
        Study<span className="brand-accent">Path</span>
      </span>
    </div>
  );
}

// ---------- Colors ----------

const COLORS = [
  { c: '#4f46e5', soft: '#eef2ff' }, // indigo
  { c: '#db2777', soft: '#fdf2f8' }, // pink
  { c: '#059669', soft: '#ecfdf5' }, // green
  { c: '#ea580c', soft: '#fff7ed' }, // orange
  { c: '#7c3aed', soft: '#f5f3ff' }, // violet
  { c: '#0284c7', soft: '#f0f9ff' }, // sky
  { c: '#ca8a04', soft: '#fefce8' }, // amber
  { c: '#0d9488', soft: '#f0fdfa' }  // teal
];

// Color number i (wraps around). Returns CSS variables to put in `style`.
export function colorAt(i) {
  const { c, soft } = COLORS[i % COLORS.length];
  return { '--c': c, '--c-soft': soft };
}

// Same text always gets the same color (e.g. every "Math" course is green)
export function colorFor(text = '') {
  let hash = 0;
  for (const ch of text.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return colorAt(hash);
}

// ---------- Small helpers ----------

export function initials(name = '') {
  return name.split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

export function firstName(name = '') {
  return name.split(' ')[0];
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function Avatar({ name }) {
  return (
    <span className="avatar" style={colorFor(name)}>
      {initials(name)}
    </span>
  );
}

export function Spinner() {
  return <span className="spinner" />;
}

// Password input with a Show/Hide button
export function PasswordInput(props) {
  const [show, setShow] = useState(false);
  return (
    <div className="input-group">
      <input {...props} type={show ? 'text' : 'password'} />
      <button type="button" className="input-addon" onClick={() => setShow(!show)}>
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

// Grey shimmering boxes shown while data loads
export function Skeleton({ count = 3, height = 88 }) {
  return (
    <div className="stack">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton" style={{ height }} />
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, text }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <div className="empty-title">{title}</div>
      {text && <p>{text}</p>}
    </div>
  );
}

// A slider with a label and the current value, e.g. "Hours per week ........ 6 h"
export function RangeField({ id, label, value, min, max, unit, onChange }) {
  return (
    <div className="field">
      <div className="label-row">
        <label htmlFor={id}>{label}</label>
        <span className="label-value">{value} {unit}</span>
      </div>
      <input id={id} type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

// Shown while waiting for Gemini. The message changes every 2.5 seconds.
const AI_STEPS = [
  'Reading the curriculum…',
  'Putting topics in a smart order…',
  'Fitting tasks into the weekly hours…',
  'Writing activities and practice…',
  'Almost there…'
];

export function AIProgress({ title }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, AI_STEPS.length - 1)), 2500);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="generating">
      <div className="orb" />
      <div>
        <strong>{title}</strong>
        <div className="small">{AI_STEPS[step]}</div>
      </div>
    </div>
  );
}

// Shows a study plan (from Gemini) as colorful week cards
export function PlanView({ plan, hoursPerWeek }) {
  const { summary, weeks = [], tips = [] } = plan;
  return (
    <div>
      {summary && <p className="plan-summary">{summary}</p>}

      <div className="weeks">
        {weeks.map((w, index) => {
          const tasks = w.tasks || [];
          const total = tasks.reduce((sum, t) => sum + (Number(t.hours) || 0), 0);
          return (
            <div key={index} className="week" style={colorAt(index)}>
              <div className="week-head">
                <span className="week-num">Week {w.week ?? index + 1}</span>
                <span className="task-hours">{total} / {hoursPerWeek} h</span>
              </div>
              {/* how much of the weekly time is used */}
              <div className="hours-bar">
                <div style={{ width: `${Math.min(100, (total / hoursPerWeek) * 100)}%` }} />
              </div>
              <div className="week-goal">{w.goal}</div>
              {tasks.map((t, i) => (
                <div key={i} className="task">
                  <div className="row between" style={{ alignItems: 'flex-start' }}>
                    <span className="task-topic">{t.topic}</span>
                    <span className="task-hours">{t.hours} h</span>
                  </div>
                  <div className="task-activity">{t.activity}</div>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {tips.length > 0 && (
        <div className="tips">
          <h4>💡 Tips for success</h4>
          <ul>
            {tips.map((tip, i) => <li key={i}>{tip}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

// Colorful banner at the top of every dashboard
export function Hero({ eyebrow, title, text, children }) {
  return (
    <section className="hero">
      <div className="hero-content">
        {eyebrow && <div className="hero-eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {children && <div className="hero-side">{children}</div>}
    </section>
  );
}

// Split-screen layout for Login and Register
export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="auth-split">
      <aside className="auth-aside">
        <Brand light />
        <div className="auth-pitch">
          <h2>Turn any syllabus into a study plan you'll actually follow.</h2>
          <ul className="feature-list">
            <li><span>📚</span> Teachers publish clear, structured curricula</li>
            <li><span>✨</span> AI builds a week-by-week plan around your schedule</li>
            <li><span>🎯</span> Know exactly what to study, every single week</li>
          </ul>
        </div>
        <p className="auth-aside-foot">Powered by Google Gemini</p>
      </aside>

      <main className="auth-main">
        <div className="auth-form">
          <div className="auth-mobile-brand"><Brand /></div>
          <h1>{title}</h1>
          <p className="subtitle">{subtitle}</p>
          {children}
          <div className="auth-footer">{footer}</div>
        </div>
      </main>
    </div>
  );
}

// ---------- Toasts + confirm dialog ----------
// Wrap the app in <UIProvider>, then in any page:
//   const { toast, confirm } = useUI();
//   toast('Saved!');                       or toast('Oops', 'error')
//   if (await confirm({ title: 'Delete?' })) { ... }

const UIContext = createContext(null);

export function useUI() {
  return useContext(UIContext);
}

export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null); // { title, message, confirmText, resolve }

  const toast = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list, { id, message, type }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 3500);
  }, []);

  // Returns a Promise that becomes true (confirmed) or false (cancelled)
  const confirm = useCallback((options) => {
    return new Promise((resolve) => setDialog({ ...options, resolve }));
  }, []);

  function closeDialog(result) {
    dialog.resolve(result);
    setDialog(null);
  }

  // Escape key cancels the dialog
  useEffect(() => {
    if (!dialog) return;
    const onKey = (e) => e.key === 'Escape' && closeDialog(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <UIContext.Provider value={{ toast, confirm }}>
      {children}

      {dialog && (
        <div className="modal-backdrop" onClick={() => closeDialog(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">⚠️</div>
            <h3>{dialog.title}</h3>
            {dialog.message && <p>{dialog.message}</p>}
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => closeDialog(false)}>Cancel</button>
              <button className="btn btn-danger-solid" autoFocus onClick={() => closeDialog(true)}>
                {dialog.confirmText || 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            <span className="toast-icon">{t.type === 'error' ? '✕' : '✓'}</span>
            {t.message}
          </div>
        ))}
      </div>
    </UIContext.Provider>
  );
}
