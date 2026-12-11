import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeStudentAnalytics } from '../frontend/src/models/analytics.js';
import { countFaults, evaluateSimulation, levelName } from '../frontend/src/models/rules.js';
import {
  buildWhatsAppSummaryText,
  buildWhatsAppUrl,
  escapeCsvCell,
  normalizeWhatsAppPhone
} from '../frontend/src/services/exportService.js';
import {
  checkPasswordRules,
  extractSimulationsFromImport,
  formatDateEs,
  hasRunningTimers,
  localTodayIso,
  normalizeImportedSimulation,
  normalizeImportedStudent,
  parseLocalDate,
  pauseAllTimers,
  sanitizeInputByType,
  validateCatalog,
  validateCountdownMinutes,
  validateExamMeta,
  validateSimulationForPdf,
  validateStudentFields
} from '../frontend/src/models/validation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'backend/data/faltas.json'), 'utf8'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`✗ ${name}`);
    console.error(`  ${error.message}`);
  }
}

function assert(condition, message = 'La condición no se cumple') {
  if (!condition) throw new Error(message);
}

function assertEqual(actual, expected, message = 'Los valores no coinciden') {
  if (actual !== expected) throw new Error(`${message}. Esperado: ${expected}. Recibido: ${actual}`);
}

function faults(...types) {
  return types.map((tipo, index) => ({ uid: `f_${index}`, tipo }));
}

console.log('\nComprobando reglas, catálogo, importación y validaciones...\n');

test('Cuenta faltas por tipo', () => {
  const counts = countFaults(faults('L', 'L', 'D', 'E'));
  assertEqual(counts.L, 2, 'Debe contar leves');
  assertEqual(counts.D, 1, 'Debe contar deficientes');
  assertEqual(counts.E, 1, 'Debe contar eliminatorias');
  assertEqual(counts.total, 4, 'Debe contar total');
});

test('APTO sin faltas', () => {
  assertEqual(evaluateSimulation([]).result, 'APTO');
});

test('NO APTO con una eliminatoria', () => {
  const result = evaluateSimulation(faults('E'));
  assert(result.noApto, 'Debe ser no apto');
  assert(result.reasons.includes('1 falta eliminatoria'));
});

test('NO APTO con dos deficientes', () => {
  const result = evaluateSimulation(faults('D', 'D'));
  assert(result.noApto, 'Debe ser no apto');
  assert(result.reasons.includes('2 faltas deficientes'));
});

test('NO APTO con una deficiente y cinco leves', () => {
  const result = evaluateSimulation(faults('D', 'L', 'L', 'L', 'L', 'L'));
  assert(result.noApto, 'Debe ser no apto');
  assert(result.reasons.includes('1 deficiente + 5 leves'));
});

test('NO APTO con diez leves', () => {
  const result = evaluateSimulation(faults('L', 'L', 'L', 'L', 'L', 'L', 'L', 'L', 'L', 'L'));
  assert(result.noApto, 'Debe ser no apto');
  assert(result.reasons.includes('10 faltas leves'));
});

test('APTO con una deficiente y cuatro leves', () => {
  const result = evaluateSimulation(faults('D', 'L', 'L', 'L', 'L'));
  assertEqual(result.result, 'APTO');
});

test('APTO con nueve leves', () => {
  const result = evaluateSimulation(faults('L', 'L', 'L', 'L', 'L', 'L', 'L', 'L', 'L'));
  assertEqual(result.result, 'APTO');
});

test('Nombres de niveles correctos', () => {
  assertEqual(levelName('L'), 'Leve');
  assertEqual(levelName('D'), 'Deficiente');
  assertEqual(levelName('E'), 'Eliminatoria');
});

test('Catálogo de faltas íntegro', () => {
  const errors = validateCatalog(catalog);
  assertEqual(errors.length, 0, errors.join('\n'));
  assert(catalog.length >= 200, 'El catálogo tiene menos faltas de las esperadas');
});

test('IDs del catálogo sin duplicados', () => {
  const ids = new Set(catalog.map((item) => item.id));
  assertEqual(ids.size, catalog.length, 'Hay IDs duplicados en el catálogo');
});

test('Tipos del catálogo válidos', () => {
  const valid = new Set(['L', 'D', 'E']);
  assert(catalog.every((item) => valid.has(item.tipo)), 'Hay faltas con tipo distinto de L, D o E');
});

test('Validación de temporizador limita valores extremos', () => {
  assertEqual(validateCountdownMinutes('0'), 1);
  assertEqual(validateCountdownMinutes('999'), 180);
  assertEqual(validateCountdownMinutes('25'), 25);
});

test('Validación PDF avisa si falta alumno', () => {
  const warnings = validateSimulationForPdf({ date: '2026-06-25', faults: [] });
  assert(warnings.length >= 1, 'Debe avisar si falta alumno');
});

test('Importación acepta copia con simulations', () => {
  const { simulations } = extractSimulationsFromImport({ simulations: [{ id: 'sim_1', faults: [] }] });
  assertEqual(simulations.length, 1);
});

