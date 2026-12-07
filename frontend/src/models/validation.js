import { userError } from './userErrors.js';

const VALID_TYPES = new Set(['L', 'D', 'E']);
const MAX_IMPORT_SIZE_BYTES = 8 * 1024 * 1024;
const DEFAULT_COUNTDOWN_MS = 25 * 60 * 1000;

const USERNAME_RE = /^[a-z][a-z0-9._-]{2,31}$/;
const PHONE_RE = /^\d{9,15}$/;
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const VEHICLE_RE = /^[A-Z0-9 -]{2,20}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Filtra en tiempo real los caracteres permitidos según el tipo de campo.
 */
export function sanitizeInputByType(kind, value) {
  const raw = String(value ?? '');
  switch (kind) {
    case 'phone':
      return raw.replace(/\D+/g, '').slice(0, 15);
    case 'username':
      return raw.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 32);
    case 'personName':
      return raw.replace(/[\d!@#$%^&*()_+=[\]{};:"\\|<>/?~`]/g, '').slice(0, 120);
    case 'email':
      return raw.replace(/\s+/g, '').slice(0, 120);
    case 'vehicle':
      return raw.toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 20);
    case 'totp':
      return raw.replace(/\D+/g, '').slice(0, 6);
    case 'recoveryCode':
      return raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 9);
    case 'minutes':
      return raw.replace(/\D+/g, '').slice(0, 3);
    default:
      return raw;
  }
}

export function checkPasswordRules(password, username = '') {
  const pwd = String(password ?? '');
  const cleanUser = String(username || '').trim().toLowerCase();
  const rules = {
    length: pwd.length >= 8 && pwd.length <= 128,
    upper: /[A-Z]/.test(pwd),
    lower: /[a-z]/.test(pwd),
    digit: /\d/.test(pwd),
    symbol: /[^A-Za-z0-9\s]/.test(pwd),
    noSpaces: !/\s/.test(pwd),
    noUsername: cleanUser.length < 3 || !pwd.toLowerCase().includes(cleanUser)
  };

  let message = '';
  if (!rules.length) message = 'La contraseña debe tener entre 8 y 128 caracteres.';
  else if (!rules.noSpaces) message = 'La contraseña no puede contener espacios.';
  else if (!rules.upper) message = 'La contraseña debe incluir al menos una letra mayúscula.';
  else if (!rules.lower) message = 'La contraseña debe incluir al menos una letra minúscula.';
  else if (!rules.digit) message = 'La contraseña debe incluir al menos un número.';
  else if (!rules.symbol) message = 'La contraseña debe incluir al menos un símbolo (ej. ! @ # $ % _ -).';
  else if (!rules.noUsername) message = 'La contraseña no puede contener tu nombre de usuario.';

  return {
    valid: Object.values(rules).every(Boolean),
    rules,
    message
  };
}

export function validateUsernameFormat(username) {
  const clean = String(username || '').trim().toLowerCase();
  if (!USERNAME_RE.test(clean)) {
    return 'El usuario debe empezar por letra y tener entre 3 y 32 caracteres (minúsculas, números, ".", "_" o "-").';
  }
  return '';
}

