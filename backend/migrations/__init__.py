from datetime import datetime, timezone
from typing import Callable, List, Tuple
from sqlalchemy import text

from backend.database import get_connection, get_dialect_name
from backend.migrations import (
    m001_initial_schema,
    m002_normalize_exam_faults,
    m003_add_user_totp,
)

MigrationEntry = Tuple[str, str, Callable]

MIGRATIONS: List[MigrationEntry] = [
    ('001_initial_schema', 'Tablas iniciales: users, students, exams, settings', m001_initial_schema.upgrade),
    ('002_normalize_exam_faults', 'Normalizar faltas en exam_faults y columnas resumen/evaluador en exams', m002_normalize_exam_faults.upgrade),
    ('003_add_user_totp', 'Añadir autenticación 2FA TOTP y códigos de recuperación en users', m003_add_user_totp.upgrade),
]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def _ensure_migrations_table(conn, dialect: str) -> None:
    table_opts = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' if dialect == 'mysql' else ''
    conn.execute(
        text(
            f'''
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version VARCHAR(64) PRIMARY KEY,
                description VARCHAR(255) NOT NULL DEFAULT '',
                applied_at VARCHAR(40) NOT NULL
            ){table_opts}
            '''
        )
    )


def run_migrations(db_target: str) -> List[str]:
    dialect = get_dialect_name(db_target)
    newly_applied: List[str] = []

    with get_connection(db_target) as conn:
        mysql_locked = False
        if dialect == 'mysql':
            lock_row = conn.execute(
                text("SELECT GET_LOCK('simulador_pda_migrations', 30) AS acquired")
            ).mappings().fetchone()
            mysql_locked = bool(lock_row and lock_row['acquired'] == 1)

        try:
            _ensure_migrations_table(conn, dialect)
            existing_rows = conn.execute(
                text('SELECT version FROM schema_migrations')
            ).mappings().fetchall()
            applied_versions = {row['version'] for row in existing_rows}

            for version, description, upgrade_fn in MIGRATIONS:
                if version in applied_versions:
                    continue
                upgrade_fn(conn, dialect)
                conn.execute(
                    text(
                        '''
                        INSERT INTO schema_migrations (version, description, applied_at)
                        VALUES (:version, :description, :applied_at)
                        '''
                    ),
                    {
                        'version': version,
                        'description': description[:255],
                        'applied_at': _now_iso(),
                    },
                )
                newly_applied.append(version)
        finally:
            if dialect == 'mysql' and mysql_locked:
                try:
                    conn.execute(text("SELECT RELEASE_LOCK('simulador_pda_migrations')"))
                except Exception:
                    pass

    return newly_applied
