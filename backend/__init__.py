from datetime import timedelta
from flask import Flask, jsonify, request
from werkzeug.middleware.proxy_fix import ProxyFix

from backend.config import DEFAULT_DB_PATH, DIST_DIR, MAX_IMPORT_BYTES, get_security_settings
from backend.database import init_db
from backend.models.user_model import bootstrap_admin_from_env
from backend.routes.api_routes import api_bp
from backend.routes.web_routes import web_bp
from backend.security import LoginRateLimiter, get_client_ip, is_ip_allowed

CSP_POLICY = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob:; "
    "font-src 'self' data:; "
    "connect-src 'self'; "
    "object-src 'none'; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "form-action 'self'"
)


def create_app(test_config=None):
    app = Flask(__name__, static_folder=None)

    initial_db = (test_config or {}).get('DB_PATH', DEFAULT_DB_PATH)
    sec = get_security_settings(initial_db)

    app.config.from_mapping(
        DB_PATH=initial_db,
        DIST_DIR=str(DIST_DIR),
        MAX_CONTENT_LENGTH=MAX_IMPORT_BYTES,
        SECRET_KEY=sec['SECRET_KEY'],
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE='Lax',
        SESSION_COOKIE_SECURE=sec['COOKIE_SECURE'],
        PERMANENT_SESSION_LIFETIME=timedelta(days=sec['SESSION_DAYS']),
        ALLOWED_IPS=sec['ALLOWED_IPS'],
        TRUST_PROXY=sec['TRUST_PROXY'],
        LOGIN_RATE_LIMITER=LoginRateLimiter(),
    )
    if test_config:
        app.config.update(test_config)

    if app.config.get('TRUST_PROXY', 0) > 0:
        hops = int(app.config['TRUST_PROXY'])
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=hops, x_proto=hops, x_host=hops)

    init_db(app.config['DB_PATH'])
    bootstrap_admin_from_env(
        app.config['DB_PATH'],
        sec['ADMIN_USERNAME'],
        sec['ADMIN_PASSWORD'],
    )

    @app.before_request
    def enforce_allowed_ips():
        allowed_ips = app.config.get('ALLOWED_IPS') or []
        if not allowed_ips:
            return None
        client_ip = get_client_ip()
        # Permitir healthcheck interno de Docker desde loopback aunque ALLOWED_IPS sea estricto
        if request.path == '/health' and client_ip in ('127.0.0.1', '::1'):
            return None
        if not is_ip_allowed(client_ip, allowed_ips):
            if request.path.startswith('/api/'):
                return jsonify({'error': 'Acceso denegado desde esta dirección IP.', 'code': 'IP_FORBIDDEN'}), 403
            return 'Acceso denegado desde esta dirección de red.', 403
        return None

    @app.after_request
    def add_security_headers(response):
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['X-Frame-Options'] = 'DENY'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
        response.headers['Content-Security-Policy'] = CSP_POLICY
        if request.is_secure:
            response.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
        if request.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
        return response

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
