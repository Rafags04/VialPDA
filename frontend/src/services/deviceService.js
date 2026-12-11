const WAKE_LOCK_STORAGE_KEY = 'simulador_pda_wake_lock';
const COOKIE_NOTICE_STORAGE_KEY = 'simulador_pda_cookie_notice_v1';
const THEME_STORAGE_KEY = 'simulador_pda_theme';

let wakeLockSentinel = null;

export function getStoredTheme() {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function setStoredTheme(theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme === 'dark' ? 'dark' : 'light');
  } catch {
    // Modo privado o almacenamiento deshabilitado
  }
}

export function applyThemeToDocument(theme) {
  if (typeof document === 'undefined') return;
  const resolved = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolved === 'dark' ? '#0d1420' : '#172b4d');
  }
}

export function isCookieNoticeDismissed() {
  try {
    return window.localStorage.getItem(COOKIE_NOTICE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissCookieNotice() {
  try {
    window.localStorage.setItem(COOKIE_NOTICE_STORAGE_KEY, '1');
  } catch {
    // Modo privado o almacenamiento deshabilitado
  }
}

export function getStoredWakeLockPreference() {
  try {
    return window.localStorage.getItem(WAKE_LOCK_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setStoredWakeLockPreference(enabled) {
  try {
    window.localStorage.setItem(WAKE_LOCK_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Modo privado o almacenamiento deshabilitado
  }
}

export function playCountdownAlert() {
  try {
    if (navigator.vibrate) navigator.vibrate([220, 100, 220, 100, 320]);
  } catch {
    // Sin soporte de vibración
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const beep = (startOffset, freq, duration) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + duration + 0.02);
    };
    beep(0, 880, 0.16);
    beep(0.22, 880, 0.16);
    beep(0.44, 1046, 0.25);
    window.setTimeout(() => ctx.close().catch(() => {}), 1000);
  } catch {
    // Audio bloqueado
  }
}

export async function syncWakeLock({ enabled, active }) {
  if (!('wakeLock' in navigator)) return;
  const shouldHold = Boolean(enabled && active && document.visibilityState === 'visible');
  try {
    if (shouldHold && !wakeLockSentinel) {
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel = sentinel;
      sentinel.addEventListener('release', () => {
        if (wakeLockSentinel === sentinel) wakeLockSentinel = null;
      });
    } else if (!shouldHold && wakeLockSentinel) {
      await wakeLockSentinel.release();
      wakeLockSentinel = null;
    }
  } catch {
    // Ignorar rechazo de wakeLock
  }
}

export async function initServiceWorker() {
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      reg.update().catch(() => {});
    } catch (error) {
      console.warn('Service worker no registrado', error);
    }
  }
}
