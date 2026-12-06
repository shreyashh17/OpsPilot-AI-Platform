import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('opspilot_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('opspilot_token')));

  useEffect(() => {
    const token = localStorage.getItem('opspilot_token');
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .getMe()
      .then((me) => {
        setUser(me);
        localStorage.setItem('opspilot_user', JSON.stringify(me));
      })
      .catch(() => {
        localStorage.removeItem('opspilot_token');
        localStorage.removeItem('opspilot_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await api.login(email, password);
    localStorage.setItem('opspilot_token', res.access_token);
    localStorage.setItem('opspilot_user', JSON.stringify(res.user));
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('opspilot_token');
    localStorage.removeItem('opspilot_user');
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
