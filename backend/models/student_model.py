from datetime import datetime, timezone
import re
import secrets
import time
import unicodedata
from typing import Dict, List, Optional
from sqlalchemy import text

from backend.database import get_connection
from backend.validators import (
    sanitize_free_text,
    validate_email,
    validate_person_name,
    validate_phone,
)


def make_id(prefix: str = 'id') -> str:
    ts = int(time.time() * 1000)
    rand = secrets.token_hex(4)
    return f'{prefix}_{ts:x}_{rand}'


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def normalize_text(value: str) -> str:
    text_val = str(value or '').lower()
    nfd = unicodedata.normalize('NFD', text_val)
    return ''.join(ch for ch in nfd if unicodedata.category(ch) != 'Mn')


def _serialize_student(row) -> dict:
    return {
        'id': row['id'],
        'name': row['name'],
        'phone': row['phone'],
        'email': row['email'],
        'notes': row['notes'],
        'rgpdInformedAt': row['rgpd_informed_at'] or '',
        'createdAt': row['created_at'],
        'updatedAt': row['updated_at'],
    }


def list_students(db_path: str, query: str = '') -> List[dict]:
    q = normalize_text(query).strip()
    with get_connection(db_path) as conn:
        student_rows = conn.execute(
            text('SELECT id, name, phone, email, notes, rgpd_informed_at, created_at, updated_at FROM students')
        ).mappings().fetchall()
        exam_rows = conn.execute(
            text(
                '''
                SELECT id, student_id, date, status, result, created_at
                FROM exams
                ORDER BY date DESC, created_at DESC
                '''
            )
        ).mappings().fetchall()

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
            res_label = str(er['result'] or 'APTO')
            is_no_apto = res_label == 'NO APTO'
            if is_no_apto:
                no_apto_count += 1
            else:
                apto_count += 1

            if er['status'] != 'finalized' and open_draft_id is None:
                open_draft_id = er['id']

            if idx == 0:
                latest_exam = {
                    'id': er['id'],
                    'date': er['date'],
                    'result': res_label,
                    'noApto': is_no_apto,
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
            text('SELECT id, name, phone, email, notes, rgpd_informed_at, created_at, updated_at FROM students WHERE id = :id'),
            {'id': student_id},
        ).mappings().fetchone()
        return _serialize_student(row) if row else None


def create_student(db_path: str, data: dict) -> dict:
    if not isinstance(data, dict):
        raise ValueError('Datos de alumno inválidos.')

    name = validate_person_name(
        data.get('name') or data.get('studentName'),
        field_label='El nombre del alumno',
        required=True,
        max_len=120,
    )
    phone = validate_phone(data.get('phone'))
    email = validate_email(data.get('email'))
    notes = sanitize_free_text(data.get('notes'), max_len=4000)
    now = now_iso()
    raw_rgpd = sanitize_free_text(data.get('rgpdInformedAt'), max_len=40)
    if raw_rgpd:
        rgpd_informed_at = raw_rgpd
    elif bool(data.get('rgpdInformed')):
        rgpd_informed_at = now
    else:
        rgpd_informed_at = ''

    student_id = str(data.get('id') or '').strip() or make_id('stu')
    created_at = str(data.get('createdAt') or now)[:40]
    updated_at = str(data.get('updatedAt') or now)[:40]

    with get_connection(db_path) as conn:
        conn.execute(
            text(
                '''
                INSERT INTO students (id, name, phone, email, notes, rgpd_informed_at, created_at, updated_at)
                VALUES (:id, :name, :phone, :email, :notes, :rgpd_informed_at, :created_at, :updated_at)
                '''
            ),
            {
                'id': student_id,
                'name': name,
                'phone': phone,
                'email': email,
                'notes': notes,
                'rgpd_informed_at': rgpd_informed_at,
                'created_at': created_at,
                'updated_at': updated_at,
            },
        )
        row = conn.execute(
            text('SELECT id, name, phone, email, notes, rgpd_informed_at, created_at, updated_at FROM students WHERE id = :id'),
            {'id': student_id},
        ).mappings().fetchone()
    return _serialize_student(row)


