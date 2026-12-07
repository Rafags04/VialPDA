import os
from pathlib import Path
from flask import Blueprint, current_app, jsonify, send_from_directory
from sqlalchemy import text

from backend.database import get_connection

web_bp = Blueprint('web', __name__)

FILE_EXTENSIONS = {
    '.js', '.mjs', '.css', '.png', '.jpg', '.jpeg', '.gif', '.svg',
    '.ico', '.webp', '.json', '.webmanifest', '.txt', '.woff', '.woff2',
}

_FORBIDDEN_EXTENSIONS = {
    '.map', '.py', '.pyc', '.pyo', '.sql', '.db', '.sqlite', '.sqlite3',
    '.env', '.bak', '.old', '.orig', '.tmp', '.log', '.yml', '.yaml',
    '.toml', '.ini', '.cfg', '.conf', '.bat', '.sh', '.ps1', '.md',
    '.pem', '.key', '.crt', '.p12', '.pfx',
}


_WINDOWS_DEVICE_NAMES = {
    'CON', 'PRN', 'AUX', 'NUL',
    *(f'COM{i}' for i in range(1, 10)),
    *(f'LPT{i}' for i in range(1, 10)),
}


def _is_unsafe_static_path(raw_path: str) -> bool:
    if not raw_path or '\x00' in raw_path or '\\' in raw_path or ':' in raw_path:
        return True
    normalized = raw_path.strip('/')
    if not normalized or '//' in normalized:
        return True
    for part in normalized.split('/'):
        if not part or part.startswith('.'):
            return True
        if part.endswith(' ') or part.endswith('.'):
            return True
        stem = part.split('.', 1)[0].strip().upper()
        if stem in _WINDOWS_DEVICE_NAMES:
            return True
    if Path(normalized).suffix.lower() in _FORBIDDEN_EXTENSIONS:
        return True
    return False


def _with_cache_headers(response, rel_path: str):
    normalized = rel_path.replace('\\', '/').lstrip('/')
    if normalized in ('index.html', 'sw.js', 'manifest.webmanifest'):
        response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
    elif normalized.startswith('assets/'):
        response.headers['Cache-Control'] = 'public, max-age=31536000, immutable'
    else:
        response.headers['Cache-Control'] = 'public, max-age=3600'
    return response


@web_bp.route('/health', methods=['GET'])
def health():
    db_target = current_app.config['DB_PATH']
    try:
        with get_connection(db_target) as conn:
            conn.execute(text('SELECT 1')).fetchone()
        return jsonify({'status': 'ok'}), 200
    except Exception:
        current_app.logger.exception('Healthcheck database error')
        return jsonify({'status': 'error'}), 500


@web_bp.route('/', methods=['GET'])
def index():
    dist_dir = str(current_app.config['DIST_DIR'])
    index_path = os.path.join(dist_dir, 'index.html')
    if not os.path.isfile(index_path):
        return 'Frontend no compilado. Ejecuta npm run build.', 404
    resp = send_from_directory(dist_dir, 'index.html')
    return _with_cache_headers(resp, 'index.html')


@web_bp.route('/<path:path>', methods=['GET'])
def serve_static_or_spa(path: str):
    if _is_unsafe_static_path(path):
        return 'Access Denied', 403

    clean_path = path.replace('\\', '/').strip('/')
    if clean_path == 'api' or clean_path.startswith('api/'):
        return jsonify({'error': 'Ruta de API no encontrada.', 'code': 'NOT_FOUND'}), 404

    dist_dir = os.path.abspath(str(current_app.config['DIST_DIR']))
    full_path = os.path.abspath(os.path.join(dist_dir, clean_path))

    try:
        is_inside = os.path.commonpath([full_path, dist_dir]) == dist_dir
    except ValueError:
        is_inside = False

    if not is_inside:
        return 'Access Denied', 403

    if os.path.isfile(full_path):
        resp = send_from_directory(dist_dir, clean_path)
        return _with_cache_headers(resp, clean_path)

    # Si pide un recurso con extensión (p. ej. /assets/no-existe.js), devolver 404 real
    ext = Path(clean_path).suffix.lower()
    if ext in FILE_EXTENSIONS or clean_path.startswith('assets/'):
        return 'Not Found', 404

    # Para rutas SPA sin extensión, devolver index.html (con no-cache)
    index_path = os.path.join(dist_dir, 'index.html')
    if os.path.isfile(index_path):
        resp = send_from_directory(dist_dir, 'index.html')
        return _with_cache_headers(resp, 'index.html')

    return 'Not Found', 404
