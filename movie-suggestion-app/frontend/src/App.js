import React, { useCallback, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { setToken, onUnauthorized } from './api';
import { AuthForm } from './components/AuthForm';
import Dashboard from './components/Dashboard';
import MovieSession from './components/MovieSession';
import Notifications from './components/Notifications';
import Settings from './components/Settings';
import About from './components/About';
import Profile from './components/Profile';
import ClubPage from './components/ClubPage';
import JoinPage from './components/JoinPage';
import Layout from './components/Layout';
import Welcome from './components/Welcome';
import GuestPage from './components/GuestPage';
import PersonPage from './components/PersonPage';
import Tour from './components/Tour';
import api from './api';
import AdminInbox from './components/AdminInbox';

function loadStoredUser() {
  try {
    const token = localStorage.getItem('token');
    const user = JSON.parse(localStorage.getItem('user') || 'null');
    if (token && user) {
      setToken(token);
      return user;
    }
  } catch {
    // fall through to logged out
  }
  return null;
}

function RequireAuth({ user, children }) {
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

function App() {
  const [user, setUser] = useState(loadStoredUser);

  const handleLogout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    onUnauthorized(handleLogout);
  }, [handleLogout]);

  const handleLogin = (token, userData) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(userData));
    setToken(token);
    setUser(userData);
  };

  // After a profile change, or when the app opens, keep the stored account current
  const handleUserChange = useCallback(userData => {
    localStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
  }, []);

  const signedIn = Boolean(user);
  useEffect(() => {
    if (!signedIn) return;
    api.get('/auth/me').then(r => handleUserChange(r.data)).catch(() => {});
  }, [signedIn, handleUserChange]);

  const protect = el => (
    <RequireAuth user={user}>
      <Layout user={user} onLogout={handleLogout}>{el}</Layout>
    </RequireAuth>
  );

  return (
    <Router>
      <Routes>
        <Route path="/login" element={<AuthForm mode="login" user={user} onLogin={handleLogin} />} />
        <Route path="/register" element={<AuthForm mode="register" user={user} onLogin={handleLogin} />} />
        <Route path="/dashboard" element={protect(<Dashboard user={user} />)} />
        <Route path="/session/:sessionId" element={protect(<MovieSession user={user} />)} />
        <Route path="/notifications" element={protect(<Notifications />)} />
        <Route path="/about" element={protect(<About />)} />
        <Route path="/club/:groupId" element={protect(<ClubPage />)} />
        <Route path="/profile" element={protect(<Profile user={user} onUserChange={handleUserChange} onLogout={handleLogout} />)} />
        <Route path="/welcome" element={<RequireAuth user={user}><Welcome user={user} onUserChange={handleUserChange} /></RequireAuth>} />
        <Route path="/settings" element={protect(<Settings user={user} onUserChange={handleUserChange} onLogout={handleLogout} />)} />
        <Route path="/join/:inviteCode" element={protect(<JoinPage />)} />
        <Route path="/guest/:code" element={protect(<GuestPage />)} />
        <Route path="/u/:username" element={protect(<PersonPage />)} />
        <Route path="/admin" element={protect(user && user.is_admin ? <AdminInbox /> : <Navigate to="/dashboard" replace />)} />
        <Route path="/tour" element={<RequireAuth user={user}><Tour /></RequireAuth>} />
        <Route path="*" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
      </Routes>
    </Router>
  );
}

export default App;
