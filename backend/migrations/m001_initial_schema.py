from typing import List
from sqlalchemy import inspect, text


def get_ddl_statements(dialect: str) -> List[str]:
    is_mysql = dialect == 'mysql'
    table_opts = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' if is_mysql else ''
    bool_type = 'TINYINT(1)' if is_mysql else 'INTEGER'
    int_type = 'INT' if is_mysql else 'INTEGER'

    return [
        f'''
        CREATE TABLE IF NOT EXISTS users (
            id VARCHAR(64) PRIMARY KEY,
            username VARCHAR(64) NOT NULL UNIQUE,
            display_name VARCHAR(120) NOT NULL,
            password_hash VARCHAR(255) NOT NULL,
            role VARCHAR(20) NOT NULL DEFAULT 'teacher',
            active {bool_type} NOT NULL DEFAULT 1,
            token_version {int_type} NOT NULL DEFAULT 1,
            created_at VARCHAR(40) NOT NULL,
            updated_at VARCHAR(40) NOT NULL
        ){table_opts}
        '''.strip(),
        f'''
        CREATE TABLE IF NOT EXISTS students (
            id VARCHAR(64) PRIMARY KEY,
            name VARCHAR(160) NOT NULL,
            phone VARCHAR(60) NOT NULL DEFAULT '',
            email VARCHAR(160) NOT NULL DEFAULT '',
            notes TEXT NOT NULL,
            created_at VARCHAR(40) NOT NULL,
            updated_at VARCHAR(40) NOT NULL
        ){table_opts}
        '''.strip(),
        f'''
        CREATE TABLE IF NOT EXISTS exams (
            id VARCHAR(64) PRIMARY KEY,
            student_id VARCHAR(64) NOT NULL,
            student_name VARCHAR(160) NOT NULL DEFAULT '',
            date VARCHAR(20) NOT NULL,
            zone VARCHAR(160) NOT NULL DEFAULT '',
            teacher VARCHAR(120) NOT NULL DEFAULT '',
            vehicle VARCHAR(120) NOT NULL DEFAULT '',
            general_notes TEXT NOT NULL,
            timers_json TEXT NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'draft',
            created_at VARCHAR(40) NOT NULL,
            updated_at VARCHAR(40) NOT NULL,
            CONSTRAINT fk_exams_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
        ){table_opts}
        '''.strip(),
        f'''
        CREATE TABLE IF NOT EXISTS settings (
            setting_key VARCHAR(120) PRIMARY KEY,
            value_json TEXT NOT NULL
        ){table_opts}
        '''.strip(),
    ]


def upgrade(conn, dialect: str) -> None:
    for stmt in get_ddl_statements(dialect):
        conn.execute(text(stmt))

    existing_indexes = {idx['name'] for idx in inspect(conn).get_indexes('exams') if idx.get('name')}
    if 'idx_exams_student_date' not in existing_indexes:
        conn.execute(text('CREATE INDEX idx_exams_student_date ON exams (student_id, date, created_at)'))
