import React, { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { BrandMark } from './Layout';

export function AuthForm({ mode, user, onLogin }) {
  const isRegister = mode === 'register';
  const location = useLocation();
  const [form, setForm] = useState({ username: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const goTo = (location.state && location.state.from) || '/dashboard';
  if (user) return <Navigate to={goTo} replace />;

  const update = e => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async e => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = isRegister ? form : { username: form.username, password: form.password };
      const res = await api.post(isRegister ? '/auth/register' : '/auth/login', body);
      onLogin(res.data.token, res.data.user);
    } catch (err) {
      setError(errorMessage(err, isRegister ? 'Could not create your account' : 'Could not log in'));
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="card auth-card">
        <div className="brand"><BrandMark /> Roulette Movie Club</div>
        <h1 className="center">{isRegister ? 'Create your account' : 'Welcome back'}</h1>
        <p className="muted center">{isRegister ? 'Start a club, spin for a movie, trade video reviews.' : 'Log in to see what your club is watching.'}</p>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <form onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="username">{isRegister ? 'Username' : 'Username or email'}</label>
            <input id="username" name="username" type="text" autoComplete="username" value={form.username} onChange={update} required />
          </div>
          {isRegister && (
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" autoComplete="email" value={form.email} onChange={update} required />
            </div>
          )}
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" autoComplete={isRegister ? 'new-password' : 'current-password'} value={form.password} onChange={update} required />
            {isRegister && <p className="subtle" style={{ marginTop: 6 }}>At least 8 characters, with a letter and a number.</p>}
          </div>
          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
            {busy ? 'One moment…' : isRegister ? 'Create account' : 'Log in'}
          </button>
        </form>
        <p className="center muted" style={{ marginTop: 'var(--sp-5)', marginBottom: 0 }}>
          {isRegister ? 'Already have an account? ' : 'New here? '}
          <Link to={isRegister ? '/login' : '/register'} state={location.state}>{isRegister ? 'Log in' : 'Create an account'}</Link>
        </p>
      </div>
    </div>
  );
}

export default AuthForm;
