from typing import List
from sqlalchemy import inspect, text


def get_ddl_statements(dialect: str) -> List[str]:
    return [
        "ALTER TABLE students ADD COLUMN rgpd_informed_at VARCHAR(40) NOT NULL DEFAULT ''",
    ]


def _ensure_settings_schema(conn, dialect: str) -> None:
    inspector = inspect(conn)
    if 'settings' not in inspector.get_table_names():
        return

    cols = {col['name'] for col in inspector.get_columns('settings')}
    if 'setting_key' in cols:
        return

    table_opts = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' if dialect == 'mysql' else ''
    existing_rows = []
    if 'key' in cols and 'value_json' in cols:
        quoted_key = '`key`' if dialect == 'mysql' else '"key"'
        existing_rows = conn.execute(
            text(f'SELECT {quoted_key} AS legacy_key, value_json FROM settings')
        ).mappings().fetchall()

    conn.execute(text('DROP TABLE settings'))
    conn.execute(
        text(
            f'''
            CREATE TABLE settings (
                setting_key VARCHAR(120) PRIMARY KEY,
                value_json TEXT NOT NULL
            ){table_opts}
            '''
        )
    )
    for row in existing_rows:
        conn.execute(
            text('INSERT INTO settings (setting_key, value_json) VALUES (:k, :v)'),
            {'k': row['legacy_key'], 'v': row['value_json']},
        )


def upgrade(conn, dialect: str) -> None:
    _ensure_settings_schema(conn, dialect)

    existing_cols = {col['name'] for col in inspect(conn).get_columns('students')}
    if 'rgpd_informed_at' not in existing_cols:
        conn.execute(
            text("ALTER TABLE students ADD COLUMN rgpd_informed_at VARCHAR(40) NOT NULL DEFAULT ''")
        )
