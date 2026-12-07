import { levelName } from '../models/rules.js';
import { effectiveElapsedMs, effectiveRemainingMs, normaliseText } from '../models/appModel.js';

export const DEFAULT_COUNTDOWN_MINUTES = 25;

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  })[char]);
}

export function normalise(value) {
  return normaliseText(value);
}

export function effectiveElapsed(timer) {
  return effectiveElapsedMs(timer);
}

export function effectiveRemaining(timer) {
  return effectiveRemainingMs(timer);
}

export function formatClock(ms, { showTenths = true } = {}) {
  const safe = Math.max(0, Math.floor(Number(ms || 0)));
  const tenths = Math.floor((safe % 1000) / 100);
  const totalSeconds = Math.floor(safe / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  const ss = String(seconds).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const base = hours > 0 ? `${String(hours).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
  if (!showTenths) return esc(base);
  return `${esc(base)}<span class="t-tenths">.${tenths}</span>`;
}

export function formatPlainClock(ms) {
  const safe = Math.max(0, Math.floor(Number(ms || 0)));
  const totalSeconds = Math.floor(safe / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  const ss = String(seconds).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function countdownMinutes(timer) {
  return Math.max(1, Math.round(Number(timer?.durationMs || DEFAULT_COUNTDOWN_MINUTES * 60 * 1000) / 60000));
}

export function severityBox(tipo) {
  const safe = ['L', 'D', 'E'].includes(tipo) ? tipo : 'L';
  return `<span class="sev-box sev-${safe}" title="Falta ${esc(levelName(safe))}">${safe}</span>`;
}

export function alertBannerHtml(userAlert) {
  if (!userAlert) return '';
  return `
    <div class="dgt-alert" role="alert" aria-live="assertive">
      <div class="dgt-alert-text">
        <strong>${esc(userAlert.title)}:</strong> ${esc(userAlert.message)}
        ${userAlert.code ? `<span class="dgt-code">[${esc(userAlert.code)}]</span>` : ''}
      </div>
      <button type="button" class="t-btn" data-action="clear-alert">Cerrar</button>
    </div>
  `;
}

export function toastHtml(toast) {
  return toast ? `<div class="dgt-toast" role="status">${esc(toast)}</div>` : '';
}
