import { levelName } from '../models/rules.js';
import { friendlyError } from '../models/userErrors.js';
import {
  localTodayIso,
  sanitizeInputByType,
  validateImportFile,
  validateSimulationForPdf
} from '../models/validation.js';
import { apiClient, setUnauthorizedHandler } from '../services/apiClient.js';
import { applyThemeToDocument, initServiceWorker } from '../services/deviceService.js';
import { downloadJson, exportSimulationCsv, openWhatsAppSummary, safeFileSlug } from '../services/exportService.js';
import { passwordChecklistHtml } from '../views/authView.js';

export class AppController {
  constructor(model, view, timerController) {
    this.model = model;
    this.view = view;
    this.timers = timerController;
  }

  async init() {
    applyThemeToDocument(this.model.state.theme);
    setUnauthorizedHandler((errData) => {
      this.model.handleSessionExpired(errData?.error || 'Tu sesión ha caducado o fue revocada.');
      this.renderAndSync({ scrollTop: true });
    });

    this.bindEvents();
    try {
      await this.model.init();
      this.renderAndSync();
      initServiceWorker();
    } catch (error) {
      const friendly = friendlyError(error, 'init');
      this.view.renderStartupError(friendly);
    }
  }

  renderAndSync({ scrollTop = false } = {}) {
    this.view.render(this.model);
    this.view.updateTimerDisplays(this.model);
    this.timers.sync();
    if (scrollTop) window.scrollTo(0, 0);
  }

  showUserError(error, context = 'general') {
    console.error(error);
    const friendly = friendlyError(error, context);
    this.model.setUserAlert(friendly.title, friendly.message, { type: 'error', code: friendly.code });
    this.renderAndSync();
  }

  refreshPasswordChecklist(inputTarget) {
    if (!inputTarget?.dataset?.pwdChecklist) return;
    const listId = inputTarget.dataset.pwdChecklist;
    const listEl = this.view.root.querySelector(`#${listId}`);
    if (!listEl) return;

    const src = inputTarget.dataset.pwdUserSource;
    let username = '';
    if (src === 'authForm') username = this.model.state.authForm.username;
    else if (src === 'newUserDraft') username = this.model.state.newUserDraft.username;
    else if (src === 'currentUser') username = this.model.state.currentUser?.username || '';

    const wrapper = document.createElement('div');
    wrapper.innerHTML = passwordChecklistHtml(inputTarget.value, username, listId);
    if (wrapper.firstElementChild) {
      listEl.replaceWith(wrapper.firstElementChild);
    }
  }

