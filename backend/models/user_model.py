import hashlib
import re
from typing import List, Optional
from sqlalchemy import text
from werkzeug.security import check_password_hash, generate_password_hash

from backend.database import get_connection
from backend.models.student_model import make_id, now_iso

USERNAME_RE = re.compile(r'^[a-z0-9._-]{3,32}$')
VALID_ROLES = {'admin', 'teacher'}
PASSWORD_HASH_METHOD = 'scrypt' if hasattr(hashlib, 'scrypt') else 'pbkdf2:sha256:600000'
DUMMY_HASH = generate_password_hash('dummy-timing-guard-password', method=PASSWORD_HASH_METHOD)


def _hash_password(password: str) -> str:
    return generate_password_hash(password, method=PASSWORD_HASH_METHOD)


def _validate_username(raw: str) -> str:
    username = str(raw or '').strip().lower()
    if not USERNAME_RE.match(username):
        raise ValueError('El usuario debe tener entre 3 y 32 caracteres (letras minúsculas, números, ".", "_" o "-").')
    return username


def _validate_password(password: str) -> str:
    pwd = str(password or '')
    if len(pwd) < 8 or len(pwd) > 128:
        raise ValueError('La contraseña debe tener entre 8 y 128 caracteres.')
    return pwd


def _serialize_public_user(row) -> dict:
    return {
        'id': row['id'],
        'username': row['username'],
        'displayName': row['display_name'],
        'role': row['role'],
        'active': bool(row['active']),
        'createdAt': row['created_at'],
        'updatedAt': row['updated_at'],
    }


def _serialize_internal_user(row) -> dict:
    data = _serialize_public_user(row)
    data['tokenVersion'] = int(row['token_version'])
    return data


def count_users(db_path: str) -> int:
    with get_connection(db_path) as conn:
        row = conn.execute(text('SELECT COUNT(*) AS cnt FROM users')).mappings().fetchone()
        return int(row['cnt']) if row else 0


def count_active_admins(db_path: str) -> int:
    with get_connection(db_path) as conn:
        row = conn.execute(
            text("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND active = 1")
        ).mappings().fetchone()
        return int(row['cnt']) if row else 0


def list_users(db_path: str) -> List[dict]:
    with get_connection(db_path) as conn:
        rows = conn.execute(
            text(
                '''
                SELECT id, username, display_name, role, active, created_at, updated_at
                FROM users
                ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, LOWER(username) ASC
                '''
            )
        ).mappings().fetchall()
    return [_serialize_public_user(r) for r in rows]


def get_user_by_id(db_path: str, user_id: str, include_internal: bool = False) -> Optional[dict]:
    with get_connection(db_path) as conn:
        row = conn.execute(
            text(
                '''
                SELECT id, username, display_name, role, active, token_version, created_at, updated_at
                FROM users WHERE id = :user_id
                '''
            ),
            {'user_id': user_id},
        ).mappings().fetchone()
    if not row:
        return None
    return _serialize_internal_user(row) if include_internal else _serialize_public_user(row)


def get_user_by_username(db_path: str, username: str) -> Optional[dict]:
    clean = str(username or '').strip().lower()
    if not clean:
        return None
    with get_connection(db_path) as conn:
        row = conn.execute(
            text(
                '''
                SELECT id, username, display_name, role, active, token_version, created_at, updated_at
                FROM users WHERE username = :username
                '''
            ),
            {'username': clean},
        ).mappings().fetchone()
    return _serialize_internal_user(row) if row else None


def create_user(db_path: str, data: dict) -> dict:
    if not isinstance(data, dict):
        raise ValueError('Datos de usuario inválidos.')

    username = _validate_username(data.get('username'))
    display_name = str(data.get('displayName') or data.get('display_name') or username).strip()[:80]
    if not display_name:
        raise ValueError('El nombre visible es obligatorio.')

    password = _validate_password(data.get('password'))
    role = str(data.get('role') or 'teacher').strip().lower()
    if role not in VALID_ROLES:
        raise ValueError('Rol no válido. Usa "admin" o "teacher".')

    active = 1 if data.get('active', True) else 0
    now = now_iso()
    user_id = make_id('usr')
    pw_hash = _hash_password(password)

    with get_connection(db_path) as conn:
        existing = conn.execute(
            text('SELECT id FROM users WHERE username = :username'),
            {'username': username},
        ).mappings().fetchone()
        if existing:
            raise ValueError('Ese nombre de usuario ya existe.')

        conn.execute(
            text(
                '''
                INSERT INTO users (id, username, display_name, password_hash, role, active, token_version, created_at, updated_at)
                VALUES (:id, :username, :display_name, :password_hash, :role, :active, 1, :created_at, :updated_at)
                '''
            ),
            {
                'id': user_id,
                'username': username,
                'display_name': display_name,
                'password_hash': pw_hash,
                'role': role,
                'active': active,
                'created_at': now,
                'updated_at': now,
            },
        )
        row = conn.execute(
            text(
                '''
                SELECT id, username, display_name, role, active, token_version, created_at, updated_at
                FROM users WHERE id = :id
                '''
            ),
            {'id': user_id},
        ).mappings().fetchone()
    return _serialize_internal_user(row)


