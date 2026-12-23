"""Prepare a scoped academic pilot in memory. No credentials or personal addresses.

stdout contains aggregates by default; private transport is reserved to the loader.
"""
import argparse
import collections
import hashlib
import json
import os
import re
import sys
import unicodedata
from decimal import Decimal
from pathlib import Path

from argos_archive import documents, decode


def prepare_local_directories(root=None):
    """Prepare ignored input directories; never create or overwrite a dump."""
    root = Path(root) if root is not None else Path(__file__).resolve().parents[2]
    for suffix in ['.local', '.local/academic', '.local/academic/argos',
                   '.local/academic/argos/original', '.local/academic/argos/extracted']:
        directory = root / suffix
        if directory.is_symlink() or getattr(directory, 'is_junction', lambda: False)():
            raise ValueError('No usar enlaces para las carpetas privadas de Argos')
        directory.mkdir(exist_ok=True)


def compact_rut(value):
    return re.sub(r'[.\s-]', '', str(value)).upper()


def format_rut(value):
    value = compact_rut(value)
    if not re.fullmatch(r'[1-9][0-9]{6,7}[0-9K]', value):
        raise ValueError('RUT de fuente inválido')
    total = sum(int(n) * (2 + i % 6) for i, n in enumerate(reversed(value[:-1])))
    digit = '0' if 11 - total % 11 == 11 else 'K' if 11 - total % 11 == 10 else str(11 - total % 11)
    if digit != value[-1]:
        raise ValueError('Dígito verificador de fuente inválido')
    body = f'{int(value[:-1]):,}'.replace(',', '.')
    return f'{body}-{digit}'


def normalize_name(value):
    return ' '.join(''.join(c for c in unicodedata.normalize('NFKD', value.lower())
                            if not unicodedata.combining(c)).split())


