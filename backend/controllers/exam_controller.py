from flask import current_app, g

from backend.models.exam_model import (
    create_exam,
    delete_exam,
    finalize_exam,
    get_exam,
    list_exams,
    update_exam,
)


def _db_path() -> str:
    return current_app.config['DB_PATH']


def list_exams_action(student_id: str = None, status: str = None):
    exams = list_exams(_db_path(), student_id=student_id, status=status)
    return {'exams': exams}, 200


def create_exam_action(payload: dict):
    current_user = getattr(g, 'current_user', None) or {}
    evaluator_user_id = current_user.get('id')
    try:
        exam = create_exam(_db_path(), payload, evaluator_user_id=evaluator_user_id)
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400
    return {'exam': exam}, 201


def get_exam_action(exam_id: str):
    exam = get_exam(_db_path(), exam_id)
    if not exam:
        return {'error': 'Examen no encontrado.', 'code': 'EXAM_NOT_FOUND'}, 404
    return {'exam': exam}, 200


def update_exam_action(exam_id: str, payload: dict):
    try:
        exam = update_exam(_db_path(), exam_id, payload)
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400
    if not exam:
        return {'error': 'Examen no encontrado.', 'code': 'EXAM_NOT_FOUND'}, 404
    return {'exam': exam}, 200


def finalize_exam_action(exam_id: str, payload: dict = None):
    try:
        exam = finalize_exam(_db_path(), exam_id, payload)
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400
    if not exam:
        return {'error': 'Examen no encontrado.', 'code': 'EXAM_NOT_FOUND'}, 404
    return {'exam': exam}, 200


def delete_exam_action(exam_id: str):
    deleted = delete_exam(_db_path(), exam_id)
    if not deleted:
        return {'error': 'Examen no encontrado.', 'code': 'EXAM_NOT_FOUND'}, 404
    return {'deleted': True, 'id': exam_id}, 200
