import { evaluateSimulation } from './rules.js';
import {
  checkPasswordRules,
  extractSimulationsFromImport,
  hasRunningTimers,
  localTodayIso,
  pauseAllTimers,
  sanitizeFaults,
  sanitizeTimers,
  validateCatalog,
  validateCountdownMinutes,
  validateExamMeta,
  validatePersonName,
  validateStudentFields,
  validateUsernameFormat
} from './validation.js';
import { apiClient, setCsrfToken } from '../services/apiClient.js';
import {
  applyThemeToDocument,
  dismissCookieNotice,
  getStoredTheme,
  getStoredWakeLockPreference,
  isCookieNoticeDismissed,
  setStoredTheme,
  setStoredWakeLockPreference
} from '../services/deviceService.js';

const DEFAULT_COUNTDOWN_MINUTES = 25;

export function emptyPresets() {
  return {
    vehicles: [],
    zones: [],
    savedVehicles: [],
    savedZones: [],
    frequentFaultIds: []
  };
}

export function presetsToDraft(presets = {}) {
  return {
    vehiclesText: (Array.isArray(presets?.savedVehicles) ? presets.savedVehicles : []).join('\n'),
    zonesText: (Array.isArray(presets?.savedZones) ? presets.savedZones : []).join('\n')
  };
}

export function emptyLegalDraft(legal = {}) {
  return {
    entityName: String(legal?.entityName || ''),
    nif: String(legal?.nif || ''),
    address: String(legal?.address || ''),
    email: String(legal?.email || ''),
    dpoContact: String(legal?.dpoContact || ''),
    retentionMonths: Number(legal?.retentionMonths || 24)
  };
}

export function makeId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function normaliseText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function emptyStudentDraft() {
  return { name: '', phone: '', email: '', notes: '', rgpdInformed: false };
}

export function emptyAuthForm() {
  return { username: '', displayName: '', password: '', confirmPassword: '' };
}

export function emptyNewUserDraft() {
  return { username: '', displayName: '', password: '', role: 'teacher' };
}

export function emptyPasswordDraft() {
  return { currentPassword: '', newPassword: '', confirmPassword: '' };
}

export function defaultTimers() {
  return sanitizeTimers({}, { makeId, nowIso });
}

export function emptySimulation(student = null) {
  const now = nowIso();
  return {
    id: makeId('sim'),
    studentId: student?.id || null,
    studentName: student?.name || '',
    date: localTodayIso(),
    zone: '',
    teacher: '',
    vehicle: '',
    generalNotes: '',
    faults: [],
    timers: defaultTimers(),
    status: 'draft',
    createdAt: now,
    updatedAt: now
  };
}

export function ensureSimulationShape(simulation, catalogById = null) {
  if (!simulation) return null;
  simulation.studentId = simulation.studentId || null;
  simulation.studentName = String(simulation.studentName || '');
  simulation.date = simulation.date || localTodayIso();
  simulation.zone = String(simulation.zone || '');
  simulation.teacher = String(simulation.teacher || '');
  simulation.vehicle = String(simulation.vehicle || '');
  simulation.generalNotes = String(simulation.generalNotes || '');
  simulation.faults = sanitizeFaults(simulation.faults, { makeId, nowIso, catalogById });
  simulation.timers = sanitizeTimers(simulation.timers, { makeId, nowIso });
  simulation.status = simulation.status === 'finalized' ? 'finalized' : 'draft';
  return simulation;
}

export function effectiveElapsedMs(timer) {
  const base = Number(timer?.elapsedMs || 0);
  if (!timer?.running || !timer.startedAt) return base;
  return Math.max(0, base + (Date.now() - Number(timer.startedAt)));
}

export function effectiveRemainingMs(timer) {
  const base = Number(timer?.remainingMs ?? timer?.durationMs ?? 0);
  if (!timer?.running || !timer.startedAt) return Math.max(0, base);
  return Math.max(0, base - (Date.now() - Number(timer.startedAt)));
}

export class AppModel {
  constructor() {
    this.state = {
      authStatus: 'checking', // 'checking' | 'setup' | 'unauthenticated' | '2fa-enroll' | '2fa-verify' | '2fa-recovery' | 'authenticated'
      currentUser: null,
      users: [],
      pending2fa: null,
      totpCode: '',
      useRecoveryCode: false,
      newRecoveryCodes: [],
      authForm: emptyAuthForm(),
      newUserDraft: emptyNewUserDraft(),
      passwordDraft: emptyPasswordDraft(),
      editingPasswordUserId: null,
      adminResetPasswordValue: '',

      screen: 'auth', // 'auth' | 'students' | 'student-detail' | 'sheet' | 'acta' | 'users'
      catalog: [],
      catalogById: new Map(),
      blocks: [],
      students: [],
      selectedStudent: null,
      studentExams: [],
      openDraftExam: null,
      current: null,
      currentPersisted: false,
      showNewStudentForm: false,
      showBackupsBar: false,
      showStudentEdit: false,
      showHeaderMeta: false,
      showTimersDrawer: false,
      showBlockGrid: true,
      showMarkedFaults: false,
      selectedBlock: 'ALL',
      query: '',
      filter: 'ALL',
      studentQuery: '',
      openBlocks: new Set(),
      openFault: null,
      toast: '',
      userAlert: null,
      busyExamId: null,
      loading: false,
      wakeLockEnabled: getStoredWakeLockPreference(),
      theme: getStoredTheme(),
      cookieNoticeDismissed: isCookieNoticeDismissed(),
      legalInfo: null,
      legalDraft: emptyLegalDraft(),
      retentionSummary: null,
      legalModalTab: null,
      presets: emptyPresets(),
      presetsDraft: presetsToDraft(),
      showFrequentFaults: true,
      lastAddedFault: null,
      studentDraft: emptyStudentDraft()
    };

    this._examPersistTimer = null;
    this._studentPersistTimer = null;
    this._lastValidStudentName = '';
  }

