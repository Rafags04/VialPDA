import { checkPasswordRules } from '../models/validation.js';
import { esc } from './helpers.js';

export function passwordChecklistHtml(password, username = '', checklistId = 'pwd-rules') {
  const { rules } = checkPasswordRules(password, username);
  const items = [
    ['length', 'Mínimo 8 caracteres'],
    ['upper', 'Al menos 1 mayúscula (A–Z)'],
    ['lower', 'Al menos 1 minúscula (a–z)'],
    ['digit', 'Al menos 1 número (0–9)'],
    ['symbol', 'Al menos 1 símbolo (!@#$%...)'],
    ['noSpaces', 'Sin espacios en blanco'],
    ['noUsername', 'No contiene tu usuario']
  ];
  return `
    <ul class="pwd-rules-list" id="${esc(checklistId)}" aria-live="polite">
      ${items.map(([key, label]) => `
        <li class="pwd-rule ${rules[key] ? 'is-ok' : ''}" data-rule="${key}">
          <span class="pwd-rule-mark">${rules[key] ? '✓' : '·'}</span>
          <span>${esc(label)}</span>
        </li>
      `).join('')}
    </ul>
  `;
}

export function authView(model) {
  const state = model.state;
  const form = state.authForm;

  if (state.authStatus === 'checking') {
    return `
      <main class="auth-shell">
        <section class="auth-box">
          <div class="section-bar">COMPROBANDO SESIÓN</div>
          <div class="empty-row">Conectando con el servidor...</div>
        </section>
      </main>
    `;
  }

  if (state.authStatus === '2fa-recovery') {
    const codes = state.newRecoveryCodes || [];
    return `
      <main class="auth-shell">
        <section class="auth-box">
          <div class="section-bar">CÓDIGOS DE RECUPERACIÓN 2FA (UN SOLO USO)</div>
          <div class="auth-form">
            <p class="auth-note">
              Guarda estos 6 códigos en un lugar seguro. Si pierdes tu móvil o cambias de aplicación autenticadora, podrás entrar usando uno de ellos. Cada código solo sirve una vez.
            </p>
            <div class="recovery-grid">
              ${codes.map((c) => `<div class="recovery-code-item mono">${esc(c)}</div>`).join('')}
            </div>
            <div class="auth-actions auth-actions-col">
              <button type="button" class="t-btn" data-action="copy-recovery-codes">Copiar todos los códigos</button>
              <button type="button" class="t-btn t-btn-go t-btn-lg auth-submit" data-action="ack-recovery-codes">He guardado mis códigos · Entrar</button>
            </div>
          </div>
        </section>
      </main>
    `;
  }

  if (state.authStatus === '2fa-enroll' && state.pending2fa) {
    const setup = state.pending2fa.setup || {};
    const user = state.pending2fa.user || {};
    return `
      <main class="auth-shell">
        <section class="auth-box">
          <div class="section-bar">ACTIVAR VERIFICACIÓN EN 2 PASOS (2FA)</div>
          <form data-form="verify-2fa" class="auth-form">
            <p class="auth-note">
              Escanea este QR con <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong> o <strong>Authy</strong> para vincular la cuenta <strong>${esc(user.username || '')}</strong>.
            </p>
            ${setup.qrDataUri ? `
              <div class="qr-frame">
                <img src="${esc(setup.qrDataUri)}" alt="Código QR para app autenticadora" class="qr-image" />
              </div>
            ` : ''}
            ${setup.manualKey ? `
              <div class="secret-key-wrap">
                <span class="cell-label">CLAVE MANUAL (SI NO PUEDES ESCANEAR EL QR)</span>
                <div class="secret-key-box">
                  <code class="mono">${esc(setup.manualKey)}</code>
                  <button type="button" class="t-tag-btn" data-action="copy-totp-secret">Copiar</button>
                </div>
              </div>
            ` : ''}
            <div class="auth-fields mt-10">
              <label class="auth-field">
                <span class="cell-label">CÓDIGO DE 6 DÍGITOS DE LA APP *</span>
                <input
                  id="totp-code-input"
                  type="text"
                  class="bare-input framed-input otp-input mono"
                  data-totp-input="1"
                  data-input-kind="totp"
                  value="${esc(state.totpCode)}"
                  placeholder="000000"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  maxlength="6"
                  pattern="\\d{6}"
                  required
                />
              </label>
            </div>
            <div class="auth-actions auth-actions-col">
              <button type="submit" class="t-btn t-btn-go t-btn-lg auth-submit">Confirmar código y activar 2FA</button>
              <button type="button" class="t-btn" data-action="cancel-2fa">Cancelar y volver</button>
            </div>
          </form>
        </section>
      </main>
    `;
  }

  if (state.authStatus === '2fa-verify' && state.pending2fa) {
    const user = state.pending2fa.user || {};
    const useRecovery = Boolean(state.useRecoveryCode);
    return `
      <main class="auth-shell">
        <section class="auth-box">
          <div class="section-bar">CONFIRMAR IDENTIDAD · 2FA</div>
          <form data-form="verify-2fa" class="auth-form">
            <p class="auth-note">
              ${useRecovery
                ? `Introduce uno de tus códigos de recuperación de un solo uso para <strong>${esc(user.username || '')}</strong>.`
                : `Abre tu aplicación autenticadora e introduce el código temporal de 6 dígitos para <strong>${esc(user.username || '')}</strong>.`}
            </p>
            <div class="auth-fields">
              <label class="auth-field">
                <span class="cell-label">${useRecovery ? 'CÓDIGO DE RECUPERACIÓN (XXXX-XXXX) *' : 'CÓDIGO DE 6 DÍGITOS *'}</span>
                <input
                  id="totp-code-input"
                  type="text"
                  class="bare-input framed-input otp-input mono"
                  data-totp-input="1"
                  data-input-kind="${useRecovery ? 'recoveryCode' : 'totp'}"
                  value="${esc(state.totpCode)}"
                  placeholder="${useRecovery ? 'ABCD-EFGH' : '000000'}"
                  inputmode="${useRecovery ? 'text' : 'numeric'}"
                  autocomplete="one-time-code"
                  maxlength="${useRecovery ? '9' : '6'}"
                  required
                />
              </label>
            </div>
            <div class="auth-actions auth-actions-col">
              <button type="submit" class="t-btn t-btn-primary t-btn-lg auth-submit">Verificar y entrar</button>
              <button type="button" class="t-btn" data-action="toggle-recovery-mode">
                ${useRecovery ? 'Usar código de 6 dígitos de la app' : '¿Sin acceso a la app? Usar código de recuperación'}
              </button>
              <button type="button" class="t-btn" data-action="cancel-2fa">Cambiar de usuario</button>
            </div>
          </form>
        </section>
      </main>
    `;
  }

  if (state.authStatus === 'setup') {
    return `
      <main class="auth-shell">
        <section class="auth-box">
          <div class="section-bar">CONFIGURACIÓN INICIAL · CREAR ADMINISTRADOR</div>
          <form data-form="setup" class="auth-form">
            <p class="auth-note">
              No hay cuentas registradas todavía. Crea la cuenta principal de administrador. A continuación vincularás la verificación en dos pasos (2FA).
            </p>
            <div class="auth-fields">
              <label class="auth-field">
                <span class="cell-label">USUARIO DE ACCESO *</span>
                <input
                  type="text"
                  class="bare-input framed-input"
                  data-auth-field="username"
                  data-input-kind="username"
                  value="${esc(form.username)}"
                  placeholder="Ej.: admin"
                  autocomplete="username"
                  autocapitalize="none"
                  spellcheck="false"
                  maxlength="32"
                  required
                />
              </label>
              <label class="auth-field">
                <span class="cell-label">NOMBRE VISIBLE *</span>
                <input
                  type="text"
                  class="bare-input framed-input"
                  data-auth-field="displayName"
                  data-input-kind="personName"
                  value="${esc(form.displayName)}"
                  placeholder="Ej.: Dirección Autoescuela"
                  autocomplete="name"
                  maxlength="80"
                  required
                />
              </label>
              <label class="auth-field">
                <span class="cell-label">CONTRASEÑA SEGURA *</span>
                <input
                  type="password"
                  class="bare-input framed-input"
                  data-auth-field="password"
                  data-pwd-checklist="setup-pwd-rules"
                  data-pwd-user-source="authForm"
                  value="${esc(form.password)}"
                  autocomplete="new-password"
                  minlength="8"
                  maxlength="128"
                  required
                />
              </label>
              ${passwordChecklistHtml(form.password, form.username, 'setup-pwd-rules')}
              <label class="auth-field">
                <span class="cell-label">REPETIR CONTRASEÑA *</span>
                <input
                  type="password"
                  class="bare-input framed-input"
                  data-auth-field="confirmPassword"
                  value="${esc(form.confirmPassword)}"
                  autocomplete="new-password"
                  minlength="8"
                  maxlength="128"
                  required
                />
              </label>
            </div>
            <div class="auth-actions">
              <button type="submit" class="t-btn t-btn-go t-btn-lg auth-submit">Continuar y configurar 2FA</button>
            </div>
          </form>
        </section>
      </main>
    `;
  }

  return `
    <main class="auth-shell">
      <section class="auth-box">
        <div class="section-bar">ACCESO RESTRINGIDO · REGISTRO PERMISO B</div>
        <form data-form="login" class="auth-form">
          <p class="auth-note">
            Acceso exclusivo para profesores y personal autorizado con verificación en dos pasos (2FA).
          </p>
          <div class="auth-fields">
            <label class="auth-field">
              <span class="cell-label">USUARIO</span>
              <input
                id="login-username-input"
                type="text"
                class="bare-input framed-input"
                data-auth-field="username"
                data-input-kind="username"
                value="${esc(form.username)}"
                placeholder="Tu nombre de usuario"
                autocomplete="username"
                autocapitalize="none"
                spellcheck="false"
                maxlength="32"
                required
              />
            </label>
            <label class="auth-field">
              <span class="cell-label">CONTRASEÑA</span>
              <input
                type="password"
                class="bare-input framed-input"
                data-auth-field="password"
                value="${esc(form.password)}"
                autocomplete="current-password"
                maxlength="128"
                required
              />
            </label>
          </div>
          <div class="auth-actions">
            <button type="submit" class="t-btn t-btn-primary t-btn-lg auth-submit">Continuar</button>
          </div>
        </form>
      </section>
    </main>
  `;
}
