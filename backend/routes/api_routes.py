from flask import Blueprint, current_app, g, jsonify, request

from backend.controllers.auth_controller import (
    cancel_2fa_action,
    change_password_action,
    login_action,
    logout_action,
    me_action,
    setup_admin_action,
    verify_2fa_action,
)
from backend.controllers.backup_controller import export_all_action, import_backup_action
from backend.controllers.catalog_controller import get_catalog_action
from backend.controllers.legal_controller import (
    get_legal_info_action,
    get_retention_summary_action,
    purge_expired_action,
    update_legal_config_action,
)
from backend.controllers.presets_controller import get_presets_action, update_presets_action
from backend.controllers.exam_controller import (
    create_exam_action,
    delete_exam_action,
    finalize_exam_action,
    get_exam_action,
    list_exams_action,
    update_exam_action,
)
from backend.controllers.student_controller import (
    create_student_action,
    delete_student_action,
    export_student_action,
    get_student_detail_action,
    list_students_action,
    update_student_action,
)
from backend.controllers.user_controller import (
    create_user_action,
    delete_user_action,
    list_users_action,
    update_user_action,
)
from backend.security import get_authenticated_user, is_same_origin_request, verify_csrf_token

api_bp = Blueprint('api', __name__, url_prefix='/api')

PUBLIC_AUTH_PATHS = {
    '/api/auth/me',
    '/api/auth/login',
    '/api/auth/setup',
    '/api/auth/2fa/verify',
    '/api/auth/2fa/cancel',
    '/api/auth/logout',
}
MUTATING_METHODS = {'POST', 'PUT', 'DELETE', 'PATCH'}


def _json_body():
    data = request.get_json(silent=True)
    return data if data is not None else {}


@api_bp.before_request
def enforce_auth_and_csrf():
    if request.method == 'OPTIONS':
        return None

    if request.method in MUTATING_METHODS and not is_same_origin_request():
        return jsonify({
            'error': 'Origen de solicitud no permitido.',
            'code': 'ORIGIN_FORBIDDEN',
        }), 403

    db_path = current_app.config['DB_PATH']
    user = get_authenticated_user(db_path)
    g.current_user = user

    if request.path == '/api/legal' and request.method == 'GET':
        return None

    if request.path in PUBLIC_AUTH_PATHS:
        # Si ya hay sesión activa, incluso en logout exigimos CSRF válido
        if request.path == '/api/auth/logout' and user is not None:
            if not verify_csrf_token(request.headers.get('X-CSRF-Token')):
                return jsonify({
                    'error': 'Token de seguridad inválido. Recarga la página.',
                    'code': 'CSRF_INVALID',
                }), 403
        return None

    if user is None:
        return jsonify({
            'error': 'Sesión requerida o revocada. Inicia sesión para continuar.',
            'code': 'AUTH_REQUIRED',
        }), 401

    if request.method in MUTATING_METHODS:
        if not verify_csrf_token(request.headers.get('X-CSRF-Token')):
            return jsonify({
                'error': 'Token de seguridad inválido. Recarga la página.',
                'code': 'CSRF_INVALID',
            }), 403

    is_admin_only = (
        request.path == '/api/users'
        or request.path.startswith('/api/users/')
        or request.path.startswith('/api/backup/')
        or request.path.startswith('/api/rgpd/')
        or (request.path == '/api/legal' and request.method != 'GET')
        or (request.path == '/api/presets' and request.method != 'GET')
    )
    if is_admin_only and user.get('role') != 'admin':
        return jsonify({
            'error': 'Acceso restringido a administradores.',
            'code': 'ADMIN_REQUIRED',
        }), 403

    return None


@api_bp.route('/auth/me', methods=['GET'])
def route_auth_me():
    body, status = me_action()
    return jsonify(body), status


@api_bp.route('/auth/setup', methods=['POST'])
def route_auth_setup():
    body, status = setup_admin_action(_json_body())
    return jsonify(body), status


@api_bp.route('/auth/login', methods=['POST'])
def route_auth_login():
    body, status = login_action(_json_body())
    return jsonify(body), status


@api_bp.route('/auth/2fa/verify', methods=['POST'])
def route_auth_2fa_verify():
    body, status = verify_2fa_action(_json_body())
    return jsonify(body), status


@api_bp.route('/auth/2fa/cancel', methods=['POST'])
def route_auth_2fa_cancel():
    body, status = cancel_2fa_action()
    return jsonify(body), status


@api_bp.route('/auth/logout', methods=['POST'])
def route_auth_logout():
    body, status = logout_action()
    return jsonify(body), status


