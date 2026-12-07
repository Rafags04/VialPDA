from flask import current_app

from backend.models.exam_model import list_exams
from backend.models.student_model import (
    create_student,
    delete_student,
    get_student,
    list_students,
    now_iso,
    update_student,
)


def _db_path() -> str:
    return current_app.config['DB_PATH']


def list_students_action(query: str = ''):
    students = list_students(_db_path(), query=query)
    return {'students': students}, 200


def create_student_action(payload: dict):
    try:
        student = create_student(_db_path(), payload)
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400
    return {'student': student}, 201


def get_student_detail_action(student_id: str):
    student = get_student(_db_path(), student_id)
    if not student:
        return {'error': 'Alumno no encontrado.', 'code': 'STUDENT_NOT_FOUND'}, 404
    exams = list_exams(_db_path(), student_id=student_id)
    return {'student': student, 'exams': exams}, 200


def update_student_action(student_id: str, payload: dict):
    try:
        student = update_student(_db_path(), student_id, payload)
    except ValueError as exc:
        return {'error': str(exc), 'code': 'VALIDATION_ERROR'}, 400
    if not student:
        return {'error': 'Alumno no encontrado.', 'code': 'STUDENT_NOT_FOUND'}, 404
    return {'student': student}, 200


def delete_student_action(student_id: str):
    deleted = delete_student(_db_path(), student_id)
    if not deleted:
        return {'error': 'Alumno no encontrado.', 'code': 'STUDENT_NOT_FOUND'}, 404
    return {'deleted': True, 'id': student_id}, 200


def export_student_action(student_id: str):
    student = get_student(_db_path(), student_id)
    if not student:
        return {'error': 'Alumno no encontrado.', 'code': 'STUDENT_NOT_FOUND'}, 404
    exams = list_exams(_db_path(), student_id=student_id)
    return {
        'exportedAt': now_iso(),
        'version': '1.0.0',
        'rgpdNotice': 'Exportación de datos personales conforme a los arts. 15 y 20 del RGPD (UE 2016/679).',
        'students': [student],
        'simulations': exams,
    }, 200
