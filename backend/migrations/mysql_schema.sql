-- ============================================================================
-- Simulador PDA · Permiso de Conducción B
-- Script SQL completo para MySQL 8.3 / 8.4 LTS
-- Puedes abrirlo desde MySQL Workbench (File -> Open SQL Script...) y ejecutarlo
-- o pegarlo directamente en una pestaña SQL de tu instancia Local instance MySQL83.
-- ============================================================================

CREATE DATABASE IF NOT EXISTS simulador_pda
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE simulador_pda;

-- Control de versiones de esquema (migraciones aplicadas)
CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  description VARCHAR(255) NOT NULL DEFAULT '',
  applied_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Profesores y administradores
CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  display_name VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'teacher',
  active TINYINT(1) NOT NULL DEFAULT 1,
  token_version INT NOT NULL DEFAULT 1,
  totp_secret VARCHAR(255) NOT NULL DEFAULT '',
  totp_enabled TINYINT(1) NOT NULL DEFAULT 0,
  totp_last_step BIGINT NOT NULL DEFAULT 0,
  recovery_codes_json TEXT NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Alumnos de la autoescuela
CREATE TABLE IF NOT EXISTS students (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  phone VARCHAR(60) NOT NULL DEFAULT '',
  email VARCHAR(160) NOT NULL DEFAULT '',
  notes TEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Exámenes prácticos realizados
CREATE TABLE IF NOT EXISTS exams (
  id VARCHAR(64) PRIMARY KEY,
  student_id VARCHAR(64) NOT NULL,
  student_name VARCHAR(160) NOT NULL DEFAULT '',
  evaluator_user_id VARCHAR(64) NULL,
  date VARCHAR(20) NOT NULL,
  zone VARCHAR(160) NOT NULL DEFAULT '',
  teacher VARCHAR(120) NOT NULL DEFAULT '',
  vehicle VARCHAR(120) NOT NULL DEFAULT '',
  general_notes TEXT NOT NULL,
  timers_json TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  result VARCHAR(20) NOT NULL DEFAULT 'APTO',
  leves_count INT NOT NULL DEFAULT 0,
  deficientes_count INT NOT NULL DEFAULT 0,
  eliminatorias_count INT NOT NULL DEFAULT 0,
  total_faults INT NOT NULL DEFAULT 0,
  exam_duration_ms BIGINT NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  INDEX idx_exams_student_date (student_id, date, created_at),
  INDEX idx_exams_evaluator (evaluator_user_id),
  CONSTRAINT fk_exams_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_exams_evaluator FOREIGN KEY (evaluator_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Detalle normalizado de faltas por examen
CREATE TABLE IF NOT EXISTS exam_faults (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  exam_id VARCHAR(64) NOT NULL,
  position INT NOT NULL DEFAULT 0,
  fault_uid VARCHAR(64) NOT NULL,
  catalog_fault_id INT NULL,
  fault_code VARCHAR(20) NOT NULL DEFAULT '',
  block_name VARCHAR(160) NOT NULL DEFAULT 'General',
  severity VARCHAR(4) NOT NULL DEFAULT 'L',
  nivel VARCHAR(40) NOT NULL DEFAULT '',
  fault_text VARCHAR(400) NOT NULL DEFAULT '',
  fault_obs TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_exam_faults_exam_pos (exam_id, position, id),
  INDEX idx_exam_faults_severity (severity),
  INDEX idx_exam_faults_catalog (catalog_fault_id),
  CONSTRAINT fk_exam_faults_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Configuración clave-valor de la aplicación
CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(120) PRIMARY KEY,
  value_json TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Registrar las migraciones ya creadas por este script para que el backend no intente recrearlas
INSERT IGNORE INTO schema_migrations (version, description, applied_at) VALUES
  ('001_initial_schema', 'Tablas iniciales: users, students, exams, settings', CONCAT(DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%dT%H:%i:%s'), '.000Z')),
  ('002_normalize_exam_faults', 'Normalizar faltas en exam_faults y columnas resumen/evaluador en exams', CONCAT(DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%dT%H:%i:%s'), '.000Z')),
  ('003_add_user_totp', 'Añadir autenticación 2FA TOTP y códigos de recuperación en users', CONCAT(DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%dT%H:%i:%s'), '.000Z'));

-- ============================================================================
-- Usuario dedicado para la aplicación (reemplaza el marcador por la clave de tu .env)
-- ============================================================================
CREATE USER IF NOT EXISTS 'simulador'@'localhost' IDENTIFIED BY 'REEMPLAZA_CON_LA_CLAVE_DE_TU_ENV';
CREATE USER IF NOT EXISTS 'simulador'@'127.0.0.1' IDENTIFIED BY 'REEMPLAZA_CON_LA_CLAVE_DE_TU_ENV';
GRANT ALL PRIVILEGES ON simulador_pda.* TO 'simulador'@'localhost';
GRANT ALL PRIVILEGES ON simulador_pda.* TO 'simulador'@'127.0.0.1';
FLUSH PRIVILEGES;
