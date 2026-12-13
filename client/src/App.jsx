import { useState } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { Brand, Avatar } from './components.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import TeacherDashboard from './pages/TeacherDashboard.jsx';
import StudentDashboard from './pages/StudentDashboard.jsx';

// Read the saved user (if any) when the app starts
function loadUser() {
  try {
    return JSON.parse(localStorage.getItem('user'));
  } catch {
    return null;
  }
}

// Each role has its own home page: "/admin", "/teacher" or "/student"
function homeFor(user) {
  return user ? '/' + user.role : '/login';
}

export default function App() {
  const [user, setUser] = useState(loadUser);
  const navigate = useNavigate();

  // Called by Login/Register after the server returns { token, user }
  function handleLogin({ token, user }) {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    setUser(user);
    navigate(homeFor(user));
  }

  function handleLogout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    navigate('/login');
  }

  // Only show a page if the user has the right role.
  // NOTE: this is just for nice UX. The real security is on the server.
  function onlyFor(role, page) {
    if (user.role !== role) return <Navigate to={homeFor(user)} />;
    return page;
  }

  // Not logged in: only the Login / Register pages exist
  if (!user) {
    return (
      <Routes>
        <Route path="/register" element={<Register onLogin={handleLogin} />} />
        <Route path="*" element={<Login onLogin={handleLogin} />} />
      </Routes>
    );
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Brand />
          <div className="user-menu">
            <span className={`badge badge-${user.role}`}>{user.role}</span>
            <Avatar name={user.name} />
            <span className="user-name">{user.name}</span>
            <button className="btn btn-ghost btn-sm" onClick={handleLogout}>Log out</button>
          </div>
        </div>
      </header>

      <main className="page">
        <Routes>
          <Route path="/admin" element={onlyFor('admin', <AdminDashboard user={user} />)} />
          <Route path="/teacher" element={onlyFor('teacher', <TeacherDashboard user={user} />)} />
          <Route path="/student" element={onlyFor('student', <StudentDashboard user={user} />)} />
          <Route path="*" element={<Navigate to={homeFor(user)} />} />
        </Routes>
      </main>
    </>
  );
}
