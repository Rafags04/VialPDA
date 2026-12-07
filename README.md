# Registro PDA · Examen Práctico Permiso B

Aplicación web mobile-first para profesores de autoescuela, diseñada como una **Hoja de Calificación Digital (estilo PDA examinador)** con arquitectura **Backend + Frontend separada bajo el patrón Modelo-Vista-Controlador (MVC)** y base de datos relacional (**MySQL 8.4 LTS** con Docker o **SQLite** automático en local).

## Arquitectura MVC

### Backend (`backend/` — Python, Flask + SQLAlchemy Core)
- `backend/config.py`: rutas de proyecto, `dist/`, catálogo, `DATABASE_URL` y fallback automático a `DB_PATH`.
- `backend/database.py`: pool de conexiones SQLAlchemy (MySQL 8 / SQLite) e inicialización automática de migraciones.
- `backend/migrations/`: sistema versionado de esquema (`001_initial_schema`, `002_normalize_exam_faults`).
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
- `frontend/src/views/`: vistas puras desacopladas (`authView.js`, `usersView.js`, `studentsView.js`, `studentDetailView.js`, `examSheetView.js`, `actaView.js`, `headerView.js`, `appView.js`).
- `frontend/src/controllers/`: controladores de eventos (`appController.js`) y cronómetros (`timerController.js`).
- `frontend/src/services/`: cliente REST (`apiClient.js`), generación de informes PDF (`pdfService.js`), CSV/JSON (`exportService.js`) y utilidades del dispositivo (`deviceService.js`).

## Base de Datos y Esquema Relacional

La base de datos utiliza tablas relacionales limpias para poder consultarlas directamente desde **MySQL Workbench**, **DBeaver**, **HeidiSQL** o **Adminer**:

- `users`: profesores y administradores (`id`, `username`, `display_name`, `password_hash`, `role`, `active`, `token_version`, fechas).
- `students`: ficha de cada alumno (`id`, `name`, `phone`, `email`, `notes`, fechas).
- `exams`: cabecera de cada examen práctico (`id`, `student_id`, `evaluator_user_id` -> `users.id`, `date`, `zone`, `teacher`, `vehicle`, `status`, `result`, `leves_count`, `deficientes_count`, `eliminatorias_count`, `total_faults`, `exam_duration_ms`, `timers_json`).
- `exam_faults`: detalle normalizado de cada falta registrada (`id`, `exam_id` -> `exams.id`, `position`, `fault_uid`, `catalog_fault_id`, `fault_code`, `block_name`, `severity`, `nivel`, `fault_text`, `fault_obs`, `note`, `created_at`).
- `settings`: ajustes clave-valor (`setting_key`, `value_json`).
- `schema_migrations`: control de migraciones aplicadas (`version`, `description`, `applied_at`).

### Cómo añadir nuevas tablas en el futuro (ej. `routes`)
El sistema de migraciones en `backend/migrations/` está preparado para evolucionar el esquema sin perder datos:
1. Crea un nuevo módulo (por ejemplo `backend/migrations/m003_add_routes.py`) con su función `upgrade(conn, dialect)`.
2. Regístralo al final de `MIGRATIONS` en `backend/migrations/__init__.py`.
3. Al arrancar Flask o Docker, `run_migrations` detectará que `003_add_routes` aún no figura en `schema_migrations` y la aplicará automáticamente una sola vez.

## Flujo de uso

1. **Lista de alumnos**: al entrar, el profesor ve su directorio de alumnos, puede dar de alta uno nuevo o buscar existentes.
2. **Ficha del alumno**: al elegir un alumno se muestran todos sus exámenes realizados (ordenados por fecha) listos para **Descargar PDF**, **Compartir PDF**, **Ver acta / Imprimir** o **CSV**.
3. **Evaluación (`+ Nuevo examen`)**: hoja única con barra fija superior (`L | D | E`, `APTO / NO APTO`, cronómetro), relojes de maniobra/cuenta atrás (25 min) y los 15 bloques con botonera rápida `[ − ] [ + ]`.
4. **Guardar examen**: consolida los tiempos y vuelve al historial del alumno.