  async init() {
    this.state.loading = true;
    const [me, legalInfo] = await Promise.all([
      apiClient.getAuthMe(),
      apiClient.getLegalInfo().catch(() => null)
    ]);
    if (legalInfo) {
      this.state.legalInfo = legalInfo;
      this.state.legalDraft = emptyLegalDraft(legalInfo.legal);
    }
    setCsrfToken(me?.csrfToken || '');

    if (me?.needsSetup) {
      this.state.authStatus = 'setup';
      this.state.pending2fa = null;
      this.state.currentUser = null;
      this.state.screen = 'auth';
      this.state.loading = false;
      return;
    }

    if (me?.pending2fa) {
      this.state.pending2fa = me.pending2fa;
      this.state.authStatus = me.pending2fa.mode === 'verify' ? '2fa-verify' : '2fa-enroll';
      this.state.totpCode = '';
      this.state.useRecoveryCode = false;
      this.state.currentUser = null;
      this.state.screen = 'auth';
      this.state.loading = false;
      return;
    }

    if (!me?.authenticated || !me?.user) {
      this.state.authStatus = 'unauthenticated';
      this.state.pending2fa = null;
      this.state.currentUser = null;
      this.state.screen = 'auth';
      this.state.loading = false;
      return;
    }

    this.state.authStatus = 'authenticated';
    this.state.pending2fa = null;
    this.state.currentUser = me.user;
    await this.loadProtectedData();
    this.state.screen = 'students';
    this.state.loading = false;
  }

  async loadProtectedData() {
    if (!this.state.catalog.length) {
      const catData = await apiClient.getCatalog();
      const items = Array.isArray(catData?.items) ? catData.items : [];
      const blocks = Array.isArray(catData?.blocks) ? catData.blocks : [];

      this.state.catalog = items;
      this.state.blocks = blocks;
      this.state.catalogById = new Map(items.map((item) => [item.id, item]));
      this.state.openBlocks = new Set([blocks[0]?.bloque, blocks[2]?.bloque].filter(Boolean));

      const catalogErrors = validateCatalog(items);
      if (catalogErrors.length) {
        this.setUserAlert(
          'Catálogo con avisos',
          `Se detectaron ${catalogErrors.length} avisos en el catálogo de faltas.`,
          { code: 'CATALOG_WARNINGS' }
        );
      }
    }

    await Promise.all([
      this.refreshStudents(),
      this.refreshPresets()
    ]);
  }

  async refreshPresets() {
    try {
      const data = await apiClient.getPresets();
      if (data) {
        this.state.presets = {
          vehicles: Array.isArray(data.vehicles) ? data.vehicles : [],
          zones: Array.isArray(data.zones) ? data.zones : [],
          savedVehicles: Array.isArray(data.savedVehicles) ? data.savedVehicles : [],
          savedZones: Array.isArray(data.savedZones) ? data.savedZones : [],
          frequentFaultIds: Array.isArray(data.frequentFaultIds) ? data.frequentFaultIds : []
        };
        this.state.presetsDraft = presetsToDraft(this.state.presets);
      }
    } catch {
      // No bloquear la app si fallan sugerencias
    }
  }

  _clearSensitiveMemory() {
    this.cancelExamDebounce();
    this.cancelStudentDebounce();
    this.state.catalog = [];
    this.state.catalogById = new Map();
    this.state.blocks = [];
    this.state.students = [];
    this.state.selectedStudent = null;
    this.state.studentExams = [];
    this.state.openDraftExam = null;
    this.state.current = null;
    this.state.currentPersisted = false;
    this.state.users = [];
    this.state.openFault = null;
    this.state.showNewStudentForm = false;
    this.state.showBackupsBar = false;
    this.state.showStudentEdit = false;
    this.state.editingPasswordUserId = null;
    this.state.adminResetPasswordValue = '';
    this.state.studentDraft = emptyStudentDraft();
    this.state.newUserDraft = emptyNewUserDraft();
    this.state.passwordDraft = emptyPasswordDraft();
    this.state.retentionSummary = null;
    this.state.legalModalTab = null;
    this.state.presets = emptyPresets();
    this.state.presetsDraft = presetsToDraft();
    this.state.lastAddedFault = null;
  }

