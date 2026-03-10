import React, { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [membershipCancelled, setMembershipCancelled] = useState(false);

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      setUser(JSON.parse(storedUser));
      setLoading(false);
    } else {
      const guestUser = {
        id: 'guest',
        email: 'guest@techbuy.test',
        name: 'Guest',
        joinedDate: new Date().toISOString()
      };
      setUser(guestUser);
      localStorage.setItem('user', JSON.stringify(guestUser));
      setLoading(false);
    }

    // Restore cancellation state across reloads
    setMembershipCancelled(localStorage.getItem('membershipCancelled') === 'true');
  }, []);

  const login = (email, password) => {
    // Simple mock login - accepts any email/password
    const userData = {
      id: Math.random().toString(36).substr(2, 9),
      email: email,
      name: email.split('@')[0],
      joinedDate: new Date().toISOString()
    };
    setUser(userData);
    localStorage.setItem('user', JSON.stringify(userData));
    return true;
  };

  const register = (email, password, name) => {
    // Simple mock registration
    const userData = {
      id: Math.random().toString(36).substr(2, 9),
      email: email,
      name: name || email.split('@')[0],
      joinedDate: new Date().toISOString()
    };
    setUser(userData);
    localStorage.setItem('user', JSON.stringify(userData));
    return true;
  };

  const cancelMembership = () => {
    setMembershipCancelled(true);
    localStorage.setItem('membershipCancelled', 'true');
  };

  const logout = () => {
    setUser(null);
    setMembershipCancelled(false);
    localStorage.removeItem('user');
    localStorage.removeItem('cart');
    localStorage.removeItem('membershipCancelled');
  };

  const setUserSession = (userData) => {
    setUser(userData);
    localStorage.setItem('user', JSON.stringify(userData));
  };

  const value = {
    user,
    login,
    register,
    logout,
    setUserSession,
    cancelMembership,
    membershipCancelled,
    loading,
    isAuthenticated: !!user
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

