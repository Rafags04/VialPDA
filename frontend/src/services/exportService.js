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

/**
 * Neutraliza inyección de fórmulas en Excel/LibreOffice (CWE-1236) al exportar CSV.
 */
export function escapeCsvCell(val) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `"${val}"`;
  }
  let str = String(val ?? '');
  if (/^[ \t\r\n]*[=+\-@]|^[\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function exportSimulationCsv(simulation, catalogById) {
  const res = evaluateSimulation(simulation.faults || []);
  const lines = [
    ['Campo', 'Valor'].map(escapeCsvCell).join(';'),
    ['Alumno', simulation.studentName || ''].map(escapeCsvCell).join(';'),
    ['Fecha', formatDateEs(simulation.date, '')].map(escapeCsvCell).join(';'),
    ['Zona / Recorrido', simulation.zone || ''].map(escapeCsvCell).join(';'),
    ['Vehículo', simulation.vehicle || ''].map(escapeCsvCell).join(';'),
    ['Profesor', simulation.teacher || ''].map(escapeCsvCell).join(';'),
    ['Calificación', res.result].map(escapeCsvCell).join(';'),
    ['Leves (L)', res.L].map(escapeCsvCell).join(';'),
    ['Deficientes (D)', res.D].map(escapeCsvCell).join(';'),
    ['Eliminatorias (E)', res.E].map(escapeCsvCell).join(';'),
    ['Duración circulación', formatPlainClock(effectiveElapsed(simulation.timers?.exam))].map(escapeCsvCell).join(';'),
    ['Observaciones generales', simulation.generalNotes || ''].map(escapeCsvCell).join(';'),
    '',
    ['Nº', 'Código', 'Tipo', 'Nivel', 'Bloque', 'Falta', 'Observación'].map(escapeCsvCell).join(';')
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
    ].map(escapeCsvCell).join(';'));
  });

  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const filename = `Examen_${safeFileSlug(simulation.studentName)}_${simulation.date || localTodayIso()}.csv`;
  downloadBlob(blob, filename);
}

export function normalizeWhatsAppPhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && /^[6789]/.test(digits)) {
    return `34${digits}`;
  }
  if (digits.length >= 9 && digits.length <= 15) {
    return digits;
  }
  return '';
}

export function buildWhatsAppSummaryText(simulation, catalogById = new Map()) {
  const res = evaluateSimulation(simulation?.faults || []);
  const dateText = formatDateEs(simulation?.date, '—');
  const durationMs = effectiveElapsed(simulation?.timers?.exam);

  const lines = [
    `*VialPDA · Resumen de simulacro*`,
    `Alumno/a: ${simulation?.studentName || 'Alumno'}`,
    `Fecha: ${dateText}`,
  ];
  if (simulation?.zone) lines.push(`Zona: ${simulation.zone}`);
  lines.push(`Resultado: *${res.result}*`);
  lines.push(`Faltas -> Leves: ${res.L} | Deficientes: ${res.D} | Eliminatorias: ${res.E}`);
  if (durationMs > 0) {
    lines.push(`Duración: ${formatPlainClock(durationMs)}`);
  }
  if (res.reasons.length) {
    lines.push(`Motivo NO APTO: ${res.reasons.join(', ')}`);
  }

  const faults = Array.isArray(simulation?.faults) ? simulation.faults : [];
  if (faults.length) {
    lines.push('');
    lines.push('Puntos principales a repasar:');
    faults.slice(0, 5).forEach((f, idx) => {
      const cat = f?.faultId != null && catalogById instanceof Map ? catalogById.get(Number(f.faultId)) : null;
      const data = cat || f?.snapshot || f || {};
      const tipo = data.tipo || f?.tipo || 'L';
      const code = cat?.code ? `${cat.code} ` : '';
      const note = f?.note ? ` (${f.note})` : '';
      lines.push(`${idx + 1}. [${code}${tipo}] ${data.falta || 'Falta'}${note}`);
    });
    if (faults.length > 5) {
      lines.push(`... y ${faults.length - 5} falta(s) más en el informe PDF.`);
    }
  } else {
    lines.push('');
    lines.push('Sin faltas registradas durante el simulacro.');
  }

  if (simulation?.generalNotes) {
    lines.push('');
    lines.push(`Notas: ${simulation.generalNotes}`);
  }

  return lines.join('\n');
}

export function buildWhatsAppUrl(rawPhone, message) {
  const cleanPhone = normalizeWhatsAppPhone(rawPhone);
  const encoded = encodeURIComponent(String(message || ''));
  return cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function openWhatsAppSummary(simulation, studentPhone, catalogById = new Map()) {
  const message = buildWhatsAppSummaryText(simulation, catalogById);
  const url = buildWhatsAppUrl(studentPhone, message);
  window.open(url, '_blank', 'noopener,noreferrer');
}
