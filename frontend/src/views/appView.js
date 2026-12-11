import { evaluateSimulation } from '../models/rules.js';
import { actaView } from './actaView.js';
import { authView } from './authView.js';
import {
  blockMatrixHtml,
  catalogTableInnerHtml,
  examSheetView,
  frequentFaultsHtml,
  markedFaultsInlineHtml,
  timerButtonsHtml,
  undoFaultBarHtml
} from './examSheetView.js';
import { headerView } from './headerView.js';
import { alertBannerHtml, effectiveElapsed, esc, formatClock, toastHtml } from './helpers.js';
import { cookieNoticeBannerHtml, legalFooterHtml, legalModalHtml } from './legalView.js';
import { studentDetailView } from './studentDetailView.js';
import { studentsRowsInnerHtml, studentsView } from './studentsView.js';
import { usersView } from './usersView.js';

export class AppView {
  constructor(rootElement) {
    this.root = rootElement;
    this._toastTimer = null;
  }

  render(model) {
    const state = model.state;
    const screen = state.screen;
    let bodyHtml = '';

    if (state.authStatus !== 'authenticated' || screen === 'auth') {
      bodyHtml = authView(model);
    } else if (screen === 'users') {
      bodyHtml = usersView(model);
    } else if (screen === 'student-detail') {
      bodyHtml = studentDetailView(model);
    } else if (screen === 'sheet' && state.current) {
      bodyHtml = examSheetView(model);
    } else if (screen === 'acta' && state.current) {
      bodyHtml = actaView(model);
    } else {
      bodyHtml = studentsView(model);
    }

    this.root.innerHTML = `
      ${headerView(model)}
      ${alertBannerHtml(state.userAlert)}
      ${bodyHtml}
      ${legalFooterHtml(model)}
      ${cookieNoticeBannerHtml(model)}
      ${legalModalHtml(model)}
      <div id="status-toast">${toastHtml(state.toast)}</div>
    `;
  }

  renderStartupError(friendly) {
    this.root.innerHTML = `
      <main class="dgt-sheet startup-error">
        <div class="dgt-alert" role="alert">
          <div class="dgt-alert-text">
            <strong>${esc(friendly.title || 'Error de inicio')}:</strong> ${esc(friendly.message)}
            <span class="dgt-code">[${esc(friendly.code || 'INIT_ERROR')}]</span>
          </div>
        </div>
      </main>
    `;
  }

  showToast(model, message) {
    model.state.toast = message;
    const toastRoot = this.root.querySelector('#status-toast');
    if (toastRoot) {
      toastRoot.innerHTML = toastHtml(message);
    } else {
      this.render(model);
    }
    if (message) {
      window.clearTimeout(this._toastTimer);
      this._toastTimer = window.setTimeout(() => {
        model.state.toast = '';
        const el = this.root.querySelector('#status-toast');
        if (el) el.innerHTML = '';
      }, 2300);
    }
  }

  updateScoreStrip(model) {
    const res = model.calculateCurrent();
    const lEl = this.root.querySelector('#tally-L');
    const dEl = this.root.querySelector('#tally-D');
    const eEl = this.root.querySelector('#tally-E');
    const vEl = this.root.querySelector('#tally-verdict');
    if (lEl) lEl.textContent = String(res.L);
    if (dEl) dEl.textContent = String(res.D);
    if (eEl) eEl.textContent = String(res.E);
    if (vEl) {
      vEl.textContent = res.result;
      vEl.className = `inst-verdict ${res.noApto ? 'is-noapto' : 'is-apto'}`;
    }
  }

  updateSheetFaultPartials(model) {
    this.updateScoreStrip(model);
    const undoSlot = this.root.querySelector('#undo-fault-slot');
    if (undoSlot) undoSlot.innerHTML = undoFaultBarHtml(model);
    const markedSlot = this.root.querySelector('#marked-faults-slot');
    if (markedSlot) markedSlot.innerHTML = markedFaultsInlineHtml(model);
    const freqSlot = this.root.querySelector('#frequent-faults-slot');
    if (freqSlot) freqSlot.innerHTML = frequentFaultsHtml(model);
    const matrixSlot = this.root.querySelector('#block-matrix-slot');
    if (matrixSlot) matrixSlot.innerHTML = blockMatrixHtml(model);
    const tableContainer = this.root.querySelector('#catalog-table-container');
    if (tableContainer) tableContainer.innerHTML = catalogTableInnerHtml(model);
  }

