from datetime import datetime, timezone
import secrets
import time
import unicodedata
from typing import Dict, List, Optional

from backend.database import get_connection
from backend.models.rules import evaluate_simulation


def make_id(prefix: str = 'id') -> str:
    ts = int(time.time() * 1000)
    rand = secrets.token_hex(4)
    return f'{prefix}_{ts:x}_{rand}'


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def normalize_text(value: str) -> str:
    text = str(value or '').lower()
    nfd = unicodedata.normalize('NFD', text)
    return ''.join(ch for ch in nfd if unicodedata.category(ch) != 'Mn')


def _serialize_student(row) -> dict:
    return {
        'id': row['id'],
        'name': row['name'],
        'phone': row['phone'],
        'email': row['email'],
        'notes': row['notes'],
        'createdAt': row['created_at'],
        'updatedAt': row['updated_at'],
    }


def list_students(db_path: str, query: str = '') -> List[dict]:
    import json

    q = normalize_text(query).strip()
    with get_connection(db_path) as conn:
        student_rows = conn.execute(
            'SELECT id, name, phone, email, notes, created_at, updated_at FROM students'
        ).fetchall()
        exam_rows = conn.execute(
            '''
            SELECT id, student_id, date, status, faults_json, created_at
            FROM exams
            ORDER BY date DESC, created_at DESC
            '''
        ).fetchall()

    exams_by_student: Dict[str, List] = {}
    for er in exam_rows:
        exams_by_student.setdefault(er['student_id'], []).append(er)

    result: List[dict] = []
    for row in student_rows:
        s = _serialize_student(row)
        if q:
            haystack = normalize_text(f"{s['name']} {s['phone']} {s['email']} {s['notes']}")
            if q not in haystack:
                continue

        st_exams = exams_by_student.get(s['id'], [])
        apto_count = 0
        no_apto_count = 0
        open_draft_id: Optional[str] = None
        latest_exam: Optional[dict] = None

        for idx, er in enumerate(st_exams):
            try:
                faults = json.loads(er['faults_json'] or '[]')
            except (TypeError, ValueError):
                faults = []
            ev = evaluate_simulation(faults)
            if ev['noApto']:
                no_apto_count += 1
            else:
                apto_count += 1

            if er['status'] != 'finalized' and open_draft_id is None:
                open_draft_id = er['id']

            if idx == 0:
                latest_exam = {
                    'id': er['id'],
                    'date': er['date'],
                    'result': ev['result'],
                    'noApto': ev['noApto'],
                    'status': er['status'],
                }

        s['examCount'] = len(st_exams)
        s['aptoCount'] = apto_count
        s['noAptoCount'] = no_apto_count
        s['latestExam'] = latest_exam
        s['openDraftId'] = open_draft_id
        result.append(s)

    result.sort(key=lambda item: normalize_text(item['name']))
    return result


def get_student(db_path: str, student_id: str) -> Optional[dict]:
    with get_connection(db_path) as conn:
        row = conn.execute(
            'SELECT id, name, phone, email, notes, created_at, updated_at FROM students WHERE id = ?',
            (student_id,),
        ).fetchone()
        return _serialize_student(row) if row else None


def create_student(db_path: str, data: dict) -> dict:
    if not isinstance(data, dict):
        raise ValueError('Datos de alumno inválidos.')

    name = str(data.get('name') or data.get('studentName') or '').strip()[:120]
    if not name:
        raise ValueError('El nombre del alumno es obligatorio.')

    phone = str(data.get('phone') or '').strip()[:60]
    email = str(data.get('email') or '').strip()[:120]
    notes = str(data.get('notes') or '').strip()[:4000]
    now = now_iso()
    student_id = str(data.get('id') or '').strip() or make_id('stu')
    created_at = str(data.get('createdAt') or now)[:40]
    updated_at = str(data.get('updatedAt') or now)[:40]

    with get_connection(db_path) as conn:
        conn.execute(
            '''
            INSERT INTO students (id, name, phone, email, notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ''',
            (student_id, name, phone, email, notes, created_at, updated_at),
        )
        row = conn.execute(
            'SELECT id, name, phone, email, notes, created_at, updated_at FROM students WHERE id = ?',
            (student_id,),
        ).fetchone()
    return _serialize_student(row)


def upsert_student(db_path: str, data: dict) -> Optional[dict]:
    if not isinstance(data, dict):
        return None
    name = str(data.get('name') or data.get('studentName') or '').strip()[:120]
    if not name:
        return None

    student_id = str(data.get('id') or '').strip() or make_id('stu')
    phone = str(data.get('phone') or '').strip()[:60]
    email = str(data.get('email') or '').strip()[:120]
    notes = str(data.get('notes') or '')[:4000]
    now = now_iso()
    created_at = str(data.get('createdAt') or now)[:40]
    updated_at = str(data.get('updatedAt') or now)[:40]

    with get_connection(db_path) as conn:
        existing = conn.execute('SELECT id FROM students WHERE id = ?', (student_id,)).fetchone()
        if existing:
            conn.execute(
                '''
                UPDATE students
                SET name = ?, phone = ?, email = ?, notes = ?, updated_at = ?
                WHERE id = ?
                ''',
                (name, phone, email, notes, updated_at, student_id),
            )
            conn.execute(
                'UPDATE exams SET student_name = ? WHERE student_id = ?',
                (name, student_id),
            )
        else:
            conn.execute(
                '''
                INSERT INTO students (id, name, phone, email, notes, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ''',
                (student_id, name, phone, email, notes, created_at, updated_at),
            )
        row = conn.execute(
            'SELECT id, name, phone, email, notes, created_at, updated_at FROM students WHERE id = ?',
            (student_id,),
        ).fetchone()
    return _serialize_student(row)


def update_student(db_path: str, student_id: str, data: dict) -> Optional[dict]:
    if not isinstance(data, dict):
        raise ValueError('Datos de actualización inválidos.')

    with get_connection(db_path) as conn:
        existing = conn.execute(
            'SELECT id, name, phone, email, notes, created_at, updated_at FROM students WHERE id = ?',
            (student_id,),
        ).fetchone()
        if not existing:
            return None

        name = existing['name']
        if 'name' in data:
            candidate = str(data.get('name') or '').strip()[:120]
            if not candidate:
                raise ValueError('El nombre del alumno no puede estar vacío.')
            name = candidate

        phone = str(data.get('phone') if 'phone' in data else existing['phone'] or '').strip()[:60]
        email = str(data.get('email') if 'email' in data else existing['email'] or '').strip()[:120]
        notes = str(data.get('notes') if 'notes' in data else existing['notes'] or '')[:4000]
        updated_at = now_iso()

        conn.execute(
            '''
            UPDATE students
            SET name = ?, phone = ?, email = ?, notes = ?, updated_at = ?
            WHERE id = ?
            ''',
            (name, phone, email, notes, updated_at, student_id),
        )
        # Sincronizar student_name en todos sus exámenes dentro de la misma transacción
        if name != existing['name']:
            conn.execute(
                'UPDATE exams SET student_name = ? WHERE student_id = ?',
                (name, student_id),
            )

        row = conn.execute(
            'SELECT id, name, phone, email, notes, created_at, updated_at FROM students WHERE id = ?',
            (student_id,),
        ).fetchone()
        return _serialize_student(row)


def delete_student(db_path: str, student_id: str) -> bool:
    with get_connection(db_path) as conn:
        cur = conn.execute('DELETE FROM students WHERE id = ?', (student_id,))
        return cur.rowcount > 0
