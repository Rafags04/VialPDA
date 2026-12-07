import os
from pathlib import Path
from flask import Blueprint, current_app, jsonify, send_from_directory

from backend.database import get_connection

web_bp = Blueprint('web', __name__)

FILE_EXTENSIONS = {
    '.js', '.mjs', '.css', '.png', '.jpg', '.jpeg', '.gif', '.svg',
    '.ico', '.webp', '.json', '.webmanifest', '.map', '.txt', '.woff', '.woff2',
}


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
    try:
        with get_connection(current_app.config['DB_PATH']) as conn:
            conn.execute('SELECT 1').fetchone()
        return jsonify({'status': 'ok', 'database': 'ok'}), 200
    except Exception as exc:
        return jsonify({'status': 'error', 'database': str(exc)}), 500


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
    clean_path = path.replace('\\', '/')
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