  updateBlockMatrixAndCatalog(model) {
    const matrixSlot = this.root.querySelector('#block-matrix-slot');
    if (matrixSlot) matrixSlot.innerHTML = blockMatrixHtml(model);
    const tableContainer = this.root.querySelector('#catalog-table-container');
    if (tableContainer) tableContainer.innerHTML = catalogTableInnerHtml(model);
  }

  updateCatalogList(model) {
    const tableContainer = this.root.querySelector('#catalog-table-container');
    if (tableContainer) tableContainer.innerHTML = catalogTableInnerHtml(model);
  }

  updateStudentList(model) {
    const container = this.root.querySelector('#student-results-container');
    if (container) container.innerHTML = studentsRowsInnerHtml(model);
  }

  updateSearchClearButton(input) {
    const wrapper = input?.closest('.filter-search');
    const btn = wrapper?.querySelector('.clear-x');
    if (btn) btn.hidden = !input.value;
  }

  updateStudentHeaderPreview(student, exams = []) {
    if (!student) return;
    const hHeader = this.root.querySelector('#header-student-name');
    if (hHeader) hHeader.textContent = student.name || 'Ficha de alumno';
    const hName = this.root.querySelector('#student-detail-name');
    if (hName) hName.textContent = student.name || 'Ficha de alumno';

    const meta = this.root.querySelector('#student-detail-meta');
    if (meta) {
      const aptosCount = exams.filter((e) => !evaluateSimulation(e.faults || []).noApto).length;
      const contact = [student.phone, student.email].filter(Boolean).join(' · ') || 'Sin teléfono / email';
      const summary = exams.length > 0
        ? `(${aptosCount} apto${aptosCount === 1 ? '' : 's'} / ${exams.length - aptosCount} no apto${exams.length - aptosCount === 1 ? '' : 's'})`
        : '';
      meta.innerHTML = `${esc(contact)} · <strong>${exams.length}</strong> ${exams.length === 1 ? 'examen' : 'exámenes'} ${summary}`;
    }
  }

  updateTimerDisplays(model) {
    const timers = model.state.current?.timers;
    if (!timers) return;

    this.root.querySelectorAll('[data-timer-display]').forEach((node) => {
      const [mode, key, variant] = node.dataset.timerDisplay.split(':');
      const timer = timers[key];
      if (!timer) return;
      const ms = mode === 'remaining'
        ? Math.max(0, Number(timer.remainingMs ?? timer.durationMs ?? 0) - (timer.running && timer.startedAt ? Math.max(0, Date.now() - Number(timer.startedAt)) : 0))
        : effectiveElapsed(timer);
      node.innerHTML = formatClock(ms, { showTenths: variant !== 'compact' });
      if (key === 'exam' && variant === 'compact') {
        node.classList.toggle('is-running', Boolean(timer.running));
      }
    });
  }

  refreshTimerControls(model, key) {
    const timer = model.state.current?.timers?.[key];
    if (!timer) return;

    const btnBox = this.root.querySelector(`[data-timer-buttons="${key}"]`);
    if (btnBox) btnBox.innerHTML = timerButtonsHtml(model, key);

    const stBox = this.root.querySelector(`[data-timer-status="${key}"]`);
    if (stBox) {
      if (key === 'countdown') {
        const rem = Math.max(0, Number(timer.remainingMs ?? timer.durationMs ?? 0) - (timer.running && timer.startedAt ? Math.max(0, Date.now() - Number(timer.startedAt)) : 0));
        const done = rem <= 0 && !timer.running;
        stBox.textContent = timer.running ? 'ACTIVO' : done ? 'TIEMPO AGOTADO' : 'PREPARADO';
      } else {
        stBox.textContent = timer.running ? 'EN MARCHA' : effectiveElapsed(timer) > 0 ? 'PAUSADO' : 'PARADO';
      }
    }

    if (key === 'exam') {
      const topBtn = this.root.querySelector('#top-exam-timer-btn');
      if (topBtn) {
        topBtn.textContent = timer.running ? 'Parar' : 'Iniciar';
        topBtn.dataset.action = timer.running ? 'timer-pause' : 'timer-start';
        topBtn.className = `inst-btn ${timer.running ? 'is-stop' : 'is-start'}`;
      }
    }

    if (key === 'countdown') {
      const cell = this.root.querySelector('.timer-cell-full');
      if (cell) {
        const rem = Math.max(0, Number(timer.remainingMs ?? timer.durationMs ?? 0) - (timer.running && timer.startedAt ? Math.max(0, Date.now() - Number(timer.startedAt)) : 0));
        cell.classList.toggle('is-expired', rem <= 0 && !timer.running);
      }
    }
  }
}
