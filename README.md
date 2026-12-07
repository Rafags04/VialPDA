<div align="center">
  <img src="frontend/public/icons/icon-192.png" alt="Logo de VialPDA" width="84" />
  <h1>VialPDA</h1>
  <p><strong>Hoja de Calificación Digital · Evaluación Práctica Permiso B</strong></p>
  <p>
    Aplicación web <em>mobile-first</em> para profesores de autoescuela que digitaliza la hoja de calificación de circulación, cronómetros de maniobras, actas PDF y expedientes de alumnos con arquitectura <strong>MVC</strong>, <strong>MySQL 8.4 / SQLite</strong>, <strong>2FA TOTP</strong> y cumplimiento <strong>RGPD / LSSI-CE</strong>.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Python-3.12%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.12+" />
    <img src="https://img.shields.io/badge/Flask-3.1%2B-172B4D?style=flat-square&logo=flask&logoColor=white" alt="Flask 3.1+" />
    <img src="https://img.shields.io/badge/MySQL-8.4%20%7C%20SQLite-4479A1?style=flat-square&logo=mysql&logoColor=white" alt="MySQL 8.4 / SQLite" />
    <img src="https://img.shields.io/badge/Vite-7-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 7" />
    <img src="https://img.shields.io/badge/PWA-Mobile--First-0F766E?style=flat-square" alt="PWA Mobile-First" />
    <img src="https://img.shields.io/badge/2FA-TOTP%20RFC%206238-1E293B?style=flat-square" alt="2FA TOTP RFC 6238" />
    <img src="https://img.shields.io/badge/Cumplimiento-RGPD%20%26%20LSSI--CE-166534?style=flat-square" alt="Cumplimiento RGPD y LSSI-CE" />
  </p>

  <p>
    <a href="#-características">Características</a> ·
    <a href="#-flujo-de-evaluación-y-criterios">Criterios</a> ·
    <a href="#-arquitectura-mvc">Arquitectura</a> ·
    <a href="#-base-de-datos-relacional">Base de Datos</a> ·
    <a href="#-despliegue-y-ejecución">Despliegue</a> ·
    <a href="#-seguridad-ocultación-y-rgpd">Seguridad y RGPD</a> ·
    <a href="#-tests-y-verificación">Tests</a>
  </p>
</div>

> [!NOTE]
> **Aviso de independencia:** **VialPDA** es una herramienta educativa y de gestión interna independiente para autoescuelas. No es una aplicación oficial ni está afiliada, patrocinada o avalada por la Dirección General de Tráfico (DGT).

---

## ✨ Características

| Área | Capacidades principales |
| :--- | :--- |
| **Evaluación PDA en vivo** | Barra fija superior con contadores `L \| D \| E`, veredicto automático `APTO / NO APTO`, catálogo jerárquico de **213 criterios en 15 bloques** (`01.01`–`15.08`), buscador instantáneo, filtro por gravedad, anotaciones por falta y botonera rápida `[ − ] [ + ]`. |
| **Cronómetros y dispositivo** | Cronómetro principal de examen, cronómetro de maniobras/estacionamiento con registro de vueltas, cuenta atrás configurable (25 min por defecto con alerta sonora/vibración) y bloqueo de pantalla activa (*Screen Wake Lock*). |
| **Gestión de alumnado** | Directorio con búsqueda por nombre o teléfono, indicador de exámenes en curso, ficha individual con histórico cronológico, registro de información RGPD y edición instantánea sincronizada. |
| **Actas e informes** | Acta oficial imprimible en A4, descarga/compartición nativa de **PDF** (`jsPDF`), exportación **CSV** segura (anti-inyección de fórmulas) y portabilidad **JSON**. |
| **Acceso y privacidad** | Acceso cerrado sin registro público, **2FA obligatorio (TOTP + 6 códigos de recuperación)**, roles `admin` / `teacher`, **Aviso Legal**, **Política de Privacidad**, **Política de Cookies técnicas** y purga automática por plazo de conservación RGPD. |

---

## 🚦 Flujo de evaluación y criterios

```text
1. Alumnos ──▶ 2. Ficha del alumno ──▶ 3. Hoja PDA (+ Nuevo examen) ──▶ 4. Acta / PDF / CSV
```

