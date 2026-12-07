import { formatDateEs } from '../models/validation.js';
import { passwordChecklistHtml } from './authView.js';
import { esc } from './helpers.js';

export function usersView(model) {
  const state = model.state;
  const me = state.currentUser;
  const isAdmin = me?.role === 'admin';
  const pwdDraft = state.passwordDraft;
  const newUser = state.newUserDraft;

  return `
    <main class="dgt-sheet">
      <section class="form-section">
        <div class="section-bar">MI CUENTA (${esc(me?.username || '')} · ${isAdmin ? 'ADMINISTRADOR' : 'PROFESOR'})</div>
        <form data-form="change-password">
          <div class="meta-grid">
            <div class="meta-cell">
              <label class="cell-label">CONTRASEÑA ACTUAL *</label>
              <input
                type="password"
                class="bare-input"
                data-pwd-field="currentPassword"
                value="${esc(pwdDraft.currentPassword)}"
                autocomplete="current-password"
                required
              />
            </div>
            <div class="meta-cell">
              <label class="cell-label">NUEVA CONTRASEÑA *</label>
              <input
                type="password"
                class="bare-input"
                data-pwd-field="newPassword"
                data-pwd-checklist="own-pwd-rules"
                data-pwd-user-source="currentUser"
                value="${esc(pwdDraft.newPassword)}"
                autocomplete="new-password"
                minlength="8"
                maxlength="128"
                required
              />
            </div>
            <div class="meta-cell">
              <label class="cell-label">CONFIRMAR NUEVA *</label>
              <input
                type="password"
                class="bare-input"
                data-pwd-field="confirmPassword"
                value="${esc(pwdDraft.confirmPassword)}"
                autocomplete="new-password"
                minlength="8"
                maxlength="128"
                required
              />
            </div>
            <div class="meta-cell meta-cell-full">
              ${passwordChecklistHtml(pwdDraft.newPassword, me?.username || '', 'own-pwd-rules')}
            </div>
          </div>
          <div class="form-action-bar">
            <button type="submit" class="t-btn t-btn-primary">Actualizar mi contraseña</button>
          </div>
        </form>
      </section>

      ${isAdmin ? `
        <section class="form-section">
          <div class="section-bar">CREAR ACCESO DE PROFESOR O ADMINISTRADOR</div>
          <form data-form="create-user">
            <div class="meta-grid">
              <div class="meta-cell">
                <label class="cell-label">USUARIO (MINÚSCULAS) *</label>
                <input
                  type="text"
                  class="bare-input"
                  data-new-user-field="username"
                  data-input-kind="username"
                  value="${esc(newUser.username)}"
                  placeholder="Ej.: profe.juan"
                  autocomplete="off"
                  autocapitalize="none"
                  spellcheck="false"
                  maxlength="32"
                  required
                />
              </div>
              <div class="meta-cell">
                <label class="cell-label">NOMBRE VISIBLE *</label>
                <input
                  type="text"
                  class="bare-input"
                  data-new-user-field="displayName"
                  data-input-kind="personName"
                  value="${esc(newUser.displayName)}"
                  placeholder="Ej.: Juan Martínez"
                  autocomplete="off"
                  maxlength="80"
                  required
                />
              </div>
              <div class="meta-cell">
                <label class="cell-label">CONTRASEÑA INICIAL *</label>
                <input
                  type="password"
                  class="bare-input"
                  data-new-user-field="password"
                  data-pwd-checklist="new-user-pwd-rules"
                  data-pwd-user-source="newUserDraft"
                  value="${esc(newUser.password)}"
                  autocomplete="new-password"
                  minlength="8"
                  maxlength="128"
                  required
                />
              </div>
              <div class="meta-cell meta-cell-full">
                ${passwordChecklistHtml(newUser.password, newUser.username, 'new-user-pwd-rules')}
              </div>
              <div class="meta-cell meta-cell-full">
                <label class="cell-label">PERFIL / PERMISOS</label>
                <div class="role-radio-row">
                  <label class="inline-check">
                    <input type="radio" name="new-user-role" data-new-user-field="role" value="teacher" ${newUser.role !== 'admin' ? 'checked' : ''} />
                    <span>Profesor (evalúa alumnos y exporta informes; no gestiona cuentas)</span>
                  </label>
                  <label class="inline-check">
                    <input type="radio" name="new-user-role" data-new-user-field="role" value="admin" ${newUser.role === 'admin' ? 'checked' : ''} />
                    <span>Administrador (acceso total y gestión de usuarios)</span>
                  </label>
                </div>
              </div>
            </div>
            <div class="form-action-bar">
              <button type="submit" class="t-btn t-btn-go">+ Crear cuenta autorizada</button>
            </div>
          </form>
        </section>

        <section class="form-section">
          <div class="section-bar">CUENTAS AUTORIZADAS (${state.users.length})</div>
          <div class="users-list">
            <div class="users-thead">
              <span>USUARIO</span>
              <span>NOMBRE</span>
              <span>ROL</span>
              <span>ESTADO</span>
              <span>ACCIONES</span>
            </div>
            ${state.users.map((u) => {
              const isSelf = u.id === me.id;
              const isEditingPwd = state.editingPasswordUserId === u.id;
              return `
                <div class="users-row">
                  <div class="user-ident mono">
                    <strong>${esc(u.username)}</strong>
                    <div class="user-created-sub">Alta: ${formatDateEs(u.createdAt)}</div>
                  </div>
                  <div class="user-display">${esc(u.displayName)} ${isSelf ? '<span class="open-flag">[TÚ]</span>' : ''}</div>
                  <div class="user-role-cell">
                    <span class="role-tag ${u.role === 'admin' ? 'is-admin' : ''}">${u.role === 'admin' ? 'ADMIN' : 'PROFESOR'}</span>
                    <span class="role-tag ${u.totpEnabled ? 'is-2fa-on' : 'is-2fa-off'}">${u.totpEnabled ? '2FA OK' : 'SIN 2FA'}</span>
                  </div>
                  <div class="user-status-cell">
                    <span class="verdict-tag ${u.active ? 'is-apto' : 'is-noapto'}">${u.active ? 'ACTIVO' : 'REVOCADO'}</span>
                  </div>
                  <div class="user-actions">
                    <button type="button" class="t-btn" data-action="open-reset-password" data-id="${esc(u.id)}">Cambiar clave</button>
                    ${u.totpEnabled ? `<button type="button" class="t-btn" data-action="reset-user-2fa" data-id="${esc(u.id)}">Reiniciar 2FA</button>` : ''}
                    ${!isSelf ? `
                      <button type="button" class="t-btn ${u.active ? 't-btn-warn' : 't-btn-go'}" data-action="toggle-user-active" data-id="${esc(u.id)}">
                        ${u.active ? 'Revocar' : 'Activar'}
                      </button>
                      <button type="button" class="t-btn t-btn-danger-text" data-action="delete-user" data-id="${esc(u.id)}">Eliminar</button>
                    ` : ''}
                  </div>
                  ${isEditingPwd ? `
                    <form data-form="admin-reset-password" data-id="${esc(u.id)}" class="user-reset-inline">
                      <input
                        type="password"
                        class="bare-input framed-input"
                        data-admin-reset-pwd="1"
                        value="${esc(state.adminResetPasswordValue)}"
                        placeholder="Nueva contraseña (8+ car., mayús, minús, núm, símbolo)..."
                        autocomplete="new-password"
                        minlength="8"
                        maxlength="128"
                        required
                      />
                      <button type="submit" class="t-btn t-btn-primary">Guardar clave</button>
                      <button type="button" class="t-btn" data-action="cancel-reset-password">Cancelar</button>
                    </form>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </section>
      ` : ''}
    </main>
  `;
}
