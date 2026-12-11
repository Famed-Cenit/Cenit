"""Cotejo curricular sin leer estudiantes, usuarios ni historiales."""
import argparse
import hashlib
import json
import re
import unicodedata
from pathlib import Path
from argos_archive import documents, decode

SOURCE_HASH = '748dcf96ee1c806a3dea2ed9c216c70eb7adab39c4545eccf5a102b099814e5b'
REFERENCE_HASH = 'b08aecf797083d1df8166c4ca8e20c122173f328ce0d1160cc9abd77bba26886'
# Correspondencia de nombres abreviados revisada para cotejar reglas, no para
# transferir notas, declarar equivalencias oficiales ni cambiar matrículas.
ALIASES = {
    'DCBI-00116': 2, 'DCBI-00117': 3, 'DCTE-00000': 7,
    'DCBI-00216': 9, 'DCBI-00217': 10, 'DCBI-00312': 13,
    'DCCL-00315': 14, 'DCSP-00310': 16, 'DCSP-00312': 17,
    'DCCL-00516': 27, 'DCSP-00515': 26, 'DCSP-00516': 28,
    'DCSP-00517': 29, 'DCCL-00616': 33, 'DCSP-00610': 35,
    'DCSP-00617': 32, 'DCSP-00618': 34, 'DCCL-00716': 40,
    'DCSP-00715': 38, 'DCSP-00716': 39, 'DCSP-00717': 41,
    'DCCL-00814': 45, 'DCCL-00819': 44, 'DCSP-00813': 46,
    'DCSP-00912': 51, 'DCCL-00414': 21, 'DCSP-00411': 23,
    'DCSP-00414': 19, 'DCSP-00415': 20, 'DCSP-00416': 22,
}


def normalize(value):
    text = ''.join(c for c in unicodedata.normalize('NFKD', value.lower()) if not unicodedata.combining(c))
    return ' '.join(re.sub(r'[^a-z0-9 ]', ' ', text).split())


def compare(base, courses, reference, aliases):
    names = {normalize(c['name']): c['code'] for c in reference['courses']}
    mapping = {code: names[normalize(courses[code]['name'])] for code in base if normalize(courses[code]['name']) in names}
    mapping.update(aliases)
    if not mapping.keys() <= base.keys() or len(set(mapping.values())) != len(mapping):
        raise ValueError('Correspondencia curricular inválida')
    by_code = {c['code']: c for c in reference['courses']}
    reverse = {value: key for key, value in mapping.items()}
    result = []
    for code, row in base.items():
        source = courses[code]
        entry = {'code': code, 'name': source['name'], 'referenceCode': mapping.get(code), 'status': 'unmatched'}
        if code not in mapping:
            result.append(entry)
            continue
        local = by_code[mapping[code]]
        if row['semester'] != local['semester'] or source['credits'] != local['credits']:
            entry['status'] = 'different'
            entry['reason'] = 'Semestre o créditos distintos.'
            result.append(entry)
            continue
        refs = source['prerequisites']
        expected = {e['fromCode'] for e in reference['prerequisiteEdges'] if e['toCode'] == local['code']}
        converted = {mapping[p] for p in refs if p in mapping}
        complete_fields = all(key in source for key in ['requirements', 'levelPrerequisites', 'requiresElectiveLine'])
        extra_conditions = not complete_fields or source.get('requirements') or source.get('levelPrerequisites') or source.get('requiresElectiveLine')
        entry['sourcePrerequisites'] = refs
        entry['extra'] = [{'code': p, 'name': courses.get(p, {}).get('name')} for p in refs if p not in mapping or mapping[p] not in expected]
        entry['missing'] = [by_code[p]['name'] for p in sorted(expected - converted)]
        if converted != expected or any(p not in mapping for p in refs) or extra_conditions:
            entry['status'] = 'different'
        else:
            def translate(rule):
                if rule['kind'] == 'course':
                    return {'kind': 'course', 'code': reverse[rule['code']]}
                if rule['kind'] in ['allOf', 'anyOf']:
                    return {'kind': rule['kind'], 'rules': [translate(r) for r in rule['rules']]}
                raise ValueError('Operador no confirmado en referencia')
            # Ausencia explícita en todos los campos del respaldo y sin flechas
            # locales: no se deduce "none" únicamente de una imagen sin flechas.
            rule = {'kind': 'none'} if not refs else translate(local['prerequisites'])
            entry.update(status='matched', rule=rule)
        result.append(entry)
    return result


def review(archive, reference_file):
    with Path(archive).open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    raw_reference = Path(reference_file).read_bytes()
    # The reviewed reference was hashed on Windows. Use its CRLF representation on every host.
    reviewed_reference = raw_reference.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
    if digest != SOURCE_HASH or hashlib.sha256(reviewed_reference).hexdigest() != REFERENCE_HASH:
        raise ValueError('Cambió una fuente: requiere un nuevo cotejo explícito.')
    reference = json.loads(raw_reference)
    def rows(collection):
        for database, _, data in documents(archive, {collection}):
            if database != 'bi_salud':
                raise ValueError('Base de origen inesperada')
            yield data
    careers = [decode(d, {'_id', 'code', 'name'}) for d in rows('careers')]
    career = next(c for c in careers if normalize(c['name']) == 'nutricion y dietetica')
    base = {}
    for data in rows('curriculums'):
        row = decode(data, {'career', 'catalog', 'course', 'semester'})
        if row.get('career') in [career['_id'], career['code']] and row.get('catalog') == '202610':
            if row['course'] in base:
                raise ValueError('Asignatura repetida')
            base[row['course']] = row
    courses = {}
    for data in rows('courses'):
        course = decode(data, {'code', 'name', 'credits', 'prerequisites', 'requirements', 'levelPrerequisites', 'requiresElectiveLine', 'rules'})
        if course['code'] in courses:
            raise ValueError('Código repetido')
        courses[course['code']] = course
    if len(base) != 52:
        raise ValueError('Alcance curricular distinto')
    result = compare(base, courses, reference, {code: f'NUT2027-{number:03}' for code, number in ALIASES.items()})
    counts = {status: sum(c['status'] == status for c in result) for status in ['matched', 'different', 'unmatched']}
    if counts != {'matched': 42, 'different': 6, 'unmatched': 4}:
        raise ValueError('El resultado difiere del cotejo revisado')
    return {'sourceHash': digest, 'referenceHash': REFERENCE_HASH, 'catalog': '202610', 'courses': result, 'counts': counts}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--archive', required=True)
    parser.add_argument('--reference', default='catalogs/academic/nutricion-diagrama-r2.json')
    args = parser.parse_args()
    print(json.dumps(review(args.archive, args.reference), ensure_ascii=True))
