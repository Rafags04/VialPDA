import json
from pathlib import Path
from typing import Dict, List, Optional

from backend.config import CATALOG_PATH

VALID_TYPES = {'L', 'D', 'E'}

BLOCK_SHORT_META = {
    '1. Comprobaciones previas': {'code': '01', 'short': 'Comprobac.'},
    '2. Instalación': {'code': '02', 'short': 'Instalación'},
    '3. Incorporación': {'code': '03', 'short': 'Incorporac.'},
    '4. Progresión normal': {'code': '04', 'short': 'Progresión'},
    '5. Desplazamientos laterales': {'code': '05', 'short': 'Desplazam.'},
    '6. Adelantamientos': {'code': '06', 'short': 'Adelantam.'},
    '7. Intersecciones y glorietas': {'code': '07', 'short': 'Intersecc.'},
    '8. Cambio de sentido': {'code': '08', 'short': 'C. sentido'},
    '9. Paradas y estacionamientos': {'code': '09', 'short': 'Estacionam.'},
    '11. Señales: agentes y paneles': {'code': '11A', 'short': 'Agentes'},
    '11. Semáforos': {'code': '11B', 'short': 'Semáforos'},
    '11. Señales verticales': {'code': '11C', 'short': 'Verticales'},
    '11. Marcas viales': {'code': '11D', 'short': 'Marcas vial.'},
    '12. Luces': {'code': '12', 'short': 'Luces'},
    '13. Manejo de mandos': {'code': '13', 'short': 'Mandos'},
    '14. Otros mandos': {'code': '14', 'short': 'Otros mand.'},
    '15. Durante la prueba': {'code': '15', 'short': 'Desarrollo'},
}

_catalog_cache: Optional[Dict] = None


def _load_raw_catalog(path: Path = CATALOG_PATH) -> List[dict]:
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def validate_catalog(catalog: List[dict]) -> List[str]:
    errors: List[str] = []
    if not isinstance(catalog, list):
        return ['El catálogo de faltas no es una lista.']

    ids = set()
    for index, item in enumerate(catalog):
        item_id = item.get('id') if isinstance(item, dict) else None
        if not isinstance(item_id, int) or isinstance(item_id, bool):
            errors.append(f'Falta {index + 1}: id inválido.')
        if item_id in ids:
            errors.append(f'Falta {index + 1}: id duplicado {item_id}.')
        ids.add(item_id)

        if item.get('tipo') not in VALID_TYPES:
            errors.append(f'Falta {item_id}: tipo inválido.')
        if not str(item.get('falta') or '').strip():
            errors.append(f'Falta {item_id}: falta sin texto.')
        if not str(item.get('bloque') or '').strip():
            errors.append(f'Falta {item_id}: bloque vacío.')
    return errors


def _build_cache() -> Dict:
    raw = _load_raw_catalog()
    counters: Dict[str, int] = {}
    items: List[dict] = []
    by_id: Dict[int, dict] = {}
    blocks: List[dict] = []
    seen_blocks = set()

    for entry in raw:
        bloque = entry.get('bloque', '')
        meta = BLOCK_SHORT_META.get(bloque)
        if not meta:
            prefix = str(bloque).split('.')[0].strip().zfill(2)
            short_name = str(bloque).split('.', 1)[-1].strip()[:12]
            meta = {'code': prefix, 'short': short_name}

        idx = counters.get(bloque, 0) + 1
        counters[bloque] = idx
        enriched = {
            **entry,
            'blockCode': meta['code'],
            'blockShort': meta['short'],
            'code': f"{meta['code']}.{str(idx).zfill(2)}",
        }
        items.append(enriched)
        if isinstance(enriched.get('id'), int):
            by_id[enriched['id']] = enriched

        if bloque not in seen_blocks:
            seen_blocks.add(bloque)
            blocks.append({
                'bloque': bloque,
                'code': meta['code'],
                'short': meta['short'],
            })

    return {
        'items': items,
        'by_id': by_id,
        'blocks': blocks,
        'warnings': validate_catalog(raw),
    }


def _ensure_cache() -> Dict:
    global _catalog_cache
    if _catalog_cache is None:
        _catalog_cache = _build_cache()
    return _catalog_cache


def get_catalog() -> List[dict]:
    return _ensure_cache()['items']


def get_blocks() -> List[dict]:
    return _ensure_cache()['blocks']


def get_catalog_by_id() -> Dict[int, dict]:
    return _ensure_cache()['by_id']


def get_catalog_warnings() -> List[str]:
    return _ensure_cache()['warnings']
