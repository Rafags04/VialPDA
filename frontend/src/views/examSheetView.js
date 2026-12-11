import { levelName } from '../models/rules.js';
import { countdownMinutes, effectiveElapsed, effectiveRemaining, esc, formatClock, normalise, severityBox } from './helpers.js';

export function timerButtonsHtml(model, key) {
  const timer = model.state.current?.timers?.[key];
  if (!timer) return '';

  if (key === 'exam') {
    const elapsed = effectiveElapsed(timer);
    if (timer.running) {
      return `
        <button type="button" class="t-btn t-btn-warn" data-action="timer-pause" data-timer="exam">Parar</button>
        <button type="button" class="t-btn" data-action="timer-reset" data-timer="exam">Cero</button>`;
    }
    return `
      <button type="button" class="t-btn t-btn-go" data-action="timer-start" data-timer="exam">${elapsed > 0 ? 'Seguir' : 'Iniciar'}</button>
      ${elapsed > 0 ? '<button type="button" class="t-btn" data-action="timer-reset" data-timer="exam">Cero</button>' : ''}`;
  }

  if (key === 'parking') {
    const elapsed = effectiveElapsed(timer);
    if (timer.running) {
      return `
        <button type="button" class="t-btn t-btn-primary" data-action="timer-save-record">Anotar</button>
        <button type="button" class="t-btn t-btn-warn" data-action="timer-pause" data-timer="parking">Parar</button>
        <button type="button" class="t-btn" data-action="timer-reset" data-timer="parking">Cero</button>`;
    }
    return `
      ${elapsed > 0 ? '<button type="button" class="t-btn t-btn-primary" data-action="timer-save-record">Anotar</button>' : ''}
      <button type="button" class="t-btn t-btn-go" data-action="timer-start" data-timer="parking">${elapsed > 0 ? 'Seguir' : 'Iniciar'}</button>
      ${elapsed > 0 ? '<button type="button" class="t-btn" data-action="timer-reset" data-timer="parking">Cero</button>' : ''}`;
  }

  if (key === 'countdown') {
    const rem = effectiveRemaining(timer);
    const done = rem <= 0 && !timer.running;
    if (timer.running) {
      return `
        <button type="button" class="t-btn t-btn-warn" data-action="countdown-pause">Parar</button>
        <button type="button" class="t-btn" data-action="countdown-reset">Reiniciar</button>`;
    }
    if (done) {
      return '<button type="button" class="t-btn t-btn-primary" data-action="countdown-reset">Restablecer</button>';
    }
    return `
      <button type="button" class="t-btn t-btn-go" data-action="countdown-start">${rem < timer.durationMs ? 'Seguir' : 'Iniciar'}</button>
      ${rem < timer.durationMs ? '<button type="button" class="t-btn" data-action="countdown-reset">Reiniciar</button>' : ''}`;
  }

  return '';
}

