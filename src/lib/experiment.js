const PARTICIPANT_ID_KEY = 'dpri_participant_id';
const SESSION_ID_KEY = 'dpri_session_id';

export const getStoredUser = () => {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const randomId = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 11)}`;

export const getOrCreateParticipantId = () => {
  let participantId = localStorage.getItem(PARTICIPANT_ID_KEY);
  if (!participantId) {
    participantId = randomId('p');
    localStorage.setItem(PARTICIPANT_ID_KEY, participantId);
  }
  return participantId;
};

export const getOrCreateSessionId = () => {
  let sessionId = localStorage.getItem(SESSION_ID_KEY);
  if (!sessionId) {
    sessionId = randomId('s');
    localStorage.setItem(SESSION_ID_KEY, sessionId);
  }
  return sessionId;
};

export const resetSessionId = () => {
  const nextSessionId = randomId('s');
  localStorage.setItem(SESSION_ID_KEY, nextSessionId);
  return nextSessionId;
};

export const getConditionLabel = (_level) => {
  return 'C1_Personalized';
};