  async setupAdmin() {
    const form = this.state.authForm;
    const username = String(form.username || '').trim().toLowerCase();
    const displayName = String(form.displayName || '').trim() || username;
    const password = String(form.password || '');
    const confirmPassword = String(form.confirmPassword || '');

    const userErr = validateUsernameFormat(username);
    if (userErr) {
      this.setUserAlert('Usuario no válido', userErr, { code: 'VALIDATION_ERROR' });
      return false;
    }
    const nameErr = validatePersonName(displayName, { label: 'El nombre visible', required: true, maxLen: 80 });
    if (nameErr) {
      this.setUserAlert('Nombre no válido', nameErr, { code: 'VALIDATION_ERROR' });
      return false;
    }
    const pwdCheck = checkPasswordRules(password, username);
    if (!pwdCheck.valid) {
      this.setUserAlert('Contraseña débil', pwdCheck.message, { code: 'VALIDATION_ERROR' });
      return false;
    }
    if (password !== confirmPassword) {
      this.setUserAlert('Las contraseñas no coinciden', 'Escribe la misma contraseña en ambos campos.', { code: 'PASSWORD_MISMATCH' });
      return false;
    }

    const res = await apiClient.setupAdmin({ username, displayName, password });
    this.state.authForm = emptyAuthForm();
    this.state.totpCode = '';
    this.state.useRecoveryCode = false;
    this.state.pending2fa = {
      mode: res.mode || 'enroll',
      user: res.user,
      setup: res.setup || null
    };
    this.state.authStatus = this.state.pending2fa.mode === 'verify' ? '2fa-verify' : '2fa-enroll';
    this.state.screen = 'auth';
    return 'pending2fa';
  }

  async login() {
    const form = this.state.authForm;
    const username = String(form.username || '').trim().toLowerCase();
    const password = String(form.password || '');

    if (!username || !password) {
      this.setUserAlert('Faltan credenciales', 'Introduce usuario y contraseña.', { code: 'MISSING_CREDENTIALS' });
      return false;
    }

    const res = await apiClient.login({ username, password });
    this.state.authForm = emptyAuthForm();
    this.state.totpCode = '';
    this.state.useRecoveryCode = false;
    this.state.pending2fa = {
      mode: res.mode || 'verify',
      user: res.user,
      setup: res.setup || null
    };
    this.state.authStatus = this.state.pending2fa.mode === 'verify' ? '2fa-verify' : '2fa-enroll';
    this.state.screen = 'auth';
    return 'pending2fa';
  }

  async verify2fa() {
    const code = String(this.state.totpCode || '').trim();
    const useRecovery = Boolean(this.state.useRecoveryCode);
    if (!code) {
      this.setUserAlert('Código obligatorio', 'Introduce el código de verificación de 6 dígitos.', { code: 'MISSING_2FA_CODE' });
      return false;
    }
    if (!useRecovery && !/^\d{6}$/.test(code)) {
      this.setUserAlert('Formato de código inválido', 'El código de autenticación debe tener exactamente 6 números.', { code: 'INVALID_2FA_FORMAT' });
      return false;
    }

    const res = await apiClient.verify2fa({ code, useRecovery });
    setCsrfToken(res?.csrfToken || '');
    this.state.pending2fa = null;
    this.state.totpCode = '';
    this.state.useRecoveryCode = false;
    this.state.currentUser = res.user;
    await this.loadProtectedData();

    if (Array.isArray(res?.recoveryCodes) && res.recoveryCodes.length) {
      this.state.newRecoveryCodes = res.recoveryCodes;
      this.state.authStatus = '2fa-recovery';
      this.state.screen = 'auth';
      return 'recovery';
    }

    this.state.authStatus = 'authenticated';
    this.state.screen = 'students';
    return 'authenticated';
  }

  acknowledgeRecoveryCodes() {
    this.state.newRecoveryCodes = [];
    this.state.authStatus = 'authenticated';
    this.state.screen = 'students';
  }

  async cancel2fa() {
    try {
      await apiClient.cancel2fa();
    } catch {
      // Ignorar si ya expiró
    }
    this.state.pending2fa = null;
    this.state.totpCode = '';
    this.state.useRecoveryCode = false;
    this.state.newRecoveryCodes = [];
    this.state.authStatus = 'unauthenticated';
    this.state.screen = 'auth';
  }

  async logout() {
    try {
      await apiClient.logout();
    } catch {
      // Ignorar si ya había caducado
    }
    setCsrfToken('');
    this._clearSensitiveMemory();
    this.state.pending2fa = null;
    this.state.totpCode = '';
    this.state.useRecoveryCode = false;
    this.state.newRecoveryCodes = [];
    this.state.authStatus = 'unauthenticated';
    this.state.currentUser = null;
    this.state.authForm = emptyAuthForm();
    this.state.screen = 'auth';
  }

  handleSessionExpired(message = '') {
    setCsrfToken('');
    this._clearSensitiveMemory();
    this.state.pending2fa = null;
    this.state.totpCode = '';
    this.state.useRecoveryCode = false;
    this.state.newRecoveryCodes = [];
    this.state.authStatus = 'unauthenticated';
    this.state.currentUser = null;
    this.state.authForm = emptyAuthForm();
    this.state.screen = 'auth';
    if (message) {
      this.setUserAlert('Sesión cerrada', message, { code: 'AUTH_REQUIRED' });
    }
  }

  async openUsersScreen() {
    this.state.passwordDraft = emptyPasswordDraft();
    this.state.editingPasswordUserId = null;
    this.state.adminResetPasswordValue = '';
    if (this.state.currentUser?.role === 'admin') {
      const [usersRes, legalInfo, retention, presets] = await Promise.all([
        apiClient.listUsers(),
        apiClient.getLegalInfo().catch(() => null),
        apiClient.getRetentionSummary().catch(() => null),
        apiClient.getPresets().catch(() => null)
      ]);
      this.state.users = Array.isArray(usersRes?.users) ? usersRes.users : [];
      if (legalInfo) {
        this.state.legalInfo = legalInfo;
        this.state.legalDraft = emptyLegalDraft(legalInfo.legal);
      }
      if (presets) {
        this.state.presets = presets;
        this.state.presetsDraft = presetsToDraft(presets);
      }
      this.state.retentionSummary = retention;
    } else {
      this.state.users = [];
      this.state.retentionSummary = null;
    }
    this.state.screen = 'users';
  }

