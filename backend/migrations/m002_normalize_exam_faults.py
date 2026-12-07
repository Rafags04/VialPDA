import json
from typing import List
from sqlalchemy import inspect, text

from backend.models.catalog_model import get_catalog_by_id
from backend.models.rules import evaluate_simulation


def get_ddl_statements(dialect: str) -> List[str]:
    is_mysql = dialect == 'mysql'
    table_opts = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' if is_mysql else ''
    id_col = 'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY' if is_mysql else 'INTEGER PRIMARY KEY AUTOINCREMENT'
    int_type = 'INT' if is_mysql else 'INTEGER'

    return [
        f'''
        CREATE TABLE IF NOT EXISTS exam_faults (
            id {id_col},
            exam_id VARCHAR(64) NOT NULL,
            position {int_type} NOT NULL DEFAULT 0,
            fault_uid VARCHAR(64) NOT NULL,
            catalog_fault_id {int_type} NULL,
            fault_code VARCHAR(20) NOT NULL DEFAULT '',
            block_name VARCHAR(160) NOT NULL DEFAULT 'General',
            severity VARCHAR(4) NOT NULL DEFAULT 'L',
            nivel VARCHAR(40) NOT NULL DEFAULT '',
            fault_text VARCHAR(400) NOT NULL DEFAULT '',
            fault_obs TEXT NOT NULL,
            note TEXT NOT NULL,
            created_at VARCHAR(40) NOT NULL,
            CONSTRAINT fk_exam_faults_exam FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE
        ){table_opts}
        '''.strip()
    ]


def _extract_exam_duration_ms(timers_raw: str) -> int:
    try:
        timers = json.loads(timers_raw or '{}')
    except (TypeError, ValueError):
        return 0
    if not isinstance(timers, dict):
        return 0
    exam_timer = timers.get('exam')
    if not isinstance(exam_timer, dict):
        return 0
    try:
        val = int(float(exam_timer.get('elapsedMs', 0)))
        return max(0, val)
    except (TypeError, ValueError):
        return 0


def _backfill_legacy_faults(conn) -> None:
    rows = conn.execute(
        text('SELECT id, faults_json, timers_json, created_at FROM exams')
    ).mappings().fetchall()
    if not rows:
        return

    existing_fault_exams = {
        r['exam_id']
        for r in conn.execute(text('SELECT DISTINCT exam_id FROM exam_faults')).mappings().fetchall()
    }
    catalog_by_id = get_catalog_by_id()

    for row in rows:
        exam_id = row['id']
        try:
            raw_faults = json.loads(row['faults_json'] or '[]')
        except (TypeError, ValueError):
            raw_faults = []
        if not isinstance(raw_faults, list):
            raw_faults = []

        # Importación perezosa para evitar ciclos con exam_model
        from backend.models.exam_model import sanitize_faults

        faults = sanitize_faults(raw_faults, catalog_by_id=catalog_by_id)
        ev = evaluate_simulation(faults)
        duration_ms = _extract_exam_duration_ms(row['timers_json'])

        if exam_id not in existing_fault_exams:
            for pos, fault in enumerate(faults):
                snap = fault.get('snapshot') or {}
                cat_id = fault.get('faultId')
                cat_item = catalog_by_id.get(cat_id) if cat_id is not None else None
                fault_code = str(snap.get('code') or (cat_item or {}).get('code') or '')[:20]
                conn.execute(
                    text(
                        '''
                        INSERT INTO exam_faults (
                            exam_id, position, fault_uid, catalog_fault_id, fault_code,
                            block_name, severity, nivel, fault_text, fault_obs, note, created_at
                        )
                        VALUES (
                            :exam_id, :position, :fault_uid, :catalog_fault_id, :fault_code,
                            :block_name, :severity, :nivel, :fault_text, :fault_obs, :note, :created_at
                        )
                        '''
                    ),
                    {
                        'exam_id': exam_id,
                        'position': pos,
                        'fault_uid': fault['uid'],
                        'catalog_fault_id': cat_id,
                        'fault_code': fault_code,
                        'block_name': snap.get('bloque', 'General')[:160],
                        'severity': fault.get('tipo', 'L')[:4],
                        'nivel': snap.get('nivel', '')[:40],
                        'fault_text': snap.get('falta', 'Falta registrada')[:400],
                        'fault_obs': snap.get('obs', ''),
                        'note': fault.get('note', ''),
                        'created_at': fault.get('createdAt') or row['created_at'],
                    },
                )

        conn.execute(
            text(
                '''
                UPDATE exams
                SET result = :result,
                    leves_count = :leves_count,
                    deficientes_count = :deficientes_count,
                    eliminatorias_count = :eliminatorias_count,
                    total_faults = :total_faults,
                    exam_duration_ms = :exam_duration_ms
                WHERE id = :exam_id
                '''
            ),
            {
                'exam_id': exam_id,
                'result': ev['result'],
                'leves_count': ev['L'],
                'deficientes_count': ev['D'],
                'eliminatorias_count': ev['E'],
                'total_faults': ev['total'],
                'exam_duration_ms': duration_ms,
            },
        )


