import { api, getUser, saveLogin, homeFor, setLoading } from './common.js';

// Already logged in? Go straight to your dashboard.
const user = getUser();
if (user) location.href = homeFor(user);

const form = document.querySelector('#register-form');
const errorBox = document.querySelector('#error');
const button = form.querySelector('button[type="submit"]');

form.addEventListener('submit', async (e) => {
  e.preventDefault(); // stop the browser from reloading the page
  errorBox.hidden = true;
  setLoading(button, true);

  try {
    const data = await api('/auth/register', {
      method: 'POST',
      body: {
        name: document.querySelector('#name').value,
        email: document.querySelector('#email').value,
        password: document.querySelector('#password').value
      }
    });
    saveLogin(data);
    location.href = homeFor(data.user);
  } catch (err) {
    errorBox.textContent = err.message;
    errorBox.hidden = false;
    setLoading(button, false);
  }
});
