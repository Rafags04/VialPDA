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

        <section class="form-section">
          <div class="section-bar">VEHÍCULOS Y ZONAS HABITUALES (ATAJOS EN EXAMEN)</div>
          <form data-form="save-presets">
            <div class="meta-grid meta-grid-2">
              <div class="meta-cell">
                <label class="cell-label">MATRÍCULAS / VEHÍCULOS (UNO POR LÍNEA)</label>
                <textarea class="bare-textarea mono" rows="3" data-presets-field="vehiclesText" maxlength="1000" placeholder="1234-MNP&#10;5678-KLM">${esc(state.presetsDraft?.vehiclesText || '')}</textarea>
              </div>
              <div class="meta-cell">
                <label class="cell-label">ZONAS / RECORRIDOS HABITUALES (UNO POR LÍNEA)</label>
                <textarea class="bare-textarea" rows="3" data-presets-field="zonesText" maxlength="2000" placeholder="Centro exámenes&#10;Zona Norte / Glorietas">${esc(state.presetsDraft?.zonesText || '')}</textarea>
              </div>
            </div>
            <div class="form-action-bar">
              <button type="submit" class="t-btn t-btn-primary">Guardar atajos de examen</button>
            </div>
          </form>
        </section>

        <section class="form-section">
          <div class="section-bar">PROTECCIÓN DE DATOS (RGPD) Y AVISO LEGAL</div>
          <form data-form="save-legal-config">
            <div class="meta-grid">
              <div class="meta-cell">
                <label class="cell-label">TITULAR / RAZÓN SOCIAL *</label>
                <input type="text" class="bare-input" data-legal-field="entityName" value="${esc(state.legalDraft?.entityName || '')}" maxlength="160" required autocomplete="off" />
              </div>
              <div class="meta-cell">
                <label class="cell-label">NIF / CIF</label>
                <input type="text" class="bare-input" data-legal-field="nif" value="${esc(state.legalDraft?.nif || '')}" maxlength="32" autocomplete="off" />
              </div>
              <div class="meta-cell">
                <label class="cell-label">EMAIL DE CONTACTO RGPD</label>
                <input type="email" class="bare-input" data-legal-field="email" data-input-kind="email" value="${esc(state.legalDraft?.email || '')}" maxlength="120" inputmode="email" placeholder="privacidad@autoescuela.es" autocomplete="off" />
              </div>
              <div class="meta-cell meta-cell-span2">
                <label class="cell-label">DOMICILIO SOCIAL</label>
                <input type="text" class="bare-input" data-legal-field="address" value="${esc(state.legalDraft?.address || '')}" maxlength="240" autocomplete="off" />
              </div>
              <div class="meta-cell">
                <label class="cell-label">PLAZO CONSERVACIÓN (MESES, 1–120) *</label>
                <input type="number" min="1" max="120" class="bare-input mono" data-legal-field="retentionMonths" value="${esc(state.legalDraft?.retentionMonths ?? 24)}" required />
              </div>
              <div class="meta-cell meta-cell-full">
                <label class="cell-label">DELEGADO / CONTACTO DE PROTECCIÓN DE DATOS (OPCIONAL)</label>
                <input type="text" class="bare-input" data-legal-field="dpoContact" value="${esc(state.legalDraft?.dpoContact || '')}" maxlength="160" placeholder="Opcional (nombre o correo del DPD)" autocomplete="off" />
              </div>
            </div>
            <div class="form-action-bar">
              <button type="submit" class="t-btn t-btn-primary">Guardar configuración RGPD</button>
            </div>
          </form>
          ${state.retentionSummary ? `
            <div class="rgpd-retention-bar">
              <div>
                <strong>Control de conservación (Art. 5.1.e RGPD):</strong>
                ${state.retentionSummary.expiredStudentsCount > 0
                  ? `${state.retentionSummary.expiredStudentsCount} expediente(s) sin actividad desde antes del ${formatDateEs(state.retentionSummary.cutoffDate)} superan los ${state.retentionSummary.retentionMonths} meses.`
                  : `Todos los expedientes (${state.retentionSummary.totalStudentsCount}) están dentro del plazo de conservación de ${state.retentionSummary.retentionMonths} mes(es) (corte: ${formatDateEs(state.retentionSummary.cutoffDate)}).`}
              </div>
              ${state.retentionSummary.expiredStudentsCount > 0 ? `
                <button type="button" class="t-btn t-btn-warn" data-action="purge-expired-students">
                  Purgar ${state.retentionSummary.expiredStudentsCount} expediente(s) vencido(s)
                </button>
              ` : ''}
            </div>
          ` : ''}
        </section>
      ` : ''}
    </main>
  `;
}
