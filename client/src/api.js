// One helper for every request to our server.
// It adds the login token and turns errors into normal JS errors.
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

  // Token expired or invalid -> log out and go to the login page
  if (res.status === 401 && localStorage.getItem('token')) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/login';
  }

  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// SQLite gives dates like "2026-12-13 10:30:00" (UTC). This turns them into "Dec 13, 2026".
export function formatDate(sqliteDate) {
  return new Date(sqliteDate.replace(' ', 'T') + 'Z').toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}
