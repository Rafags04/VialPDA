# Política de Seguridad · VialPDA

## Reporte de vulnerabilidades
Si detectas un problema de seguridad en **VialPDA**, no abras un *issue* público con detalles reproducibles ni credenciales. Comunícalo de forma privada al mantenedor del repositorio para poder analizarlo y corregirlo antes de divulgarlo.

## Alcance
- Autenticación, verificación en dos pasos (**2FA TOTP**) y gestión de sesiones/CSRF (`backend/security.py`, `backend/totp.py`, `backend/controllers/auth_controller.py`).
- Control de acceso por roles (RBAC), retención y privacidad de datos de alumnos (**RGPD**, `backend/models/settings_model.py`, `backend/routes/api_routes.py`).
- Validaciones, cabeceras de seguridad y servicio estático/API (`backend/validators.py`, `backend/__init__.py`, `backend/routes/web_routes.py`).

## Recomendaciones de despliegue
1. **No publiques nunca `.env`** ni bases de datos locales (`data/`, `*.db`, `*.key`). Configura claves únicas y robustas para `SECRET_KEY`, `MYSQL_PASSWORD` y `MYSQL_ROOT_PASSWORD`.
2. Detrás de un proxy inverso HTTPS (Nginx, Caddy o Cloudflare), activa `COOKIE_SECURE=true` (habilita `__Host-pda_session` y HSTS) y `TRUST_PROXY=1`.
3. Restringe el acceso por red con `ALLOWED_IPS` cuando la aplicación se utilice únicamente desde la red de la autoescuela o VPN (por ejemplo, WireGuard o Tailscale).
4. Mantén activado el bloqueo de indexación (`robots.txt` y `X-Robots-Tag: noindex, nofollow, noarchive`) y no expongas Adminer (`--profile adminer`) ni el puerto de MySQL fuera de `127.0.0.1`.
