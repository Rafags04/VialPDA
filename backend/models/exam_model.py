from datetime import datetime
import json
import time
from typing import Dict, List, Optional

from backend.database import get_connection
from backend.models.catalog_model import get_catalog_by_id
from backend.models.rules import evaluate_simulation
from backend.models.student_model import make_id, now_iso

VALID_TYPES = {'L', 'D', 'E'}
DEFAULT_COUNTDOWN_MS = 25 * 60 * 1000


def local_today_iso() -> str:
    return datetime.now().strftime('%Y-%m-%d')


def _safe_int(val, fallback: int = 0) -> int:
    try:
        num = float(val)
        if num != num or num in (float('inf'), float('-inf')) or num < 0:
            return fallback
        return int(num)
    except (TypeError, ValueError):
        return fallback


def _safe_started_at(running: bool, val) -> Optional[int]:
    if not running:
        return None
    n = _safe_int(val, 0)
    return n if n > 0 else None


def sanitize_faults(faults, catalog_by_id: Optional[Dict[int, dict]] = None) -> List[dict]:
    if not isinstance(faults, list):
        return []
    if catalog_by_id is None:
        catalog_by_id = get_catalog_by_id()

    now = now_iso()
    cleaned: List[dict] = []
    for item in faults:
        if not isinstance(item, dict):
            continue
        raw_id = item.get('faultId', item.get('id'))
        fault_id: Optional[int] = None
        if raw_id is not None and not isinstance(raw_id, bool):
            try:
                parsed = int(raw_id)
                if float(raw_id) == parsed:
                    fault_id = parsed
            except (TypeError, ValueError):
                fault_id = None

        cat_item = catalog_by_id.get(fault_id) if fault_id is not None else None
        snap = item.get('snapshot') if isinstance(item.get('snapshot'), dict) else {}
        raw_tipo = item.get('tipo') or snap.get('tipo') or (cat_item or {}).get('tipo') or 'L'
        tipo = raw_tipo if raw_tipo in VALID_TYPES else 'L'
        source = snap or cat_item or item

        cleaned.append({
            'uid': str(item.get('uid') or '').strip() or make_id('fault'),
            'faultId': fault_id,
            'tipo': tipo,
            'note': str(item.get('note') or '')[:1000],
            'snapshot': {
                'id': fault_id if fault_id is not None else (source.get('id') or 0),
                'bloque': str(source.get('bloque') or 'General')[:160],
                'tipo': tipo,
                'nivel': str(source.get('nivel') or '')[:40],
                'falta': str(source.get('falta') or 'Falta registrada')[:400],
                'obs': str(source.get('obs') or '')[:600],
            },
            'createdAt': str(item.get('createdAt') or now)[:40],
        })
    return cleaned


def sanitize_timers(timers) -> dict:
    src = timers if isinstance(timers, dict) else {}
    exam_src = src.get('exam') if isinstance(src.get('exam'), dict) else {}
    parking_src = src.get('parking') if isinstance(src.get('parking'), dict) else {}
    countdown_src = src.get('countdown') if isinstance(src.get('countdown'), dict) else {}

    duration_ms = _safe_int(countdown_src.get('durationMs'), DEFAULT_COUNTDOWN_MS) or DEFAULT_COUNTDOWN_MS
    if 'remainingMs' in countdown_src and countdown_src.get('remainingMs') is not None:
        remaining_raw = _safe_int(countdown_src.get('remainingMs'), duration_ms)
    else:
        remaining_raw = duration_ms

    exam_running = bool(exam_src.get('running'))
    exam_started = _safe_started_at(exam_running, exam_src.get('startedAt'))

    parking_running = bool(parking_src.get('running'))
    parking_started = _safe_started_at(parking_running, parking_src.get('startedAt'))

    cd_running = bool(countdown_src.get('running'))
    cd_started = _safe_started_at(cd_running, countdown_src.get('startedAt'))

    records_raw = parking_src.get('records')
    records: List[dict] = []
    if isinstance(records_raw, list):
        for rec in records_raw:
            if not isinstance(rec, dict):
                continue
            records.append({
                'id': str(rec.get('id') or '').strip() or make_id('time'),
                'label': str(rec.get('label') or 'Maniobra')[:80],
                'elapsedMs': _safe_int(rec.get('elapsedMs'), 0),
                'note': str(rec.get('note') or '')[:240],
                'createdAt': str(rec.get('createdAt') or rec.get('date') or now_iso())[:40],
            })

    return {
        'exam': {
            'label': str(exam_src.get('label') or 'Examen completo')[:80],
            'elapsedMs': _safe_int(exam_src.get('elapsedMs'), 0),
            'running': exam_running and exam_started is not None,
            'startedAt': exam_started,
        },
        'parking': {
            'label': str(parking_src.get('label') or 'Maniobra')[:80],
            'elapsedMs': _safe_int(parking_src.get('elapsedMs'), 0),
            'running': parking_running and parking_started is not None,
            'startedAt': parking_started,
            'records': records,
        },
        'countdown': {
            'label': str(countdown_src.get('label') or 'Examen temporizado')[:80],
            'durationMs': duration_ms,
            'remainingMs': min(duration_ms * 2, remaining_raw),
            'running': cd_running and cd_started is not None,
            'startedAt': cd_started,
            'endedAt': str(countdown_src.get('endedAt'))[:40] if countdown_src.get('endedAt') else None,
        },
    }


