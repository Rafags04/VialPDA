from flask import current_app

from backend.models.exam_model import list_exams, upsert_exam
from backend.models.student_model import (
    list_students,
    normalize_text,
    now_iso,
    upsert_student,
)


def _db_path() -> str:
    return current_app.config['DB_PATH']


def export_all_action():
    db = _db_path()
    students = list_students(db)
    simulations = list_exams(db)
    return {
        'exportedAt': now_iso(),
        'version': '1.0.0',
        'students': students,
        'simulations': simulations,
    }, 200


def _is_single_exam_object(payload) -> bool:
    if not isinstance(payload, dict):
        return False
    if 'simulations' in payload or 'exams' in payload or 'students' in payload:
        return False
    exam_keys = {'faults', 'timers', 'studentName', 'studentId', 'date', 'status'}
    return any(k in payload for k in exam_keys)


def import_backup_action(payload):
    db = _db_path()

    raw_students = []
    raw_exams = []

    if isinstance(payload, list):
        raw_exams = payload
    elif isinstance(payload, dict):
        if _is_single_exam_object(payload):
            raw_exams = [payload]
        else:
            if isinstance(payload.get('students'), list):
                raw_students = payload['students']
            if isinstance(payload.get('simulations'), list):
                raw_exams = payload['simulations']
            elif isinstance(payload.get('exams'), list):
                raw_exams = payload['exams']
            elif 'simulations' not in payload and 'exams' not in payload and not raw_students:
                return {
                    'error': 'La copia no tiene un formato compatible.',
                    'code': 'IMPORT_BAD_SHAPE',
                }, 400
    else:
        return {
            'error': 'La copia no tiene un formato compatible.',
            'code': 'IMPORT_BAD_SHAPE',
        }, 400

    existing_students = list_students(db)
    by_id = {s['id']: s for s in existing_students}
    by_name = {normalize_text(s['name']): s for s in existing_students}

    imported_students = 0
    imported_exams = 0
    skipped = 0

    for raw_st in raw_students:
        if not isinstance(raw_st, dict):
            skipped += 1
            continue
        name = str(raw_st.get('name') or raw_st.get('studentName') or '').strip()
        if not name:
            skipped += 1
            continue

        # Reconciliar por id primero, luego por nombre normalizado para evitar duplicados
        st_id = str(raw_st.get('id') or '').strip()
        target_id = st_id
        if st_id not in by_id:
            matched = by_name.get(normalize_text(name))
            if matched:
                target_id = matched['id']

        st_payload = {**raw_st}
        if target_id:
            st_payload['id'] = target_id
        saved = upsert_student(db, st_payload)
        if saved:
            by_id[saved['id']] = saved
            by_name[normalize_text(saved['name'])] = saved
            imported_students += 1
        else:
            skipped += 1

    for raw_sim in raw_exams:
        if not isinstance(raw_sim, dict):
            skipped += 1
            continue

        sim_data = dict(raw_sim)
        stu_id = str(sim_data.get('studentId') or '').strip()
        stu_name = str(sim_data.get('studentName') or '').strip()

        resolved_student = by_id.get(stu_id) if stu_id else None
        if not resolved_student:
            lookup_name = stu_name or 'Alumno sin nombre'
            resolved_student = by_name.get(normalize_text(lookup_name))
            if not resolved_student:
                resolved_student = upsert_student(db, {'name': lookup_name})
                if resolved_student:
                    by_id[resolved_student['id']] = resolved_student
                    by_name[normalize_text(resolved_student['name'])] = resolved_student
                    imported_students += 1

        if not resolved_student:
            skipped += 1
            continue

        sim_data['studentId'] = resolved_student['id']
        sim_data['studentName'] = resolved_student['name']
        upsert_exam(db, sim_data)
        imported_exams += 1

    if imported_students == 0 and imported_exams == 0:
        return {
            'error': 'La copia está vacía o no contiene datos válidos.',
            'code': 'IMPORT_EMPTY',
        }, 400

    return {
        'importedStudents': imported_students,
        'importedExams': imported_exams,
        'skipped': skipped,
    }, 200
