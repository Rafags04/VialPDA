from contextlib import contextmanager
import os
from pathlib import Path
import threading
from typing import Dict, List

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.pool import StaticPool

from backend.config import resolve_database_url

_ENGINE_LOCK = threading.Lock()
_ENGINES: Dict[str, Engine] = {}


def normalize_db_url(db_target: str) -> str:
    return resolve_database_url(db_target=db_target)


def get_dialect_name(db_target: str) -> str:
    url = normalize_db_url(db_target)
    if url.startswith('mysql'):
        return 'mysql'
    return 'sqlite'


def _sqlite_file_path(url: str) -> str:
    if not url.startswith('sqlite:///'):
        return ''
    file_part = url[len('sqlite:///'):]
    if file_part == ':memory:' or file_part.startswith('file::memory:'):
        return ''
    return file_part


def _create_configured_engine(url: str) -> Engine:
    if url.startswith('sqlite'):
        is_memory = url in ('sqlite:///:memory:', 'sqlite://') or ':memory:' in url
        sqlite_path = _sqlite_file_path(url)
        if sqlite_path:
            parent = Path(sqlite_path).resolve().parent
            os.makedirs(parent, exist_ok=True)

        engine_kwargs = {
            'future': True,
            'connect_args': {'check_same_thread': False, 'timeout': 15.0}
            if is_memory
            else {'timeout': 15.0},
        }
        if is_memory:
            engine_kwargs['poolclass'] = StaticPool

        engine = create_engine(url, **engine_kwargs)

        @event.listens_for(engine, 'connect')
        def _on_sqlite_connect(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            try:
                cursor.execute('PRAGMA foreign_keys = ON;')
                if not is_memory:
                    cursor.execute('PRAGMA journal_mode = WAL;')
            finally:
                cursor.close()

        return engine

    engine = create_engine(
        url,
        future=True,
        pool_pre_ping=True,
        pool_recycle=1800,
        pool_size=5,
        max_overflow=10,
    )

    @event.listens_for(engine, 'connect')
    def _on_mysql_connect(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute('SET NAMES utf8mb4')
        finally:
            cursor.close()

    return engine


def get_engine(db_target: str) -> Engine:
    url = normalize_db_url(db_target)
    with _ENGINE_LOCK:
        engine = _ENGINES.get(url)
        if engine is None:
            engine = _create_configured_engine(url)
            _ENGINES[url] = engine
        return engine


def dispose_engine(db_target: str) -> None:
    url = normalize_db_url(db_target)
    with _ENGINE_LOCK:
        engine = _ENGINES.pop(url, None)
    if engine is not None:
        engine.dispose()


@contextmanager
def get_connection(db_target: str):
    engine = get_engine(db_target)
    with engine.begin() as conn:
        yield conn


def init_db(db_target: str) -> List[str]:
    from backend.migrations import run_migrations

    return run_migrations(db_target)
