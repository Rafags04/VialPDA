import { evaluateSimulation } from './rules.js';

function sortAscByDate(exams) {
  return [...exams].sort((a, b) => {
    const dCmp = String(a?.date || '').localeCompare(String(b?.date || ''));
    if (dCmp !== 0) return dCmp;
    return String(a?.createdAt || '').localeCompare(String(b?.createdAt || ''));
  });
}

function buildReadiness(aptoStreak, finalizedCount, totalExams) {
  if (aptoStreak >= 2 && finalizedCount >= 2) {
    return {
      level: 'ready',
      label: 'Preparado para examen',
      detail: `Encadena ${aptoStreak} simulacros APTO seguidos.`
    };
  }
  if (aptoStreak >= 1) {
    return {
      level: 'progress',
      label: 'En buena evolución',
      detail: 'Último simulacro APTO. Conviene consolidar un APTO más antes de ir a examen.'
    };
  }
  if (finalizedCount === 0 && totalExams > 0) {
    return {
      level: 'progress',
      label: 'Simulacro en curso',
      detail: 'Aún no hay simulacros finalizados para valorar la tendencia.'
    };
  }
  return {
    level: 'reinforce',
    label: 'Reforzar antes de examen',
    detail: 'Trabaja las faltas repetidas en las próximas prácticas antes del examen.'
  };
}

export function computeStudentAnalytics(exams = [], catalogById = new Map()) {
  const list = Array.isArray(exams) ? exams : [];
  if (!list.length) {
    return {
      totalExams: 0,
      finalizedCount: 0,
      aptoCount: 0,
      noAptoCount: 0,
      aptoRate: 0,
      aptoStreak: 0,
      avgLeves: 0,
      readiness: null,
      topFaults: [],
      trend: []
    };
  }

  const orderedAsc = sortAscByDate(list);
  const evaluated = orderedAsc.map((ex) => {
    const ev = evaluateSimulation(ex?.faults || []);
    return {
      id: ex.id,
      date: ex.date || '',
      status: ex.status || 'draft',
      result: ev.result,
      noApto: ev.noApto,
      L: ev.L,
      D: ev.D,
      E: ev.E,
      total: ev.total,
      faults: Array.isArray(ex?.faults) ? ex.faults : []
    };
  });

  const finalized = evaluated.filter((item) => item.status === 'finalized');
  const streakPool = finalized.length ? finalized : evaluated;
  let aptoStreak = 0;
  for (let i = streakPool.length - 1; i >= 0; i -= 1) {
    if (!streakPool[i].noApto) aptoStreak += 1;
    else break;
  }

  const aptoCount = evaluated.filter((item) => !item.noApto).length;
  const noAptoCount = evaluated.length - aptoCount;
  const aptoRate = Math.round((aptoCount / evaluated.length) * 100);
  const totalLeves = evaluated.reduce((sum, item) => sum + item.L, 0);
  const avgLeves = Number((totalLeves / evaluated.length).toFixed(1));

  const faultMap = new Map();
  for (const item of evaluated) {
    for (const f of item.faults) {
      const cat = f?.faultId != null && catalogById instanceof Map ? catalogById.get(Number(f.faultId)) : null;
      const snap = cat || f?.snapshot || f || {};
      const tipo = snap.tipo || f?.tipo || 'L';
      const falta = String(snap.falta || 'Falta registrada');
      const code = String(cat?.code || snap.code || '—');
      const bloque = String(cat?.bloque || snap.bloque || 'General');
      const key = f?.faultId != null ? `id:${f.faultId}` : `txt:${tipo}:${falta}`;

      const prev = faultMap.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        faultMap.set(key, {
          faultId: f?.faultId ?? null,
          code,
          tipo,
          falta,
          bloque,
          count: 1
        });
      }
    }
  }

  const sortedFaults = [...faultMap.values()].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    const rank = { E: 0, D: 1, L: 2 };
    const rCmp = (rank[a.tipo] ?? 9) - (rank[b.tipo] ?? 9);
    if (rCmp !== 0) return rCmp;
    return a.code.localeCompare(b.code);
  });

  const topFaults = sortedFaults.slice(0, 5);
  const maxCount = topFaults[0]?.count || 1;
  topFaults.forEach((item) => {
    item.pct = Math.max(12, Math.round((item.count / maxCount) * 100));
  });

  return {
    totalExams: evaluated.length,
    finalizedCount: finalized.length,
    aptoCount,
    noAptoCount,
    aptoRate,
    aptoStreak,
    avgLeves,
    readiness: buildReadiness(aptoStreak, finalized.length, evaluated.length),
    topFaults,
    trend: evaluated.slice(-8)
  };
}
