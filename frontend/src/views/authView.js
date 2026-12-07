import { esc } from './helpers.js';

export function authView(model) {
  const state = model.state;
  const isSetup = state.authStatus === 'setup';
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

  if (isSetup) {
    return `
      <main class="auth-shell">
        <section class="auth-box">
          <div class="section-bar">CONFIGURACIÓN INICIAL · CREAR ADMINISTRADOR</div>
          <form data-form="setup" class="auth-form">
            <p class="auth-note">
              No hay cuentas registradas todavía. Crea la cuenta principal de administrador para proteger el acceso. A partir de este momento no existirá registro público.
            </p>
            <div class="auth-fields">
              <label class="auth-field">
                <span class="cell-label">USUARIO DE ACCESO *</span>
                <input
                  type="text"
                  class="bare-input framed-input"
                  data-auth-field="username"
                  value="${esc(form.username)}"
                  placeholder="Ej.: admin"
                  autocomplete="username"
                  autocapitalize="none"
                  spellcheck="false"
                  required
                />
              </label>
              <label class="auth-field">
                <span class="cell-label">NOMBRE VISIBLE *</span>
                <input
                  type="text"
                  class="bare-input framed-input"
                  data-auth-field="displayName"
                  value="${esc(form.displayName)}"
                  placeholder="Ej.: Dirección Autoescuela"
                  autocomplete="name"
                  required
                />
              </label>
              <label class="auth-field">
                <span class="cell-label">CONTRASEÑA (MÍN. 8 CARACTERES) *</span>
                <input
                  type="password"
                  class="bare-input framed-input"
                  data-auth-field="password"
                  value="${esc(form.password)}"
                  autocomplete="new-password"
                  minlength="8"
                  required
                />
              </label>
              <label class="auth-field">
                <span class="cell-label">REPETIR CONTRASEÑA *</span>
                <input
                  type="password"
                  class="bare-input framed-input"
                  data-auth-field="confirmPassword"
                  value="${esc(form.confirmPassword)}"
                  autocomplete="new-password"
                  minlength="8"
                  required
                />
              </label>
            </div>
            <div class="auth-actions">
              <button type="submit" class="t-btn t-btn-go t-btn-lg auth-submit">Crear administrador y entrar</button>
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
            Acceso exclusivo para profesores y personal autorizado. No existe registro público.
          </p>
          <div class="auth-fields">
            <label class="auth-field">
              <span class="cell-label">USUARIO</span>
              <input
                id="login-username-input"
                type="text"
                class="bare-input framed-input"
                data-auth-field="username"
                value="${esc(form.username)}"
                placeholder="Tu nombre de usuario"
                autocomplete="username"
                autocapitalize="none"
                spellcheck="false"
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
                required
              />
            </label>
          </div>
          <div class="auth-actions">
            <button type="submit" class="t-btn t-btn-primary t-btn-lg auth-submit">Entrar</button>
          </div>
        </form>
      </section>
    </main>
  `;
}
