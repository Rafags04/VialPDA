from typing import Callable, List, Tuple
from sqlalchemy import text

from backend.database import get_connection, get_dialect_name
from backend.migrations import (
    m001_initial_schema,
    m002_normalize_exam_faults,
    m003_add_user_totp,
    m004_add_student_rgpd,
)

MigrationEntry = Tuple[str, str, Callable]

MIGRATIONS: List[MigrationEntry] = [
    ('001_initial_schema', 'Tablas iniciales: users, students, exams, settings', m001_initial_schema.upgrade),
    ('002_normalize_exam_faults', 'Normalizar faltas en exam_faults y columnas resumen/evaluador en exams', m002_normalize_exam_faults.upgrade),
    ('003_add_user_totp', 'Añadir autenticación 2FA TOTP y códigos de recuperación en users', m003_add_user_totp.upgrade),
    ('004_add_student_rgpd', 'Añadir registro de información RGPD en students', m004_add_student_rgpd.upgrade),
]


def run_migrations(db_target: str) -> List[str]:
    dialect = get_dialect_name(db_target)
    applied: List[str] = []

    with get_connection(db_target) as conn:
        mysql_locked = False
        if dialect == 'mysql':
            lock_row = conn.execute(
                text("SELECT GET_LOCK('simulador_pda_migrations', 30) AS acquired")
            ).mappings().fetchone()
            mysql_locked = bool(lock_row and lock_row['acquired'] == 1)

        try:
            conn.execute(text('DROP TABLE IF EXISTS schema_migrations'))

            for version, _description, upgrade_fn in MIGRATIONS:
                upgrade_fn(conn, dialect)
                applied.append(version)
        finally:
            if dialect == 'mysql' and mysql_locked:
                try:
                    conn.execute(text("SELECT RELEASE_LOCK('simulador_pda_migrations')"))
                except Exception:
                    pass

    return applied