def verify_credentials(db_path: str, username: str, password: str) -> Optional[dict]:
    clean_user = str(username or '').strip().lower()
    pwd = str(password or '')
    if not clean_user or not pwd:
        check_password_hash(DUMMY_HASH, 'invalid-empty')
        return None

    with get_connection(db_path) as conn:
        row = conn.execute(
            text(
                '''
                SELECT id, username, display_name, password_hash, role, active, token_version, created_at, updated_at
                FROM users WHERE username = :username
                '''
            ),
            {'username': clean_user},
        ).mappings().fetchone()

    if not row:
        check_password_hash(DUMMY_HASH, pwd)
        return None

    valid_pw = check_password_hash(row['password_hash'], pwd)
    if not valid_pw or not bool(row['active']):
        return None

    return _serialize_internal_user(row)


def update_user(db_path: str, user_id: str, data: dict, acting_user_id: Optional[str] = None) -> Optional[dict]:
    if not isinstance(data, dict):
        raise ValueError('Datos de actualización inválidos.')

    with get_connection(db_path) as conn:
        existing = conn.execute(
            text(
                '''
                SELECT id, username, display_name, password_hash, role, active, token_version, created_at, updated_at
                FROM users WHERE id = :user_id
                '''
            ),
            {'user_id': user_id},
        ).mappings().fetchone()
        if not existing:
            return None

        display_name = existing['display_name']
        if 'displayName' in data:
            cand = str(data.get('displayName') or '').strip()[:80]
            if not cand:
                raise ValueError('El nombre visible no puede quedar vacío.')
            display_name = cand

        role = existing['role']
        if 'role' in data:
            cand_role = str(data.get('role') or '').strip().lower()
            if cand_role not in VALID_ROLES:
                raise ValueError('Rol no válido.')
            role = cand_role

        active = bool(existing['active'])
        if 'active' in data:
            active = bool(data.get('active'))

        # Proteger al último administrador activo
        if existing['role'] == 'admin' and int(existing['active']) == 1:
            if role != 'admin' or not active:
                row_cnt = conn.execute(
                    text("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND active = 1")
                ).mappings().fetchone()
                if int(row_cnt['cnt']) <= 1:
                    raise ValueError('Debe quedar al menos un administrador activo.')

        if acting_user_id and user_id == acting_user_id and not active:
            raise ValueError('No puedes desactivar tu propia cuenta mientras estás conectado.')

        pw_hash = existing['password_hash']
        token_version = int(existing['token_version'])

        if 'password' in data and str(data.get('password') or ''):
            new_pw = _validate_password(data.get('password'))
            pw_hash = _hash_password(new_pw)
            token_version += 1

        if not active:
            token_version += 1

        now = now_iso()
        conn.execute(
            text(
                '''
                UPDATE users
                SET display_name = :display_name,
                    role = :role,
                    active = :active,
                    password_hash = :password_hash,
                    token_version = :token_version,
                    updated_at = :updated_at
                WHERE id = :user_id
                '''
            ),
            {
                'display_name': display_name,
                'role': role,
                'active': 1 if active else 0,
                'password_hash': pw_hash,
                'token_version': token_version,
                'updated_at': now,
                'user_id': user_id,
            },
        )
        row = conn.execute(
            text(
                '''
                SELECT id, username, display_name, role, active, token_version, created_at, updated_at
                FROM users WHERE id = :user_id
                '''
            ),
            {'user_id': user_id},
        ).mappings().fetchone()
    return _serialize_public_user(row)


def change_own_password(db_path: str, user_id: str, current_password: str, new_password: str) -> int:
    new_pw = _validate_password(new_password)
    curr_pw = str(current_password or '')
    if not curr_pw:
        raise ValueError('Debes indicar tu contraseña actual.')

    with get_connection(db_path) as conn:
        row = conn.execute(
            text('SELECT id, password_hash, active, token_version FROM users WHERE id = :user_id'),
            {'user_id': user_id},
        ).mappings().fetchone()
        if not row or not bool(row['active']):
            raise ValueError('Cuenta no disponible.')
        if not check_password_hash(row['password_hash'], curr_pw):
            raise ValueError('La contraseña actual no es correcta.')

        new_version = int(row['token_version']) + 1
        conn.execute(
            text(
                '''
                UPDATE users
                SET password_hash = :password_hash,
                    token_version = :token_version,
                    updated_at = :updated_at
                WHERE id = :user_id
                '''
            ),
            {
                'password_hash': _hash_password(new_pw),
                'token_version': new_version,
                'updated_at': now_iso(),
                'user_id': user_id,
            },
        )
        return new_version


def delete_user(db_path: str, user_id: str, acting_user_id: Optional[str] = None) -> bool:
    if acting_user_id and user_id == acting_user_id:
        raise ValueError('No puedes eliminar tu propia cuenta activa.')

    with get_connection(db_path) as conn:
        existing = conn.execute(
            text('SELECT id, role, active FROM users WHERE id = :user_id'),
            {'user_id': user_id},
        ).mappings().fetchone()
        if not existing:
            return False

        if existing['role'] == 'admin' and int(existing['active']) == 1:
            row_cnt = conn.execute(
                text("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND active = 1")
            ).mappings().fetchone()
            if int(row_cnt['cnt']) <= 1:
                raise ValueError('No se puede eliminar al último administrador activo.')

        cur = conn.execute(text('DELETE FROM users WHERE id = :user_id'), {'user_id': user_id})
        return cur.rowcount > 0


def bootstrap_admin_from_env(db_path: str, username: str, password: str) -> Optional[dict]:
    if not username or not password:
        return None
    if count_users(db_path) > 0:
        return None
    return create_user(db_path, {
        'username': username,
        'displayName': 'Administrador',
        'password': password,
        'role': 'admin',
        'active': True,
    })