1. **Lista de alumnos:** busca un alumno existente o registra uno nuevo confirmando la información RGPD.
2. **Ficha del alumno:** consulta sus simulacros ordenados por fecha, exporta su expediente RGPD o inicia una nueva evaluación.
3. **Hoja de evaluación:** imputa faltas con un toque (`+` / `−`), añade observaciones concretas por punto del recorrido y controla los tiempos desde la barra superior.
4. **Cierre e informe:** al guardar, el examen se consolida en MySQL/SQLite y queda listo para imprimir o compartir en PDF.

### Reglas automáticas de calificación (`backend/models/rules.py` & `frontend/src/models/rules.js`)

| Nivel | Sigla | Umbral de **NO APTO** |
| :--- | :---: | :--- |
| **Eliminatoria** | `E` | `>= 1` falta eliminatoria |
| **Deficiente** | `D` | `>= 2` faltas deficientes |
| **Combinada** | `D + L` | `1` falta deficiente **y** `>= 5` faltas leves |
| **Leve** | `L` | `>= 10` faltas leves |

---

## 🏗️ Arquitectura MVC

```mermaid
flowchart LR
    U["📱 Navegador / PWA (Mobile-First)"] -->|HTTPS / Fetch + X-CSRF-Token| R["🌐 Rutas Flask (api_routes / web_routes)"]
    R -->|Cookie HttpOnly + Origin + IP| S["🛡️ Seguridad & 2FA TOTP (security.py / totp.py)"]
    S --> C["⚙️ Controladores (auth, users, students, exams, legal, backup)"]
    C --> M["📐 Modelos y Validadores (SQLAlchemy Core + rules.py)"]
    M --> DB[("🗄️ MySQL 8.4 LTS / SQLite")]
```

<details>
<summary><strong>Ver estructura completa de carpetas y módulos (Backend + Frontend)</strong></summary>

### Backend (`backend/` — Python, Flask 3.1+ y SQLAlchemy 2 Core)
- `app.py`: punto de entrada WSGI con cabecera `Server` mínima.
- `backend/__init__.py`: factoría `create_app`, cabeceras CSP/anti-indexación, cookie `pda_session` / `__Host-pda_session` (`SameSite=Strict`) y manejadores JSON de error.
- `backend/config.py`: carga automática de `.env`, resolución de `DATABASE_URL` con fallback a SQLite (`data/simulador.db`) y ocultación de credenciales en logs.
- `backend/database.py`: pool de conexiones SQLAlchemy (MySQL 8 / SQLite WAL + `PRAGMA foreign_keys = ON`).
- `backend/migrations/`: inicialización idempotente (`m001_initial_schema`, `m002_normalize_exam_faults`, `m003_add_user_totp`, `m004_add_student_rgpd`), sin tabla auxiliar `schema_migrations`.
- `backend/models/`: `rules.py`, `catalog_model.py` (`backend/data/faltas.json`), `user_model.py`, `student_model.py`, `exam_model.py`, `settings_model.py`.
- `backend/controllers/`: `auth_controller.py`, `user_controller.py`, `student_controller.py`, `exam_controller.py`, `catalog_controller.py`, `legal_controller.py`, `backup_controller.py`.
- `backend/routes/`: `api_routes.py` (`/api/*` con RBAC `admin` / `teacher`) y `web_routes.py` (SPA, caché estática, `/health` mínimo y bloqueo de rutas sensibles).

### Frontend (`frontend/` — Vite 7 + JavaScript modular sin frameworks)
- `frontend/src/models/`: estado reactivo (`appModel.js`), reglas (`rules.js`), sanitizado en tiempo real y validación de políticas (`validation.js`), errores amigables (`userErrors.js`).
- `frontend/src/views/`: `authView.js`, `usersView.js`, `studentsView.js`, `studentDetailView.js`, `examSheetView.js`, `actaView.js`, `legalView.js`, `headerView.js`, `appView.js`.
- `frontend/src/controllers/`: `appController.js` y `timerController.js`.
- `frontend/src/services/`: `apiClient.js`, `pdfService.js`, `exportService.js` y `deviceService.js`.
- `frontend/public/`: `robots.txt` (`Disallow: /`), `manifest.webmanifest`, `sw.js` (sin cachear nunca `/api/*` ni `/health`) e iconos PWA.

</details>

---

## 🗄️ Base de Datos Relacional

El esquema consta de **5 tablas normalizadas** (sin tabla `schema_migrations`), pensadas para consultarse directamente desde **MySQL Workbench**, **DBeaver**, **HeidiSQL** o **Adminer**:

```mermaid
erDiagram
    users ||--o{ exams : "evaluator_user_id (SET NULL)"
    students ||--o{ exams : "student_id (CASCADE)"
    exams ||--o{ exam_faults : "exam_id (CASCADE)"

    users {
        varchar id PK
        varchar username UK
        varchar display_name
        varchar password_hash
        varchar role
        tinyint active
        int token_version
        varchar totp_secret
        tinyint totp_enabled
        bigint totp_last_step
        text recovery_codes_json
    }
    students {
        varchar id PK
        varchar name
        varchar phone
        varchar email
        text notes
        varchar rgpd_informed_at
    }
    exams {
        varchar id PK
        varchar student_id FK
        varchar evaluator_user_id FK
        varchar date
        varchar zone
        varchar teacher
        varchar vehicle
        varchar status
        varchar result
        int leves_count
        int deficientes_count
        int eliminatorias_count
        int total_faults
        bigint exam_duration_ms
        text timers_json
    }
    exam_faults {
        bigint id PK
        varchar exam_id FK
        int position
        varchar fault_uid
        int catalog_fault_id
        varchar fault_code
        varchar block_name
        varchar severity
        text note
    }
    settings {
        varchar setting_key PK
        text value_json
    }
```

- Script DDL independiente disponible en [backend/migrations/mysql_schema.sql](backend/migrations/mysql_schema.sql).
- **Migraciones sin estado extra:** al arrancar, `backend/migrations/__init__.py` verifica cada tabla y columna de forma idempotente mediante SQLAlchemy `inspect` (y elimina `schema_migrations` si existiera de instalaciones anteriores).

---

## 🚀 Despliegue y ejecución

### Opción A · Docker Compose + MySQL 8.4 LTS (Recomendado)