def has_running_timers(timers: dict) -> bool:
    if not isinstance(timers, dict):
        return False
    return bool(
        (timers.get('exam') or {}).get('running')
        or (timers.get('parking') or {}).get('running')
        or (timers.get('countdown') or {}).get('running')
    )


def pause_all_timers(timers: dict, now_ms: Optional[int] = None) -> bool:
    if not isinstance(timers, dict):
        return False
    if now_ms is None:
        now_ms = int(time.time() * 1000)

    changed = False
    for key in ('exam', 'parking'):
        t = timers.get(key)
        if isinstance(t, dict) and t.get('running'):
            base = _safe_int(t.get('elapsedMs'), 0)
            started = t.get('startedAt')
            delta = max(0, now_ms - int(started)) if started else 0
            t['elapsedMs'] = max(0, base + delta)
            t['running'] = False
            t['startedAt'] = None
            changed = True

    cd = timers.get('countdown')
    if isinstance(cd, dict) and cd.get('running'):
        base = _safe_int(cd.get('remainingMs', cd.get('durationMs')), 0)
        started = cd.get('startedAt')
        delta = max(0, now_ms - int(started)) if started else 0
        cd['remainingMs'] = max(0, base - delta)
        cd['running'] = False
        cd['startedAt'] = None
        changed = True

    return changed


def _serialize_exam(row) -> dict:
    try:
        faults = json.loads(row['faults_json'] or '[]')
    except (TypeError, ValueError):
        faults = []
    try:
        timers = json.loads(row['timers_json'] or '{}')
    except (TypeError, ValueError):
        timers = sanitize_timers({})

    return {
        'id': row['id'],
        'studentId': row['student_id'],
        'studentName': row['student_name'],
        'date': row['date'],
        'zone': row['zone'],
        'teacher': row['teacher'],
        'vehicle': row['vehicle'],
        'generalNotes': row['general_notes'],
        'faults': faults,
        'timers': timers,
        'status': row['status'],
        'createdAt': row['created_at'],
        'updatedAt': row['updated_at'],
        'evaluation': evaluate_simulation(faults),
    }


def list_exams(db_path: str, student_id: Optional[str] = None, status: Optional[str] = None) -> List[dict]:
    clauses = []
    params: List[str] = []
    if student_id:
        clauses.append('student_id = ?')
        params.append(student_id)
    if status in ('draft', 'finalized'):
        clauses.append('status = ?')
        params.append(status)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ''
    sql = f'''
        SELECT id, student_id, student_name, date, zone, teacher, vehicle,
               general_notes, faults_json, timers_json, status, created_at, updated_at
        FROM exams
        {where_sql}
        ORDER BY date DESC, created_at DESC
    '''
    with get_connection(db_path) as conn:
        rows = conn.execute(sql, tuple(params)).fetchall()
    return [_serialize_exam(r) for r in rows]


def get_exam(db_path: str, exam_id: str) -> Optional[dict]:
    with get_connection(db_path) as conn:
        row = conn.execute(
            '''
            SELECT id, student_id, student_name, date, zone, teacher, vehicle,
                   general_notes, faults_json, timers_json, status, created_at, updated_at
            FROM exams
            WHERE id = ?
            ''',
            (exam_id,),
        ).fetchone()
    return _serialize_exam(row) if row else None


