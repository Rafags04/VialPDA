from contextlib import contextmanager
import os
from pathlib import Path
import sqlite3


def _ensure_parent_dir(db_path: str) -> None:
    if not db_path or db_path == ':memory:' or db_path.startswith('file::memory:'):
        return
    parent = Path(db_path).resolve().parent
    os.makedirs(parent, exist_ok=True)


@contextmanager
def get_connection(db_path: str):
    _ensure_parent_dir(db_path)
    conn = sqlite3.connect(db_path, timeout=15.0)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute('PRAGMA foreign_keys = ON;')
        if db_path != ':memory:' and not db_path.startswith('file::memory:'):
            conn.execute('PRAGMA journal_mode = WAL;')
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: str) -> None:
    with get_connection(db_path) as conn:
        conn.executescript(
            '''
            CREATE TABLE IF NOT EXISTS students (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS exams (
                id TEXT PRIMARY KEY,
                student_id TEXT NOT NULL,
                student_name TEXT NOT NULL DEFAULT '',
                date TEXT NOT NULL,
                zone TEXT NOT NULL DEFAULT '',
                teacher TEXT NOT NULL DEFAULT '',
                vehicle TEXT NOT NULL DEFAULT '',
                general_notes TEXT NOT NULL DEFAULT '',
                faults_json TEXT NOT NULL DEFAULT '[]',
                timers_json TEXT NOT NULL DEFAULT '{}',
                status TEXT NOT NULL DEFAULT 'draft',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_exams_student_date
                ON exams (student_id, date DESC, created_at DESC);

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'teacher',
                active INTEGER NOT NULL DEFAULT 1,
                token_version INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            '''
        )
