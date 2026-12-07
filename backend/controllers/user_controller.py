from flask import current_app

from backend.models.user_model import create_user, delete_user, list_users, update_user


def _db_path() -> str:
    return current_app.config['DB_PATH']


def list_users_action():
    return {'users': list_users(_db_path())}, 200


def create_user_action(payload: dict):
    try:
        user = create_user(_db_path(), payload)
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400
    public_user = {k: v for k, v in user.items() if k != 'tokenVersion'}
    return {'user': public_user}, 201


def update_user_action(user_id: str, payload: dict, acting_user: dict):
    try:
        user = update_user(_db_path(), user_id, payload, acting_user_id=acting_user['id'])
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400
    if not user:
        return {'error': 'Usuario no encontrado.', 'code': 'USER_NOT_FOUND'}, 404
    return {'user': user}, 200


def delete_user_action(user_id: str, acting_user: dict):
    try:
        deleted = delete_user(_db_path(), user_id, acting_user_id=acting_user['id'])
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400
    if not deleted:
        return {'error': 'Usuario no encontrado.', 'code': 'USER_NOT_FOUND'}, 404
    return {'deleted': True, 'id': user_id}, 200
