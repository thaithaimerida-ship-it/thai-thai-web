let initialized = false;

const hasConsent = () => {
  if (typeof window === 'undefined') return false;
  try {
    return JSON.parse(window.localStorage.getItem('cookie_consent'))?.status === 'granted';
  } catch {
    return false;
  }
};

export const initializeMetaPixel = () => {
  if (!hasConsent()) return false;
  if (initialized) return true;
  if (typeof window.fbq !== 'function') {
    const fbq = function () {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
      else fbq.queue.push(arguments);
    };
    fbq.queue = [];
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    window.fbq = fbq;
    if (!window._fbq) window._fbq = fbq;
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(script);
  }
  window.fbq('consent', 'grant');
  window.fbq('init', '954002880938547');
  window.fbq('track', 'PageView');
  initialized = true;
  return true;
};

export const revokeMetaConsent = () => {
  if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
    window.fbq('consent', 'revoke');
  }
};

export const fbqTrack = (event, params = {}) => {
  if (hasConsent() && initializeMetaPixel()) window.fbq('track', event, params);
};

export const fbqTrackCustom = (event, params = {}) => {
  if (hasConsent() && initializeMetaPixel()) window.fbq('trackCustom', event, params);
};
