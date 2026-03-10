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

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    } else {
      const guestUser = {
        id: 'guest',
        email: 'guest@techbuy.test',
        name: 'Guest',
        joinedDate: new Date().toISOString(),
        isMember: true,
      };
      setUser(guestUser);
      localStorage.setItem('user', JSON.stringify(guestUser));
    }
    setLoading(false);
  }, []);

  const login = (email, password) => {
    const userData = {
      id: Math.random().toString(36).substr(2, 9),
      email,
      name: email.split('@')[0],
      joinedDate: new Date().toISOString(),
      isMember: true,
    };
    setUser(userData);
    localStorage.setItem('user', JSON.stringify(userData));
    return true;
  };

  const register = (email, password, name) => {
    const userData = {
      id: Math.random().toString(36).substr(2, 9),
      email,
      name: name || email.split('@')[0],
      joinedDate: new Date().toISOString(),
      isMember: true,
    };
    setUser(userData);
    localStorage.setItem('user', JSON.stringify(userData));
    return true;
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('user');
    localStorage.removeItem('cart');
    localStorage.removeItem('membershipCancelled');
  };

  const setUserSession = (userData) => {
    // New users always start as members
    const enriched = { ...userData, isMember: userData.isMember ?? true };
    setUser(enriched);
    localStorage.setItem('user', JSON.stringify(enriched));
  };

  /**
   * Marks the current user's membership as cancelled.
   * 1. Immediately updates the in-memory user object (isMember → false)
   * 2. Persists to localStorage
   * 3. Calls POST /api/update-membership to write False to both CSVs
   */
  const cancelMembership = async () => {
    if (!user) return;

    const updated = { ...user, isMember: false };
    setUser(updated);
    localStorage.setItem('user', JSON.stringify(updated));

    // Only call the API when a real (non-guest) user key exists
    if (user.key !== undefined && user.key !== null) {
      try {
        await fetch('/api/update-membership', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: user.key, isMember: false }),
        });
      } catch (err) {
        console.error('[AuthContext] Failed to persist membership cancellation:', err);
      }
    }
  };

  // Derived: true when membership has been explicitly cancelled
  const membershipCancelled = user ? user.isMember === false : false;

  const value = {
    user,
    login,
    register,
    logout,
    setUserSession,
    cancelMembership,
    membershipCancelled,
    loading,
    isAuthenticated: !!user,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
