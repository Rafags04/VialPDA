import { evaluateSimulation } from './rules.js';
import {
  extractSimulationsFromImport,
  hasRunningTimers,
  localTodayIso,
  pauseAllTimers,
  sanitizeFaults,
  sanitizeTimers,
  validateCatalog,
  validateCountdownMinutes
} from './validation.js';
import { apiClient } from '../services/apiClient.js';
import { getStoredWakeLockPreference, setStoredWakeLockPreference } from '../services/deviceService.js';

const DEFAULT_COUNTDOWN_MINUTES = 25;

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
  return { name: '', phone: '', email: '', notes: '' };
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
      screen: 'students', // 'students' | 'student-detail' | 'sheet' | 'acta'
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
      studentDraft: emptyStudentDraft()
    };

    this._examPersistTimer = null;
    this._studentPersistTimer = null;
    this._lastValidStudentName = '';
  }

  async init() {
    this.state.loading = true;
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

    await this.refreshStudents();
    this.state.screen = 'students';
    this.state.loading = false;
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
    const name = String(this.state.studentDraft.name || '').trim();
    if (!name) {
      this.setUserAlert('Campo obligatorio', 'Introduce apellidos y nombre del alumno.', { code: 'STUDENT_NAME_REQUIRED' });
      return { created: false };
    }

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
      notes: String(this.state.studentDraft.notes || '').trim()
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
      // Mientras escribe con debounce no forzamos alerta ni sobreescribimos aún; en blur/change sí restauramos (Bug #6)
      if (!fromDebounce) {
        stu.name = this._lastValidStudentName || 'Alumno';
        this.setUserAlert('Nombre obligatorio', 'El nombre del alumno no puede quedar vacío.', { code: 'STUDENT_NAME_REQUIRED' });
      }
      return { saved: false, restoredName: stu.name };
    }

    const res = await apiClient.updateStudent(stu.id, {
      name: trimmedName,
      phone: String(stu.phone || '').trim(),
      email: String(stu.email || '').trim(),
      notes: String(stu.notes || '')
    });
    this.state.selectedStudent = res.student;
    this._lastValidStudentName = res.student.name;

    // Sincronizar nombre también en la lista de exámenes visible en memoria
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
    // Si había otro examen corriendo en memoria, pausarlo y guardarlo antes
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
    this.state.currentPersisted = false;
    this.state.query = '';
    this.state.filter = 'ALL';
    this.state.selectedBlock = 'ALL';
    this.state.showHeaderMeta = false;
    this.state.showMarkedFaults = false;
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
      // Consistencia: si tiene cronómetros corriendo, pasa a borrador (Bug #2)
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
    await this.refreshStudents();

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
        savedMessage = this.state.current.status === 'finalized'
          ? 'Cambios guardados'
          : 'Guardado como examen en curso';
      }
    }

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
    this.state.openFault = null;
    this.state.screen = 'sheet';
    return exam;
  }

  async openExamActa(examId) {
    const res = await apiClient.getExam(examId);
    const exam = ensureSimulationShape(res.exam, this.state.catalogById);
    // Si el acta estaba cerrada pero por cualquier motivo llegase un timer antiguo corriendo, pausar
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
    await this.refreshStudents();
  }

  async addFault(catalogId, { note = '' } = {}) {
    const item = this.state.catalogById.get(Number(catalogId));
    if (!item || !this.state.current) return null;

    this.state.current.faults.push({
      uid: makeId('fault'),
      faultId: item.id,
      tipo: item.tipo,
      note,
      snapshot: { ...item },
      createdAt: nowIso()
    });
    this.state.openFault = null;
    await this.persistCurrentExam({ immediate: true });
    return item;
  }

  async decrementFault(catalogId) {
    const faultId = Number(catalogId);
    const faults = this.state.current?.faults || [];
    for (let i = faults.length - 1; i >= 0; i -= 1) {
      if (faults[i].faultId === faultId) {
        const removed = faults.splice(i, 1)[0];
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
    faults.splice(index, 1);
    await this.persistCurrentExam({ immediate: true });
    return true;
  }

  async clearCurrentFaults() {
    if (!this.state.current?.faults?.length) return false;
    this.state.current.faults = [];
    await this.persistCurrentExam({ immediate: true });
    return true;
  }

  setStopwatchRunning(key, running) {
    const sim = this.state.current;
    if (!sim?.timers?.[key]) return null;
    const timer = sim.timers[key];
    if (running && !timer.running) {
      // Si se edita un examen ya finalizado e inicia cronómetro, pasa a borrador (Bug #2)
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