export function validatePersonName(value, { label = 'El nombre', required = true, maxLen = 120 } = {}) {
  const collapsed = String(value || '').replace(/\s+/g, ' ').trim();
  if (!collapsed) {
    return required ? `${label} es obligatorio.` : '';
  }
  if (collapsed.length < 2 || collapsed.length > maxLen) {
    return `${label} debe tener entre 2 y ${maxLen} caracteres.`;
  }
  if (/\d/.test(collapsed)) {
    return `${label} no puede contener números.`;
  }
  if (!/^[\p{L} \-'’.,]+$/u.test(collapsed) || !/\p{L}/u.test(collapsed)) {
    return `${label} solo admite letras y puntuación básica.`;
  }
  return '';
}

export function validateStudentFields({ name = '', phone = '', email = '' } = {}) {
  const nameErr = validatePersonName(name, { label: 'El nombre del alumno', required: true, maxLen: 120 });
  if (nameErr) return nameErr;

  const cleanPhone = String(phone || '').replace(/\s+/g, '');
  if (cleanPhone && !PHONE_RE.test(cleanPhone)) {
    return 'El teléfono debe tener entre 9 y 15 dígitos numéricos (sin letras ni símbolos).';
  }

  const cleanEmail = String(email || '').trim();
  if (cleanEmail && (cleanEmail.length > 120 || !EMAIL_RE.test(cleanEmail))) {
    return 'El correo electrónico no tiene un formato válido.';
  }
  return '';
}

export function validateExamMeta({ date = '', teacher = '', vehicle = '' } = {}) {
  const cleanDate = String(date || '').trim();
  if (cleanDate && (!ISO_DATE_RE.test(cleanDate) || !parseLocalDate(cleanDate))) {
    return 'La fecha del examen no es válida.';
  }
  const teacherErr = validatePersonName(teacher, { label: 'El nombre del profesor/evaluador', required: false, maxLen: 120 });
  if (teacherErr) return teacherErr;

  const cleanVehicle = String(vehicle || '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (cleanVehicle && !VEHICLE_RE.test(cleanVehicle)) {
    return 'La matrícula/vehículo solo admite letras, números, espacios o guiones (2–20 caracteres).';
  }
  return '';
}

export function localTodayIso(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDate(value) {
  if (!value) return null;
  const str = String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const date = new Date(year, month, day);
    if (date.getFullYear() === year && date.getMonth() === month && date.getDate() === day) {
      return date;
    }
    return null;
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDateEs(value, fallback = 'Sin fecha') {
  if (!value) return fallback;
  const date = parseLocalDate(value);
  if (!date) return String(value);
  try {
    return new Intl.DateTimeFormat('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(date);
  } catch {
    return String(value);
  }
}

export function validateCountdownMinutes(value) {
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 1) return 1;
  if (minutes > 180) return 180;
  return Math.round(minutes);
}

export function validateCatalog(catalog) {
  const errors = [];
  if (!Array.isArray(catalog)) return ['El catálogo de faltas no es una lista.'];

  const ids = new Set();

  catalog.forEach((item, index) => {
    if (!Number.isInteger(item.id)) {
      errors.push(`Falta ${index + 1}: id inválido.`);
    }

    if (ids.has(item.id)) {
      errors.push(`Falta ${index + 1}: id duplicado ${item.id}.`);
    }

    ids.add(item.id);

    if (!VALID_TYPES.has(item.tipo)) {
      errors.push(`Falta ${item.id}: tipo inválido.`);
    }

    if (!String(item.falta || '').trim()) {
      errors.push(`Falta ${item.id}: falta sin texto.`);
    }

    if (!String(item.bloque || '').trim()) {
      errors.push(`Falta ${item.id}: bloque vacío.`);
    }
  });

  return errors;
}

export function validateSimulationForPdf(simulation) {
  if (!simulation || typeof simulation !== 'object') {
    throw userError('No hay una simulación activa para generar el PDF.', {
      title: 'No hay simulación activa',
      code: 'NO_ACTIVE_SIMULATION'
    });
  }

  const warnings = [];

  if (!String(simulation.studentName || '').trim()) {
    warnings.push('No has indicado el nombre del alumno/a.');
  }

  if (!simulation.date) {
    warnings.push('No has indicado la fecha de la simulación.');
  }

  return warnings;
}

export function validateImportFile(file) {
  if (!file) {
    throw userError('No se ha seleccionado ningún archivo.', {
      title: 'Archivo no seleccionado',
      code: 'NO_FILE_SELECTED'
    });
  }

  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    throw userError('El archivo es demasiado grande. Exporta una copia más pequeña o importa menos simulaciones.', {
      title: 'Archivo demasiado grande',
      code: 'IMPORT_TOO_LARGE'
    });
  }

  const name = String(file.name || '').toLowerCase();

  if (name && !name.endsWith('.json')) {
    throw userError('El archivo debe ser una copia .json exportada desde el simulador.', {
      title: 'Tipo de archivo no válido',
      code: 'IMPORT_NOT_JSON'
    });
  }
}

function isSingleSimulationObject(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  if ('simulations' in payload || 'exams' in payload || 'students' in payload) return false;
  return ['faults', 'timers', 'studentName', 'studentId', 'date', 'status'].some((key) => key in payload);
}

export function extractSimulationsFromImport(payload) {
  // Acepta array, objeto {simulations/exams, students} o examen individual exportado desde Acta (Bug #5)
  if (isSingleSimulationObject(payload)) {
    return { simulations: [payload], students: [], invalidIndexes: [] };
  }

  const simulations = Array.isArray(payload)
    ? payload
    : (Array.isArray(payload?.simulations) ? payload.simulations : payload?.exams);
  const students = !Array.isArray(payload) && Array.isArray(payload?.students) ? payload.students : [];

  if (!Array.isArray(simulations) && !students.length) {
    throw userError('La copia no tiene el formato esperado. Debe contener simulaciones o alumnos.', {
      title: 'Copia no compatible',
      code: 'IMPORT_BAD_SHAPE'
    });
  }

  const simList = Array.isArray(simulations) ? simulations : [];

  if (!simList.length && !students.length) {
    throw userError('La copia está vacía y no contiene datos para importar.', {
      title: 'Copia vacía',
      code: 'IMPORT_EMPTY'
    });
  }

  const valid = [];
  const invalidIndexes = [];

  simList.forEach((sim, index) => {
    if (sim && typeof sim === 'object' && !Array.isArray(sim)) {
      valid.push(sim);
    } else {
      invalidIndexes.push(index + 1);
    }
  });

  if (!valid.length && !students.length) {
    throw userError('No se ha encontrado ninguna simulación válida dentro del archivo.', {
      title: 'Copia no válida',
      code: 'IMPORT_NO_VALID_ROWS'
    });
  }

  return { simulations: valid, students, invalidIndexes };
}

export function sanitizeFaults(faults, { makeId, nowIso, catalogById = null }) {
  if (!Array.isArray(faults)) return [];
  const now = nowIso();
  return faults
    .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
    .map((item) => {
      const rawId = Number(item.faultId ?? item.id);
      const faultId = Number.isInteger(rawId) ? rawId : null;
      const catalogItem = faultId !== null && catalogById ? catalogById.get(faultId) : null;
      const rawTipo = item.tipo || item.snapshot?.tipo || catalogItem?.tipo || 'L';
      const tipo = VALID_TYPES.has(rawTipo) ? rawTipo : 'L';
      const snapshotSource = (item.snapshot && typeof item.snapshot === 'object') ? item.snapshot : (catalogItem || item);
      return {
        uid: String(item.uid || '').trim() || makeId('fault'),
        faultId,
        tipo,
        note: String(item.note || '').slice(0, 1000),
        snapshot: {
          id: faultId ?? snapshotSource.id ?? 0,
          bloque: String(snapshotSource.bloque || 'General').slice(0, 160),
          tipo,
          nivel: String(snapshotSource.nivel || '').slice(0, 40),
          falta: String(snapshotSource.falta || 'Falta registrada').slice(0, 400),
          obs: String(snapshotSource.obs || '').slice(0, 600)
        },
        createdAt: String(item.createdAt || now).slice(0, 40)
      };
    });
}

export function sanitizeTimers(timers, { makeId, nowIso }) {
  const src = timers && typeof timers === 'object' ? timers : {};
  const examSrc = src.exam && typeof src.exam === 'object' ? src.exam : {};
  const parkingSrc = src.parking && typeof src.parking === 'object' ? src.parking : {};
  const countdownSrc = src.countdown && typeof src.countdown === 'object' ? src.countdown : {};

  const safeMs = (val, fallback = 0) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
  };
  const safeStartedAt = (running, val) => {
    if (!running) return null;
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  const durationMs = safeMs(countdownSrc.durationMs, DEFAULT_COUNTDOWN_MS) || DEFAULT_COUNTDOWN_MS;
  const remainingRaw = countdownSrc.remainingMs !== undefined ? safeMs(countdownSrc.remainingMs, durationMs) : durationMs;

  const examRunning = Boolean(examSrc.running);
  const parkingRunning = Boolean(parkingSrc.running);
  const countdownRunning = Boolean(countdownSrc.running);

  const records = Array.isArray(parkingSrc.records)
    ? parkingSrc.records
        .filter((rec) => rec && typeof rec === 'object')
        .map((rec) => ({
          id: String(rec.id || '').trim() || makeId('time'),
          label: String(rec.label || 'Maniobra').slice(0, 80),
          elapsedMs: safeMs(rec.elapsedMs, 0),
          note: String(rec.note || '').slice(0, 240),
          createdAt: String(rec.createdAt || rec.date || nowIso()).slice(0, 40)
        }))
    : [];

  return {
    exam: {
      label: String(examSrc.label || 'Examen completo').slice(0, 80),
      elapsedMs: safeMs(examSrc.elapsedMs, 0),
      running: examRunning && safeStartedAt(examRunning, examSrc.startedAt) !== null,
      startedAt: safeStartedAt(examRunning, examSrc.startedAt)
    },
    parking: {
      label: String(parkingSrc.label || 'Maniobra').slice(0, 80),
      elapsedMs: safeMs(parkingSrc.elapsedMs, 0),
      running: parkingRunning && safeStartedAt(parkingRunning, parkingSrc.startedAt) !== null,
      startedAt: safeStartedAt(parkingRunning, parkingSrc.startedAt),
      records
    },
    countdown: {
      label: String(countdownSrc.label || 'Examen temporizado').slice(0, 80),
      durationMs,
      remainingMs: Math.min(durationMs * 2, remainingRaw),
      running: countdownRunning && safeStartedAt(countdownRunning, countdownSrc.startedAt) !== null,
      startedAt: safeStartedAt(countdownRunning, countdownSrc.startedAt),
      endedAt: countdownSrc.endedAt ? String(countdownSrc.endedAt).slice(0, 40) : null
    }
  };
}

export function pauseAllTimers(timers, nowMs = Date.now()) {
  if (!timers || typeof timers !== 'object') return false;
  let changed = false;

  for (const key of ['exam', 'parking']) {
    const t = timers[key];
    if (t?.running) {
      const base = Number(t.elapsedMs || 0);
      const delta = t.startedAt ? Math.max(0, nowMs - Number(t.startedAt)) : 0;
      t.elapsedMs = Math.max(0, base + delta);
      t.running = false;
      t.startedAt = null;
      changed = true;
    }
  }

  const cd = timers.countdown;
  if (cd?.running) {
    const base = Number(cd.remainingMs ?? cd.durationMs ?? 0);
    const delta = cd.startedAt ? Math.max(0, nowMs - Number(cd.startedAt)) : 0;
    cd.remainingMs = Math.max(0, base - delta);
    cd.running = false;
    cd.startedAt = null;
    changed = true;
  }

  return changed;
}

export function hasRunningTimers(timers) {
  if (!timers || typeof timers !== 'object') return false;
  return Boolean(timers.exam?.running || timers.parking?.running || timers.countdown?.running);
}

export function normalizeImportedStudent(student, { makeId, nowIso }) {
  if (!student || typeof student !== 'object') return null;
  const now = nowIso();
  const name = String(student.name || student.studentName || '').trim().slice(0, 120);
  if (!name) return null;
  return {
    id: String(student.id || '').trim() || makeId('stu'),
    name,
    phone: String(student.phone || '').trim().slice(0, 60),
    email: String(student.email || '').trim().slice(0, 120),
    notes: String(student.notes || '').slice(0, 4000),
    createdAt: String(student.createdAt || now).slice(0, 40),
    updatedAt: String(student.updatedAt || now).slice(0, 40)
  };
}

export function normalizeImportedSimulation(simulation, { makeId, nowIso, catalogById = null }) {
  const now = nowIso();
  const id = String(simulation.id || '').trim() || makeId('sim');
  const status = simulation.status === 'finalized' ? 'finalized' : 'draft';
  const timers = sanitizeTimers(simulation.timers, { makeId, nowIso });
  if (status === 'finalized') {
    pauseAllTimers(timers);
  }

  return {
    id,
    studentId: simulation.studentId ? String(simulation.studentId).trim() : null,
    studentName: String(simulation.studentName || '').trim().slice(0, 120),
    date: String(simulation.date || '').trim().slice(0, 20),
    zone: String(simulation.zone || '').trim().slice(0, 160),
    teacher: String(simulation.teacher || '').trim().slice(0, 120),
    vehicle: String(simulation.vehicle || '').trim().slice(0, 120),
    generalNotes: String(simulation.generalNotes || '').slice(0, 4000),
    faults: sanitizeFaults(simulation.faults, { makeId, nowIso, catalogById }),
    timers,
    status,
    createdAt: String(simulation.createdAt || now).slice(0, 40),
    updatedAt: now
  };
}
