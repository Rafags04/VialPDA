from flask import current_app

from backend.models.catalog_model import get_blocks, get_catalog, get_catalog_warnings


def get_catalog_action():
    _ = current_app
    return {
        'items': get_catalog(),
        'blocks': get_blocks(),
        'warnings': get_catalog_warnings(),
    }, 200
