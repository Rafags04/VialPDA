import hmac
import ipaddress
import secrets
import time
from typing import Dict, List, Optional, Tuple
from flask import request, session

from backend.models.user_model import get_user_by_id


class LoginRateLimiter:
    def __init__(
        self,
        window_seconds: int = 900,
        max_user_ip_attempts: int = 5,
        max_ip_attempts: int = 15,
    ):
        self.window_seconds = window_seconds
        self.max_user_ip_attempts = max_user_ip_attempts
        self.max_ip_attempts = max_ip_attempts
        self._user_ip_hits: Dict[Tuple[str, str], List[float]] = {}
        self._ip_hits: Dict[str, List[float]] = {}

    def _prune(self, timestamps: List[float], now: float) -> List[float]:
        cutoff = now - self.window_seconds
        return [t for t in timestamps if t > cutoff]

    def check_allowed(self, ip: str, username: str) -> Tuple[bool, int]:
        now = time.monotonic()
        clean_ip = str(ip or 'unknown')
        clean_user = str(username or '').strip().lower()

        ip_list = self._prune(self._ip_hits.get(clean_ip, []), now)
        self._ip_hits[clean_ip] = ip_list

        user_key = (clean_ip, clean_user)
        user_list = self._prune(self._user_ip_hits.get(user_key, []), now)
        self._user_ip_hits[user_key] = user_list

        if len(ip_list) >= self.max_ip_attempts:
            retry_after = max(1, int(self.window_seconds - (now - ip_list[0])))
            return False, retry_after

        if clean_user and len(user_list) >= self.max_user_ip_attempts:
            retry_after = max(1, int(self.window_seconds - (now - user_list[0])))
            return False, retry_after

        return True, 0

    def record_failure(self, ip: str, username: str) -> None:
        now = time.monotonic()
        clean_ip = str(ip or 'unknown')
        clean_user = str(username or '').strip().lower()

        ip_list = self._prune(self._ip_hits.get(clean_ip, []), now)
        ip_list.append(now)
        self._ip_hits[clean_ip] = ip_list

        if clean_user:
            user_key = (clean_ip, clean_user)
            user_list = self._prune(self._user_ip_hits.get(user_key, []), now)
            user_list.append(now)
            self._user_ip_hits[user_key] = user_list

    def record_success(self, ip: str, username: str) -> None:
        clean_ip = str(ip or 'unknown')
        clean_user = str(username or '').strip().lower()
        self._user_ip_hits.pop((clean_ip, clean_user), None)

    def reset(self) -> None:
        self._user_ip_hits.clear()
        self._ip_hits.clear()


def get_client_ip() -> str:
    return request.remote_addr or '127.0.0.1'


def is_ip_allowed(client_ip: str, allowed_rules: List[str]) -> bool:
    if not allowed_rules:
        return True
    try:
        ip_obj = ipaddress.ip_address(str(client_ip or '').strip())
    except ValueError:
        return False

    for rule in allowed_rules:
        try:
            network = ipaddress.ip_network(rule, strict=False)
            if ip_obj in network:
                return True
        except ValueError:
            continue
    return False


def get_or_create_csrf_token() -> str:
    token = session.get('csrf_token')
    if not token:
        token = secrets.token_urlsafe(32)
        session['csrf_token'] = token
    return token


def verify_csrf_token(provided_token: Optional[str]) -> bool:
    expected = session.get('csrf_token')
    if not expected or not provided_token:
        return False
    return hmac.compare_digest(str(expected), str(provided_token))


def get_authenticated_user(db_path: str) -> Optional[dict]:
    user_id = session.get('user_id')
    token_version = session.get('token_version')
    if not user_id or token_version is None:
        return None

    user = get_user_by_id(db_path, user_id, include_internal=True)
    if not user or not user.get('active'):
        session.clear()
        return None

    if int(user.get('tokenVersion', 0)) != int(token_version):
        session.clear()
        return None

    return {
        'id': user['id'],
        'username': user['username'],
        'displayName': user['displayName'],
        'role': user['role'],
        'active': user['active'],
        'createdAt': user['createdAt'],
        'updatedAt': user['updatedAt'],
    }


def establish_session(user: dict) -> str:
    session.clear()
    session.permanent = True
    session['user_id'] = user['id']
    session['token_version'] = int(user.get('tokenVersion', 1))
    csrf = secrets.token_urlsafe(32)
    session['csrf_token'] = csrf
    return csrf
