# Etapa 1: Verificación y compilación del Frontend (Vite)
FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY vite.config.js ./
COPY frontend ./frontend
COPY backend/data/faltas.json ./backend/data/faltas.json
COPY test/run-tests.mjs ./test/run-tests.mjs

RUN npm run test && npm run build

# Etapa 2: Producción (Backend Flask + MySQL/SQLite + Gunicorn)
FROM python:3.12-slim
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8090 \
    DB_PATH=/app/data/simulador.db

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && \
    adduser --disabled-password --gecos "" --uid 10001 appuser && \
    mkdir -p /app/data && \
    chown -R appuser:appuser /app/data

COPY --from=build /app/dist /app/dist
COPY backend ./backend
COPY app.py .

VOLUME ["/app/data"]
USER appuser
EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\", \"8090\")}/health')" || exit 1

CMD ["sh", "-c", "gunicorn --workers 2 --threads 2 --bind 0.0.0.0:${PORT:-8090} app:app"]
