# Registro PDA · Examen Práctico Permiso B

Aplicación web mobile-first para profesores de autoescuela, diseñada como una **Hoja de Calificación Digital (estilo PDA examinador)** con arquitectura **Backend + Frontend separada bajo el patrón Modelo-Vista-Controlador (MVC)** y base de datos **SQLite** compartida entre dispositivos.

## Arquitectura MVC

### Backend (`backend/` — Python, Flask + SQLite)
- `backend/config.py`: rutas de proyecto, `dist/`, catálogo y `DB_PATH`.
- `backend/database.py`: conexión SQLite (`WAL` y claves foráneas) y esquema (`students`, `exams`, `settings`).
- `backend/models/`:
  - `rules.py`: cómputo oficial DGT (`APTO` / `NO APTO`: 1E, 2D, 1D+5L, 10L).
  - `catalog_model.py`: fuente única de verdad (`backend/data/faltas.json`) con códigos jerárquicos (`01.01`–`15.08`).
  - `student_model.py`: CRUD de alumnos y resúmenes de exámenes.
  - `exam_model.py`: CRUD de exámenes, saneamiento de faltas/cronómetros y ordenación cronológica.
- `backend/controllers/`: lógica de casos de uso (`student_controller.py`, `exam_controller.py`, `catalog_controller.py`, `backup_controller.py`).
- `backend/routes/`: endpoints REST (`api_routes.py` en `/api/*`) y servido SPA/PWA con control de caché (`web_routes.py`).

### Frontend (`frontend/` — Vite + JavaScript modular)
- `frontend/src/models/`: estado reactivo (`appModel.js`), reglas DGT (`rules.js`), validaciones (`validation.js`) y errores amigables (`userErrors.js`).
- `frontend/src/views/`: vistas puras desacopladas (`studentsView.js`, `studentDetailView.js`, `examSheetView.js`, `actaView.js`, `headerView.js`, `appView.js`).
- `frontend/src/controllers/`: controladores de eventos (`appController.js`) y cronómetros (`timerController.js`).
- `frontend/src/services/`: cliente REST (`apiClient.js`), generación de informes PDF (`pdfService.js`), CSV/JSON (`exportService.js`) y utilidades del dispositivo (`deviceService.js`).

## Flujo de uso

1. **Lista de alumnos**: al entrar, el profesor ve su directorio de alumnos, puede dar de alta uno nuevo o buscar existentes.
2. **Ficha del alumno**: al elegir un alumno se muestran todos sus exámenes realizados (ordenados por fecha) listos para **Descargar PDF**, **Compartir PDF**, **Ver acta / Imprimir** o **CSV**.
3. **Evaluación (`+ Nuevo examen`)**: hoja única con barra fija superior (`L | D | E`, `APTO / NO APTO`, cronómetro), relojes de maniobra/cuenta atrás (25 min) y los 15 bloques con botonera rápida `[ − ] [ + ]`.
4. **Guardar examen**: consolida los tiempos y vuelve al historial del alumno.

## Ejecución y despliegue

### Producción / Red local con Docker (recomendado)
```bash
docker compose up -d --build
```
- Abre `http://localhost:8080` en el equipo o `http://<IP-de-la-maquina>:8080` desde el teléfono.
- La base de datos SQLite persiste en `./data/simulador.db` mediante volumen Docker.

### Ejecución local con Python (Flask)
```powershell
npm.cmd install
npm.cmd run build
pip install -r requirements.txt
python app.py
```
*(En Windows también puedes ejecutar `start.bat` directamente).*

### Desarrollo (Frontend Vite + Backend Flask)
1. Terminal 1 (API y SQLite): `python app.py`
2. Terminal 2 (Vite con proxy `/api` -> `:8080`): `npm.cmd run dev`

## Seguridad y Control de Acceso

La aplicación está protegida para que **nadie no autorizado** pueda acceder ni consultar datos de alumnos o exámenes:

1. **Primer arranque (sin registro público):**
   - Al entrar por primera vez sin usuarios creados, aparece la pantalla **Configuración inicial · Crear administrador** (también puedes predefinirlo con `ADMIN_USERNAME` y `ADMIN_PASSWORD` en `.env`).
   - Una vez creado el primer administrador, `/api/auth/setup` queda bloqueado permanentemente (`403`): nadie externo puede registrarse por su cuenta.
2. **Gestión de profesores (`Accesos`):**
   - El administrador puede crear cuentas para cada profesor, cambiar sus contraseñas, **revocar el acceso al instante** (cierra sus sesiones abiertas inmediatamente) o eliminar cuentas.
   - Los profesores pueden usar toda la evaluación de alumnos/exámenes y cambiar su propia contraseña, pero no gestionar cuentas ni permisos.
3. **Protección contra ataques y red:**
   - Sesiones en cookie `HttpOnly` + `SameSite=Lax` firmada con `SECRET_KEY` persistente (`data/.secret_key` o variable de entorno), protección **CSRF** (`X-CSRF-Token`) y **limitador de intentos de login** (`429` tras 5 fallos).
   - Cabeceras `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` y `Cache-Control: no-store` en `/api/*`.
   - **Filtro de red opcional (`ALLOWED_IPS`):** en `.env` (mira [.env.example](.env.example)) puedes limitar qué IPs o subredes entran, por ejemplo `ALLOWED_IPS=127.0.0.1,192.168.1.0/24,100.64.0.0/10` (Wi-Fi local + Tailscale).
   - **Proxy HTTPS (Nginx / Caddy / Cloudflare):** configura `COOKIE_SECURE=true` y `TRUST_PROXY=1`.

## Tests y verificación
```powershell
npm.cmd run check
```
Ejecuta los tests unitarios de reglas/validación (`test/run-tests.mjs`), los tests de integración y seguridad del backend MVC (`test/test_backend.py`) y compila `dist/`.