  dismissCookieNoticeState() {
    dismissCookieNotice();
    this.state.cookieNoticeDismissed = true;
  }

  toggleTheme() {
    const next = this.state.theme === 'dark' ? 'light' : 'dark';
    this.state.theme = next;
    setStoredTheme(next);
    applyThemeToDocument(next);
    return next;
  }

  async savePresetsFromDraft() {
    const splitLines = (raw) => String(raw || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const saved = await apiClient.updatePresets({
      vehicles: splitLines(this.state.presetsDraft?.vehiclesText),
      zones: splitLines(this.state.presetsDraft?.zonesText)
    });
    if (saved) {
      this.state.presets = saved;
      this.state.presetsDraft = presetsToDraft(saved);
    }
    return saved;
  }

  async saveLegalConfig() {
    const d = this.state.legalDraft || {};
    const res = await apiClient.updateLegalConfig({
      entityName: String(d.entityName || '').trim(),
      nif: String(d.nif || '').trim(),
      address: String(d.address || '').trim(),
      email: String(d.email || '').trim(),
      dpoContact: String(d.dpoContact || '').trim(),
      retentionMonths: Number(d.retentionMonths || 24)
    });
    const [legalInfo, retention] = await Promise.all([
      apiClient.getLegalInfo().catch(() => null),
      apiClient.getRetentionSummary().catch(() => null)
    ]);
    if (legalInfo) {
      this.state.legalInfo = legalInfo;
      this.state.legalDraft = emptyLegalDraft(legalInfo.legal);
    } else if (res?.legal) {
      this.state.legalDraft = emptyLegalDraft(res.legal);
    }
    this.state.retentionSummary = retention;
    return res?.legal;
  }

  async purgeExpiredStudents() {
    const res = await apiClient.purgeExpiredStudents();
    const [retention] = await Promise.all([
      apiClient.getRetentionSummary().catch(() => null),
      this.refreshStudents()
    ]);
    this.state.retentionSummary = retention;
    return res;
  }

  async markStudentRgpdInformed(studentId) {
    const res = await apiClient.updateStudent(studentId, { rgpdInformed: true });
    if (res?.student) {
      this.state.selectedStudent = res.student;
      await this.refreshStudents();
    }
    return res?.student;
  }

  async createUserAccount() {
    const d = this.state.newUserDraft;
    const username = String(d.username || '').trim().toLowerCase();
    const displayName = String(d.displayName || '').trim();
    const password = String(d.password || '');

    const userErr = validateUsernameFormat(username);
    if (userErr) {
      this.setUserAlert('Usuario no válido', userErr, { code: 'VALIDATION_ERROR' });
      return null;
    }
    const nameErr = validatePersonName(displayName, { label: 'El nombre visible', required: true, maxLen: 80 });
    if (nameErr) {
      this.setUserAlert('Nombre no válido', nameErr, { code: 'VALIDATION_ERROR' });
      return null;
    }
    const pwdCheck = checkPasswordRules(password, username);
    if (!pwdCheck.valid) {
      this.setUserAlert('Contraseña débil', pwdCheck.message, { code: 'VALIDATION_ERROR' });
      return null;
    }

    const res = await apiClient.createUser({
      username,
      displayName,
      password,
      role: d.role === 'admin' ? 'admin' : 'teacher'
    });
    this.state.newUserDraft = emptyNewUserDraft();
    const listRes = await apiClient.listUsers();
    this.state.users = Array.isArray(listRes?.users) ? listRes.users : [];
    return res.user;
  }

  async toggleUserActive(userId) {
    const target = this.state.users.find((u) => u.id === userId);
    if (!target) return null;
    const res = await apiClient.updateUser(userId, { active: !target.active });
    const listRes = await apiClient.listUsers();
    this.state.users = Array.isArray(listRes?.users) ? listRes.users : [];
    return res.user;
  }

  async resetUser2fa(userId) {
    const res = await apiClient.updateUser(userId, { reset2fa: true });
    const listRes = await apiClient.listUsers();
    this.state.users = Array.isArray(listRes?.users) ? listRes.users : [];
    return res.user;
  }

  async resetUserPassword(userId, newPassword) {
    const target = this.state.users.find((u) => u.id === userId);
    const pwdCheck = checkPasswordRules(newPassword, target?.username || '');
    if (!pwdCheck.valid) {
      this.setUserAlert('Contraseña débil', pwdCheck.message, { code: 'VALIDATION_ERROR' });
      return null;
    }
    const res = await apiClient.updateUser(userId, { password: String(newPassword || '') });
    this.state.editingPasswordUserId = null;
    this.state.adminResetPasswordValue = '';
    const listRes = await apiClient.listUsers();
    this.state.users = Array.isArray(listRes?.users) ? listRes.users : [];
    return res.user;
  }

  async deleteUserAccount(userId) {
    await apiClient.deleteUser(userId);
    const listRes = await apiClient.listUsers();
    this.state.users = Array.isArray(listRes?.users) ? listRes.users : [];
  }

  async changeOwnPassword() {
    const d = this.state.passwordDraft;
    const pwdCheck = checkPasswordRules(d.newPassword, this.state.currentUser?.username || '');
    if (!pwdCheck.valid) {
      this.setUserAlert('Contraseña débil', pwdCheck.message, { code: 'VALIDATION_ERROR' });
      return false;
    }
    if (String(d.newPassword || '') !== String(d.confirmPassword || '')) {
      this.setUserAlert('Las contraseñas no coinciden', 'Escribe la misma nueva contraseña en ambos campos.', { code: 'PASSWORD_MISMATCH' });
      return false;
    }
    await apiClient.changeOwnPassword({
      currentPassword: String(d.currentPassword || ''),
      newPassword: String(d.newPassword || '')
    });
    this.state.passwordDraft = emptyPasswordDraft();
    return true;
  }

  async refreshStudents() {
    const [studentsRes, draftsRes] = await Promise.all([
      apiClient.listStudents(),
      apiClient.listExams({ status: 'draft' })
    ]);
    this.state.students = Array.isArray(studentsRes?.students) ? studentsRes.students : [];
    const drafts = Array.isArray(draftsRes?.exams) ? draftsRes.exams : [];
    this.state.openDraftExam = drafts[0] || null;
  }

  async openStudentDetail(studentId) {
    const detail = await apiClient.getStudentDetail(studentId);
    this.state.selectedStudent = detail.student;
    this._lastValidStudentName = detail.student?.name || '';
    this.state.studentExams = (detail.exams || []).map((ex) => ensureSimulationShape(ex, this.state.catalogById));
    this.state.showStudentEdit = false;
    this.state.openFault = null;
    this.state.screen = 'student-detail';
  }

  async createStudent({ startExam = false } = {}) {
    if (!this.state.studentDraft.rgpdInformed) {
      this.setUserAlert(
        'Confirmación RGPD requerida',
        'Marca la casilla confirmando que el alumno ha sido informado del tratamiento de sus datos antes de guardar la ficha.',
        { code: 'RGPD_CONFIRMATION_REQUIRED' }
      );
      return { created: false };
    }
    const validationErr = validateStudentFields(this.state.studentDraft);
    if (validationErr) {
      this.setUserAlert('Revisa los datos del alumno', validationErr, { code: 'VALIDATION_ERROR' });
      return { created: false };
    }

    const name = String(this.state.studentDraft.name || '').trim();
    const existing = this.state.students.find((s) => normaliseText(s.name) === normaliseText(name));
    if (existing) {
      return { duplicateCandidate: existing };
    }

    return this.commitCreateStudent({ startExam });
  }

  async commitCreateStudent({ startExam = false } = {}) {
    const payload = {
      name: String(this.state.studentDraft.name || '').trim(),
      phone: String(this.state.studentDraft.phone || '').trim(),
      email: String(this.state.studentDraft.email || '').trim(),
      notes: String(this.state.studentDraft.notes || '').trim(),
      rgpdInformed: Boolean(this.state.studentDraft.rgpdInformed)
    };

    const res = await apiClient.createStudent(payload);
    const created = res.student;
    this.state.studentDraft = emptyStudentDraft();
    this.state.showNewStudentForm = false;
    await this.refreshStudents();

    if (startExam) {
      await this.startNewExamForStudent(created.id);
    } else {
      await this.openStudentDetail(created.id);
    }
    return { created: true, student: created };
  }

  cancelStudentDebounce() {
    window.clearTimeout(this._studentPersistTimer);
    this._studentPersistTimer = null;
  }

  cancelExamDebounce() {
    window.clearTimeout(this._examPersistTimer);
    this._examPersistTimer = null;
  }

  updateStudentDraftField(field, value) {
    if (!field) return;
    this.state.studentDraft[field] = value;
  }

  updateSelectedStudentLocal(field, value) {
    if (!this.state.selectedStudent || !field) return;
    if (!this._lastValidStudentName && this.state.selectedStudent.name) {
      this._lastValidStudentName = this.state.selectedStudent.name;
    }
    this.state.selectedStudent[field] = value;
  }

  scheduleStudentSave(studentId, onSaved, onError) {
    this.cancelStudentDebounce();
    const stu = this.state.selectedStudent;
    if (!stu || stu.id !== studentId) return;
    if (validateStudentFields(stu)) return;
    this._studentPersistTimer = window.setTimeout(() => {
      this.persistStudentField(studentId, { fromDebounce: true })
        .then((res) => onSaved?.(res))
        .catch((err) => onError?.(err));
    }, 320);
  }

  async persistStudentField(studentId, { immediate = false, fromDebounce = false } = {}) {
    if (immediate) this.cancelStudentDebounce();
    const stu = this.state.selectedStudent;
    if (!stu || stu.id !== studentId) return { saved: false };

    const trimmedName = String(stu.name || '').trim();
    if (!trimmedName) {
      if (!fromDebounce) {
        stu.name = this._lastValidStudentName || 'Alumno';
        this.setUserAlert('Nombre obligatorio', 'El nombre del alumno no puede quedar vacío.', { code: 'STUDENT_NAME_REQUIRED' });
      }
      return { saved: false, restoredName: stu.name };
    }

    const validationErr = validateStudentFields(stu);
    if (validationErr) {
      if (!fromDebounce) {
        this.setUserAlert('Formato no válido', validationErr, { code: 'VALIDATION_ERROR' });
      }
      return { saved: false, validationError: validationErr };
    }

    const res = await apiClient.updateStudent(stu.id, {
      name: trimmedName,
      phone: String(stu.phone || '').trim(),
      email: String(stu.email || '').trim(),
      notes: String(stu.notes || '')
    });
    this.state.selectedStudent = res.student;
    this._lastValidStudentName = res.student.name;

    this.state.studentExams.forEach((ex) => {
      ex.studentName = res.student.name;
    });
    if (this.state.current?.studentId === res.student.id) {
      this.state.current.studentName = res.student.name;
    }

    await this.refreshStudents();
    return { saved: true, student: res.student };
  }

  async deleteSelectedStudent(studentId) {
    this.cancelStudentDebounce();
    await apiClient.deleteStudent(studentId);
    if (this.state.current?.studentId === studentId) {
      this.state.current = null;
      this.state.currentPersisted = false;
    }
    this.state.selectedStudent = null;
    this.state.studentExams = [];
    this.state.showStudentEdit = false;
    await this.refreshStudents();
    this.state.screen = 'students';
  }

  isCurrentUntouched() {
    const sim = this.state.current;
    if (!sim) return true;
    const noFaults = !sim.faults || sim.faults.length === 0;
    const noMeta = !sim.zone?.trim() && !sim.teacher?.trim() && !sim.vehicle?.trim() && !sim.generalNotes?.trim();
    const noTime = effectiveElapsedMs(sim.timers?.exam) === 0
      && effectiveElapsedMs(sim.timers?.parking) === 0
      && !(sim.timers?.parking?.records?.length)
      && !hasRunningTimers(sim.timers);
    return noFaults && noMeta && noTime;
  }

  async startNewExamForStudent(studentId) {
    if (this.state.current && this.state.currentPersisted && hasRunningTimers(this.state.current.timers)) {
      pauseAllTimers(this.state.current.timers);
      await this.persistCurrentExam({ immediate: true });
    }

    let student = this.state.selectedStudent?.id === studentId
      ? this.state.selectedStudent
      : this.state.students.find((s) => s.id === studentId);

    if (!student) {
      const detail = await apiClient.getStudentDetail(studentId);
      student = detail.student;
    }

    this.state.selectedStudent = student;
    this._lastValidStudentName = student.name;
    this.state.current = ensureSimulationShape(emptySimulation(student), this.state.catalogById);
    if (!this.state.current.teacher && this.state.currentUser?.displayName) {
      this.state.current.teacher = this.state.currentUser.displayName;
    }
    this.state.currentPersisted = false;
    this.state.query = '';
    this.state.filter = 'ALL';
    this.state.selectedBlock = 'ALL';
    this.state.showHeaderMeta = false;
    this.state.showMarkedFaults = false;
    this.state.lastAddedFault = null;
    this.state.openFault = null;
    this.state.screen = 'sheet';
    return student;
  }

  async persistCurrentExam({ immediate = false } = {}) {
    if (immediate) this.cancelExamDebounce();
    const sim = this.state.current;
    if (!sim) return null;
    ensureSimulationShape(sim, this.state.catalogById);

    if (sim.status === 'finalized' && hasRunningTimers(sim.timers)) {
      sim.status = 'draft';
    }

    const payload = {
      id: sim.id,
      studentId: sim.studentId,
      studentName: sim.studentName,
      date: sim.date,
      zone: sim.zone,
      teacher: sim.teacher,
      vehicle: sim.vehicle,
      generalNotes: sim.generalNotes,
      faults: sim.faults,
      timers: sim.timers,
      status: sim.status
    };

    const res = this.state.currentPersisted
      ? await apiClient.updateExam(sim.id, payload)
      : await apiClient.createExam(payload);

    this.state.current = ensureSimulationShape(res.exam, this.state.catalogById);
    this.state.currentPersisted = true;
    await this.refreshStudents();
    return this.state.current;
  }

  scheduleExamSave(onError) {
    this.cancelExamDebounce();
    if (this.state.current && validateExamMeta(this.state.current)) return;
    this._examPersistTimer = window.setTimeout(() => {
      this.persistCurrentExam().catch((err) => onError?.(err));
    }, 300);
  }

  async finalizeCurrentExam() {
    this.cancelExamDebounce();
    const sim = this.state.current;
    if (!sim) return null;

    pauseAllTimers(sim.timers);
    sim.status = 'finalized';

    const payload = {
      id: sim.id,
      studentId: sim.studentId,
      studentName: sim.studentName,
      date: sim.date,
      zone: sim.zone,
      teacher: sim.teacher,
      vehicle: sim.vehicle,
      generalNotes: sim.generalNotes,
      faults: sim.faults,
      timers: sim.timers,
      status: 'finalized'
    };

    const res = this.state.currentPersisted
      ? await apiClient.finalizeExam(sim.id, payload)
      : await apiClient.createExam(payload);

    this.state.current = ensureSimulationShape(res.exam, this.state.catalogById);
    this.state.currentPersisted = true;
    this.state.lastAddedFault = null;
    await Promise.all([
      this.refreshStudents(),
      this.refreshPresets()
    ]);

    const targetStudentId = this.state.current.studentId || this.state.selectedStudent?.id;
    if (targetStudentId) {
      await this.openStudentDetail(targetStudentId);
    } else {
      this.state.screen = 'students';
    }
    return this.state.current;
  }

  async leaveCurrentExamToStudent() {
    this.cancelExamDebounce();
    const targetStudentId = this.state.current?.studentId || this.state.selectedStudent?.id;
    let savedMessage = '';

    if (this.state.current) {
      if (this.isCurrentUntouched() && !this.state.currentPersisted) {
        this.state.current = null;
        this.state.currentPersisted = false;
      } else {
        if (hasRunningTimers(this.state.current.timers)) {
          pauseAllTimers(this.state.current.timers);
        }
        await this.persistCurrentExam({ immediate: true });
        await this.refreshPresets();
        savedMessage = this.state.current.status === 'finalized'
          ? 'Cambios guardados'
          : 'Guardado como examen en curso';
      }
    }

    this.state.lastAddedFault = null;

    if (targetStudentId) {
      await this.openStudentDetail(targetStudentId);
    } else {
      await this.refreshStudents();
      this.state.screen = 'students';
    }
    return savedMessage;
  }

  async loadExamForEdit(examId) {
    const res = await apiClient.getExam(examId);
    const exam = ensureSimulationShape(res.exam, this.state.catalogById);
    this.state.current = exam;
    this.state.currentPersisted = true;
    if (exam.studentId) {
      const stu = this.state.students.find((s) => s.id === exam.studentId);
      if (stu) {
        this.state.selectedStudent = stu;
        this._lastValidStudentName = stu.name;
      }
    }
    this.state.showMarkedFaults = false;
    this.state.lastAddedFault = null;
    this.state.openFault = null;
    this.state.screen = 'sheet';
    return exam;
  }

  async openExamActa(examId) {
    const res = await apiClient.getExam(examId);
    const exam = ensureSimulationShape(res.exam, this.state.catalogById);
    if (exam.status === 'finalized' && hasRunningTimers(exam.timers)) {
      pauseAllTimers(exam.timers);
      await apiClient.finalizeExam(exam.id, { timers: exam.timers });
    }
    this.state.current = exam;
    this.state.currentPersisted = true;
    if (exam.studentId && (!this.state.selectedStudent || this.state.selectedStudent.id !== exam.studentId)) {
      const detail = await apiClient.getStudentDetail(exam.studentId);
      this.state.selectedStudent = detail.student;
      this.state.studentExams = detail.exams || [];
    }
    this.state.openFault = null;
    this.state.screen = 'acta';
    return exam;
  }

  async deleteExamById(examId) {
    await apiClient.deleteExam(examId);
    if (this.state.current?.id === examId) {
      this.state.current = null;
      this.state.currentPersisted = false;
    }
    if (this.state.selectedStudent) {
      await this.openStudentDetail(this.state.selectedStudent.id);
    }
    await Promise.all([
      this.refreshStudents(),
      this.refreshPresets()
    ]);
  }

  async refreshPresets() {
    try {
      const data = await apiClient.getPresets();
      if (data) {
        this.state.presets = {
          vehicles: Array.isArray(data.vehicles) ? data.vehicles : [],
          zones: Array.isArray(data.zones) ? data.zones : [],
          savedVehicles: Array.isArray(data.savedVehicles) ? data.savedVehicles : [],
          savedZones: Array.isArray(data.savedZones) ? data.savedZones : [],
          frequentFaultIds: Array.isArray(data.frequentFaultIds) ? data.frequentFaultIds : []
        };
        this.state.presetsDraft = presetsToDraft(this.state.presets);
      }
    } catch {
      // No bloquear la app si fallan sugerencias
    }
  }

  async addFault(catalogId, { note = '' } = {}) {
    const item = this.state.catalogById.get(Number(catalogId));
    if (!item || !this.state.current) return null;

    const uid = makeId('fault');
    this.state.current.faults.push({
      uid,
      faultId: item.id,
      tipo: item.tipo,
      note,
      snapshot: { ...item },
      createdAt: nowIso()
    });
    this.state.openFault = null;
    await this.persistCurrentExam({ immediate: true });
    this.state.lastAddedFault = {
      examId: this.state.current.id,
      uid,
      code: item.code,
      tipo: item.tipo,
      falta: item.falta
    };
    return item;
  }

  async undoLastAddedFault() {
    const last = this.state.lastAddedFault;
    const faults = this.state.current?.faults;
    if (!last || !faults || this.state.current.id !== last.examId) return null;

    const idx = faults.findIndex((f) => f.uid === last.uid);
    this.state.lastAddedFault = null;
    if (idx === -1) return null;

    const removed = faults.splice(idx, 1)[0];
    await this.persistCurrentExam({ immediate: true });
    return {
      code: last.code || removed?.snapshot?.code || '',
      tipo: last.tipo || removed?.tipo || 'L',
      falta: last.falta || removed?.snapshot?.falta || 'Falta'
    };
  }

  async decrementFault(catalogId) {
    const faultId = Number(catalogId);
    const faults = this.state.current?.faults || [];
    for (let i = faults.length - 1; i >= 0; i -= 1) {
      if (faults[i].faultId === faultId) {
        const removed = faults.splice(i, 1)[0];
        if (this.state.lastAddedFault?.uid === removed?.uid) {
          this.state.lastAddedFault = null;
        }
        const item = this.state.catalogById.get(faultId);
        await this.persistCurrentExam({ immediate: true });
        return { item, removed };
      }
    }
    return null;
  }

  async removeFaultAt(index) {
    const faults = this.state.current?.faults;
    if (!faults || !Number.isInteger(index) || index < 0 || index >= faults.length) return false;
    const removed = faults.splice(index, 1)[0];
    if (this.state.lastAddedFault?.uid === removed?.uid) {
      this.state.lastAddedFault = null;
    }
    await this.persistCurrentExam({ immediate: true });
    return true;
  }

  async clearCurrentFaults() {
    if (!this.state.current?.faults?.length) return false;
    this.state.current.faults = [];
    this.state.lastAddedFault = null;
    await this.persistCurrentExam({ immediate: true });
    return true;
  }

  setStopwatchRunning(key, running) {
    const sim = this.state.current;
    if (!sim?.timers?.[key]) return null;
    const timer = sim.timers[key];
    if (running && !timer.running) {
      if (sim.status === 'finalized') sim.status = 'draft';
      timer.running = true;
      timer.startedAt = Date.now();
    } else if (!running && timer.running) {
      timer.elapsedMs = effectiveElapsedMs(timer);
      timer.running = false;
      timer.startedAt = null;
    }
    return timer;
  }

  resetStopwatch(key) {
    const timer = this.state.current?.timers?.[key];
    if (!timer) return;
    timer.elapsedMs = 0;
    timer.running = false;
    timer.startedAt = null;
  }

  saveParkingLap() {
    const timer = this.state.current?.timers?.parking;
    if (!timer) return null;
    const elapsedMs = effectiveElapsedMs(timer);
    if (elapsedMs <= 0) return null;
    const rec = {
      id: makeId('time'),
      label: String(timer.label || 'Maniobra').trim() || 'Maniobra',
      elapsedMs,
      note: '',
      createdAt: nowIso()
    };
    timer.records.unshift(rec);
    timer.elapsedMs = 0;
    timer.running = false;
    timer.startedAt = null;
    return rec;
  }

  removeParkingLap(recordId) {
    const parking = this.state.current?.timers?.parking;
    if (!parking) return;
    parking.records = parking.records.filter((r) => r.id !== recordId);
  }

  applyCountdownMinutes(value) {
    const countdown = this.state.current?.timers?.countdown;
    if (!countdown) return;
    const minutes = validateCountdownMinutes(value);
    countdown.durationMs = minutes * 60 * 1000;
    countdown.remainingMs = countdown.durationMs;
    countdown.running = false;
    countdown.startedAt = null;
    countdown.endedAt = null;
  }

  startCountdown() {
    const sim = this.state.current;
    const countdown = sim?.timers?.countdown;
    if (!countdown) return;
    if (sim.status === 'finalized') sim.status = 'draft';
    if (effectiveRemainingMs(countdown) <= 0) {
      countdown.remainingMs = countdown.durationMs;
    }
    countdown.running = true;
    countdown.startedAt = Date.now();
    countdown.endedAt = null;
  }

  pauseCountdown() {
    const countdown = this.state.current?.timers?.countdown;
    if (!countdown) return;
    countdown.remainingMs = effectiveRemainingMs(countdown);
    countdown.running = false;
    countdown.startedAt = null;
  }

  resetCountdown() {
    const countdown = this.state.current?.timers?.countdown;
    if (!countdown) return;
    countdown.remainingMs = countdown.durationMs;
    countdown.running = false;
    countdown.startedAt = null;
    countdown.endedAt = null;
  }

  async resolveExamById(examId) {
    if (this.state.current && this.state.current.id === examId) {
      return ensureSimulationShape(this.state.current, this.state.catalogById);
    }
    const localMatch = this.state.studentExams.find((ex) => ex.id === examId);
    if (localMatch) return ensureSimulationShape(localMatch, this.state.catalogById);
    const res = await apiClient.getExam(examId);
    return res?.exam ? ensureSimulationShape(res.exam, this.state.catalogById) : null;
  }

  async importBackupJson(parsedPayload) {
    const { simulations, students } = extractSimulationsFromImport(parsedPayload);
    const result = await apiClient.importBackup({ students, simulations });
    this.state.showBackupsBar = false;
    await this.refreshStudents();
    return result;
  }

  setWakeLockEnabled(enabled) {
    this.state.wakeLockEnabled = Boolean(enabled);
    setStoredWakeLockPreference(this.state.wakeLockEnabled);
  }

  calculateCurrent() {
    return evaluateSimulation(this.state.current?.faults || []);
  }

  faultCountsByCatalogId() {
    const counts = new Map();
    for (const item of this.state.current?.faults || []) {
      if (item.faultId != null) {
        counts.set(item.faultId, (counts.get(item.faultId) || 0) + 1);
      }
    }
    return counts;
  }

  faultCountsByBlock() {
    const counts = new Map();
    for (const item of this.state.current?.faults || []) {
      const cat = item.faultId != null ? this.state.catalogById.get(item.faultId) : null;
      const bloque = cat?.bloque || item.snapshot?.bloque;
      if (bloque) counts.set(bloque, (counts.get(bloque) || 0) + 1);
    }
    return counts;
  }

  setUserAlert(title, message, { type = 'error', code = '' } = {}) {
    this.state.userAlert = { title, message, type, code };
  }

  clearUserAlert() {
    if (!this.state.userAlert) return false;
    this.state.userAlert = null;
    return true;
  }

  flushActiveExamKeepalive() {
    const sim = this.state.current;
    if (this.state.authStatus !== 'authenticated') return;
    if (!sim || !this.state.currentPersisted || this.state.screen !== 'sheet') return;
    if (!hasRunningTimers(sim.timers)) return;
    apiClient.flushExamKeepalive(sim.id, {
      date: sim.date,
      zone: sim.zone,
      teacher: sim.teacher,
      vehicle: sim.vehicle,
      generalNotes: sim.generalNotes,
      faults: sim.faults,
      timers: sim.timers,
      status: sim.status
    }).catch(() => {});
  }
}
