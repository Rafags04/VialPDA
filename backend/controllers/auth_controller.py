from flask import current_app, session

from backend.models.user_model import (
    activate_user_totp,
    change_own_password,
    count_users,
    create_user,
    ensure_pending_totp_secret,
    record_totp_step,
    update_recovery_codes,
    verify_credentials,
)
from backend.security import (
    clear_pending_2fa_session,
    establish_pending_2fa_session,
    establish_session,
    get_authenticated_user,
    get_client_ip,
    get_or_create_csrf_token,
    get_pending_2fa_context,
)
from backend.totp import (
    TOTP_ISSUER,
    build_otpauth_uri,
    consume_recovery_code,
    decrypt_totp_secret,
    generate_qr_svg_data_uri,
    generate_recovery_codes,
    verify_totp_code,
)

_PUBLIC_USER_KEYS = ('id', 'username', 'displayName', 'role', 'active', 'totpEnabled', 'createdAt', 'updatedAt')


def _db_path() -> str:
    return current_app.config['DB_PATH']


def _rate_limiter():
    return current_app.config['LOGIN_RATE_LIMITER']


def _public_user(user: dict) -> dict:
    return {k: user[k] for k in _PUBLIC_USER_KEYS if k in user}


def _build_pending_2fa_payload(db_path: str, internal_user: dict, mode: str) -> dict:
    payload = {
        'mode': mode,
        'user': _public_user(internal_user),
    }
    if mode == 'enroll':
        secret = ensure_pending_totp_secret(db_path, internal_user['id'], current_app.config['SECRET_KEY'])
        uri = build_otpauth_uri(internal_user['username'], secret)
        grouped = ' '.join(secret[i:i + 4] for i in range(0, len(secret), 4))
        payload['setup'] = {
            'qrDataUri': generate_qr_svg_data_uri(uri),
            'manualKey': grouped,
            'issuer': TOTP_ISSUER,
            'accountName': internal_user['username'],
        }
    return payload


def me_action():
    db = _db_path()
    total_users = count_users(db)
    user = get_authenticated_user(db)
    if user is not None:
        return {
            'authenticated': True,
            'needsSetup': False,
            'pending2fa': None,
            'user': user,
            'csrfToken': get_or_create_csrf_token(),
        }, 200

    pending_ctx = get_pending_2fa_context(db)
    pending_payload = (
        _build_pending_2fa_payload(db, pending_ctx['user'], pending_ctx['mode'])
        if pending_ctx
        else None
    )
    return {
        'authenticated': False,
        'needsSetup': total_users == 0,
        'pending2fa': pending_payload,
        'user': None,
        'csrfToken': '',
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

    establish_pending_2fa_session(user, 'enroll')
    pending = _build_pending_2fa_payload(db, user, 'enroll')
    return {
        'requires2fa': True,
        **pending,
    }, 201


def login_action(payload: dict):
    db = _db_path()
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

    user = verify_credentials(db, username, password)
    if not user:
        limiter.record_failure(ip, username)
        return {
            'error': 'Usuario o contraseña incorrectos, o cuenta desactivada.',
            'code': 'INVALID_CREDENTIALS',
        }, 401

    limiter.record_success(ip, username)
    mode = 'verify' if user.get('totpEnabled') else 'enroll'
    establish_pending_2fa_session(user, mode)
    pending = _build_pending_2fa_payload(db, user, mode)
    return {
        'requires2fa': True,
        **pending,
    }, 200


def verify_2fa_action(payload: dict):
    db = _db_path()
    ctx = get_pending_2fa_context(db)
    if not ctx:
        return {
            'error': 'La verificación ha caducado. Vuelve a introducir usuario y contraseña.',
            'code': 'PENDING_2FA_EXPIRED',
        }, 401

    user = ctx['user']
    mode = ctx['mode']
    ip = get_client_ip()
    limiter = _rate_limiter()
    allowed, retry_after = limiter.check_allowed(ip, user['username'])
    if not allowed:
        return {
            'error': f'Demasiados códigos incorrectos. Espera {retry_after} segundos antes de volver a intentarlo.',
            'code': 'RATE_LIMITED',
            'retryAfter': retry_after,
        }, 429

    data = payload if isinstance(payload, dict) else {}
    code = str(data.get('code') or '').strip()
    use_recovery = bool(data.get('useRecovery'))

    if mode == 'enroll':
        secret = decrypt_totp_secret(user.get('totpSecretStored', ''), current_app.config['SECRET_KEY'])
        matched_step = verify_totp_code(secret, code, last_step=0)
        if matched_step is None:
            limiter.record_failure(ip, user['username'])
            return {
                'error': 'El código de 6 dígitos no es válido. Comprueba la hora del móvil e inténtalo de nuevo.',
                'code': 'INVALID_2FA_CODE',
            }, 401

        plain_codes, hashed_codes = generate_recovery_codes()
        activated = activate_user_totp(db, user['id'], matched_step, hashed_codes)
        limiter.record_success(ip, user['username'])
        csrf_token = establish_session(activated)
        return {
            'authenticated': True,
            'user': _public_user(activated),
            'csrfToken': csrf_token,
            'recoveryCodes': plain_codes,
        }, 200

    # mode == 'verify'
    if use_recovery:
        hashes = user.get('recoveryCodeHashes') or []
        remaining = consume_recovery_code(code, hashes)
        if remaining is None:
            limiter.record_failure(ip, user['username'])
            return {
                'error': 'Código de recuperación no válido o ya utilizado.',
                'code': 'INVALID_RECOVERY_CODE',
            }, 401

        update_recovery_codes(db, user['id'], remaining)
        limiter.record_success(ip, user['username'])
        csrf_token = establish_session(user)
        return {
            'authenticated': True,
            'user': _public_user(user),
            'csrfToken': csrf_token,
            'usedRecoveryCode': True,
            'remainingRecoveryCodes': len(remaining),
        }, 200

    secret = decrypt_totp_secret(user.get('totpSecretStored', ''), current_app.config['SECRET_KEY'])
    matched_step = verify_totp_code(secret, code, last_step=user.get('totpLastStep', 0))
    if matched_step is None:
        limiter.record_failure(ip, user['username'])
        return {
            'error': 'Código de verificación incorrecto o ya usado. Espera al siguiente código de tu app.',
            'code': 'INVALID_2FA_CODE',
        }, 401

    record_totp_step(db, user['id'], matched_step)
    limiter.record_success(ip, user['username'])
    csrf_token = establish_session(user)
    return {
        'authenticated': True,
        'user': _public_user(user),
        'csrfToken': csrf_token,
        'usedRecoveryCode': False,
    }, 200


def cancel_2fa_action():
    clear_pending_2fa_session()
    return {'ok': True}, 200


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
