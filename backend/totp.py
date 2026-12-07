import base64
import hashlib
import hmac
import io
import json
import re
import secrets
import struct
import time
from typing import List, Optional, Tuple
from urllib.parse import quote

from cryptography.fernet import Fernet, InvalidToken
import segno
from werkzeug.security import check_password_hash, generate_password_hash

TOTP_PERIOD_SECONDS = 30
TOTP_DIGITS = 6
TOTP_ISSUER = 'Registro PDA Permiso B'
_RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'


def _fernet(app_secret_key: str) -> Fernet:
    digest = hashlib.sha256(str(app_secret_key or '').encode('utf-8')).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_totp_secret(secret: str, app_secret_key: str) -> str:
    clean = str(secret or '').strip().upper()
    if not clean:
        return ''
    token = _fernet(app_secret_key).encrypt(clean.encode('utf-8')).decode('ascii')
    return f'enc:{token}'


def decrypt_totp_secret(stored: str, app_secret_key: str) -> str:
    raw = str(stored or '').strip()
    if not raw:
        return ''
    if raw.startswith('enc:'):
        token = raw[4:].encode('ascii')
        try:
            return _fernet(app_secret_key).decrypt(token).decode('utf-8')
        except (InvalidToken, ValueError):
            return ''
    return raw


def generate_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode('ascii').rstrip('=')


def _decode_base32(secret: str) -> bytes:
    clean = re.sub(r'[^A-Za-z2-7]', '', str(secret or '').upper())
    padding = '=' * ((8 - len(clean) % 8) % 8)
    return base64.b32decode(clean + padding, casefold=True)


def compute_totp(secret: str, step: int) -> str:
    key = _decode_base32(secret)
    msg = struct.pack('>Q', int(step))
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = (
        ((digest[offset] & 0x7F) << 24)
        | ((digest[offset + 1] & 0xFF) << 16)
        | ((digest[offset + 2] & 0xFF) << 8)
        | (digest[offset + 3] & 0xFF)
    ) % (10 ** TOTP_DIGITS)
    return f'{code_int:0{TOTP_DIGITS}d}'


def verify_totp_code(
    secret: str,
    code: str,
    last_step: int = 0,
    now: Optional[float] = None,
    window: int = 1,
) -> Optional[int]:
    clean_code = re.sub(r'\s+', '', str(code or ''))
    if not re.fullmatch(r'\d{6}', clean_code):
        return None
    if not secret:
        return None

    timestamp = time.time() if now is None else float(now)
    current_step = int(timestamp // TOTP_PERIOD_SECONDS)
    min_step = int(last_step or 0)

    for offset in range(-window, window + 1):
        step = current_step + offset
        if step <= 0 or step <= min_step:
            continue
        expected = compute_totp(secret, step)
        if hmac.compare_digest(expected, clean_code):
            return step
    return None


def build_otpauth_uri(username: str, secret: str, issuer: str = TOTP_ISSUER) -> str:
    clean_issuer = quote(issuer)
    clean_label = quote(f'{issuer}:{username}')
    clean_secret = quote(secret)
    return (
        f'otpauth://totp/{clean_label}'
        f'?secret={clean_secret}&issuer={clean_issuer}&algorithm=SHA1&digits={TOTP_DIGITS}&period={TOTP_PERIOD_SECONDS}'
    )


def generate_qr_svg_data_uri(uri: str) -> str:
    qr = segno.make(uri, error='M')
    buf = io.BytesIO()
    qr.save(buf, kind='svg', xmldecl=False, scale=5, border=2, dark='#162a45')
    b64 = base64.b64encode(buf.getvalue()).decode('ascii')
    return f'data:image/svg+xml;base64,{b64}'


def generate_recovery_codes(count: int = 6) -> Tuple[List[str], List[str]]:
    plain_codes: List[str] = []
    hashed_codes: List[str] = []
    for _ in range(count):
        raw = ''.join(secrets.choice(_RECOVERY_ALPHABET) for _ in range(8))
        formatted = f'{raw[:4]}-{raw[4:]}'
        plain_codes.append(formatted)
        hashed_codes.append(generate_password_hash(raw))
    return plain_codes, hashed_codes


def parse_recovery_hashes(raw_json: Optional[str]) -> List[str]:
    if not raw_json:
        return []
    try:
        data = json.loads(raw_json)
    except (TypeError, ValueError):
        return []
    return [str(item) for item in data if isinstance(item, str) and item]


def consume_recovery_code(raw_code: str, hashed_codes: List[str]) -> Optional[List[str]]:
    normalized = re.sub(r'[^A-Za-z0-9]', '', str(raw_code or '')).upper()
    if len(normalized) != 8:
        return None
    for idx, h in enumerate(hashed_codes):
        if check_password_hash(h, normalized):
            return [item for i, item in enumerate(hashed_codes) if i != idx]
    return None