@api_bp.route('/auth/change-password', methods=['POST'])
def route_auth_change_password():
    body, status = change_password_action(g.current_user, _json_body())
    return jsonify(body), status


@api_bp.route('/users', methods=['GET'])
def route_list_users():
    body, status = list_users_action()
    return jsonify(body), status


@api_bp.route('/users', methods=['POST'])
def route_create_user():
    body, status = create_user_action(_json_body())
    return jsonify(body), status


@api_bp.route('/users/<user_id>', methods=['PUT'])
def route_update_user(user_id: str):
    body, status = update_user_action(user_id, _json_body(), g.current_user)
    return jsonify(body), status


@api_bp.route('/users/<user_id>', methods=['DELETE'])
def route_delete_user(user_id: str):
    body, status = delete_user_action(user_id, g.current_user)
    return jsonify(body), status


@api_bp.route('/catalog', methods=['GET'])
def route_get_catalog():
    body, status = get_catalog_action()
    return jsonify(body), status


@api_bp.route('/students', methods=['GET'])
def route_list_students():
    query = request.args.get('q', '')
    body, status = list_students_action(query=query)
    return jsonify(body), status


@api_bp.route('/students', methods=['POST'])
def route_create_student():
    body, status = create_student_action(_json_body())
    return jsonify(body), status


@api_bp.route('/students/<student_id>', methods=['GET'])
def route_get_student(student_id: str):
    body, status = get_student_detail_action(student_id)
    return jsonify(body), status


@api_bp.route('/students/<student_id>', methods=['PUT'])
def route_update_student(student_id: str):
    body, status = update_student_action(student_id, _json_body())
    return jsonify(body), status


@api_bp.route('/students/<student_id>', methods=['DELETE'])
def route_delete_student(student_id: str):
    body, status = delete_student_action(student_id)
    return jsonify(body), status


@api_bp.route('/students/<student_id>/export', methods=['GET'])
def route_export_student(student_id: str):
    body, status = export_student_action(student_id)
    return jsonify(body), status


@api_bp.route('/exams', methods=['GET'])
def route_list_exams():
    student_id = request.args.get('studentId')
    exam_status = request.args.get('status')
    body, status = list_exams_action(student_id=student_id, status=exam_status)
    return jsonify(body), status


@api_bp.route('/exams', methods=['POST'])
def route_create_exam():
    body, status = create_exam_action(_json_body())
    return jsonify(body), status


@api_bp.route('/exams/<exam_id>', methods=['GET'])
def route_get_exam(exam_id: str):
    body, status = get_exam_action(exam_id)
    return jsonify(body), status


@api_bp.route('/exams/<exam_id>', methods=['PUT'])
def route_update_exam(exam_id: str):
    body, status = update_exam_action(exam_id, _json_body())
    return jsonify(body), status


@api_bp.route('/exams/<exam_id>/finalize', methods=['POST'])
def route_finalize_exam(exam_id: str):
    body, status = finalize_exam_action(exam_id, _json_body())
    return jsonify(body), status


@api_bp.route('/exams/<exam_id>', methods=['DELETE'])
def route_delete_exam(exam_id: str):
    body, status = delete_exam_action(exam_id)
    return jsonify(body), status


@api_bp.route('/backup/export', methods=['GET'])
def route_backup_export():
    body, status = export_all_action()
    return jsonify(body), status


@api_bp.route('/backup/import', methods=['POST'])
def route_backup_import():
    raw = request.get_json(silent=True)
    if raw is None:
        return jsonify({'error': 'Archivo JSON no válido.', 'code': 'BAD_IMPORT_FILE'}), 400
    body, status = import_backup_action(raw)
    return jsonify(body), status


@api_bp.route('/legal', methods=['GET'])
def route_get_legal():
    body, status = get_legal_info_action()
    return jsonify(body), status


@api_bp.route('/legal', methods=['PUT'])
def route_update_legal():
    body, status = update_legal_config_action(_json_body())
    return jsonify(body), status


@api_bp.route('/rgpd/retention', methods=['GET'])
def route_get_retention():
    body, status = get_retention_summary_action()
    return jsonify(body), status


@api_bp.route('/rgpd/purge-expired', methods=['POST'])
def route_purge_expired():
    body, status = purge_expired_action()
    return jsonify(body), status


@api_bp.route('/presets', methods=['GET'])
def route_get_presets():
    body, status = get_presets_action()
    return jsonify(body), status


@api_bp.route('/presets', methods=['PUT'])
def route_update_presets():
    body, status = update_presets_action(_json_body())
    return jsonify(body), status
