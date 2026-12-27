const KEY = 'cookie_consent';

function readConsent() {
  try {
    const status = JSON.parse(window.localStorage.getItem(KEY))?.status;
    return status === 'granted' || status === 'denied' ? status : null;
  } catch {
    return null;
  }
}

// A failed read or a refusal must not turn into a grant if storage comes back.
let choice = readConsent();
export const getConsent = () => choice;
export const hasConsent = () => choice === 'granted' && readConsent() === 'granted';

export function saveConsent(status) {
  choice = 'denied';
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ status, date: new Date().toISOString() }));
    if (readConsent() === status) {
      choice = status;
      return choice;
    }
  } catch {
    // Storage can be blocked or full even when reading worked at startup.
  }

  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Keep this page denied even if the browser prevents removing a stale grant.
  }
  return choice;
}
