# VialPDA · Evaluación Práctica Permiso B

Aplicación web mobile-first para profesores de autoescuela, diseñada como una **Hoja de Calificación Digital (estilo PDA de examen)** con arquitectura **Backend + Frontend separada bajo el patrón Modelo-Vista-Controlador (MVC)** y base de datos relacional (**MySQL 8.4 LTS** con Docker o **SQLite** automático en local).

> **Aviso de independencia:** VialPDA es una herramienta educativa y de gestión interna independiente para autoescuelas. No es una aplicación oficial ni está afiliada, patrocinada o avalada por la Dirección General de Tráfico (DGT).

## Arquitectura MVC

### Backend (`backend/` — Python, Flask + SQLAlchemy Core)
- `backend/config.py`: rutas de proyecto, `dist/`, catálogo, `DATABASE_URL` y fallback automático a `DB_PATH`.
- `backend/database.py`: pool de conexiones SQLAlchemy (MySQL 8 / SQLite) e inicialización automática de migraciones.
- `backend/migrations/`: inicialización idempotente del esquema (`001_initial_schema`, `002_normalize_exam_faults`, `003_add_user_totp`, `004_add_student_rgpd`), sin tabla extra de control.
- `backend/models/`:
  - `rules.py`: cómputo oficial DGT (`APTO` / `NO APTO`: 1E, 2D, 1D+5L, 10L).
  - `catalog_model.py`: fuente única de verdad (`backend/data/faltas.json`) con códigos jerárquicos (`01.01`–`15.08`).
  - `user_model.py`: cuentas de profesores y administradores (`users`) con hash seguro y revocación por `token_version`.
  - `student_model.py`: CRUD de alumnos (`students`) y resúmenes de exámenes.
  - `exam_model.py`: CRUD de exámenes (`exams`) y faltas normalizadas (`exam_faults`), ordenación cronológica y cronómetros.
- `backend/controllers/`: lógica de casos de uso (`auth_controller.py`, `user_controller.py`, `student_controller.py`, `exam_controller.py`, `catalog_controller.py`, `backup_controller.py`).
- `backend/routes/`: endpoints REST (`api_routes.py` en `/api/*`) y servido SPA/PWA con control de caché (`web_routes.py`, `/health`).

### Frontend (`frontend/` — Vite + JavaScript modular)
- `frontend/src/models/`: estado reactivo (`appModel.js`), reglas DGT (`rules.js`), validaciones (`validation.js`) y errores amigables (`userErrors.js`).
- `frontend/src/views/`: vistas puras desacopladas (`authView.js`, `usersView.js`, `studentsView.js`, `studentDetailView.js`, `examSheetView.js`, `actaView.js`, `legalView.js`, `headerView.js`, `appView.js`).
- `frontend/src/controllers/`: controladores de eventos (`appController.js`) y cronómetros (`timerController.js`).
- `frontend/src/services/`: cliente REST (`apiClient.js`), generación de informes PDF (`pdfService.js`), CSV/JSON (`exportService.js`) y utilidades del dispositivo (`deviceService.js`).

## Base de Datos y Esquema Relacional

La base de datos utiliza tablas relacionales limpias para poder consultarlas directamente desde **MySQL Workbench**, **DBeaver**, **HeidiSQL** o **Adminer**:

- `users`: profesores y administradores (`id`, `username`, `display_name`, `password_hash`, `role`, `active`, `token_version`, fechas).
- `students`: ficha de cada alumno (`id`, `name`, `phone`, `email`, `notes`, `rgpd_informed_at`, fechas).
- `exams`: cabecera de cada examen práctico (`id`, `student_id`, `evaluator_user_id` -> `users.id`, `date`, `zone`, `teacher`, `vehicle`, `status`, `result`, `leves_count`, `deficientes_count`, `eliminatorias_count`, `total_faults`, `exam_duration_ms`, `timers_json`).
- `exam_faults`: detalle normalizado de cada falta registrada (`id`, `exam_id` -> `exams.id`, `position`, `fault_uid`, `catalog_fault_id`, `fault_code`, `block_name`, `severity`, `nivel`, `fault_text`, `fault_obs`, `note`, `created_at`).
- `settings`: ajustes clave-valor de la aplicación (incluyendo la configuración legal y de conservación **RGPD**, `legal_config`).

