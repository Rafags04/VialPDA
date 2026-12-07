import { evaluateSimulation } from '../models/rules.js';
import { formatDateEs } from '../models/validation.js';
import { effectiveElapsed, esc, formatPlainClock } from './helpers.js';

const canNativeShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';

function studentExamRowHtml(sim, examNumber, busyExamId) {
  const res = evaluateSimulation(sim.faults || []);
  const durationMs = effectiveElapsed(sim.timers?.exam);
  const isDraft = sim.status !== 'finalized';
  const isBusy = busyExamId === sim.id;

  return `
    <article class="exam-record ${isDraft ? 'is-draft' : ''}">
      <div class="exam-record-top">
        <div class="exam-record-title">
          <span class="exam-num mono">#${String(examNumber).padStart(2, '0')}</span>
          <strong class="mono">${formatDateEs(sim.date)}</strong>
          ${sim.zone ? `<span class="exam-zone">· ${esc(sim.zone)}</span>` : ''}
          ${isDraft ? '<span class="draft-badge">EN CURSO</span>' : ''}
        </div>
        <span class="verdict-tag ${res.noApto ? 'is-noapto' : 'is-apto'}">${res.result}</span>
      </div>

      <div class="exam-record-metrics">
        <span class="metric-chip metric-L"><b>${res.L}</b> Leves</span>
        <span class="metric-chip metric-D"><b>${res.D}</b> Defic.</span>
        <span class="metric-chip metric-E"><b>${res.E}</b> Elimin.</span>
        ${durationMs > 0 ? `<span class="metric-chip mono">Tiempo: ${esc(formatPlainClock(durationMs))}</span>` : ''}
        ${sim.vehicle ? `<span class="metric-chip">Vehículo: ${esc(sim.vehicle)}</span>` : ''}
      </div>

      ${res.reasons.length ? `<p class="exam-record-reason">Causa No Apto: ${esc(res.reasons.join(' · '))}</p>` : ''}
      ${sim.generalNotes ? `<p class="exam-record-notes">${esc(sim.generalNotes)}</p>` : ''}

      <div class="exam-record-actions">
        <div class="export-group">
          <button type="button" class="t-btn t-btn-primary" data-action="pdf-exam" data-id="${esc(sim.id)}" ${isBusy ? 'disabled' : ''}>
            ${isBusy ? 'Generando...' : 'Descargar PDF'}
          </button>
          ${canNativeShareFiles ? `
            <button type="button" class="t-btn" data-action="share-pdf-exam" data-id="${esc(sim.id)}" ${isBusy ? 'disabled' : ''}>
              Compartir PDF
            </button>
          ` : ''}
          <button type="button" class="t-btn" data-action="open-acta" data-id="${esc(sim.id)}">Ver acta / Imprimir</button>
          <button type="button" class="t-btn" data-action="csv-exam" data-id="${esc(sim.id)}">CSV</button>
        </div>

        <div class="manage-group">
          <button type="button" class="t-btn ${isDraft ? 't-btn-go' : ''}" data-action="edit-simulation" data-id="${esc(sim.id)}">
            ${isDraft ? 'Continuar evaluación' : 'Editar'}
          </button>
          <button type="button" class="t-btn t-btn-danger-text" data-action="delete" data-id="${esc(sim.id)}">Borrar</button>
        </div>
      </div>
    </article>
  `;
}

