from flask import Flask, jsonify, request

from backend.config import DEFAULT_DB_PATH, DIST_DIR, MAX_IMPORT_BYTES
from backend.database import init_db
from backend.routes.api_routes import api_bp
from backend.routes.web_routes import web_bp


def create_app(test_config=None):
    # static_folder=None evita que Flask intercepte rutas estáticas antes que web_routes (Bug #1)
    app = Flask(__name__, static_folder=None)
    app.config.from_mapping(
        DB_PATH=DEFAULT_DB_PATH,
        DIST_DIR=str(DIST_DIR),
        MAX_CONTENT_LENGTH=MAX_IMPORT_BYTES,
    )
    if test_config:
        app.config.update(test_config)

    init_db(app.config['DB_PATH'])

    app.register_blueprint(api_bp)
    app.register_blueprint(web_bp)

    @app.errorhandler(400)
    def handle_400(err):
        if request.path.startswith('/api/'):
            return jsonify({'error': 'Solicitud inválida.', 'code': 'BAD_REQUEST'}), 400
        return 'Bad Request', 400

    @app.errorhandler(404)
    def handle_404(err):
        if request.path.startswith('/api/'):
            return jsonify({'error': 'Recurso no encontrado.', 'code': 'NOT_FOUND'}), 404
        return 'Not Found', 404

    @app.errorhandler(413)
    def handle_413(err):
        if request.path.startswith('/api/'):
            return jsonify({'error': 'El archivo supera el límite máximo permitido (8 MB).', 'code': 'IMPORT_TOO_LARGE'}), 413
        return 'Payload Too Large', 413

    @app.errorhandler(500)
    def handle_500(err):
        if request.path.startswith('/api/'):
            return jsonify({'error': 'Error interno del servidor.', 'code': 'INTERNAL_ERROR'}), 500
        return 'Internal Server Error', 500

    return app
