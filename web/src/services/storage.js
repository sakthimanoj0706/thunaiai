const STORAGE_KEY = 'thunai-parent-contact-v1';

/** Only setup details are persisted. Conversation text/audio is never stored. */
export function loadProfile() {
  if (typeof window === 'undefined') return { parentName: '', contactName: '', whatsapp: '' };
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved ? { ...{ parentName: '', contactName: '', whatsapp: '' }, ...JSON.parse(saved) } : {
      parentName: '', contactName: '', whatsapp: '',
    };
  } catch {
    return { parentName: '', contactName: '', whatsapp: '' };
  }
}

export function saveProfile(profile) {
  const safeProfile = {
    parentName: String(profile.parentName || '').trim().slice(0, 60),
    contactName: String(profile.contactName || '').trim().slice(0, 60),
    whatsapp: String(profile.whatsapp || '').trim(),
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safeProfile));
  return safeProfile;
}

export function clearProfile() {
  window.localStorage.removeItem(STORAGE_KEY);
}

export function isValidPhone(value) {
  return /^\+?[1-9]\d{7,14}$/.test(String(value || '').replace(/[\s()-]/g, ''));
}

export function phoneDigits(value) {
  return String(value || '').replace(/\D/g, '');
}