export function studentDetailView(model) {
  const state = model.state;
  const student = state.selectedStudent;

  if (!student) {
    return `
      <main class="dgt-sheet">
        <div class="empty-stage">
          <strong>Alumno no seleccionado</strong>
          <button type="button" class="t-btn t-btn-primary" data-action="go-students">Ir a la lista de alumnos</button>
        </div>
      </main>
    `;
  }

  const exams = state.studentExams || [];
  const finalizedCount = exams.filter((e) => e.status === 'finalized').length;
  const aptosCount = exams.filter((e) => !evaluateSimulation(e.faults || []).noApto).length;

  return `
    <main class="dgt-sheet">
      <section class="form-section">
        <div class="student-summary-strip">
          <div class="student-summary-info">
            <div class="student-summary-top">
              <h2 id="student-detail-name">${esc(student.name)}</h2>
              <button type="button" class="t-tag-btn" data-action="toggle-student-edit">
                ${state.showStudentEdit ? 'Ocultar ficha ▴' : 'Editar datos ▾'}
              </button>
            </div>
            <p class="student-summary-meta" id="student-detail-meta">
              ${esc([student.phone, student.email].filter(Boolean).join(' · ') || 'Sin teléfono / email')}
              · <strong>${exams.length}</strong> ${exams.length === 1 ? 'examen' : 'exámenes'}
              ${exams.length > 0 ? `(${aptosCount} apto${aptosCount === 1 ? '' : 's'} / ${exams.length - aptosCount} no apto${exams.length - aptosCount === 1 ? '' : 's'})` : ''}
            </p>
            <div class="rgpd-status-row">
              ${student.rgpdInformedAt
                ? `<span class="rgpd-badge is-ok">RGPD informado el ${formatDateEs(student.rgpdInformedAt)}</span>`
                : `<span class="rgpd-badge is-pending">Sin registro de información RGPD</span> <button type="button" class="t-tag-btn" data-action="mark-student-rgpd" data-id="${esc(student.id)}">Registrar información RGPD</button>`}
            </div>
            ${student.notes && !state.showStudentEdit ? `<p class="student-notes-preview">${esc(student.notes)}</p>` : ''}
          </div>
          <div class="student-summary-cta">
            <button type="button" class="t-btn t-btn-go t-btn-lg" data-action="new-exam-student" data-id="${esc(student.id)}">
              + Nuevo examen
            </button>
          </div>
        </div>

        ${state.showStudentEdit ? `
          <div class="student-edit-drawer">
            <div class="meta-grid">
              <div class="meta-cell">
                <label class="cell-label">APELLIDOS Y NOMBRE *</label>
                <input type="text" class="bare-input" data-student-field="name" data-input-kind="personName" data-id="${esc(student.id)}" value="${esc(student.name)}" maxlength="120" autocomplete="off" />
              </div>
              <div class="meta-cell">
                <label class="cell-label">TELÉFONO (SOLO NÚMEROS)</label>
                <input type="tel" class="bare-input" data-student-field="phone" data-input-kind="phone" data-id="${esc(student.id)}" value="${esc(student.phone)}" inputmode="numeric" pattern="\\d{9,15}" maxlength="15" autocomplete="off" />
              </div>
              <div class="meta-cell">
                <label class="cell-label">CORREO ELECTRÓNICO</label>
                <input type="email" class="bare-input" data-student-field="email" data-input-kind="email" data-id="${esc(student.id)}" value="${esc(student.email)}" inputmode="email" maxlength="120" autocomplete="off" />
              </div>
              <div class="meta-cell meta-cell-full">
                <label class="cell-label">NOTAS DEL ALUMNO</label>
                <textarea class="bare-textarea" rows="2" data-student-field="notes" data-id="${esc(student.id)}" maxlength="4000" placeholder="Observaciones del alumno...">${esc(student.notes)}</textarea>
              </div>
            </div>
            <div class="form-action-bar form-action-between">
              <button type="button" class="t-btn t-btn-danger-text" data-action="delete-student" data-id="${esc(student.id)}">Supresión definitiva (RGPD)</button>
              <button type="button" class="t-btn" data-action="toggle-student-edit">Listo</button>
            </div>
          </div>
        ` : ''}
      </section>

      <section class="form-section">
        <div class="section-bar">
          <span>EXÁMENES REALIZADOS POR EL ALUMNO (${exams.length}${finalizedCount < exams.length ? ` · ${exams.length - finalizedCount} en curso` : ''})</span>
          <button type="button" class="bar-toggle-btn" data-action="export-student-json" data-id="${esc(student.id)}">Portabilidad RGPD (.json)</button>
        </div>

        ${exams.length ? `
          <div class="exams-list">
            ${exams.map((sim, idx) => studentExamRowHtml(sim, exams.length - idx, state.busyExamId)).join('')}
          </div>
        ` : `
          <div class="empty-stage">
            <strong>Este alumno aún no tiene exámenes registrados</strong>
            <p>Pulsa «+ Nuevo examen» para abrir la hoja de calificación, evaluar su circulación y guardarla aquí.</p>
            <button type="button" class="t-btn t-btn-go" data-action="new-exam-student" data-id="${esc(student.id)}">+ Iniciar primer examen</button>
          </div>
        `}
      </section>
    </main>
  `;
}
