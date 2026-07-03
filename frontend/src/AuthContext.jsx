import { createContext, useContext, useState } from 'react';
import { saveSession, clearSession, getSessionUser } from './api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getSessionUser());

  const login = (token, userObj) => {
    saveSession(token, userObj);
    setUser(userObj);
  };

  const logout = () => {
    clearSession();
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
