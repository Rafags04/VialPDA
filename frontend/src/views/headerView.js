import { effectiveElapsed, esc, formatClock } from './helpers.js';

function themeToggleBtnHtml(theme, compact = false) {
  const isDark = theme === 'dark';
  const label = isDark ? 'Claro' : 'Oscuro';
  const icon = isDark ? '☀' : '☾';
  return `
    <button type="button" class="${compact ? 'inst-btn inst-btn-sub theme-toggle-btn' : 'dgt-head-link theme-toggle-btn'}" data-action="toggle-theme" title="Cambiar entre modo claro y modo oscuro nocturno" aria-pressed="${isDark}">
      <span>${icon}</span>${compact ? `<span class="hide-xs">${label}</span>` : ` <span>${label}</span>`}
    </button>
  `;
}

export function headerView(model) {
  const state = model.state;
  const theme = state.theme;

  if (state.authStatus !== 'authenticated' || state.screen === 'auth') {
    return `
      <header class="dgt-chrome no-print">
        <div class="dgt-Masthead">
          <div class="dgt-brand">
            <span class="dgt-plate">B</span>
            <div class="dgt-context-title">
              <span class="dgt-context-sub">VIALPDA · PERMISO B</span>
              <strong>ACCESO RESTRINGIDO</strong>
            </div>
          </div>
          ${themeToggleBtnHtml(theme)}
        </div>
      </header>
    `;
  }

  if (state.screen === 'users') {
    const isAdmin = state.currentUser?.role === 'admin';
    return `
      <header class="dgt-chrome no-print">
        <div class="dgt-Masthead">
          <button type="button" class="dgt-back-btn" data-action="go-students">
            ‹ Alumnos
          </button>
          <div class="dgt-context-title">
            <span class="dgt-context-sub">CONTROL DE ACCESO</span>
            <strong>${isAdmin ? 'CUENTAS AUTORIZADAS' : 'MI CONTRASEÑA'}</strong>
          </div>
          <button type="button" class="dgt-head-link" data-action="logout">Salir</button>
        </div>
      </header>
    `;
  }

  if (state.screen === 'sheet' && state.current) {
    const sim = state.current;
    const res = model.calculateCurrent();
    const examTimer = sim.timers.exam;
    const otherTimerActive = sim.timers.parking.running || sim.timers.countdown.running;

    return `
      <header class="dgt-chrome no-print">
        <div class="dgt-Masthead">
          <button type="button" class="dgt-back-btn" data-action="leave-exam" title="Volver a la ficha del alumno">
            ‹ Alumno
          </button>
          <div class="dgt-context-title">
            <span class="dgt-context-sub">EVALUANDO A</span>
            <strong>${esc(sim.studentName || 'Alumno')}</strong>
          </div>
          <button type="button" class="dgt-save-btn" data-action="save-and-finish">
            Guardar <span class="hide-xs">examen</span>
          </button>
        </div>

        <div class="dgt-instrument-bar" id="instrument-bar">
          <div class="inst-counts">
            <div class="inst-cell inst-L" title="Faltas leves (máx. 9)">
              <span class="inst-k">L</span>
              <strong class="inst-v" id="tally-L">${res.L}</strong>
            </div>
            <div class="inst-cell inst-D" title="Faltas deficientes (máx. 1)">
              <span class="inst-k">D</span>
              <strong class="inst-v" id="tally-D">${res.D}</strong>
            </div>
            <div class="inst-cell inst-E" title="Faltas eliminatorias (0)">
              <span class="inst-k">E</span>
              <strong class="inst-v" id="tally-E">${res.E}</strong>
            </div>
            <span class="inst-verdict ${res.noApto ? 'is-noapto' : 'is-apto'}" id="tally-verdict">
              ${res.result}
            </span>
          </div>

          <div class="inst-clock-group">
            <span class="inst-time ${examTimer.running ? 'is-running' : ''}" data-timer-display="elapsed:exam:compact">${formatClock(effectiveElapsed(examTimer), { showTenths: false })}</span>
            <button type="button" class="inst-btn ${examTimer.running ? 'is-stop' : 'is-start'}" id="top-exam-timer-btn" data-action="${examTimer.running ? 'timer-pause' : 'timer-start'}" data-timer="exam">
              ${examTimer.running ? 'Parar' : 'Iniciar'}
            </button>
            <button type="button" class="inst-btn inst-btn-sub ${state.showTimersDrawer || otherTimerActive ? 'is-active' : ''}" data-action="toggle-timers">
              <span class="hide-xs">Relojes</span><span class="show-xs">Rel.</span> ${state.showTimersDrawer ? '▴' : '▾'}
            </button>
            ${themeToggleBtnHtml(theme, true)}
          </div>
        </div>
      </header>
    `;
  }

  if (state.screen === 'student-detail') {
    const student = state.selectedStudent;
    return `
      <header class="dgt-chrome no-print">
        <div class="dgt-Masthead">
          <button type="button" class="dgt-back-btn" data-action="go-students">
            ‹ Alumnos
          </button>
          <div class="dgt-context-title">
            <span class="dgt-context-sub">EXPEDIENTE DE ALUMNO</span>
            <strong id="header-student-name">${esc(student?.name || 'Ficha de alumno')}</strong>
          </div>
          ${student ? `
            <button type="button" class="dgt-save-btn" data-action="new-exam-student" data-id="${esc(student.id)}">
              + Nuevo <span class="hide-xs">examen</span>
            </button>
          ` : ''}
        </div>
      </header>
    `;
  }

  if (state.screen === 'acta') {
    const studentId = state.current?.studentId || state.selectedStudent?.id;
    return `
      <header class="dgt-chrome no-print">
        <div class="dgt-Masthead">
          <button type="button" class="dgt-back-btn" data-action="${studentId ? 'back-to-student' : 'go-students'}">
            ‹ ${studentId ? 'Exámenes' : 'Alumnos'}
          </button>
          <div class="dgt-context-title">
            <span class="dgt-context-sub">ACTA DE EVALUACIÓN</span>
            <strong>${esc(state.current?.studentName || 'Informe')}</strong>
          </div>
          <button type="button" class="dgt-new-btn" data-action="pdf-exam" data-id="${esc(state.current?.id || '')}">
            PDF
          </button>
        </div>
      </header>
    `;
  }

  const isAdmin = state.currentUser?.role === 'admin';
  return `
    <header class="dgt-chrome no-print">
      <div class="dgt-Masthead dgt-Masthead-home">
        <div class="dgt-brand">
          <span class="dgt-plate">B</span>
          <div class="dgt-context-title">
            <span class="dgt-context-sub">VIALPDA · ${esc((state.currentUser?.displayName || '').toUpperCase())}</span>
            <strong>REGISTRO DE ALUMNOS</strong>
          </div>
        </div>
        <button type="button" class="dgt-save-btn dgt-home-cta" data-action="toggle-new-student">
          ${state.showNewStudentForm ? 'Cerrar alta' : '+ Nuevo'}
        </button>
        <div class="dgt-head-actions">
          ${themeToggleBtnHtml(theme)}
          ${isAdmin ? `
            <button type="button" class="dgt-head-link ${state.showBackupsBar ? 'is-active' : ''}" data-action="toggle-backups">
              Copias ${state.showBackupsBar ? '▴' : '▾'}
            </button>
          ` : ''}
          <button type="button" class="dgt-head-link" data-action="open-users" title="${isAdmin ? 'Gestionar usuarios y protección de datos' : 'Cambiar mi contraseña'}">
            ${isAdmin ? 'Accesos' : 'Clave'}
          </button>
          <button type="button" class="dgt-head-link" data-action="logout" title="Cerrar sesión">Salir</button>
        </div>
      </div>
    </header>
  `;
}