## Ejecución y despliegue

### Producción / Red local con Docker + MySQL 8.4 LTS + Adminer (recomendado)
1. Opcionalmente copia `.env.example` a `.env` para personalizar contraseñas de MySQL y reglas de seguridad.
2. Levanta los servicios:
   ```bash
   docker compose up -d --build
   ```
3. Accesos:
   - **Aplicación web (profesores):** `http://localhost:8080` (o `http://<IP-de-la-maquina>:8080` desde el teléfono).
   - **Visor web de BD (Adminer, solo local):** `http://127.0.0.1:8081` (Servidor: `db`, Usuario/Clave/BD los definidos en `.env`).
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

## Seguridad y Control de Acceso

La aplicación está protegida para que **nadie no autorizado** pueda acceder ni consultar datos de alumnos o exámenes:

1. **Primer arranque (sin registro público):**
   - Al entrar por primera vez sin usuarios creados, aparece la pantalla **Configuración inicial · Crear administrador** (también puedes predefinirlo con `ADMIN_USERNAME` y `ADMIN_PASSWORD` en `.env`).
   - Una vez creado el primer administrador, `/api/auth/setup` queda bloqueado permanentemente (`403`): nadie externo puede registrarse por su cuenta.
2. **Gestión de profesores (`Accesos`):**
   - El administrador puede crear cuentas para cada profesor, cambiar sus contraseñas, **revocar el acceso al instante** (cierra sus sesiones abiertas inmediatamente) o eliminar cuentas.
   - Los profesores pueden usar toda la evaluación de alumnos/exámenes y cambiar su propia contraseña, pero no gestionar cuentas ni permisos.
3. **Protección contra ataques y red:**
   - Sesiones en cookie `HttpOnly` + `SameSite=Lax` firmada con `SECRET_KEY` persistente (`data/.secret_key` o variable de entorno), protección **CSRF** (`X-CSRF-Token`), validación estricta de `Origin` / `Sec-Fetch-Site` en todas las mutaciones (incluido login/setup) y **limitador de intentos de login** acotado en memoria (`429` tras 5 fallos).
   - Cabeceras `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin` y `Cache-Control: no-store, private` + `Vary: Cookie` en `/api/*`.
   - Bloqueo preventivo de rutas NTFS ADS / dispositivos reservados Windows (`NUL:`, `CON`, etc.) y neutralización de inyección de fórmulas al exportar CSV.
   - Versiones mínimas parcheadas frente a CVEs recientes (`Flask >= 3.1.3`, `Werkzeug >= 3.1.9`, `Gunicorn >= 27.0.1`, `PyMySQL >= 1.2.0`, `cryptography >= 50.0.1`, `Vite >= 7.3.8`, `jsPDF >= 4.2.1`, `DOMPurify >= 3.5.1`) e imágenes LTS activas (`MySQL 8.4`, `Node 22`, `Python 3.12`) con contenedores endurecidos (`no-new-privileges`, `cap_drop: ALL`).
   - **Filtro de red opcional (`ALLOWED_IPS`):** en `.env` (mira [.env.example](.env.example)) puedes limitar qué IPs o subredes entran, por ejemplo `ALLOWED_IPS=127.0.0.1,192.168.1.0/24,100.64.0.0/10` (Wi-Fi local + Tailscale).
   - **Proxy HTTPS (Nginx / Caddy / Cloudflare):** configura `COOKIE_SECURE=true` y `TRUST_PROXY=1`.

## Tests y verificación
```powershell
npm.cmd run check
```
Ejecuta los tests unitarios de reglas/validación (`test/run-tests.mjs`), los tests de integración, migraciones y seguridad del backend MVC (`test/test_backend.py`) y compila `dist/`.