test('Importación acepta examen individual exportado desde Acta', () => {
  const { simulations, students } = extractSimulationsFromImport({
    id: 'sim_single',
    studentName: 'Alumno Prueba',
    date: '2026-12-01',
    faults: [],
    status: 'finalized'
  });
  assertEqual(simulations.length, 1);
  assertEqual(students.length, 0);
  assertEqual(simulations[0].id, 'sim_single');
});

test('Importación rechaza formato incompatible', () => {
  let thrown = false;
  try {
    extractSimulationsFromImport({ otraCosa: [] });
  } catch {
    thrown = true;
  }
  assert(thrown, 'Debe rechazar formato incompatible');
});

test('Normalización de simulación importada rellena campos mínimos', () => {
  const sim = normalizeImportedSimulation(
    { studentName: 'Alumno', faults: 'mal' },
    { makeId: () => 'sim_test', nowIso: () => '2026-06-25T10:00:00.000Z' }
  );
  assertEqual(sim.id, 'sim_test');
  assert(Array.isArray(sim.faults), 'Las faltas deben quedar como array');
  assertEqual(sim.updatedAt, '2026-06-25T10:00:00.000Z');
});

test('Fechas locales sin desfase UTC', () => {
  const local = new Date(2026, 5, 25, 0, 30, 0);
  assertEqual(localTodayIso(local), '2026-06-25', 'Debe respetar fecha local de madrugada');
  const parsed = parseLocalDate('2026-11-26');
  assertEqual(parsed.getFullYear(), 2026);
  assertEqual(parsed.getMonth(), 10);
  assertEqual(parsed.getDate(), 26);
  assert(formatDateEs('2026-11-26').includes('2026'), 'Debe formatear fecha española');
});

test('Pausa automática de cronómetros en marcha', () => {
  const start = 1000;
  const sim = normalizeImportedSimulation(
    {
      id: 'sim_timer',
      status: 'draft',
      timers: {
        exam: { elapsedMs: 5000, running: true, startedAt: start },
        parking: { elapsedMs: 0, running: false, startedAt: null, records: [] },
        countdown: { durationMs: 60000, remainingMs: 60000, running: true, startedAt: start }
      }
    },
    { makeId: () => 'id_1', nowIso: () => '2026-06-25T10:00:00.000Z' }
  );
  assert(hasRunningTimers(sim.timers), 'Debe detectar cronómetros activos');
  const changed = pauseAllTimers(sim.timers, 3500);
  assert(changed, 'Debe indicar que pausó cronómetros');
  assert(!hasRunningTimers(sim.timers), 'Ningún cronómetro debe seguir corriendo');
  assertEqual(sim.timers.exam.elapsedMs, 7500, 'Debe acumular tiempo transcurrido');
  assertEqual(sim.timers.countdown.remainingMs, 57500, 'Debe descontar tiempo restante');
});

test('Simulación finalizada importada detiene cronómetros activos', () => {
  const sim = normalizeImportedSimulation(
    {
      id: 'sim_fin',
      status: 'finalized',
      faults: [{ faultId: 10, tipo: 'INVALIDO', note: 'Nota' }],
      timers: {
        exam: { elapsedMs: 1000, running: true, startedAt: Date.now() - 2000 }
      }
    },
    { makeId: () => 'f_1', nowIso: () => '2026-06-25T10:00:00.000Z' }
  );
  assert(!hasRunningTimers(sim.timers), 'Examen finalizado no puede tener cronómetros corriendo');
  assertEqual(sim.faults[0].tipo, 'L', 'Tipo inválido se sanea a L');
});

test('Normalización de alumno importado descarta fichas vacías', () => {
  assertEqual(normalizeImportedStudent({ name: '   ' }, { makeId: () => 's1', nowIso: () => '2026-01-01' }), null);
  const stu = normalizeImportedStudent({ studentName: ' María López ', phone: '600123123' }, { makeId: () => 's1', nowIso: () => '2026-01-01' });
  assertEqual(stu.name, 'María López');
  assertEqual(stu.id, 's1');
});

test('Exportación CSV neutraliza fórmulas peligrosas (CWE-1236)', () => {
  assertEqual(escapeCsvCell('=CMD|"/C calc"!A0'), '"\'=CMD|""/C calc""!A0"');
  assertEqual(escapeCsvCell('+2+2'), '"\'+2+2"');
  assertEqual(escapeCsvCell('-1+1'), '"\'-1+1"');
  assertEqual(escapeCsvCell('@SUM(1,2)'), '"\'@SUM(1,2)"');
  assertEqual(escapeCsvCell('\t=1'), '"\'\t=1"');
  assertEqual(escapeCsvCell('  =HYPERLINK("http://x","a")'), '"\'  =HYPERLINK(""http://x"",""a"")"');
  assertEqual(escapeCsvCell('García, Ana'), '"García, Ana"');
  assertEqual(escapeCsvCell(0), '"0"');
  assertEqual(escapeCsvCell(5), '"5"');
});

