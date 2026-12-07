import os
from pathlib import Path
import tempfile
import unittest

from backend import create_app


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
        })
        self.client = self.app.test_client()

    def tearDown(self):
        self.tmp.cleanup()

    def test_health_and_catalog(self):
        res_health = self.client.get('/health')
        self.assertEqual(res_health.status_code, 200)
        self.assertEqual(res_health.get_json(), {'status': 'ok', 'database': 'ok'})

        res_cat = self.client.get('/api/catalog')
        self.assertEqual(res_cat.status_code, 200)
        cat = res_cat.get_json()
        self.assertEqual(len(cat['items']), 213)
        self.assertGreaterEqual(len(cat['blocks']), 15)
        self.assertEqual(cat['items'][0]['code'], '01.01')

    def test_student_crud_and_sync_name(self):
        # Rechazar nombre vacío
        bad = self.client.post('/api/students', json={'name': '   '})
        self.assertEqual(bad.status_code, 400)

        # Crear alumno
        res = self.client.post('/api/students', json={
            'name': 'García López, María',
            'phone': '600112233',
            'email': 'maria@test.es',
            'notes': 'Mañanas'
        })
        self.assertEqual(res.status_code, 201)
        student = res.get_json()['student']
        sid = student['id']

        # Crear examen asociado
        ex_res = self.client.post('/api/exams', json={
            'studentId': sid,
            'date': '2026-12-01',
            'zone': 'Ruta 1',
            'faults': [{'faultId': 1, 'tipo': 'L'}],
        })
        self.assertEqual(ex_res.status_code, 201)

        # Rechazar actualización con nombre vacío
        bad_upd = self.client.put(f'/api/students/{sid}', json={'name': ''})
        self.assertEqual(bad_upd.status_code, 400)

        # Actualizar nombre y comprobar sincronización en exams (Bug #6)
        ok_upd = self.client.put(f'/api/students/{sid}', json={'name': 'García López, Ana'})
        self.assertEqual(ok_upd.status_code, 200)
        detail = self.client.get(f'/api/students/{sid}').get_json()
        self.assertEqual(detail['student']['name'], 'García López, Ana')
        self.assertEqual(detail['exams'][0]['studentName'], 'García López, Ana')

        # Borrado en cascada
        del_res = self.client.delete(f'/api/students/{sid}')
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(self.client.get(f'/api/students/{sid}').status_code, 404)
        self.assertEqual(self.client.get('/api/exams').get_json()['exams'], [])

    def test_exam_ordering_evaluation_and_timer_consistency(self):
        sid = self.client.post('/api/students', json={'name': 'Pérez, Juan'}).get_json()['student']['id']

        # Crear examen antiguo y luego examen reciente
        old_ex = self.client.post('/api/exams', json={
            'studentId': sid,
            'date': '2026-10-01',
            'zone': 'Antiguo',
            'faults': [{'faultId': 1, 'tipo': 'L'}],
            'status': 'finalized',
        }).get_json()['exam']

        new_ex = self.client.post('/api/exams', json={
            'studentId': sid,
            'date': '2026-12-05',
            'zone': 'Reciente',
            'faults': [{'faultId': 6, 'tipo': 'E'}],
            'timers': {'exam': {'elapsedMs': 12000, 'running': True, 'startedAt': 1700000000000}},
            'status': 'draft',
        }).get_json()['exam']

        self.assertEqual(new_ex['evaluation']['result'], 'NO APTO')
        self.assertTrue(new_ex['evaluation']['noApto'])

        # Editar examen antiguo NO debe reordenarlo por encima del reciente (Bug #4)
        self.client.put(f"/api/exams/{old_ex['id']}", json={'zone': 'Antiguo editado'})
        exams = self.client.get(f'/api/students/{sid}').get_json()['exams']
        self.assertEqual([e['id'] for e in exams], [new_ex['id'], old_ex['id']])

        # Finalizar debe detener cronómetros activos (Bug #2)
        fin = self.client.post(f"/api/exams/{new_ex['id']}/finalize", json={}).get_json()['exam']
        self.assertEqual(fin['status'], 'finalized')
        self.assertFalse(fin['timers']['exam']['running'])
        self.assertIsNone(fin['timers']['exam']['startedAt'])

        # Si se envía un timer corriendo sin finalizar explícitamente, vuelve a draft
        restarted = self.client.put(f"/api/exams/{new_ex['id']}", json={
            'timers': {'exam': {'elapsedMs': 15000, 'running': True, 'startedAt': 1700000005000}},
        }).get_json()['exam']
        self.assertEqual(restarted['status'], 'draft')
        self.assertTrue(restarted['timers']['exam']['running'])

        # Si se envía status='finalized' con timer corriendo, pausa el timer (nunca finalized + running)
        forced_fin = self.client.put(f"/api/exams/{new_ex['id']}", json={
            'status': 'finalized',
            'timers': {'exam': {'elapsedMs': 16000, 'running': True, 'startedAt': 1700000008000}},
        }).get_json()['exam']
        self.assertEqual(forced_fin['status'], 'finalized')
        self.assertFalse(forced_fin['timers']['exam']['running'])

    def test_backup_export_and_import_single_or_full(self):
        sid = self.client.post('/api/students', json={'name': 'López, Elena'}).get_json()['student']['id']
        self.client.post('/api/exams', json={'studentId': sid, 'date': '2026-11-10', 'faults': []})

        exported = self.client.get('/api/backup/export').get_json()
        self.assertEqual(len(exported['students']), 1)
        self.assertEqual(len(exported['simulations']), 1)

        # Reimportar backup completo no debe duplicar alumno
        imp_full = self.client.post('/api/backup/import', json=exported)
        self.assertEqual(imp_full.status_code, 200)
        self.assertEqual(len(self.client.get('/api/students').get_json()['students']), 1)

        # Importar un examen individual (Bug #5)
        single_exam = {
            'id': 'sim_individual_01',
            'studentName': 'López, Elena',
            'date': '2026-11-15',
            'faults': [{'faultId': 2, 'tipo': 'L'}],
            'status': 'finalized',
        }
        imp_single = self.client.post('/api/backup/import', json=single_exam)
        self.assertEqual(imp_single.status_code, 200)
        self.assertEqual(imp_single.get_json()['importedExams'], 1)
        # Reconcilió con el alumno existente sin duplicar
        students = self.client.get('/api/students').get_json()['students']
        self.assertEqual(len(students), 1)
        self.assertEqual(students[0]['examCount'], 2)

    def test_web_routes_cache_headers_and_security(self):
        # Bug #1: verificar cabeceras reales de web_routes
        with self.client.get('/') as r_index:
            self.assertEqual(r_index.status_code, 200)
            self.assertEqual(r_index.headers.get('Cache-Control'), 'no-cache, no-store, must-revalidate')

        with self.client.get('/sw.js') as r_sw:
            self.assertEqual(r_sw.status_code, 200)
            self.assertEqual(r_sw.headers.get('Cache-Control'), 'no-cache, no-store, must-revalidate')

        with self.client.get('/assets/app-test123.js') as r_asset:
            self.assertEqual(r_asset.status_code, 200)
            self.assertEqual(r_asset.headers.get('Cache-Control'), 'public, max-age=31536000, immutable')

        # SPA fallback para rutas sin extensión
        with self.client.get('/ruta-desconocida') as r_spa:
            self.assertEqual(r_spa.status_code, 200)
            self.assertIn(b'OK', r_spa.data)

        # 404 real para assets inexistentes
        with self.client.get('/assets/no-existe.js') as r_missing:
            self.assertEqual(r_missing.status_code, 404)

        # Traversal bloqueado
        with self.client.get('/..%2Fapp.py') as r_trav:
            self.assertIn(r_trav.status_code, (403, 404))


if __name__ == '__main__':
    unittest.main()
