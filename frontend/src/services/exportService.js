import { evaluateSimulation, levelName } from '../models/rules.js';
import { formatDateEs, localTodayIso } from '../models/validation.js';
import { effectiveElapsed, formatPlainClock } from '../views/helpers.js';

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  downloadBlob(blob, filename);
}

export function safeFileSlug(text, fallback = 'alumno') {
  const clean = String(text || fallback)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return clean || fallback;
}

export function exportSimulationCsv(simulation, catalogById) {
  const res = evaluateSimulation(simulation.faults || []);
  const csvEsc = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['Campo', 'Valor'].map(csvEsc).join(';'),
    ['Alumno', simulation.studentName || ''].map(csvEsc).join(';'),
    ['Fecha', formatDateEs(simulation.date, '')].map(csvEsc).join(';'),
    ['Zona / Recorrido', simulation.zone || ''].map(csvEsc).join(';'),
    ['Vehículo', simulation.vehicle || ''].map(csvEsc).join(';'),
    ['Profesor', simulation.teacher || ''].map(csvEsc).join(';'),
    ['Calificación', res.result].map(csvEsc).join(';'),
    ['Leves (L)', res.L].map(csvEsc).join(';'),
    ['Deficientes (D)', res.D].map(csvEsc).join(';'),
    ['Eliminatorias (E)', res.E].map(csvEsc).join(';'),
    ['Duración circulación', formatPlainClock(effectiveElapsed(simulation.timers?.exam))].map(csvEsc).join(';'),
    ['Observaciones generales', simulation.generalNotes || ''].map(csvEsc).join(';'),
    '',
    ['Nº', 'Código', 'Tipo', 'Nivel', 'Bloque', 'Falta', 'Observación'].map(csvEsc).join(';')
  ];

  (simulation.faults || []).forEach((f, idx) => {
    const cat = f.faultId != null ? catalogById.get(f.faultId) : null;
    const data = cat || f.snapshot || f;
    const tipo = data.tipo || f.tipo || 'L';
    lines.push([
      idx + 1,
      cat?.code || '',
      tipo,
      levelName(tipo),
      data.bloque || '',
      data.falta || '',
      f.note || ''
    ].map(csvEsc).join(';'));
  });

  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const filename = `Examen_${safeFileSlug(simulation.studentName)}_${simulation.date || localTodayIso()}.csv`;
  downloadBlob(blob, filename);
}
