from typing import List
from sqlalchemy import inspect, text


def get_ddl_statements(dialect: str) -> List[str]:
    is_mysql = dialect == 'mysql'
    bool_type = 'TINYINT(1)' if is_mysql else 'INTEGER'
    bigint_type = 'BIGINT' if is_mysql else 'INTEGER'
    return [
        "ALTER TABLE users ADD COLUMN totp_secret VARCHAR(255) NOT NULL DEFAULT ''",
        f"ALTER TABLE users ADD COLUMN totp_enabled {bool_type} NOT NULL DEFAULT 0",
        f"ALTER TABLE users ADD COLUMN totp_last_step {bigint_type} NOT NULL DEFAULT 0",
        "ALTER TABLE users ADD COLUMN recovery_codes_json TEXT NULL",
    ]


def upgrade(conn, dialect: str) -> None:
    is_mysql = dialect == 'mysql'
    bool_type = 'TINYINT(1)' if is_mysql else 'INTEGER'
    bigint_type = 'BIGINT' if is_mysql else 'INTEGER'

    existing_cols = {col['name'] for col in inspect(conn).get_columns('users')}
    columns_to_add = [
        ('totp_secret', "VARCHAR(255) NOT NULL DEFAULT ''"),
        ('totp_enabled', f'{bool_type} NOT NULL DEFAULT 0'),
        ('totp_last_step', f'{bigint_type} NOT NULL DEFAULT 0'),
        ('recovery_codes_json', 'TEXT NULL'),
    ]
    for col_name, col_def in columns_to_add:
        if col_name not in existing_cols:
            conn.execute(text(f'ALTER TABLE users ADD COLUMN {col_name} {col_def}'))
