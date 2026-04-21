import React, { createContext, useContext, useState, useEffect } from 'react';
import { getOrCreateParticipantId, getOrCreateSessionId, resetSessionId } from '../lib/experiment';

const AuthContext = createContext();
const DEFAULT_MEMBERSHIP_STATUS = 'active';
const VALID_MEMBERSHIP_STATUSES = new Set(['active', 'paused', 'cancelled']);

const normalizeMembershipUser = (userData = {}) => {
  const requestedStatus = userData.membershipStatus;
  const membershipStatus =
    requestedStatus && VALID_MEMBERSHIP_STATUSES.has(requestedStatus)
      ? requestedStatus
      : (userData.isMember === false ? 'cancelled' : DEFAULT_MEMBERSHIP_STATUS);

  return {
    ...userData,
    membershipStatus,
    isMember: membershipStatus !== 'cancelled',
  };
};

const attachSessionToUser = (userData = {}) => {
  const normalizedUser = normalizeMembershipUser(userData);
  return {
    ...normalizedUser,
    sessionId: normalizedUser.sessionId ?? getOrCreateSessionId(normalizedUser),
  };
};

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
      const nextUser = attachSessionToUser(JSON.parse(storedUser));
      setUser(nextUser);
      localStorage.setItem('user', JSON.stringify(nextUser));
    } else {
      const guestUser = attachSessionToUser({
        id: 'guest',
        email: 'guest@techbuy.test',
        name: 'Guest',
        joinedDate: new Date().toISOString(),
        isMember: true,
        sessionId: resetSessionId('guest'),
      });
      setUser(guestUser);
      localStorage.setItem('user', JSON.stringify(guestUser));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const hydrateStudyConfig = async () => {
      if (!user?.key) return;
      if (user.interventionLevel && user.participantId) return;

      try {
        const response = await fetch('/api/get-study-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: user.key }),
        });
        if (!response.ok) return;

        const data = await response.json();
        if (!data?.success) return;

        const nextUser = attachSessionToUser({
          ...user,
          interventionLevel: data.interventionLevel ?? user.interventionLevel ?? 1,
          participantId: data.participantId ?? user.participantId ?? getOrCreateParticipantId(),
        });
        setUser(nextUser);
        localStorage.setItem('user', JSON.stringify(nextUser));
      } catch (error) {
        console.error('[AuthContext] Failed to hydrate study config:', error);
      }
    };

    hydrateStudyConfig();
  }, [user]);

  const login = (email, password) => {
    const userData = attachSessionToUser({
      id: Math.random().toString(36).substr(2, 9),
      email,
      name: email.split('@')[0],
      joinedDate: new Date().toISOString(),
      isMember: true,
    });
    setUser(userData);
    localStorage.setItem('user', JSON.stringify(userData));
    return true;
  };

  const register = (email, password, name) => {
    const userData = attachSessionToUser({
      id: Math.random().toString(36).substr(2, 9),
      email,
      name: name || email.split('@')[0],
      joinedDate: new Date().toISOString(),
      isMember: true,
    });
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
    const nextSessionId = resetSessionId(userData);
    // New users always start as members
    const enriched = attachSessionToUser({
      ...userData,
      sessionId: nextSessionId,
      isMember: userData.isMember ?? true,
      membershipStatus: userData.membershipStatus ?? DEFAULT_MEMBERSHIP_STATUS,
      participantId: userData.participantId ?? getOrCreateParticipantId(),
      interventionLevel: userData.interventionLevel ?? 1,
    });
    setUser(enriched);
    localStorage.setItem('user', JSON.stringify(enriched));
  };

  const updateMembershipStatusLocally = (nextStatus) => {
    if (!user) return null;
    if (user.membershipStatus === nextStatus) return user;

    const updated = attachSessionToUser({
      ...user,
      membershipStatus: nextStatus,
    });
    setUser(updated);
    localStorage.setItem('user', JSON.stringify(updated));
    return updated;
  };

  const pauseMembership = () => updateMembershipStatusLocally('paused');

  /**
   * Marks the current user's membership as cancelled.
   * 1. Immediately updates the in-memory user object (isMember → false)
   * 2. Persists to localStorage
   * 3. Calls POST /api/update-membership to write False to both CSVs
   */
  const cancelMembership = async () => {
    if (!user) return;

    const updated = updateMembershipStatusLocally('cancelled');
    if (!updated) return;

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
  const membershipStatus = user?.membershipStatus ?? DEFAULT_MEMBERSHIP_STATUS;
  const membershipCancelled = membershipStatus === 'cancelled';

  const value = {
    user,
    login,
    register,
    logout,
    setUserSession,
    pauseMembership,
    cancelMembership,
    membershipStatus,
    membershipCancelled,
    loading,
    isAuthenticated: !!user,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
