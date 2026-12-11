import { evaluateSimulation, levelName } from '../models/rules.js';
import { formatDateEs } from '../models/validation.js';
import { effectiveElapsed, effectiveRemaining, esc, formatClock, severityBox } from './helpers.js';

const canNativeShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';

export function actaView(model) {
  const sim = model.state.current;
  if (!sim) return '';

  const res = evaluateSimulation(sim.faults || []);
  const timers = sim.timers;
  const records = timers.parking?.records || [];
  const isBusy = model.state.busyExamId === sim.id;
  const catalogById = model.state.catalogById;

  return `
    <main class="dgt-sheet acta-sheet">
      <div class="acta-toolbar no-print">
        <button type="button" class="t-btn" data-action="edit-simulation" data-id="${esc(sim.id)}">Editar evaluación</button>
        <div class="acta-toolbar-right">
          <button type="button" class="t-btn t-btn-primary" data-action="pdf-exam" data-id="${esc(sim.id)}" ${isBusy ? 'disabled' : ''}>
            ${isBusy ? 'Generando...' : 'Descargar PDF'}
          </button>
          ${canNativeShareFiles ? `<button type="button" class="t-btn" data-action="share-pdf-exam" data-id="${esc(sim.id)}" ${isBusy ? 'disabled' : ''}>Compartir PDF</button>` : ''}
          <button type="button" class="t-btn" data-action="csv-exam" data-id="${esc(sim.id)}">Exportar CSV</button>
          <button type="button" class="t-btn" data-action="json-exam" data-id="${esc(sim.id)}">Exportar JSON</button>
          <button type="button" class="t-btn t-btn-wa" data-action="whatsapp-exam" data-id="${esc(sim.id)}">WhatsApp</button>
          <button type="button" class="t-btn" data-action="print">Imprimir</button>
        </div>
      </div>

      <section class="official-form">
        <div class="official-title-band">
          <div>
            <strong>ACTA DE EVALUACIÓN · PRUEBA PRÁCTICA DE CIRCULACIÓN</strong>
            <span>VIALPDA · PERMISO DE CONDUCCIÓN CLASE B</span>
          </div>
          <span class="official-state-tag">${sim.status === 'finalized' ? 'FINALIZADO' : 'EN CURSO'}</span>
        </div>

        <div class="official-grid">
          <div class="off-cell off-span-2">
            <span class="cell-label">ASPIRANTE</span>
            <strong>${esc(sim.studentName || '—')}</strong>
          </div>
          <div class="off-cell">
            <span class="cell-label">FECHA</span>
            <strong class="mono">${formatDateEs(sim.date, '—')}</strong>
          </div>
          <div class="off-cell">
            <span class="cell-label">ZONA / RECORRIDO</span>
            <strong>${esc(sim.zone || '—')}</strong>
          </div>
          <div class="off-cell">
            <span class="cell-label">VEHÍCULO</span>
            <strong class="mono">${esc(sim.vehicle || '—')}</strong>
          </div>
          <div class="off-cell">
            <span class="cell-label">EVALUADOR / PROFESOR</span>
            <strong>${esc(sim.teacher || '—')}</strong>
          </div>
        </div>

        <div class="official-score-band">
          <div class="off-score-cell">
            <span class="cell-label">FALTAS LEVES (L)</span>
            <strong class="mono">${res.L}</strong>
          </div>
          <div class="off-score-cell">
            <span class="cell-label">DEFICIENTES (D)</span>
            <strong class="mono">${res.D}</strong>
          </div>
          <div class="off-score-cell">
            <span class="cell-label">ELIMINATORIAS (E)</span>
            <strong class="mono">${res.E}</strong>
          </div>
          <div class="off-score-cell">
            <span class="cell-label">TOTAL FALTAS</span>
            <strong class="mono">${res.total}</strong>
          </div>
          <div class="off-score-cell off-verdict-cell ${res.noApto ? 'is-noapto' : 'is-apto'}">
            <span class="cell-label">CALIFICACIÓN</span>
            <strong>${res.result}</strong>
          </div>
        </div>

        ${res.reasons.length ? `
          <div class="official-cause">
            <strong>MOTIVO DE NO APTO:</strong> ${esc(res.reasons.join(' · '))}.
          </div>
        ` : ''}

        <div class="section-bar">TIEMPOS REGISTRADOS</div>
        <div class="official-times-grid">
          <div class="off-cell">
            <span class="cell-label">DURACIÓN CIRCULACIÓN</span>
            <strong class="mono">${formatClock(effectiveElapsed(timers.exam))}</strong>
          </div>
          <div class="off-cell">
            <span class="cell-label">${esc((timers.parking?.label || 'MANIOBRA').toUpperCase())}</span>
            <strong class="mono">${formatClock(effectiveElapsed(timers.parking))}</strong>
          </div>
          <div class="off-cell">
            <span class="cell-label">CUENTA ATRÁS RESTANTE</span>
            <strong class="mono">${formatClock(effectiveRemaining(timers.countdown))}</strong>
          </div>
        </div>
        ${records.length ? `
          <div class="official-sublist">
            ${records.map((r) => `<div class="off-subrow"><span>${esc(r.label || 'Maniobra')}</span><strong class="mono">${formatClock(r.elapsedMs)}</strong></div>`).join('')}
          </div>
        ` : ''}

        <div class="section-bar">DESGLOSE DE FALTAS CALIFICADAS (${sim.faults.length})</div>
        ${sim.faults.length ? `
          <div class="official-faults-table">
            <div class="off-fault-thead">
              <span>Nº</span>
              <span>CÓD.</span>
              <span>TIPO</span>
              <span>DESCRIPCIÓN DEL CRITERIO / OBSERVACIONES</span>
            </div>
            ${sim.faults.map((f, idx) => {
              const cat = f.faultId != null ? catalogById.get(f.faultId) : null;
              const data = cat || f.snapshot || f;
              const tipo = data.tipo || f.tipo || 'L';
              const code = cat?.code || '—';
              return `
                <div class="off-fault-trow off-fault-trow-4">
                  <span class="mono text-muted">${idx + 1}</span>
                  <span class="mono">${esc(code)}</span>
                  <span>${severityBox(tipo)}</span>
                  <div class="off-fault-desc">
                    <strong>${esc(data.falta || 'Falta')}</strong>
                    <span>${esc(data.bloque || '')} (${esc(levelName(tipo))})</span>
                    ${f.note ? `<div class="off-fault-note">Observación: ${esc(f.note)}</div>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : '<div class="empty-row">Sin faltas imputadas en la presente prueba.</div>'}

        <div class="section-bar">OBSERVACIONES GENERALES</div>
        <div class="official-notes-box">
          ${sim.generalNotes ? esc(sim.generalNotes) : '<span class="text-muted">Sin observaciones adicionales.</span>'}
        </div>
      </section>
    </main>
  `;
}
