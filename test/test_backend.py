from importlib.metadata import version as pkg_version
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import time
import unittest
from sqlalchemy import inspect, text

from backend import create_app
from backend.config import describe_database_target, load_dotenv_file
from backend.database import dispose_engine, get_connection, init_db
from backend.migrations import MIGRATIONS, m001_initial_schema, m002_normalize_exam_faults, m003_add_user_totp, m004_add_student_rgpd
from backend.security import LoginRateLimiter
from backend.totp import compute_totp


class BackendMvcTestCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.root_tmp = Path(self.tmp.name)
        self.db_path = str(self.root_tmp / 'test.db')
        self.dist_dir = self.root_tmp / 'dist'
        (self.dist_dir / 'assets').mkdir(parents=True, exist_ok=True)
        (self.dist_dir / 'index.html').write_text('<!doctype html><html><body>OK</body></html>', encoding='utf-8')
        (self.dist_dir / 'sw.js').write_text('// sw', encoding='utf-8')
        (self.dist_dir / 'manifest.webmanifest').write_text('{}', encoding='utf-8')
        (self.dist_dir / 'assets' / 'app-test123.js').write_text('console.log(1);', encoding='utf-8')

        self.app = create_app({
            'TESTING': True,
            'DB_PATH': self.db_path,
            'DIST_DIR': str(self.dist_dir),
            'ALLOWED_IPS': [],
        })
        self.client = self.app.test_client()

        # Setup inicial del administrador + activación obligatoria 2FA
        setup_res = self.client.post('/api/auth/setup', json={
            'username': 'admin',
            'displayName': 'Admin Principal',
            'password': 'ClaveMaestra!2026',
        })
        self.assertEqual(setup_res.status_code, 201)
        setup_json = setup_res.get_json()
        self.assertTrue(setup_json['requires2fa'])
        self.assertEqual(setup_json['mode'], 'enroll')
        self.assertIn('data:image/svg+xml;base64,', setup_json['setup']['qrDataUri'])
        self.admin_id = setup_json['user']['id']
        self.admin_totp_secret = setup_json['setup']['manualKey'].replace(' ', '')

        # Antes de confirmar 2FA, las rutas protegidas siguen bloqueadas (401)
        self.assertEqual(self.client.get('/api/students').status_code, 401)

        totp_now = compute_totp(self.admin_totp_secret, int(time.time() // 30))
        verify_res = self.client.post('/api/auth/2fa/verify', json={'code': totp_now})
        self.assertEqual(verify_res.status_code, 200)
        verify_json = verify_res.get_json()
        self.assertTrue(verify_json['authenticated'])
        self.assertEqual(len(verify_json['recoveryCodes']), 6)
        self.admin_recovery_codes = verify_json['recoveryCodes']
        self.csrf_token = verify_json['csrfToken']

    def tearDown(self):
        dispose_engine(self.db_path)
        self.tmp.cleanup()

    def _headers(self, token=None):
        return {'X-CSRF-Token': self.csrf_token if token is None else token}

    def test_health_and_catalog(self):
        res_health = self.client.get('/health')
        self.assertEqual(res_health.status_code, 200)
        health_json = res_health.get_json()
        self.assertEqual(health_json, {'status': 'ok'})
        self.assertNotIn('dialect', health_json)

        res_cat = self.client.get('/api/catalog')
        self.assertEqual(res_cat.status_code, 200)
        cat = res_cat.get_json()
        self.assertEqual(len(cat['items']), 213)
        self.assertGreaterEqual(len(cat['blocks']), 15)
        self.assertEqual(cat['items'][0]['code'], '01.01')

    def test_student_crud_and_sync_name(self):
        bad = self.client.post('/api/students', json={'name': '   '}, headers=self._headers())
        self.assertEqual(bad.status_code, 400)

        res = self.client.post('/api/students', json={
            'name': 'García López, María',
            'phone': '600112233',
            'email': 'maria@test.es',
            'notes': 'Mañanas',
        }, headers=self._headers())
        self.assertEqual(res.status_code, 201)
        sid = res.get_json()['student']['id']

        ex_res = self.client.post('/api/exams', json={
            'studentId': sid,
            'date': '2026-12-01',
            'zone': 'Ruta 1',
            'faults': [{'faultId': 1, 'tipo': 'L'}],
        }, headers=self._headers())
        self.assertEqual(ex_res.status_code, 201)

        bad_upd = self.client.put(f'/api/students/{sid}', json={'name': ''}, headers=self._headers())
        self.assertEqual(bad_upd.status_code, 400)

        ok_upd = self.client.put(f'/api/students/{sid}', json={'name': 'García López, Ana'}, headers=self._headers())
        self.assertEqual(ok_upd.status_code, 200)
        detail = self.client.get(f'/api/students/{sid}').get_json()
        self.assertEqual(detail['student']['name'], 'García López, Ana')
        self.assertEqual(detail['exams'][0]['studentName'], 'García López, Ana')

        del_res = self.client.delete(f'/api/students/{sid}', headers=self._headers())
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(self.client.get(f'/api/students/{sid}').status_code, 404)
        self.assertEqual(self.client.get('/api/exams').get_json()['exams'], [])

    def test_exam_ordering_evaluation_and_timer_consistency(self):
        sid = self.client.post('/api/students', json={'name': 'Pérez, Juan'}, headers=self._headers()).get_json()['student']['id']

        old_ex = self.client.post('/api/exams', json={
            'studentId': sid,
            'date': '2026-10-01',
            'zone': 'Antiguo',
            'faults': [{'faultId': 1, 'tipo': 'L'}],
            'status': 'finalized',
        }, headers=self._headers()).get_json()['exam']

        new_ex = self.client.post('/api/exams', json={
            'studentId': sid,
            'date': '2026-12-05',
            'zone': 'Reciente',
            'faults': [{'faultId': 6, 'tipo': 'E'}],
            'timers': {'exam': {'elapsedMs': 12000, 'running': True, 'startedAt': 1700000000000}},
            'status': 'draft',
        }, headers=self._headers()).get_json()['exam']

        self.assertEqual(new_ex['evaluation']['result'], 'NO APTO')
        self.assertTrue(new_ex['evaluation']['noApto'])

        self.client.put(f"/api/exams/{old_ex['id']}", json={'zone': 'Antiguo editado'}, headers=self._headers())
        exams = self.client.get(f'/api/students/{sid}').get_json()['exams']
        self.assertEqual([e['id'] for e in exams], [new_ex['id'], old_ex['id']])

        fin = self.client.post(f"/api/exams/{new_ex['id']}/finalize", json={}, headers=self._headers()).get_json()['exam']
        self.assertEqual(fin['status'], 'finalized')
        self.assertFalse(fin['timers']['exam']['running'])
        self.assertIsNone(fin['timers']['exam']['startedAt'])

        restarted = self.client.put(f"/api/exams/{new_ex['id']}", json={
            'timers': {'exam': {'elapsedMs': 15000, 'running': True, 'startedAt': 1700000005000}},
        }, headers=self._headers()).get_json()['exam']
        self.assertEqual(restarted['status'], 'draft')
        self.assertTrue(restarted['timers']['exam']['running'])

        forced_fin = self.client.put(f"/api/exams/{new_ex['id']}", json={
            'status': 'finalized',
            'timers': {'exam': {'elapsedMs': 16000, 'running': True, 'startedAt': 1700000008000}},
        }, headers=self._headers()).get_json()['exam']
        self.assertEqual(forced_fin['status'], 'finalized')
        self.assertFalse(forced_fin['timers']['exam']['running'])

    def test_backup_export_and_import_single_or_full(self):
        sid = self.client.post('/api/students', json={'name': 'López, Elena'}, headers=self._headers()).get_json()['student']['id']
        self.client.post('/api/exams', json={'studentId': sid, 'date': '2026-11-10', 'faults': []}, headers=self._headers())

        exported = self.client.get('/api/backup/export').get_json()
        self.assertEqual(len(exported['students']), 1)
        self.assertEqual(len(exported['simulations']), 1)

        imp_full = self.client.post('/api/backup/import', json=exported, headers=self._headers())
        self.assertEqual(imp_full.status_code, 200)
        self.assertEqual(len(self.client.get('/api/students').get_json()['students']), 1)

        single_exam = {
            'id': 'sim_individual_01',
            'studentName': 'López, Elena',
            'date': '2026-11-15',
            'faults': [{'faultId': 2, 'tipo': 'L'}],
            'status': 'finalized',
        }
        imp_single = self.client.post('/api/backup/import', json=single_exam, headers=self._headers())
        self.assertEqual(imp_single.status_code, 200)
        self.assertEqual(imp_single.get_json()['importedExams'], 1)
        students = self.client.get('/api/students').get_json()['students']
        self.assertEqual(len(students), 1)
        self.assertEqual(students[0]['examCount'], 2)

    def test_web_routes_cache_headers_and_security(self):
        with self.client.get('/') as r_index:
            self.assertEqual(r_index.status_code, 200)
            self.assertEqual(r_index.headers.get('Cache-Control'), 'no-cache, no-store, must-revalidate')
            self.assertEqual(r_index.headers.get('X-Frame-Options'), 'DENY')
            self.assertEqual(r_index.headers.get('X-Content-Type-Options'), 'nosniff')
            self.assertIn("default-src 'self'", r_index.headers.get('Content-Security-Policy', ''))

        with self.client.get('/sw.js') as r_sw:
            self.assertEqual(r_sw.status_code, 200)
            self.assertEqual(r_sw.headers.get('Cache-Control'), 'no-cache, no-store, must-revalidate')

        with self.client.get('/assets/app-test123.js') as r_asset:
            self.assertEqual(r_asset.status_code, 200)
            self.assertEqual(r_asset.headers.get('Cache-Control'), 'public, max-age=31536000, immutable')

        with self.client.get('/ruta-desconocida') as r_spa:
            self.assertEqual(r_spa.status_code, 200)
            self.assertIn(b'OK', r_spa.data)

        with self.client.get('/assets/no-existe.js') as r_missing:
            self.assertEqual(r_missing.status_code, 404)

        with self.client.get('/..%2Fapp.py') as r_trav:
            self.assertIn(r_trav.status_code, (403, 404))

    def test_auth_required_no_public_signup_and_headers(self):
        anon = self.app.test_client()
        for path in ('/api/students', '/api/exams', '/api/catalog', '/api/backup/export', '/api/users'):
            r = anon.get(path)
            self.assertEqual(r.status_code, 401, f'{path} debe exigir autenticación')
            self.assertEqual(r.headers.get('Cache-Control'), 'no-store, private')
            self.assertIn('Cookie', r.headers.get('Vary', ''))
            self.assertEqual(r.headers.get('Cross-Origin-Opener-Policy'), 'same-origin')
            self.assertEqual(r.headers.get('Cross-Origin-Resource-Policy'), 'same-origin')

        # /api/auth/me no filtra datos y marca needsSetup=False
        me = anon.get('/api/auth/me').get_json()
        self.assertFalse(me['authenticated'])
        self.assertFalse(me['needsSetup'])
        self.assertIsNone(me['user'])

        # Setup ya realizado -> 403 (sin registro público)
        r_setup = anon.post('/api/auth/setup', json={
            'username': 'intruso',
            'displayName': 'Intruso',
            'password': 'Password!2026',
        })
        self.assertEqual(r_setup.status_code, 403)
        self.assertEqual(r_setup.get_json()['code'], 'SETUP_ALREADY_DONE')

    def test_csrf_protection_and_rate_limiter(self):
        # Petición mutadora sin X-CSRF-Token -> 403 CSRF_INVALID
        no_csrf = self.client.post('/api/students', json={'name': 'Sin CSRF'})
        self.assertEqual(no_csrf.status_code, 403)
        self.assertEqual(no_csrf.get_json()['code'], 'CSRF_INVALID')

        bad_csrf = self.client.post('/api/students', json={'name': 'Mal CSRF'}, headers=self._headers('invalido'))
        self.assertEqual(bad_csrf.status_code, 403)

        # 5 intentos fallidos de login -> 6º intento devuelve 429 RATE_LIMITED
        attacker = self.app.test_client()
        for _ in range(5):
            r_fail = attacker.post('/api/auth/login', json={'username': 'admin', 'password': 'WrongPassword!1'})
            self.assertEqual(r_fail.status_code, 401)

        r_locked = attacker.post('/api/auth/login', json={'username': 'admin', 'password': 'ClaveMaestra!2026'})
        self.assertEqual(r_locked.status_code, 429)
        self.assertEqual(r_locked.get_json()['code'], 'RATE_LIMITED')

    def test_teacher_rbac_revocation_and_last_admin_guard(self):
        # Admin crea un profesor
        u_res = self.client.post('/api/users', json={
            'username': 'profe.luis',
            'displayName': 'Luis García',
            'password': 'TeacherPass!2026',
            'role': 'teacher',
        }, headers=self._headers())
        self.assertEqual(u_res.status_code, 201)
        teacher_id = u_res.get_json()['user']['id']

        # Profesor inicia sesión + completa enrolamiento 2FA
        teacher_client = self.app.test_client()
        login_res = teacher_client.post('/api/auth/login', json={
            'username': 'profe.luis',
            'password': 'TeacherPass!2026',
        })
        self.assertEqual(login_res.status_code, 200)
        login_json = login_res.get_json()
        self.assertTrue(login_json['requires2fa'])
        self.assertEqual(login_json['mode'], 'enroll')
        t_secret = login_json['setup']['manualKey'].replace(' ', '')
        t_code = compute_totp(t_secret, int(time.time() // 30))
        v_res = teacher_client.post('/api/auth/2fa/verify', json={'code': t_code})
        self.assertEqual(v_res.status_code, 200)
        t_csrf = v_res.get_json()['csrfToken']

        # Profesor puede leer/crear alumnos, pero NO gestionar usuarios, backups ni RGPD admin
        self.assertEqual(teacher_client.get('/api/students').status_code, 200)
        r_create_stu = teacher_client.post('/api/students', json={'name': 'Alumno de Luis'}, headers={'X-CSRF-Token': t_csrf})
        self.assertEqual(r_create_stu.status_code, 201)
        self.assertEqual(teacher_client.get('/api/users').status_code, 403)
        self.assertEqual(teacher_client.get('/api/backup/export').status_code, 403)
        self.assertEqual(teacher_client.post('/api/backup/import', json={}, headers={'X-CSRF-Token': t_csrf}).status_code, 403)
        self.assertEqual(teacher_client.put('/api/legal', json={'entityName': 'Test'}, headers={'X-CSRF-Token': t_csrf}).status_code, 403)
        self.assertEqual(teacher_client.get('/api/rgpd/retention').status_code, 403)
        self.assertEqual(teacher_client.post('/api/rgpd/purge-expired', json={}, headers={'X-CSRF-Token': t_csrf}).status_code, 403)

        # Admin revoca acceso al profesor -> su sesión activa pasa a recibir 401 al instante
        rev = self.client.put(f'/api/users/{teacher_id}', json={'active': False}, headers=self._headers())
        self.assertEqual(rev.status_code, 200)
        self.assertFalse(rev.get_json()['user']['active'])
        self.assertEqual(teacher_client.get('/api/students').status_code, 401)

        # No se puede desactivar ni borrar al último administrador activo
        last_deact = self.client.put(f'/api/users/{self.admin_id}', json={'active': False}, headers=self._headers())
        self.assertEqual(last_deact.status_code, 400)
        last_del = self.client.delete(f'/api/users/{self.admin_id}', headers=self._headers())
        self.assertEqual(last_del.status_code, 400)

    def test_allowed_ips_filter(self):
        restricted_db = str(self.root_tmp / 'restricted.db')
        restricted_app = create_app({
            'TESTING': True,
            'DB_PATH': restricted_db,
            'DIST_DIR': str(self.dist_dir),
            'ALLOWED_IPS': ['10.0.0.0/8'],
        })
        try:
            c = restricted_app.test_client()

            blocked = c.get('/api/auth/me', environ_base={'REMOTE_ADDR': '127.0.0.1'})
            self.assertEqual(blocked.status_code, 403)
            self.assertEqual(blocked.get_json()['code'], 'IP_FORBIDDEN')

            allowed = c.get('/api/auth/me', environ_base={'REMOTE_ADDR': '10.20.30.40'})
            self.assertEqual(allowed.status_code, 200)
        finally:
            dispose_engine(restricted_db)

    def test_schema_migrations_removed_and_normalized_exam_faults(self):
        # La tabla schema_migrations no debe existir y si existiera previamente se elimina al iniciar
        with get_connection(self.db_path) as conn:
            tables_before = set(inspect(conn).get_table_names())
            self.assertNotIn('schema_migrations', tables_before)
            conn.execute(text('CREATE TABLE schema_migrations (version VARCHAR(64) PRIMARY KEY)'))

        applied = init_db(self.db_path)
        self.assertEqual(applied, [entry[0] for entry in MIGRATIONS])

        with get_connection(self.db_path) as conn:
            tables_after = set(inspect(conn).get_table_names())
            self.assertNotIn('schema_migrations', tables_after)
            student_cols = {c['name'] for c in inspect(conn).get_columns('students')}
            self.assertIn('rgpd_informed_at', student_cols)

        sid = self.client.post('/api/students', json={'name': 'Ruiz, Carlos'}, headers=self._headers()).get_json()['student']['id']
        ex_res = self.client.post('/api/exams', json={
            'studentId': sid,
            'date': '2026-12-06',
            'zone': 'Circuito Norte',
            'faults': [
                {'faultId': 1, 'tipo': 'L', 'note': 'Espejo interior'},
                {'faultId': 6, 'tipo': 'E', 'note': 'Bordillo'},
            ],
            'timers': {'exam': {'elapsedMs': 42000, 'running': False}},
            'status': 'finalized',
        }, headers=self._headers())
        self.assertEqual(ex_res.status_code, 201)
        eid = ex_res.get_json()['exam']['id']
        self.assertEqual(ex_res.get_json()['exam']['evaluatorUserId'], self.admin_id)

        with get_connection(self.db_path) as conn:
            exam_row = conn.execute(
                text(
                    'SELECT evaluator_user_id, result, leves_count, deficientes_count, '
                    'eliminatorias_count, total_faults, exam_duration_ms FROM exams WHERE id = :id'
                ),
                {'id': eid},
            ).mappings().fetchone()
            fault_rows = conn.execute(
                text(
                    'SELECT position, catalog_fault_id, fault_code, severity, note '
                    'FROM exam_faults WHERE exam_id = :eid ORDER BY position ASC'
                ),
                {'eid': eid},
            ).mappings().fetchall()

        self.assertEqual(exam_row['evaluator_user_id'], self.admin_id)
        self.assertEqual(exam_row['result'], 'NO APTO')
        self.assertEqual(exam_row['leves_count'], 1)
        self.assertEqual(exam_row['deficientes_count'], 0)
        self.assertEqual(exam_row['eliminatorias_count'], 1)
        self.assertEqual(exam_row['total_faults'], 2)
        self.assertEqual(exam_row['exam_duration_ms'], 42000)

        self.assertEqual(len(fault_rows), 2)
        self.assertEqual(fault_rows[0]['position'], 0)
        self.assertEqual(fault_rows[0]['catalog_fault_id'], 1)
        self.assertEqual(fault_rows[0]['fault_code'], '01.01')
        self.assertEqual(fault_rows[0]['severity'], 'L')
        self.assertEqual(fault_rows[0]['note'], 'Espejo interior')
        self.assertEqual(fault_rows[1]['severity'], 'E')

        # Actualizar faltas reemplaza exam_faults y recalcula resumen
        upd = self.client.put(f'/api/exams/{eid}', json={
            'faults': [{'faultId': 2, 'tipo': 'L'}],
        }, headers=self._headers())
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.get_json()['exam']['evaluation']['result'], 'APTO')

        with get_connection(self.db_path) as conn:
            after_upd = conn.execute(
                text('SELECT catalog_fault_id FROM exam_faults WHERE exam_id = :eid'),
                {'eid': eid},
            ).mappings().fetchall()
            self.assertEqual([r['catalog_fault_id'] for r in after_upd], [2])

        # Borrar alumno elimina en cascada examenes y exam_faults
        self.assertEqual(self.client.delete(f'/api/students/{sid}', headers=self._headers()).status_code, 200)
        with get_connection(self.db_path) as conn:
            rem = conn.execute(
                text('SELECT COUNT(*) AS cnt FROM exam_faults WHERE exam_id = :eid'),
                {'eid': eid},
            ).mappings().fetchone()
            self.assertEqual(rem['cnt'], 0)

    def test_legacy_sqlite_migration_backfills_exam_faults(self):
        legacy_db = str(self.root_tmp / 'legacy.db')
        raw_conn = sqlite3.connect(legacy_db)
        try:
            raw_conn.executescript(
                '''
                CREATE TABLE students (
                    id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '',
                    email TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
                );
                CREATE TABLE exams (
                    id TEXT PRIMARY KEY, student_id TEXT NOT NULL, student_name TEXT NOT NULL DEFAULT '',
                    date TEXT NOT NULL, zone TEXT NOT NULL DEFAULT '', teacher TEXT NOT NULL DEFAULT '',
                    vehicle TEXT NOT NULL DEFAULT '', general_notes TEXT NOT NULL DEFAULT '',
                    faults_json TEXT NOT NULL DEFAULT '[]', timers_json TEXT NOT NULL DEFAULT '{}',
                    status TEXT NOT NULL DEFAULT 'draft', created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
                    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
                );
                CREATE TABLE users (
                    id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
                    password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'teacher',
                    active INTEGER NOT NULL DEFAULT 1, token_version INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
                );
                CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL);
                '''
            )
            raw_conn.execute(
                "INSERT INTO students VALUES ('stu_old_1', 'Alumno Antiguo', '', '', '', '2026-01-01T10:00:00Z', '2026-01-01T10:00:00Z')"
            )
            raw_conn.execute(
                'INSERT INTO exams VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                (
                    'sim_old_1', 'stu_old_1', 'Alumno Antiguo', '2026-02-01', 'Centro', '', '', '',
                    json.dumps([{'faultId': 6, 'tipo': 'E', 'note': 'Antigua E'}]),
                    json.dumps({'exam': {'elapsedMs': 18000, 'running': False}}),
                    'finalized', '2026-02-01T10:00:00Z', '2026-02-01T10:30:00Z',
                ),
            )
            raw_conn.execute(
                'INSERT INTO exams VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                (
                    'sim_old_2', 'stu_old_1', 'Alumno Antiguo', '2026-02-02', 'Norte', '', '', '',
                    json.dumps([{'faultId': 1, 'tipo': 'L'}, {'faultId': 2, 'tipo': 'L'}]),
                    json.dumps({'exam': {'elapsedMs': 9000, 'running': False}}),
                    'finalized', '2026-02-02T10:00:00Z', '2026-02-02T10:30:00Z',
                ),
            )
            raw_conn.commit()
        finally:
            raw_conn.close()

        try:
            applied = init_db(legacy_db)
            self.assertEqual(applied, [entry[0] for entry in MIGRATIONS])

            with get_connection(legacy_db) as conn:
                ex1 = conn.execute(
                    text('SELECT result, eliminatorias_count, exam_duration_ms FROM exams WHERE id = :id'),
                    {'id': 'sim_old_1'},
                ).mappings().fetchone()
                ex2 = conn.execute(
                    text('SELECT result, leves_count, total_faults FROM exams WHERE id = :id'),
                    {'id': 'sim_old_2'},
                ).mappings().fetchone()
                fault_cnt = conn.execute(
                    text('SELECT COUNT(*) AS cnt FROM exam_faults')
                ).mappings().fetchone()

            self.assertEqual(ex1['result'], 'NO APTO')
            self.assertEqual(ex1['eliminatorias_count'], 1)
            self.assertEqual(ex1['exam_duration_ms'], 18000)
            self.assertEqual(ex2['result'], 'APTO')
            self.assertEqual(ex2['leves_count'], 2)
            self.assertEqual(ex2['total_faults'], 2)
            self.assertEqual(fault_cnt['cnt'], 3)
        finally:
            dispose_engine(legacy_db)

    def test_mysql_ddl_generation_is_valid(self):
        ddl_m1 = '\n'.join(m001_initial_schema.get_ddl_statements('mysql'))
        ddl_m2 = '\n'.join(m002_normalize_exam_faults.get_ddl_statements('mysql'))
        ddl_m4 = '\n'.join(m004_add_student_rgpd.get_ddl_statements('mysql'))
        combined = ddl_m1 + '\n' + ddl_m2 + '\n' + ddl_m4

        self.assertIn('ENGINE=InnoDB', ddl_m1)
        self.assertIn('utf8mb4', ddl_m1)
        self.assertIn('setting_key VARCHAR(120) PRIMARY KEY', ddl_m1)
        self.assertIn('AUTO_INCREMENT PRIMARY KEY', ddl_m2)
        self.assertIn('ENGINE=InnoDB', ddl_m2)
        self.assertIn('rgpd_informed_at', ddl_m4)
        # MySQL 8 rechaza DEFAULT en columnas TEXT
        self.assertNotIn('TEXT NOT NULL DEFAULT', combined)

    def test_cve_hardening_versions_ads_origin_and_rate_limiter(self):
        def _ver_tuple(name):
            return tuple(int(part) for part in pkg_version(name).split('.')[:3] if part.isdigit())

        self.assertGreaterEqual(_ver_tuple('flask'), (3, 1, 3))
        self.assertGreaterEqual(_ver_tuple('werkzeug'), (3, 1, 9))

        # Bloqueo preventivo de nombres de dispositivo Windows, NTFS ADS y dotfiles (CVE-2026-102598 / CVE-2026-27199)
        for bad_path in ('/NUL:', '/CON', '/assets/aux.txt', '/assets/app-test123.js:Zone.Identifier', '/.env', '/.git/config'):
            with self.client.get(bad_path) as resp:
                self.assertEqual(resp.status_code, 403, f'{bad_path} debe devolver 403')

        # Validación estricta de Origin / Sec-Fetch-Site incluso en rutas públicas de auth
        attacker = self.app.test_client()
        r_cross_origin = attacker.post(
            '/api/auth/login',
            json={'username': 'admin', 'password': 'ClaveMaestra!2026'},
            headers={'Origin': 'https://evil.example'},
        )
        self.assertEqual(r_cross_origin.status_code, 403)
        self.assertEqual(r_cross_origin.get_json()['code'], 'ORIGIN_FORBIDDEN')

        r_cross_site = attacker.post(
            '/api/auth/login',
            json={'username': 'admin', 'password': 'ClaveMaestra!2026'},
            headers={'Sec-Fetch-Site': 'cross-site'},
        )
        self.assertEqual(r_cross_site.status_code, 403)
        self.assertEqual(r_cross_site.get_json()['code'], 'ORIGIN_FORBIDDEN')

        # Mismo origen válido no debe bloquearse por ORIGIN_FORBIDDEN
        r_same_origin = attacker.post(
            '/api/auth/login',
            json={'username': 'admin', 'password': 'ClaveMaestra!2026'},
            headers={'Origin': 'http://localhost', 'Sec-Fetch-Site': 'same-origin'},
        )
        self.assertEqual(r_same_origin.status_code, 200)
        self.assertTrue(r_same_origin.get_json()['requires2fa'])

        # LoginRateLimiter acota entradas en memoria frente a ataques distribuidos
        limiter = LoginRateLimiter(max_tracked_keys=5)
        for i in range(12):
            limiter.record_failure(f'198.51.100.{i}', f'user{i}')
        self.assertLessEqual(len(limiter._ip_hits), 5)
        self.assertLessEqual(len(limiter._user_ip_hits), 5)

    def test_dotenv_loader_and_safe_db_description(self):
        env_file = self.root_tmp / '.env.test'
        env_file.write_text(
            '# Comentario\n'
            'TEST_PDA_KEY="valor con espacios"\n'
            'TEST_PDA_EXISTING=nuevo_valor\n',
            encoding='utf-8',
        )
        old_existing = os.environ.get('TEST_PDA_EXISTING')
        old_new = os.environ.get('TEST_PDA_KEY')
        os.environ['TEST_PDA_EXISTING'] = 'previo'
        os.environ.pop('TEST_PDA_KEY', None)
        try:
            load_dotenv_file(env_file)
            self.assertEqual(os.environ.get('TEST_PDA_KEY'), 'valor con espacios')
            self.assertEqual(os.environ.get('TEST_PDA_EXISTING'), 'previo')
        finally:
            if old_existing is None:
                os.environ.pop('TEST_PDA_EXISTING', None)
            else:
                os.environ['TEST_PDA_EXISTING'] = old_existing
            if old_new is None:
                os.environ.pop('TEST_PDA_KEY', None)
            else:
                os.environ['TEST_PDA_KEY'] = old_new

        desc = describe_database_target('mysql+pymysql://simulador:ClaveSecreta123@127.0.0.1:3306/simulador_pda?charset=utf8mb4')
        self.assertEqual(desc, 'mysql (127.0.0.1:3306/simulador_pda)')
        self.assertNotIn('ClaveSecreta123', desc)

    def test_totp_2fa_login_replay_recovery_and_reset(self):
        ddl_m3 = '\n'.join(m003_add_user_totp.get_ddl_statements('mysql'))
        self.assertIn('totp_secret', ddl_m3)
        self.assertIn('recovery_codes_json TEXT NULL', ddl_m3)

        # Crear profesor con contraseña robusta y completar enrolamiento inicial 2FA
        self.client.post('/api/users', json={
            'username': 'profe.ana',
            'displayName': 'Ana Torres',
            'password': 'TorresSegura!2026',
            'role': 'teacher',
        }, headers=self._headers())

        c1 = self.app.test_client()
        l1 = c1.post('/api/auth/login', json={'username': 'profe.ana', 'password': 'TorresSegura!2026'}).get_json()
        self.assertEqual(l1['mode'], 'enroll')
        secret = l1['setup']['manualKey'].replace(' ', '')
        step_now = int(time.time() // 30)
        code_now = compute_totp(secret, step_now)

        v1 = c1.post('/api/auth/2fa/verify', json={'code': code_now})
        self.assertEqual(v1.status_code, 200)
        rec_codes = v1.get_json()['recoveryCodes']
        self.assertEqual(len(rec_codes), 6)

        # Reutilizar exactamente el mismo código TOTP del mismo step (replay) debe fallar
        c2 = self.app.test_client()
        l2 = c2.post('/api/auth/login', json={'username': 'profe.ana', 'password': 'TorresSegura!2026'}).get_json()
        self.assertEqual(l2['mode'], 'verify')
        replay_res = c2.post('/api/auth/2fa/verify', json={'code': code_now})
        self.assertEqual(replay_res.status_code, 401)
        self.assertEqual(replay_res.get_json()['code'], 'INVALID_2FA_CODE')

        # Verificar con un código futuro (+1 step = +30s dentro de ventana) funciona
        next_code = compute_totp(secret, step_now + 1)
        v2 = c2.post('/api/auth/2fa/verify', json={'code': next_code})
        self.assertEqual(v2.status_code, 200)
        self.assertTrue(v2.get_json()['authenticated'])

        # Código de recuperación funciona una sola vez y luego deja de valer
        c3 = self.app.test_client()
        c3.post('/api/auth/login', json={'username': 'profe.ana', 'password': 'TorresSegura!2026'})
        rec_ok = c3.post('/api/auth/2fa/verify', json={'code': rec_codes[0], 'useRecovery': True})
        self.assertEqual(rec_ok.status_code, 200)
        self.assertTrue(rec_ok.get_json()['usedRecoveryCode'])
        self.assertEqual(rec_ok.get_json()['remainingRecoveryCodes'], 5)

        c4 = self.app.test_client()
        c4.post('/api/auth/login', json={'username': 'profe.ana', 'password': 'TorresSegura!2026'})
        rec_reuse = c4.post('/api/auth/2fa/verify', json={'code': rec_codes[0], 'useRecovery': True})
        self.assertEqual(rec_reuse.status_code, 401)
        self.assertEqual(rec_reuse.get_json()['code'], 'INVALID_RECOVERY_CODE')

        # Admin reinicia 2FA del usuario -> vuelve a pedir enroll con QR nuevo y revoca sesiones
        users_list = self.client.get('/api/users').get_json()['users']
        ana = next(u for u in users_list if u['username'] == 'profe.ana')
        rst = self.client.put(f"/api/users/{ana['id']}", json={'reset2fa': True}, headers=self._headers())
        self.assertEqual(rst.status_code, 200)
        self.assertFalse(rst.get_json()['user']['totpEnabled'])
        self.assertEqual(c3.get('/api/students').status_code, 401)

        c5 = self.app.test_client()
        l5 = c5.post('/api/auth/login', json={'username': 'profe.ana', 'password': 'TorresSegura!2026'}).get_json()
        self.assertEqual(l5['mode'], 'enroll')
        self.assertNotEqual(l5['setup']['manualKey'].replace(' ', ''), secret)

    def test_password_policy_and_strict_field_formats(self):
        # Política de contraseñas
        for bad_pwd in ('Abc1234', 'Abcdefgh1', 'abcdef1!', 'ABCDEF1!', 'Abcdef 1!', 'profe.dos!A1'):
            r = self.client.post('/api/users', json={
                'username': 'profe.dos',
                'displayName': 'Profesor Dos',
                'password': bad_pwd,
                'role': 'teacher',
            }, headers=self._headers())
            self.assertEqual(r.status_code, 400, f'Contraseña débil debe rechazarse: {bad_pwd}')

        # Formatos estrictos de alumno (teléfono solo dígitos 9-15, nombre sin números, email válido)
        bad_students = [
            {'name': 'Juan 123', 'phone': '600112233'},
            {'name': 'Pérez, Juan', 'phone': '600abc123'},
            {'name': 'Pérez, Juan', 'phone': '12345'},
            {'name': 'Pérez, Juan', 'phone': '600112233', 'email': 'correo-invalido'},
        ]
        for payload in bad_students:
            r = self.client.post('/api/students', json=payload, headers=self._headers())
            self.assertEqual(r.status_code, 400, f'Alumno inválido debe rechazarse: {payload}')

        # Formatos estrictos en examen (profesor sin números, fecha real, matrícula válida)
        sid = self.client.post('/api/students', json={'name': 'Vidal, Marta', 'phone': '611223344'}, headers=self._headers()).get_json()['student']['id']
        for bad_exam in (
            {'studentId': sid, 'date': '2026-02-30'},
            {'studentId': sid, 'date': '2026-12-07', 'teacher': 'Profe 99'},
            {'studentId': sid, 'date': '2026-12-07', 'vehicle': 'X'},
        ):
            r = self.client.post('/api/exams', json=bad_exam, headers=self._headers())
            self.assertEqual(r.status_code, 400, f'Examen inválido debe rechazarse: {bad_exam}')

    def test_rgpd_legal_cookies_retention_and_hardening(self):
        # /api/legal accesible antes de iniciar sesión (para mostrar aviso legal/cookies en login)
        anon = self.app.test_client()
        legal_res = anon.get('/api/legal')
        self.assertEqual(legal_res.status_code, 200)
        legal_json = legal_res.get_json()
        self.assertFalse(legal_json['thirdPartyCookies'])
        self.assertTrue(any(c['name'] == 'pda_session' for c in legal_json['cookies']))

        # Cabeceras anti-indexación, políticas cross-domain y bloqueo de archivos sensibles
        self.assertEqual(legal_res.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive')
        self.assertEqual(legal_res.headers.get('X-Permitted-Cross-Domain-Policies'), 'none')
        for hidden_path in ('/app.py', '/backend/config.py', '/assets/app.js.map', '/schema.sql', '/.env', '/.git/config'):
            with anon.get(hidden_path) as resp:
                self.assertEqual(resp.status_code, 403, f'{hidden_path} debe devolver 403')

        # Admin actualiza configuración legal en settings
        upd_legal = self.client.put('/api/legal', json={
            'entityName': 'Autoescuela Prueba S.L.',
            'nif': 'B12345678',
            'address': 'Calle Mayor 1, Madrid',
            'email': 'privacidad@autoescuela.es',
            'dpoContact': 'dpo@autoescuela.es',
            'retentionMonths': 12,
        }, headers=self._headers())
        self.assertEqual(upd_legal.status_code, 200)
        self.assertEqual(anon.get('/api/legal').get_json()['legal']['entityName'], 'Autoescuela Prueba S.L.')

        # Alta de alumno con confirmación RGPD y portabilidad
        stu_res = self.client.post('/api/students', json={
            'name': 'Navarro, Lucía',
            'phone': '622334455',
            'rgpdInformed': True,
        }, headers=self._headers())
        self.assertEqual(stu_res.status_code, 201)
        stu = stu_res.get_json()['student']
        self.assertTrue(stu['rgpdInformedAt'])

        exp_json = self.client.get(f"/api/students/{stu['id']}/export").get_json()
        self.assertIn('RGPD', exp_json['rgpdNotice'])

        # Retención RGPD: insertar alumno antiguo vencido y comprobar que purge-expired lo elimina manteniendo al reciente
        old_res = self.client.post('/api/students', json={
            'name': 'Antiguo, Expediente',
            'createdAt': '2020-01-01T10:00:00.000Z',
            'updatedAt': '2020-01-01T10:00:00.000Z',
        }, headers=self._headers())
        self.assertEqual(old_res.status_code, 201)
        old_id = old_res.get_json()['student']['id']

        summary = self.client.get('/api/rgpd/retention').get_json()
        self.assertEqual(summary['expiredStudentsCount'], 1)
        self.assertEqual(summary['totalStudentsCount'], 2)

        purged = self.client.post('/api/rgpd/purge-expired', json={}, headers=self._headers()).get_json()
        self.assertEqual(purged['purgedStudents'], 1)
        self.assertEqual(self.client.get(f'/api/students/{old_id}').status_code, 404)
        self.assertEqual(self.client.get(f"/api/students/{stu['id']}").status_code, 200)

        # Cookie de sesión usa nombre personalizado pda_session (o __Host-pda_session si COOKIE_SECURE=True) + SameSite=Strict
        login_res = anon.post('/api/auth/login', json={'username': 'admin', 'password': 'ClaveMaestra!2026'})
        self.assertEqual(login_res.status_code, 200)
        set_cookie = login_res.headers.get('Set-Cookie', '')
        self.assertIn('pda_session=', set_cookie)
        self.assertIn('HttpOnly', set_cookie)
        self.assertIn('SameSite=Strict', set_cookie)

        sec_db = str(self.root_tmp / 'secure_cookie.db')
        sec_app = create_app({
            'TESTING': True,
            'DB_PATH': sec_db,
            'DIST_DIR': str(self.dist_dir),
            'SESSION_COOKIE_SECURE': True,
        })
        try:
            self.assertEqual(sec_app.config['SESSION_COOKIE_NAME'], '__Host-pda_session')
        finally:
            dispose_engine(sec_db)

    def test_presets_vehicles_zones_and_frequent_faults(self):
        legal_json = self.client.get('/api/legal').get_json()
        self.assertTrue(any(c['name'] == 'simulador_pda_theme' for c in legal_json['cookies']))

        # Presets por defecto disponibles para cualquier usuario autenticado
        init_presets = self.client.get('/api/presets').get_json()
        self.assertEqual(len(init_presets['frequentFaultIds']), 8)

        # Profesor puede leer /api/presets pero NO sobrescribirlos (solo admin)
        self.client.post('/api/users', json={
            'username': 'profe.paco',
            'displayName': 'Paco Ruiz',
            'password': 'PacoSegura!2026',
            'role': 'teacher',
        }, headers=self._headers())
        tc = self.app.test_client()
        l_res = tc.post('/api/auth/login', json={'username': 'profe.paco', 'password': 'PacoSegura!2026'}).get_json()
        t_code = compute_totp(l_res['setup']['manualKey'].replace(' ', ''), int(time.time() // 30))
        t_csrf = tc.post('/api/auth/2fa/verify', json={'code': t_code}).get_json()['csrfToken']

        self.assertEqual(tc.get('/api/presets').status_code, 200)
        self.assertEqual(
            tc.put('/api/presets', json={'vehicles': ['1234-MNP'], 'zones': ['Centro']}, headers={'X-CSRF-Token': t_csrf}).status_code,
            403,
        )

        # Validación de vehículo en PUT /api/presets
        bad_put = self.client.put('/api/presets', json={'vehicles': ['!'], 'zones': []}, headers=self._headers())
        self.assertEqual(bad_put.status_code, 400)

        # Admin guarda vehículos y zonas fijas
        ok_put = self.client.put('/api/presets', json={
            'vehicles': ['1234-mnp', '5678-klm'],
            'zones': ['Centro Exámenes', 'Glorietas Norte'],
        }, headers=self._headers())
        self.assertEqual(ok_put.status_code, 200)
        saved_json = ok_put.get_json()
        self.assertEqual(saved_json['savedVehicles'], ['1234-MNP', '5678-KLM'])
        self.assertEqual(saved_json['savedZones'], ['Centro Exámenes', 'Glorietas Norte'])

        # Al registrar exámenes con faltas repetidas y nuevas zonas/vehículos, se actualizan sugerencias dinámicas
        sid = self.client.post('/api/students', json={'name': 'Gómez, Sara'}, headers=self._headers()).get_json()['student']['id']
        self.client.post('/api/exams', json={
            'studentId': sid,
            'date': '2026-12-10',
            'zone': 'Polígono Sur',
            'vehicle': '9999-XYZ',
            'faults': [
                {'faultId': 75, 'tipo': 'D'},
                {'faultId': 75, 'tipo': 'D'},
                {'faultId': 75, 'tipo': 'D'},
            ],
            'status': 'finalized',
        }, headers=self._headers())

        updated_presets = tc.get('/api/presets').get_json()
        self.assertIn('9999-XYZ', updated_presets['vehicles'])
        self.assertIn('Polígono Sur', updated_presets['zones'])
        self.assertEqual(updated_presets['frequentFaultIds'][0], 75)


if __name__ == '__main__':
    unittest.main()