def upsert_student(db_path: str, data: dict) -> Optional[dict]:
    if not isinstance(data, dict):
        return None
    raw_name = sanitize_free_text(data.get('name') or data.get('studentName'), max_len=120)
    if not raw_name:
        return None
    try:
        name = validate_person_name(raw_name, field_label='El nombre del alumno', required=True, max_len=120)
    except ValueError:
        name = raw_name

    student_id = str(data.get('id') or '').strip() or make_id('stu')
    raw_digits = re.sub(r'\D', '', str(data.get('phone') or ''))[:15]
    phone = raw_digits if 9 <= len(raw_digits) <= 15 else ''
    try:
        email = validate_email(data.get('email'))
    except ValueError:
        email = ''
    notes = sanitize_free_text(data.get('notes'), max_len=4000)
    now = now_iso()
    raw_rgpd = sanitize_free_text(data.get('rgpdInformedAt'), max_len=40)
    rgpd_informed_at = raw_rgpd or (now if bool(data.get('rgpdInformed')) else '')
    created_at = str(data.get('createdAt') or now)[:40]
    updated_at = str(data.get('updatedAt') or now)[:40]

    with get_connection(db_path) as conn:
        existing = conn.execute(
            text('SELECT id, rgpd_informed_at FROM students WHERE id = :id'),
            {'id': student_id},
        ).mappings().fetchone()
        if existing:
            kept_rgpd = rgpd_informed_at or (existing['rgpd_informed_at'] or '')
            conn.execute(
                text(
                    '''
                    UPDATE students
                    SET name = :name, phone = :phone, email = :email, notes = :notes, rgpd_informed_at = :rgpd_informed_at, updated_at = :updated_at
                    WHERE id = :id
                    '''
                ),
                {
                    'id': student_id,
                    'name': name,
                    'phone': phone,
                    'email': email,
                    'notes': notes,
                    'rgpd_informed_at': kept_rgpd,
                    'updated_at': updated_at,
                },
            )
            conn.execute(
                text('UPDATE exams SET student_name = :name WHERE student_id = :id'),
                {'name': name, 'id': student_id},
            )
        else:
            conn.execute(
                text(
                    '''
                    INSERT INTO students (id, name, phone, email, notes, rgpd_informed_at, created_at, updated_at)
                    VALUES (:id, :name, :phone, :email, :notes, :rgpd_informed_at, :created_at, :updated_at)
                    '''
                ),
                {
                    'id': student_id,
                    'name': name,
                    'phone': phone,
                    'email': email,
                    'notes': notes,
                    'rgpd_informed_at': rgpd_informed_at,
                    'created_at': created_at,
                    'updated_at': updated_at,
                },
            )
        row = conn.execute(
            text('SELECT id, name, phone, email, notes, rgpd_informed_at, created_at, updated_at FROM students WHERE id = :id'),
            {'id': student_id},
        ).mappings().fetchone()
    return _serialize_student(row)


def update_student(db_path: str, student_id: str, data: dict) -> Optional[dict]:
    if not isinstance(data, dict):
        raise ValueError('Datos de actualización inválidos.')

    with get_connection(db_path) as conn:
        existing = conn.execute(
            text('SELECT id, name, phone, email, notes, rgpd_informed_at, created_at, updated_at FROM students WHERE id = :id'),
            {'id': student_id},
        ).mappings().fetchone()
        if not existing:
            return None

        name = existing['name']
        if 'name' in data:
            name = validate_person_name(
                data.get('name'),
                field_label='El nombre del alumno',
                required=True,
                max_len=120,
            )

        phone = validate_phone(data.get('phone')) if 'phone' in data else (existing['phone'] or '')
        email = validate_email(data.get('email')) if 'email' in data else (existing['email'] or '')
        notes = sanitize_free_text(data.get('notes'), max_len=4000) if 'notes' in data else (existing['notes'] or '')
        updated_at = now_iso()

        rgpd_informed_at = existing['rgpd_informed_at'] or ''
        if 'rgpdInformedAt' in data:
            rgpd_informed_at = sanitize_free_text(data.get('rgpdInformedAt'), max_len=40)
        elif data.get('rgpdInformed') is True and not rgpd_informed_at:
            rgpd_informed_at = updated_at

        conn.execute(
            text(
                '''
                UPDATE students
                SET name = :name, phone = :phone, email = :email, notes = :notes, rgpd_informed_at = :rgpd_informed_at, updated_at = :updated_at
                WHERE id = :id
                '''
            ),
            {
                'id': student_id,
                'name': name,
                'phone': phone,
                'email': email,
                'notes': notes,
                'rgpd_informed_at': rgpd_informed_at,
                'updated_at': updated_at,
            },
        )
        # Sincronizar student_name en todos sus exámenes dentro de la misma transacción
        if name != existing['name']:
            conn.execute(
                text('UPDATE exams SET student_name = :name WHERE student_id = :id'),
                {'name': name, 'id': student_id},
            )

        row = conn.execute(
            text('SELECT id, name, phone, email, notes, rgpd_informed_at, created_at, updated_at FROM students WHERE id = :id'),
            {'id': student_id},
        ).mappings().fetchone()
        return _serialize_student(row)


def delete_student(db_path: str, student_id: str) -> bool:
    with get_connection(db_path) as conn:
        cur = conn.execute(
            text('DELETE FROM students WHERE id = :id'),
            {'id': student_id},
        )
        return cur.rowcount > 0