function timersDrawerHtml(model) {
  const state = model.state;
  if (!state.showTimersDrawer || !state.current) return '';
  const { exam, parking, countdown } = state.current.timers;
  const countdownDone = effectiveRemaining(countdown) <= 0 && !countdown.running;
  const wakeSupported = 'wakeLock' in navigator;

  return `
    <section class="form-section timers-drawer no-print">
      <div class="section-bar">
        <span>CONTROL DE TIEMPOS DE PRUEBA</span>
        ${wakeSupported ? `
          <label class="inline-check">
            <input type="checkbox" data-toggle="wake-lock" ${state.wakeLockEnabled ? 'checked' : ''} />
            <span>No apagar pantalla</span>
          </label>
        ` : ''}
      </div>

      <div class="timers-table">
        <div class="timer-cell">
          <div class="timer-cell-head">
            <span class="cell-label">1. CIRCULACIÓN GENERAL</span>
            <span class="cell-state" data-timer-status="exam">${exam.running ? 'EN MARCHA' : effectiveElapsed(exam) > 0 ? 'PAUSADO' : 'PARADO'}</span>
          </div>
          <div class="timer-cell-body">
            <div class="lcd-box" data-timer-display="elapsed:exam">${formatClock(effectiveElapsed(exam))}</div>
            <div class="timer-btn-strip" data-timer-buttons="exam">${timerButtonsHtml(model, 'exam')}</div>
          </div>
        </div>

        <div class="timer-cell">
          <div class="timer-cell-head">
            <input type="text" class="cell-label-input" data-timer-input="parkingLabel" value="${esc(parking.label || 'Maniobra')}" aria-label="Etiqueta maniobra" />
            <span class="cell-state" data-timer-status="parking">${parking.running ? 'EN MARCHA' : effectiveElapsed(parking) > 0 ? 'PAUSADO' : 'PARADO'}</span>
          </div>
          <div class="timer-cell-body">
            <div class="lcd-box" data-timer-display="elapsed:parking">${formatClock(effectiveElapsed(parking))}</div>
            <div class="timer-btn-strip" data-timer-buttons="parking">${timerButtonsHtml(model, 'parking')}</div>
          </div>
          ${parking.records.length ? `
            <div class="lap-table">
              ${parking.records.map((rec) => `
                <div class="lap-row">
                  <span>${esc(rec.label || 'Maniobra')}</span>
                  <strong class="mono">${formatClock(rec.elapsedMs)}</strong>
                  <button type="button" class="t-link-danger" data-action="remove-time-record" data-id="${esc(rec.id)}">×</button>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <div class="timer-cell timer-cell-full ${countdownDone ? 'is-expired' : ''}">
          <div class="timer-cell-head">
            <span class="cell-label">3. CUENTA ATRÁS (DURACIÓN REGLAMENTARIA 25 MIN)</span>
            <span class="cell-state" data-timer-status="countdown">${countdown.running ? 'ACTIVO' : countdownDone ? 'TIEMPO AGOTADO' : 'PREPARADO'}</span>
          </div>
          <div class="timer-cell-body countdown-row">
            <div class="lcd-box" data-timer-display="remaining:countdown">${formatClock(effectiveRemaining(countdown))}</div>
            <div class="preset-strip">
              ${[20, 25, 30, 45].map((m) => `
                <button type="button" class="t-btn ${countdownMinutes(countdown) === m ? 'is-selected' : ''}" data-action="set-countdown" data-minutes="${m}">${m}m</button>
              `).join('')}
              <label class="min-box">
                <input id="countdown-minutes-input" type="number" min="1" max="180" step="1" inputmode="numeric" data-timer-input="countdownMinutes" data-input-kind="minutes" value="${countdownMinutes(countdown)}" aria-label="Minutos" />
                <span>min</span>
              </label>
            </div>
            <div class="timer-btn-strip" data-timer-buttons="countdown">${timerButtonsHtml(model, 'countdown')}</div>
          </div>
        </div>
      </div>
    </section>
  `;
}

function sheetExamMetaHtml(model) {
  const sim = model.state.current;
  const openMeta = model.state.showHeaderMeta;
  const presets = model.state.presets || {};
  const zones = Array.isArray(presets.zones) ? presets.zones : [];
  const vehicles = Array.isArray(presets.vehicles) ? presets.vehicles : [];

  return `
    <section class="form-section">
      <div class="exam-meta-strip">
        <div class="exam-zone-cell">
          <label class="cell-label" for="sheet-zone-input">ZONA / RECORRIDO</label>
          <input id="sheet-zone-input" type="text" class="bare-input" list="preset-zones-list" data-field="zone" value="${esc(sim.zone)}" placeholder="Ej.: Zona 2 / Centro exámenes" autocomplete="off" />
          ${zones.length ? `
            <datalist id="preset-zones-list">
              ${zones.map((z) => `<option value="${esc(z)}"></option>`).join('')}
            </datalist>
            <div class="preset-chips-row">
              ${zones.slice(0, 6).map((z) => `
                <button type="button" class="preset-chip ${sim.zone === z ? 'is-active' : ''}" data-action="pick-zone" data-value="${esc(z)}">${esc(z)}</button>
              `).join('')}
            </div>
          ` : ''}
        </div>
        <div class="date-cell">
          <label class="cell-label" for="sheet-date-input">FECHA</label>
          <input id="sheet-date-input" type="date" class="bare-input" data-field="date" value="${esc(sim.date)}" />
        </div>
        <button type="button" class="expand-meta-btn ${openMeta ? 'is-open' : ''}" data-action="toggle-header-meta">
          Notas / Vehículo ${openMeta ? '▴' : '▾'}
        </button>
      </div>

      ${openMeta ? `
        <div class="meta-grid meta-grid-2">
          <div class="meta-cell">
            <label class="cell-label">MATRÍCULA / VEHÍCULO</label>
            <input type="text" class="bare-input" list="preset-vehicles-list" data-field="vehicle" data-input-kind="vehicle" value="${esc(sim.vehicle)}" placeholder="Ej.: 1234-MNP" maxlength="20" autocomplete="off" />
            ${vehicles.length ? `
              <datalist id="preset-vehicles-list">
                ${vehicles.map((v) => `<option value="${esc(v)}"></option>`).join('')}
              </datalist>
              <div class="preset-chips-row">
                ${vehicles.slice(0, 6).map((v) => `
                  <button type="button" class="preset-chip mono ${sim.vehicle === v ? 'is-active' : ''}" data-action="pick-vehicle" data-value="${esc(v)}">${esc(v)}</button>
                `).join('')}
              </div>
            ` : ''}
          </div>
          <div class="meta-cell">
            <label class="cell-label">PROFESOR / EVALUADOR</label>
            <input type="text" class="bare-input" data-field="teacher" data-input-kind="personName" value="${esc(sim.teacher)}" placeholder="Nombre evaluador" maxlength="120" autocomplete="off" />
          </div>
          <div class="meta-cell meta-cell-full">
            <label class="cell-label">OBSERVACIONES GENERALES DEL EXAMEN</label>
            <textarea class="bare-textarea" rows="2" data-field="generalNotes" maxlength="4000" placeholder="Valoración general de la prueba...">${esc(sim.generalNotes)}</textarea>
          </div>
        </div>
      ` : ''}
    </section>
  `;
}

export function undoFaultBarHtml(model) {
  const last = model.state.lastAddedFault;
  const currentId = model.state.current?.id;
  if (!last || !currentId || last.examId !== currentId) return '';

  return `
    <div class="undo-bar no-print" role="status" aria-live="polite">
      <div class="undo-bar-text">
        <span class="mono">${esc(last.code || '')}</span>
        ${severityBox(last.tipo)}
        <span>Anotada: <strong>${esc(last.falta)}</strong></span>
      </div>
      <button type="button" class="t-btn t-btn-warn" data-action="undo-last-fault">Deshacer</button>
    </div>
  `;
}

export function frequentFaultsHtml(model) {
  const state = model.state;
  const ids = Array.isArray(state.presets?.frequentFaultIds) ? state.presets.frequentFaultIds : [];
  const items = ids
    .map((id) => state.catalogById.get(Number(id)))
    .filter(Boolean);
  if (!items.length) return '';

  const counts = model.faultCountsByCatalogId();
  return `
    <section class="form-section">
      <div class="section-bar">
        <span>FALTAS FRECUENTES (1 TOQUE)</span>
        <button type="button" class="bar-toggle-btn" data-action="toggle-frequent-faults">
          ${state.showFrequentFaults ? 'Ocultar ▴' : 'Mostrar ▾'}
        </button>
      </div>
      ${state.showFrequentFaults ? `
        <div class="frequent-grid">
          ${items.map((item) => {
            const hits = counts.get(item.id) || 0;
            return `
              <button type="button" class="frequent-chip ${hits > 0 ? 'has-hits' : ''}" data-action="quick-add-fault" data-id="${item.id}" title="${esc(item.falta)}">
                <div class="frequent-chip-top">
                  <span class="mono">${esc(item.code)}</span>
                  ${severityBox(item.tipo)}
                  ${hits > 0 ? `<em class="frequent-hit">${hits}</em>` : ''}
                </div>
                <span class="frequent-chip-label">${esc(item.falta)}</span>
              </button>
            `;
          }).join('')}
        </div>
      ` : ''}
    </section>
  `;
}

export function markedFaultsInlineHtml(model) {
  const faults = model.state.current?.faults || [];
  if (!faults.length) return '';
  const catalogById = model.state.catalogById;

  return `
    <details class="form-section marked-strip" ${model.state.showMarkedFaults ? 'open' : ''}>
      <summary class="section-bar clickable-bar">
        <span>FALTAS ANOTADAS EN ESTE EXAMEN (${faults.length})</span>
        <span class="bar-hint">Revisar / quitar ▾</span>
      </summary>
      <div class="marked-table">
        ${faults.map((f, idx) => {
          const cat = f.faultId != null ? catalogById.get(f.faultId) : null;
          const data = cat || f.snapshot || f;
          const tipo = data.tipo || f.tipo || 'L';
          const code = cat?.code || '—';
          return `
            <div class="marked-row">
              <span class="marked-code mono">${esc(code)}</span>
              ${severityBox(tipo)}
              <div class="marked-desc">
                <span>${esc(data.falta || 'Falta')}</span>
                ${f.note ? `<small class="marked-note-inline">Nota: ${esc(f.note)}</small>` : ''}
              </div>
              <button type="button" class="t-btn t-btn-danger-text" data-action="remove-fault" data-index="${idx}">Quitar</button>
            </div>
          `;
        }).join('')}
        <div class="marked-footer">
          <button type="button" class="t-btn" data-action="clear-current">Vaciar faltas</button>
          <button type="button" class="t-btn t-btn-go" data-action="save-and-finish">Guardar examen</button>
        </div>
      </div>
    </details>
  `;
}

export function blockMatrixHtml(model) {
  const state = model.state;
  const blockCounts = model.faultCountsByBlock();
  const totalMarked = state.current?.faults?.length || 0;

  return `
    <section class="form-section">
      <div class="section-bar">
        <span>BLOQUES DE CALIFICACIÓN (1 – 15)</span>
        <button type="button" class="bar-toggle-btn" data-action="toggle-block-grid">
          ${state.showBlockGrid ? 'Ocultar bloques ▴' : 'Mostrar bloques ▾'}
        </button>
      </div>
      ${state.showBlockGrid ? `
        <div class="block-matrix" role="navigation" aria-label="Bloques del examen">
          <button type="button" class="matrix-cell ${state.selectedBlock === 'ALL' ? 'is-selected' : ''}" data-action="select-block" data-block="ALL">
            <span class="matrix-code">1-15</span>
            <span class="matrix-name">Todos</span>
            ${totalMarked > 0 ? `<em class="matrix-hit">${totalMarked}</em>` : ''}
          </button>
          ${state.blocks.map((b) => {
            const hits = blockCounts.get(b.bloque) || 0;
            const active = state.selectedBlock === b.bloque;
            return `
              <button type="button" class="matrix-cell ${active ? 'is-selected' : ''} ${hits > 0 ? 'has-hits' : ''}" data-action="select-block" data-block="${esc(b.bloque)}">
                <span class="matrix-code">${esc(b.code)}</span>
                <span class="matrix-name">${esc(b.short)}</span>
                ${hits > 0 ? `<em class="matrix-hit">${hits}</em>` : ''}
              </button>
            `;
          }).join('')}
        </div>
      ` : ''}
    </section>
  `;
}

function filterToolbarHtml(model) {
  const state = model.state;
  const severities = [
    ['ALL', 'Todas'],
    ['L', 'L · Leve'],
    ['D', 'D · Defic.'],
    ['E', 'E · Elimin.']
  ];

  return `
    <div class="filter-toolbar">
      <div class="filter-search">
        <input
          type="search"
          id="catalog-search-input"
          data-search="faults"
          value="${esc(state.query)}"
          placeholder="Buscar falta o código (ej. 07., retrovisor, intermitente...)"
          autocomplete="off"
        />
        <button type="button" class="clear-x" data-action="clear-fault-query" aria-label="Limpiar búsqueda" ${state.query ? '' : 'hidden'}>×</button>
      </div>
      <div class="filter-sev-group" role="group" aria-label="Filtrar gravedad">
        ${severities.map(([code, label]) => `
          <button type="button" class="sev-filter-btn ${state.filter === code ? `is-active is-${code}` : ''}" data-action="filter" data-filter="${code}">
            ${label}
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

export function catalogTableInnerHtml(model) {
  const state = model.state;
  const query = normalise(state.query).trim();
  const filter = state.filter;
  const blockFilter = state.selectedBlock;

  const rows = state.catalog.filter((item) => {
    if (!query && blockFilter !== 'ALL' && item.bloque !== blockFilter) return false;
    if (filter !== 'ALL' && item.tipo !== filter) return false;
    if (!query) return true;
    const haystack = normalise(`${item.code} ${item.falta} ${item.obs} ${item.bloque} ${item.nivel}`);
    return haystack.includes(query);
  });

  const groups = new Map();
  for (const item of rows) {
    if (!groups.has(item.bloque)) groups.set(item.bloque, []);
    groups.get(item.bloque).push(item);
  }

  if (!groups.size) {
    return `
      <div class="empty-row">
        <span>No hay criterios que coincidan con el filtro.</span>
        <button type="button" class="t-btn" data-action="reset-fault-filters">Restablecer filtros</button>
      </div>
    `;
  }

  const countsById = model.faultCountsByCatalogId();
  const forceOpen = Boolean(query) || filter !== 'ALL' || blockFilter !== 'ALL';
  const blocksByName = new Map(state.blocks.map((b) => [b.bloque, b]));

  return [...groups.entries()].map(([bloque, items]) => {
    const isOpen = forceOpen || state.openBlocks.has(bloque);
    const markedSum = items.reduce((acc, it) => acc + (countsById.get(it.id) || 0), 0);
    const meta = blocksByName.get(bloque);
    const cleanTitle = String(bloque).replace(/^\d+\.\s*/, '').toUpperCase();

    return `
      <details class="dgt-block" data-block="${esc(bloque)}" ${isOpen ? 'open' : ''}>
        <summary class="dgt-block-head">
          <span class="dgt-block-code mono">${esc(meta?.code || '')}</span>
          <span class="dgt-block-title">${esc(cleanTitle)}</span>
          <span class="dgt-block-right">
            ${markedSum > 0 ? `<strong class="block-marked-tag">${markedSum} anot.</strong>` : ''}
            <span class="block-total-count mono">[${items.length}]</span>
          </span>
        </summary>

        <div class="dgt-rows">
          ${items.map((item) => {
            const count = countsById.get(item.id) || 0;
            const itemNotes = count > 0
              ? (state.current?.faults || []).filter((f) => f.faultId === item.id && f.note).map((f) => f.note)
              : [];

            return `
              <div class="dgt-fault-row ${count > 0 ? `is-marked is-marked-${item.tipo}` : ''}" data-fault-row="${item.id}">
                <button type="button" class="fault-cell-info" data-action="open-fault" data-id="${item.id}" title="Pulsar para añadir con observación">
                  <span class="fault-cell-code">
                    <span class="mono code-num">${esc(item.code)}</span>
                    ${severityBox(item.tipo)}
                  </span>
                  <span class="fault-cell-desc">
                    <span class="fault-main-text">${esc(item.falta)}</span>
                    ${item.obs ? `<span class="fault-sub-text">${esc(item.obs)}</span>` : ''}
                    ${itemNotes.length ? `<span class="fault-saved-note">Nota: ${esc(itemNotes.join(' | '))}</span>` : ''}
                  </span>
                </button>

                <div class="fault-cell-stepper">
                  ${count > 0 ? `
                    <button type="button" class="step-btn step-minus" data-action="decrement-fault" data-id="${item.id}" aria-label="Restar falta ${esc(item.code)}">−</button>
                    <span class="step-count mono">${count}</span>
                  ` : ''}
                  <button type="button" class="step-btn step-plus" data-action="quick-add-fault" data-id="${item.id}" aria-label="Anotar falta ${esc(item.code)}">+</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </details>
    `;
  }).join('');
}

function faultNoteModalHtml(model) {
  const openFaultId = model.state.openFault;
  if (!openFaultId) return '';
  const item = model.state.catalogById.get(openFaultId);
  if (!item) return '';
  const hits = (model.state.current?.faults || []).filter((f) => f.faultId === item.id).length;

  return `
    <div class="modal-backdrop" data-action="close-sheet"></div>
    <section class="dgt-modal" role="dialog" aria-modal="true" aria-labelledby="modal-fault-heading">
      <div class="dgt-modal-bar">
        <span>IMPUTACIÓN CON OBSERVACIÓN · CÓD. ${esc(item.code)}</span>
        <button type="button" class="modal-close-x" data-action="close-sheet" aria-label="Cerrar">×</button>
      </div>
      <div class="dgt-modal-body">
        <div class="modal-fault-header">
          ${severityBox(item.tipo)}
          <div>
            <h2 id="modal-fault-heading">${esc(item.falta)}</h2>
            <p class="modal-sub">${esc(item.bloque)} · Gravedad ${esc(levelName(item.tipo))}${hits > 0 ? ` · Anotada ${hits} vez/veces` : ''}</p>
          </div>
        </div>
        ${item.obs ? `<p class="modal-criterion">${esc(item.obs)}</p>` : ''}

        <label class="cell-label mt-10" for="fault-note">OBSERVACIÓN ESPECÍFICA (PUNTO DEL RECORRIDO / DETALLE)</label>
        <textarea id="fault-note" class="bare-textarea framed-input" rows="3" placeholder="Ej.: Glorieta salida 2, no cede paso..."></textarea>

        <div class="modal-actions">
          <button type="button" class="t-btn" data-action="close-sheet">Cancelar</button>
          <button type="button" class="t-btn t-btn-primary" data-action="add-fault-continue" data-id="${item.id}">Imputar falta</button>
        </div>
      </div>
    </section>
  `;
}

export function examSheetView(model) {
  if (!model.state.current) return '';
  return `
    <main class="dgt-sheet">
      ${timersDrawerHtml(model)}
      ${sheetExamMetaHtml(model)}
      <div id="undo-fault-slot">${undoFaultBarHtml(model)}</div>
      <div id="marked-faults-slot">${markedFaultsInlineHtml(model)}</div>
      <div id="frequent-faults-slot">${frequentFaultsHtml(model)}</div>
      <div id="block-matrix-slot">${blockMatrixHtml(model)}</div>
      <section class="form-section catalog-section">
        ${filterToolbarHtml(model)}
        <div id="catalog-table-container">
          ${catalogTableInnerHtml(model)}
        </div>
      </section>

      <div class="sheet-bottom-save no-print">
        <button type="button" class="t-btn" data-action="leave-exam">‹ Volver al alumno</button>
        <button type="button" class="t-btn t-btn-go t-btn-lg" data-action="save-and-finish">Guardar examen y ver historial del alumno</button>
      </div>

      ${faultNoteModalHtml(model)}
    </main>
  `;
}
