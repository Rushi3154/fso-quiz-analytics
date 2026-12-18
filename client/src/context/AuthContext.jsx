import { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, clearStoredAuthToken, setStoredAuthToken } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = async () => {
    try {
      const data = await apiFetch('/api/auth/session');
      if (data.user) {
        setUser(data.user);
      } else {
        clearStoredAuthToken();
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshMe();
  }, []);

  const login = async (username, password, remember = true) => {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password, remember }),
    });
    if (remember && data.token) {
      setStoredAuthToken(data.token);
    } else {
      clearStoredAuthToken();
    }
    setUser(data.user);
    return data.user;
  };

  const register = async (username, password, email = '', remember = true) => {
    const data = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, remember, ...(email ? { email } : {}) }),
    });
    if (remember && data.token) {
      setStoredAuthToken(data.token);
    } else {
      clearStoredAuthToken();
    }
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      clearStoredAuthToken();
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
