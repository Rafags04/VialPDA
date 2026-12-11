from flask import current_app

from backend.models.settings_model import (
    get_legal_config,
    get_retention_summary,
    purge_expired_students,
    save_legal_config,
)


def _db_path() -> str:
    return current_app.config['DB_PATH']


def get_legal_info_action():
    legal = get_legal_config(_db_path())
    session_cookie_name = str(current_app.config.get('SESSION_COOKIE_NAME') or 'pda_session')
    lifetime = current_app.config.get('PERMANENT_SESSION_LIFETIME')
    session_days = max(1, int(getattr(lifetime, 'days', 1) or 1))

    cookies = [
        {
            'name': session_cookie_name,
            'kind': 'Cookie técnica (HttpOnly)',
            'owner': 'Propia',
            'purpose': 'Mantener la sesión autenticada del evaluador y proteger frente a ataques CSRF.',
            'duration': f'{session_days} día(s)',
            'exempt': True,
        },
        {
            'name': 'simulador_pda_wake_lock',
            'kind': 'Almacenamiento local (localStorage)',
            'owner': 'Propia',
            'purpose': 'Recordar la preferencia de mantener la pantalla encendida durante un examen práctico.',
            'duration': 'Persistente en el dispositivo',
            'exempt': True,
        },
        {
            'name': 'simulador_pda_cookie_notice_v1',
            'kind': 'Almacenamiento local (localStorage)',
            'owner': 'Propia',
            'purpose': 'Recordar que se ha leído el aviso informativo de cookies técnicas.',
            'duration': 'Persistente en el dispositivo',
            'exempt': True,
        },
        {
            'name': 'simulador_pda_theme',
            'kind': 'Almacenamiento local (localStorage)',
            'owner': 'Propia',
            'purpose': 'Recordar la preferencia de modo claro u oscuro para conducción nocturna.',
            'duration': 'Persistente en el dispositivo',
            'exempt': True,
        },
    ]

    return {
        'legal': legal,
        'cookies': cookies,
        'thirdPartyCookies': False,
        'sessionDays': session_days,
    }, 200


def update_legal_config_action(payload: dict):
    try:
        saved = save_legal_config(_db_path(), payload)
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400
    return {'legal': saved}, 200


def get_retention_summary_action():
    legal = get_legal_config(_db_path())
    summary = get_retention_summary(_db_path(), int(legal['retentionMonths']))
    return summary, 200


def purge_expired_action():
    legal = get_legal_config(_db_path())
    result = purge_expired_students(_db_path(), int(legal['retentionMonths']))
    return result, 200