  async handleFormSubmit(form) {
    const kind = form.dataset.form;
    this.model.clearUserAlert();

    if (kind === 'login') {
      const outcome = await this.model.login();
      this.renderAndSync({ scrollTop: true });
      if (outcome === 'pending2fa') {
        this.view.root.querySelector('#totp-code-input')?.focus();
      }
      return;
    }

    if (kind === 'setup') {
      const outcome = await this.model.setupAdmin();
      this.renderAndSync({ scrollTop: true });
      if (outcome === 'pending2fa') {
        this.view.root.querySelector('#totp-code-input')?.focus();
      }
      return;
    }

    if (kind === 'verify-2fa') {
      const outcome = await this.model.verify2fa();
      if (outcome === 'authenticated') {
        this.view.showToast(this.model, `Bienvenido/a, ${this.model.state.currentUser?.displayName || ''}`);
      }
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (kind === 'change-password') {
      const ok = await this.model.changeOwnPassword();
      if (ok) this.view.showToast(this.model, 'Contraseña actualizada');
      this.renderAndSync();
      return;
    }

    if (kind === 'create-user') {
      const created = await this.model.createUserAccount();
      if (created) this.view.showToast(this.model, `Cuenta creada: ${created.username}`);
      this.renderAndSync();
      return;
    }

    if (kind === 'admin-reset-password') {
      const userId = form.dataset.id;
      const newPwd = this.model.state.adminResetPasswordValue;
      const updated = await this.model.resetUserPassword(userId, newPwd);
      if (updated) this.view.showToast(this.model, `Clave actualizada para ${updated.username}`);
      this.renderAndSync();
      return;
    }

    if (kind === 'save-legal-config') {
      const saved = await this.model.saveLegalConfig();
      if (saved) this.view.showToast(this.model, 'Configuración RGPD y legal guardada');
      this.renderAndSync();
      return;
    }

    if (kind === 'save-presets') {
      const saved = await this.model.savePresetsFromDraft();
      if (saved) this.view.showToast(this.model, 'Atajos de vehículos y zonas guardados');
      this.renderAndSync();
    }
  }

  async handleImportFile(input) {
    const file = input.files?.[0];
    if (!file) return;
    try {
      validateImportFile(file);
      const text = await file.text();
      const payload = JSON.parse(text);
      const result = await this.model.importBackupJson(payload);
      const skipped = result.skipped ? ` (${result.skipped} omitidas)` : '';
      this.view.showToast(
        this.model,
        `Importados ${result.importedStudents} alumnos y ${result.importedExams} exámenes${skipped}`
      );
      this.renderAndSync();
    } catch (error) {
      this.showUserError(error, 'import');
    } finally {
      input.value = '';
    }
  }

  async handlePdfExport(examId, { share = false } = {}) {
    const sim = await this.model.resolveExamById(examId);
    if (!sim) {
      this.model.setUserAlert('Examen no disponible', 'No se ha encontrado el examen para exportar.', { code: 'NO_ACTIVE_SIMULATION' });
      this.renderAndSync();
      return;
    }

    try {
      const warnings = validateSimulationForPdf(sim);
      if (warnings.length) {
        const ok = window.confirm(`${warnings.join(' ')} ¿Generar el PDF igualmente?`);
        if (!ok) return;
      }
      this.model.state.busyExamId = sim.id;
      this.renderAndSync();

      const { downloadSimulationPdf, shareSimulationPdf } = await import('../services/pdfService.js');
      if (share) {
        const outcome = await shareSimulationPdf(sim, this.model.state.catalogById);
        this.view.showToast(this.model, outcome === 'shared' ? 'PDF compartido' : 'PDF descargado');
      } else {
        downloadSimulationPdf(sim, this.model.state.catalogById);
        this.view.showToast(this.model, 'PDF descargado');
      }
    } catch (error) {
      if (error?.name === 'AbortError') return;
      this.showUserError(error, 'pdf');
    } finally {
      this.model.state.busyExamId = null;
      this.renderAndSync();
    }
  }

  async handleAction(target) {
    const action = target.dataset.action;
    if (!action) return;
    const state = this.model.state;

    if (action === 'clear-alert') {
      if (this.model.clearUserAlert()) this.renderAndSync();
      return;
    }

    if (action === 'open-legal') {
      const tab = target.dataset.tab;
      state.legalModalTab = ['aviso', 'privacidad', 'cookies'].includes(tab) ? tab : 'privacidad';
      this.renderAndSync();
      return;
    }

    if (action === 'close-legal') {
      state.legalModalTab = null;
      this.renderAndSync();
      return;
    }

    if (action === 'dismiss-cookie-notice') {
      this.model.dismissCookieNoticeState();
      this.renderAndSync();
      return;
    }

    if (action === 'toggle-theme') {
      const next = this.model.toggleTheme();
      this.view.showToast(this.model, next === 'dark' ? 'Modo oscuro activado' : 'Modo claro activado');
      this.renderAndSync();
      return;
    }

    if (action === 'mark-student-rgpd') {
      const updated = await this.model.markStudentRgpdInformed(target.dataset.id);
      if (updated) this.view.showToast(this.model, 'Información RGPD registrada');
      this.renderAndSync();
      return;
    }

    if (action === 'purge-expired-students') {
      const count = Number(state.retentionSummary?.expiredStudentsCount || 0);
      if (count <= 0) return;
      const cutoff = state.retentionSummary?.cutoffDate || '';
      if (!window.confirm(`¿Eliminar definitivamente los ${count} expediente(s) de alumnos sin actividad desde antes del ${cutoff}? Esta supresión RGPD borrará sus fichas y exámenes de forma irreversible.`)) {
        return;
      }
      const res = await this.model.purgeExpiredStudents();
      this.view.showToast(this.model, `Purgados ${res?.purgedStudents || 0} expediente(s) vencido(s)`);
      this.renderAndSync();
      return;
    }

    this.model.clearUserAlert();

    if (action === 'logout') {
      await this.model.logout();
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'toggle-recovery-mode') {
      state.useRecoveryCode = !state.useRecoveryCode;
      state.totpCode = '';
      this.renderAndSync();
      this.view.root.querySelector('#totp-code-input')?.focus();
      return;
    }

    if (action === 'copy-totp-secret') {
      const rawSecret = String(state.pending2fa?.setup?.manualKey || '').replace(/\s+/g, '');
      if (rawSecret && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(rawSecret);
        this.view.showToast(this.model, 'Clave secreta copiada');
      }
      return;
    }

    if (action === 'copy-recovery-codes') {
      const text = (state.newRecoveryCodes || []).join('\n');
      if (text && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        this.view.showToast(this.model, 'Códigos de recuperación copiados');
      }
      return;
    }

    if (action === 'ack-recovery-codes') {
      this.model.acknowledgeRecoveryCodes();
      this.view.showToast(this.model, `Bienvenido/a, ${this.model.state.currentUser?.displayName || ''}`);
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'cancel-2fa') {
      await this.model.cancel2fa();
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'reset-user-2fa') {
      const targetUser = state.users.find((u) => u.id === target.dataset.id);
      if (!targetUser) return;
      if (!window.confirm(`¿Reiniciar la verificación en 2 pasos (2FA) de «${targetUser.username}»? Tendrá que escanear un nuevo QR al entrar.`)) return;
      const updated = await this.model.resetUser2fa(targetUser.id);
      if (updated) this.view.showToast(this.model, `2FA reiniciado para ${updated.username}`);
      this.renderAndSync();
      return;
    }

    if (action === 'open-users') {
      await this.model.openUsersScreen();
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'toggle-user-active') {
      const updated = await this.model.toggleUserActive(target.dataset.id);
      if (updated) {
        this.view.showToast(this.model, updated.active ? `Acceso activado: ${updated.username}` : `Acceso revocado: ${updated.username}`);
      }
      this.renderAndSync();
      return;
    }

    if (action === 'open-reset-password') {
      state.editingPasswordUserId = target.dataset.id;
      state.adminResetPasswordValue = '';
      this.renderAndSync();
      this.view.root.querySelector('[data-admin-reset-pwd]')?.focus();
      return;
    }

    if (action === 'cancel-reset-password') {
      state.editingPasswordUserId = null;
      state.adminResetPasswordValue = '';
      this.renderAndSync();
      return;
    }

    if (action === 'delete-user') {
      const targetUser = state.users.find((u) => u.id === target.dataset.id);
      if (!targetUser) return;
      if (!window.confirm(`¿Eliminar definitivamente la cuenta «${targetUser.username}»?`)) return;
      await this.model.deleteUserAccount(targetUser.id);
      this.view.showToast(this.model, `Cuenta eliminada: ${targetUser.username}`);
      this.renderAndSync();
      return;
    }

    if (action === 'go-students') {
      await this.model.refreshStudents();
      state.screen = 'students';
      state.openFault = null;
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'back-to-student') {
      const stuId = state.selectedStudent?.id || state.current?.studentId;
      if (stuId) await this.model.openStudentDetail(stuId);
      else {
        await this.model.refreshStudents();
        state.screen = 'students';
      }
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'leave-exam') {
      const msg = await this.model.leaveCurrentExamToStudent();
      if (msg) this.view.showToast(this.model, msg);
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'save-and-finish') {
      await this.model.finalizeCurrentExam();
      this.view.showToast(this.model, 'Examen guardado en la ficha del alumno');
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'toggle-new-student') {
      state.showNewStudentForm = !state.showNewStudentForm;
      this.renderAndSync();
      if (state.showNewStudentForm) this.view.root.querySelector('#new-student-name')?.focus();
      return;
    }

    if (action === 'open-new-student') {
      state.showNewStudentForm = true;
      this.renderAndSync();
      this.view.root.querySelector('#new-student-name')?.focus();
      return;
    }

    if (action === 'toggle-backups') {
      state.showBackupsBar = !state.showBackupsBar;
      this.renderAndSync();
      return;
    }

    if (action === 'toggle-student-edit') {
      state.showStudentEdit = !state.showStudentEdit;
      this.renderAndSync();
      return;
    }

    if (action === 'clear-student-query') {
      state.studentQuery = '';
      this.renderAndSync();
      this.view.root.querySelector('#student-search-input')?.focus();
      return;
    }

    if (action === 'create-student' || action === 'create-student-and-exam') {
      const startExam = action === 'create-student-and-exam';
      const check = await this.model.createStudent({ startExam });
      if (check.duplicateCandidate) {
        const proceed = window.confirm(`Ya existe un alumno llamado «${check.duplicateCandidate.name}». ¿Crear otra ficha igualmente?`);
        if (!proceed) return;
        await this.model.commitCreateStudent({ startExam });
      } else if (!check.created) {
        this.renderAndSync();
        return;
      }
      this.view.showToast(this.model, startExam ? 'Alumno creado · Nuevo examen' : 'Alumno creado');
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'delete-student') {
      const stu = state.selectedStudent;
      if (!stu || stu.id !== target.dataset.id) return;
      const count = state.studentExams.length;
      const msg = count
        ? `¿Eliminar al alumno «${stu.name}» y sus ${count} examen(es) asociados? Esta acción no se puede deshacer.`
        : `¿Eliminar la ficha del alumno «${stu.name}»?`;
      if (!window.confirm(msg)) return;
      await this.model.deleteSelectedStudent(stu.id);
      this.view.showToast(this.model, 'Alumno eliminado');
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'view-student') {
      await this.model.openStudentDetail(target.dataset.id);
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'new-exam-student') {
      const student = await this.model.startNewExamForStudent(target.dataset.id);
      this.view.showToast(this.model, `Nuevo examen: ${student.name}`);
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'edit-simulation') {
      await this.model.loadExamForEdit(target.dataset.id);
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'open-acta') {
      await this.model.openExamActa(target.dataset.id);
      this.renderAndSync({ scrollTop: true });
      return;
    }

    if (action === 'pdf-exam') return this.handlePdfExport(target.dataset.id, { share: false });
    if (action === 'share-pdf-exam') return this.handlePdfExport(target.dataset.id, { share: true });

    if (action === 'csv-exam') {
      const sim = await this.model.resolveExamById(target.dataset.id);
      if (sim) {
        exportSimulationCsv(sim, state.catalogById);
        this.view.showToast(this.model, 'Archivo CSV descargado');
      }
      return;
    }

    if (action === 'whatsapp-exam') {
      const sim = await this.model.resolveExamById(target.dataset.id);
      if (sim) {
        const student = (state.selectedStudent?.id === sim.studentId ? state.selectedStudent : null)
          || state.students.find((s) => s.id === sim.studentId);
        openWhatsAppSummary(sim, student?.phone || '', state.catalogById);
      }
      return;
    }

    if (action === 'json-exam') {
      const sim = await this.model.resolveExamById(target.dataset.id);
      if (sim) {
        downloadJson(sim, `Examen_${safeFileSlug(sim.studentName)}_${sim.date || localTodayIso()}.json`);
        this.view.showToast(this.model, 'Archivo JSON descargado');
      }
      return;
    }

    if (action === 'export-student-json') {
      const data = await apiClient.exportStudent(target.dataset.id);
      const stuName = data?.students?.[0]?.name || 'alumno';
      downloadJson(data, `Expediente_${safeFileSlug(stuName)}_${localTodayIso()}.json`);
      this.view.showToast(this.model, 'Expediente del alumno exportado');
      return;
    }

    if (action === 'export-all') {
      try {
        const data = await apiClient.exportBackup();
        downloadJson(data, `Respaldo_Alumnos_PermisoB_${localTodayIso()}.json`);
        this.view.showToast(this.model, 'Copia completa descargada');
      } catch (error) {
        this.showUserError(error, 'export');
      }
      return;
    }

    if (action === 'delete') {
      if (!window.confirm('¿Borrar definitivamente este examen de la ficha del alumno?')) return;
      await this.model.deleteExamById(target.dataset.id);
      this.view.showToast(this.model, 'Examen borrado');
      this.renderAndSync();
      return;
    }

    if (action === 'print') {
      window.print();
      return;
    }

    if (action === 'toggle-header-meta') {
      state.showHeaderMeta = !state.showHeaderMeta;
      this.renderAndSync();
      return;
    }

    if (action === 'toggle-timers') {
      state.showTimersDrawer = !state.showTimersDrawer;
      this.renderAndSync();
      return;
    }

    if (action === 'toggle-frequent-faults') {
      state.showFrequentFaults = !state.showFrequentFaults;
      this.view.updateSheetFaultPartials(this.model);
      return;
    }

    if (action === 'undo-last-fault') {
      const undone = await this.model.undoLastAddedFault();
      if (undone) {
        this.view.showToast(this.model, `Deshecha ${undone.code || ''} [${undone.tipo}]`);
        this.view.updateSheetFaultPartials(this.model);
      }
      return;
    }

    if (action === 'pick-zone' && state.current) {
      state.current.zone = String(target.dataset.value || '');
      await this.model.persistCurrentExam({ immediate: true });
      this.renderAndSync();
      return;
    }

    if (action === 'pick-vehicle' && state.current) {
      state.current.vehicle = String(target.dataset.value || '');
      await this.model.persistCurrentExam({ immediate: true });
      this.renderAndSync();
      return;
    }

    if (action === 'toggle-block-grid') {
      state.showBlockGrid = !state.showBlockGrid;
      this.view.updateBlockMatrixAndCatalog(this.model);
      return;
    }

    if (action === 'select-block') {
      const blk = target.dataset.block;
      state.selectedBlock = (state.selectedBlock === blk && blk !== 'ALL') ? 'ALL' : blk;
      this.view.updateBlockMatrixAndCatalog(this.model);
      return;
    }

    if (action === 'filter') {
      state.filter = target.dataset.filter;
      this.renderAndSync();
      return;
    }

    if (action === 'clear-fault-query') {
      state.query = '';
      this.renderAndSync();
      this.view.root.querySelector('#catalog-search-input')?.focus();
      return;
    }

    if (action === 'reset-fault-filters') {
      state.query = '';
      state.filter = 'ALL';
      state.selectedBlock = 'ALL';
      this.renderAndSync();
      return;
    }

    if (action === 'open-fault') {
      state.openFault = Number(target.dataset.id);
      this.renderAndSync();
      this.view.root.querySelector('#fault-note')?.focus();
      return;
    }

    if (action === 'close-sheet') {
      state.openFault = null;
      this.renderAndSync();
      return;
    }

    if (action === 'quick-add-fault') {
      const item = await this.model.addFault(target.dataset.id);
      if (item) {
        this.view.showToast(this.model, `+${item.code} [${item.tipo}] anotada`);
        this.view.updateSheetFaultPartials(this.model);
      }
      return;
    }

    if (action === 'decrement-fault') {
      const res = await this.model.decrementFault(target.dataset.id);
      if (res) {
        this.view.showToast(this.model, `−${res.item?.code || ''} [${res.removed.tipo}] retirada`);
        this.view.updateSheetFaultPartials(this.model);
      }
      return;
    }

    if (action === 'add-fault-continue') {
      const note = this.view.root.querySelector('#fault-note')?.value?.trim() || '';
      const item = await this.model.addFault(target.dataset.id, { note });
      if (item) {
        this.view.showToast(this.model, `+${item.code} [${item.tipo}] (${levelName(item.tipo)}) anotada`);
        this.renderAndSync();
      }
      return;
    }

    if (action === 'remove-fault') {
      const index = Number(target.dataset.index);
      const removed = await this.model.removeFaultAt(index);
      if (removed) {
        if (state.screen === 'sheet') this.view.updateSheetFaultPartials(this.model);
        else this.renderAndSync();
      }
      return;
    }

    if (action === 'clear-current') {
      if (!state.current?.faults?.length) return;
      if (!window.confirm('¿Anular todas las faltas anotadas en este examen?')) return;
      await this.model.clearCurrentFaults();
      this.view.updateSheetFaultPartials(this.model);
      return;
    }

    if (action === 'timer-start') return this.timers.startStopwatch(target.dataset.timer);
    if (action === 'timer-pause') return this.timers.pauseStopwatch(target.dataset.timer);
    if (action === 'timer-reset') return this.timers.resetStopwatch(target.dataset.timer);
    if (action === 'timer-save-record') return this.timers.saveParkingLap();
    if (action === 'remove-time-record') return this.timers.removeParkingLap(target.dataset.id);

    if (action === 'set-countdown') return this.timers.setCountdownPreset(target.dataset.minutes);
    if (action === 'countdown-start') return this.timers.startCountdown();
    if (action === 'countdown-pause') return this.timers.pauseCountdown();
    if (action === 'countdown-reset') return this.timers.resetCountdown();
  }

  bindEvents() {
    const root = this.view.root;

    root.addEventListener('submit', (event) => {
      const form = event.target.closest('form[data-form]');
      if (!form) return;
      event.preventDefault();
      this.handleFormSubmit(form).catch((error) => this.showUserError(error, 'general'));
    });

    root.addEventListener('input', (event) => {
      const target = event.target;

      if (target.dataset.inputKind) {
        const sanitized = sanitizeInputByType(target.dataset.inputKind, target.value);
        if (sanitized !== target.value) {
          target.value = sanitized;
        }
      }

      if (target.dataset.totpInput) {
        this.model.state.totpCode = target.value;
      }

      if (target.dataset.authField) {
        this.model.state.authForm[target.dataset.authField] = target.value;
        if (target.dataset.authField === 'username') {
          const pwdInput = this.view.root.querySelector('[data-pwd-checklist="setup-pwd-rules"]');
          if (pwdInput) this.refreshPasswordChecklist(pwdInput);
        }
      }

      if (target.dataset.newUserField) {
        this.model.state.newUserDraft[target.dataset.newUserField] = target.value;
        if (target.dataset.newUserField === 'username') {
          const pwdInput = this.view.root.querySelector('[data-pwd-checklist="new-user-pwd-rules"]');
          if (pwdInput) this.refreshPasswordChecklist(pwdInput);
        }
      }

      if (target.dataset.pwdField) {
        this.model.state.passwordDraft[target.dataset.pwdField] = target.value;
      }

      if (target.dataset.pwdChecklist) {
        this.refreshPasswordChecklist(target);
      }

      if (target.dataset.adminResetPwd) {
        this.model.state.adminResetPasswordValue = target.value;
      }

      if (target.dataset.field && this.model.state.current) {
        this.model.state.current[target.dataset.field] = target.value;
        this.model.scheduleExamSave((err) => this.showUserError(err, 'save'));
      }

      if (target.dataset.studentDraft && target.type !== 'checkbox') {
        this.model.updateStudentDraftField(target.dataset.studentDraft, target.value);
      }

      if (target.dataset.legalField) {
        this.model.state.legalDraft[target.dataset.legalField] = target.value;
      }

      if (target.dataset.presetsField) {
        this.model.state.presetsDraft[target.dataset.presetsField] = target.value;
      }

      if (target.dataset.studentField) {
        this.model.updateSelectedStudentLocal(target.dataset.studentField, target.value);
        this.view.updateStudentHeaderPreview(this.model.state.selectedStudent, this.model.state.studentExams);
        this.model.scheduleStudentSave(
          target.dataset.id,
          (res) => {
            if (res?.saved) this.view.updateStudentHeaderPreview(res.student, this.model.state.studentExams);
          },
          (err) => this.showUserError(err, 'save')
        );
      }

      if (target.dataset.timerInput) {
        this.timers.handleTimerInput(target, { immediate: false });
      }

      if (target.dataset.search === 'faults') {
        this.model.state.query = target.value;
        this.view.updateCatalogList(this.model);
        this.view.updateSearchClearButton(target);
      } else if (target.dataset.search === 'students') {
        this.model.state.studentQuery = target.value;
        this.view.updateStudentList(this.model);
        this.view.updateSearchClearButton(target);
      }
    });

    root.addEventListener('change', async (event) => {
      const target = event.target;
      try {
        if (target.dataset.newUserField && target.type === 'radio') {
          this.model.state.newUserDraft[target.dataset.newUserField] = target.value;
        }

        if (target.dataset.studentDraft === 'rgpdInformed' && target.type === 'checkbox') {
          this.model.updateStudentDraftField('rgpdInformed', Boolean(target.checked));
        }

        if (target.dataset.field && this.model.state.current) {
          this.model.state.current[target.dataset.field] = target.value;
          await this.model.persistCurrentExam({ immediate: true });
        }

        if (target.dataset.studentField) {
          this.model.updateSelectedStudentLocal(target.dataset.studentField, target.value);
          const res = await this.model.persistStudentField(target.dataset.id, { immediate: true });
          if (res?.validationError) {
            this.renderAndSync();
            return;
          }
          if (res?.restoredName !== undefined && target.dataset.studentField === 'name') {
            target.value = res.restoredName;
            this.renderAndSync();
            return;
          }
          if (res?.student) {
            this.view.updateStudentHeaderPreview(res.student, this.model.state.studentExams);
          }
        }

        if (target.dataset.timerInput) {
          this.timers.handleTimerInput(target, { immediate: true });
        }

        if (target.dataset.import === 'json') {
          await this.handleImportFile(target);
        }

        if (target.dataset.toggle === 'wake-lock') {
          this.model.setWakeLockEnabled(Boolean(target.checked));
          this.timers.sync();
          this.view.showToast(
            this.model,
            this.model.state.wakeLockEnabled ? 'Pantalla activa fijada' : 'Bloqueo normal de pantalla'
          );
        }
      } catch (error) {
        this.showUserError(error, 'general');
      }
    });

    root.addEventListener('toggle', (event) => {
      const details = event.target;
      if (!(details instanceof HTMLDetailsElement)) return;

      if (details.classList.contains('marked-strip')) {
        this.model.state.showMarkedFaults = details.open;
        return;
      }

      if (details.classList.contains('dgt-block')) {
        const state = this.model.state;
        if (state.query.trim() || state.filter !== 'ALL' || state.selectedBlock !== 'ALL') return;
        const block = details.dataset.block;
        if (!block) return;
        if (details.open) state.openBlocks.add(block);
        else state.openBlocks.delete(block);
      }
    }, true);

    root.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');
      if (!target) return;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'LABEL') return;
      event.preventDefault();
      this.handleAction(target).catch((error) => this.showUserError(error, 'general'));
    });

    root.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        const row = event.target.closest('.dir-row[data-action]');
        if (row && event.target === row) {
          event.preventDefault();
          this.handleAction(row).catch((error) => this.showUserError(error, 'general'));
        }
      }
    });

    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (this.model.state.legalModalTab) {
          this.model.state.legalModalTab = null;
          this.renderAndSync();
          return;
        }
        if (this.model.state.openFault) {
          this.model.state.openFault = null;
          this.renderAndSync();
        }
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.view.updateTimerDisplays(this.model);
      }
      this.timers.sync();
    });

    window.addEventListener('pagehide', () => {
      this.model.flushActiveExamKeepalive();
    });

    window.addEventListener('error', (event) => {
      this.showUserError(event.error || event.message, 'general');
    });

    window.addEventListener('unhandledrejection', (event) => {
      this.showUserError(event.reason, 'general');
    });
  }
}
