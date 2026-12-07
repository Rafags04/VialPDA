import os
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / 'dist'
CATALOG_PATH = Path(__file__).resolve().parent / 'data' / 'faltas.json'
DEFAULT_DB_PATH = os.environ.get('DB_PATH', str(ROOT_DIR / 'data' / 'simulador.db'))
MAX_IMPORT_BYTES = 8 * 1024 * 1024
