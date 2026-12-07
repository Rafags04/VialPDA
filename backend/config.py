import os
from pathlib import Path
import secrets
from typing import List

ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / 'dist'
CATALOG_PATH = Path(__file__).resolve().parent / 'data' / 'faltas.json'
DEFAULT_DATA_DIR = os.environ.get('DATA_DIR', str(ROOT_DIR / 'data'))
DEFAULT_DB_PATH = os.environ.get('DB_PATH', str(Path(DEFAULT_DATA_DIR) / 'simulador.db'))
DEFAULT_DATABASE_URL = os.environ.get('DATABASE_URL', '').strip()
MAX_IMPORT_BYTES = 8 * 1024 * 1024


def _normalize_scheme(url: str) -> str:
    clean = str(url or '').strip()
    if clean.startswith('mysql://'):
        return 'mysql+pymysql://' + clean[len('mysql://'):]
    return clean


def resolve_database_url(db_target: str = '', database_url: str = '') -> str:
    """Resuelve la URL SQLAlchemy final a partir de DATABASE_URL o una ruta SQLite."""
    explicit = _normalize_scheme(database_url)
    if explicit:
        return explicit

    raw_target = str(db_target or '').strip()
    if raw_target in (':memory:', 'file::memory:', 'sqlite:///:memory:'):
        return 'sqlite:///:memory:'

    if '://' in raw_target:
        return _normalize_scheme(raw_target)

    effective_path = raw_target or DEFAULT_DB_PATH
    resolved_posix = Path(effective_path).resolve().as_posix()
    return f'sqlite:///{resolved_posix}'


def _secret_key_dir(db_target: str) -> Path:
    raw = str(db_target or '').strip()
    if raw.startswith('sqlite:///'):
        file_part = raw[len('sqlite:///'):]
        if file_part == ':memory:' or file_part.startswith('file::memory:'):
            raise ValueError('in-memory')
        return Path(file_part).resolve().parent
    if '://' in raw:
        return Path(DEFAULT_DATA_DIR).resolve()
    return Path(raw).resolve().parent


def load_or_create_secret_key(db_target: str) -> str:
    env_key = os.environ.get('SECRET_KEY', '').strip()
    if env_key:
        return env_key

    raw = str(db_target or '').strip()
    if not raw or raw in (':memory:', 'file::memory:', 'sqlite:///:memory:'):
        return secrets.token_hex(32)

    try:
        parent = _secret_key_dir(raw)
    except ValueError:
        return secrets.token_hex(32)

    os.makedirs(parent, exist_ok=True)
    key_file = parent / '.secret_key'

    if key_file.is_file():
        stored = key_file.read_text(encoding='utf-8').strip()
        if stored:
            return stored

    generated = secrets.token_hex(32)
    key_file.write_text(generated, encoding='utf-8')
    try:
        os.chmod(key_file, 0o600)
    except OSError:
        pass
    return generated


def parse_allowed_ips(raw_value: str) -> List[str]:
    if not raw_value:
        return []
    return [part.strip() for part in str(raw_value).split(',') if part.strip()]


def get_security_settings(db_target: str) -> dict:
    cookie_secure = os.environ.get('COOKIE_SECURE', '').strip().lower() in ('1', 'true', 'yes')
    try:
        trust_proxy = max(0, int(os.environ.get('TRUST_PROXY', '0') or '0'))
    except ValueError:
        trust_proxy = 0
    try:
        session_days = max(1, int(os.environ.get('SESSION_DAYS', '7') or '7'))
    except ValueError:
        session_days = 7

    return {
        'SECRET_KEY': load_or_create_secret_key(db_target),
        'COOKIE_SECURE': cookie_secure,
        'TRUST_PROXY': trust_proxy,
        'SESSION_DAYS': session_days,
        'ALLOWED_IPS': parse_allowed_ips(os.environ.get('ALLOWED_IPS', '')),
        'ADMIN_USERNAME': os.environ.get('ADMIN_USERNAME', '').strip(),
        'ADMIN_PASSWORD': os.environ.get('ADMIN_PASSWORD', ''),
    }