test('Sanitizado estricto en tiempo real por tipo de campo', () => {
  assertEqual(sanitizeInputByType('phone', '600abc11-22*33'), '600112233');
  assertEqual(sanitizeInputByType('personName', 'María123 !López'), 'María López');
  assertEqual(sanitizeInputByType('username', 'Profe.Juan! 99'), 'profe.juan99');
  assertEqual(sanitizeInputByType('vehicle', '1234-mnp!'), '1234-MNP');
  assertEqual(sanitizeInputByType('totp', '12a34b5678'), '123456');
  assertEqual(sanitizeInputByType('recoveryCode', 'ab12-cd34!'), 'AB12-CD34');
});

test('Política robusta de contraseñas y validación de alumno/examen', () => {
  assert(!checkPasswordRules('Admin1234', 'admin').valid, 'Debe exigir símbolo');
  assert(!checkPasswordRules('admin!2026', 'admin').valid, 'Debe exigir mayúscula y no contener usuario');
  assert(!checkPasswordRules('Ab! 12345', 'admin').valid, 'No debe permitir espacios');
  assert(checkPasswordRules('Autoescuela!2026', 'admin').valid, 'Contraseña robusta válida');

  assert(validateStudentFields({ name: 'Juan 2', phone: '600112233' }).includes('números'));
  assert(validateStudentFields({ name: 'Pérez, Juan', phone: '600abc112' }).includes('dígitos'));
  assert(validateStudentFields({ name: 'Pérez, Juan', phone: '600112233', email: 'malcorreo' }).includes('correo'));
  assertEqual(validateStudentFields({ name: 'Pérez, Juan', phone: '600112233', email: 'juan@test.es' }), '');

  assert(validateExamMeta({ date: '2026-02-30', teacher: 'Luis', vehicle: '1234-MNP' }).includes('fecha'));
  assert(validateExamMeta({ date: '2026-12-07', teacher: 'Luis 1', vehicle: '1234-MNP' }).includes('números'));
  assertEqual(validateExamMeta({ date: '2026-12-07', teacher: 'Luis García', vehicle: '1234-MNP' }), '');
});

test('Analítica de evolución y puntos débiles del alumno', () => {
  const byId = new Map(catalog.map((item) => [item.id, item]));
  const exams = [
    {
      id: 'ex3',
      date: '2026-12-10',
      status: 'finalized',
      faults: [{ faultId: 190, tipo: 'L' }]
    },
    {
      id: 'ex1',
      date: '2026-12-01',
      status: 'finalized',
      faults: [{ faultId: 6, tipo: 'E' }, { faultId: 190, tipo: 'L' }, { faultId: 48, tipo: 'L' }]
    },
    {
      id: 'ex2',
      date: '2026-12-05',
      status: 'finalized',
      faults: [{ faultId: 190, tipo: 'L' }, { faultId: 48, tipo: 'L' }]
    }
  ];

  const analytics = computeStudentAnalytics(exams, byId);
  assertEqual(analytics.totalExams, 3);
  assertEqual(analytics.aptoCount, 2);
  assertEqual(analytics.noAptoCount, 1);
  assertEqual(analytics.aptoStreak, 2);
  assertEqual(analytics.readiness.level, 'ready');
  assertEqual(analytics.trend.map((t) => t.id).join(','), 'ex1,ex2,ex3');
  assertEqual(analytics.topFaults[0].faultId, 190);
  assertEqual(analytics.topFaults[0].count, 3);
  assertEqual(analytics.topFaults[0].pct, 100);
  assertEqual(analytics.topFaults[1].faultId, 48);
  assertEqual(analytics.topFaults[1].count, 2);
});

test('Generación de resumen y enlace de WhatsApp', () => {
  const byId = new Map(catalog.map((item) => [item.id, item]));
  assertEqual(normalizeWhatsAppPhone('612 34 56 78'), '34612345678');
  assertEqual(normalizeWhatsAppPhone('+33 612345678'), '33612345678');
  assertEqual(normalizeWhatsAppPhone('123'), '');

  const summary = buildWhatsAppSummaryText({
    studentName: 'Lucía Navarro',
    date: '2026-12-11',
    zone: 'Zona Norte',
    faults: [{ faultId: 190, tipo: 'L', note: 'Cuesta' }],
    timers: { exam: { elapsedMs: 600000, running: false } },
    generalNotes: 'Buen control general'
  }, byId);

  assert(summary.includes('VialPDA'));
  assert(summary.includes('Lucía Navarro'));
  assert(summary.includes('*APTO*'));
  assert(summary.includes('Calado del motor'));

  const urlWithPhone = buildWhatsAppUrl('612345678', summary);
  assert(urlWithPhone.startsWith('https://wa.me/34612345678?text='));
  const urlWithoutPhone = buildWhatsAppUrl('', summary);
  assert(urlWithoutPhone.startsWith('https://wa.me/?text='));
});

console.log(`\nResultado: ${passed} tests correctos, ${failed} fallidos.\n`);

if (failed > 0) process.exit(1);
