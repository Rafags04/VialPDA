import os
from pathlib import Path
import secrets
from typing import List

ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / 'dist'
CATALOG_PATH = Path(__file__).resolve().parent / 'data' / 'faltas.json'
DEFAULT_DB_PATH = os.environ.get('DB_PATH', str(ROOT_DIR / 'data' / 'simulador.db'))
MAX_IMPORT_BYTES = 8 * 1024 * 1024


def load_or_create_secret_key(db_path: str) -> str:
    env_key = os.environ.get('SECRET_KEY', '').strip()
    if env_key:
        return env_key

    if not db_path or db_path == ':memory:' or db_path.startswith('file::memory:'):
        return secrets.token_hex(32)

    parent = Path(db_path).resolve().parent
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


def get_security_settings(db_path: str) -> dict:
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
        'SECRET_KEY': load_or_create_secret_key(db_path),
        'COOKIE_SECURE': cookie_secure,
        'TRUST_PROXY': trust_proxy,
        'SESSION_DAYS': session_days,
        'ALLOWED_IPS': parse_allowed_ips(os.environ.get('ALLOWED_IPS', '')),
        'ADMIN_USERNAME': os.environ.get('ADMIN_USERNAME', '').strip(),
        'ADMIN_PASSWORD': os.environ.get('ADMIN_PASSWORD', ''),
    }
