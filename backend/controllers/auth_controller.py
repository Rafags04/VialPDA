from flask import current_app, session

from backend.models.user_model import (
    change_own_password,
    count_users,
    create_user,
    verify_credentials,
)
from backend.security import (
    establish_session,
    get_authenticated_user,
    get_client_ip,
    get_or_create_csrf_token,
)


def _db_path() -> str:
    return current_app.config['DB_PATH']


def _rate_limiter():
    return current_app.config['LOGIN_RATE_LIMITER']


def me_action():
    db = _db_path()
    total_users = count_users(db)
    user = get_authenticated_user(db)
    csrf_token = get_or_create_csrf_token() if user else ''
    return {
        'authenticated': user is not None,
        'needsSetup': total_users == 0,
        'user': user,
        'csrfToken': csrf_token,
    }, 200


def setup_admin_action(payload: dict):
    db = _db_path()
    if count_users(db) > 0:
        return {
            'error': 'La configuración inicial ya fue completada. Solicita acceso a un administrador.',
            'code': 'SETUP_ALREADY_DONE',
        }, 403

    data = dict(payload) if isinstance(payload, dict) else {}
    data['role'] = 'admin'
    data['active'] = True
    try:
        user = create_user(db, data)
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400

    csrf_token = establish_session(user)
    public_user = {k: v for k, v in user.items() if k != 'tokenVersion'}
    return {
        'user': public_user,
        'csrfToken': csrf_token,
    }, 201


def login_action(payload: dict):
    data = payload if isinstance(payload, dict) else {}
    username = str(data.get('username') or '').strip().lower()
    password = str(data.get('password') or '')

    ip = get_client_ip()
    limiter = _rate_limiter()
    allowed, retry_after = limiter.check_allowed(ip, username)
    if not allowed:
        return {
            'error': f'Demasiados intentos fallidos. Espera {retry_after} segundos antes de volver a intentarlo.',
            'code': 'RATE_LIMITED',
            'retryAfter': retry_after,
        }, 429

    user = verify_credentials(_db_path(), username, password)
    if not user:
        limiter.record_failure(ip, username)
        return {
            'error': 'Usuario o contraseña incorrectos, o cuenta desactivada.',
            'code': 'INVALID_CREDENTIALS',
        }, 401

    limiter.record_success(ip, username)
    csrf_token = establish_session(user)
    public_user = {k: v for k, v in user.items() if k != 'tokenVersion'}
    return {
        'user': public_user,
        'csrfToken': csrf_token,
    }, 200


def logout_action():
    session.clear()
    return {'ok': True}, 200


def change_password_action(current_user: dict, payload: dict):
    data = payload if isinstance(payload, dict) else {}
    try:
        new_version = change_own_password(
            _db_path(),
            current_user['id'],
            data.get('currentPassword', ''),
            data.get('newPassword', ''),
        )
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400

    # Actualizar versión en la sesión actual para no desconectar al propio usuario
    session['token_version'] = new_version
    return {'ok': True}, 200
