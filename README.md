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

## Tests y verificación
```powershell
npm.cmd run check
```
Ejecuta los tests unitarios de reglas/validación (`test/run-tests.mjs`), los tests de integración del backend MVC (`test/test_backend.py`) y compila `dist/`.