def create_exam(db_path: str, data: dict) -> dict:
    if not isinstance(data, dict):
        raise ValueError('Datos de examen inválidos.')

    student_id = str(data.get('studentId') or '').strip()
    if not student_id:
        raise ValueError('El identificador del alumno (studentId) es obligatorio.')

    with get_connection(db_path) as conn:
        student_row = conn.execute(
            'SELECT id, name FROM students WHERE id = ?',
            (student_id,),
        ).fetchone()
        if not student_row:
            raise ValueError('El alumno indicado no existe.')

        now = now_iso()
        exam_id = str(data.get('id') or '').strip() or make_id('sim')
        date = str(data.get('date') or local_today_iso()).strip()[:20] or local_today_iso()
        zone = str(data.get('zone') or '').strip()[:160]
        teacher = str(data.get('teacher') or '').strip()[:120]
        vehicle = str(data.get('vehicle') or '').strip()[:120]
        general_notes = str(data.get('generalNotes') or '')[:4000]
        faults = sanitize_faults(data.get('faults'))
        timers = sanitize_timers(data.get('timers'))
        status = 'finalized' if data.get('status') == 'finalized' else 'draft'
        if status == 'finalized':
            pause_all_timers(timers)

        created_at = str(data.get('createdAt') or now)[:40]
        updated_at = str(data.get('updatedAt') or now)[:40]

        conn.execute(
            '''
            INSERT INTO exams (
                id, student_id, student_name, date, zone, teacher, vehicle,
                general_notes, faults_json, timers_json, status, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''',
            (
                exam_id,
                student_row['id'],
                student_row['name'],
                date,
                zone,
                teacher,
                vehicle,
                general_notes,
                json.dumps(faults, ensure_ascii=False),
                json.dumps(timers, ensure_ascii=False),
                status,
                created_at,
                updated_at,
            ),
        )
        row = conn.execute(
            '''
            SELECT id, student_id, student_name, date, zone, teacher, vehicle,
                   general_notes, faults_json, timers_json, status, created_at, updated_at
            FROM exams WHERE id = ?
            ''',
            (exam_id,),
        ).fetchone()
    return _serialize_exam(row)


def upsert_exam(db_path: str, data: dict) -> dict:
    exam_id = str(data.get('id') or '').strip()
    if exam_id and get_exam(db_path, exam_id):
        updated = update_exam(db_path, exam_id, data)
        if updated:
            return updated
    return create_exam(db_path, data)


def update_exam(db_path: str, exam_id: str, data: dict) -> Optional[dict]:
    if not isinstance(data, dict):
        raise ValueError('Datos de examen inválidos.')

    with get_connection(db_path) as conn:
        existing = conn.execute(
            '''
            SELECT id, student_id, student_name, date, zone, teacher, vehicle,
                   general_notes, faults_json, timers_json, status, created_at, updated_at
            FROM exams WHERE id = ?
            ''',
            (exam_id,),
        ).fetchone()
        if not existing:
            return None

        current = _serialize_exam(existing)
        date = str(data['date']).strip()[:20] if 'date' in data and data['date'] else current['date']
        zone = str(data.get('zone') if 'zone' in data else current['zone']).strip()[:160]
        teacher = str(data.get('teacher') if 'teacher' in data else current['teacher']).strip()[:120]
        vehicle = str(data.get('vehicle') if 'vehicle' in data else current['vehicle']).strip()[:120]
        general_notes = str(data.get('generalNotes') if 'generalNotes' in data else current['generalNotes'])[:4000]
        faults = sanitize_faults(data['faults']) if 'faults' in data else current['faults']
        timers = sanitize_timers(data['timers']) if 'timers' in data else current['timers']

        requested_status = data.get('status', current['status'])
        status = 'finalized' if requested_status == 'finalized' else 'draft'

        # Consistencia estricta entre estado y cronómetros (Bug #2)
        if 'status' in data and status == 'finalized':
            pause_all_timers(timers)
        elif has_running_timers(timers):
            status = 'draft'

        updated_at = now_iso()

        conn.execute(
            '''
            UPDATE exams
            SET date = ?, zone = ?, teacher = ?, vehicle = ?, general_notes = ?,
                faults_json = ?, timers_json = ?, status = ?, updated_at = ?
            WHERE id = ?
            ''',
            (
                date,
                zone,
                teacher,
                vehicle,
                general_notes,
                json.dumps(faults, ensure_ascii=False),
                json.dumps(timers, ensure_ascii=False),
                status,
                updated_at,
                exam_id,
            ),
        )
        row = conn.execute(
            '''
            SELECT id, student_id, student_name, date, zone, teacher, vehicle,
                   general_notes, faults_json, timers_json, status, created_at, updated_at
            FROM exams WHERE id = ?
            ''',
            (exam_id,),
        ).fetchone()
    return _serialize_exam(row)


def finalize_exam(db_path: str, exam_id: str, data: Optional[dict] = None) -> Optional[dict]:
    payload = dict(data) if isinstance(data, dict) else {}
    payload['status'] = 'finalized'
    return update_exam(db_path, exam_id, payload)


def delete_exam(db_path: str, exam_id: str) -> bool:
    with get_connection(db_path) as conn:
        cur = conn.execute('DELETE FROM exams WHERE id = ?', (exam_id,))
        return cur.rowcount > 0
