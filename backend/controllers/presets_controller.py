from flask import current_app

from backend.models.settings_model import get_effective_presets, save_presets


def _db_path() -> str:
    return current_app.config['DB_PATH']


def get_presets_action():
    presets = get_effective_presets(_db_path())
    return presets, 200


def update_presets_action(payload: dict):
    try:
        save_presets(_db_path(), payload)
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400
    return get_effective_presets(_db_path()), 200
