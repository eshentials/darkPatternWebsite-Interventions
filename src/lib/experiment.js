const PARTICIPANT_ID_KEY = 'dpri_participant_id';
const SESSION_ID_KEY = 'dpri_session_id';
const SESSION_ID_MAP_KEY = 'dpri_session_ids_by_owner';

export const getStoredUser = () => {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const randomId = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 11)}`;

const getStoredSessionMap = () => {
  try {
    const raw = localStorage.getItem(SESSION_ID_MAP_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const setStoredSessionMap = (sessionMap) => {
  localStorage.setItem(SESSION_ID_MAP_KEY, JSON.stringify(sessionMap));
};

const getSessionOwnerKey = (owner) => {
  if (typeof owner === 'string' && owner.trim()) return owner;
  if (owner?.key !== undefined && owner?.key !== null) return `user:${owner.key}`;
  if (owner?.participantId) return `participant:${owner.participantId}`;
  if (owner?.id) return `id:${owner.id}`;
  return 'guest';
};

export const getOrCreateParticipantId = () => {
  let participantId = localStorage.getItem(PARTICIPANT_ID_KEY);
  if (!participantId) {
    participantId = randomId('p');
    localStorage.setItem(PARTICIPANT_ID_KEY, participantId);
  }
  return participantId;
};

export const getOrCreateSessionId = (owner = 'guest') => {
  const ownerKey = getSessionOwnerKey(owner);
  const sessionMap = getStoredSessionMap();
  let sessionId = sessionMap[ownerKey];

  if (!sessionId && ownerKey === 'guest') {
    sessionId = localStorage.getItem(SESSION_ID_KEY);
  }

  if (!sessionId) {
    sessionId = randomId('s');
  }

  if (sessionMap[ownerKey] !== sessionId) {
    setStoredSessionMap({
      ...sessionMap,
      [ownerKey]: sessionId,
    });
  }

  if (ownerKey === 'guest') {
    localStorage.setItem(SESSION_ID_KEY, sessionId);
  }

  return sessionId;
};

export const resetSessionId = (owner = 'guest') => {
  const ownerKey = getSessionOwnerKey(owner);
  const nextSessionId = randomId('s');
  const sessionMap = getStoredSessionMap();

  setStoredSessionMap({
    ...sessionMap,
    [ownerKey]: nextSessionId,
  });

  if (ownerKey === 'guest') {
    localStorage.setItem(SESSION_ID_KEY, nextSessionId);
  }

  return nextSessionId;
};

export const getConditionLabel = (_level) => {
  return 'C1_Personalized';
};
