import os
from pathlib import Path
import secrets
from typing import List
from sqlalchemy.engine import make_url

ROOT_DIR = Path(__file__).resolve().parent.parent


def load_dotenv_file(env_path: Path = ROOT_DIR / '.env') -> None:
    """Carga variables de un archivo .env sin sobrescribir variables ya definidas."""
    if not env_path or not env_path.is_file():
        return
    try:
        content = env_path.read_text(encoding='utf-8')
    except OSError:
        return

    for raw_line in content.splitlines():
        line = raw_line.strip()
        if not line or line.startswith('#'):
            continue
        if line.startswith('export '):
            line = line[len('export '):].strip()
        if '=' not in line:
            continue
        key, raw_val = line.split('=', 1)
        key = key.strip()
        val = raw_val.strip()
        if not key:
            continue
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
            val = val[1:-1]
        os.environ.setdefault(key, val)


load_dotenv_file()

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


def describe_database_target(db_url: str) -> str:
    """Devuelve una descripción legible del destino de BD sin exponer credenciales."""
    raw = str(db_url or '').strip()
    if not raw:
        return 'sqlite (no configurado)'
    try:
        parsed = make_url(raw)
    except Exception:
        return 'base de datos configurada'

    driver = str(parsed.drivername or '')
    if driver.startswith('mysql'):
        host = parsed.host or 'localhost'
        port = parsed.port or 3306
        database = parsed.database or ''
        return f'mysql ({host}:{port}/{database})'
    if driver.startswith('sqlite'):
        return f"sqlite ({parsed.database or ':memory:'})"
    return parsed.render_as_string(hide_password=True)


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