def upgrade(conn, dialect: str) -> None:
    is_mysql = dialect == 'mysql'
    int_type = 'INT' if is_mysql else 'INTEGER'
    bigint_type = 'BIGINT' if is_mysql else 'INTEGER'

    inspector = inspect(conn)
    existing_cols = {col['name'] for col in inspector.get_columns('exams')}

    columns_to_add = [
        ('evaluator_user_id', 'VARCHAR(64) NULL'),
        ('result', "VARCHAR(20) NOT NULL DEFAULT 'APTO'"),
        ('leves_count', f'{int_type} NOT NULL DEFAULT 0'),
        ('deficientes_count', f'{int_type} NOT NULL DEFAULT 0'),
        ('eliminatorias_count', f'{int_type} NOT NULL DEFAULT 0'),
        ('total_faults', f'{int_type} NOT NULL DEFAULT 0'),
        ('exam_duration_ms', f'{bigint_type} NOT NULL DEFAULT 0'),
    ]
    for col_name, col_def in columns_to_add:
        if col_name not in existing_cols:
            conn.execute(text(f'ALTER TABLE exams ADD COLUMN {col_name} {col_def}'))

    exam_indexes = {idx['name'] for idx in inspect(conn).get_indexes('exams') if idx.get('name')}
    if 'idx_exams_evaluator' not in exam_indexes:
        conn.execute(text('CREATE INDEX idx_exams_evaluator ON exams (evaluator_user_id)'))

    if is_mysql:
        fks = inspect(conn).get_foreign_keys('exams')
        has_eval_fk = any(
            fk.get('referred_table') == 'users' or fk.get('name') == 'fk_exams_evaluator'
            for fk in fks
        )
        if not has_eval_fk:
            conn.execute(
                text(
                    'ALTER TABLE exams ADD CONSTRAINT fk_exams_evaluator '
                    'FOREIGN KEY (evaluator_user_id) REFERENCES users(id) ON DELETE SET NULL'
                )
            )

    for stmt in get_ddl_statements(dialect):
        conn.execute(text(stmt))

    fault_indexes = {idx['name'] for idx in inspect(conn).get_indexes('exam_faults') if idx.get('name')}
    if 'idx_exam_faults_exam_pos' not in fault_indexes:
        conn.execute(text('CREATE INDEX idx_exam_faults_exam_pos ON exam_faults (exam_id, position, id)'))
    if 'idx_exam_faults_severity' not in fault_indexes:
        conn.execute(text('CREATE INDEX idx_exam_faults_severity ON exam_faults (severity)'))
    if 'idx_exam_faults_catalog' not in fault_indexes:
        conn.execute(text('CREATE INDEX idx_exam_faults_catalog ON exam_faults (catalog_fault_id)'))

    if 'faults_json' in existing_cols:
        _backfill_legacy_faults(conn)