> [!IMPORTANT]
> **Obligatorio antes de arrancar:** copia `.env.example` a `.env` y define tus propias contraseñas (`MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `SECRET_KEY`). `docker-compose.yml` no incluye contraseñas por defecto públicas.

```powershell
Copy-Item .env.example .env
# Edita .env con tus claves reales antes de levantar
docker compose up -d --build
```

| Servicio | URL / Puerto | Disponibilidad |
| :--- | :--- | :--- |
| **Aplicación VialPDA** | `http://localhost:8080` *(o `http://<IP-local>:8080` en tablet/móvil)* | Activo por defecto |
| **MySQL 8.4 LTS** | `127.0.0.1:3307` (`MYSQL_PORT`), esquema `simulador_pda` | Solo loopback local |
| **Adminer (visor BD)** | `http://127.0.0.1:8081` | Desactivado por defecto (`docker compose --profile adminer up -d db-admin`) |

### Opción B · Ejecución local con Python (MySQL o SQLite automático)

En Windows puedes usar directamente el lanzador automático o ejecutar los pasos manualmente:

```powershell
.\start.bat
```

O paso a paso:

```powershell
npm.cmd install
npm.cmd run build
pip install -r requirements.txt
python app.py
```

`app.py` carga `.env` automáticamente al iniciar:
- Si defines `DATABASE_URL` (por ejemplo hacia `Local instance MySQL83` en `127.0.0.1:3306`), guarda todo en MySQL en tiempo real.
- Si omites `DATABASE_URL`, crea y utiliza automáticamente SQLite en `data/simulador.db`.

### Opción C · Desarrollo (Frontend Vite + Backend Flask)

```powershell
# Terminal 1 — Backend API + BD en :8080
python app.py

# Terminal 2 — Vite HMR en 127.0.0.1 con proxy /api y /health -> :8080
npm.cmd run dev
```

<details>
<summary><strong>Ver variables de entorno principales (.env.example)</strong></summary>

| Variable | Propósito | Ejemplo / Defecto |
| :--- | :--- | :--- |
| `DATABASE_URL` | Conexión SQLAlchemy (MySQL o SQLite) | `mysql+pymysql://usuario:clave@127.0.0.1:3306/simulador_pda?charset=utf8mb4` |
| `SECRET_KEY` | Clave de firma de sesiones y cifrado Fernet 2FA | Cadena hexadecimal de 64 caracteres |
| `COOKIE_SECURE` | Activar `__Host-pda_session` y HSTS detrás de HTTPS | `false` *(poner `true` en producción HTTPS)* |
| `TRUST_PROXY` | Número de proxies inversos delante de Flask | `0` *(poner `1` con Nginx/Caddy/Cloudflare)* |
| `SESSION_DAYS` | Caducidad de sesión en días | `1` |
| `ALLOWED_IPS` | Lista blanca de IPs o subredes CIDR permitidas | `127.0.0.1,::1,192.168.0.0/16,10.0.0.0/8,172.16.0.0/12` |
| `LEGAL_*` / `DATA_RETENTION_MONTHS` | Datos del titular RGPD/LSSI-CE y plazo de retención (1–120 meses) | Editable también desde `Accesos → Protección de Datos` |

</details>

---

## 🔒 Seguridad, Ocultación y RGPD

| Capa | Controles implementados |
| :--- | :--- |
| **Autenticación y 2FA** | Configuración inicial única (sin registro público, `/api/auth/setup` bloqueado con `403` tras crear el primer admin), contraseñas `scrypt` con política robusta (8–128 caracteres, mayúscula, minúscula, número, símbolo y bloqueo de usuario incluido) y **2FA TOTP obligatorio** (QR SVG offline `segno`, secreto cifrado con Fernet, protección anti-replay y 6 códigos de recuperación de un solo uso). |
| **Privacidad (RGPD / LOPDGDD / LSSI-CE)** | Confirmación obligatoria de información RGPD al dar de alta alumnos (`students.rgpd_informed_at`), **Portabilidad JSON** (`Art. 20`), **Supresión en cascada** (`Art. 17`), control de retención y **purga de expedientes vencidos** (`Art. 5.1.e`), **Aviso Legal**, **Política de Privacidad** y **Política de Cookies + banner técnico** (solo cookie técnica `HttpOnly` + `localStorage` funcional, cero rastreadores o terceros). |
| **Mínimo privilegio (RBAC)** | Solo `admin` accede a gestión de cuentas (`Accesos`), configuración legal/RGPD (`/api/legal`, `/api/rgpd/*`), revocación instantánea de sesiones (`token_version`) y copias de seguridad globales (`/api/backup/*`). |
| **Ocultación y defensa activa** | Anti-indexación (`robots.txt` `Disallow: /`, `<meta name="robots" content="noindex, nofollow, noarchive, nosnippet">` y `X-Robots-Tag`), `/health` mínimo (`{"status": "ok"}` sin exponer motor de BD), `Server: Web`, `sourcemap: false`, cookie `pda_session`/`__Host-pda_session` (`SameSite=Strict`), CSRF (`X-CSRF-Token`), verificación de `Origin`/`Sec-Fetch-Site`, limitador de intentos acotado en memoria (`429`) y bloqueo `403` de dotfiles, NTFS ADS / dispositivos Windows y archivos fuente/config/SQL/mapas. |

<details>
<summary><strong>Ver política de seguridad, cabeceras HTTP y dependencias parcheadas</strong></summary>

- Consulta [SECURITY.md](SECURITY.md) para recomendaciones de despliegue y reporte privado de vulnerabilidades.
- Cabeceras HTTP aplicadas en todas las respuestas: `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, `X-Robots-Tag: noindex, nofollow, noarchive` y en `/api/*` además `Cache-Control: no-store, private` + `Vary: Cookie`.
- Dependencias mínimas endurecidas frente a CVEs conocidos: `Flask >= 3.1.3`, `Werkzeug >= 3.1.9`, `Gunicorn >= 27.0.1`, `PyMySQL >= 1.2.0`, `cryptography >= 50.0.1`, `Vite >= 7.3.8`, `jsPDF >= 4.2.1` y `DOMPurify >= 3.5.1`.

</details>

---

## 🧪 Tests y verificación

```powershell
npm.cmd run check
```

| Suite | Archivo | Cobertura |
| :--- | :--- | :--- |
| **Frontend & Reglas** | `test/run-tests.mjs` | **25 tests** (reglas `APTO/NO APTO`, integridad del catálogo de 213 faltas, fechas locales, cronómetros, CSV anti-fórmulas CWE-1236, sanitizado en tiempo real y política de contraseñas). |
| **Backend MVC & Seguridad** | `test/test_backend.py` | **17 tests** (CRUD, SQLite/MySQL DDL, migraciones idempotentes sin `schema_migrations`, 2FA TOTP + replay + recovery, RBAC, CSRF, `Origin`, rate limiter, `ALLOWED_IPS`, RGPD/retención y ocultación). |
| **Build de producción** | `vite.config.js` | Compilación limpia en `dist/` con `sourcemap: false` e inyección automática de caché en `sw.js`. |
