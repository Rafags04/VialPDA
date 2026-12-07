def count_faults(faults=None):
    faults = faults or []
    counts = {'L': 0, 'D': 0, 'E': 0, 'total': 0}
    for item in faults:
        if not isinstance(item, dict):
            continue
        tipo = item.get('tipo') or (item.get('snapshot') or {}).get('tipo')
        if tipo == 'L':
            counts['L'] += 1
        elif tipo == 'D':
            counts['D'] += 1
        elif tipo == 'E':
            counts['E'] += 1
        counts['total'] += 1
    return counts


def evaluate_simulation(faults=None):
    counts = count_faults(faults)
    no_apto = (
        counts['E'] >= 1
        or counts['D'] >= 2
        or (counts['D'] >= 1 and counts['L'] >= 5)
        or counts['L'] >= 10
    )
    reasons = []
    if counts['E'] >= 1:
        reasons.append('1 falta eliminatoria')
    if counts['D'] >= 2:
        reasons.append('2 faltas deficientes')
    if counts['D'] >= 1 and counts['L'] >= 5:
        reasons.append('1 deficiente + 5 leves')
    if counts['L'] >= 10:
        reasons.append('10 faltas leves')

    return {
        **counts,
        'result': 'NO APTO' if no_apto else 'APTO',
        'noApto': no_apto,
        'reasons': reasons,
    }


def level_name(tipo: str) -> str:
    if tipo == 'L':
        return 'Leve'
    if tipo == 'D':
        return 'Deficiente'
    if tipo == 'E':
        return 'Eliminatoria'
    return 'Sin clasificar'
