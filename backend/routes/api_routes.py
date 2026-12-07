from flask import Blueprint, jsonify, request

from backend.controllers.backup_controller import export_all_action, import_backup_action
from backend.controllers.catalog_controller import get_catalog_action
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

api_bp = Blueprint('api', __name__, url_prefix='/api')


def _json_body():
    data = request.get_json(silent=True)
    return data if data is not None else {}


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
