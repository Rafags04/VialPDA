from datetime import datetime, timedelta, timezone
import json
import os
import re
from typing import Dict
from sqlalchemy import text

from backend.database import get_connection
from backend.validators import sanitize_free_text, validate_email, validate_vehicle

LEGAL_SETTING_KEY = 'legal_config'
PRESETS_SETTING_KEY = 'exam_presets'
DEFAULT_FREQUENT_FAULT_IDS = [190, 48, 45, 34, 89, 39, 110, 127]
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


def _dedupe_text_list(items, normalize_fn, max_items: int = 30):
    seen = set()
    out = []
    for raw in items or []:
        cleaned = normalize_fn(raw)
        if not cleaned:
            continue
        key = cleaned.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(cleaned)
        if len(out) >= max_items:
            break
    return out


def get_saved_presets(db_path: str) -> Dict[str, object]:
    with get_connection(db_path) as conn:
        row = conn.execute(
            text('SELECT value_json FROM settings WHERE setting_key = :k'),
            {'k': PRESETS_SETTING_KEY},
        ).mappings().fetchone()

    if not row:
        return {'vehicles': [], 'zones': []}

    try:
        parsed = json.loads(row['value_json'] or '{}')
    except (TypeError, ValueError):
        return {'vehicles': [], 'zones': []}

    if not isinstance(parsed, dict):
        return {'vehicles': [], 'zones': []}

    vehicles = _dedupe_text_list(
        parsed.get('vehicles') if isinstance(parsed.get('vehicles'), list) else [],
        lambda v: sanitize_free_text(v, max_len=20).upper(),
        max_items=30,
    )
    zones = _dedupe_text_list(
        parsed.get('zones') if isinstance(parsed.get('zones'), list) else [],
        lambda z: sanitize_free_text(z, max_len=120),
        max_items=30,
    )
    return {'vehicles': vehicles, 'zones': zones}


def save_presets(db_path: str, payload: dict) -> Dict[str, object]:
    if not isinstance(payload, dict):
        raise ValueError('Datos de atajos inválidos.')

    raw_vehicles = payload.get('vehicles', [])
    raw_zones = payload.get('zones', [])
    if not isinstance(raw_vehicles, list) or not isinstance(raw_zones, list):
        raise ValueError('Las listas de vehículos y zonas deben ser arrays.')

    validated_vehicles = []
    for item in raw_vehicles[:30]:
        v = validate_vehicle(item)
        if v:
            validated_vehicles.append(v)

    vehicles = _dedupe_text_list(validated_vehicles, lambda x: x, max_items=30)
    zones = _dedupe_text_list(
        raw_zones[:30],
        lambda z: sanitize_free_text(z, max_len=120),
        max_items=30,
    )

    serialized = json.dumps({'vehicles': vehicles, 'zones': zones}, ensure_ascii=False)
    with get_connection(db_path) as conn:
        existing = conn.execute(
            text('SELECT setting_key FROM settings WHERE setting_key = :k'),
            {'k': PRESETS_SETTING_KEY},
        ).mappings().fetchone()
        if existing:
            conn.execute(
                text('UPDATE settings SET value_json = :v WHERE setting_key = :k'),
                {'k': PRESETS_SETTING_KEY, 'v': serialized},
            )
        else:
            conn.execute(
                text('INSERT INTO settings (setting_key, value_json) VALUES (:k, :v)'),
                {'k': PRESETS_SETTING_KEY, 'v': serialized},
            )

    return {'vehicles': vehicles, 'zones': zones}


def get_effective_presets(db_path: str) -> Dict[str, object]:
    saved = get_saved_presets(db_path)
    with get_connection(db_path) as conn:
        recent_vehicle_rows = conn.execute(
            text(
                "SELECT vehicle FROM exams WHERE vehicle <> '' "
                'ORDER BY updated_at DESC LIMIT 50'
            )
        ).mappings().fetchall()
        recent_zone_rows = conn.execute(
            text(
                "SELECT zone FROM exams WHERE zone <> '' "
                'ORDER BY updated_at DESC LIMIT 50'
            )
        ).mappings().fetchall()
        freq_rows = conn.execute(
            text(
                'SELECT catalog_fault_id, COUNT(*) AS cnt '
                'FROM exam_faults '
                'WHERE catalog_fault_id IS NOT NULL '
                'GROUP BY catalog_fault_id '
                'ORDER BY cnt DESC, catalog_fault_id ASC '
                'LIMIT 8'
            )
        ).mappings().fetchall()

    combined_vehicles = _dedupe_text_list(
        list(saved['vehicles']) + [r['vehicle'] for r in recent_vehicle_rows],
        lambda v: sanitize_free_text(v, max_len=20).upper(),
        max_items=20,
    )
    combined_zones = _dedupe_text_list(
        list(saved['zones']) + [r['zone'] for r in recent_zone_rows],
        lambda z: sanitize_free_text(z, max_len=120),
        max_items=20,
    )

    frequent_ids = []
    seen_ids = set()
    for r in freq_rows:
        try:
            fid = int(r['catalog_fault_id'])
        except (TypeError, ValueError):
            continue
        if fid > 0 and fid not in seen_ids:
            seen_ids.add(fid)
            frequent_ids.append(fid)

    for default_fid in DEFAULT_FREQUENT_FAULT_IDS:
        if len(frequent_ids) >= 8:
            break
        if default_fid not in seen_ids:
            seen_ids.add(default_fid)
            frequent_ids.append(default_fid)

    return {
        'vehicles': combined_vehicles,
        'zones': combined_zones,
        'savedVehicles': saved['vehicles'],
        'savedZones': saved['zones'],
        'frequentFaultIds': frequent_ids,
    }