### Cómo añadir nuevas columnas o tablas en el futuro
El sistema de migraciones en `backend/migrations/` usa sentencias idempotentes (`CREATE TABLE IF NOT EXISTS` e inspección de columnas mediante SQLAlchemy `inspect`):
1. Crea un nuevo módulo (por ejemplo `backend/migrations/m005_add_routes.py`) con su función `upgrade(conn, dialect)`.
2. Regístralo al final de `MIGRATIONS` en `backend/migrations/__init__.py`.
3. Al arrancar Flask o Docker, `run_migrations` ejecutará cada módulo de forma segura e idempotente sin necesitar tabla adicional `schema_migrations`.

## Flujo de uso

1. **Lista de alumnos**: al entrar, el profesor ve su directorio de alumnos, puede dar de alta uno nuevo o buscar existentes.
2. **Ficha del alumno**: al elegir un alumno se muestran todos sus exámenes realizados (ordenados por fecha) listos para **Descargar PDF**, **Compartir PDF**, **Ver acta / Imprimir** o **CSV**.
3. **Evaluación (`+ Nuevo examen`)**: hoja única con barra fija superior (`L | D | E`, `APTO / NO APTO`, cronómetro), relojes de maniobra/cuenta atrás (25 min) y los 15 bloques con botonera rápida `[ − ] [ + ]`.
4. **Guardar examen**: consolida los tiempos y vuelve al historial del alumno.

## Ejecución y despliegue

