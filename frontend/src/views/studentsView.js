import { formatDateEs } from '../models/validation.js';
import { esc, normalise } from './helpers.js';

export function studentsRowsInnerHtml(model) {
  const state = model.state;
  const q = normalise(state.studentQuery).trim();
  const rows = state.students.filter((s) => {
    if (!q) return true;
    return normalise(`${s.name} ${s.phone} ${s.email} ${s.notes}`).includes(q);
  });

  if (!rows.length) {
    if (!state.students.length) {
      return `
        <div class="empty-stage">
          <strong>No hay alumnos registrados todavía</strong>
          <p>Pulsa «+ Nuevo alumno» para crear el primer alumno y comenzar a registrar sus exámenes prácticos.</p>
          <button type="button" class="t-btn t-btn-primary" data-action="open-new-student">+ Crear primer alumno</button>
        </div>
      `;
    }
    return `<div class="empty-row">Ningún alumno coincide con «${esc(state.studentQuery)}».</div>`;
  }

  return `
    <div class="student-directory">
      <div class="dir-thead">
        <span>ALUMNO / EXPEDIENTE</span>
        <span>EXÁMENES</span>
        <span>ÚLTIMO EXAMEN</span>
        <span>CALIFICACIÓN</span>
        <span></span>
      </div>
      ${rows.map((s) => {
        const latest = s.latestExam;
        const examCount = Number(s.examCount || 0);
        const hasDraft = Boolean(s.openDraftId);

        return `
          <div class="dir-row" data-action="view-student" data-id="${esc(s.id)}" role="button" tabindex="0">
            <div class="dir-main">
              <strong>
                ${esc(s.name)}
                ${hasDraft ? '<em class="open-flag">[EXAMEN EN CURSO]</em>' : ''}
              </strong>
              <small>${esc([s.phone, s.email, s.notes ? s.notes.slice(0, 55) : ''].filter(Boolean).join(' · ') || 'Sin datos de contacto')}</small>
            </div>
            <div class="dir-stat mono">
              <strong>${examCount}</strong> <span class="dir-mobile-label">exám.</span>
            </div>
            <div class="dir-date mono">
              ${latest ? formatDateEs(latest.date) : '<span class="text-muted">—</span>'}
            </div>
            <div class="dir-verdict">
              ${latest
                ? `<span class="verdict-tag ${latest.noApto ? 'is-noapto' : 'is-apto'}">${esc(latest.result)}</span>`
                : '<span class="text-muted">Sin evaluar</span>'}
            </div>
            <div class="dir-chevron" aria-hidden="true">Ver exámenes ›</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

export function studentsView(model) {
  const state = model.state;
  const draft = state.studentDraft;
  const openDraftSim = state.openDraftExam;
  const totalExams = state.students.reduce((sum, s) => sum + Number(s.examCount || 0), 0);
  const isAdmin = state.currentUser?.role === 'admin';

  return `
    <main class="dgt-sheet">
      ${isAdmin && state.showBackupsBar ? `
        <section class="form-section backups-drawer">
          <div class="section-bar">
            <span>COPIAS DE SEGURIDAD (BASE DE DATOS DEL SERVIDOR)</span>
            <button type="button" class="bar-toggle-btn" data-action="toggle-backups">Cerrar</button>
          </div>
          <div class="backup-bar">
            <span class="backup-note">
              ${state.students.length} alumno(s) y ${totalExams} examen(es) almacenados en el servidor. Exporta una copia JSON periódica de respaldo.
            </span>
            <div class="backup-buttons">
              <button type="button" class="t-btn t-btn-primary" data-action="export-all">Exportar todo (.json)</button>
              <label class="t-btn file-upload-btn" for="import-json-file">Importar copia (.json)</label>
              <input id="import-json-file" type="file" accept="application/json,.json" data-import="json" class="sr-only-input" />
            </div>
          </div>
        </section>
      ` : ''}

      ${openDraftSim ? `
        <div class="resume-banner">
          <div>
            <strong>Examen en curso sin cerrar:</strong> ${esc(openDraftSim.studentName || 'Alumno')} (${formatDateEs(openDraftSim.date)})
          </div>
          <button type="button" class="t-btn t-btn-primary" data-action="edit-simulation" data-id="${esc(openDraftSim.id)}">Continuar evaluación ›</button>
        </div>
      ` : ''}

      ${state.showNewStudentForm ? `
        <section class="form-section new-student-box">
          <div class="section-bar">ALTA DE NUEVO ALUMNO</div>
          <div class="meta-grid">
            <div class="meta-cell">
              <label class="cell-label" for="new-student-name">APELLIDOS Y NOMBRE *</label>
              <input id="new-student-name" type="text" class="bare-input" data-student-draft="name" data-input-kind="personName" value="${esc(draft.name)}" placeholder="Ej.: García López, María" maxlength="120" autocomplete="off" />
            </div>
            <div class="meta-cell">
              <label class="cell-label">TELÉFONO (SOLO NÚMEROS)</label>
              <input type="tel" class="bare-input" data-student-draft="phone" data-input-kind="phone" value="${esc(draft.phone)}" placeholder="600000000" inputmode="numeric" pattern="\\d{9,15}" maxlength="15" autocomplete="off" />
            </div>
            <div class="meta-cell">
              <label class="cell-label">CORREO ELECTRÓNICO</label>
              <input type="email" class="bare-input" data-student-draft="email" data-input-kind="email" value="${esc(draft.email)}" placeholder="Opcional (ej. alumno@correo.es)" inputmode="email" maxlength="120" autocomplete="off" />
            </div>
            <div class="meta-cell meta-cell-full">
              <label class="cell-label">OBSERVACIONES DEL ALUMNO</label>
              <textarea class="bare-textarea" rows="2" data-student-draft="notes" maxlength="4000" placeholder="Horario, tipo de cambio, anotaciones...">${esc(draft.notes)}</textarea>
            </div>
            <div class="meta-cell meta-cell-full">
              <div class="rgpd-notice-box">
                <label class="inline-check rgpd-check">
                  <input type="checkbox" data-student-draft="rgpdInformed" ${draft.rgpdInformed ? 'checked' : ''} />
                  <span><strong>Protección de datos (RGPD) *:</strong> Confirmo que el alumno ha sido informado de que sus datos y simulacros se tratarán exclusivamente para su evaluación práctica y seguimiento formativo, pudiendo ejercer sus derechos ARSULIPO en cualquier momento.</span>
                </label>
                <button type="button" class="legal-link-btn" data-action="open-legal" data-tab="privacidad">Ver Política de Privacidad completa</button>
              </div>
            </div>
          </div>
          <div class="form-action-bar">
            <button type="button" class="t-btn" data-action="toggle-new-student">Cancelar</button>
            <button type="button" class="t-btn" data-action="create-student">Guardar alumno</button>
            <button type="button" class="t-btn t-btn-go" data-action="create-student-and-exam">Guardar y empezar examen</button>
          </div>
        </section>
      ` : ''}

      <section class="form-section">
        <div class="section-bar">
          <span>SELECCIONA UN ALUMNO (${state.students.length})</span>
        </div>
        ${state.students.length > 0 ? `
          <div class="filter-toolbar">
            <div class="filter-search filter-search-full">
              <input id="student-search-input" type="search" data-search="students" value="${esc(state.studentQuery)}" placeholder="Buscar alumno por nombre o teléfono..." autocomplete="off" />
              <button type="button" class="clear-x" data-action="clear-student-query" aria-label="Limpiar búsqueda" ${state.studentQuery ? '' : 'hidden'}>×</button>
            </div>
          </div>
        ` : ''}

        <div id="student-results-container">
          ${studentsRowsInnerHtml(model)}
        </div>
      </section>
    </main>
  `;
}
