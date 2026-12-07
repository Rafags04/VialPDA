from datetime import datetime
import re
import unicodedata

USERNAME_RE = re.compile(r'^[a-z][a-z0-9._-]{2,31}$')
PHONE_RE = re.compile(r'^\d{9,15}$')
EMAIL_RE = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$")
VEHICLE_RE = re.compile(r'^[A-Z0-9 -]{2,20}$')
ISO_DATE_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
CONTROL_CHARS_RE = re.compile(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]')

_ALLOWED_NAME_PUNCT = set(" -'’.,")


def sanitize_free_text(raw, max_len: int = 4000) -> str:
    cleaned = CONTROL_CHARS_RE.sub('', str(raw or ''))
    return cleaned.strip()[:max_len]


def validate_username(raw: str) -> str:
    username = str(raw or '').strip().lower()
    if not USERNAME_RE.match(username):
        raise ValueError(
            'El usuario debe empezar por letra y tener entre 3 y 32 caracteres (minúsculas, números, ".", "_" o "-").'
        )
    return username


def validate_password(password: str, username: str = '') -> str:
    pwd = str(password or '')
    if len(pwd) < 8 or len(pwd) > 128:
        raise ValueError('La contraseña debe tener entre 8 y 128 caracteres.')
    if any(ch.isspace() for ch in pwd):
        raise ValueError('La contraseña no puede contener espacios.')
    if not re.search(r'[A-Z]', pwd):
        raise ValueError('La contraseña debe incluir al menos una letra mayúscula.')
    if not re.search(r'[a-z]', pwd):
        raise ValueError('La contraseña debe incluir al menos una letra minúscula.')
    if not re.search(r'\d', pwd):
        raise ValueError('La contraseña debe incluir al menos un número.')
    if not re.search(r'[^A-Za-z0-9\s]', pwd):
        raise ValueError('La contraseña debe incluir al menos un símbolo (ej. ! @ # $ % _ -).')
    clean_user = str(username or '').strip().lower()
    if len(clean_user) >= 3 and clean_user in pwd.lower():
        raise ValueError('La contraseña no puede contener tu nombre de usuario.')
    return pwd


def validate_person_name(
    raw: str,
    field_label: str = 'El nombre',
    required: bool = True,
    max_len: int = 120,
) -> str:
    collapsed = re.sub(r'\s+', ' ', str(raw or '')).strip()
    if not collapsed:
        if required:
            raise ValueError(f'{field_label} es obligatorio.')
        return ''
    if len(collapsed) < 2 or len(collapsed) > max_len:
        raise ValueError(f'{field_label} debe tener entre 2 y {max_len} caracteres.')
    if re.search(r'\d', collapsed):
        raise ValueError(f'{field_label} no puede contener números.')

    has_letter = False
    for ch in collapsed:
        cat = unicodedata.category(ch)
        if cat.startswith('L'):
            has_letter = True
        elif ch not in _ALLOWED_NAME_PUNCT:
            raise ValueError(f'{field_label} contiene caracteres no permitidos.')

    if not has_letter:
        raise ValueError(f'{field_label} debe contener letras válidas.')
    return collapsed


def validate_phone(raw: str) -> str:
    clean = re.sub(r'\s+', '', str(raw or '').strip())
    if not clean:
        return ''
    if not re.fullmatch(r'\d+', clean):
        raise ValueError('El teléfono solo puede contener números (sin letras ni símbolos).')
    if not PHONE_RE.match(clean):
        raise ValueError('El teléfono debe tener entre 9 y 15 dígitos.')
    return clean


def validate_email(raw: str) -> str:
    clean = str(raw or '').strip().lower()
    if not clean:
        return ''
    if len(clean) > 120 or not EMAIL_RE.match(clean):
        raise ValueError('El correo electrónico no tiene un formato válido (ej. alumno@autoescuela.es).')
    return clean


def validate_vehicle(raw: str) -> str:
    collapsed = re.sub(r'\s+', ' ', str(raw or '')).strip().upper()
    if not collapsed:
        return ''
    if not VEHICLE_RE.match(collapsed):
        raise ValueError('La matrícula/vehículo solo admite letras, números, espacios o guiones (2–20 caracteres).')
    return collapsed


def validate_iso_date(raw: str) -> str:
    clean = str(raw or '').strip()
    if not ISO_DATE_RE.match(clean):
        raise ValueError('La fecha debe tener el formato válido YYYY-MM-DD.')
    try:
        datetime.strptime(clean, '%Y-%m-%d')
    except ValueError as exc:
        raise ValueError('La fecha indicada no es válida.') from exc
    return clean
