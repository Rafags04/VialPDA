from datetime import datetime, timedelta, timezone
import json
import os
import re
from typing import Dict
from sqlalchemy import text

from backend.database import get_connection
from backend.validators import sanitize_free_text, validate_email

LEGAL_SETTING_KEY = 'legal_config'
_DEFAULT_ENTITY_PLACEHOLDER = 'Autoescuela (Configurar titular en Accesos → Protección de Datos)'
_NIF_RE = re.compile(r'^[A-Za-z0-9 ./-]{2,32}$')


def _parse_retention_months(raw, fallback: int = 24) -> int:
    try:
        val = int(str(raw if raw is not None else fallback).strip())
    except (TypeError, ValueError):
        return fallback
    return max(1, min(120, val))


def default_legal_config() -> Dict[str, object]:
    return {
        'entityName': os.environ.get('LEGAL_ENTITY_NAME', '').strip() or _DEFAULT_ENTITY_PLACEHOLDER,
        'nif': os.environ.get('LEGAL_NIF', '').strip() or 'Pendiente de configurar',
        'address': os.environ.get('LEGAL_ADDRESS', '').strip() or 'Pendiente de configurar',
        'email': os.environ.get('LEGAL_EMAIL', '').strip(),
        'dpoContact': os.environ.get('LEGAL_DPO_CONTACT', '').strip(),
        'retentionMonths': _parse_retention_months(os.environ.get('DATA_RETENTION_MONTHS', '24'), 24),
    }


def _normalize_legal_dict(raw: dict, defaults: dict) -> Dict[str, object]:
    if not isinstance(raw, dict):
        return dict(defaults)

    entity_name = sanitize_free_text(raw.get('entityName'), max_len=160) or defaults['entityName']
    nif = sanitize_free_text(raw.get('nif'), max_len=32) or defaults['nif']
    address = sanitize_free_text(raw.get('address'), max_len=240) or defaults['address']
    dpo_contact = sanitize_free_text(raw.get('dpoContact'), max_len=160)
    raw_email = str(raw.get('email') if 'email' in raw else defaults['email']).strip().lower()
    try:
        email = validate_email(raw_email)
    except ValueError:
        email = str(defaults['email'] or '')

    retention_months = _parse_retention_months(
        raw.get('retentionMonths'),
        fallback=int(defaults['retentionMonths']),
    )

    return {
        'entityName': entity_name,
        'nif': nif,
        'address': address,
        'email': email,
        'dpoContact': dpo_contact,
        'retentionMonths': retention_months,
    }


def get_legal_config(db_path: str) -> Dict[str, object]:
    defaults = default_legal_config()
    with get_connection(db_path) as conn:
        row = conn.execute(
            text('SELECT value_json FROM settings WHERE setting_key = :k'),
            {'k': LEGAL_SETTING_KEY},
        ).mappings().fetchone()

    if not row:
        return defaults

    try:
        parsed = json.loads(row['value_json'] or '{}')
    except (TypeError, ValueError):
        return defaults

    return _normalize_legal_dict(parsed, defaults)


def save_legal_config(db_path: str, payload: dict) -> Dict[str, object]:
    if not isinstance(payload, dict):
        raise ValueError('Datos legales inválidos.')

    entity_name = sanitize_free_text(payload.get('entityName'), max_len=160)
    if len(entity_name) < 2:
        raise ValueError('El nombre o razón social del titular es obligatorio (mínimo 2 caracteres).')

    nif = sanitize_free_text(payload.get('nif'), max_len=32)
    if nif and not _NIF_RE.match(nif):
        raise ValueError('El NIF/CIF contiene caracteres no permitidos.')

    address = sanitize_free_text(payload.get('address'), max_len=240)
    email = validate_email(payload.get('email', ''))
    dpo_contact = sanitize_free_text(payload.get('dpoContact'), max_len=160)

    raw_months = payload.get('retentionMonths', 24)
    try:
        retention_months = int(str(raw_months).strip())
    except (TypeError, ValueError) as exc:
        raise ValueError('El plazo de conservación debe ser un número entero entre 1 y 120 meses.') from exc
    if retention_months < 1 or retention_months > 120:
        raise ValueError('El plazo de conservación debe estar entre 1 y 120 meses.')

    config = {
        'entityName': entity_name,
        'nif': nif or 'Pendiente de configurar',
        'address': address or 'Pendiente de configurar',
        'email': email,
        'dpoContact': dpo_contact,
        'retentionMonths': retention_months,
    }
    serialized = json.dumps(config, ensure_ascii=False)

    with get_connection(db_path) as conn:
        existing = conn.execute(
            text('SELECT setting_key FROM settings WHERE setting_key = :k'),
            {'k': LEGAL_SETTING_KEY},
        ).mappings().fetchone()
        if existing:
            conn.execute(
                text('UPDATE settings SET value_json = :v WHERE setting_key = :k'),
                {'k': LEGAL_SETTING_KEY, 'v': serialized},
            )
        else:
            conn.execute(
                text('INSERT INTO settings (setting_key, value_json) VALUES (:k, :v)'),
                {'k': LEGAL_SETTING_KEY, 'v': serialized},
            )

    return config


def compute_retention_cutoff_iso(retention_months: int) -> str:
    months = _parse_retention_months(retention_months, 24)
    cutoff_dt = datetime.now(timezone.utc) - timedelta(days=months * 30)
    return cutoff_dt.isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def _find_expired_student_ids(conn, cutoff_iso: str) -> tuple:
    student_rows = conn.execute(
        text('SELECT id, updated_at FROM students')
    ).mappings().fetchall()
    exam_rows = conn.execute(
        text('SELECT student_id, MAX(updated_at) AS max_exam_upd FROM exams GROUP BY student_id')
    ).mappings().fetchall()

    latest_exam_map = {r['student_id']: str(r['max_exam_upd'] or '') for r in exam_rows}
    expired_ids = []
    for row in student_rows:
        st_id = row['id']
        st_upd = str(row['updated_at'] or '')
        ex_upd = latest_exam_map.get(st_id, '')
        last_activity = max(st_upd, ex_upd)
        if last_activity and last_activity < cutoff_iso:
            expired_ids.append(st_id)
    return expired_ids, len(student_rows)


def get_retention_summary(db_path: str, retention_months: int) -> Dict[str, object]:
    months = _parse_retention_months(retention_months, 24)
    cutoff_iso = compute_retention_cutoff_iso(months)
    with get_connection(db_path) as conn:
        expired_ids, total_students = _find_expired_student_ids(conn, cutoff_iso)

    return {
        'retentionMonths': months,
        'cutoffDate': cutoff_iso[:10],
        'expiredStudentsCount': len(expired_ids),
        'totalStudentsCount': total_students,
    }


def purge_expired_students(db_path: str, retention_months: int) -> Dict[str, object]:
    months = _parse_retention_months(retention_months, 24)
    cutoff_iso = compute_retention_cutoff_iso(months)
    purged = 0
    with get_connection(db_path) as conn:
        expired_ids, _ = _find_expired_student_ids(conn, cutoff_iso)
        for st_id in expired_ids:
            res = conn.execute(
                text('DELETE FROM students WHERE id = :id'),
                {'id': st_id},
            )
            if res.rowcount > 0:
                purged += 1

    return {
        'purgedStudents': purged,
        'cutoffDate': cutoff_iso[:10],
        'retentionMonths': months,
    }