def extract(path, career_name, catalog, expected_students, reviewed_at, skip_missing_email=False):
    prepare_local_directories()
    if not re.fullmatch(r'[0-9]{6}', catalog) or not 1 <= expected_students <= 10000:
        raise ValueError('Alcance de importación inválido')
    path = Path(path)
    original_stat = path.stat()
    with path.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()

    def rows(names):
        for database, collection, data in documents(path, names):
            if database != 'bi_salud':
                raise ValueError('Base de origen no autorizada para este adaptador')
            yield collection, data

    careers = [decode(data, {'_id', 'code', 'name'}) for _, data in rows({'careers'})
               if normalize_name(decode(data, {'name'}).get('name', '')) == normalize_name(career_name)]
    if len(careers) != 1:
        raise ValueError('La carrera debe identificarse de forma única')
    career = careers[0]
    career_ids = {career['_id'], career['code']}
    selected = {}
    for _, data in rows({'students'}):
        row = decode(data, {'_id', 'career', 'careerCatalog', 'rut'})
        if row.get('career') in career_ids and row.get('careerCatalog') == catalog:
            rut = compact_rut(row['rut'])
            if rut in selected:
                raise ValueError('Estudiante duplicado en la selección')
            selected[rut] = {'sourceId': row['_id'], 'rut': format_rut(rut), 'records': []}
    if len(selected) != expected_students:
        raise ValueError('El conteo seleccionado no coincide con el alcance aprobado')
    emails, missing_email, seen_users = set(), set(), set()
    for _, data in rows({'users'}):
        rut = compact_rut(decode(data, {'rut'}).get('rut'))
        if rut not in selected:
            continue
        if rut in seen_users:
            raise ValueError('Identidad institucional ambigua')
        seen_users.add(rut)
        row = decode(data, {'name', 'institutionalEmail'})
        email = str(row.get('institutionalEmail') or '').strip().lower()
        name = str(row.get('name') or '').strip()
        if not 1 <= len(name) <= 200:
            raise ValueError('Identidad institucional incompleta')
        if not email and skip_missing_email:
            missing_email.add(rut)
            continue
        if not re.fullmatch(r'[^\s@]+@alumnos\.ucn\.cl', email):
            raise ValueError('Identidad institucional incompleta')
        if email in emails or 'email' in selected[rut]:
            raise ValueError('Identidad institucional ambigua')
        emails.add(email)
        selected[rut].update(name=name, email=email)
    if len(emails) + len(missing_email) != expected_students:
        raise ValueError('Faltan identidades institucionales únicas')
    for rut in missing_email:
        del selected[rut]
    if not selected:
        raise ValueError('No hay identidades institucionales autorizables')

    curriculum = {}
    for _, data in rows({'curriculums'}):
        row = decode(data, {'career', 'catalog', 'course', 'semester'})
        if row.get('career') in career_ids and row.get('catalog') == catalog:
            if row['course'] in curriculum:
                raise ValueError('Asignatura curricular duplicada')
            curriculum[row['course']] = row
    definitions = {}
    for _, data in rows({'courses'}):
        row = decode(data, {'code', 'name', 'credits', 'prerequisites'})
        if row.get('code') in curriculum:
            definitions[row['code']] = row
    if not curriculum or definitions.keys() != curriculum.keys():
        raise ValueError('Catálogo de origen incompleto')
    ordered = sorted(curriculum, key=lambda code: (curriculum[code]['semester'], code))
    mapping = {code: f'ARGOS{catalog}-{index + 1:03}' for index, code in enumerate(ordered)}
    source = {'sourceId': 'argos-archive', 'title': f'Respaldo académico recibido: catálogo {catalog}',
              'reference': None, 'sha256': digest, 'reviewedAt': reviewed_at, 'validationStatus': 'teamReviewed'}
    courses, edges = [], []
    for index, code in enumerate(ordered):
        definition, semester = definitions[code], curriculum[code]['semester']
        courses.append({'code': mapping[code], 'codeKind': 'internal', 'officialCode': code,
                        'name': definition['name'], 'semester': semester, 'semesterEnd': semester,
                        'credits': definition['credits'], 'displayOrder': index + 1,
                        'prerequisites': {'kind': 'pending', 'description': 'Referencia del respaldo; validez y semántica curricular pendientes de confirmación.'}})
        for prerequisite in definition.get('prerequisites', []):
            if prerequisite in mapping:
                edges.append({'fromCode': mapping[prerequisite], 'toCode': mapping[code],
                              'sourceId': source['sourceId'], 'interpretation': 'pending',
                              'note': 'Referencia del respaldo; no confirma requisitos ni operadores AND/OR.'})
    plan = {'planId': 'nutricion-dietetica', 'version': f'argos-{catalog}',
            'name': 'Nutrición y Dietética', 'isExample': False, 'source': source, 'sources': [source],
            'courses': courses, 'prerequisiteEdges': edges}
    seen_records = set()
    for _, data in rows({'studenthistories'}):
        identity = decode(data, {'student'})
        rut = compact_rut(identity.get('student'))
        if rut not in selected:
            continue
        row = decode(data, {'_id', 'course', 'period', 'status', 'grade', 'excluded'})
        if row['_id'] in seen_records:
            raise ValueError('Registro histórico duplicado')
        seen_records.add(row['_id'])
        if not isinstance(row.get('excluded'), bool) or not re.fullmatch(r'[0-9]{6}', str(row.get('period'))):
            raise ValueError('Historial sin estado o período interpretable')
        status = {'APROBADO': 'passed', 'REPROBADO': 'failed', 'INSCRITO': 'inProgress'}.get(row.get('status'))
        if not status:
            raise ValueError('Estado histórico no admitido')
        grade, incompatible_grade = None, False
        if status != 'inProgress':
            number = Decimal(str(row.get('grade')).replace(',', '.'))
            if not number.is_finite() or number != number.quantize(Decimal('0.1')):
                raise ValueError('Precisión de nota no admitida')
            incompatible_grade = not (Decimal(4) <= number <= 7 if status == 'passed' else Decimal(1) <= number < 4)
            if abs(number) >= 1000000:
                raise ValueError('Nota de origen fuera del formato de evidencia')
            grade = format(number, 'f')
        elif row.get('grade') is not None:
            raise ValueError('Inscripción con nota inesperada')
        selected[rut]['records'].append({'sourceId': row['_id'], 'sourceCourse': row['course'],
                                        'period': str(row['period']), 'sourceStatus': row['status'],
                                        'status': status, 'grade': grade, 'excluded': row['excluded'],
                                        'disposition': 'excluded' if row['excluded'] else 'conflict' if incompatible_grade else 'unmapped' if row['course'] not in mapping else 'pending'})
    stats = collections.Counter()
    for student in selected.values():
        groups = collections.defaultdict(list)
        for record in student['records']:
            if record['disposition'] in {'pending', 'conflict'} and record['sourceCourse'] in mapping:
                groups[(record['sourceCourse'], record['period'])].append(record)
        candidates = []
        for key, records in sorted(groups.items()):
            if any(r['disposition'] == 'conflict' for r in records) or len({(r['status'], r['grade']) for r in records}) != 1:
                for record in records:
                    record['disposition'] = 'conflict'
            else:
                records.sort(key=lambda r: r['sourceId'])
                records[0]['disposition'] = 'included'
                candidates.append(records[0])
                for record in records[1:]:
                    record['disposition'] = 'duplicate'
        ongoing = collections.Counter(r['sourceCourse'] for r in candidates if r['status'] == 'inProgress')
        for record in candidates:
            if record['status'] == 'inProgress' and ongoing[record['sourceCourse']] > 1:
                record['disposition'] = 'conflict'
        attempts = []
        numbers = collections.Counter()
        for record in sorted(candidates, key=lambda r: (r['period'], r['sourceCourse'], r['sourceId'])):
            if record['disposition'] != 'included':
                continue
            numbers[record['sourceCourse']] += 1
            grade = record['grade'].rstrip('0').rstrip('.') if record['grade'] and '.' in record['grade'] else record['grade']
            attempts.append({'code': mapping[record['sourceCourse']], 'attempt': {
                'attemptNumber': numbers[record['sourceCourse']], 'status': record['status'],
                'grade': grade.replace('.', ',') if grade else None}})
        student['attempts'] = attempts
        stats.update(r['disposition'] for r in student['records'])
    if (path.stat().st_size, path.stat().st_mtime_ns) != (original_stat.st_size, original_stat.st_mtime_ns):
        raise ValueError('La fuente cambió durante la lectura')
    return {'format': 1, 'sourceHash': digest, 'sourceCatalog': catalog, 'sourceCareer': career['code'],
            'plan': plan, 'students': list(selected.values()),
            'summary': {'students': len(selected), 'courses': len(courses), 'records': len(seen_records),
                        'projectedAttempts': stats['included'], 'dispositions': dict(stats),
                        **({'skippedMissingEmail': len(missing_email)} if missing_email else {})}}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--archive', required=True)
    parser.add_argument('--career', required=True)
    parser.add_argument('--catalog', required=True)
    parser.add_argument('--expected-students', type=int, required=True)
    parser.add_argument('--reviewed-at', required=True)
    parser.add_argument('--stream', action='store_true')
    parser.add_argument('--skip-missing-email', action='store_true')
    args = parser.parse_args()
    if args.stream and os.environ.get('CENIT_IMPORT_PIPE') != '1':
        raise ValueError('El transporte privado sólo se usa desde el cargador')
    result = extract(args.archive, args.career, args.catalog, args.expected_students, args.reviewed_at, args.skip_missing_email)
    print(json.dumps(result if args.stream else result['summary'], ensure_ascii=True))


if __name__ == '__main__':
    try:
        main()
    except FileNotFoundError:
        print('Falta el archivo .archive descomprimido. Las carpetas locales de Argos se preparan automáticamente; coloca el respaldo en .local/academic/argos/extracted/ y repite el comando.', file=sys.stderr)
        sys.exit(3)
    except Exception:
        print('No se pudo preparar la importación: revisar formato, alcance e integridad de campos. No se muestran registros.', file=sys.stderr)
        sys.exit(1)