### Producción / Red local con Docker + MySQL 8.4 LTS + Adminer (recomendado)
1. **Obligatorio:** copia `.env.example` a `.env` y define tus propias contraseñas seguras (`MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `SECRET_KEY`) y reglas de seguridad antes de arrancar.
2. Levanta los servicios:
   ```bash
   docker compose up -d --build
   ```
3. Accesos:
   - **Aplicación web (profesores):** `http://localhost:8080` (o `http://<IP-de-la-maquina>:8080` desde el teléfono).
   - **Visor web de BD (Adminer, solo bajo demanda):** `docker compose --profile adminer up -d db-admin` en `http://127.0.0.1:8081` (desactivado por defecto en producción).
   - **Cliente SQL externo (MySQL Workbench / DBeaver / HeidiSQL, solo local):** host `127.0.0.1`, puerto `3307` (`MYSQL_PORT`), base de datos `simulador_pda`.
   - Los datos de MySQL persisten en `./mysql_data`.

*(Por seguridad, tanto el puerto `3307` de MySQL en Docker como Adminer en `8081` están enlazados exclusivamente a `127.0.0.1` en la máquina anfitriona para no quedar expuestos en la red).*

### Ejecución local con Python (`MySQL` vía `.env` o `SQLite` automático)
```powershell
npm.cmd install
npm.cmd run build
pip install -r requirements.txt
python app.py
```
`python app.py` (y `start.bat`) lee automáticamente el archivo `.env` al arrancar. Si defines `DATABASE_URL` en `.env` (por ejemplo hacia tu `Local instance MySQL83` en `127.0.0.1:3306`), guardará ahí en tiempo real; si no defines `DATABASE_URL`, usa automáticamente SQLite en `data/simulador.db`.

### Desarrollo (Frontend Vite + Backend Flask)
1. Terminal 1 (API y BD): `python app.py`
2. Terminal 2 (Vite en `127.0.0.1` con proxy `/api` -> `:8080`): `npm.cmd run dev` *(usa `npm.cmd run dev:lan` solo si necesitas probar Vite en red local confiable).*

## Seguridad, Ocultación y Protección de Datos (RGPD / LSSI-CE)

La aplicación está protegida para que **nadie no autorizado** pueda acceder ni consultar datos de alumnos o exámenes, y cumple los principios de privacidad desde el diseño:

1. **Primer arranque (sin registro público) y 2FA obligatorio:**
   - Al entrar por primera vez sin usuarios creados, aparece la pantalla **Configuración inicial · Crear administrador** (también puedes predefinirlo con `ADMIN_USERNAME` y `ADMIN_PASSWORD` en `.env`).
   - Una vez creado el primer administrador, `/api/auth/setup` queda bloqueado permanentemente (`403`): nadie externo puede registrarse por su cuenta.
   - Todas las cuentas requieren verificación en dos pasos (**2FA TOTP RFC 6238** compatible con Google Authenticator / Authy) con secretos cifrados (Fernet) y 6 códigos de recuperación de un solo uso.
2. **Mínimo privilegio (RBAC) y RGPD (UE 2016/679 · LOPDGDD):**
   - Solo administración accede a gestión de cuentas (`Accesos`), configuración legal/RGPD, purga por vencimiento del plazo de conservación (`Art. 5.1.e`), y copias globales (`Copias` / `/api/backup/*`).
   - El alta de alumnos incluye confirmación de información RGPD (`students.rgpd_informed_at`) y cada ficha permite **Portabilidad (`JSON`, Art. 20)** y **Supresión definitiva en cascada (`Art. 17`)**.
   - **Aviso Legal (LSSI-CE), Política de Privacidad y Política de Cookies técnicas** disponibles desde todas las pantallas, junto con banner informativo de cookie técnica (`pda_session` / `__Host-pda_session`) sin cookies analíticas, publicitarias ni de terceros.
3. **Ocultación y protección frente a ataques:**
   - Anti-indexación total: `robots.txt` (`Disallow: /`), `<meta name="robots" content="noindex, nofollow, noarchive, nosnippet">` y cabecera HTTP `X-Robots-Tag: noindex, nofollow, noarchive`.
   - Minimización de huella: cookie `pda_session` (`__Host-pda_session` con HTTPS), `SameSite=Strict`, `HttpOnly`, `/health` sin exponer motor de base de datos, banner `Server: Web` mínimo y sourcemaps desactivados (`sourcemap: false`).
   - Protección **CSRF** (`X-CSRF-Token`), validación estricta de `Origin` / `Sec-Fetch-Site` en todas las mutaciones y **limitador de intentos de login** acotado en memoria (`429` tras 5 fallos).
   - Cabeceras `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none` y `Cache-Control: no-store, private` + `Vary: Cookie` en `/api/*`.
   - Bloqueo `403` de dotfiles (`/.env`, `/.git`), archivos de código/configuración/mapas (`.py`, `.sql`, `.db`, `.map`, `.env`, `.log`, etc.), NTFS ADS / dispositivos Windows (`NUL:`, `CON`), e inyección de fórmulas en CSV.
   - Versiones mínimas parcheadas frente a CVEs recientes (`Flask >= 3.1.3`, `Werkzeug >= 3.1.9`, `Gunicorn >= 27.0.1`, `PyMySQL >= 1.2.0`, `cryptography >= 50.0.1`, `Vite >= 7.3.8`, `jsPDF >= 4.2.1`, `DOMPurify >= 3.5.1`) e imágenes LTS activas (`MySQL 8.4`, `Node 22`, `Python 3.12`) con contenedores endurecidos (`no-new-privileges`, `cap_drop: ALL`).
   - **Filtro de red opcional (`ALLOWED_IPS`):** en `.env` (mira [.env.example](.env.example)) puedes limitar qué IPs o subredes entran, por ejemplo `ALLOWED_IPS=127.0.0.1,192.168.1.0/24,100.64.0.0/10` (Wi-Fi local + Tailscale).
   - **Proxy HTTPS (Nginx / Caddy / Cloudflare):** configura `COOKIE_SECURE=true` y `TRUST_PROXY=1`.

## Tests y verificación
```powershell
npm.cmd run check
```
Ejecuta los tests unitarios de reglas/validación (`test/run-tests.mjs`), los tests de integración, migraciones y seguridad del backend MVC (`test/test_backend.py`) y compila `dist/`.
